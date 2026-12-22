<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('citizen_reports', function (Blueprint $table): void {
            $table->enum('source_platform', [
                'rss',
                'x_twitter',
                'facebook',
                'instagram',
                'tiktok',
                'youtube',
                'telegram',
                'web_oficial',
                'otro',
            ])->default('otro')->after('source_url');
            $table->string('social_handle', 120)->nullable()->after('source_platform');
        });

        Schema::table('centers', function (Blueprint $table): void {
            $table->json('sri_verification_json')->nullable()->after('validation_notes');
        });
    }

    public function down(): void
    {
        Schema::table('centers', function (Blueprint $table): void {
            $table->dropColumn('sri_verification_json');
        });

        Schema::table('citizen_reports', function (Blueprint $table): void {
            $table->dropColumn(['source_platform', 'social_handle']);
        });
    }
};
