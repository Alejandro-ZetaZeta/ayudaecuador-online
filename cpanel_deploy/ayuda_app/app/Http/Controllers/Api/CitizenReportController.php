<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Canton;
use App\Models\CitizenReport;
use App\Services\Security\AuditLogger;
use App\Services\Security\SocialLinkClassifier;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class CitizenReportController extends Controller
{
    public function publicFeed(Request $request): JsonResponse
    {
        $query = CitizenReport::query()
            ->whereIn('verification_status', ['verified_published', 'linked_to_center'])
            ->with(['province:id,name', 'canton:id,name', 'linkedCenter:id,slug,name'])
            ->orderByDesc('reviewed_at');

        if ($request->filled('province_id')) {
            $query->where('province_id', (int) $request->query('province_id'));
        }

        return response()->json([
            'verified_reports' => $query->limit(40)->get([
                'id',
                'uuid',
                'province_id',
                'canton_id',
                'source_url',
                'source_platform',
                'social_handle',
                'title',
                'summary',
                'verification_status',
                'linked_center_id',
                'reviewed_at',
                'created_at',
            ]),
        ]);
    }

    public function store(Request $request, AuditLogger $audit): JsonResponse
    {
        $validated = $request->validate([
            'reporter_name' => ['nullable', 'string', 'max:120'],
            'reporter_contact' => ['nullable', 'string', 'max:120'],
            'province_id' => ['nullable', 'integer', 'exists:provinces,id'],
            'canton_id' => ['nullable', 'integer', 'exists:cantons,id'],
            'source_url' => ['nullable', 'string', 'max:500'],
            'title' => ['required', 'string', 'min:5', 'max:200'],
            'summary' => ['required', 'string', 'min:10', 'max:2000'],
            'latitude' => ['nullable', 'numeric', 'between:-5.5,2.0'],
            'longitude' => ['nullable', 'numeric', 'between:-92.5,-74.5'],
            'lopdp_consent_accepted' => ['required', 'accepted'],
        ]);

        if (!empty($validated['canton_id']) && !empty($validated['province_id'])) {
            $ok = Canton::query()
                ->where('id', (int) $validated['canton_id'])
                ->where('province_id', (int) $validated['province_id'])
                ->exists();
            if (!$ok) {
                return response()->json(['error' => 'El cantón no pertenece a la provincia seleccionada.'], 422);
            }
        }

        $linkMeta = SocialLinkClassifier::inspect($validated['source_url'] ?? null);
        if (!$linkMeta['is_safe_https']) {
            return response()->json([
                'error' => 'El enlace social o RSS debe ser una URL HTTPS pública válida.',
            ], 422);
        }

        $now = CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s');
        $appKey = (string) config('app.key');
        $report = CitizenReport::query()->create([
            'uuid' => Str::uuid()->toString(),
            'reporter_name' => isset($validated['reporter_name']) ? trim((string) $validated['reporter_name']) : 'Ciudadano',
            'reporter_contact' => isset($validated['reporter_contact']) ? trim((string) $validated['reporter_contact']) : null,
            'province_id' => $validated['province_id'] ?? null,
            'canton_id' => $validated['canton_id'] ?? null,
            'source_url' => isset($validated['source_url']) && trim((string) $validated['source_url']) !== ''
                ? trim((string) $validated['source_url'])
                : null,
            'source_platform' => $linkMeta['platform'],
            'social_handle' => $linkMeta['handle'],
            'title' => trim((string) $validated['title']),
            'summary' => trim((string) $validated['summary']),
            'latitude' => $validated['latitude'] ?? null,
            'longitude' => $validated['longitude'] ?? null,
            'verification_status' => 'pending_review',
            'submitted_ip_hash' => hash_hmac('sha256', (string) $request->ip(), $appKey),
            'lopdp_consent_accepted' => true,
            'lopdp_consent_version' => (string) config('ayuda.lopdp.consent_version', 'lopdp-ec-2026.1'),
            'lopdp_consent_at' => $now,
            'created_at' => $now,
        ]);

        $audit->log(
            actorUserId: null,
            actorRole: 'citizen_reporter',
            action: 'citizen_report.submitted',
            entityType: 'citizen_report',
            entityId: (int) $report->id,
            centerId: null,
            previousState: null,
            newState: [
                'verification_status' => 'pending_review',
                'source_platform' => $report->source_platform,
                'social_handle' => $report->social_handle,
            ],
            evidenceNotes: 'Reporte ciudadano ingresado a cola de moderación humana.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        return response()->json([
            'message' => 'Reporte enviado a cola de verificación de medios oficiales. No se publica hasta ser validado.',
            'uuid' => $report->uuid,
            'detected_platform' => $report->source_platform,
            'social_handle' => $report->social_handle,
            'verification_status' => $report->verification_status,
        ], 201);
    }
}
