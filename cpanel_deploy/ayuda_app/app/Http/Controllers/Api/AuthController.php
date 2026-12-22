<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Models\User;
use App\Services\Security\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;

final class AuthController
{
    public function login(Request $request, AuditLogger $audit): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email', 'max:190'],
            'password' => ['required', 'string', 'min:8', 'max:200'],
        ]);

        $email = strtolower(trim($validated['email']));
        $rateKey = 'login:' . sha1($email . '|' . ($request->ip() ?? '0.0.0.0'));

        if (RateLimiter::tooManyAttempts($rateKey, 5)) {
            $seconds = RateLimiter::availableIn($rateKey);
            return response()->json([
                'error' => "Demasiados intentos fallidos. Intenta nuevamente en {$seconds} segundos.",
            ], 429);
        }

        /** @var User|null $user */
        $user = User::query()->where('email', $email)->first();

        if ($user === null || !Hash::check($validated['password'], $user->password)) {
            RateLimiter::hit($rateKey, 300);
            return response()->json(['error' => 'Credenciales inválidas.'], 401);
        }

        if (!$user->isActive()) {
            return response()->json(['error' => 'Cuenta inactiva o suspendida.'], 403);
        }

        RateLimiter::clear($rateKey);
        Auth::login($user);
        $request->session()->regenerate();

        $user->forceFill([
            'last_login_at' => CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s'),
        ])->save();

        $audit->log(
            $user->id,
            $user->role,
            'auth.login_succeeded',
            'user',
            $user->id,
            $user->center_id,
            null,
            ['media_tier' => $user->media_tier],
            'Inicio de sesión verificado',
            $request->ip(),
            $request->userAgent()
        );

        return response()->json([
            'user' => [
                'id' => $user->id,
                'full_name' => $user->full_name,
                'email' => $user->email,
                'role' => $user->role,
                'media_tier' => $user->media_tier,
                'center_id' => $user->center_id,
                'scope_province_id' => $user->scope_province_id,
                'scope_canton_id' => $user->scope_canton_id,
                'must_change_password' => $user->must_change_password,
            ],
        ]);
    }

    public function logout(Request $request, AuditLogger $audit): JsonResponse
    {
        /** @var User|null $user */
        $user = $request->user();
        if ($user instanceof User) {
            $audit->log(
                $user->id,
                $user->role,
                'auth.logout',
                'user',
                $user->id,
                $user->center_id,
                null,
                null,
                'Cierre de sesión voluntario',
                $request->ip(),
                $request->userAgent()
            );
            DB::table('sessions')->where('id', $request->session()->getId())->delete();
        }

        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['ok' => true]);
    }

    public function me(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return response()->json([
            'user' => [
                'id' => $user->id,
                'full_name' => $user->full_name,
                'organization_name' => $user->organization_name,
                'email' => $user->email,
                'role' => $user->role,
                'media_tier' => $user->media_tier,
                'center_id' => $user->center_id,
                'scope_province_id' => $user->scope_province_id,
                'scope_canton_id' => $user->scope_canton_id,
                'must_change_password' => $user->must_change_password,
            ],
        ]);
    }

    public function changePassword(Request $request, AuditLogger $audit): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'new_password' => ['required', 'string', 'min:10', 'max:200', 'confirmed'],
        ]);

        if (!Hash::check((string) $validated['current_password'], $user->password)) {
            return response()->json(['error' => 'La contraseña actual no es correcta.'], 422);
        }

        $user->update([
            'password' => Hash::make((string) $validated['new_password']),
            'must_change_password' => false,
        ]);

        $request->session()->regenerate();

        $audit->log(
            $user->id,
            $user->role,
            'auth.password_changed',
            'user',
            $user->id,
            $user->center_id,
            null,
            ['must_change_password' => false],
            'Contraseña actualizada por el usuario',
            $request->ip(),
            $request->userAgent()
        );

        return response()->json(['ok' => true, 'must_change_password' => false]);
    }
}

