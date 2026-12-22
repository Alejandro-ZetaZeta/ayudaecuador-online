<?php

declare(strict_types=1);

namespace App\Services\Integrations;

use App\Jobs\DispatchWebhookDeliveryJob;
use App\Models\Webhook;
use App\Models\WebhookDelivery;
use Carbon\CarbonImmutable;
use Throwable;

final class WebhookDispatcher
{
    /** @param array<string, mixed> $data */
    public function dispatchEvent(string $eventName, ?int $centerId, array $data): void
    {
        $now = CarbonImmutable::now('America/Guayaquil');

        $webhooks = Webhook::query()
            ->where('is_active', true)
            ->where(function ($q) use ($centerId): void {
                $q->whereNull('center_id');
                if ($centerId !== null) {
                    $q->orWhere('center_id', $centerId);
                }
            })
            ->get();

        foreach ($webhooks as $webhook) {
            $events = is_array($webhook->events_json) ? $webhook->events_json : [];
            if (!in_array('*', $events, true) && !in_array($eventName, $events, true)) {
                continue;
            }

            $delivery = WebhookDelivery::query()->create([
                'webhook_id' => $webhook->id,
                'event_name' => $eventName,
                'payload_json' => [
                    'event' => $eventName,
                    'timestamp' => $now->toIso8601String(),
                    'center_id' => $centerId,
                    'data' => $data,
                ],
                'status' => 'pending',
                'attempts' => 0,
                'next_retry_at' => $now->format('Y-m-d H:i:s'),
                'created_at' => $now->format('Y-m-d H:i:s'),
            ]);

            try {
                DispatchWebhookDeliveryJob::dispatch($delivery->id);
            } catch (Throwable) {
                // Queda en webhook_deliveries como pending para reintento por cron
            }
        }
    }
}
