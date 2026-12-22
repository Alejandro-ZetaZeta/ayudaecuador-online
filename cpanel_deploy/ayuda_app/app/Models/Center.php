<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Center extends Model
{
    protected $table = 'centers';

    protected $fillable = [
        'uuid',
        'slug',
        'short_url',
        'redir_link_id',
        'qr_image_url',
        'qr_updated_at',
        'name',
        'entity_type',
        'ruc_or_id',
        'ruc_or_id_hash',
        'representative_name',
        'representative_email',
        'representative_phone',
        'public_contact_phone',
        'province_id',
        'canton_id',
        'address_line',
        'reference_notes',
        'latitude',
        'longitude',
        'operating_hours',
        'verification_status',
        'operational_status',
        'support_document_path',
        'support_document_mime',
        'submitted_ip_hash',
        'validated_by',
        'validated_at',
        'validation_notes',
        'sri_verification_json',
        'lopdp_consent_accepted',
        'lopdp_consent_version',
        'lopdp_consent_at',
    ];

    protected $hidden = [
        'ruc_or_id',
        'ruc_or_id_hash',
        'representative_name',
        'representative_email',
        'representative_phone',
        'support_document_path',
        'support_document_mime',
        'submitted_ip_hash',
        'sri_verification_json',
    ];

    protected function casts(): array
    {
        return [
            'ruc_or_id' => 'encrypted',
            'representative_name' => 'encrypted',
            'representative_email' => 'encrypted',
            'representative_phone' => 'encrypted',
            'latitude' => 'float',
            'longitude' => 'float',
            'validated_at' => 'datetime',
            'qr_updated_at' => 'datetime',
            'sri_verification_json' => 'array',
            'lopdp_consent_accepted' => 'boolean',
            'lopdp_consent_at' => 'datetime',
        ];
    }

    /**
     * Regla estricta de confianza: el directorio/mapa público SOLO expone centros verificados.
     */
    public function scopePublicVerified(Builder $query): Builder
    {
        return $query->where('verification_status', 'verified');
    }

    public function province(): BelongsTo
    {
        return $this->belongsTo(Province::class, 'province_id');
    }

    public function canton(): BelongsTo
    {
        return $this->belongsTo(Canton::class, 'canton_id');
    }

    public function validator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'validated_by');
    }

    public function needs(): HasMany
    {
        return $this->hasMany(CenterNeed::class, 'center_id');
    }

    public function updates(): HasMany
    {
        return $this->hasMany(CenterUpdate::class, 'center_id');
    }
}
