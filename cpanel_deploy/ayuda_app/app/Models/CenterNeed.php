<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CenterNeed extends Model
{
    protected $table = 'center_needs';

    protected $fillable = [
        'center_id',
        'category',
        'item_name',
        'description',
        'urgency',
        'quantity_needed',
        'stock_notes',
        'updated_by',
    ];

    public function center(): BelongsTo
    {
        return $this->belongsTo(Center::class, 'center_id');
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
