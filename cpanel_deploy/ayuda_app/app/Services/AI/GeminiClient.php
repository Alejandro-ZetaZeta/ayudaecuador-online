<?php

declare(strict_types=1);

namespace App\Services\AI;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Cliente server-side para Gemini API con esquema JSON estructurado y bitácora ai_triage_logs.
 */
final class GeminiClient
{
    /**
     * @param array<string, mixed> $responseSchema
     * @return array{data: array<string, mixed>, model: string, latency_ms: int}
     */
    public function generateStructuredJson(
        string $taskType,
        string $systemInstruction,
        string $userPrompt,
        array $responseSchema,
        ?int $centerId = null,
        ?int $actorUserId = null
    ): array {
        $apiKey = (string) config('ayuda.ai.gemini_api_key', '');
        $model = (string) config('ayuda.ai.gemini_model', 'gemini-helium');
        if ($apiKey === '') {
            throw new RuntimeException('GEMINI_API_KEY no está configurada en el servidor.');
        }

        $started = microtime(true);
        $endpoint = sprintf(
            'https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent',
            rawurlencode($model)
        );

        $response = Http::timeout((int) config('ayuda.ai.timeout_seconds', 15))
            ->acceptJson()
            ->withHeaders(['x-goog-api-key' => $apiKey])
            ->post($endpoint, [
                'systemInstruction' => [
                    'parts' => [['text' => $systemInstruction]],
                ],
                'contents' => [
                    [
                        'role' => 'user',
                        'parts' => [['text' => $userPrompt]],
                    ],
                ],
                'generationConfig' => [
                    'temperature' => 0.2,
                    'responseMimeType' => 'application/json',
                    'responseSchema' => $responseSchema,
                ],
            ]);

        if (!$response->successful()) {
            throw new RuntimeException('El servicio de IA no respondió correctamente.');
        }

        $payload = $response->json();
        $rawText = (string) ($payload['candidates'][0]['content']['parts'][0]['text'] ?? '');
        $decoded = json_decode($rawText, true);

        if (!is_array($decoded)) {
            throw new RuntimeException('La respuesta estructurada de IA no pudo interpretarse.');
        }

        $latencyMs = (int) round((microtime(true) - $started) * 1000);

        DB::table('ai_triage_logs')->insert([
            'center_id' => $centerId,
            'actor_user_id' => $actorUserId,
            'task_type' => $taskType,
            'model_name' => $model,
            'input_hash' => hash('sha256', $userPrompt),
            'output_json' => json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'latency_ms' => $latencyMs,
            'created_at' => CarbonImmutable::now('America/Guayaquil')->format('Y-m-d H:i:s'),
        ]);

        return [
            'data' => $decoded,
            'model' => $model,
            'latency_ms' => $latencyMs,
        ];
    }
}
