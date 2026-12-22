<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Province extends Model
{
    protected $table = 'provinces';

    public $timestamps = false;

    protected $fillable = ['code', 'name'];

    public function cantons(): HasMany
    {
        return $this->hasMany(Canton::class, 'province_id');
    }
}
