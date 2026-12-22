<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Controla privilegios por capa territorial para official_media:
 * nacional | provincial | cantonal.
 */
final class RequireMediaScope
{
    public function handle(Request $request, Closure $next, string ...$allowedTiers): Response
    {
        $user = $request->user();
        if (!$user instanceof User || !$user->isActive()) {
            return response()->json(['error' => 'No autenticado.'], 401);
        }

        if ($user->isSuperAdmin()) {
            return $next($request);
        }

        if (!$user->isOfficialMedia() || $user->media_tier === null) {
            return response()->json(['error' => 'Acceso reservado a medios oficiales verificados.'], 403);
        }

        if ($allowedTiers !== [] && !in_array($user->media_tier, $allowedTiers, true)) {
            return response()->json(['error' => 'Tu capa de medio oficial no tiene privilegios para esta acción.'], 403);
        }

        // Si el usuario tiene provincia/cantón acotado, validar contra payload si viene especificado
        $reqProvince = $request->input('province_id');
        if ($user->media_tier !== 'nacional' && $user->scope_province_id !== null && $reqProvince !== null) {
            if ((int) $reqProvince !== (int) $user->scope_province_id) {
                return response()->json(['error' => 'Jurisdicción provincial fuera de tu capa asignada.'], 403);
            }
        }

        $reqCanton = $request->input('canton_id');
        if ($user->media_tier === 'cantonal' && $user->scope_canton_id !== null && $reqCanton !== null) {
            if ((int) $reqCanton !== (int) $user->scope_canton_id) {
                return response()->json(['error' => 'Jurisdicción cantonal fuera de tu capa asignada.'], 403);
            }
        }

        return $next($request);
    }
}
