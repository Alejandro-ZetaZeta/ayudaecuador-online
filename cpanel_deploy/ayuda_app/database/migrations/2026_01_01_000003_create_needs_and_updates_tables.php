<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('center_needs', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('center_id');
            $table->enum('category', ['agua', 'alimentos', 'medicina', 'ropa', 'voluntarios', 'logistica']);
            $table->string('item_name', 120);
            $table->string('description', 255)->nullable();
            $table->enum('urgency', ['critica', 'alta', 'media', 'cubierta'])->default('media');
            $table->string('quantity_needed', 80)->nullable();
            $table->string('stock_notes', 160)->nullable();
            $table->unsignedBigInteger('updated_by');
            $table->timestamps();

            $table->index(['center_id', 'urgency', 'category'], 'idx_needs_center_urgency');
            $table->index(['category', 'urgency'], 'idx_needs_cat_urgency');
            $table->foreign('center_id')->references('id')->on('centers')->cascadeOnDelete()->cascadeOnUpdate();
            $table->foreign('updated_by')->references('id')->on('users')->restrictOnDelete()->cascadeOnUpdate();
        });

        Schema::create('center_updates', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('center_id');
            $table->unsignedBigInteger('author_id');
            $table->enum('update_type', ['recepcion', 'entrega', 'aviso_operativo'])->default('recepcion');
            $table->string('message', 500);
            $table->string('photo_path', 255)->nullable();
            $table->boolean('is_visible')->default(true);
            $table->dateTime('created_at')->useCurrent();

            $table->index(['center_id', 'is_visible', 'created_at'], 'idx_updates_center_visible');
            $table->foreign('center_id')->references('id')->on('centers')->cascadeOnDelete()->cascadeOnUpdate();
            $table->foreign('author_id')->references('id')->on('users')->restrictOnDelete()->cascadeOnUpdate();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('center_updates');
        Schema::dropIfExists('center_needs');
    }
};
