<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CenterNeed;
use App\Models\User;
use App\Services\Cache\PublicCacheInvalidator;
use App\Services\Integrations\WebhookDispatcher;
use App\Services\Security\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class NeedController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        if ($user->center_id === null) {
            return response()->json(['error' => 'Cuenta sin centro asignado.'], 403);
        }

        $needs = CenterNeed::query()
            ->where('center_id', $user->center_id)
            ->orderByRaw("FIELD(urgency, 'critica', 'alta', 'media', 'cubierta')")
            ->orderByDesc('updated_at')
            ->get();

        return response()->json(['needs' => $needs]);
    }

    public function store(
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
            'category' => ['required', Rule::in(['agua', 'alimentos', 'medicina', 'ropa', 'voluntarios', 'logistica'])],
            'item_name' => ['required', 'string', 'min:2', 'max:120'],
            'description' => ['nullable', 'string', 'max:255'],
            'urgency' => ['required', Rule::in(['critica', 'alta', 'media', 'cubierta'])],
            'quantity_needed' => ['nullable', 'string', 'max:80'],
            'stock_notes' => ['nullable', 'string', 'max:160'],
        ]);

        $need = CenterNeed::query()->create([
            'center_id' => $user->center_id,
            'category' => $validated['category'],
            'item_name' => trim((string) $validated['item_name']),
            'description' => isset($validated['description']) ? trim((string) $validated['description']) : null,
            'urgency' => $validated['urgency'],
            'quantity_needed' => isset($validated['quantity_needed']) ? trim((string) $validated['quantity_needed']) : null,
            'stock_notes' => isset($validated['stock_notes']) ? trim((string) $validated['stock_notes']) : null,
            'updated_by' => (int) $user->id,
        ]);

        $audit->log(
            actorUserId: (int) $user->id,
            actorRole: $user->role,
            action: 'need.created',
            entityType: 'center_need',
            entityId: (int) $need->id,
            centerId: (int) $user->center_id,
            previousState: null,
            newState: $need->toArray(),
            evidenceNotes: 'Necesidad creada.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        $cacheInvalidator->bump('centers');
        $webhooks->dispatchEvent('need.updated', (int) $user->center_id, $need->toArray());

        return response()->json(['need' => $need], 201);
    }

    public function update(
        Request $request,
        int $needId,
        AuditLogger $audit,
        PublicCacheInvalidator $cacheInvalidator,
        WebhookDispatcher $webhooks
    ): JsonResponse {
        /** @var User $user */
        $user = $request->user();
        $need = CenterNeed::query()
            ->where('center_id', $user->center_id)
            ->findOrFail($needId);

        $validated = $request->validate([
            'category' => ['sometimes', Rule::in(['agua', 'alimentos', 'medicina', 'ropa', 'voluntarios', 'logistica'])],
            'item_name' => ['sometimes', 'string', 'min:2', 'max:120'],
            'description' => ['sometimes', 'nullable', 'string', 'max:255'],
            'urgency' => ['sometimes', Rule::in(['critica', 'alta', 'media', 'cubierta'])],
            'quantity_needed' => ['sometimes', 'nullable', 'string', 'max:80'],
            'stock_notes' => ['sometimes', 'nullable', 'string', 'max:160'],
        ]);

        $prev = $need->toArray();
        $validated['updated_by'] = (int) $user->id;
        $need->update($validated);

        $audit->log(
            actorUserId: (int) $user->id,
            actorRole: $user->role,
            action: 'need.updated',
            entityType: 'center_need',
            entityId: (int) $need->id,
            centerId: (int) $user->center_id,
            previousState: $prev,
            newState: $need->fresh()?->toArray(),
            evidenceNotes: 'Necesidad actualizada.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        $cacheInvalidator->bump('centers');
        $webhooks->dispatchEvent('need.updated', (int) $user->center_id, $need->toArray());

        return response()->json(['need' => $need->fresh()]);
    }

    public function destroy(
        Request $request,
        int $needId,
        AuditLogger $audit,
        PublicCacheInvalidator $cacheInvalidator
    ): JsonResponse {
        /** @var User $user */
        $user = $request->user();
        $need = CenterNeed::query()
            ->where('center_id', $user->center_id)
            ->findOrFail($needId);

        $prev = $need->toArray();
        $need->delete();

        $audit->log(
            actorUserId: (int) $user->id,
            actorRole: $user->role,
            action: 'need.deleted',
            entityType: 'center_need',
            entityId: $needId,
            centerId: (int) $user->center_id,
            previousState: $prev,
            newState: null,
            evidenceNotes: 'Necesidad eliminada.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        $cacheInvalidator->bump('centers');

        return response()->json(['message' => 'Necesidad eliminada.']);
    }
}
