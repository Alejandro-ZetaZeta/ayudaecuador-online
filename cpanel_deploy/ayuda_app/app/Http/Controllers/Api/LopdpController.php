<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ArcoRequest;
use App\Services\Security\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class LopdpController extends Controller
{
    public function policy(): JsonResponse
    {
        return response()->json([
            'framework' => 'Ley Orgánica de Protección de Datos Personales del Ecuador (LOPDP)',
            'consent_version' => (string) config('ayuda.lopdp.consent_version', 'lopdp-ec-2026.1'),
            'retention_days' => (int) config('ayuda.lopdp.retention_days', 90),
            'arco_sla_business_days' => (int) config('ayuda.lopdp.arco_sla_business_days', 15),
            'dpo_contact_email' => (string) config('ayuda.lopdp.dpo_contact_email', 'info@ayudaecuador.online'),
            'safeguards' => [
                'Minimización de datos y exclusión absoluta de PII en APIs públicas, GeoJSON y LANDDY (.lnd)',
                'Cifrado AES-256 en reposo para identificaciones y contactos privados',
                'Respaldo documental en bóveda aislada fuera de public_html',
                'Anonimización automática programada tras 90 días para reportes y postulaciones rechazadas',
            ],
        ]);
    }

    public function submitArcoRequest(Request $request, AuditLogger $audit): JsonResponse
    {
        $validated = $request->validate([
            'right_type' => ['required', Rule::in([
                'acceso',
                'rectificacion',
                'actualizacion',
                'eliminacion',
                'oposicion',
                'portabilidad',
                'revocatoria',
            ])],
            'subject_scope' => ['nullable', Rule::in([
                'center_application',
                'citizen_report',
                'center_staff',
                'general',
            ])],
            'requester_name' => ['required', 'string', 'min:3', 'max:150'],
            'requester_email' => ['required', 'email', 'max:190'],
            'reference_uuid' => ['nullable', 'uuid'],
            'details' => ['required', 'string', 'min:10', 'max:2000'],
            'lopdp_consent_accepted' => ['required', 'accepted'],
        ]);

        $now = CarbonImmutable::now('America/Guayaquil');
        $dueAt = $now->addDays(21); // ~15 días hábiles conforme LOPDP Ecuador
        $appKey = (string) config('app.key');
        $normalizedEmail = strtolower(trim((string) $validated['requester_email']));
        $folio = sprintf('ARCO-EC-%s-%s', $now->format('Ymd'), strtoupper(Str::random(6)));

        $arco = ArcoRequest::query()->create([
            'folio' => $folio,
            'right_type' => $validated['right_type'],
            'subject_scope' => $validated['subject_scope'] ?? 'general',
            'requester_name' => trim((string) $validated['requester_name']),
            'requester_email' => $normalizedEmail,
            'requester_email_hash' => hash_hmac('sha256', $normalizedEmail, $appKey),
            'reference_uuid' => $validated['reference_uuid'] ?? null,
            'details' => trim((string) $validated['details']),
            'lopdp_consent_accepted' => true,
            'lopdp_consent_version' => (string) config('ayuda.lopdp.consent_version', 'lopdp-ec-2026.1'),
            'status' => 'received',
            'due_at' => $dueAt->format('Y-m-d H:i:s'),
            'submitted_ip_hash' => hash_hmac('sha256', (string) $request->ip(), $appKey),
            'created_at' => $now->format('Y-m-d H:i:s'),
        ]);

        $audit->log(
            actorUserId: null,
            actorRole: 'data_subject',
            action: 'lopdp.arco_submitted',
            entityType: 'arco_request',
            entityId: (int) $arco->id,
            centerId: null,
            previousState: null,
            newState: [
                'folio' => $arco->folio,
                'right_type' => $arco->right_type,
                'subject_scope' => $arco->subject_scope,
            ],
            evidenceNotes: 'Solicitud ARCO+ registrada (PII cifrada en repositorio).',
            ipAddress: null,
            userAgent: null
        );

        return response()->json([
            'folio' => $arco->folio,
            'status' => $arco->status,
            'right_type' => $arco->right_type,
            'sla_business_days' => (int) config('ayuda.lopdp.arco_sla_business_days', 15),
            'due_at' => $dueAt->toIso8601String(),
            'message' => 'Solicitud ARCO+ registrada conforme a la LOPDP del Ecuador.',
        ], 201);
    }

    public function listArcoRequests(Request $request): JsonResponse
    {
        $status = $request->query('status');
        $query = ArcoRequest::query()->orderByDesc('created_at');

        if (is_string($status) && in_array($status, ['received', 'in_review', 'resolved', 'rejected'], true)) {
            $query->where('status', $status);
        }

        $paginator = $query->paginate(25);
        $paginator->getCollection()->transform(static function (ArcoRequest $item): ArcoRequest {
            return $item->makeVisible(['requester_name', 'requester_email', 'details']);
        });

        return response()->json(['arco_requests' => $paginator]);
    }

    public function resolveArcoRequest(Request $request, int $arcoId, AuditLogger $audit): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', Rule::in(['in_review', 'resolved', 'rejected'])],
            'resolution_notes' => ['required', 'string', 'min:5', 'max:1500'],
        ]);

        $arco = ArcoRequest::query()->findOrFail($arcoId);
        $actor = $request->user();
        $now = CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s');

        $prev = ['status' => $arco->status];
        $arco->update([
            'status' => $validated['status'],
            'resolution_notes' => trim((string) $validated['resolution_notes']),
            'resolved_by' => (int) $actor->id,
            'resolved_at' => $validated['status'] === 'resolved' || $validated['status'] === 'rejected' ? $now : null,
        ]);

        $audit->log(
            actorUserId: (int) $actor->id,
            actorRole: $actor->role,
            action: 'lopdp.arco_updated',
            entityType: 'arco_request',
            entityId: (int) $arco->id,
            centerId: null,
            previousState: $prev,
            newState: ['status' => $arco->status, 'folio' => $arco->folio],
            evidenceNotes: 'Resolución administrativa de solicitud LOPDP ARCO+.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        return response()->json([
            'folio' => $arco->folio,
            'status' => $arco->status,
            'resolved_at' => $arco->resolved_at,
        ]);
    }
}
