<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CenterUpdate;
use App\Models\User;
use App\Services\Cache\PublicCacheInvalidator;
use App\Services\Integrations\WebhookDispatcher;
use App\Services\Security\AuditLogger;
use App\Services\Security\MediaSanitizer;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class UpdateController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        if ($user->center_id === null) {
            return response()->json(['error' => 'Cuenta sin centro asignado.'], 403);
        }

        $updates = CenterUpdate::query()
            ->where('center_id', $user->center_id)
            ->with('author:id,full_name,role')
            ->orderByDesc('created_at')
            ->limit(50)
            ->get();

        return response()->json(['updates' => $updates]);
    }

    public function store(
        Request $request,
        MediaSanitizer $sanitizer,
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
            'update_type' => ['required', Rule::in(['recepcion', 'entrega', 'aviso_operativo'])],
            'message' => ['required', 'string', 'min:5', 'max:500'],
            'photo' => ['nullable', 'file', 'max:4096'],
        ]);

        $photoPath = null;
        if ($request->hasFile('photo')) {
            $stored = $sanitizer->storePublicUpdatePhoto($request->file('photo'));
            $photoPath = $stored['path'];
        }

        $now = CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s');
        $update = CenterUpdate::query()->create([
            'center_id' => $user->center_id,
            'author_id' => (int) $user->id,
            'update_type' => $validated['update_type'],
            'message' => trim((string) $validated['message']),
            'photo_path' => $photoPath,
            'is_visible' => true,
            'created_at' => $now,
        ]);

        $audit->log(
            actorUserId: (int) $user->id,
            actorRole: $user->role,
            action: 'center_update.published',
            entityType: 'center_update',
            entityId: (int) $update->id,
            centerId: (int) $user->center_id,
            previousState: null,
            newState: $update->toArray(),
            evidenceNotes: $photoPath !== null ? 'Avance publicado con foto sanitizada sin EXIF.' : 'Avance operativo publicado.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        $cacheInvalidator->bump('centers');
        $webhooks->dispatchEvent('update.published', (int) $user->center_id, $update->toArray());

        return response()->json(['update' => $update], 201);
    }
}
