<?php

declare(strict_types=1);

use App\Http\Controllers\Api\AiController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CenterAdminController;
use App\Http\Controllers\Api\CitizenReportController;
use App\Http\Controllers\Api\Integrations\BulkSyncController;
use App\Http\Controllers\Api\Integrations\OpenApiController;
use App\Http\Controllers\Api\Integrations\RedirOAuthController;
use App\Http\Controllers\Api\LopdpController;
use App\Http\Controllers\Api\NeedController;
use App\Http\Controllers\Api\OfficialMediaController;
use App\Http\Controllers\Api\Phase2\ReunificationController;
use App\Http\Controllers\Api\PublicCenterController;
use App\Http\Controllers\Api\RegistrationController;
use App\Http\Controllers\Api\SuperAdminController;
use App\Http\Controllers\Api\UpdateController;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;

Route::get('/health', function () {
    DB::select('SELECT 1');

    return response()->json([
        'status' => 'ok',
        'framework' => 'laravel',
        'timezone' => config('ayuda.timezone'),
    ]);
});

// Rutas públicas (solo centros verificados, boletines publicados y reportes aprobados)
Route::prefix('public')->group(function (): void {
    Route::get('/locations', [PublicCenterController::class, 'locations']);
    Route::get('/centers', [PublicCenterController::class, 'index']);
    Route::get('/centers/{slug}', [PublicCenterController::class, 'show']);
    Route::get('/bulletins', [PublicCenterController::class, 'bulletins']);
    Route::get('/citizen-reports', [CitizenReportController::class, 'publicFeed']);

    Route::post('/center-requests', [RegistrationController::class, 'store'])
        ->middleware('throttle:6,1');

    Route::post('/citizen-reports', [CitizenReportController::class, 'store'])
        ->middleware('throttle:12,1');

    Route::post('/ai/citizen-match', [AiController::class, 'citizenMatch'])
        ->middleware('throttle:15,1');

    Route::get('/lopdp/policy', [LopdpController::class, 'policy']);
    Route::post('/lopdp/arco-requests', [LopdpController::class, 'submitArcoRequest'])
        ->middleware('throttle:6,1');
});

// Estándares abiertos e integraciones Partner API v1
Route::prefix('v1')->group(function (): void {
    Route::get('/openapi.json', [OpenApiController::class, 'openApiSpec']);
    Route::get('/agent-playbook.json', [OpenApiController::class, 'agentPlaybook']);
    Route::get('/public/centers.geojson', [OpenApiController::class, 'geoJsonCenters']);
    Route::get('/public/centers.lnd', [OpenApiController::class, 'lndCenters']);
    Route::get('/public/bulletins.lnd', [OpenApiController::class, 'lndBulletins']);

    Route::post('/center/needs/bulk', [BulkSyncController::class, 'syncNeeds'])
        ->middleware('partner.token:needs:write');
});

// Autenticación con sesión endurecida + CSRF
Route::prefix('auth')->middleware('web')->group(function (): void {
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1');
    Route::post('/logout', [AuthController::class, 'logout'])->middleware('role');
    Route::get('/me', [AuthController::class, 'me'])->middleware('role');
    Route::post('/change-password', [AuthController::class, 'changePassword'])->middleware('role');
});

// Super Admin (verificación documental, SRI MCP, medios oficiales, Paquidermus MCP y auditoría)
Route::prefix('admin')->middleware(['web', 'role:super_admin'])->group(function (): void {
    Route::get('/centers', [SuperAdminController::class, 'listApplications']);
    Route::get('/centers/{centerId}/support-document', [SuperAdminController::class, 'downloadSupportDocument']);
    Route::post('/centers/{centerId}/verify-sri', [SuperAdminController::class, 'verifySri']);
    Route::post('/centers/{centerId}/ai-triage', [AiController::class, 'triageEntity']);
    Route::post('/centers/{centerId}/review', [SuperAdminController::class, 'reviewApplication']);

    Route::get('/official-media', [SuperAdminController::class, 'listOfficialMedia']);
    Route::post('/official-media', [SuperAdminController::class, 'createOfficialMedia']);
    Route::patch('/official-media/{userId}/status', [SuperAdminController::class, 'updateOfficialMediaStatus']);

    Route::post('/integrations/paquidermus/sync', [OpenApiController::class, 'syncPaquidermus']);
    Route::get('/integrations/redir/oauth/start', [RedirOAuthController::class, 'start']);
    Route::get('/integrations/redir/status', [RedirOAuthController::class, 'status']);
    Route::get('/audit-logs', [SuperAdminController::class, 'listAuditLogs']);
    Route::get('/lopdp/arco-requests', [LopdpController::class, 'listArcoRequests']);
    Route::post('/lopdp/arco-requests/{arcoId}/resolve', [LopdpController::class, 'resolveArcoRequest']);
});

