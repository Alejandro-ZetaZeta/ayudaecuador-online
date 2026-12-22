<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

final class RequireRole
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user();
        if (!$user instanceof User || !$user->isActive()) {
            if ($user instanceof User && !$user->isActive()) {
                DB::table('sessions')->where('user_id', $user->id)->delete();
                Auth::logout();
            }

            if ($request->expectsJson() || $request->is('api/*')) {
                return response()->json(['error' => 'No autenticado o cuenta suspendida.'], 401);
            }

            return redirect('/login');
        }

        if ($roles !== [] && !$user->hasAnyRole(...$roles)) {
            if ($request->expectsJson() || $request->is('api/*')) {
                return response()->json(['error' => 'Privilegios insuficientes para esta operación.'], 403);
            }

            abort(403, 'Acceso denegado.');
        }

        return $next($request);
    }
}
