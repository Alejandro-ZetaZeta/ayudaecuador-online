<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('audit_logs', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('actor_user_id')->nullable();
            $table->string('actor_role', 30);
            $table->string('action', 80);
            $table->string('entity_type', 40);
            $table->unsignedBigInteger('entity_id');
            $table->unsignedBigInteger('center_id')->nullable();
            $table->json('previous_state_json')->nullable();
            $table->json('new_state_json')->nullable();
            $table->text('evidence_notes')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->string('user_agent', 255)->nullable();
            $table->dateTime('created_at')->useCurrent();

            $table->index(['entity_type', 'entity_id', 'created_at'], 'idx_audit_entity');
            $table->index(['center_id', 'created_at'], 'idx_audit_center');
            $table->index(['actor_user_id', 'created_at'], 'idx_audit_actor');
            $table->index(['action', 'created_at'], 'idx_audit_action');
        });

        // Inmutabilidad en motor MariaDB
        DB::unprepared('
            CREATE TRIGGER trg_audit_logs_no_update
            BEFORE UPDATE ON audit_logs
            FOR EACH ROW
            BEGIN
                SIGNAL SQLSTATE "45000"
                    SET MESSAGE_TEXT = "audit_logs is immutable: UPDATE operations are prohibited.";
            END
        ');

        DB::unprepared('
            CREATE TRIGGER trg_audit_logs_no_delete
            BEFORE DELETE ON audit_logs
            FOR EACH ROW
            BEGIN
                SIGNAL SQLSTATE "45000"
                    SET MESSAGE_TEXT = "audit_logs is immutable: DELETE operations are prohibited.";
            END
        ');

        Schema::create('api_clients', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('center_id')->nullable();
            $table->string('organization_name', 150);
            $table->char('key_prefix', 12);
            $table->char('token_hash', 64)->unique('uq_api_clients_token_hash');
            $table->json('scopes_json');
            $table->unsignedSmallInteger('rate_limit_per_min')->default(60);
            $table->enum('status', ['active', 'revoked'])->default('active');
            $table->dateTime('last_used_at')->nullable();
            $table->unsignedBigInteger('created_by');
            $table->dateTime('created_at')->useCurrent();

            $table->index(['center_id', 'status'], 'idx_api_clients_center_status');
            $table->foreign('center_id')->references('id')->on('centers')->cascadeOnDelete()->cascadeOnUpdate();
            $table->foreign('created_by')->references('id')->on('users')->restrictOnDelete()->cascadeOnUpdate();
        });

        Schema::create('webhooks', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('center_id')->nullable();
            $table->string('organization_name', 150);
            $table->string('target_url', 500);
            $table->text('hmac_secret_encrypted');
            $table->json('events_json');
            $table->boolean('is_active')->default(true);
            $table->unsignedBigInteger('created_by');
            $table->dateTime('created_at')->useCurrent();

            $table->index(['center_id', 'is_active'], 'idx_webhooks_center_active');
            $table->foreign('center_id')->references('id')->on('centers')->cascadeOnDelete()->cascadeOnUpdate();
            $table->foreign('created_by')->references('id')->on('users')->restrictOnDelete()->cascadeOnUpdate();
        });

        Schema::create('webhook_deliveries', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('webhook_id');
            $table->string('event_name', 80);
            $table->json('payload_json');
            $table->enum('status', ['pending', 'delivered', 'failed', 'dead'])->default('pending');
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->unsignedSmallInteger('http_status')->nullable();
            $table->dateTime('next_retry_at')->useCurrent();
            $table->string('last_error', 255)->nullable();
            $table->dateTime('created_at')->useCurrent();

            $table->index(['status', 'next_retry_at'], 'idx_webhook_deliveries_queue');
            $table->foreign('webhook_id')->references('id')->on('webhooks')->cascadeOnDelete()->cascadeOnUpdate();
        });

        Schema::create('ai_triage_logs', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('center_id')->nullable();
            $table->unsignedBigInteger('actor_user_id')->nullable();
            $table->enum('task_type', ['entity_triage', 'needs_extraction', 'citizen_match', 'report_rss_classification']);
            $table->string('model_name', 64);
            $table->char('input_hash', 64);
            $table->json('output_json');
            $table->unsignedInteger('latency_ms')->default(0);
            $table->dateTime('created_at')->useCurrent();

            $table->index(['center_id', 'task_type', 'created_at'], 'idx_ai_logs_center_task');
        });

        // Tablas estándar de infraestructura Laravel
        Schema::create('sessions', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->foreignId('user_id')->nullable()->index();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->longText('payload');
            $table->integer('last_activity')->index();
        });

        Schema::create('cache', function (Blueprint $table): void {
            $table->string('key')->primary();
            $table->mediumText('value');
            $table->integer('expiration');
        });

        Schema::create('cache_locks', function (Blueprint $table): void {
            $table->string('key')->primary();
            $table->string('owner');
            $table->integer('expiration');
        });

        Schema::create('jobs', function (Blueprint $table): void {
            $table->id();
            $table->string('queue')->index();
            $table->longText('payload');
            $table->unsignedTinyInteger('attempts');
            $table->unsignedInteger('reserved_at')->nullable();
            $table->unsignedInteger('available_at');
            $table->unsignedInteger('created_at');
        });
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS trg_audit_logs_no_update');
        DB::unprepared('DROP TRIGGER IF EXISTS trg_audit_logs_no_delete');
        Schema::dropIfExists('jobs');
        Schema::dropIfExists('cache_locks');
        Schema::dropIfExists('cache');
        Schema::dropIfExists('sessions');
        Schema::dropIfExists('ai_triage_logs');
        Schema::dropIfExists('webhook_deliveries');
        Schema::dropIfExists('webhooks');
        Schema::dropIfExists('api_clients');
        Schema::dropIfExists('audit_logs');
    }
};
