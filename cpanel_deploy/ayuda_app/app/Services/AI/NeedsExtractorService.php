<?php

declare(strict_types=1);

namespace App\Services\AI;

/**
 * Convierte notas operativas de coordinadores en insumos estructurados listos para guardar.
 */
final class NeedsExtractorService
{
    public function __construct(private readonly GeminiClient $gemini) {}

    /** @return array<string, mixed> */
    public function extractFromFieldNote(string $rawNote, int $centerId, int $actorUserId): array
    {
        $schema = [
            'type' => 'OBJECT',
            'properties' => [
                'operational_summary' => ['type' => 'STRING'],
                'suggested_items' => [
                    'type' => 'ARRAY',
                    'items' => [
                        'type' => 'OBJECT',
                        'properties' => [
                            'category' => [
                                'type' => 'STRING',
                                'enum' => ['agua', 'alimentos', 'medicina', 'ropa', 'voluntarios', 'logistica'],
                            ],
                            'item_name' => ['type' => 'STRING'],
                            'urgency' => [
                                'type' => 'STRING',
                                'enum' => ['critica', 'alta', 'media', 'cubierta'],
                            ],
                            'quantity_needed' => ['type' => 'STRING'],
                            'description' => ['type' => 'STRING'],
                        ],
                        'required' => ['category', 'item_name', 'urgency', 'quantity_needed', 'description'],
                    ],
                ],
            ],
            'required' => ['operational_summary', 'suggested_items'],
        ];

        return $this->gemini->generateStructuredJson(
            taskType: 'needs_extraction',
            systemInstruction: 'Extrae necesidades humanitarias de notas operativas en español ecuatoriano. Clasifica estrictamente en agua, alimentos, medicina, ropa, voluntarios o logistica. No inventes cantidades no mencionadas (usa "Por definir" si falta).',
            userPrompt: $rawNote,
            responseSchema: $schema,
            centerId: $centerId,
            actorUserId: $actorUserId
        );
    }
}
