<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Canton;
use App\Models\Center;
use App\Models\CitizenReport;
use App\Models\OfficialBulletin;
use App\Models\RssSource;
use App\Models\User;
use App\Services\Cache\PublicCacheInvalidator;
use App\Services\Integrations\WebhookDispatcher;
use App\Services\Security\AuditLogger;
use App\Services\Security\UrlGuard;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class OfficialMediaController extends Controller
{
    public function listBulletins(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $query = OfficialBulletin::query()
            ->with(['author:id,full_name,organization_name,media_tier', 'province:id,name', 'canton:id,name'])
            ->orderByDesc('published_at');

        if (!$user->isSuperAdmin()) {
            if ($user->media_tier === 'provincial' && $user->scope_province_id !== null) {
                $query->where('province_id', $user->scope_province_id);
            } elseif ($user->media_tier === 'cantonal' && $user->scope_canton_id !== null) {
                $query->where('canton_id', $user->scope_canton_id);
            }
        }

        return response()->json(['bulletins' => $query->paginate(25)]);
    }

    public function publishBulletin(
        Request $request,
        AuditLogger $audit,
        PublicCacheInvalidator $cacheInvalidator,
        WebhookDispatcher $webhooks
    ): JsonResponse {
        /** @var User $user */
        $user = $request->user();

        $validated = $request->validate([
            'title' => ['required', 'string', 'min:5', 'max:200'],
            'body' => ['required', 'string', 'min:10', 'max:4000'],
            'source_reference_url' => ['nullable', 'string', 'max:500'],
            'severity' => ['required', Rule::in(['informativo', 'alerta', 'urgente'])],
            'media_tier' => ['nullable', Rule::in(['nacional', 'provincial', 'cantonal'])],
            'province_id' => ['nullable', 'integer', 'exists:provinces,id'],
            'canton_id' => ['nullable', 'integer', 'exists:cantons,id'],
        ]);

        if (!empty($validated['source_reference_url']) && !UrlGuard::validatePublicHttpsUrl((string) $validated['source_reference_url'])) {
            return response()->json(['error' => 'La URL de referencia debe ser HTTPS pública válida.'], 422);
        }

        // Forzar capa territorial asignada al usuario official_media
        $tier = $user->isSuperAdmin()
            ? ($validated['media_tier'] ?? 'nacional')
            : (string) $user->media_tier;

        $provinceId = $user->isSuperAdmin()
            ? ($validated['province_id'] ?? null)
            : ($tier === 'nacional' ? ($validated['province_id'] ?? null) : $user->scope_province_id);

        $cantonId = $user->isSuperAdmin()
            ? ($validated['canton_id'] ?? null)
            : ($tier === 'cantonal' ? $user->scope_canton_id : ($validated['canton_id'] ?? null));

        if ($cantonId !== null && $provinceId !== null) {
            $validCanton = Canton::query()->where('id', (int) $cantonId)->where('province_id', (int) $provinceId)->exists();
            if (!$validCanton) {
                return response()->json(['error' => 'El cantón no pertenece a la provincia indicada.'], 422);
            }
        }

        $now = CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s');
        $bulletin = OfficialBulletin::query()->create([
            'author_user_id' => (int) $user->id,
            'media_tier' => $tier,
            'province_id' => $provinceId,
            'canton_id' => $cantonId,
            'title' => trim((string) $validated['title']),
            'body' => trim((string) $validated['body']),
            'source_reference_url' => $validated['source_reference_url'] ?? null,
            'severity' => $validated['severity'],
            'is_published' => true,
            'published_at' => $now,
        ]);

        $audit->log(
            actorUserId: (int) $user->id,
            actorRole: $user->role,
            action: 'bulletin.published',
            entityType: 'official_bulletin',
            entityId: (int) $bulletin->id,
            centerId: null,
            previousState: null,
            newState: [
                'media_tier' => $bulletin->media_tier,
                'severity' => $bulletin->severity,
                'province_id' => $bulletin->province_id,
                'canton_id' => $bulletin->canton_id,
            ],
            evidenceNotes: 'Boletín oficial publicado.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        $cacheInvalidator->bump('bulletins');
        $webhooks->dispatchEvent('bulletin.published', null, [
            'bulletin_id' => $bulletin->id,
            'title' => $bulletin->title,
            'severity' => $bulletin->severity,
            'media_tier' => $bulletin->media_tier,
        ]);

        return response()->json(['bulletin' => $bulletin], 201);
    }

    public function listRssSources(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $query = RssSource::query()
            ->with(['province:id,name', 'canton:id,name'])
            ->orderByDesc('created_at');

        if (!$user->isSuperAdmin()) {
            if ($user->media_tier === 'provincial' && $user->scope_province_id !== null) {
                $query->where('province_id', $user->scope_province_id);
            } elseif ($user->media_tier === 'cantonal' && $user->scope_canton_id !== null) {
                $query->where('canton_id', $user->scope_canton_id);
            }
        }

        return response()->json(['rss_sources' => $query->get()]);
    }

    public function createRssSource(Request $request, AuditLogger $audit): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $validated = $request->validate([
            'organization_name' => ['required', 'string', 'min:2', 'max:160'],
            'feed_url' => ['required', 'string', 'max:500', 'unique:rss_sources,feed_url'],
            'poll_interval_sec' => ['nullable', 'integer', 'min:120', 'max:3600'],
            'province_id' => ['nullable', 'integer', 'exists:provinces,id'],
            'canton_id' => ['nullable', 'integer', 'exists:cantons,id'],
        ]);

        $feedUrl = trim((string) $validated['feed_url']);
        if (!UrlGuard::validatePublicHttpsUrl($feedUrl)) {
            return response()->json(['error' => 'La URL del feed RSS debe ser HTTPS pública válida (anti-SSRF).'], 422);
        }

        $trustTier = match ($user->media_tier) {
            'nacional' => 'oficial_nacional',
            'provincial' => 'oficial_provincial',
            'cantonal' => 'oficial_cantonal',
            default => $user->isSuperAdmin() ? 'oficial_nacional' : 'comunitario_verificado',
        };

        $provinceId = $user->isSuperAdmin()
            ? ($validated['province_id'] ?? null)
            : ($user->media_tier === 'nacional' ? ($validated['province_id'] ?? null) : $user->scope_province_id);

        $cantonId = $user->isSuperAdmin()
            ? ($validated['canton_id'] ?? null)
            : ($user->media_tier === 'cantonal' ? $user->scope_canton_id : ($validated['canton_id'] ?? null));

        $now = CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s');

        $source = RssSource::query()->create([
            'owner_user_id' => (int) $user->id,
            'organization_name' => trim((string) $validated['organization_name']),
            'feed_url' => $feedUrl,
            'trust_tier' => $trustTier,
            'province_id' => $provinceId,
            'canton_id' => $cantonId,
            'status' => $user->isSuperAdmin() || $user->isOfficialMedia() ? 'active' : 'pending',
            'poll_interval_sec' => (int) ($validated['poll_interval_sec'] ?? 300),
            'verified_by' => (int) $user->id,
            'verified_at' => $now,
            'created_at' => $now,
        ]);

        $audit->log(
            actorUserId: (int) $user->id,
            actorRole: $user->role,
            action: 'rss_source.created',
            entityType: 'rss_source',
            entityId: (int) $source->id,
            centerId: null,
            previousState: null,
            newState: ['feed_url' => $source->feed_url, 'trust_tier' => $source->trust_tier, 'status' => $source->status],
            evidenceNotes: 'Fuente RSS registrada tras validación anti-SSRF.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        return response()->json(['rss_source' => $source], 201);
    }

    public function listCitizenReports(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $status = $request->query('status', 'pending_review');

        $query = CitizenReport::query()
            ->with(['province:id,name', 'canton:id,name', 'rssSource:id,organization_name,trust_tier', 'linkedCenter:id,slug,name'])
            ->orderByDesc('created_at');

        if (is_string($status) && in_array($status, ['pending_review', 'verified_published', 'linked_to_center', 'rejected'], true)) {
            $query->where('verification_status', $status);
        }

        if (!$user->isSuperAdmin()) {
            if ($user->media_tier === 'provincial' && $user->scope_province_id !== null) {
                $query->where(function ($q) use ($user): void {
                    $q->where('province_id', $user->scope_province_id)->orWhereNull('province_id');
                });
            } elseif ($user->media_tier === 'cantonal' && $user->scope_canton_id !== null) {
                $query->where(function ($q) use ($user): void {
                    $q->where('canton_id', $user->scope_canton_id)->orWhereNull('canton_id');
                });
            }
        }

        return response()->json(['reports' => $query->paginate(30)]);
    }

    public function reviewCitizenReport(
        Request $request,
        int $reportId,
        AuditLogger $audit,
        PublicCacheInvalidator $cacheInvalidator
    ): JsonResponse {
        /** @var User $user */
        $user = $request->user();

        $validated = $request->validate([
            'action' => ['required', Rule::in(['verify_publish', 'link_center', 'reject'])],
            'linked_center_id' => ['nullable', 'integer', 'exists:centers,id'],
            'notes' => ['required', 'string', 'min:4', 'max:1000'],
        ]);

        $report = CitizenReport::query()->findOrFail($reportId);

        if (!$user->isSuperAdmin()) {
            if ($user->media_tier === 'provincial' && $report->province_id !== null && (int) $report->province_id !== (int) $user->scope_province_id) {
                return response()->json(['error' => 'El reporte pertenece a otra provincia.'], 403);
            }
            if ($user->media_tier === 'cantonal' && $report->canton_id !== null && (int) $report->canton_id !== (int) $user->scope_canton_id) {
                return response()->json(['error' => 'El reporte pertenece a otro cantón.'], 403);
            }
        }

        $linkedCenterId = null;
        if ($validated['action'] === 'link_center') {
            if (empty($validated['linked_center_id'])) {
                return response()->json(['error' => 'Debes indicar linked_center_id para vincular a un centro.'], 422);
            }
            $centerExists = Center::query()
                ->publicVerified()
                ->where('id', (int) $validated['linked_center_id'])
                ->exists();
            if (!$centerExists) {
                return response()->json(['error' => 'Solo puedes vincular reportes a centros verificados.'], 422);
            }
            $linkedCenterId = (int) $validated['linked_center_id'];
        }

        $prev = [
            'verification_status' => $report->verification_status,
            'linked_center_id' => $report->linked_center_id,
        ];

        $newStatus = match ($validated['action']) {
            'verify_publish' => 'verified_published',
            'link_center' => 'linked_to_center',
            'reject' => 'rejected',
        };

        $now = CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s');
        $report->update([
            'verification_status' => $newStatus,
            'linked_center_id' => $linkedCenterId,
            'reviewed_by' => (int) $user->id,
            'reviewed_at' => $now,
            'review_notes' => trim((string) $validated['notes']),
        ]);

        $audit->log(
            actorUserId: (int) $user->id,
            actorRole: $user->role,
            action: "citizen_report.{$newStatus}",
            entityType: 'citizen_report',
            entityId: (int) $report->id,
            centerId: $linkedCenterId,
            previousState: $prev,
            newState: [
                'verification_status' => $newStatus,
                'linked_center_id' => $linkedCenterId,
            ],
            evidenceNotes: $report->review_notes,
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        $cacheInvalidator->bump('bulletins');

        return response()->json(['report' => $report->fresh()]);
    }
}
