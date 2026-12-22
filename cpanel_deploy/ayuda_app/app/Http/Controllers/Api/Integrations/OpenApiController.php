<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Integrations;

use App\Http\Controllers\Controller;
use App\Models\Center;
use App\Services\Integrations\LndExporter;
use App\Services\Integrations\PaquidermusMcpClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;

final class OpenApiController extends Controller
{
    public function openApiSpec(): JsonResponse
    {
        $baseUrl = rtrim((string) config('app.url', 'https://ayudaecuador.online'), '/');

        return response()->json([
            'openapi' => '3.1.0',
            'info' => [
                'title' => 'ayudaecuador.online Partner & Open Humanitarian API',
                'version' => '1.0.0',
                'description' => 'API pública de centros verificados, boletines oficiales, GeoJSON RFC 7946, formato abierto LANDDY (.lnd) y sincronización segura de inventarios para entidades.',
                'license' => [
                    'name' => 'MITNC-1.0',
                    'url' => 'https://github.com/the-shop/mitnc',
                ],
            ],
            'servers' => [['url' => $baseUrl]],
            'components' => [
                'securitySchemes' => [
                    'PartnerBearer' => [
                        'type' => 'http',
                        'scheme' => 'bearer',
                        'description' => 'Token Bearer emitido por center_admin o super_admin desde api_clients.',
                    ],
                ],
            ],
            'paths' => [
                '/api/public/centers' => ['get' => ['summary' => 'Directorio público de centros verificados']],
                '/api/public/centers/{slug}' => ['get' => ['summary' => 'Ficha completa de centro verificado']],
                '/api/public/bulletins' => ['get' => ['summary' => 'Boletines oficiales por capa territorial']],
                '/api/public/citizen-reports' => ['post' => ['summary' => 'Enviar reporte ciudadano o enlace social/RSS (entra a pending_review)']],
                '/api/v1/public/centers.geojson' => ['get' => ['summary' => 'Centros verificados en GeoJSON RFC 7946']],
                '/api/v1/public/centers.lnd' => ['get' => ['summary' => 'Centros verificados en formato LANDDY (.lnd) sin PII']],
                '/api/v1/public/bulletins.lnd' => ['get' => ['summary' => 'Boletines oficiales en formato LANDDY (.lnd)']],
                '/api/v1/agent-playbook.json' => ['get' => ['summary' => 'Playbook RBAC legible por agentes: roles, acciones, alcances y compuertas humanas']],
                '/api/v1/center/needs/bulk' => [
                    'post' => [
                        'summary' => 'Sincronización masiva JSON/CSV de necesidades del centro',
                        'security' => [['PartnerBearer' => []]],
                    ],
                ],
            ],
        ]);
    }

    public function agentPlaybook(): JsonResponse
    {
        return response()->json([
            'platform' => 'ayudaecuador.online',
            'license' => 'LicenseRef-MITNC-1.0',
            'timezone' => config('ayuda.timezone'),
            'human_in_the_loop_invariants' => [
                'Ningún agente IA ni conector externo puede aprobar un centro (verified) ni publicar un reporte sin confirmación humana.',
                'Los feeds públicos (.json, .geojson, .lnd) omiten PII conforme a la LOPDP del Ecuador.',
                'Toda URL externa pasa por UrlGuard anti-SSRF y LIBXML_NONET.',
            ],
            'roles' => [
                'public' => ['scope' => 'only_verified_no_pii', 'endpoints' => ['/api/public/centers', '/api/public/center-requests', '/api/public/citizen-reports', '/api/public/ai/citizen-match']],
                'reporter' => ['scope' => 'center_id', 'endpoints' => ['/api/center/updates']],
                'coordinator' => ['scope' => 'center_id', 'endpoints' => ['/api/center/needs', '/api/center/ai/extract-needs']],
                'center_admin' => ['scope' => 'center_id', 'endpoints' => ['/api/center/profile', '/api/center/staff', '/api/center/api-clients', '/api/center/webhooks']],
                'official_media' => ['scope' => 'media_tier + province/canton', 'endpoints' => ['/api/media/bulletins', '/api/media/rss-sources', '/api/media/citizen-reports/{id}/review', '/api/media/ai/classify-report']],
                'super_admin' => ['scope' => 'global_audited', 'endpoints' => ['/api/admin/centers/{id}/verify-sri', '/api/admin/centers/{id}/ai-triage', '/api/admin/centers/{id}/review', '/api/admin/lopdp/arco-requests']],
                'partner_api' => ['scope' => 'api_client.center_id + scopes', 'endpoints' => ['/api/v1/center/needs/bulk', '/api/v1/public/centers.geojson', '/api/v1/public/centers.lnd']],
            ],
        ]);
    }

    public function geoJsonCenters(): JsonResponse
    {
        $centers = Center::query()
            ->publicVerified()
            ->with(['province:id,name', 'canton:id,name', 'needs:id,center_id,category,item_name,urgency'])
            ->get([
                'id',
                'slug',
                'name',
                'entity_type',
                'operational_status',
                'province_id',
                'canton_id',
                'address_line',
                'operating_hours',
                'public_contact_phone',
                'latitude',
                'longitude',
            ]);

        $features = $centers->map(static function (Center $c): array {
            return [
                'type' => 'Feature',
                'id' => $c->slug,
                'geometry' => [
                    'type' => 'Point',
                    'coordinates' => [(float) $c->longitude, (float) $c->latitude],
                ],
                'properties' => [
                    'name' => $c->name,
                    'slug' => $c->slug,
                    'entity_type' => $c->entity_type,
                    'operational_status' => $c->operational_status,
                    'province' => $c->province?->name,
                    'canton' => $c->canton?->name,
                    'address_line' => $c->address_line,
                    'operating_hours' => $c->operating_hours,
                    'public_contact_phone' => $c->public_contact_phone,
                    'critical_needs_count' => $c->needs->where('urgency', 'critica')->count(),
                ],
            ];
        })->values()->all();

        return response()->json([
            'type' => 'FeatureCollection',
            'features' => $features,
        ], 200, ['Content-Type' => 'application/geo+json; charset=utf-8']);
    }

    public function lndCenters(LndExporter $exporter): Response
    {
        return response($exporter->exportVerifiedCenters(), 200, [
            'Content-Type' => 'text/plain; charset=utf-8',
            'Content-Disposition' => 'inline; filename="ayudaecuador-centers.lnd"',
            'X-Lnd-Spec' => 'https://github.com/vikingux/lnd-format',
        ]);
    }

    public function lndBulletins(LndExporter $exporter): Response
    {
        return response($exporter->exportOfficialBulletins(), 200, [
            'Content-Type' => 'text/plain; charset=utf-8',
            'Content-Disposition' => 'inline; filename="ayudaecuador-bulletins.lnd"',
            'X-Lnd-Spec' => 'https://github.com/vikingux/lnd-format',
        ]);
    }

    public function syncPaquidermus(PaquidermusMcpClient $mcp): JsonResponse
    {
        return response()->json($mcp->pushVerifiedCentersIndex());
    }
}
