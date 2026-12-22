<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WebhookDelivery extends Model
{
    protected $table = 'webhook_deliveries';

    public $timestamps = false;

    protected $fillable = [
        'webhook_id',
        'event_name',
        'payload_json',
        'status',
        'attempts',
        'http_status',
        'next_retry_at',
        'last_error',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'payload_json' => 'array',
            'attempts' => 'integer',
            'http_status' => 'integer',
            'next_retry_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }

    public function webhook(): BelongsTo
    {
        return $this->belongsTo(Webhook::class, 'webhook_id');
    }
}
