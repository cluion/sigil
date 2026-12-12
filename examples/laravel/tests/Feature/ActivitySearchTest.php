<?php

namespace Tests\Feature;

use App\Models\SigilPage;
use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use stdClass;
use Tests\TestCase;

class ActivitySearchTest extends TestCase
{
    use RefreshDatabase;

    public function test_searches_the_owners_entire_directory_with_literal_unicode_terms(): void
    {
        $owner = $this->user('owner@example.test');
        $other = $this->user('other@example.test');
        $doc = $this->doc('Metadata');
        $doc->root->children = [
            (object) ['id' => 'first', 'type' => 'text', 'tagName' => 'h1', 'content' => 'Earlier heading'],
            (object) ['id' => 'activity-title', 'type' => 'text', 'content' => 'Straße ', 'children' => [
                (object) ['id' => 'inline', 'type' => 'text', 'tagName' => 'em', 'content' => 'Café 50%_off'],
            ]],
        ];
        $requestId = '84f61968-df76-41c0-8003-db22de442671';
        $input = ['name' => '春季工作坊', 'doc' => $doc];
        foreach ([$owner, $other] as $user) {
            $this->actingAs($user)->putJson('/sigil/restores/'.$requestId, $input)->assertCreated();
        }
        $this->actingAs($owner);
        for ($i = 1; $i <= 12; $i++) {
            SigilPage::create(['user_id' => $owner->id, 'key' => 'newer-'.$i, 'revision' => 1, 'doc' => $this->doc('Café 系列')]);
        }
        $key = 'restore-'.$requestId;
        $this->assertNotContains($key, $this->getJson('/activities')->assertOk()->json('pages.*.key'));
        $this->getJson($this->picker("STRASSE\u{3000}cafe\u{301}  工作坊  84F6  %_"))->assertOk()->assertExactJson([
            'pages' => [['key' => $key, 'title' => '春季工作坊', 'documentTitle' => 'Straße Café 50%_off']],
            'hasMore' => false,
        ]);
        foreach (['%', '_'] as $literal) {
            $this->assertSame([$key], $this->getJson($this->picker($literal))->assertOk()->json('pages.*.key'));
        }
        foreach (['Earlier heading', 'Metadata', '工作坊 missing'] as $missing) {
            $this->getJson($this->picker($missing))->assertOk()->assertExactJson(['pages' => [], 'hasMore' => false]);
        }
    }

    public function test_html_and_picker_paginate_matching_rows_without_loading_documents(): void
    {
        $this->withoutVite();
        $owner = $this->user('owner@example.test');
        $this->actingAs($owner);
        for ($i = 1; $i <= 12; $i++) {
            SigilPage::create(['user_id' => $owner->id, 'key' => 'page-'.$i, 'revision' => 1, 'doc' => $this->doc('Fall studio')]);
        }
        SigilPage::create(['user_id' => $owner->id, 'key' => 'other', 'revision' => 1, 'doc' => $this->doc('Outside')]);
        $reads = [];
        DB::listen(function (QueryExecuted $query) use (&$reads): void {
            if (str_contains($query->sql, 'from "sigil_pages"')) {
                $reads[] = $query->sql;
            }
        });
        $first = $this->getJson($this->picker('STU fall'))->assertOk()->assertJsonCount(10, 'pages')->assertJsonPath('hasMore', true);
        $this->assertSame('page-12', $first->json('pages.0.key'));
        $second = $this->getJson($this->picker('STU fall', 2))->assertOk()->assertJsonPath('hasMore', false);
        $this->assertSame(['page-2', 'page-1'], $second->json('pages.*.key'));
        $view = $this->get('/activities?q=STU%20%20fall')->assertOk()->assertViewHas('query', 'STU fall');
        parse_str(parse_url($view->viewData('pages')->nextPageUrl(), PHP_URL_QUERY), $next);
        $this->assertSame(['q' => 'STU fall', 'page' => '2'], $next);
        $this->get('/activities?'.http_build_query($next))->assertOk()->assertSee('/editor/page-1')->assertDontSee('/editor/other');
        $this->assertCount(4, $reads);
        foreach ($reads as $sql) {
            $this->assertDoesNotMatchRegularExpression('/select\s+\*|"doc"/i', $sql);
        }
        $this->getJson('/activities?q[]=x')->assertUnprocessable();
        $this->getJson($this->picker(str_repeat('字', 201)))->assertUnprocessable();
    }

