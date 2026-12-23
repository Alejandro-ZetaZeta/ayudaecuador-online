<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Models\User;
use Illuminate\Database\Connection;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\TestCase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ReunificationPrivacyTest extends TestCase
{
    protected Connection $db;

    private const API = '/api/v2/reunification';

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'app.key' => 'base64:'.base64_encode(random_bytes(32)),
            'cache.default' => 'array',
            'session.driver' => 'array',
            'database.default' => 'unused',
            'database.connections.unused' => ['driver' => 'sqlite', 'database' => ':memory:'],
        ]);
        $this->db = $this->createDatabase();
    }

    protected function createDatabase(): Connection
    {
        config(['database.connections.reunification' => [
            'driver' => 'sqlite', 'database' => ':memory:', 'foreign_key_constraints' => true,
        ]]);
        $db = DB::connection('reunification');
        $schema = $db->getSchemaBuilder();
        $schema->create('reunification_cases', function (Blueprint $table): void {
            $table->id();
            $table->uuid('uuid')->unique();
            foreach ([
                'case_code', 'subject_kind', 'direction', 'public_display_name', 'full_name_encrypted',
                'approximate_age', 'species_or_profile', 'physical_description', 'distinctive_marks',
                'clothing_or_collar', 'province', 'canton', 'last_seen_zone', 'last_seen_at',
                'reporter_name_encrypted', 'reporter_contact_encrypted', 'reporter_ip_hmac',
                'photo_storage_key', 'photo_public_mode', 'lopdp_consent_version', 'lopdp_consent_at',
                'status', 'reviewed_by_role', 'reviewed_by_ref', 'review_note', 'reviewed_at',
                'expires_at', 'anonymized_at',
            ] as $name) {
                $table->string($name)->nullable();
            }
            $table->boolean('is_minor');
            $table->boolean('guardian_authorization');
            $table->boolean('exif_stripped');
            $table->timestamp('created_at')->useCurrent();
        });
        $schema->create('reunification_ai_matches', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('source_case_id')->constrained('reunification_cases')->cascadeOnDelete();
            $table->foreignId('candidate_case_id')->constrained('reunification_cases')->cascadeOnDelete();
            foreach (['uuid', 'subject_kind', 'affinity_band', 'matching_signals_json', 'divergences_json',
                'verification_checklist_json', 'ai_rationale'] as $name) {
                $table->string($name);
            }
        });
        $schema->create('reunification_audit_logs', function (Blueprint $table): void {
            $table->id();
            foreach (['actor_role', 'actor_ref', 'action', 'details_sanitized'] as $name) {
                $table->string($name);
            }
            $table->timestamp('created_at')->useCurrent();
        });

        return $db;
    }

    private function user(string $role): User
    {
        return (new User)->forceFill(['id' => 42, 'role' => $role, 'status' => 'active']);
    }

    private function report(): array
    {
        return [
            'subject_kind' => 'person', 'direction' => 'missing', 'is_minor' => true,
            'full_name' => 'Persona Ficticia', 'approximate_age' => 'Por confirmar',
            'species_or_profile' => 'Persona', 'physical_description' => 'Rasgos de ensayo Q71',
            'province' => 'Manabí', 'canton' => 'Cantón de prueba', 'last_seen_zone' => 'Zona reservada',
            'last_seen_at' => now()->toDateTimeString(), 'reporter_name' => 'Familiar de prueba',
            'reporter_contact' => 'test@example.invalid', 'lopdp_consent_accepted' => true,
            'guardian_authorization' => true,
        ];
    }

    private function submit(array $overrides = []): string
    {
        $response = $this->postJson(self::API.'/cases', array_replace($this->report(), $overrides));
        $response->assertCreated()->assertJsonPath('status', 'pending_review')->assertDontSee('Q71');

        return $response->json('id');
    }

    private function moderate(string $id, string $decision, array $extra = [])
    {
        return $this->postJson(self::API."/cases/{$id}/moderate", ['decision' => $decision] + $extra);
    }

    public function test_public_queries_include_only_current_approved_non_minors(): void
    {
        $minor = $this->submit();
        $adult = $this->submit(['is_minor' => false, 'full_name' => 'Adulto de prueba', 'physical_description' => 'Texto público de ensayo']);
        $pet = $this->submit(['subject_kind' => 'pet', 'is_minor' => false, 'full_name' => 'Mascota', 'physical_description' => 'Descripción de mascota']);
        $cases = $this->db->table('reunification_cases');
        $cases->update(['status' => 'active', 'review_note' => 'Nota interna', 'reviewed_by_role' => 'super_admin']);
        $this->db->table('reunification_cases')->where('uuid', $pet)->update(['status' => 'potential_match']);
        $this->submit();
        $this->getJson(self::API.'/cases?review=1')->assertOk()->assertJsonPath('count', 2)
            ->assertDontSee($minor)->assertDontSee('Q71')->assertDontSee('Nota interna')->assertDontSee('review_note')
            ->assertDontSee('reviewed_by_role')->assertDontSee('encrypted')->assertDontSee('example.invalid');
        $result = $this->getJson(self::API.'/cases?kind=person&province=Manab%C3%AD&status=active')
            ->assertOk()->assertJsonPath('count', 1)->assertJsonPath('cases.0.id', $adult);
        $this->assertStringContainsString('no-store', $result->headers->get('Cache-Control'));
        $this->getJson(self::API.'/cases?status=pending_review')->assertOk()->assertJsonCount(0, 'cases');
        $this->db->table('reunification_cases')->where('uuid', $adult)->update(['expires_at' => now()->subMinute()]);
        $this->db->table('reunification_cases')->where('uuid', $pet)->update(['anonymized_at' => now()]);
        $this->getJson(self::API.'/cases')->assertOk()->assertJsonCount(0, 'cases');
        $this->assertFalse(DB::connection()->getSchemaBuilder()->hasTable('reunification_cases'));
    }

    public function test_age_and_authorization_are_required_and_no_minor_photo_is_accepted(): void
    {
        $data = $this->report();
        unset($data['is_minor']);
        $this->postJson(self::API.'/cases', $data)->assertUnprocessable();
        $this->postJson(self::API.'/cases', ['guardian_authorization' => false] + $this->report())->assertUnprocessable();
        $this->postJson(self::API.'/cases', ['photo_data_url' => 'imagen'] + $this->report())->assertUnprocessable();
        $this->assertSame(0, $this->db->table('reunification_cases')->count());
    }

    public function test_only_an_active_administrator_can_review_minors_and_approval_keeps_them_private(): void
    {
        $id = $this->submit();
        $this->getJson(self::API.'/review/cases')->assertUnauthorized();
        $this->moderate($id, 'approve', ['actor_role' => 'super_admin'])->assertUnauthorized();
        $this->actingAs($this->user('official_media'));
        $this->getJson(self::API.'/review/cases')->assertForbidden();
        $this->moderate($id, 'approve')->assertNotFound();
        $this->actingAs($this->user('super_admin'));
        $review = $this->getJson(self::API.'/review/cases')->assertOk()->assertJsonPath('cases.0.id', $id)
            ->assertDontSee('Persona Ficticia')->assertDontSee('encrypted')->assertDontSee('example.invalid');
        $this->assertStringContainsString('no-store', $review->headers->get('Cache-Control'));
        $this->moderate($id, 'mark_reunited', [
            'identity_verified' => true, 'relationship_verified' => true, 'authority_present' => true,
        ])->assertStatus(409);
        $this->moderate($id, 'approve', ['note' => 'Observación de prueba'])->assertOk()->assertJsonPath('status', 'active');
        $this->getJson(self::API.'/cases')->assertOk()->assertJsonPath('count', 0);
        $this->moderate($id, 'mark_reunited')->assertStatus(409);
        $this->moderate($id, 'mark_reunited', ['identity_verified' => true, 'relationship_verified' => true])->assertStatus(409);
        $this->moderate($id, 'mark_reunited', [
            'identity_verified' => true, 'relationship_verified' => true, 'authority_present' => true,
        ])->assertOk()->assertJsonPath('status', 'reunited');
        $this->assertSame(0, $this->db->table('reunification_cases')->count());
        $this->moderate($id, 'approve')->assertNotFound();
        $audit = $this->db->table('reunification_audit_logs')->get();
        $this->assertTrue($audit->contains('action', 'private_cases_read'));
        $this->assertTrue($audit->contains('action', 'minor_case_closed'));
        $this->assertStringNotContainsString($id, $audit->toJson());
        $this->assertStringNotContainsString('Q71', $audit->toJson());
        $this->assertStringNotContainsString('Observación', $audit->toJson(JSON_UNESCAPED_UNICODE));
    }

    public function test_rejecting_a_minor_clears_the_case_and_the_retention_setting_is_respected(): void
    {
        config(['ayuda.lopdp.phase2_retention_days' => 14]);
        $id = $this->submit(['last_seen_at' => '2026-01-03T14:00:00.000Z']);
        $case = $this->db->table('reunification_cases')->where('uuid', $id)->first();
        $this->assertSame(now()->addDays(14)->toDateString(), substr($case->expires_at, 0, 10));
        $this->assertSame('2026-01-03 09:00:00', $case->last_seen_at);
        $this->assertNotSame('test@example.invalid', $case->reporter_contact_encrypted);
        $this->actingAs($this->user('super_admin'));
        $this->moderate($id, 'reject')->assertOk()->assertJsonPath('status', 'rejected');
        $this->assertSame(0, $this->db->table('reunification_cases')->count());
    }

    public function test_expired_cases_cannot_be_reactivated_and_purge_respects_unrelated_records(): void
    {
        $expired = $this->submit();
        $other = $this->submit(['is_minor' => false]);
        $active = $this->submit();
        $this->db->table('reunification_cases')->where('uuid', $expired)->update(['expires_at' => now()->subSecond()]);
        $ids = $this->db->table('reunification_cases')->pluck('id', 'uuid');
        $this->db->table('reunification_ai_matches')->insert([
            'uuid' => (string) Str::uuid(), 'source_case_id' => $ids[$other], 'candidate_case_id' => $ids[$expired],
            'subject_kind' => 'person', 'affinity_band' => 'baja', 'matching_signals_json' => '[]',
            'divergences_json' => '[]', 'verification_checklist_json' => '[]', 'ai_rationale' => 'Ensayo',
        ]);
        $this->actingAs($this->user('official_media'));
        $this->moderate($other, 'approve')->assertOk();
        $this->actingAs($this->user('super_admin'));
        $this->moderate($expired, 'approve')->assertNotFound();
        $this->assertSame(0, Artisan::call('ayuda:phase2-purge --dry-run'));
        $this->assertSame(3, $this->db->table('reunification_cases')->count());
        $this->assertSame(0, Artisan::call('ayuda:phase2-purge'));
        $this->assertSame(0, Artisan::call('ayuda:phase2-purge'));
        $this->assertSame(2, $this->db->table('reunification_cases')->count());
        $this->assertSame(0, $this->db->table('reunification_ai_matches')->count());
        $this->moderate($active, 'archive')->assertOk();
        $this->assertSame(1, $this->db->table('reunification_cases')->count());
        $this->getJson(self::API.'/cases')->assertJsonPath('cases.0.id', $other);
    }
}
