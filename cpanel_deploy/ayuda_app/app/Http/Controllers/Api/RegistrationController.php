<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Canton;
use App\Models\Center;
use App\Services\Security\AuditLogger;
use App\Services\Security\MediaSanitizer;
use App\Services\Verification\EcuadorIdValidator;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class RegistrationController extends Controller
{
    public function store(Request $request, MediaSanitizer $sanitizer, AuditLogger $audit): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'min:3', 'max:180'],
            'entity_type' => ['required', Rule::in([
                'ong',
                'iglesia',
                'municipio',
                'universidad',
                'empresa_privada',
                'colectivo_ciudadano',
                'otro',
            ])],
            'ruc_or_id' => ['required', 'string', 'min:10', 'max:20'],
            'representative_name' => ['required', 'string', 'min:3', 'max:150'],
            'representative_email' => ['required', 'email', 'max:190'],
            'representative_phone' => ['required', 'string', 'min:7', 'max:30'],
            'public_contact_phone' => ['nullable', 'string', 'max:30'],
            'province_id' => ['required', 'integer', 'exists:provinces,id'],
            'canton_id' => ['required', 'integer', 'exists:cantons,id'],
            'address_line' => ['required', 'string', 'min:5', 'max:255'],
            'reference_notes' => ['nullable', 'string', 'max:255'],
            'latitude' => ['required', 'numeric', 'between:-5.5,2.0'],
            'longitude' => ['required', 'numeric', 'between:-92.5,-74.5'],
            'operating_hours' => ['nullable', 'string', 'max:255'],
            'support_document' => ['required', 'file', 'max:5120'],
            'lopdp_consent_accepted' => ['required', 'accepted'],
        ]);

        $cantonBelongs = Canton::query()
            ->where('id', (int) $validated['canton_id'])
            ->where('province_id', (int) $validated['province_id'])
            ->exists();

        if (!$cantonBelongs) {
            return response()->json([
                'error' => 'El cantón seleccionado no pertenece a la provincia indicada.',
            ], 422);
        }

        $idCheck = EcuadorIdValidator::validate((string) $validated['ruc_or_id']);
        if (!$idCheck['valid']) {
            return response()->json([
                'error' => 'RUC o cédula ecuatoriana inválida: ' . $idCheck['reason'],
            ], 422);
        }

        if (!$this->isInsideEcuador((float) $validated['latitude'], (float) $validated['longitude'])) {
            return response()->json([
                'error' => 'Las coordenadas deben ubicarse dentro de Ecuador continental o Galápagos.',
            ], 422);
        }

        $doc = $sanitizer->storePrivateSupportDocument($request->file('support_document'));

        $center = DB::transaction(function () use ($validated, $doc, $idCheck, $request, $audit): Center {
            $baseSlug = Str::slug((string) $validated['name']);
            if ($baseSlug === '') {
                $baseSlug = 'centro-acopio';
            }
            $slug = substr($baseSlug, 0, 140) . '-' . substr(Str::uuid()->toString(), 0, 8);

            $appKey = (string) config('app.key');
            $consentVersion = (string) config('ayuda.lopdp.consent_version', 'lopdp-ec-2026.1');
            $now = CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s');

            $center = Center::query()->create([
                'uuid' => Str::uuid()->toString(),
                'slug' => $slug,
                'name' => trim((string) $validated['name']),
                'entity_type' => $validated['entity_type'],
                'ruc_or_id' => $idCheck['normalized'],
                'ruc_or_id_hash' => hash_hmac('sha256', $idCheck['normalized'], $appKey),
                'representative_name' => trim((string) $validated['representative_name']),
                'representative_email' => strtolower(trim((string) $validated['representative_email'])),
                'representative_phone' => trim((string) $validated['representative_phone']),
                'public_contact_phone' => isset($validated['public_contact_phone']) ? trim((string) $validated['public_contact_phone']) : null,
                'province_id' => (int) $validated['province_id'],
                'canton_id' => (int) $validated['canton_id'],
                'address_line' => trim((string) $validated['address_line']),
                'reference_notes' => isset($validated['reference_notes']) ? trim((string) $validated['reference_notes']) : null,
                'latitude' => (float) $validated['latitude'],
                'longitude' => (float) $validated['longitude'],
                'operating_hours' => isset($validated['operating_hours']) ? trim((string) $validated['operating_hours']) : null,
                'verification_status' => 'pending',
                'operational_status' => 'activo',
                'support_document_path' => $doc['path'],
                'support_document_mime' => $doc['mime'],
                'submitted_ip_hash' => hash_hmac('sha256', (string) $request->ip(), $appKey),
                'sri_verification_json' => ['local_validation' => $idCheck],
                'lopdp_consent_accepted' => true,
                'lopdp_consent_version' => $consentVersion,
                'lopdp_consent_at' => $now,
            ]);

            $audit->log(
                actorUserId: null,
                actorRole: 'public_applicant',
                action: 'center.application_submitted',
                entityType: 'center',
                entityId: (int) $center->id,
                centerId: (int) $center->id,
                previousState: null,
                newState: [
                    'verification_status' => 'pending',
                    'entity_type' => $center->entity_type,
                    'province_id' => $center->province_id,
                    'canton_id' => $center->canton_id,
                ],
                evidenceNotes: 'Postulación ingresada con documento privado cifrado en almacenamiento aislado.',
                ipAddress: $request->ip(),
                userAgent: $request->userAgent()
            );

            return $center;
        });

        return response()->json([
            'message' => 'Postulación recibida. Permanece en estado pendiente hasta revisión humana del equipo de ayudaecuador.online.',
            'reference_uuid' => $center->uuid,
            'verification_status' => $center->verification_status,
        ], 201);
    }

    private function isInsideEcuador(float $lat, float $lng): bool
    {
        $cont = config('ayuda.ecuador_bounds.continental');
        $gal = config('ayuda.ecuador_bounds.galapagos');

        $inCont = $lat >= $cont['lat_min'] && $lat <= $cont['lat_max']
            && $lng >= $cont['lng_min'] && $lng <= $cont['lng_max'];
        $inGal = $lat >= $gal['lat_min'] && $lat <= $gal['lat_max']
            && $lng >= $gal['lng_min'] && $lng <= $gal['lng_max'];

        return $inCont || $inGal;
    }
}
