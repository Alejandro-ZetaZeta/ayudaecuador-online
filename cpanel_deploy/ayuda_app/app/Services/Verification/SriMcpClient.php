<?php

declare(strict_types=1);

namespace App\Services\Verification;

use App\Services\Security\UrlGuard;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Conector listo para consultar un servidor MCP externo que valide RUC/Cédula contra el SRI.
 * Si SRI_MCP_URL no está configurado aún, degrada limpiamente a validación algorítmica local.
 */
final class SriMcpClient
{
    /** @return array<string, mixed> */
    public function verify(string $rucOrId): array
    {
        $local = EcuadorIdValidator::validate($rucOrId);
        $mcpUrl = rtrim((string) config('ayuda.sri.mcp_url', ''), '/');
        $mcpToken = (string) config('ayuda.sri.mcp_token', '');

        if ($mcpUrl === '' || !UrlGuard::validatePublicHttpsUrl($mcpUrl)) {
            return [
                'source' => 'local_modulo_check',
                'sri_mcp_connected' => false,
                'local_validation' => $local,
                'sri_status' => null,
                'taxpayer_name' => null,
            ];
        }

        try {
            $req = Http::timeout((int) config('ayuda.sri.timeout_seconds', 6))
                ->acceptJson();

            if ($mcpToken !== '') {
                $req = $req->withToken($mcpToken);
            }

            $res = $req->post("{$mcpUrl}/tools/verify_sri_id", [
                'identifier' => preg_replace('/\D+/', '', $rucOrId) ?: '',
            ]);

            if ($res->successful()) {
                $data = $res->json();
                return [
                    'source' => 'sri_mcp',
                    'sri_mcp_connected' => true,
                    'local_validation' => $local,
                    'sri_status' => $data['estado'] ?? $data['status'] ?? null,
                    'taxpayer_name' => $data['razon_social'] ?? $data['name'] ?? null,
                    'raw' => $data,
                ];
            }
        } catch (Throwable) {
            // Degrada sin bloquear al revisor super_admin
        }

        return [
            'source' => 'local_fallback_after_mcp_error',
            'sri_mcp_connected' => false,
            'local_validation' => $local,
            'sri_status' => null,
            'taxpayer_name' => null,
        ];
    }
}
