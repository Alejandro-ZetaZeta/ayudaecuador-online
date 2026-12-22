<?php

declare(strict_types=1);

namespace App\Services\AI;

use App\Services\Security\SocialLinkClassifier;

/**
 * Clasifica reportes ciudadanos, enlaces sociales y elementos RSS para moderación de medios oficiales.
 */
final class ReportClassifierService
{
    public function __construct(private readonly GeminiClient $gemini) {}

    /** @return array<string, mixed> */
    public function classify(
        string $title,
        string $summary,
        ?string $sourceUrl,
        ?int $actorUserId = null
    ): array {
        $linkMeta = SocialLinkClassifier::inspect($sourceUrl);

        $schema = [
            'type' => 'OBJECT',
            'properties' => [
                'is_humanitarian_relevant' => ['type' => 'BOOLEAN'],
                'category' => [
                    'type' => 'STRING',
                    'enum' => ['agua', 'alimentos', 'medicina', 'ropa', 'voluntarios', 'logistica', 'alerta_vial_o_clima', 'no_pertinente'],
                ],
                'urgency' => ['type' => 'STRING', 'enum' => ['critica', 'alta', 'media', 'baja']],
                'detected_province' => ['type' => 'STRING'],
                'detected_canton' => ['type' => 'STRING'],
                'credibility_signals' => [
                    'type' => 'ARRAY',
                    'items' => ['type' => 'STRING'],
                ],
                'moderation_recommendation' => [
                    'type' => 'STRING',
                    'enum' => ['priorizar_verificacion', 'verificar_fuente', 'descartar'],
                ],
                'short_synthesis' => ['type' => 'STRING'],
            ],
            'required' => [
                'is_humanitarian_relevant',
                'category',
                'urgency',
                'detected_province',
                'detected_canton',
                'credibility_signals',
                'moderation_recommendation',
                'short_synthesis',
            ],
        ];

        $prompt = json_encode([
            'title' => $title,
            'summary' => $summary,
            'source_url' => $sourceUrl,
            'detected_platform' => $linkMeta['platform'],
            'social_handle' => $linkMeta['handle'],
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        $res = $this->gemini->generateStructuredJson(
            taskType: 'report_rss_classification',
            systemInstruction: 'Clasifica reportes ciudadanos, enlaces de redes sociales (X, Facebook, TikTok, Instagram, Telegram) o notas RSS en Ecuador para ayudar a medios oficiales a priorizar verificación. Nunca publiques ni confirmes hechos sin fuente humana.',
            userPrompt: (string) $prompt,
            responseSchema: $schema,
            centerId: null,
            actorUserId: $actorUserId
        );

        $res['link_meta'] = $linkMeta;

        return $res;
    }
}
