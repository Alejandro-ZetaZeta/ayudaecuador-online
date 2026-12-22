<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('centers', function (Blueprint $table): void {
            if (!Schema::hasColumn('centers', 'short_url')) {
                $table->string('short_url', 255)->nullable()->after('slug');
            }
            if (!Schema::hasColumn('centers', 'redir_link_id')) {
                $table->string('redir_link_id', 64)->nullable()->after('short_url');
            }
            if (!Schema::hasColumn('centers', 'qr_image_url')) {
                $table->string('qr_image_url', 255)->nullable()->after('redir_link_id');
            }
            if (!Schema::hasColumn('centers', 'qr_updated_at')) {
                $table->dateTime('qr_updated_at')->nullable()->after('qr_image_url');
            }
        });
    }

    public function down(): void
    {
        Schema::table('centers', function (Blueprint $table): void {
            $table->dropColumn(['short_url', 'redir_link_id', 'qr_image_url', 'qr_updated_at']);
        });
    }
};
