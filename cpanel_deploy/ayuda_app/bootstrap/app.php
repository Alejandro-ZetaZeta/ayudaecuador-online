<?php

declare(strict_types=1);

use App\Http\Middleware\RequireMediaScope;
use App\Http\Middleware\RequireRole;
use App\Http\Middleware\SecurityHeaders;
use App\Http\Middleware\VerifyPartnerToken;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

$app = Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__ . '/../routes/web.php',
        api: __DIR__ . '/../routes/api.php',
        commands: __DIR__ . '/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->append(SecurityHeaders::class);

        $middleware->alias([
            'role' => RequireRole::class,
            'media.scope' => RequireMediaScope::class,
            'partner.token' => VerifyPartnerToken::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // Nunca exponer stacktraces al cliente cuando APP_DEBUG=false
    })
    ->create();

// En cPanel, public_html vive como hermano de ayuda_app/
$cpanelPublicHtml = dirname(__DIR__, 2) . '/public_html';
if (is_dir($cpanelPublicHtml)) {
    $app->usePublicPath($cpanelPublicHtml);
}

return $app;