    public function test_directory_refresh_within_a_search_returns_editable_names_and_saved_times(): void
    {
        $owner = $this->user('owner@example.test');
        $other = $this->user('other@example.test');
        $this->actingAs($owner);
        $this->travelTo(new \DateTimeImmutable('2026-02-11T12:34:00Z'));
        $draft = ['user_id' => $owner->id, 'revision' => 1, 'doc' => $this->doc('Series')];
        SigilPage::create($draft + ['key' => 'oldest']);
        SigilPage::create($draft + ['key' => 'pinned', 'workspace_name' => 'Series']);
        for ($i = 1; $i <= 10; $i++) {
            SigilPage::create($draft + ['key' => 'newer-'.$i]);
        }
        SigilPage::create(['user_id' => $other->id, 'key' => 'private'] + $draft);
        SigilPage::create(['doc' => $this->doc('Outside'), 'key' => 'other'] + $draft);

        $url = '/activities?directory=1&q=series';
        $this->getJson($url)->assertOk()->assertJsonCount(10, 'pages')->assertJsonPath('hasMore', true);
        $details = ['title' => 'Series', 'documentTitle' => 'Series',
            'updatedAt' => '2026-02-11T12:34:00+00:00', 'updatedLabel' => '2026-02-11 12:34 UTC'];
        $this->getJson($url.'&page=2')->assertOk()->assertExactJson([
            'hasMore' => false,
            'pages' => [['key' => 'pinned', 'named' => true] + $details, ['key' => 'oldest', 'named' => false] + $details],
        ]);
    }

    public function test_copy_and_conditional_update_keep_search_in_sync_with_saved_titles(): void
    {
        $this->actingAs($this->user('owner@example.test'));
        $this->putJson('/sigil/pages/source', ['baseRevision' => 0, 'doc' => $this->doc('Original')])->assertCreated();
        $doc = $this->doc('Metadata');
        $doc->root->children = [
            (object) ['id' => 'first', 'type' => 'text', 'tagName' => 'h1', 'content' => 'First ', 'children' => [
                (object) ['id' => 'emphasis', 'type' => 'text', 'content' => 'heading'],
            ]],
            (object) ['id' => 'second', 'type' => 'text', 'tagName' => 'h1', 'content' => 'Later heading'],
        ];
        $id = '84f61968-df76-41c0-8003-db22de442671';
        $url = '/sigil/pages/copy-'.$id;
        $input = ['name' => 'Copy name', 'doc' => $doc];
        $this->putJson('/sigil/pages/source/copies/'.$id, $input)->assertCreated();
        $this->getJson($this->picker('first NAME'))->assertOk()->assertJsonPath('pages.0.documentTitle', 'First heading');
        $this->putJson($url, ['baseRevision' => 1, 'doc' => $this->doc('Replacement')])->assertOk();
        $this->putJson($url, ['baseRevision' => 1, 'doc' => $this->doc('Stale')])->assertConflict();
        $this->putJson('/sigil/pages/source/copies/'.$id, $input)->assertOk();
        $this->getJson($this->picker('replacement NAME'))->assertOk()->assertJsonPath('pages.0.title', 'Copy name');
        foreach (['First', 'Stale'] as $absent) {
            $this->getJson($this->picker($absent))->assertOk()->assertJsonCount(0, 'pages');
        }
        $this->putJson('/sigil/pages/key-only', ['baseRevision' => 0, 'doc' => $this->doc('　 ')])->assertCreated();
        $this->getJson($this->picker('KEY-ONLY'))->assertOk()->assertJsonPath('pages.0.documentTitle', 'key-only');
    }

    public function test_migration_backfills_existing_pages_without_modifying_revisions_or_save_order(): void
    {
        $migration = require database_path('migrations/2026_11_28_000005_add_page_search_titles.php');
        $migration->down();
        $owner = $this->user('owner@example.test');
        $doc = json_encode($this->doc('正文標題'), JSON_THROW_ON_ERROR);
        $timestamp = '2025-05-02 12:34:56';
        for ($i = 1; $i <= 20; $i++) {
            DB::table('sigil_pages')->insert(['user_id' => $owner->id, 'key' => 'legacy-'.$i, 'doc' => $doc,
                'workspace_name' => 'Spring '.$i, 'revision' => 7, 'created_at' => $timestamp, 'updated_at' => $timestamp]);
        }
        $migration->up();
        $this->assertSame(20, DB::table('sigil_pages')->where([
            'document_title' => '正文標題', 'revision' => 7, 'created_at' => $timestamp, 'updated_at' => $timestamp, 'doc' => $doc,
        ])->count());
        $this->actingAs($owner)->getJson($this->picker('sprING 正文 legacy-20'))->assertOk()->assertExactJson([
            'pages' => [['key' => 'legacy-20', 'title' => 'Spring 20', 'documentTitle' => '正文標題']], 'hasMore' => false,
        ]);
    }

    private function user(string $email): User
    {
        return User::create(['name' => 'Editor', 'email' => $email, 'password' => 'Test-password-12345']);
    }

    private function doc(string $title): stdClass
    {
        return (object) ['version' => 1, 'root' => (object) ['id' => 'root', 'type' => 'section'], 'meta' => (object) ['title' => $title]];
    }

    private function picker(string $query, int $page = 1): string
    {
        return '/activities?'.http_build_query(['picker' => '1', 'q' => $query, 'page' => $page]);
    }
}
