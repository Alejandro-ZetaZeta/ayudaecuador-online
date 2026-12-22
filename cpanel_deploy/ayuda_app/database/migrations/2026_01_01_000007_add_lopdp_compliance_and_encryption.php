<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('centers', function (Blueprint $table): void {
            // Ampliar columnas cifradas con AES-256 ('encrypted' cast) y agregar blind-index HMAC
            $table->text('ruc_or_id')->change();
            $table->text('representative_name')->change();
            $table->text('representative_email')->change();
            $table->text('representative_phone')->change();

            $table->char('ruc_or_id_hash', 64)->nullable()->after('ruc_or_id')->index('idx_centers_ruc_hash');
            $table->boolean('lopdp_consent_accepted')->default(false)->after('sri_verification_json');
            $table->string('lopdp_consent_version', 40)->nullable()->after('lopdp_consent_accepted');
            $table->dateTime('lopdp_consent_at')->nullable()->after('lopdp_consent_version');
        });

        Schema::table('citizen_reports', function (Blueprint $table): void {
            $table->text('reporter_contact')->nullable()->change();
            $table->boolean('lopdp_consent_accepted')->default(false)->after('submitted_ip_hash');
            $table->string('lopdp_consent_version', 40)->nullable()->after('lopdp_consent_accepted');
            $table->dateTime('lopdp_consent_at')->nullable()->after('lopdp_consent_version');
            $table->dateTime('anonymized_at')->nullable()->after('lopdp_consent_at');
        });

        Schema::create('lopdp_arco_requests', function (Blueprint $table): void {
            $table->id();
            $table->string('folio', 40)->unique();
            $table->enum('right_type', [
                'acceso',
                'rectificacion',
                'actualizacion',
                'eliminacion',
                'oposicion',
                'portabilidad',
                'revocatoria',
            ]);
            $table->enum('subject_scope', ['center_application', 'citizen_report', 'center_staff', 'general'])
                ->default('general');
            $table->text('requester_name');
            $table->text('requester_email');
            $table->char('requester_email_hash', 64)->index('idx_arco_email_hash');
            $table->char('reference_uuid', 36)->nullable();
            $table->text('details');
            $table->boolean('lopdp_consent_accepted')->default(true);
            $table->string('lopdp_consent_version', 40);
            $table->enum('status', ['received', 'in_review', 'resolved', 'rejected'])->default('received');
            $table->text('resolution_notes')->nullable();
            $table->unsignedBigInteger('resolved_by')->nullable();
            $table->dateTime('resolved_at')->nullable();
            $table->dateTime('due_at');
            $table->char('submitted_ip_hash', 64)->nullable();
            $table->dateTime('created_at')->useCurrent();

            $table->index(['status', 'due_at'], 'idx_arco_status_due');
            $table->foreign('resolved_by')->references('id')->on('users')->nullOnDelete()->cascadeOnUpdate();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('lopdp_arco_requests');

        Schema::table('citizen_reports', function (Blueprint $table): void {
            $table->dropColumn(['lopdp_consent_accepted', 'lopdp_consent_version', 'lopdp_consent_at', 'anonymized_at']);
        });

        Schema::table('centers', function (Blueprint $table): void {
            $table->dropIndex('idx_centers_ruc_hash');
            $table->dropColumn(['ruc_or_id_hash', 'lopdp_consent_accepted', 'lopdp_consent_version', 'lopdp_consent_at']);
        });
    }
};
