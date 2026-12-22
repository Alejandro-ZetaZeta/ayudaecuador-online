<?php

declare(strict_types=1);

namespace App\Services\AI;

use App\Models\Center;
use App\Services\Verification\SriMcpClient;

/**
 * Copiloto de triaje documental y RUC/Cédula para super_admin antes de verificar centros.
 */
final class EntityTriageService
{
    public function __construct(
        private readonly GeminiClient $gemini,
        private readonly SriMcpClient $sriMcp
    ) {}

    /** @return array<string, mixed> */
    public function analyzeCenterApplication(Center $center, int $actorUserId): array
    {
        $sriResult = $this->sriMcp->verify($center->ruc_or_id);

        $center->loadMissing(['province', 'canton']);

        $coordsInsideEcuador = $this->isInsideEcuador((float) $center->latitude, (float) $center->longitude);
        $summaryPrompt = json_encode([
            'center_name' => $center->name,
            'entity_type' => $center->entity_type,
            'ruc_or_id_valid_algorithm' => $sriResult['local_validation'] ?? null,
            'sri_mcp' => $sriResult,
            'province' => $center->province?->name,
            'canton' => $center->canton?->name,
            'address_line' => $center->address_line,
            'coords_inside_ecuador' => $coordsInsideEcuador,
            'has_support_document' => $center->support_document_path !== '',
            'support_document_mime' => $center->support_document_mime,
            'representative_email_domain' => substr((string) strrchr($center->representative_email, '@'), 1),
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        $schema = [
            'type' => 'OBJECT',
            'properties' => [
                'risk_level' => ['type' => 'STRING', 'enum' => ['bajo', 'medio', 'alto']],
                'recommended_action' => ['type' => 'STRING', 'enum' => ['verify', 'needs_info', 'reject']],
                'coherence_score' => ['type' => 'INTEGER'],
                'summary' => ['type' => 'STRING'],
                'checks' => [
                    'type' => 'ARRAY',
                    'items' => ['type' => 'STRING'],
                ],
                'warnings' => [
                    'type' => 'ARRAY',
                    'items' => ['type' => 'STRING'],
                ],
            ],
            'required' => ['risk_level', 'recommended_action', 'coherence_score', 'summary', 'checks', 'warnings'],
        ];

        $result = $this->gemini->generateStructuredJson(
            taskType: 'entity_triage',
            systemInstruction: 'Eres un analista de cumplimiento humanitario para ayudaecuador.online en Ecuador. Evalúa coherencia documental, ubicación y RUC/Cédula. Nunca apruebes automáticamente: solo emite recomendación técnica breve para el super_admin humano.',
            userPrompt: "Evalúa esta solicitud de centro de acopio:\n" . (string) $summaryPrompt,
            responseSchema: $schema,
            centerId: (int) $center->id,
            actorUserId: $actorUserId
        );

        return [
            'sri_check' => $sriResult,
            'coords_inside_ecuador' => $coordsInsideEcuador,
            'ai_triage' => $result['data'],
            'model' => $result['model'],
            'latency_ms' => $result['latency_ms'],
        ];
    }

    private function isInsideEcuador(float $lat, float $lng): bool
    {
        $cont = config('ayuda.ecuador_bounds.continental');
        $gal = config('ayuda.ecuador_bounds.galapagos');

        $inCont = $lat >= $cont['lat_min'] && $lat <= $cont['lat_max']
            && $lng >= $cont['lng_min'] && $lng <= $cont['lng_max'];
        $inGal = $lat >= $gal['lat_min'] && $lat <= $gal['lat_max']
            && $lng >= $gal['lng_min'] && $lng <= $gal['lng_max'];

        return $inCont || $inGal;
    }
}
