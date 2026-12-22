<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Canton;
use App\Models\Center;
use App\Models\User;
use App\Services\Cache\PublicCacheInvalidator;
use App\Services\Integrations\RedirPageClient;
use App\Services\Integrations\WebhookDispatcher;
use App\Services\Security\AuditLogger;
use App\Services\Verification\SriMcpClient;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class SuperAdminController extends Controller
{
    public function listApplications(Request $request): JsonResponse
    {
        $status = $request->query('status');
        $query = Center::query()
            ->with(['province:id,name', 'canton:id,name', 'validator:id,full_name,email'])
            ->orderByDesc('created_at');

        if (is_string($status) && in_array($status, ['pending', 'needs_info', 'verified', 'rejected'], true)) {
            $query->where('verification_status', $status);
        }

        $paginator = $query->paginate(25);
        $paginator->getCollection()->transform(static function (Center $center): Center {
            return $center->makeVisible([
                'ruc_or_id',
                'representative_name',
                'representative_email',
                'representative_phone',
                'sri_verification_json',
            ]);
        });

        return response()->json([
            'centers' => $paginator,
        ]);
    }

    public function downloadSupportDocument(Request $request, int $centerId, AuditLogger $audit): StreamedResponse|JsonResponse
    {
        $center = Center::query()->findOrFail($centerId);
        $disk = Storage::disk((string) config('ayuda.uploads.private_docs_disk', 'private_docs'));

        if (!$disk->exists($center->support_document_path)) {
            return response()->json(['error' => 'Documento de respaldo no encontrado en bóveda privada.'], 404);
        }

        $actor = $request->user();
        $audit->log(
            actorUserId: (int) $actor->id,
            actorRole: $actor->role,
            action: 'center.support_doc_downloaded',
            entityType: 'center',
            entityId: (int) $center->id,
            centerId: (int) $center->id,
            previousState: null,
            newState: ['mime' => $center->support_document_mime],
            evidenceNotes: 'Descarga auditada de documento de respaldo.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        return $disk->download(
            $center->support_document_path,
            'respaldo-' . $center->slug . '.' . pathinfo($center->support_document_path, PATHINFO_EXTENSION)
        );
    }

    public function verifySri(Request $request, int $centerId, SriMcpClient $sriMcp, AuditLogger $audit): JsonResponse
    {
        $center = Center::query()->findOrFail($centerId);
        $result = $sriMcp->verify($center->ruc_or_id);

        $center->update([
            'sri_verification_json' => $result,
        ]);

        $actor = $request->user();
        $audit->log(
            actorUserId: (int) $actor->id,
            actorRole: $actor->role,
            action: 'center.sri_verified',
            entityType: 'center',
            entityId: (int) $center->id,
            centerId: (int) $center->id,
            previousState: null,
            newState: $result,
            evidenceNotes: 'Consulta RUC/Cédula ejecutada.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        return response()->json([
            'center_id' => $center->id,
            'ruc_or_id' => $center->ruc_or_id,
            'sri_verification' => $result,
        ]);
    }

    public function reviewApplication(
        Request $request,
        int $centerId,
        AuditLogger $audit,
        PublicCacheInvalidator $cacheInvalidator,
        WebhookDispatcher $webhooks,
        RedirPageClient $redirClient
    ): JsonResponse {
        $validated = $request->validate([
            'decision' => ['required', Rule::in(['verify', 'needs_info', 'reject'])],
            'notes' => ['required', 'string', 'min:5', 'max:1000'],
        ]);

        $center = Center::query()->findOrFail($centerId);
        $actor = $request->user();
        $now = CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s');

        $previousState = [
            'verification_status' => $center->verification_status,
            'validation_notes' => $center->validation_notes,
        ];

        $newStatus = match ($validated['decision']) {
            'verify' => 'verified',
            'needs_info' => 'needs_info',
            'reject' => 'rejected',
        };

        $generatedTempPassword = null;
        $adminUser = null;

        DB::transaction(function () use (
            $center,
            $actor,
            $now,
            $newStatus,
            $validated,
            $previousState,
            $audit,
            &$generatedTempPassword,
            &$adminUser
        ): void {
            $center->update([
                'verification_status' => $newStatus,
                'validated_by' => (int) $actor->id,
                'validated_at' => $now,
                'validation_notes' => trim((string) $validated['notes']),
            ]);

            if ($newStatus === 'verified') {
                $existingAdmin = User::query()
                    ->where('email', $center->representative_email)
                    ->first();

                if ($existingAdmin === null) {
                    $generatedTempPassword = Str::password(16, true, true, true, false);
                    $adminUser = User::query()->create([
                        'center_id' => $center->id,
                        'organization_name' => $center->name,
                        'full_name' => $center->representative_name,
                        'email' => $center->representative_email,
                        'phone' => $center->representative_phone,
                        'password' => Hash::make($generatedTempPassword),
                        'role' => 'center_admin',
                        'status' => 'active',
                        'must_change_password' => true,
                        'created_by' => (int) $actor->id,
                    ]);
                } else {
                    $existingAdmin->update([
                        'center_id' => $existingAdmin->center_id ?? $center->id,
                        'status' => 'active',
                    ]);
                    $adminUser = $existingAdmin;
                }
            }

            $audit->log(
                actorUserId: (int) $actor->id,
                actorRole: $actor->role,
                action: "center.{$newStatus}",
                entityType: 'center',
                entityId: (int) $center->id,
                centerId: (int) $center->id,
                previousState: $previousState,
                newState: [
                    'verification_status' => $newStatus,
                    'validation_notes' => $center->validation_notes,
                    'center_admin_user_id' => $adminUser?->id,
                ],
                evidenceNotes: $center->validation_notes,
                ipAddress: $request->ip(),
                userAgent: $request->userAgent()
            );
        });

        $cacheInvalidator->bump('centers');

        if ($newStatus === 'verified') {
            // Generación opcional y resiliente de enlace corto dinámico + QR en redir.page (no bloquea la aprobación)
            if (empty($center->short_url)) {
                $qrInfo = $redirClient->createCenterShortLinkAndQr($center);
                if ($qrInfo !== null) {
                    $center->update([
                        'redir_link_id' => $qrInfo['redir_link_id'],
                        'short_url' => $qrInfo['short_url'],
                        'qr_image_url' => $qrInfo['qr_image_url'],
                        'qr_updated_at' => $now,
                    ]);
                }
            }

            $webhooks->dispatchEvent('center.verified', (int) $center->id, [
                'center_id' => $center->id,
                'slug' => $center->slug,
                'short_url' => $center->short_url,
                'name' => $center->name,
                'province_id' => $center->province_id,
                'canton_id' => $center->canton_id,
            ]);
        }

        return response()->json([
            'message' => 'Decisión registrada en auditoría inmutable.',
            'center' => $center->fresh(['province:id,name', 'canton:id,name']),
            'provisioned_center_admin' => $adminUser !== null ? [
                'id' => $adminUser->id,
                'email' => $adminUser->email,
                'temporary_password' => $generatedTempPassword,
                'must_change_password' => $adminUser->must_change_password,
            ] : null,
        ]);
    }

    public function listOfficialMedia(): JsonResponse
    {
        $mediaUsers = User::query()
            ->where('role', 'official_media')
            ->orderByDesc('created_at')
            ->get([
                'id',
                'organization_name',
                'full_name',
                'email',
                'phone',
                'media_tier',
                'scope_province_id',
                'scope_canton_id',
                'status',
                'last_login_at',
                'created_at',
            ]);

        return response()->json(['official_media_users' => $mediaUsers]);
    }

    public function createOfficialMedia(Request $request, AuditLogger $audit): JsonResponse
    {
        $validated = $request->validate([
            'organization_name' => ['required', 'string', 'min:2', 'max:160'],
            'full_name' => ['required', 'string', 'min:3', 'max:150'],
            'email' => ['required', 'email', 'max:190', 'unique:users,email'],
            'phone' => ['nullable', 'string', 'max:30'],
            'media_tier' => ['required', Rule::in(['nacional', 'provincial', 'cantonal'])],
            'scope_province_id' => ['nullable', 'integer', 'exists:provinces,id'],
            'scope_canton_id' => ['nullable', 'integer', 'exists:cantons,id'],
        ]);

        if ($validated['media_tier'] === 'provincial' && empty($validated['scope_province_id'])) {
            return response()->json(['error' => 'Un medio provincial requiere scope_province_id.'], 422);
        }

        if ($validated['media_tier'] === 'cantonal') {
            if (empty($validated['scope_province_id']) || empty($validated['scope_canton_id'])) {
                return response()->json(['error' => 'Un medio cantonal requiere scope_province_id y scope_canton_id.'], 422);
            }
            $validCanton = Canton::query()
                ->where('id', (int) $validated['scope_canton_id'])
                ->where('province_id', (int) $validated['scope_province_id'])
                ->exists();
            if (!$validCanton) {
                return response()->json(['error' => 'El cantón no corresponde a la provincia indicada.'], 422);
            }
        }

        $actor = $request->user();
        $tempPassword = Str::password(16, true, true, true, false);

        $mediaUser = User::query()->create([
            'organization_name' => trim((string) $validated['organization_name']),
            'full_name' => trim((string) $validated['full_name']),
            'email' => strtolower(trim((string) $validated['email'])),
            'phone' => isset($validated['phone']) ? trim((string) $validated['phone']) : null,
            'password' => Hash::make($tempPassword),
            'role' => 'official_media',
            'media_tier' => $validated['media_tier'],
            'scope_province_id' => $validated['media_tier'] === 'nacional' ? null : (int) $validated['scope_province_id'],
            'scope_canton_id' => $validated['media_tier'] === 'cantonal' ? (int) $validated['scope_canton_id'] : null,
            'status' => 'active',
            'must_change_password' => true,
            'created_by' => (int) $actor->id,
        ]);

        $audit->log(
            actorUserId: (int) $actor->id,
            actorRole: $actor->role,
            action: 'official_media.created',
            entityType: 'user',
            entityId: (int) $mediaUser->id,
            centerId: null,
            previousState: null,
            newState: [
                'media_tier' => $mediaUser->media_tier,
                'scope_province_id' => $mediaUser->scope_province_id,
                'scope_canton_id' => $mediaUser->scope_canton_id,
                'organization_name' => $mediaUser->organization_name,
            ],
            evidenceNotes: 'Usuario de medio oficial provisionado con privilegios por capa territorial.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        return response()->json([
            'user' => $mediaUser,
            'temporary_password' => $tempPassword,
        ], 201);
    }

    public function updateOfficialMediaStatus(Request $request, int $userId, AuditLogger $audit): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', Rule::in(['active', 'suspended'])],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $mediaUser = User::query()
            ->where('role', 'official_media')
            ->findOrFail($userId);

        $prev = ['status' => $mediaUser->status];
        $mediaUser->update(['status' => $validated['status']]);

        if ($validated['status'] === 'suspended') {
            DB::table('sessions')->where('user_id', $mediaUser->id)->delete();
        }

        $actor = $request->user();
        $audit->log(
            actorUserId: (int) $actor->id,
            actorRole: $actor->role,
            action: 'official_media.status_changed',
            entityType: 'user',
            entityId: (int) $mediaUser->id,
            centerId: null,
            previousState: $prev,
            newState: ['status' => $mediaUser->status],
            evidenceNotes: $validated['notes'] ?? null,
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        return response()->json(['user' => $mediaUser]);
    }

    public function listAuditLogs(Request $request): JsonResponse
    {
        $query = AuditLog::query()->orderByDesc('id');

        if ($request->filled('entity_type')) {
            $query->where('entity_type', (string) $request->query('entity_type'));
        }
        if ($request->filled('center_id')) {
            $query->where('center_id', (int) $request->query('center_id'));
        }
        if ($request->filled('action')) {
            $query->where('action', (string) $request->query('action'));
        }

        return response()->json([
            'audit_logs' => $query->paginate(40),
        ]);
    }
}
