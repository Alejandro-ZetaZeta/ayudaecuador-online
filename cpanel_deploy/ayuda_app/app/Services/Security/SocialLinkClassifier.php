<?php

declare(strict_types=1);

namespace App\Services\Security;

/**
 * Clasifica enlaces públicos HTTPS de redes sociales, mensajería o medios
 * aportados en reportes ciudadanos sin hacer scraping ciego.
 */
final class SocialLinkClassifier
{
    /** @return array{platform: string, host: string, handle: ?string, is_safe_https: bool} */
    public static function inspect(?string $rawUrl): array
    {
        if ($rawUrl === null || trim($rawUrl) === '') {
            return [
                'platform' => 'otro',
                'host' => '',
                'handle' => null,
                'is_safe_https' => true,
            ];
        }

        $url = trim($rawUrl);
        if (!UrlGuard::validatePublicHttpsUrl($url)) {
            return [
                'platform' => 'otro',
                'host' => '',
                'handle' => null,
                'is_safe_https' => false,
            ];
        }

        $parts = parse_url($url);
        $host = strtolower((string) ($parts['host'] ?? ''));
        $host = preg_replace('/^www\./', '', $host) ?: $host;
        $path = trim((string) ($parts['path'] ?? ''), '/');
        $segments = $path === '' ? [] : explode('/', $path);

        $platform = match (true) {
            in_array($host, ['x.com', 'twitter.com', 'mobile.twitter.com'], true) => 'x_twitter',
            in_array($host, ['facebook.com', 'm.facebook.com', 'fb.watch'], true) => 'facebook',
            in_array($host, ['instagram.com'], true) => 'instagram',
            in_array($host, ['tiktok.com', 'vm.tiktok.com'], true) => 'tiktok',
            in_array($host, ['youtube.com', 'm.youtube.com', 'youtu.be'], true) => 'youtube',
            in_array($host, ['t.me', 'telegram.me'], true) => 'telegram',
            str_ends_with($host, '.gob.ec') || str_ends_with($host, '.edu.ec') => 'web_oficial',
            str_contains($path, 'rss') || str_ends_with($path, '.xml') || str_ends_with($path, 'feed') => 'rss',
            default => 'otro',
        };

        $handle = null;
        if ($segments !== [] && in_array($platform, ['x_twitter', 'instagram', 'tiktok', 'telegram', 'facebook'], true)) {
            $first = $segments[0];
            if (!in_array(strtolower($first), ['watch', 'reel', 'share', 'p', 'stories', 'groups'], true)) {
                $handle = substr(ltrim($first, '@'), 0, 120);
            }
        }

        return [
            'platform' => $platform,
            'host' => $host,
            'handle' => $handle,
            'is_safe_https' => true,
        ];
    }
}
