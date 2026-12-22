<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Integrations;

use App\Http\Controllers\Controller;
use App\Models\CenterNeed;
use App\Services\Cache\PublicCacheInvalidator;
use App\Services\Integrations\WebhookDispatcher;
use App\Services\Security\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class BulkSyncController extends Controller
{
    private const ALLOWED_CATEGORIES = ['agua', 'alimentos', 'medicina', 'ropa', 'voluntarios', 'logistica'];
    private const ALLOWED_URGENCIES = ['critica', 'alta', 'media', 'cubierta'];

    public function syncNeeds(
        Request $request,
        AuditLogger $audit,
        PublicCacheInvalidator $cacheInvalidator,
        WebhookDispatcher $webhooks
    ): JsonResponse {
        $client = $request->attributes->get('partner_client');
        if ($client === null) {
            return response()->json(['error' => 'Cliente API no resuelto.'], 401);
        }

        $centerId = $client->center_id !== null
            ? (int) $client->center_id
            : (int) $request->input('center_id', 0);

        if ($centerId <= 0) {
            return response()->json(['error' => 'Se requiere center_id asociado al token o especificado en la petición.'], 422);
        }

        $items = $this->parsePayloadItems($request);
        if ($items === []) {
            return response()->json(['error' => 'No se encontraron ítems válidos en JSON o CSV.'], 422);
        }

        $actorUserId = (int) $client->created_by;
        $processed = 0;

        DB::transaction(function () use ($items, $centerId, $actorUserId, &$processed): void {
            foreach (array_slice($items, 0, 100) as $row) {
                $cat = strtolower(trim((string) ($row['category'] ?? '')));
                $urg = strtolower(trim((string) ($row['urgency'] ?? 'media')));
                $name = trim((string) ($row['item_name'] ?? ''));

                if ($name === '' || !in_array($cat, self::ALLOWED_CATEGORIES, true) || !in_array($urg, self::ALLOWED_URGENCIES, true)) {
                    continue;
                }

                $existing = CenterNeed::query()
                    ->where('center_id', $centerId)
                    ->where('category', $cat)
                    ->where('item_name', mb_substr($name, 0, 120))
                    ->first();

                $attrs = [
                    'urgency' => $urg,
                    'quantity_needed' => isset($row['quantity_needed']) ? mb_substr(trim((string) $row['quantity_needed']), 0, 80) : null,
                    'description' => isset($row['description']) ? mb_substr(trim((string) $row['description']), 0, 255) : null,
                    'stock_notes' => isset($row['stock_notes']) ? mb_substr(trim((string) $row['stock_notes']), 0, 160) : null,
                    'updated_by' => $actorUserId,
                ];

                if ($existing !== null) {
                    $existing->update($attrs);
                } else {
                    CenterNeed::query()->create(array_merge($attrs, [
                        'center_id' => $centerId,
                        'category' => $cat,
                        'item_name' => mb_substr($name, 0, 120),
                    ]));
                }
                $processed++;
            }
        });

        $audit->log(
            actorUserId: $actorUserId,
            actorRole: 'partner_api',
            action: 'needs.bulk_synced',
            entityType: 'center',
            entityId: $centerId,
            centerId: $centerId,
            previousState: null,
            newState: ['items_processed' => $processed, 'api_client_id' => $client->id],
            evidenceNotes: 'Sincronización masiva vía Partner API v1.',
            ipAddress: $request->ip(),
            userAgent: $request->userAgent()
        );

        $cacheInvalidator->bump('centers');
        $webhooks->dispatchEvent('need.updated', $centerId, ['bulk_synced' => $processed]);

        return response()->json([
            'center_id' => $centerId,
            'processed' => $processed,
        ]);
    }

    /** @return list<array<string, mixed>> */
    private function parsePayloadItems(Request $request): array
    {
        $jsonItems = $request->input('items');
        if (is_array($jsonItems)) {
            return $jsonItems;
        }

        $csvText = (string) ($request->input('csv') ?? '');
        if ($csvText === '' && str_contains(strtolower((string) $request->header('Content-Type', '')), 'text/csv')) {
            $csvText = $request->getContent();
        }

        if (trim($csvText) === '') {
            return [];
        }

        $lines = preg_split('/\r\n|\r|\n/', trim($csvText)) ?: [];
        if (count($lines) < 2) {
            return [];
        }

        $headers = array_map(static fn ($h) => trim((string) $h), str_getcsv((string) array_shift($lines)));
        $out = [];
        foreach ($lines as $line) {
            if (trim($line) === '') {
                continue;
            }
            $cols = str_getcsv($line);
            $row = [];
            foreach ($headers as $idx => $key) {
                $row[$key] = $cols[$idx] ?? null;
            }
            $out[] = $row;
        }

        return $out;
    }
}
