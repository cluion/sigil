<?php

namespace Tests\Feature;

use App\Models\SigilPage;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use stdClass;
use Tests\TestCase;

class SigilPageTest extends TestCase
{
    use RefreshDatabase;

    public function test_activity_directory_displays_only_the_owners_saved_titles(): void
    {
        $this->withoutVite();
        $this->get('/activities')->assertRedirect('/login');
        $this->getJson('/activities')->assertUnauthorized();
        $owner = $this->user('owner@example.test');
        $other = $this->user('other@example.test');
        $doc = $this->doc();
        $doc->meta->title = '舊的範本名稱';
        $doc->root->children = [(object) ['id' => 'activity-title', 'type' => 'text', 'content' => '週末攝影工作坊']];
        $this->actingAs($owner)->putJson('/sigil/pages/own-page', ['baseRevision' => 0, 'doc' => $doc])->assertCreated();
        $this->actingAs($other)->putJson('/sigil/pages/other-page', ['baseRevision' => 0, 'doc' => $this->doc()])->assertCreated();

        $this->actingAs($owner)->get('/activities')->assertOk()
            ->assertSee('週末攝影工作坊')->assertSee('/editor/own-page')->assertDontSee('舊的範本名稱')
            ->assertDontSee('/editor/other-page');
        $this->getJson('/activities')->assertOk()->assertExactJson([
            'pages' => [['key' => 'own-page', 'title' => '週末攝影工作坊']],
        ]);
        $first = $this->get('/activities/new')->assertRedirect()->headers->get('Location');
        $second = $this->get('/activities/new')->assertRedirect()->headers->get('Location');
        $this->assertNotSame($first, $second);
        $this->get($first)->assertOk();
        $this->assertDatabaseCount('sigil_pages', 2);
    }

    public function test_reading_a_missing_page_does_not_create_it(): void
    {
        $this->actingAs($this->user())->getJson('/sigil/pages/activity')->assertNotFound();
        $this->assertDatabaseCount('sigil_pages', 0);
    }

    public function test_stores_and_bounds_reader_page_metadata(): void
    {
        $this->actingAs($this->user());
        $doc = $this->doc();
        $doc->meta->seoTitle = str_repeat('📷', 120);
        $doc->meta->description = '工坊摘要 & "報名"';
        $route = '/sigil/pages/reader-meta';
        $this->putJson($route, ['baseRevision' => 0, 'doc' => $doc])->assertCreated();
        $doc->meta->seoTitle .= '📷';
        $this->putJson($route, ['baseRevision' => 1, 'doc' => $doc])->assertUnprocessable()
            ->assertJsonValidationErrors('doc.meta.seoTitle');
        $doc->meta->seoTitle = '分頁標題';
        $doc->meta->description = "不能儲存\u{0080}控制字元";
        $this->putJson($route, ['baseRevision' => 1, 'doc' => $doc])->assertUnprocessable()
            ->assertJsonValidationErrors('doc.meta.description');
        $this->getJson($route)->assertOk()
            ->assertJsonPath('revision', 1)
            ->assertJsonPath('doc.meta.seoTitle', str_repeat('📷', 120))
            ->assertJsonPath('doc.meta.description', '工坊摘要 & "報名"');
    }

    public function test_stores_reader_language_and_direction_and_rejects_malformed_settings(): void
    {
        $this->actingAs($this->user());
        $doc = $this->doc();
        $doc->meta->language = 'ar-EG';
        $doc->meta->direction = 'rtl';
        $route = '/sigil/pages/reading-settings';
        $this->putJson($route, ['baseRevision' => 0, 'doc' => $doc])->assertCreated();
        foreach (['ar_EG', 'en-a', 'de-DE-1901-1901', 'en-a-demo-a-duplicate'] as $invalid) {
            $doc->meta->language = $invalid;
            $this->putJson($route, ['baseRevision' => 1, 'doc' => $doc])->assertUnprocessable()
                ->assertJsonValidationErrors('doc.meta.language');
        }
        $doc->meta->language = 'zh-Hant-TW';
        $doc->meta->direction = 'reverse';
        $this->putJson($route, ['baseRevision' => 1, 'doc' => $doc])->assertUnprocessable()
            ->assertJsonValidationErrors('doc.meta.direction');
        $this->getJson($route)->assertOk()
            ->assertJsonPath('revision', 1)
            ->assertJsonPath('doc.meta.language', 'ar-EG')
            ->assertJsonPath('doc.meta.direction', 'rtl');
    }

