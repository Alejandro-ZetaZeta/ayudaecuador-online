<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Schedule;

// Cron único de cPanel cada minuto:
// * * * * * cd /home/<usuario>/ayuda_app && php artisan schedule:run >> /dev/null 2>&1
Schedule::command('queue:work --stop-when-empty --max-time=50')
    ->everyMinute()
    ->withoutOverlapping();

Schedule::command('ayuda:poll-rss')
    ->everyFiveMinutes()
    ->withoutOverlapping();

Schedule::command('ayuda:lopdp-purge')
    ->dailyAt('03:15')
    ->timezone('America/Guayaquil')
    ->withoutOverlapping();

if (config('ayuda.lopdp.phase2_purge_enabled') && filled(config('database.connections.reunification.username'))) {
    Schedule::command('ayuda:phase2-purge')->hourly()->withoutOverlapping();
}
