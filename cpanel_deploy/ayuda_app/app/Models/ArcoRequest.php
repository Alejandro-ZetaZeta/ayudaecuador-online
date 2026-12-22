<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ArcoRequest extends Model
{
    protected $table = 'lopdp_arco_requests';

    public $timestamps = false;

    protected $fillable = [
        'folio',
        'right_type',
        'subject_scope',
        'requester_name',
        'requester_email',
        'requester_email_hash',
        'reference_uuid',
        'details',
        'lopdp_consent_accepted',
        'lopdp_consent_version',
        'status',
        'resolution_notes',
        'resolved_by',
        'resolved_at',
        'due_at',
        'submitted_ip_hash',
        'created_at',
    ];

    protected $hidden = [
        'requester_name',
        'requester_email',
        'requester_email_hash',
        'details',
        'submitted_ip_hash',
    ];

    protected function casts(): array
    {
        return [
            'requester_name' => 'encrypted',
            'requester_email' => 'encrypted',
            'details' => 'encrypted',
            'lopdp_consent_accepted' => 'boolean',
            'resolved_at' => 'datetime',
            'due_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }

    public function resolver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'resolved_by');
    }
}
