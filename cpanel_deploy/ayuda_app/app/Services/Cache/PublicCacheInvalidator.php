<?php

declare(strict_types=1);

namespace App\Services\Cache;

use Illuminate\Support\Facades\Cache;
use Throwable;

final class PublicCacheInvalidator
{
    public function version(string $namespace): int
    {
        $key = "ns_ver:{$namespace}";

        try {
            $val = Cache::get($key);
            if ($val !== null) {
                return max(1, (int) $val);
            }
            Cache::forever($key, 1);
        } catch (Throwable) {
            if (function_exists('apcu_enabled') && apcu_enabled()) {
                $ok = false;
                $apcuVal = apcu_fetch("ayudaec_{$key}", $ok);
                if ($ok) {
                    return max(1, (int) $apcuVal);
                }
                apcu_store("ayudaec_{$key}", 1, 0);
            }
        }

        return 1;
    }

    public function bump(string $namespace): int
    {
        $key = "ns_ver:{$namespace}";
        $next = 2;

        try {
            if (!Cache::has($key)) {
                Cache::forever($key, 1);
            }
            $next = (int) Cache::increment($key);
        } catch (Throwable) {
            if (function_exists('apcu_enabled') && apcu_enabled()) {
                $next = (int) apcu_inc("ayudaec_{$key}", 1, $ok);
                if (!$ok) {
                    apcu_store("ayudaec_{$key}", 2, 0);
                    $next = 2;
                }
            }
        }

        return $next;
    }
}