// Medios Oficiales por capa territorial (nacional | provincial | cantonal) + super_admin
Route::prefix('media')->middleware(['web', 'role:official_media,super_admin', 'media.scope'])->group(function (): void {
    Route::get('/bulletins', [OfficialMediaController::class, 'listBulletins']);
    Route::post('/bulletins', [OfficialMediaController::class, 'publishBulletin']);

    Route::get('/rss-sources', [OfficialMediaController::class, 'listRssSources']);
    Route::post('/rss-sources', [OfficialMediaController::class, 'createRssSource']);

    Route::get('/citizen-reports', [OfficialMediaController::class, 'listCitizenReports']);
    Route::post('/citizen-reports/{reportId}/review', [OfficialMediaController::class, 'reviewCitizenReport']);
    Route::post('/ai/classify-report', [AiController::class, 'classifyReport']);
});

// Backoffice de Centro Verificado (scoped estrictamente por $user->center_id)
Route::prefix('center')->middleware('web')->group(function (): void {
    Route::get('/profile', [CenterAdminController::class, 'showCenter'])
        ->middleware('role:center_admin,coordinator,reporter');
    Route::patch('/profile', [CenterAdminController::class, 'updateCenterProfile'])
        ->middleware('role:center_admin');

    Route::get('/staff', [CenterAdminController::class, 'listStaff'])
        ->middleware('role:center_admin');
    Route::post('/staff', [CenterAdminController::class, 'createStaff'])
        ->middleware('role:center_admin');
    Route::patch('/staff/{staffId}/status', [CenterAdminController::class, 'updateStaffStatus'])
        ->middleware('role:center_admin');

    Route::get('/api-clients', [CenterAdminController::class, 'listApiClients'])
        ->middleware('role:center_admin');
    Route::post('/api-clients', [CenterAdminController::class, 'createApiClient'])
        ->middleware('role:center_admin');

    Route::get('/webhooks', [CenterAdminController::class, 'listWebhooks'])
        ->middleware('role:center_admin');
    Route::post('/webhooks', [CenterAdminController::class, 'createWebhook'])
        ->middleware('role:center_admin');

    Route::get('/qr-poster', [CenterAdminController::class, 'qrPoster'])
        ->middleware('role:center_admin,coordinator');
    Route::get('/qr-analytics', [CenterAdminController::class, 'qrAnalytics'])
        ->middleware('role:center_admin');

    Route::get('/needs', [NeedController::class, 'index'])
        ->middleware('role:center_admin,coordinator,reporter');
    Route::post('/needs', [NeedController::class, 'store'])
        ->middleware('role:center_admin,coordinator');
    Route::patch('/needs/{needId}', [NeedController::class, 'update'])
        ->middleware('role:center_admin,coordinator');
    Route::delete('/needs/{needId}', [NeedController::class, 'destroy'])
        ->middleware('role:center_admin,coordinator');
    Route::post('/ai/extract-needs', [AiController::class, 'extractNeeds'])
        ->middleware('role:center_admin,coordinator');

    Route::get('/updates', [UpdateController::class, 'index'])
        ->middleware('role:center_admin,coordinator,reporter');
    Route::post('/updates', [UpdateController::class, 'store'])
        ->middleware('role:center_admin,coordinator,reporter');
});

// Fase 2: Módulo aislado de reunificación de personas y mascotas (BD independiente `reunification`)
Route::prefix('v2/reunification')->group(function (): void {
    Route::get('/cases', [ReunificationController::class, 'index']);
    Route::get('/review/cases', [ReunificationController::class, 'review'])
        ->middleware(['web', 'role:super_admin']);
    Route::post('/cases', [ReunificationController::class, 'store'])
        ->middleware('throttle:12,1');
    Route::post('/cases/{uuid}/moderate', [ReunificationController::class, 'moderate'])
        ->middleware(['web', 'role:super_admin,official_media']);
});
