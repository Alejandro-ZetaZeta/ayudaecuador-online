<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ApiClient;
use App\Models\Center;
use App\Models\User;
use App\Models\Webhook;
use App\Services\Cache\PublicCacheInvalidator;
use App\Services\Integrations\RedirPageClient;
use App\Services\Integrations\WebhookDispatcher;
use App\Services\Security\AuditLogger;
use App\Services\Security\UrlGuard;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class CenterAdminController extends Controller
{
    public function showCenter(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        if ($user->center_id === null) {
            return response()->json(['error' => 'Cuenta sin centro asignado.'], 403);
        }

        $center = Center::query()
            ->with(['province:id,name', 'canton:id,name', 'needs', 'updates' => fn ($q) => $q->orderByDesc('created_at')->limit(20)])
            ->findOrFail($user->center_id);

        return response()->json(['center' => $center]);
    }

    public function updateCenterProfile(
        Request $request,
        AuditLogger $audit,
        PublicCacheInvalidator $cacheInvalidator,
        WebhookDispatcher $webhooks
    ): JsonResponse {
        /** @var User $user */
        $user = $request->user();
        if ($user->center_id === null) {
            return response()->json(['error' => 'Cuenta sin centro asignado.'], 403);
        }

        $validated = $request->validate([
            'operational_status' => ['sometimes', Rule::in(['activo', 'saturado', 'cerrado_temporal'])],
            'operating_hours' => ['sometimes', 'nullable', 'string', 'max:255'],
            'public_contact_phone' => ['sometimes', 'nullable', 'string', 'max:30'],
            'reference_notes' => ['sometimes', 'nullable', 'string', 'max:255'],
        ]);

        $center = Center::query()->findOrFail($user->center_id);
        $prev = [
            'operational_status' => $center->operational_status,
            'operating_hours' => $center->operating_hours,
            'public_contact_phone' => $center->public_contact_phone,
        ];

        $center->update($validated);

        $audit->log(
            actorUserId: (int) $user->id,
            actorRole: $user->role,
            action: 'center.profile_updated',
            entityType: 'center',
            entityId: (int) $center->id,
            centerId: (int) $center->id,
            previousState: $prev,
            newState: $validated,
            evidenceNotes: 'Actualización operativa desde backoffice del centro.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        $cacheInvalidator->bump('centers');
        $webhooks->dispatchEvent('center.status_changed', (int) $center->id, [
            'slug' => $center->slug,
            'operational_status' => $center->operational_status,
            'operating_hours' => $center->operating_hours,
        ]);

        return response()->json(['center' => $center->fresh()]);
    }

    public function listStaff(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $staff = User::query()
            ->where('center_id', $user->center_id)
            ->whereIn('role', ['center_admin', 'coordinator', 'reporter'])
            ->orderByDesc('created_at')
            ->get(['id', 'full_name', 'email', 'phone', 'role', 'status', 'last_login_at', 'created_at']);

        return response()->json(['staff' => $staff]);
    }

    public function createStaff(Request $request, AuditLogger $audit): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        if ($user->center_id === null) {
            return response()->json(['error' => 'Cuenta sin centro asignado.'], 403);
        }

        $validated = $request->validate([
            'full_name' => ['required', 'string', 'min:3', 'max:150'],
            'email' => ['required', 'email', 'max:190', 'unique:users,email'],
            'phone' => ['nullable', 'string', 'max:30'],
            'role' => ['required', Rule::in(['coordinator', 'reporter'])],
        ]);

        $tempPassword = Str::password(14, true, true, true, false);
        $staffUser = User::query()->create([
            'center_id' => $user->center_id,
            'organization_name' => $user->organization_name,
            'full_name' => trim((string) $validated['full_name']),
            'email' => strtolower(trim((string) $validated['email'])),
            'phone' => isset($validated['phone']) ? trim((string) $validated['phone']) : null,
            'password' => Hash::make($tempPassword),
            'role' => $validated['role'],
            'status' => 'active',
            'must_change_password' => true,
            'created_by' => (int) $user->id,
        ]);

        $audit->log(
            actorUserId: (int) $user->id,
            actorRole: $user->role,
            action: 'center_staff.created',
            entityType: 'user',
            entityId: (int) $staffUser->id,
            centerId: (int) $user->center_id,
            previousState: null,
            newState: ['role' => $staffUser->role, 'email' => $staffUser->email],
            evidenceNotes: 'Personal de centro creado por center_admin.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        return response()->json([
            'user' => $staffUser,
            'temporary_password' => $tempPassword,
        ], 201);
    }

    public function updateStaffStatus(Request $request, int $staffId, AuditLogger $audit): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $validated = $request->validate([
            'status' => ['required', Rule::in(['active', 'suspended'])],
        ]);

        $target = User::query()
            ->where('center_id', $user->center_id)
            ->whereIn('role', ['coordinator', 'reporter'])
            ->findOrFail($staffId);

        $prev = ['status' => $target->status];
        $target->update(['status' => $validated['status']]);

        if ($validated['status'] === 'suspended') {
            DB::table('sessions')->where('user_id', $target->id)->delete();
        }

        $audit->log(
            actorUserId: (int) $user->id,
            actorRole: $user->role,
            action: 'center_staff.status_changed',
            entityType: 'user',
            entityId: (int) $target->id,
            centerId: (int) $user->center_id,
            previousState: $prev,
            newState: ['status' => $target->status],
            evidenceNotes: 'Estado actualizado y sesiones revocadas si aplica.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        return response()->json(['user' => $target]);
    }

    public function listApiClients(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $clients = ApiClient::query()
            ->where('center_id', $user->center_id)
            ->orderByDesc('created_at')
            ->get();

        return response()->json(['api_clients' => $clients]);
    }

    public function createApiClient(Request $request, AuditLogger $audit): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $validated = $request->validate([
            'organization_name' => ['required', 'string', 'min:2', 'max:150'],
            'scopes' => ['required', 'array', 'min:1'],
            'scopes.*' => [Rule::in(['centers:read', 'needs:write', 'updates:write'])],
            'rate_limit_per_min' => ['nullable', 'integer', 'min:10', 'max:300'],
        ]);

        $plainToken = 'aec_' . Str::random(44);
        $now = CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s');

        $client = ApiClient::query()->create([
            'center_id' => $user->center_id,
            'organization_name' => trim((string) $validated['organization_name']),
            'key_prefix' => substr($plainToken, 0, 12),
            'token_hash' => hash('sha256', $plainToken),
            'scopes_json' => array_values(array_unique($validated['scopes'])),
            'rate_limit_per_min' => (int) ($validated['rate_limit_per_min'] ?? 60),
            'status' => 'active',
            'created_by' => (int) $user->id,
            'created_at' => $now,
        ]);

        $audit->log(
            actorUserId: (int) $user->id,
            actorRole: $user->role,
            action: 'api_client.created',
            entityType: 'api_client',
            entityId: (int) $client->id,
            centerId: (int) $user->center_id,
            previousState: null,
            newState: ['key_prefix' => $client->key_prefix, 'scopes' => $client->scopes_json],
            evidenceNotes: 'Token Partner API emitido (solo hash SHA-256 almacenado).',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        return response()->json([
            'api_client' => $client,
            'plain_token_once' => $plainToken,
        ], 201);
    }

    public function listWebhooks(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $webhooks = Webhook::query()
            ->where('center_id', $user->center_id)
            ->orderByDesc('created_at')
            ->get();

        return response()->json(['webhooks' => $webhooks]);
    }

    public function createWebhook(Request $request, AuditLogger $audit): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $validated = $request->validate([
            'organization_name' => ['required', 'string', 'min:2', 'max:150'],
            'target_url' => ['required', 'string', 'max:500'],
            'events' => ['required', 'array', 'min:1'],
            'events.*' => [Rule::in(['center.verified', 'center.status_changed', 'need.updated', 'update.published', 'bulletin.published', '*'])],
        ]);

        $url = trim((string) $validated['target_url']);
        if (!UrlGuard::validatePublicHttpsUrl($url)) {
            return response()->json(['error' => 'target_url debe ser HTTPS pública válida (anti-SSRF).'], 422);
        }

        $hmacSecret = 'whsec_' . Str::random(40);
        $now = CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s');

        $webhook = Webhook::query()->create([
            'center_id' => $user->center_id,
            'organization_name' => trim((string) $validated['organization_name']),
            'target_url' => $url,
            'hmac_secret_encrypted' => Crypt::encryptString($hmacSecret),
            'events_json' => array_values(array_unique($validated['events'])),
            'is_active' => true,
            'created_by' => (int) $user->id,
            'created_at' => $now,
        ]);

        $audit->log(
            actorUserId: (int) $user->id,
            actorRole: $user->role,
            action: 'webhook.created',
            entityType: 'webhook',
            entityId: (int) $webhook->id,
            centerId: (int) $user->center_id,
            previousState: null,
            newState: ['target_url' => $webhook->target_url, 'events' => $webhook->events_json],
            evidenceNotes: 'Webhook saliente configurado con secreto HMAC cifrado.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        return response()->json([
            'webhook' => $webhook,
            'hmac_secret_once' => $hmacSecret,
        ], 201);
    }

    /**
     * Genera los datos del cartel QR imprimible del centro (para puerta o cajas).
     * Si aún no tiene enlace en redir.page, intenta crearlo de forma resiliente.
     */
    public function qrPoster(Request $request, RedirPageClient $redirClient): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        if ($user->center_id === null) {
            return response()->json(['error' => 'Cuenta sin centro asignado.'], 403);
        }

        $center = Center::query()->with(['province:id,name', 'canton:id,name'])->findOrFail($user->center_id);
        if (empty($center->short_url) && $center->verification_status === 'verified') {
            $qrInfo = $redirClient->createCenterShortLinkAndQr($center);
            if ($qrInfo !== null) {
                $center->update([
                    'redir_link_id' => $qrInfo['redir_link_id'],
                    'short_url' => $qrInfo['short_url'],
                    'qr_image_url' => $qrInfo['qr_image_url'],
                    'qr_updated_at' => CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s'),
                ]);
                $center->refresh();
            }
        }

        $fallbackUrl = rtrim((string) config('app.url', 'https://ayudaecuador.online'), '/')
            . '/centro/' . rawurlencode($center->slug);

        return response()->json([
            'center_slug' => $center->slug,
            'center_name' => $center->name,
            'province' => $center->province?->name,
            'canton' => $center->canton?->name,
            'address_line' => $center->address_line,
            'operating_hours' => $center->operating_hours,
            'target_url' => $fallbackUrl,
            'short_url' => $center->short_url,
            'qr_image_url' => $center->qr_image_url,
            'redir_configured' => $redirClient->isConfigured(),
        ]);
    }

    /**
     * Resumen de analíticas de clics/escaneos (cacheado en APCu/Redis 5-15 min).
     */
    public function qrAnalytics(Request $request, RedirPageClient $redirClient): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        if ($user->center_id === null) {
            return response()->json(['error' => 'Cuenta sin centro asignado.'], 403);
        }

        $center = Center::query()->findOrFail($user->center_id);
        if (empty($center->redir_link_id)) {
            return response()->json([
                'configured' => $redirClient->isConfigured(),
                'has_link' => false,
                'analytics' => null,
            ]);
        }

        $analytics = $redirClient->getLinkAnalytics((string) $center->redir_link_id);

        return response()->json([
            'configured' => $redirClient->isConfigured(),
            'has_link' => true,
            'short_url' => $center->short_url,
            'analytics' => $analytics,
        ]);
    }
}
