<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('users', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('center_id')->nullable();
            $table->string('organization_name', 160)->nullable();
            $table->string('full_name', 150);
            $table->string('email', 190)->unique();
            $table->string('phone', 30)->nullable();
            $table->string('password', 255);
            $table->enum('role', ['super_admin', 'official_media', 'center_admin', 'coordinator', 'reporter']);
            $table->enum('media_tier', ['nacional', 'provincial', 'cantonal'])->nullable();
            $table->unsignedSmallInteger('scope_province_id')->nullable();
            $table->unsignedSmallInteger('scope_canton_id')->nullable();
            $table->enum('status', ['pending_activation', 'active', 'suspended'])->default('active');
            $table->boolean('must_change_password')->default(false);
            $table->dateTime('last_login_at')->nullable();
            $table->unsignedBigInteger('created_by')->nullable();
            $table->rememberToken();
            $table->timestamps();

            $table->index(['center_id', 'role', 'status'], 'idx_users_center_role_status');
            $table->index(['role', 'media_tier', 'scope_province_id', 'scope_canton_id'], 'idx_users_media_tier');
            $table->foreign('scope_province_id')->references('id')->on('provinces')->nullOnDelete()->cascadeOnUpdate();
            $table->foreign('scope_canton_id')->references('id')->on('cantons')->nullOnDelete()->cascadeOnUpdate();
        });

        Schema::create('centers', function (Blueprint $table): void {
            $table->id();
            $table->char('uuid', 36)->unique();
            $table->string('slug', 160)->unique();
            $table->string('name', 180);
            $table->enum('entity_type', [
                'ong',
                'iglesia',
                'municipio',
                'universidad',
                'empresa_privada',
                'colectivo_ciudadano',
                'otro',
            ]);
            $table->string('ruc_or_id', 20)->index('idx_centers_ruc');
            $table->string('representative_name', 150);
            $table->string('representative_email', 190);
            $table->string('representative_phone', 30);
            $table->string('public_contact_phone', 30)->nullable();
            $table->unsignedSmallInteger('province_id');
            $table->unsignedSmallInteger('canton_id');
            $table->string('address_line', 255);
            $table->string('reference_notes', 255)->nullable();
            $table->decimal('latitude', 10, 7);
            $table->decimal('longitude', 10, 7);
            $table->string('operating_hours', 255)->nullable();
            $table->enum('verification_status', ['pending', 'needs_info', 'verified', 'rejected'])->default('pending');
            $table->enum('operational_status', ['activo', 'saturado', 'cerrado_temporal'])->default('activo');
            $table->string('support_document_path', 255);
            $table->string('support_document_mime', 80);
            $table->char('submitted_ip_hash', 64)->nullable();
            $table->unsignedBigInteger('validated_by')->nullable();
            $table->dateTime('validated_at')->nullable();
            $table->text('validation_notes')->nullable();
            $table->timestamps();

            $table->index(['verification_status', 'operational_status', 'province_id', 'canton_id'], 'idx_centers_public_filter');
            $table->index(['verification_status', 'latitude', 'longitude'], 'idx_centers_geo');
            $table->foreign('province_id')->references('id')->on('provinces')->restrictOnDelete()->cascadeOnUpdate();
            $table->foreign('canton_id')->references('id')->on('cantons')->restrictOnDelete()->cascadeOnUpdate();
            $table->foreign('validated_by')->references('id')->on('users')->nullOnDelete()->cascadeOnUpdate();
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->foreign('center_id')->references('id')->on('centers')->restrictOnDelete()->cascadeOnUpdate();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete()->cascadeOnUpdate();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->dropForeign(['center_id']);
            $table->dropForeign(['created_by']);
        });
        Schema::dropIfExists('centers');
        Schema::dropIfExists('users');
    }
};