    public function test_stores_publication_settings_and_rejects_incomplete_urls(): void
    {
        $this->actingAs($this->user());
        $doc = $this->doc();
        $doc->meta->canonicalUrl = 'https://events.example.com/workshop?term=spring';
        $doc->meta->shareImageUrl = 'https://images.example.com/cover.png';
        $doc->meta->shareImageAlt = '活動海報';
        $route = '/sigil/pages/publication';
        $this->putJson($route, ['baseRevision' => 0, 'doc' => $doc])->assertCreated();
        foreach (['/workshop', '//events.example.com', 'https://events.example.com/#times', 'https://reader@events.example.com/'] as $invalid) {
            $doc->meta->canonicalUrl = $invalid;
            $this->putJson($route, ['baseRevision' => 1, 'doc' => $doc])->assertUnprocessable()
                ->assertJsonValidationErrors('doc.meta.canonicalUrl');
        }
        $this->getJson($route)->assertOk()
            ->assertJsonPath('revision', 1)
            ->assertJsonPath('doc.meta.canonicalUrl', 'https://events.example.com/workshop?term=spring')
            ->assertJsonPath('doc.meta.shareImageUrl', 'https://images.example.com/cover.png')
            ->assertJsonPath('doc.meta.shareImageAlt', '活動海報');
    }

    public function test_stores_embedded_page_icon_and_rejects_non_png_or_truncated_icons(): void
    {
        $this->actingAs($this->user());
        $doc = $this->doc();
        $icon = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAANklEQVR42mMwM95DU8QwasGoBUPYgv8kgpFsAc3jYNSCgbdgNB+MpqLRZEo7C0br5FELBo8FAPt0shSRP96JAAAAAElFTkSuQmCC';
        $doc->meta->icon = $icon;
        $route = '/sigil/pages/reader-icon';
        $this->putJson($route, ['baseRevision' => 0, 'doc' => $doc])->assertCreated();

        foreach (['data:image/svg+xml;base64,PHN2Zz4=', 'https://example.test/icon.png', substr($icon, 0, -8)] as $invalid) {
            $doc->meta->icon = $invalid;
            $this->putJson($route, ['baseRevision' => 1, 'doc' => $doc])->assertUnprocessable()
                ->assertJsonValidationErrors('doc.meta.icon');
        }

        $this->getJson($route)->assertOk()->assertJsonPath('doc.meta.icon', $icon);
    }

    public function test_copy_saves_the_edited_snapshot_and_replays_after_later_edits_without_writing_again(): void
    {
        $this->withoutVite();
        $this->actingAs($this->user());
        $source = $this->doc();
        $requestId = '84f61968-df76-41c0-8003-db22de442671';
        $key = 'copy-'.$requestId;
        $url = '/sigil/pages/spring/copies/'.$requestId;
        $this->putJson('/sigil/pages/spring', ['baseRevision' => 0, 'doc' => $source])->assertCreated();
        $snapshot = json_decode(file_get_contents(base_path('tests/Fixtures/valid-documents/edited-metadata.json')));
        $input = ['name' => '夏季第二場', 'doc' => $snapshot];

        $this->putJson($url, $input)->assertCreated()->assertExactJson(['key' => $key]);
        $copy = json_decode($this->getJson('/sigil/pages/'.$key)->assertOk()->getContent());
        $this->assertSame(1, $copy->revision);
        $this->assertSame('夏季第二場', $copy->workspaceName);
        $this->assertSame(json_encode($snapshot), json_encode($copy->doc));
        $original = json_decode($this->getJson('/sigil/pages/spring')->assertOk()->getContent());
        $this->assertEquals($source, $original->doc);
        $this->assertSame(1, $original->revision);
        $this->assertObjectNotHasProperty('workspaceName', $original);
        $this->get('/activities')->assertOk()->assertSee('夏季第二場')->assertSee('/editor/'.$key);

        $this->putJson('/sigil/pages/'.$key, ['baseRevision' => 1, 'doc' => $this->doc('edited copy')])->assertOk();
        $this->putJson($url, $input)->assertOk()->assertExactJson(['key' => $key]);
        $this->putJson($url, ['name' => '不同的請求', 'doc' => $snapshot])->assertConflict()
            ->assertJsonPath('code', 'copy_request_conflict');
        $this->putJson($url, ['name' => '夏季第二場', 'doc' => $source])->assertConflict()
            ->assertJsonPath('code', 'copy_request_conflict');
        $this->getJson('/sigil/pages/'.$key)->assertOk()->assertJsonPath('revision', 2)
            ->assertJsonPath('workspaceName', '夏季第二場')->assertJsonPath('doc.root.name', 'edited copy');
        $this->assertDatabaseCount('sigil_pages', 2);
    }

