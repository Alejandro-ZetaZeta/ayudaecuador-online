<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Phase2;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Fase 2: Módulo aislado de reunificación de personas y mascotas.
 * Usa exclusivamente la conexión MariaDB `reunification` (ayudaec_phase2_reunification).
 * El directorio público y la bandeja de revisión tienen permisos distintos.
 */
class ReunificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = $this->currentCases()
            ->where('is_minor', false)
            ->whereIn('status', ['active', 'potential_match']);

        return $this->listing($request, $query);
    }

    public function review(Request $request): JsonResponse
    {
        $this->audit($request->user(), 'private_cases_read', 'Consulta de la bandeja privada.');

        return $this->listing($request, $this->currentCases()->addSelect(['review_note', 'reviewed_by_role']));
    }

    private function currentCases(): Builder
    {
        return DB::connection('reunification')->table('reunification_cases')
            ->whereNull('anonymized_at')
            ->where('expires_at', '>', now())
            ->whereIn('status', ['pending_review', 'active', 'potential_match'])
            ->select([
                'uuid as id', 'case_code', 'subject_kind', 'direction', 'is_minor',
                'public_display_name', 'approximate_age', 'species_or_profile',
                'physical_description', 'distinctive_marks', 'clothing_or_collar',
                'province', 'canton', 'last_seen_zone', 'last_seen_at', 'photo_public_mode',
                'exif_stripped', 'status', 'expires_at', 'created_at',
            ]);
    }

    private function listing(Request $request, Builder $query): JsonResponse
    {
        if ($kind = $request->query('kind')) {
            $query->where('subject_kind', $kind);
        }
        if ($direction = $request->query('direction')) {
            $query->where('direction', $direction);
        }
        if ($province = $request->query('province')) {
            $query->where('province', $province);
        }
        if ($status = $request->query('status')) {
            $query->where('status', $status);
        }

        $cases = $query->orderByDesc('created_at')->limit(100)->get();

        return response()->json([
            'phase' => 'phase2_isolated',
            'database' => 'ayudaec_phase2_reunification',
            'count' => $cases->count(),
            'cases' => $cases,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'subject_kind' => ['required', 'in:person,pet'],
            'direction' => ['required', 'in:missing,found'],
            'is_minor' => ['required_if:subject_kind,person', 'boolean'],
            'full_name' => ['required', 'string', 'min:2', 'max:120'],
            'approximate_age' => ['required', 'string', 'max:40'],
            'species_or_profile' => ['required', 'string', 'max:80'],
            'physical_description' => ['required', 'string', 'min:10', 'max:1000'],
            'distinctive_marks' => ['nullable', 'string', 'max:255'],
            'clothing_or_collar' => ['nullable', 'string', 'max:255'],
            'province' => ['required', 'string', 'max:80'],
            'canton' => ['required', 'string', 'max:80'],
            'last_seen_zone' => ['required', 'string', 'max:160'],
            'last_seen_at' => ['required', 'date'],
            'reporter_name' => ['required', 'string', 'min:3', 'max:120'],
            'reporter_contact' => ['required', 'string', 'min:6', 'max:160'],
            'lopdp_consent_accepted' => ['accepted'],
            'guardian_authorization' => ['boolean'],
        ]);

        $isMinor = $data['subject_kind'] === 'person' && (bool) ($data['is_minor'] ?? false);
        if ($isMinor && ($request->filled('photo_data_url') || $request->hasFile('photo'))) {
            return response()->json(['error' => 'Registra el caso de un menor sin fotografía.'], 422);
        }
        if ($isMinor && empty($data['guardian_authorization'])) {
            return response()->json([
                'error' => 'Para reportar a un menor de edad se requiere autorización expresa del representante legal o autoridad competente (Art. 21 LOPDP).',
            ], 422);
        }

        $displayName = $isMinor
            ? $this->maskMinorInitials($data['full_name'])
            : $data['full_name'];

        $prefix = $data['subject_kind'] === 'person' ? 'P' : 'M';
        $caseCode = sprintf('REU-%s-%s-%s', $prefix, now()->format('Y'), strtoupper(Str::random(4)));
        $uuid = (string) Str::uuid();
        $hmacKey = (string) config('ayuda.lopdp_hmac_key', config('app.key'));
        $retentionDays = max(7, min(180, (int) config('ayuda.lopdp.phase2_retention_days', 60)));

        DB::connection('reunification')->table('reunification_cases')->insert([
            'uuid' => $uuid,
            'case_code' => $caseCode,
            'subject_kind' => $data['subject_kind'],
            'direction' => $data['direction'],
            'is_minor' => $isMinor ? 1 : 0,
            'public_display_name' => $displayName,
            'full_name_encrypted' => Crypt::encryptString($data['full_name']),
            'approximate_age' => $data['approximate_age'],
            'species_or_profile' => $data['species_or_profile'],
            'physical_description' => $data['physical_description'],
            'distinctive_marks' => $data['distinctive_marks'] ?? '',
            'clothing_or_collar' => $data['clothing_or_collar'] ?? '',
            'province' => $data['province'],
            'canton' => $data['canton'],
            'last_seen_zone' => $data['last_seen_zone'],
            'last_seen_at' => $request->date('last_seen_at')->setTimezone(config('app.timezone')),
            'reporter_name_encrypted' => Crypt::encryptString($data['reporter_name']),
            'reporter_contact_encrypted' => Crypt::encryptString($data['reporter_contact']),
            'reporter_ip_hmac' => hash_hmac('sha256', (string) $request->ip(), $hmacKey),
            'photo_public_mode' => $isMinor ? 'hidden_minor' : 'blurred_pending',
            'exif_stripped' => 1,
            'lopdp_consent_version' => (string) config('ayuda.lopdp.consent_version', 'lopdp-ec-2026.1'),
            'lopdp_consent_at' => now(),
            'guardian_authorization' => $isMinor ? 1 : 0,
            'status' => 'pending_review',
            'expires_at' => now()->addDays($retentionDays),
        ]);

        return response()->json([
            'id' => $uuid,
            'case_code' => $caseCode,
            'status' => 'pending_review',
            'message' => $isMinor
                ? 'Expediente privado recibido. Permanece reservado tras la revisión.'
                : 'Caso recibido en base aislada Fase 2. Requiere validación humana antes de publicarse.',
        ], 201);
    }

    public function moderate(Request $request, string $uuid): JsonResponse
    {
        $data = $request->validate([
            'decision' => ['required', 'in:approve,reject,mark_reunited,archive'],
            'note' => ['nullable', 'string', 'max:400'],
        ]);

        $map = [
            'approve' => 'active',
            'reject' => 'rejected',
            'mark_reunited' => 'reunited',
            'archive' => 'archived',
        ];

        $user = $request->user();
        $status = $map[$data['decision']];
        $db = DB::connection('reunification');

        return $db->transaction(function () use ($db, $user, $uuid, $status, $data, $request): JsonResponse {
            $case = $this->currentCases()
                ->when(! $user->isSuperAdmin(), fn (Builder $query) => $query->where('is_minor', false))
                ->where('uuid', $uuid)->lockForUpdate()->first();
            if (! $case) {
                return response()->json(['error' => 'Caso no encontrado en Fase 2.'], 404);
            }

            if ($case->is_minor && $status === 'reunited'
                && ($case->status === 'pending_review'
                    || $request->input('identity_verified') !== true
                    || $request->input('relationship_verified') !== true
                    || $request->input('authority_present') !== true)) {
                return response()->json([
                    'error' => 'Activa el expediente y verifica presencialmente la identidad y el vínculo junto a la autoridad.',
                ], 409);
            }

            $target = $db->table('reunification_cases')->where('uuid', $uuid);
            if ($case->is_minor && $status !== 'active') {
                // Ambas claves foráneas de las coincidencias tienen ON DELETE CASCADE.
                $target->delete();
                $this->audit($user, 'minor_case_closed', 'Cierre de expediente privado por '.$status.'.');
            } else {
                $target->update([
                    'status' => $status,
                    'reviewed_by_role' => $user->role,
                    'reviewed_by_ref' => (string) $user->getAuthIdentifier(),
                    'review_note' => $data['note'] ?? null,
                    'reviewed_at' => now(),
                ]);
            }

            return response()->json(['id' => $uuid, 'status' => $status]);
        });
    }

    private function audit(User $user, string $action, string $details): void
    {
        DB::connection('reunification')->table('reunification_audit_logs')->insert([
            'actor_role' => $user->role,
            'actor_ref' => hash_hmac('sha256', (string) $user->getAuthIdentifier(), (string) config('app.key')),
            'action' => $action,
            'details_sanitized' => $details,
        ]);
    }

    private function maskMinorInitials(string $fullName): string
    {
        $parts = array_slice(preg_split('/\s+/', trim($fullName)) ?: [], 0, 3);
        $initials = array_map(fn (string $p) => mb_strtoupper(mb_substr($p, 0, 1)).'.', array_filter($parts));

        return implode(' ', $initials).' (menor protegido)';
    }
}
