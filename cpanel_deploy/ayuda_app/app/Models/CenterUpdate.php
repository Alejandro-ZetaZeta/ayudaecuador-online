<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CenterUpdate extends Model
{
    protected $table = 'center_updates';

    public $timestamps = false;

    protected $fillable = [
        'center_id',
        'author_id',
        'update_type',
        'message',
        'photo_path',
        'is_visible',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'is_visible' => 'boolean',
            'created_at' => 'datetime',
        ];
    }

    public function center(): BelongsTo
    {
        return $this->belongsTo(Center::class, 'center_id');
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'author_id');
    }
}
