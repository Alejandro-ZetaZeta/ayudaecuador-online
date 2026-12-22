<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ApiClient extends Model
{
    protected $table = 'api_clients';

    public $timestamps = false;

    protected $fillable = [
        'center_id',
        'organization_name',
        'key_prefix',
        'token_hash',
        'scopes_json',
        'rate_limit_per_min',
        'status',
        'last_used_at',
        'created_by',
        'created_at',
    ];

    protected $hidden = ['token_hash'];

    protected function casts(): array
    {
        return [
            'scopes_json' => 'array',
            'rate_limit_per_min' => 'integer',
            'last_used_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }

    public function center(): BelongsTo
    {
        return $this->belongsTo(Center::class, 'center_id');
    }
}
