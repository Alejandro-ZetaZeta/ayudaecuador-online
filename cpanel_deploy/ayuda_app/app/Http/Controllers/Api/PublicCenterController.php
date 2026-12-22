<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Center;
use App\Models\OfficialBulletin;
use App\Models\Province;
use App\Services\Cache\PublicCacheInvalidator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Throwable;

final class PublicCenterController extends Controller
{
    public function locations(): JsonResponse
    {
        $ttl = (int) config('ayuda.public_cache.locations_ttl_seconds', 86400);

        $data = $this->rememberSafe('ayuda:public:locations:v1', $ttl, static function (): array {
            return Province::query()
                ->with(['cantons' => static fn ($q) => $q->orderBy('name')->select(['id', 'province_id', 'name'])])
                ->orderBy('name')
                ->get(['id', 'code', 'name'])
                ->toArray();
        });

        return response()->json(['provinces' => $data]);
    }

    public function index(Request $request, PublicCacheInvalidator $invalidator): JsonResponse
    {
        $version = $invalidator->version('centers');
        $filters = [
            'province_id' => $request->query('province_id'),
            'canton_id' => $request->query('canton_id'),
            'category' => $request->query('category'),
            'urgency' => $request->query('urgency'),
            'operational_status' => $request->query('operational_status'),
            'q' => trim((string) $request->query('q', '')),
        ];

        $cacheKey = sprintf('ayuda:public:centers:v%d:%s', $version, md5(json_encode($filters) ?: ''));
        $ttl = (int) config('ayuda.public_cache.centers_ttl_seconds', 45);

        $centers = $this->rememberSafe($cacheKey, $ttl, static function () use ($filters): array {
            $query = Center::query()
                ->publicVerified()
                ->with([
                    'province:id,code,name',
                    'canton:id,province_id,name',
                    'needs' => static function ($q): void {
                        $q->whereIn('urgency', ['critica', 'alta', 'media'])
                            ->orderByRaw("FIELD(urgency, 'critica', 'alta', 'media')")
                            ->select(['id', 'center_id', 'category', 'item_name', 'urgency', 'quantity_needed', 'updated_at']);
                    },
                ]);

            if (!empty($filters['province_id'])) {
                $query->where('province_id', (int) $filters['province_id']);
            }
            if (!empty($filters['canton_id'])) {
                $query->where('canton_id', (int) $filters['canton_id']);
            }
            if (is_string($filters['operational_status']) && in_array($filters['operational_status'], ['activo', 'saturado', 'cerrado_temporal'], true)) {
                $query->where('operational_status', $filters['operational_status']);
            }
            if ($filters['q'] !== '') {
                $term = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $filters['q']) . '%';
                $query->where(static function ($q) use ($term): void {
                    $q->where('name', 'LIKE', $term)
                        ->orWhere('address_line', 'LIKE', $term);
                });
            }
            if (!empty($filters['category']) || !empty($filters['urgency'])) {
                $query->whereHas('needs', static function ($nq) use ($filters): void {
                    if (!empty($filters['category'])) {
                        $nq->where('category', (string) $filters['category']);
                    }
                    if (!empty($filters['urgency'])) {
                        $nq->where('urgency', (string) $filters['urgency']);
                    }
                });
            }

            return $query->orderBy('name')->get([
                'id',
                'uuid',
                'slug',
                'name',
                'entity_type',
                'public_contact_phone',
                'province_id',
                'canton_id',
                'address_line',
                'reference_notes',
                'latitude',
                'longitude',
                'operating_hours',
                'operational_status',
                'validated_at',
            ])->toArray();
        });

        return response()->json([
            'verified_only' => true,
            'count' => count($centers),
            'centers' => $centers,
        ]);
    }

    public function show(string $slug): JsonResponse
    {
        $center = Center::query()
            ->publicVerified()
            ->where('slug', $slug)
            ->with([
                'province:id,code,name',
                'canton:id,province_id,name',
                'needs' => static fn ($q) => $q->orderByRaw("FIELD(urgency, 'critica', 'alta', 'media', 'cubierta')"),
                'updates' => static fn ($q) => $q->where('is_visible', true)->orderByDesc('created_at')->limit(15),
            ])
            ->first([
                'id',
                'uuid',
                'slug',
                'name',
                'entity_type',
                'public_contact_phone',
                'province_id',
                'canton_id',
                'address_line',
                'reference_notes',
                'latitude',
                'longitude',
                'operating_hours',
                'operational_status',
                'validated_at',
            ]);

        if ($center === null) {
            return response()->json(['error' => 'Centro verificado no encontrado.'], 404);
        }

        return response()->json(['center' => $center]);
    }

    public function bulletins(Request $request, PublicCacheInvalidator $invalidator): JsonResponse
    {
        $version = $invalidator->version('bulletins');
        $provinceId = $request->query('province_id');
        $tier = $request->query('media_tier');
        $key = sprintf('ayuda:public:bulletins:v%d:%s:%s', $version, (string) $provinceId, (string) $tier);
        $ttl = (int) config('ayuda.public_cache.bulletins_ttl_seconds', 60);

        $bulletins = $this->rememberSafe($key, $ttl, static function () use ($provinceId, $tier): array {
            $query = OfficialBulletin::query()
                ->where('is_published', true)
                ->with(['author:id,organization_name,media_tier', 'province:id,name', 'canton:id,name'])
                ->orderByDesc('published_at');

            if (!empty($provinceId)) {
                $query->where(static function ($q) use ($provinceId): void {
                    $q->where('province_id', (int) $provinceId)->orWhere('media_tier', 'nacional');
                });
            }
            if (is_string($tier) && in_array($tier, ['nacional', 'provincial', 'cantonal'], true)) {
                $query->where('media_tier', $tier);
            }

            return $query->limit(25)->get()->toArray();
        });

        return response()->json(['bulletins' => $bulletins]);
    }

    /**
     * @template T
     * @param callable(): T $callback
     * @return T
     */
    private function rememberSafe(string $key, int $ttlSeconds, callable $callback): mixed
    {
        try {
            return Cache::remember($key, $ttlSeconds, $callback);
        } catch (Throwable) {
            return $callback();
        }
    }
}
