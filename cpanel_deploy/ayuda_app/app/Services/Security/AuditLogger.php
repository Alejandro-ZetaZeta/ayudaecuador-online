<?php

declare(strict_types=1);

namespace App\Services\Security;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final class AuditLogger
{
    /**
     * @param array<string, mixed>|null $previousState
     * @param array<string, mixed>|null $newState
     */
    public function log(
        ?int $actorUserId,
        string $actorRole,
        string $action,
        string $entityType,
        int $entityId,
        ?int $centerId = null,
        ?array $previousState = null,
        ?array $newState = null,
        ?string $evidenceNotes = null,
        ?string $ipAddress = null,
        ?string $userAgent = null
    ): void {
        $now = CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s');

        DB::table('audit_logs')->insert([
            'actor_user_id' => $actorUserId,
            'actor_role' => substr($actorRole, 0, 30),
            'action' => substr($action, 0, 80),
            'entity_type' => substr($entityType, 0, 40),
            'entity_id' => $entityId,
            'center_id' => $centerId,
            'previous_state_json' => $previousState !== null
                ? json_encode($previousState, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
                : null,
            'new_state_json' => $newState !== null
                ? json_encode($newState, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
                : null,
            'evidence_notes' => $evidenceNotes,
            'ip_address' => $ipAddress !== null ? substr($ipAddress, 0, 45) : null,
            'user_agent' => $userAgent !== null ? substr($userAgent, 0, 255) : null,
            'created_at' => $now,
        ]);
    }
}
