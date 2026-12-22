<?php

declare(strict_types=1);

namespace App\Services\AI;

use App\Models\Center;

/**
 * Emparejamiento en lenguaje natural para donantes sobre centros ESTRICTAMENTE verificados.
 */
final class CitizenMatcherService
{
    public function __construct(private readonly GeminiClient $gemini) {}

    /** @return array<string, mixed> */
    public function matchDonorQuery(string $citizenQuery, ?int $provinceId = null): array
    {
        $query = Center::query()
            ->publicVerified()
            ->whereIn('operational_status', ['activo', 'saturado'])
            ->with([
                'province:id,name',
                'canton:id,name',
                'needs' => function ($q): void {
                    $q->whereIn('urgency', ['critica', 'alta', 'media'])
                        ->select(['id', 'center_id', 'category', 'item_name', 'urgency', 'quantity_needed']);
                },
            ]);

        if ($provinceId !== null) {
            $query->where('province_id', $provinceId);
        }

        $centers = $query->limit(35)->get([
            'id',
            'slug',
            'name',
            'province_id',
            'canton_id',
            'address_line',
            'operating_hours',
            'operational_status',
        ]);

        if ($centers->isEmpty()) {
            return [
                'answer' => 'No hay centros verificados disponibles en este momento con ese filtro.',
                'recommended_center_slugs' => [],
                'centers' => [],
            ];
        }

        $compactCatalog = $centers->map(static function (Center $c): array {
            return [
                'slug' => $c->slug,
                'name' => $c->name,
                'province' => $c->province?->name,
                'canton' => $c->canton?->name,
                'address' => $c->address_line,
                'hours' => $c->operating_hours,
                'status' => $c->operational_status,
                'needs' => $c->needs->map(static fn ($n): array => [
                    'category' => $n->category,
                    'item' => $n->item_name,
                    'urgency' => $n->urgency,
                    'qty' => $n->quantity_needed,
                ])->all(),
            ];
        })->values()->all();

        $schema = [
            'type' => 'OBJECT',
            'properties' => [
                'answer' => ['type' => 'STRING'],
                'recommended_center_slugs' => [
                    'type' => 'ARRAY',
                    'items' => ['type' => 'STRING'],
                ],
                'tips' => ['type' => 'STRING'],
            ],
            'required' => ['answer', 'recommended_center_slugs', 'tips'],
        ];

        $ai = $this->gemini->generateStructuredJson(
            taskType: 'citizen_match',
            systemInstruction: 'Eres un asistente cívico de ayudaecuador.online. Recomienda ÚNICAMENTE centros presentes en el catálogo JSON adjunto (todos verificados). No inventes centros ni teléfonos.',
            userPrompt: json_encode([
                'consulta_ciudadana' => $citizenQuery,
                'centros_verificados' => $compactCatalog,
            ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: $citizenQuery,
            responseSchema: $schema
        );

        $slugs = $ai['data']['recommended_center_slugs'] ?? [];
        $matched = $centers->whereIn('slug', is_array($slugs) ? $slugs : [])->values();

        return [
            'answer' => $ai['data']['answer'] ?? '',
            'tips' => $ai['data']['tips'] ?? '',
            'recommended_center_slugs' => $slugs,
            'centers' => $matched,
            'model' => $ai['model'],
            'latency_ms' => $ai['latency_ms'],
        ];
    }
}
