<?php

declare(strict_types=1);

namespace App\Services\Integrations;

use App\Models\Center;
use App\Services\Security\UrlGuard;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Cliente ligero PHP 8.4 (curl nativo) para la API real de redir.page (Premium URL Shortener).
 *
 * Endpoints oficiales soportados:
 * - GET    /api/account                (verificación de credenciales Bearer)
 * - GET    /api/qr?limit=&page=        (listado de códigos QR)
 * - GET    /api/qr/{id}                (detalle + analíticas de escaneos y clics)
 * - POST   /api/qr/add                 (crear QR dinámico tipo "link")
 * - PUT    /api/qr/{id}/update         (actualizar URL destino/estilo sin reimprimir cartel)
 * - DELETE /api/qr/{id}/delete         (eliminar código QR)
 * - GET    /oauth/authorize?clientid=&redirect=  (OAuth Step 2)
 * - POST   /api/oauth/token            (OAuth Step 4: JSON { code, secret } -> access_token 1 año)
 *
 * Reglas de seguridad:
 * - Credenciales exclusivamente en .env o caché cifrada en servidor (jamás en frontend).
 * - Timeout estricto de 5s, HTTPS obligatorio, CURLOPT_FOLLOWLOCATION=false (anti-SSRF).
 * - Prohibido su uso en el módulo aislado Fase 2 (reunificación de personas/mascotas).
 */
final class RedirPageClient
{
    public const OAUTH_TOKEN_CACHE_KEY = 'redir_oauth_access_token_enc';

    public function isConfigured(): bool
    {
        $url = (string) config('ayuda.redir.api_url', '');
        if ($url === '' || !UrlGuard::validatePublicHttpsUrl($url)) {
            return false;
        }

        return $this->resolveBearerToken() !== null;
    }

    public function isOAuthConfigured(): bool
    {
        $clientId = (string) config('ayuda.redir.oauth_client_id', '');
        $clientSecret = (string) config('ayuda.redir.oauth_client_secret', '');
        $redirectUri = (string) config('ayuda.redir.oauth_redirect_uri', '');
        $authorizeUrl = (string) config('ayuda.redir.oauth_authorize_url', '');
        $tokenUrl = (string) config('ayuda.redir.oauth_token_url', '');

        return $clientId !== ''
            && $clientSecret !== ''
            && UrlGuard::validatePublicHttpsUrl($redirectUri)
            && UrlGuard::validatePublicHttpsUrl($authorizeUrl)
            && UrlGuard::validatePublicHttpsUrl($tokenUrl);
    }

    /**
     * Construye la URL de autorización OAuth de redir.page.
     * Nota: redir.page usa `clientid` y `redirect` como parámetros query.
     */
    public function buildOAuthAuthorizeUrl(string $state): ?string
    {
        if (!$this->isOAuthConfigured()) {
            return null;
        }

        $authorizeUrl = (string) config('ayuda.redir.oauth_authorize_url', 'https://redir.page/oauth/authorize');
        $clientId = (string) config('ayuda.redir.oauth_client_id', '');
        $redirectUri = (string) config('ayuda.redir.oauth_redirect_uri', '');

        $query = http_build_query([
            'clientid' => $clientId,
            'redirect' => $redirectUri,
            'state' => $state,
        ]);

        return $authorizeUrl . (str_contains($authorizeUrl, '?') ? '&' : '?') . $query;
    }

