<?php

declare(strict_types=1);

namespace App\Services\Integrations;

use App\Services\Security\UrlGuard;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Conector HTTP hacia servidor externo Paquidermus Index v0.5.1 (https://github.com/vikingux/paquidermus-index).
 * Mantiene los índices FTS5/sqlite-vec fuera del servidor web principal.
 * SOLO Fase 1 (centros verificados en formato .lnd sin PII). Prohibido usar para Fase 2.
 */
final class PaquidermusMcpClient
{
    public function __construct(private readonly LndExporter $exporter) {}

    /** @return array{base_url: string, mcp_url: string, namespace: string} */
    private function resolveEndpoints(): array
    {
        $configuredBase = rtrim((string) config('ayuda.paquidermus.base_url', ''), '/');
        $configuredMcp = rtrim((string) config('ayuda.paquidermus.mcp_url', ''), '/');
        $rawNs = strtolower(trim((string) config('ayuda.paquidermus.namespace', 'ayudaecuador')));
        $namespace = preg_match('/^[a-z0-9][a-z0-9_-]{0,62}$/', $rawNs) ? $rawNs : 'ayudaecuador';

        if ($configuredBase === '' && $configuredMcp !== '') {
            $configuredBase = (string) preg_replace('#/mcp/[^/]+$#', '', $configuredMcp);
        }

        if ($configuredMcp === '' && $configuredBase !== '') {
            $configuredMcp = "{$configuredBase}/mcp/{$namespace}";
        }

        return [
            'base_url' => rtrim($configuredBase, '/'),
            'mcp_url' => rtrim($configuredMcp, '/'),
            'namespace' => $namespace,
        ];
    }

    /** @return array<string, mixed>|null */
    private function decodeMcpPayload(string $rawBody): ?array
    {
        $trimmed = trim($rawBody);
        if ($trimmed === '') {
            return null;
        }

        if (str_starts_with($trimmed, '{')) {
            $decoded = json_decode($trimmed, true);
            return is_array($decoded) ? $decoded : null;
        }

        // Soporte Streamable HTTP (SSE: líneas "data: {...}")
        foreach (preg_split('/\r?\n/', $trimmed) ?: [] as $line) {
            if (str_starts_with($line, 'data:')) {
                $jsonPart = trim(substr($line, 5));
                if ($jsonPart !== '' && str_starts_with($jsonPart, '{')) {
                    $decoded = json_decode($jsonPart, true);
                    if (is_array($decoded)) {
                        return $decoded;
                    }
                }
            }
        }

        return null;
    }

    /** @return array<string, mixed> */
    public function pushVerifiedCentersIndex(): array
    {
        $ep = $this->resolveEndpoints();
        $token = (string) config('ayuda.paquidermus.mcp_token', '');
        $ingestUrl = "{$ep['base_url']}/ingest/{$ep['namespace']}/centers.lnd";

        if ($ep['base_url'] === '' || !UrlGuard::validatePublicHttpsUrl($ingestUrl)) {
            return [
                'connected' => false,
                'reason' => 'PAQUIDERMUS_BASE_URL / PAQUIDERMUS_MCP_URL no configurado o no es HTTPS público.',
            ];
        }

        if ($token === '') {
            return [
                'connected' => false,
                'reason' => 'PAQUIDERMUS_MCP_TOKEN (scope write/admin) no configurado.',
            ];
        }

        $lndDocument = $this->exporter->exportVerifiedCenters();

        try {
            $res = Http::timeout((int) config('ayuda.paquidermus.timeout_seconds', 6))
                ->withoutRedirecting()
                ->withToken($token)
                ->withBody($lndDocument, 'text/plain; charset=utf-8')
                ->put($ingestUrl);

            return [
                'connected' => $res->successful(),
                'status' => $res->status(),
                'namespace' => $ep['namespace'],
                'phase2_excluded' => true,
                'bytes_sent' => strlen($lndDocument),
                'response' => $res->json(),
            ];
        } catch (Throwable $e) {
            return [
                'connected' => false,
                'reason' => mb_substr($e->getMessage(), 0, 200),
            ];
        }
    }

    /** @return array<string, mixed> */
    public function queryHybridIndex(string $query, int $limit = 8): array
    {
        $ep = $this->resolveEndpoints();
        $token = (string) config('ayuda.paquidermus.read_token', '');
        if ($token === '') {
            $token = (string) config('ayuda.paquidermus.mcp_token', '');
        }

        if ($ep['mcp_url'] === '' || $token === '' || !UrlGuard::validatePublicHttpsUrl($ep['mcp_url'])) {
            return ['connected' => false, 'results' => []];
        }

        $cleanQuery = mb_substr(trim($query), 0, 240);
        if ($cleanQuery === '') {
            return ['connected' => false, 'results' => []];
        }

        try {
            $res = Http::timeout((int) config('ayuda.paquidermus.timeout_seconds', 6))
                ->withoutRedirecting()
                ->withToken($token)
                ->withHeaders([
                    'Accept' => 'application/json, text/event-stream',
                ])
                ->post($ep['mcp_url'], [
                    'jsonrpc' => '2.0',
                    'id' => 1,
                    'method' => 'tools/call',
                    'params' => [
                        'name' => 'search',
                        'arguments' => [
                            'text' => $cleanQuery,
                            'max' => max(1, min(20, $limit)),
                        ],
                    ],
                ]);

            if ($res->successful()) {
                $envelope = $this->decodeMcpPayload($res->body());
                $contentText = $envelope['result']['content'][0]['text'] ?? null;
                $parsedResult = is_string($contentText) ? json_decode($contentText, true) : null;

                return [
                    'connected' => true,
                    'namespace' => $ep['namespace'],
                    'phase2_excluded' => true,
                    'results' => is_array($parsedResult) ? $parsedResult : ($envelope['result'] ?? []),
                ];
            }
        } catch (Throwable) {
            // Degradación limpia
        }

        return ['connected' => false, 'results' => []];
    }

    /** @return array<string, mixed> */
    public function getStatus(): array
    {
        $ep = $this->resolveEndpoints();
        $token = (string) config('ayuda.paquidermus.read_token', '');
        if ($token === '') {
            $token = (string) config('ayuda.paquidermus.mcp_token', '');
        }

        $statusUrl = "{$ep['base_url']}/status";
        if ($ep['base_url'] === '' || $token === '' || !UrlGuard::validatePublicHttpsUrl($statusUrl)) {
            return ['connected' => false, 'namespace' => $ep['namespace']];
        }

        try {
            $res = Http::timeout((int) config('ayuda.paquidermus.timeout_seconds', 6))
                ->withoutRedirecting()
                ->withToken($token)
                ->acceptJson()
                ->get($statusUrl);

            if ($res->successful()) {
                return [
                    'connected' => true,
                    'namespace' => $ep['namespace'],
                    'phase2_excluded' => true,
                    'status' => $res->json(),
                ];
            }
        } catch (Throwable) {
            // Degradación limpia
        }

        return ['connected' => false, 'namespace' => $ep['namespace']];
    }
}

