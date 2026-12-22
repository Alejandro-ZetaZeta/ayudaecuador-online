<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('rss_sources', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('owner_user_id')->nullable();
            $table->string('organization_name', 160);
            $table->string('feed_url', 500)->unique('uq_rss_feed_url');
            $table->enum('trust_tier', ['oficial_nacional', 'oficial_provincial', 'oficial_cantonal', 'comunitario_verificado'])
                ->default('comunitario_verificado');
            $table->unsignedSmallInteger('province_id')->nullable();
            $table->unsignedSmallInteger('canton_id')->nullable();
            $table->enum('status', ['pending', 'active', 'paused', 'rejected'])->default('pending');
            $table->unsignedSmallInteger('poll_interval_sec')->default(300);
            $table->dateTime('last_fetched_at')->nullable();
            $table->string('etag', 160)->nullable();
            $table->string('last_modified', 160)->nullable();
            $table->string('last_error', 255)->nullable();
            $table->unsignedBigInteger('verified_by')->nullable();
            $table->dateTime('verified_at')->nullable();
            $table->dateTime('created_at')->useCurrent();

            $table->index(['status', 'trust_tier', 'province_id'], 'idx_rss_status_tier');
            $table->foreign('owner_user_id')->references('id')->on('users')->nullOnDelete()->cascadeOnUpdate();
            $table->foreign('province_id')->references('id')->on('provinces')->nullOnDelete()->cascadeOnUpdate();
            $table->foreign('canton_id')->references('id')->on('cantons')->nullOnDelete()->cascadeOnUpdate();
            $table->foreign('verified_by')->references('id')->on('users')->nullOnDelete()->cascadeOnUpdate();
        });

        Schema::create('citizen_reports', function (Blueprint $table): void {
            $table->id();
            $table->char('uuid', 36)->unique();
            $table->unsignedBigInteger('rss_source_id')->nullable();
            $table->string('reporter_name', 120)->nullable();
            $table->string('reporter_contact', 120)->nullable();
            $table->unsignedSmallInteger('province_id')->nullable();
            $table->unsignedSmallInteger('canton_id')->nullable();
            $table->string('source_url', 500)->nullable();
            $table->string('title', 200);
            $table->text('summary');
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            $table->json('ai_classification_json')->nullable();
            $table->enum('verification_status', ['pending_review', 'verified_published', 'linked_to_center', 'rejected'])
                ->default('pending_review');
            $table->unsignedBigInteger('linked_center_id')->nullable();
            $table->unsignedBigInteger('reviewed_by')->nullable();
            $table->dateTime('reviewed_at')->nullable();
            $table->text('review_notes')->nullable();
            $table->char('submitted_ip_hash', 64)->nullable();
            $table->dateTime('created_at')->useCurrent();

            $table->index(['verification_status', 'province_id', 'canton_id', 'created_at'], 'idx_reports_status_geo');
            $table->foreign('rss_source_id')->references('id')->on('rss_sources')->nullOnDelete()->cascadeOnUpdate();
            $table->foreign('province_id')->references('id')->on('provinces')->nullOnDelete()->cascadeOnUpdate();
            $table->foreign('canton_id')->references('id')->on('cantons')->nullOnDelete()->cascadeOnUpdate();
            $table->foreign('linked_center_id')->references('id')->on('centers')->nullOnDelete()->cascadeOnUpdate();
            $table->foreign('reviewed_by')->references('id')->on('users')->nullOnDelete()->cascadeOnUpdate();
        });

        Schema::create('official_bulletins', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('author_user_id');
            $table->enum('media_tier', ['nacional', 'provincial', 'cantonal']);
            $table->unsignedSmallInteger('province_id')->nullable();
            $table->unsignedSmallInteger('canton_id')->nullable();
            $table->string('title', 200);
            $table->text('body');
            $table->string('source_reference_url', 500)->nullable();
            $table->enum('severity', ['informativo', 'alerta', 'urgente'])->default('informativo');
            $table->boolean('is_published')->default(true);
            $table->dateTime('published_at')->useCurrent();

            $table->index(['is_published', 'media_tier', 'province_id', 'canton_id', 'published_at'], 'idx_bulletins_tier_geo');
            $table->foreign('author_user_id')->references('id')->on('users')->restrictOnDelete()->cascadeOnUpdate();
            $table->foreign('province_id')->references('id')->on('provinces')->nullOnDelete()->cascadeOnUpdate();
            $table->foreign('canton_id')->references('id')->on('cantons')->nullOnDelete()->cascadeOnUpdate();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('official_bulletins');
        Schema::dropIfExists('citizen_reports');
        Schema::dropIfExists('rss_sources');
    }
};