    public function test_copy_name_and_request_identity_are_scoped_to_an_existing_page_owner(): void
    {
        $owner = $this->user();
        $other = $this->user('other@example.test');
        $input = ['name' => "  Cafe\u{0301}  ", 'doc' => $this->doc()];
        $requestId = '84f61968-df76-41c0-8003-db22de442671';
        $url = '/sigil/pages/shared/copies/'.$requestId;
        $this->putJson($url, $input)->assertUnauthorized();
        $this->actingAs($owner)->putJson('/sigil/pages/shared', ['baseRevision' => 0, 'doc' => $input['doc']])->assertCreated();
        $this->putJson($url, $input)->assertCreated();
        $input['name'] = 'Café';
        $this->putJson('/sigil/pages/shared/copies/93200894-bf0c-4357-bfb5-984a5e11f624', $input)
            ->assertConflict()->assertJsonPath('code', 'copy_name_taken');
        $this->getJson('/sigil/pages/copy-'.$requestId)->assertJsonPath('workspaceName', 'Café');
        $this->actingAs($other)->putJson($url, $input)->assertNotFound();
        $this->getJson('/sigil/pages/copy-'.$requestId)->assertNotFound();
        $this->putJson('/sigil/pages/shared', ['baseRevision' => 0, 'doc' => $this->doc('other source')])->assertCreated();
        $input['doc'] = $this->doc('other copy');
        $this->putJson($url, $input)->assertCreated();
        $this->getJson('/sigil/pages/copy-'.$requestId)->assertJsonPath('doc.root.name', 'other copy');
        $this->actingAs($owner)->getJson('/sigil/pages/copy-'.$requestId)->assertJsonPath('doc.root.name', 'Activity');
        $this->assertDatabaseCount('sigil_pages', 4);
    }

    public function test_copy_validates_the_snapshot_envelope_and_never_replaces_an_existing_page(): void
    {
        $this->actingAs($this->user());
        $doc = $this->doc();
        $requestId = '84f61968-df76-41c0-8003-db22de442671';
        $url = '/sigil/pages/original/copies/'.$requestId;
        $this->putJson('/sigil/pages/original', ['baseRevision' => 0, 'doc' => $doc])->assertCreated();
        foreach ([' ', "line\nfeed", "\0draft", str_repeat('🍎', 41)] as $badName) {
            $this->putJson($url, ['name' => $badName, 'doc' => $doc])->assertUnprocessable();
        }
        $this->putJson($url, ['name' => 'copy', 'doc' => ['version' => 100]])->assertUnprocessable();
        $this->putJson($url, ['user_id' => 123, 'name' => 'copy', 'doc' => $doc])->assertUnprocessable();
        $this->putJson('/sigil/pages/copy-'.$requestId, ['baseRevision' => 0, 'doc' => $this->doc('protected')])->assertCreated();
        $this->putJson($url, ['name' => 'copy', 'doc' => $doc])->assertConflict()->assertJsonPath('code', 'copy_request_conflict');
        $this->getJson('/sigil/pages/copy-'.$requestId)->assertJsonPath('doc.root.name', 'protected')->assertJsonPath('revision', 1);

        $longId = '90a4198e-af47-44a6-bac9-20ab55883c3d';
        $name = str_repeat("e\u{0301}🍎", 26)."e\u{0301}e\u{0301}";
        $this->putJson('/sigil/pages/original/copies/'.$longId, ['name' => "\u{FEFF}".$name."\u{3000}", 'doc' => $doc])
            ->assertCreated();
        $this->getJson('/sigil/pages/copy-'.$longId)->assertJsonPath('workspaceName', str_repeat('é🍎', 26).'éé');
        config(['sigil.document.max_bytes' => 32]);
        $this->putJson($url, ['name' => 'copy', 'doc' => $doc])->assertStatus(413);
        $this->assertDatabaseCount('sigil_pages', 3);
    }

