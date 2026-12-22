<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AuditLog extends Model
{
    protected $table = 'audit_logs';

    public $timestamps = false;

    protected function casts(): array
    {
        return [
            'previous_state_json' => 'array',
            'new_state_json' => 'array',
            'created_at' => 'datetime',
        ];
    }
}
