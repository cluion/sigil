<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sigil_pages', function (Blueprint $table) {
            $table->string('workspace_name', 80)->nullable();
            $table->char('copy_digest', 64)->nullable();
            $table->unique(['user_id', 'workspace_name'], 'sigil_pages_owner_workspace_unique');
        });
    }

    public function down(): void
    {
        Schema::table('sigil_pages', function (Blueprint $table) {
            $table->dropUnique('sigil_pages_owner_workspace_unique');
            $table->dropColumn(['workspace_name', 'copy_digest']);
        });
    }
};
