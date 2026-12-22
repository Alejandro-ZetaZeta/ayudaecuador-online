<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Integrations;

use App\Http\Controllers\Controller;
use App\Services\Integrations\RedirPageClient;
use App\Services\Security\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Flujo OAuth Authorization Code de redir.page (exclusivo para super_admin).
 *
 * 1) GET /api/admin/integrations/redir/oauth/start   -> redirige a redir.page/oauth/authorize?clientid=...&redirect=...
 * 2) GET /oauth/redir/callback?code=...&state=...    -> intercambia code+secret en POST /api/oauth/token y guarda token cifrado (1 año)
 * 3) GET /api/admin/integrations/redir/status        -> verifica conexión con GET /api/account sin exponer tokens
 */
final class RedirOAuthController extends Controller
{
    private const SESSION_STATE_KEY = 'redir_oauth_state';

    public function start(Request $request, RedirPageClient $redir): RedirectResponse|JsonResponse
    {
        if (!$redir->isOAuthConfigured()) {
            return response()->json([
                'error' => 'Configura REDIR_OAUTH_CLIENT_ID, REDIR_OAUTH_CLIENT_SECRET y REDIR_OAUTH_REDIRECT_URI en .env.',
            ], 422);
        }

        $state = Str::random(40);
        $request->session()->put(self::SESSION_STATE_KEY, $state);

        $url = $redir->buildOAuthAuthorizeUrl($state);
        if ($url === null) {
            return response()->json(['error' => 'No se pudo construir la URL de autorización OAuth.'], 500);
        }

        return redirect()->away($url);
    }

    public function callback(Request $request, RedirPageClient $redir, AuditLogger $audit): JsonResponse
    {
        $expectedState = (string) $request->session()->pull(self::SESSION_STATE_KEY, '');
        $receivedState = (string) $request->query('state', '');
        $code = trim((string) $request->query('code', ''));

        if ($code === '') {
            return response()->json(['error' => 'Falta el parámetro code devuelto por redir.page.'], 400);
        }

        if ($expectedState === '' || $receivedState === '' || !hash_equals($expectedState, $receivedState)) {
            return response()->json(['error' => 'Parámetro state inválido o sesión OAuth expirada (protección CSRF).'], 403);
        }

        $tokenInfo = $redir->exchangeOAuthCode($code);
        if ($tokenInfo === null) {
            return response()->json(['error' => 'No se pudo intercambiar el código OAuth por access_token.'], 502);
        }

        $actor = $request->user();
        $audit->log(
            $actor !== null ? (int) $actor->id : null,
            $actor !== null ? (string) $actor->role : 'super_admin',
            'redir_oauth_connected',
            'integration',
            0,
            null,
            null,
            ['expires_at' => $tokenInfo['expires_at']],
            'Vinculación OAuth redir.page completada (token cifrado en caché).',
            $request->ip(),
            $request->userAgent()
        );

        return response()->json([
            'connected' => true,
            'expires_at' => $tokenInfo['expires_at'],
            'message' => 'Cuenta redir.page vinculada correctamente. Token almacenado cifrado en servidor.',
        ]);
    }

    public function status(RedirPageClient $redir): JsonResponse
    {
        return response()->json([
            'configured' => $redir->isConfigured(),
            'oauth_ready' => $redir->isOAuthConfigured(),
            'account_valid' => $redir->isConfigured() ? $redir->verifyAccount() : false,
            'phase2_excluded' => true,
        ]);
    }
}
