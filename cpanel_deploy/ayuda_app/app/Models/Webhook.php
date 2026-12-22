<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Webhook extends Model
{
    protected $table = 'webhooks';

    public $timestamps = false;

    protected $fillable = [
        'center_id',
        'organization_name',
        'target_url',
        'hmac_secret_encrypted',
        'events_json',
        'is_active',
        'created_by',
        'created_at',
    ];

    protected $hidden = ['hmac_secret_encrypted'];

    protected function casts(): array
    {
        return [
            'events_json' => 'array',
            'is_active' => 'boolean',
            'created_at' => 'datetime',
        ];
    }

    public function center(): BelongsTo
    {
        return $this->belongsTo(Center::class, 'center_id');
    }

    public function deliveries(): HasMany
    {
        return $this->hasMany(WebhookDelivery::class, 'webhook_id');
    }
}
