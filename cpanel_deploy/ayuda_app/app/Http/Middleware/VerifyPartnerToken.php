<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\HttpFoundation\Response;

/**
 * Autenticación Bearer por entidad externa contra api_clients (SHA-256 + scopes).
 */
final class VerifyPartnerToken
{
    public function handle(Request $request, Closure $next, string ...$requiredScopes): Response
    {
        $bearer = $request->bearerToken();
        if ($bearer === null || $bearer === '') {
            return response()->json(['error' => 'Token Bearer requerido.'], 401);
        }

        $tokenHash = hash('sha256', $bearer);
        $client = DB::table('api_clients')
            ->where('token_hash', $tokenHash)
            ->where('status', 'active')
            ->first();

        if ($client === null) {
            return response()->json(['error' => 'Token de entidad inválido o revocado.'], 401);
        }

        $rateKey = "partner_api:{$client->id}";
        $maxPerMin = max(10, (int) $client->rate_limit_per_min);
        if (RateLimiter::tooManyAttempts($rateKey, $maxPerMin)) {
            return response()->json(['error' => 'Límite de peticiones por minuto excedido para este cliente.'], 429);
        }
        RateLimiter::hit($rateKey, 60);

        $scopes = json_decode((string) $client->scopes_json, true);
        if (!is_array($scopes)) {
            $scopes = [];
        }

        foreach ($requiredScopes as $scope) {
            if (!in_array($scope, $scopes, true)) {
                return response()->json(['error' => "Scope requerido faltante: {$scope}."], 403);
            }
        }

        DB::table('api_clients')
            ->where('id', $client->id)
            ->update(['last_used_at' => now('America/Guayaquil')->format('Y-m-d H:i:s')]);

        $request->attributes->set('partner_client', $client);

        return $next($request);
    }
}
