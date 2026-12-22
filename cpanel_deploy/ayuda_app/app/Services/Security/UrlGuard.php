<?php

declare(strict_types=1);

namespace App\Services\Security;

/**
 * Validación estricta anti-SSRF para URLs de webhooks, feeds RSS y enlaces ciudadanos.
 */
final class UrlGuard
{
    public static function validatePublicHttpsUrl(string $rawUrl): bool
    {
        $url = trim($rawUrl);
        if ($url === '' || strlen($url) > 500) {
            return false;
        }

        $parts = parse_url($url);
        if (!is_array($parts)) {
            return false;
        }

        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = strtolower((string) ($parts['host'] ?? ''));
        if ($scheme !== 'https' || $host === '') {
            return false;
        }

        if (isset($parts['user']) || isset($parts['pass'])) {
            return false;
        }

        if (
            in_array($host, ['localhost', 'localhost.localdomain'], true) ||
            str_ends_with($host, '.local') ||
            str_ends_with($host, '.internal')
        ) {
            return false;
        }

        if (filter_var($host, FILTER_VALIDATE_IP) !== false) {
            return self::isPublicIp($host);
        }

        $recordsA = @dns_get_record($host, DNS_A);
        $recordsAAAA = @dns_get_record($host, DNS_AAAA);
        $ips = [];

        if (is_array($recordsA)) {
            foreach ($recordsA as $rec) {
                if (!empty($rec['ip'])) {
                    $ips[] = (string) $rec['ip'];
                }
            }
        }
        if (is_array($recordsAAAA)) {
            foreach ($recordsAAAA as $rec) {
                if (!empty($rec['ipv6'])) {
                    $ips[] = (string) $rec['ipv6'];
                }
            }
        }

        if ($ips === []) {
            return false;
        }

        foreach ($ips as $ip) {
            if (!self::isPublicIp($ip)) {
                return false;
            }
        }

        return true;
    }

    public static function isPublicIp(string $ip): bool
    {
        return filter_var(
            $ip,
            FILTER_VALIDATE_IP,
            FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE
        ) !== false;
    }
}
