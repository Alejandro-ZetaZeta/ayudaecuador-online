<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('provinces', function (Blueprint $table): void {
            $table->smallIncrements('id');
            $table->string('code', 4)->unique();
            $table->string('name', 80)->unique();
        });

        Schema::create('cantons', function (Blueprint $table): void {
            $table->smallIncrements('id');
            $table->unsignedSmallInteger('province_id');
            $table->string('name', 100);

            $table->unique(['province_id', 'name'], 'uq_cantons_prov_name');
            $table->foreign('province_id')
                ->references('id')
                ->on('provinces')
                ->restrictOnDelete()
                ->cascadeOnUpdate();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cantons');
        Schema::dropIfExists('provinces');
    }
};
