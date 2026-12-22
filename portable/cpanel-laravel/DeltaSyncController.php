<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * Subnodo Auxiliar Semi-Offline (PHP 8.4 / Laravel / cPanel 2 GB RAM / 30 Entry Processes).
 * - Cero Redis ni daemons residentes: caché de archivo + cola SQL acotada.
 * - Resolución determinista: jamás sobrescribe estados terminales (revoked, delivered_verified).
 * - Lotes de sincronización <= 25 deltas con backoff exponencial.
 */
class DeltaSyncController extends Controller
{
    private const MAX_BATCH = 25;
    private const TERMINAL_STATES = ['revoked', 'custody_closed', 'delivered_verified', 'identity_revoked'];
    private const MAX_FUTURE_SKEW_MS = 900_000; // 15 min

    public function enqueueLocalDelta(Request $request): JsonResponse
    {
        $data = $request->validate([
            'event_id'        => 'required|string|max:64',
            'idempotency_key' => 'required|string|max:96',
            'entity_type'     => 'required|in:center,incident,identity,custody_lot,alert',
            'entity_id'       => 'required|string|max:80',
            'prev_state'      => 'required|string|max:48',
            'next_state'      => 'required|string|max:48',
            'hlc_wall_ms'     => 'required|integer',
            'hlc_logical'     => 'required|integer|min:0',
            'actor_did'       => 'required|string|max:128',
            'actor_role'      => 'required|string|max:32',
            'reason'          => 'required|string|max:180',
        ]);

        $nowMs = (int) round(microtime(true) * 1000);
        if ($data['hlc_wall_ms'] > $nowMs + self::MAX_FUTURE_SKEW_MS) {
            return response()->json(['error' => 'Desfase de reloj futuro > 15 min'], 422);
        }

        $exists = DB::table('sync_outbox_deltas')
            ->where('idempotency_key', $data['idempotency_key'])
            ->exists();
        if ($exists) {
            return response()->json(['status' => 'duplicate_ignored'], 200);
        }

        $entityKey = $data['entity_type'] . ':' . $data['entity_id'];
        $current = DB::table('federated_entities')->where('entity_key', $entityKey)->first();

        // Protección estricta de estados terminales (custodia cerrada / revocación)
        if ($current && (int) $current->is_terminal === 1 && $current->current_state !== $data['next_state']) {
            return response()->json([
                'status' => 'rejected_terminal_state',
                'effective_state' => $current->current_state,
            ], 409);
        }

        $payloadHash = hash('sha256', implode('|', [
            $data['event_id'],
            $data['idempotency_key'],
            $entityKey,
            $data['next_state'],
            $data['hlc_wall_ms'],
            $data['hlc_logical'],
        ]));

        DB::transaction(function () use ($data, $entityKey, $payloadHash): void {
            DB::table('sync_outbox_deltas')->insert([
                'event_id'        => $data['event_id'],
                'idempotency_key' => $data['idempotency_key'],
                'entity_type'     => $data['entity_type'],
                'entity_id'       => $data['entity_id'],
                'prev_state'      => $data['prev_state'],
                'next_state'      => $data['next_state'],
                'hlc_wall_ms'     => $data['hlc_wall_ms'],
                'hlc_logical'     => $data['hlc_logical'],
                'origin_node_id'  => (string) config('ayudaec.node_id', 'cpanel-subnode-01'),
                'actor_did'       => $data['actor_did'],
                'actor_role'      => $data['actor_role'],
                'reason'          => $data['reason'],
                'payload_hash'    => $payloadHash,
                'sync_status'     => 'pending',
            ]);

            DB::table('federated_entities')->updateOrInsert(
                ['entity_key' => $entityKey],
                [
                    'entity_type'       => $data['entity_type'],
                    'entity_id'         => $data['entity_id'],
                    'current_state'     => $data['next_state'],
                    'is_terminal'       => in_array($data['next_state'], self::TERMINAL_STATES, true) ? 1 : 0,
                    'hlc_wall_ms'       => $data['hlc_wall_ms'],
                    'hlc_logical'       => $data['hlc_logical'],
                    'hlc_node_id'       => (string) config('ayudaec.node_id', 'cpanel-subnode-01'),
                    'last_actor_role'   => $data['actor_role'],
                    'last_origin_layer' => 'cpanel_subnode',
                    'updated_at_ec'     => now('America/Guayaquil')->toIso8601String(),
                ]
            );
        });

        Cache::forget('public_centers_snapshot');
        return response()->json(['status' => 'queued', 'payload_hash' => $payloadHash], 201);
    }

    /**
     * Ejecutar por cron ligero cada 2-5 min: lock anti-estampida para proteger 30 Entry Processes.
     */
    public function flushOutboxBatch(): JsonResponse
    {
        $lock = Cache::lock('ayudaec_sync_flush_lock', 55);
        if (!$lock->get()) {
            return response()->json(['status' => 'skipped_busy_lock'], 200);
        }

        try {
            $pending = DB::table('sync_outbox_deltas')
                ->where('sync_status', 'pending')
                ->where(fn ($q) => $q->whereNull('next_retry_at')->orWhere('next_retry_at', '<=', now()))
                ->orderBy('hlc_wall_ms')
                ->orderBy('hlc_logical')
                ->limit(self::MAX_BATCH)
                ->get();

            if ($pending->isEmpty()) {
                return response()->json(['status' => 'idle', 'sent' => 0]);
            }

            $events = $pending->map(fn ($r) => [
                'event_id'        => $r->event_id,
                'idempotency_key' => $r->idempotency_key,
                'origin_node_id'  => $r->origin_node_id,
                'origin_layer'    => 'cpanel_subnode',
                'hlc' => [
                    'wall_ms' => (int) $r->hlc_wall_ms,
                    'logical' => (int) $r->hlc_logical,
                    'node_id' => $r->origin_node_id,
                ],
                'entity_type'  => $r->entity_type,
                'entity_id'    => $r->entity_id,
                'prev_state'   => $r->prev_state,
                'next_state'   => $r->next_state,
                'actor_did'    => $r->actor_did,
                'actor_role'   => $r->actor_role,
                'reason'       => $r->reason,
                'payload_hash' => $r->payload_hash,
            ])->all();

            $mainUrl = rtrim((string) env('AYUDAEC_MAIN_URL', 'https://app.ayudaecuador.online'), '/');
            $resp = Http::timeout(8)
                ->withToken((string) env('AYUDAEC_SUBNODE_TOKEN', ''))
                ->post($mainUrl . '/api/v1/federated/deltas/sync', ['events' => $events]);

            if (!$resp->successful()) {
                foreach ($pending as $row) {
                    $delayMin = min(60, 2 ** min(6, (int) $row->attempts));
                    DB::table('sync_outbox_deltas')
                        ->where('id', $row->id)
                        ->update([
                            'attempts'      => (int) $row->attempts + 1,
                            'next_retry_at' => now()->addMinutes($delayMin),
                        ]);
                }
                return response()->json(['status' => 'degraded_wan_requeued', 'http' => $resp->status()], 202);
            }

            $results = $resp->json('results', []);
            foreach ($results as $res) {
                $status = match ($res['outcome'] ?? '') {
                    'applied', 'duplicate_ignored' => 'synced',
                    'quarantined_agent_authority'  => 'quarantined',
                    default                        => 'rejected',
                };
                DB::table('sync_outbox_deltas')
                    ->where('idempotency_key', $res['idempotency_key'] ?? '')
                    ->update(['sync_status' => $status]);
            }

            return response()->json(['status' => 'synced', 'sent' => count($events)]);
        } finally {
            optional($lock)->release();
        }
    }
}