    /**
     * Intercambia el authorization code por un access_token (vigencia 1 año) en POST /api/oauth/token.
     * Payload exacto requerido por redir.page: JSON { "code": "...", "secret": "..." }.
     *
     * @return array{access_token: string, expires_at: int}|null
     */
    public function exchangeOAuthCode(string $code): ?array
    {
        $code = trim($code);
        $clientSecret = (string) config('ayuda.redir.oauth_client_secret', '');
        $tokenUrl = (string) config('ayuda.redir.oauth_token_url', 'https://redir.page/api/oauth/token');

        if ($code === '' || $clientSecret === '' || !UrlGuard::validatePublicHttpsUrl($tokenUrl)) {
            return null;
        }

        $timeout = (int) config('ayuda.redir.timeout_seconds', 5);
        $ch = curl_init($tokenUrl);
        if ($ch === false) {
            return null;
        }

        $body = json_encode([
            'code' => $code,
            'secret' => $clientSecret,
        ], JSON_UNESCAPED_SLASHES);

        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST => true,
            CURLOPT_CONNECTTIMEOUT => min(3, $timeout),
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_HTTPHEADER => [
                'Accept: application/json',
                'Content-Type: application/json',
                'User-Agent: ayudaecuador-online/1.0',
            ],
            CURLOPT_POSTFIELDS => $body === false ? '{}' : $body,
        ]);

        $raw = curl_exec($ch);
        $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);

        if ($raw === false || $curlErr !== '' || $httpCode < 200 || $httpCode >= 300) {
            Log::warning('redir.page OAuth token exchange failed', [
                'http_code' => $httpCode,
                'curl_error' => $curlErr !== '' ? $curlErr : null,
            ]);
            return null;
        }

        $decoded = json_decode((string) $raw, true);
        if (!is_array($decoded) || !$this->isApiSuccess($decoded)) {
            return null;
        }

        $accessToken = is_string($decoded['access_token'] ?? null) ? trim($decoded['access_token']) : '';
        if ($accessToken === '') {
            return null;
        }

        $expiresAt = isset($decoded['expires_at']) && is_numeric($decoded['expires_at'])
            ? (int) $decoded['expires_at']
            : (time() + 365 * 86400);

        $ttl = max(300, $expiresAt - time() - 3600);
        Cache::put(self::OAUTH_TOKEN_CACHE_KEY, Crypt::encryptString($accessToken), $ttl);

        return [
            'access_token' => $accessToken,
            'expires_at' => $expiresAt,
        ];
    }

    /**
     * Crea el código QR dinámico para un centro recién verificado usando POST /api/qr/add.
     * Nunca lanza excepciones no capturadas: si redir.page falla, retorna null.
     *
     * @return array{redir_link_id: string, short_url: string, qr_image_url: string|null}|null
     */
    public function createCenterShortLinkAndQr(Center $center): ?array
    {
        if (!$this->isConfigured()) {
            return null;
        }

        $targetUrl = rtrim((string) config('app.url', 'https://ayudaecuador.online'), '/')
            . '/centro/' . rawurlencode($center->slug);

        $payload = [
            'type' => 'link',
            'data' => $targetUrl,
            'background' => 'rgb(255,255,255)',
            'foreground' => 'rgb(15,23,42)',
            'name' => 'Centro Verificado: ' . Str::limit($center->name, 80, ''),
        ];

        $logoUrl = trim((string) config('ayuda.redir.logo_url', ''));
        if ($logoUrl !== '' && UrlGuard::validatePublicHttpsUrl($logoUrl)) {
            $payload['logo'] = $logoUrl;
        }

        $res = $this->requestJson('POST', '/qr/add', $payload);
        if ($res === null || !$this->isApiSuccess($res)) {
            return null;
        }

        $qrId = (string) ($res['id'] ?? '');
        $qrLink = (string) ($res['link'] ?? '');

        if ($qrId === '' || !UrlGuard::validatePublicHttpsUrl($qrLink)) {
            Log::warning('redir.page /qr/add returned incomplete response', ['center_id' => $center->id]);
            return null;
        }

        return [
            'redir_link_id' => $qrId,
            'short_url' => $qrLink,
            'qr_image_url' => $qrLink,
        ];
    }

    /**
     * Actualiza la URL destino de un código QR existente sin reimprimir carteles (PUT /api/qr/{id}/update).
     */
    public function updateCenterQrTarget(string $qrId, string $targetUrl, ?string $logoUrl = null): bool
    {
        if (!$this->isConfigured() || trim($qrId) === '' || !UrlGuard::validatePublicHttpsUrl($targetUrl)) {
            return false;
        }

        $payload = [
            'type' => 'link',
            'data' => $targetUrl,
            'background' => 'rgb(255,255,255)',
            'foreground' => 'rgb(15,23,42)',
        ];

        if ($logoUrl !== null && UrlGuard::validatePublicHttpsUrl($logoUrl)) {
            $payload['logo'] = $logoUrl;
        }

        $res = $this->requestJson('PUT', '/qr/' . rawurlencode($qrId) . '/update', $payload);

        return $res !== null && $this->isApiSuccess($res);
    }

    /**
     * Elimina un código QR en redir.page (DELETE /api/qr/{id}/delete).
     */
    public function deleteQr(string $qrId): bool
    {
        if (!$this->isConfigured() || trim($qrId) === '') {
            return false;
        }

        $res = $this->requestJson('DELETE', '/qr/' . rawurlencode($qrId) . '/delete');

        return $res !== null && $this->isApiSuccess($res);
    }

    /**
     * Lista códigos QR paginados (GET /api/qr?limit=&page=).
     *
     * @return array<string, mixed>|null
     */
    public function listQrs(int $limit = 20, int $page = 1): ?array
    {
        if (!$this->isConfigured()) {
            return null;
        }

        $limit = max(1, min(100, $limit));
        $page = max(1, $page);

        $res = $this->requestJson('GET', '/qr?limit=' . $limit . '&page=' . $page);

        return $res !== null && $this->isApiSuccess($res) ? ($res['data'] ?? null) : null;
    }

    /**
     * Consulta detalle y analíticas de un QR en redir.page (GET /api/qr/{id}) con caché APCu/Redis (5-15 min).
     *
     * @return array{
     *   configured: bool,
     *   cached: bool,
     *   scans: int,
     *   total_clicks: int,
     *   unique_clicks: int,
     *   top_countries: array<string, mixed>,
     *   top_referrers: array<string, mixed>,
     *   top_browsers: array<string, mixed>,
     *   top_os: array<string, mixed>,
     *   social_count: array<string, mixed>,
     *   last_synced_at: string
     * }|null
     */
    public function getLinkAnalytics(string $redirQrId): ?array
    {
        if (!$this->isConfigured() || trim($redirQrId) === '') {
            return null;
        }

        $ttl = (int) config('ayuda.redir.analytics_cache_ttl_seconds', 300);
        $cacheKey = 'redir_qr_stats_' . hash('sha256', $redirQrId);

        $cached = Cache::get($cacheKey);
        if (is_array($cached)) {
            $cached['cached'] = true;
            return $cached;
        }

        $res = $this->requestJson('GET', '/qr/' . rawurlencode($redirQrId));
        if ($res === null || !$this->isApiSuccess($res)) {
            return null;
        }

        $details = is_array($res['details'] ?? null) ? $res['details'] : [];
        $data = is_array($res['data'] ?? null) ? $res['data'] : [];

        $summary = [
            'configured' => true,
            'cached' => false,
            'scans' => (int) ($details['scans'] ?? 0),
            'total_clicks' => (int) ($data['clicks'] ?? $details['scans'] ?? 0),
            'unique_clicks' => (int) ($data['uniqueClicks'] ?? 0),
            'top_countries' => is_array($data['topCountries'] ?? null) ? $data['topCountries'] : [],
            'top_referrers' => is_array($data['topReferrers'] ?? null) ? $data['topReferrers'] : [],
            'top_browsers' => is_array($data['topBrowsers'] ?? null) ? $data['topBrowsers'] : [],
            'top_os' => is_array($data['topOs'] ?? null) ? $data['topOs'] : [],
            'social_count' => is_array($data['socialCount'] ?? null) ? $data['socialCount'] : [],
            'last_synced_at' => now('America/Guayaquil')->toIso8601String(),
        ];

        Cache::put($cacheKey, $summary, $ttl);

        return $summary;
    }

    /**
     * Verifica la validez del Bearer token actual en redir.page (GET /api/account).
     */
    public function verifyAccount(): bool
    {
        if (!$this->isConfigured()) {
            return false;
        }

        $res = $this->requestJson('GET', '/account');

        return $res !== null && $this->isApiSuccess($res);
    }

    private function resolveBearerToken(): ?string
    {
        $directKey = trim((string) config('ayuda.redir.api_key', ''));
        if ($directKey !== '') {
            return $directKey;
        }

        $envAccessToken = trim((string) config('ayuda.redir.oauth_access_token', ''));
        if ($envAccessToken !== '') {
            return $envAccessToken;
        }

        $encryptedCached = Cache::get(self::OAUTH_TOKEN_CACHE_KEY);
        if (is_string($encryptedCached) && $encryptedCached !== '') {
            try {
                $decrypted = trim(Crypt::decryptString($encryptedCached));
                return $decrypted !== '' ? $decrypted : null;
            } catch (\Throwable) {
                Cache::forget(self::OAUTH_TOKEN_CACHE_KEY);
                return null;
            }
        }

        return null;
    }

    /**
     * redir.page puede responder con `error: 0`, `error: "0"` o `error: false` en éxito.
     *
     * @param array<string, mixed> $decoded
     */
    private function isApiSuccess(array $decoded): bool
    {
        if (!array_key_exists('error', $decoded)) {
            return true;
        }

        $err = $decoded['error'];

        return $err === false || $err === 0 || $err === '0';
    }

    /**
     * Petición HTTP con curl nativo PHP 8.4, timeout 5s y sin redirecciones automáticas (anti-SSRF).
     *
     * @param array<string, mixed>|null $payload
     * @return array<string, mixed>|null
     */
    private function requestJson(string $method, string $path, ?array $payload = null): ?array
    {
        $baseUrl = rtrim((string) config('ayuda.redir.api_url', ''), '/');
        $bearerToken = $this->resolveBearerToken();
        $timeout = (int) config('ayuda.redir.timeout_seconds', 5);
        $fullUrl = $baseUrl . '/' . ltrim($path, '/');

        if (!UrlGuard::validatePublicHttpsUrl($fullUrl) || $bearerToken === null || $bearerToken === '') {
            return null;
        }

        $ch = curl_init($fullUrl);
        if ($ch === false) {
            return null;
        }

        $headers = [
            'Accept: application/json',
            'Authorization: Bearer ' . $bearerToken,
            'User-Agent: ayudaecuador-online/1.0',
        ];

        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CUSTOMREQUEST => strtoupper($method),
            CURLOPT_CONNECTTIMEOUT => min(3, $timeout),
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_HTTPHEADER => $headers,
        ]);

        if ($payload !== null) {
            $json = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
            $headers[] = 'Content-Type: application/json';
            curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
            curl_setopt($ch, CURLOPT_POSTFIELDS, $json === false ? '{}' : $json);
        }

        $raw = curl_exec($ch);
        $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);

        if ($raw === false || $curlErr !== '' || $httpCode < 200 || $httpCode >= 300) {
            Log::warning('redir.page API request failed', [
                'method' => $method,
                'path' => $path,
                'http_code' => $httpCode,
                'curl_error' => $curlErr !== '' ? $curlErr : null,
            ]);
            return null;
        }

        $decoded = json_decode((string) $raw, true);

        return is_array($decoded) ? $decoded : null;
    }
}
