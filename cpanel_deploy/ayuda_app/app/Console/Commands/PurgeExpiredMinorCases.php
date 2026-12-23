<?php

declare(strict_types=1);

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

final class PurgeExpiredMinorCases extends Command
{
    protected $signature = 'ayuda:phase2-purge {--dry-run : Contar sin eliminar}';

    protected $description = 'Retira de la base de reunificación los expedientes de menores vencidos o cerrados.';

    public function handle(): int
    {
        $cases = DB::connection('reunification')->table('reunification_cases')
            ->where('is_minor', true)
            ->where(function (Builder $query): void {
                $query->where('expires_at', '<=', now())
                    ->orWhereIn('status', ['archived', 'rejected', 'reunited']);
            });

        if ($this->option('dry-run')) {
            $this->info('Expedientes que se retirarían — '.$cases->count());

            return self::SUCCESS;
        }

        $this->info('Expedientes retirados — '.$cases->delete());

        return self::SUCCESS;
    }
}
