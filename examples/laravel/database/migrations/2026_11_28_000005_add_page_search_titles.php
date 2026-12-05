<?php

use App\Support\ActivitySearch;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            Schema::table('sigil_pages', function (Blueprint $table): void {
                $table->text('document_title')->default('');
                $table->text('search_title')->default('');
                $table->text('search_identity')->default('');
                $table->index(['user_id', 'updated_at', 'id'], 'sigil_pages_owner_recent_index');
            });
            DB::table('sigil_pages')->select(['id', 'key', 'workspace_name', 'doc'])->chunkById(16, function ($pages): void {
                foreach ($pages as $page) {
                    $doc = json_decode($page->doc, flags: JSON_THROW_ON_ERROR);
                    DB::table('sigil_pages')->where('id', $page->id)->update([
                        ...ActivitySearch::documentColumns($doc, $page->key),
                        'search_identity' => ActivitySearch::identity($page->key, $page->workspace_name),
                    ]);
                }
            });
        });
    }

    public function down(): void
    {
        Schema::table('sigil_pages', function (Blueprint $table): void {
            $table->dropIndex('sigil_pages_owner_recent_index');
            $table->dropColumn(['document_title', 'search_title', 'search_identity']);
        });
    }
};