    public function test_guest_cannot_create_a_page(): void
    {
        $this->putJson('/sigil/pages/activity', ['baseRevision' => 0, 'doc' => $this->doc()])
            ->assertUnauthorized();
        $this->assertDatabaseCount('sigil_pages', 0);
    }

    public function test_restore_creates_an_independent_page_and_replays_only_the_original_backup(): void
    {
        $requestId = '93200894-bf0c-4357-bfb5-984a5e11f624';
        $key = 'restore-'.$requestId;
        $url = '/sigil/restores/'.$requestId;
        $backup = json_decode(file_get_contents(base_path('tests/Fixtures/valid-documents/edited-metadata.json')));
        $input = ['name' => "  Cafe\u{0301}  ", 'doc' => $backup];
        $this->putJson($url, $input)->assertUnauthorized();

        $owner = $this->user();
        $this->actingAs($owner)->putJson($url, $input)->assertCreated()->assertExactJson(['key' => $key]);
        $page = json_decode($this->getJson('/sigil/pages/'.$key)->assertOk()->getContent());
        $this->assertSame(1, $page->revision);
        $this->assertSame('Café', $page->workspaceName);
        $this->assertSame(json_encode($backup), json_encode($page->doc));
        $this->getJson('/activities')->assertExactJson(['pages' => [['key' => $key, 'title' => 'Café']]]);

        $this->putJson('/sigil/pages/'.$key, ['baseRevision' => 1, 'doc' => $this->doc('edited restore')])->assertOk();
        $input['name'] = 'Café';
        $this->putJson($url, $input)->assertOk()->assertExactJson(['key' => $key]);
        $this->putJson($url, ['name' => 'Café', 'doc' => $this->doc()])->assertConflict()->assertJsonPath('code', 'restore_request_conflict');
        $this->putJson('/sigil/restores/84f61968-df76-41c0-8003-db22de442671', $input)
            ->assertConflict()->assertJsonPath('code', 'restore_name_taken');
        $this->putJson('/sigil/pages/'.$key.'/copies/'.$requestId, $input)
            ->assertConflict()->assertJsonPath('code', 'copy_name_taken');
        $this->assertDatabaseCount('sigil_pages', 1);

        $this->actingAs($this->user('other@example.test'))->getJson('/sigil/pages/'.$key)->assertNotFound();
        $this->putJson($url, $input)->assertCreated()->assertExactJson(['key' => $key]);
        $this->actingAs($owner)->getJson('/sigil/pages/'.$key)->assertJsonPath('revision', 2)->assertJsonPath('doc.root.name', 'edited restore');
    }

    public function test_restoring_a_backup_validates_its_shape_and_cannot_overwrite_a_regular_page(): void
    {
        $this->actingAs($this->user());
        $requestId = '84f61968-df76-41c0-8003-db22de442671';
        $url = '/sigil/restores/'.$requestId;
        $doc = $this->doc();
        $this->putJson('/sigil/restores/not-a-uuid', ['name' => '活動', 'doc' => $doc])->assertNotFound();
        $this->putJson($url, ['name' => ' ', 'doc' => $doc])->assertUnprocessable();
        $this->putJson($url, ['name' => '活動', 'doc' => ['version' => 999]])->assertUnprocessable();
        $this->putJson($url, ['name' => '活動', 'doc' => $doc, 'user_id' => 1])->assertUnprocessable();
        $this->assertDatabaseCount('sigil_pages', 0);

        $this->putJson('/sigil/pages/restore-'.$requestId, ['baseRevision' => 0, 'doc' => $this->doc('原稿')])->assertCreated();
        $this->putJson($url, ['name' => '活動', 'doc' => $doc])->assertConflict()->assertJsonPath('code', 'restore_request_conflict');
        $this->getJson('/sigil/pages/restore-'.$requestId)->assertJsonPath('doc.root.name', '原稿')->assertJsonPath('revision', 1);
    }

