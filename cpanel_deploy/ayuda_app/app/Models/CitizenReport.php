<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CitizenReport extends Model
{
    protected $table = 'citizen_reports';

    public $timestamps = false;

    protected $fillable = [
        'uuid',
        'rss_source_id',
        'reporter_name',
        'reporter_contact',
        'province_id',
        'canton_id',
        'source_url',
        'source_platform',
        'social_handle',
        'title',
        'summary',
        'latitude',
        'longitude',
        'ai_classification_json',
        'verification_status',
        'linked_center_id',
        'reviewed_by',
        'reviewed_at',
        'review_notes',
        'submitted_ip_hash',
        'lopdp_consent_accepted',
        'lopdp_consent_version',
        'lopdp_consent_at',
        'anonymized_at',
        'created_at',
    ];

    protected $hidden = [
        'reporter_name',
        'reporter_contact',
        'submitted_ip_hash',
    ];

    protected function casts(): array
    {
        return [
            'reporter_contact' => 'encrypted',
            'latitude' => 'float',
            'longitude' => 'float',
            'ai_classification_json' => 'array',
            'lopdp_consent_accepted' => 'boolean',
            'lopdp_consent_at' => 'datetime',
            'anonymized_at' => 'datetime',
            'reviewed_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }

    public function rssSource(): BelongsTo
    {
        return $this->belongsTo(RssSource::class, 'rss_source_id');
    }

    public function province(): BelongsTo
    {
        return $this->belongsTo(Province::class, 'province_id');
    }

    public function canton(): BelongsTo
    {
        return $this->belongsTo(Canton::class, 'canton_id');
    }

    public function linkedCenter(): BelongsTo
    {
        return $this->belongsTo(Center::class, 'linked_center_id');
    }
}
