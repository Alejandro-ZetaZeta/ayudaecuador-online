<?php

declare(strict_types=1);

namespace App\Jobs;

use App\Models\WebhookDelivery;
use App\Services\Security\UrlGuard;
use Carbon\CarbonImmutable;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Throwable;

final class DispatchWebhookDeliveryJob implements ShouldQueue
{
    use Dispatchable;
    use InteractsWithQueue;
    use Queueable;
    use SerializesModels;

    public int $tries = 1;

    public function __construct(public readonly int $deliveryId) {}

    public function handle(): void
    {
        $delivery = WebhookDelivery::query()->with('webhook')->find($this->deliveryId);
        if ($delivery === null || $delivery->webhook === null) {
            return;
        }

        $webhook = $delivery->webhook;
        if (!$webhook->is_active || $delivery->status === 'delivered' || $delivery->status === 'dead') {
            return;
        }

        if (!UrlGuard::validatePublicHttpsUrl($webhook->target_url)) {
            $delivery->update([
                'status' => 'dead',
                'last_error' => 'URL bloqueada por política anti-SSRF.',
            ]);
            return;
        }

        $attempt = ((int) $delivery->attempts) + 1;
        $now = CarbonImmutable::now('America/Guayaquil');

        try {
            $secret = Crypt::decryptString($webhook->hmac_secret_encrypted);
            $timestamp = (string) $now->getTimestamp();
            $bodyJson = json_encode($delivery->payload_json, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '{}';
            $signature = hash_hmac('sha256', "{$timestamp}.{$bodyJson}", $secret);

            $response = Http::timeout(6)
                ->withHeaders([
                    'Content-Type' => 'application/json',
                    'User-Agent' => 'AyudaEcuadorWebhooks/1.0',
                    'X-AyudaEC-Event' => $delivery->event_name,
                    'X-AyudaEC-Delivery' => (string) $delivery->id,
                    'X-AyudaEC-Signature' => "t={$timestamp},v1={$signature}",
                ])
                ->withBody($bodyJson, 'application/json')
                ->post($webhook->target_url);

            if ($response->successful()) {
                $delivery->update([
                    'status' => 'delivered',
                    'attempts' => $attempt,
                    'http_status' => $response->status(),
                    'last_error' => null,
                ]);
                return;
            }

            $this->scheduleRetry($delivery, $attempt, $response->status(), 'HTTP ' . $response->status(), $now);
        } catch (Throwable $e) {
            $this->scheduleRetry($delivery, $attempt, null, mb_substr($e->getMessage(), 0, 240), $now);
        }
    }

    private function scheduleRetry(
        WebhookDelivery $delivery,
        int $attempt,
        ?int $httpStatus,
        string $error,
        CarbonImmutable $now
    ): void {
        $backoffSeconds = [60, 300, 1200];
        if ($attempt >= 4) {
            $delivery->update([
                'status' => 'dead',
                'attempts' => $attempt,
                'http_status' => $httpStatus,
                'last_error' => $error,
            ]);
            return;
        }

        $delay = $backoffSeconds[$attempt - 1] ?? 1200;
        $nextAt = $now->addSeconds($delay);

        $delivery->update([
            'status' => 'failed',
            'attempts' => $attempt,
            'http_status' => $httpStatus,
            'next_retry_at' => $nextAt->format('Y-m-d H:i:s'),
            'last_error' => $error,
        ]);

        self::dispatch($delivery->id)->delay($nextAt);
    }
}