    public function test_restored_page_opens_under_the_same_configured_size_limit_as_the_directory(): void
    {
        $this->withoutVite();
        $this->actingAs($this->user());
        config(['sigil.document.max_bytes' => 2 * 1024 * 1024]);
        $doc = $this->doc();
        for ($i = 0; $i < 11; $i++) {
            $doc->root->children[] = (object) ['id' => 'text-'.$i, 'type' => 'text', 'content' => str_repeat('x', 100000)];
        }
        $id = '84f61968-df76-41c0-8003-db22de442671';
        $this->putJson('/sigil/restores/'.$id, ['name' => '大型活動', 'doc' => $doc])->assertCreated();
        $this->get('/activities')->assertOk()->assertSee('data-max-bytes="2097152"', false);
        $this->get('/editor/restore-'.$id)->assertOk()->assertSee('data-max-bytes="2097152"', false);
        $restored = json_decode($this->getJson('/sigil/pages/restore-'.$id)->assertOk()->getContent());
        $this->assertEquals($doc, $restored->doc);
    }

    public function test_restore_measures_the_compact_document_separately_from_the_request_envelope(): void
    {
        $this->actingAs($this->user());
        $url = '/sigil/restores/93200894-bf0c-4357-bfb5-984a5e11f624';
        $doc = $this->doc("工作坊 / Café \u{2028} \u{2029}");
        $bytes = strlen(json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_LINE_TERMINATORS));
        $name = str_repeat('研', 80);
        config(['sigil.document.max_bytes' => $bytes]);
        $this->putJson($url, ['name' => $name, 'doc' => $doc])->assertCreated();
        $doc->root->name .= 'x';
        $this->putJson($url, ['name' => $name, 'doc' => $doc])->assertUnprocessable()->assertJsonValidationErrors('doc');
        $this->putJson($url, ['name' => str_repeat(' ', 1200), 'doc' => $this->doc()])->assertStatus(413);
        $this->assertDatabaseCount('sigil_pages', 1);
    }

    public function test_create_and_conditional_update_preserve_empty_maps_lists_and_document_fields(): void
    {
        $this->actingAs($this->user());
        $doc = $this->doc();
        $this->putJson('/sigil/pages/activity', ['baseRevision' => 0, 'doc' => $doc])
            ->assertCreated()->assertExactJson(['revision' => 1]);
        $created = json_decode($this->getJson('/sigil/pages/activity')->assertOk()->getContent());
        $this->assertEquals($doc, $created->doc);
        $this->assertInstanceOf(stdClass::class, $created->doc->root->style);
        $this->assertInstanceOf(stdClass::class, $created->doc->root->attributes);
        $this->assertSame([], $created->doc->root->children);

        $doc->root->name = '已更新活動';
        $doc->root->children = [(object) [
            'id' => 'schedule', 'type' => 'section', 'tagName' => 'ol',
            'attributes' => (object) ['start' => '7', 'reversed' => ''],
            'children' => [(object) [
                'id' => 'check-in', 'type' => 'text', 'tagName' => 'li', 'content' => '報到',
                'attributes' => (object) ['value' => '5'],
            ]],
        ]];
        $this->putJson('/sigil/pages/activity', ['baseRevision' => 1, 'doc' => $doc])
            ->assertOk()->assertExactJson(['revision' => 2]);
        $updated = json_decode($this->getJson('/sigil/pages/activity')->assertOk()->getContent());
        $this->assertEquals($doc, $updated->doc);
        $this->assertInstanceOf(stdClass::class, $updated->doc->root->style);
        $this->assertSame(2, $updated->revision);
    }

    public function test_a_restored_full_size_document_can_save_an_equal_size_edit(): void
    {
        $owner = $this->user();
        $this->actingAs($owner);
        $id = '84f61968-df76-41c0-8003-db22de442671';
        $url = '/sigil/pages/restore-'.$id;
        $doc = $this->doc('活動 A');
        $flags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_LINE_TERMINATORS;
        for ($i = 0; $i <= 10; $i++) {
            $doc->root->children[] = (object) ['id' => 'text-'.$i, 'type' => 'text', 'content' => $i < 10 ? str_repeat('x', 100000) : ''];
        }
        $doc->root->children[10]->content = str_repeat('x', 1048576 - strlen(json_encode($doc, $flags)));
        $this->assertSame(1048576, strlen(json_encode($doc, $flags)));
        $this->putJson('/sigil/restores/'.$id, ['name' => '還原活動', 'doc' => $doc], [], $flags)->assertCreated();
        $doc->root->name = '活動 B';
        $this->putJson($url, ['baseRevision' => 1, 'doc' => $doc], [], $flags)->assertOk()->assertJsonPath('revision', 2);
        $this->putJson($url, ['baseRevision' => 1, 'doc' => $doc], [], $flags)->assertConflict();
        $this->putJson('/sigil/pages/regular-new', ['baseRevision' => 0, 'doc' => $doc], [], $flags)->assertStatus(413);

        $padded = json_encode(['baseRevision' => 2, 'doc' => $doc], $flags).' ';
        $this->call('PUT', $url, [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'], $padded)->assertStatus(413);
        $doc->root->name .= 'x';
        $this->putJson($url, ['baseRevision' => 2, 'doc' => $doc], [], $flags)->assertStatus(413);
        $doc->root->name = '活動 B';
        $this->actingAs($this->user('other@example.test'))->putJson($url, ['baseRevision' => 2, 'doc' => $doc], [], $flags)->assertConflict();
        $restored = json_decode($this->actingAs($owner)->getJson($url)->assertOk()->getContent());
        $this->assertSame(2, $restored->revision);
        $this->assertEquals($doc, $restored->doc);
        $this->assertDatabaseCount('sigil_pages', 1);
    }

    public function test_equal_size_updates_can_cross_into_a_longer_revision_number(): void
    {
        $this->actingAs($this->user());
        $doc = $this->doc('A');
        $flags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;
        $input = ['baseRevision' => 0, 'doc' => $doc];
        config(['sigil.document.max_bytes' => strlen(json_encode($input, $flags))]);
        $url = '/sigil/pages/regular';
        $this->putJson($url, $input, [], $flags)->assertCreated();
        for ($revision = 1; $revision <= 10; $revision++) {
            $doc->root->name = $revision % 2 === 0 ? 'A' : 'B';
            $input['baseRevision'] = $revision;
            $this->putJson($url, $input, [], $flags)->assertOk()->assertJsonPath('revision', $revision + 1);
        }
        $small = json_encode(['baseRevision' => 11, 'doc' => $this->doc('')], $flags);
        $padded = $small.str_repeat(' ', 4);
        $this->call('PUT', $url, [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'], $padded)->assertStatus(413);
        $this->getJson($url)->assertJsonPath('revision', 11)->assertJsonPath('doc.root.name', 'A');
    }

    public function test_duplicate_create_and_stale_update_never_overwrite_the_winner(): void
    {
        $this->actingAs($this->user());
        $first = $this->doc();
        $second = $this->doc('Another editor');

        $this->putJson('/sigil/pages/activity', ['baseRevision' => 0, 'doc' => $first])->assertCreated();
        $this->putJson('/sigil/pages/activity', ['baseRevision' => 0, 'doc' => $second])
            ->assertConflict()->assertJsonPath('code', 'revision_conflict');

        $first->root->name = 'Winning revision';
        $this->putJson('/sigil/pages/activity', ['baseRevision' => 1, 'doc' => $first])->assertOk();
        $this->putJson('/sigil/pages/activity', ['baseRevision' => 1, 'doc' => $second])->assertConflict();
        $this->getJson('/sigil/pages/activity')->assertOk()
            ->assertJsonPath('revision', 2)->assertJsonPath('doc.root.name', 'Winning revision');
        $this->assertDatabaseCount('sigil_pages', 1);
    }

    public function test_users_have_isolated_page_keys_and_cannot_update_another_owners_page(): void
    {
        $first = $this->user('first@example.test');
        $second = $this->user('second@example.test');

        $this->actingAs($first)->putJson('/sigil/pages/activity', ['baseRevision' => 0, 'doc' => $this->doc('First')])
            ->assertCreated();
        $this->actingAs($second)->getJson('/sigil/pages/activity')->assertNotFound();
        $this->putJson('/sigil/pages/activity', ['baseRevision' => 1, 'doc' => $this->doc('Intrusion')])
            ->assertConflict();
        $this->putJson('/sigil/pages/activity', ['baseRevision' => 0, 'doc' => $this->doc('Second')])
            ->assertCreated();
        $this->getJson('/sigil/pages/activity')->assertJsonPath('doc.root.name', 'Second');
        $this->actingAs($first)->getJson('/sigil/pages/activity')->assertJsonPath('doc.root.name', 'First');
        $this->assertDatabaseCount('sigil_pages', 2);
    }

    public function test_invalid_envelope_or_document_cannot_be_saved(): void
    {
        $this->actingAs($this->user());
        $invalid = $this->doc();
        $invalid->version = 999;

        foreach ([
            ['doc' => $this->doc()],
            ['baseRevision' => '0', 'doc' => $this->doc()],
            ['baseRevision' => -1, 'doc' => $this->doc()],
            ['baseRevision' => 2147483647, 'doc' => $this->doc()],
            ['baseRevision' => 0, 'doc' => $this->doc(), 'user_id' => 99],
            ['baseRevision' => 0, 'doc' => []],
            ['baseRevision' => 0, 'doc' => $invalid],
        ] as $payload) {
            $this->putJson('/sigil/pages/activity', $payload)->assertUnprocessable();
        }
        $this->assertDatabaseCount('sigil_pages', 0);
    }

    public function test_malformed_json_and_oversized_body_are_rejected_before_writing(): void
    {
        $this->actingAs($this->user());
        $this->call('PUT', '/sigil/pages/activity', [], [], [], [
            'CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json',
        ], '{"baseRevision":0,"doc":')->assertUnprocessable();

        config(['sigil.document.max_bytes' => 32]);
        $this->putJson('/sigil/pages/activity', ['baseRevision' => 0, 'doc' => $this->doc()])
            ->assertStatus(413);
        $this->assertDatabaseCount('sigil_pages', 0);
    }

    public function test_non_json_content_is_rejected(): void
    {
        $this->actingAs($this->user())->put('/sigil/pages/activity', ['baseRevision' => 0])
            ->assertStatus(415);
        $this->assertDatabaseCount('sigil_pages', 0);
    }

    public function test_unrelated_database_failure_is_not_reported_as_a_revision_conflict(): void
    {
        $this->actingAs($this->user());
        $this->putJson('/sigil/pages/activity', ['baseRevision' => 0, 'doc' => $this->doc()])->assertCreated();
        DB::statement('CREATE UNIQUE INDEX unrelated_revision_unique ON sigil_pages (revision)');

        $this->putJson('/sigil/pages/another', ['baseRevision' => 0, 'doc' => $this->doc()])
            ->assertStatus(500);
        $this->assertDatabaseCount('sigil_pages', 1);
    }

    public function test_failed_database_update_keeps_the_previous_revision_and_content(): void
    {
        $this->actingAs($this->user());
        $this->putJson('/sigil/pages/activity', ['baseRevision' => 0, 'doc' => $this->doc('Original')])
            ->assertCreated();
        DB::statement("CREATE TRIGGER reject_page_update BEFORE UPDATE ON sigil_pages BEGIN SELECT RAISE(FAIL, 'Simulated storage failure'); END");

        $this->putJson('/sigil/pages/activity', ['baseRevision' => 1, 'doc' => $this->doc('Unsaved')])
            ->assertStatus(500);
        $this->getJson('/sigil/pages/activity')->assertOk()
            ->assertJsonPath('revision', 1)->assertJsonPath('doc.root.name', 'Original');
    }

    private function user(string $email = 'editor@example.test'): User
    {
        return User::query()->create(['name' => 'Editor', 'email' => $email, 'password' => 'Test-password-12345']);
    }

    private function doc(string $name = 'Activity'): stdClass
    {
        $doc = json_decode('{"version":1,"root":{"id":"root","type":"section","name":"Activity","attributes":{},"style":{},"responsiveStyles":{},"children":[]},"meta":{"title":"活動頁","device":"mobile","updatedAt":"2026-10-23T00:00:00Z"},"stylesheets":[]}');
        $doc->root->name = $name;

        return $doc;
    }
}
