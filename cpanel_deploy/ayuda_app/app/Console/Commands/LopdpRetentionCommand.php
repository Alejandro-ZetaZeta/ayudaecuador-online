<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Models\Center;
use App\Models\CitizenReport;
use App\Services\Security\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

/**
 * Principio de limitación del plazo de conservación (LOPDP Ecuador).
 * Anonimiza contactos ciudadanos y documentación privada de postulaciones rechazadas
 * tras superar la ventana de retención configurada (por defecto 90 días).
 */
final class LopdpRetentionCommand extends Command
{
    protected $signature = 'ayuda:lopdp-purge';

    protected $description = 'Anonimiza datos personales expirados conforme a la LOPDP del Ecuador.';

    public function handle(AuditLogger $audit): int
    {
        $days = max(30, (int) config('ayuda.lopdp.retention_days', 90));
        $cutoff = CarbonImmutable::now('America/Guayaquil')->subDays($days)->format('Y-m-d H:i:s');
        $now = CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s');

        $anonymizedReports = CitizenReport::query()
            ->whereNull('anonymized_at')
            ->where('created_at', '<', $cutoff)
            ->update([
                'reporter_name' => 'Ciudadano (anonimizado LOPDP)',
                'reporter_contact' => null,
                'submitted_ip_hash' => null,
                'anonymized_at' => $now,
            ]);

        $disk = Storage::disk((string) config('ayuda.uploads.private_docs_disk', 'private_docs'));
        $expiredRejectedCenters = Center::query()
            ->where('verification_status', 'rejected')
            ->whereNotNull('validated_at')
            ->where('validated_at', '<', $cutoff)
            ->where('representative_email', '!=', 'anonimizado@lopdp.local')
            ->get();

        $scrubbedCenters = 0;
        foreach ($expiredRejectedCenters as $center) {
            if ($center->support_document_path && $disk->exists($center->support_document_path)) {
                $disk->delete($center->support_document_path);
            }
            $center->update([
                'ruc_or_id' => '0000000000',
                'ruc_or_id_hash' => null,
                'representative_name' => 'Titular anonimizado LOPDP',
                'representative_email' => 'anonimizado@lopdp.local',
                'representative_phone' => '0000000000',
                'submitted_ip_hash' => null,
                'support_document_path' => 'purged_lopdp',
            ]);
            $scrubbedCenters++;
        }

        if ($anonymizedReports > 0 || $scrubbedCenters > 0) {
            $audit->log(
                actorUserId: null,
                actorRole: 'system_cron',
                action: 'lopdp.retention_purge',
                entityType: 'lopdp_policy',
                entityId: 0,
                centerId: null,
                previousState: null,
                newState: [
                    'retention_days' => $days,
                    'anonymized_reports' => $anonymizedReports,
                    'scrubbed_rejected_centers' => $scrubbedCenters,
                ],
                evidenceNotes: 'Ejecución programada de limitación de conservación LOPDP.'
            );
        }

        $this->info("LOPDP purge completado: {$anonymizedReports} reportes anonimizados, {$scrubbedCenters} postulaciones rechazadas depuradas.");

        return self::SUCCESS;
    }
}
