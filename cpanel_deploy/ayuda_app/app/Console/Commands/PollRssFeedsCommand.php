<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Services\Media\RssPollerService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;

final class PollRssFeedsCommand extends Command
{
    protected $signature = 'ayuda:poll-rss';

    protected $description = 'Consulta fuentes RSS activas de medios oficiales y organizaciones verificadas';

    public function handle(RssPollerService $poller): int
    {
        $lock = Cache::lock('ayuda:poll_rss_lock', 240);
        if (!$lock->get()) {
            $this->info('Otro proceso ya está ejecutando el poller RSS.');
            return self::SUCCESS;
        }

        try {
            $stats = $poller->pollActiveSources();
            $this->info(sprintf(
                'RSS revisados: %d | nuevos reportes (pending_review): %d | errores: %d',
                $stats['sources_checked'],
                $stats['items_created'],
                $stats['errors']
            ));
        } finally {
            $lock->release();
        }

        return self::SUCCESS;
    }
}
