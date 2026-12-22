<?php

declare(strict_types=1);

use App\Http\Controllers\Api\Integrations\RedirOAuthController;
use App\Models\Center;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('portal', ['initialSlug' => null]);
});

Route::get('/centro/{slug}', function (string $slug) {
    $exists = Center::query()->publicVerified()->where('slug', $slug)->exists();
    if (!$exists) {
        abort(404);
    }

    return view('portal', ['initialSlug' => $slug]);
});

Route::get('/panel', function () {
    return view('portal', ['initialSlug' => null, 'openPanel' => true]);
});

Route::get('/oauth/redir/callback', [RedirOAuthController::class, 'callback'])
    ->middleware('role:super_admin');
