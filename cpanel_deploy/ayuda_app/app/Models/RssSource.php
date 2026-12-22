<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RssSource extends Model
{
    protected $table = 'rss_sources';

    public $timestamps = false;

    protected $fillable = [
        'owner_user_id',
        'organization_name',
        'feed_url',
        'trust_tier',
        'province_id',
        'canton_id',
        'status',
        'poll_interval_sec',
        'last_fetched_at',
        'etag',
        'last_modified',
        'last_error',
        'verified_by',
        'verified_at',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'poll_interval_sec' => 'integer',
            'last_fetched_at' => 'datetime',
            'verified_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_user_id');
    }

    public function province(): BelongsTo
    {
        return $this->belongsTo(Province::class, 'province_id');
    }

    public function canton(): BelongsTo
    {
        return $this->belongsTo(Canton::class, 'canton_id');
    }
}
