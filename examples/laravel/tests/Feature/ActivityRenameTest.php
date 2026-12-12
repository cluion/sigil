<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ActivityRenameTest extends TestCase
{
    use RefreshDatabase;

    public function test_original_can_pin_or_follow_the_page_title_without_a_content_save(): void
    {
        $this->actingAs($this->user('owner@example.test'));
        $url = '/sigil/pages/original';
        $doc = $this->doc('春季活動');
        $this->putJson($url, ['baseRevision' => 0, 'doc' => $doc])->assertCreated();
        $row = DB::table('sigil_pages')->where('key', 'original');
        $before = $row->first();
        $this->travel(1)->days();

        $input = ['baseName' => null, 'name' => "  館員 Cafe\u{301}\u{3000}"];
        $this->putJson($url.'/name', $input)->assertOk()->assertExactJson(['workspaceName' => '館員 Café', 'documentTitle' => '春季活動']);
        $this->putJson($url.'/name', $input)->assertOk();
        $after = $row->first();
        foreach (['doc', 'revision', 'key', 'created_at', 'updated_at', 'copy_digest'] as $field) {
            $this->assertSame($before->$field, $after->$field);
        }
        $this->assertSame(['original'], $this->matchingKeys('館員 春季'));
        $this->getJson($url)->assertOk()->assertJsonPath('revision', 1)->assertJsonPath('workspaceName', '館員 Café');

        // A previously open content editor still saves its independent revision.
        $this->putJson($url, ['baseRevision' => 1, 'doc' => $this->doc('夏季活動')])->assertOk()->assertExactJson(['revision' => 2]);
        $this->assertSame([], $this->matchingKeys('春季'));
        $this->assertSame(['original'], $this->matchingKeys('館員 夏季'));
        $this->putJson($url.'/name', ['baseName' => '館員 Café', 'name' => null])->assertOk()
            ->assertExactJson(['workspaceName' => null, 'documentTitle' => '夏季活動']);
        $this->assertSame([], $this->matchingKeys('館員'));
        $this->assertSame(['original'], $this->matchingKeys('夏季'));
        $this->getJson($url)->assertOk()->assertJsonMissingPath('workspaceName')->assertJsonPath('revision', 2);
    }

    public function test_stale_names_report_the_winner_and_a_confirmed_retry_can_replace_it(): void
    {
        $this->actingAs($this->user('owner@example.test'));
        $url = '/sigil/pages/race';
        $this->putJson($url, ['baseRevision' => 0, 'doc' => $this->doc('畫布標題')])->assertCreated();
        $this->putJson($url.'/name', ['baseName' => null, 'name' => '先改名'])->assertOk();
        foreach (['稍後改名', null] as $name) {
            $this->putJson($url.'/name', ['baseName' => null, 'name' => $name])->assertConflict()
                ->assertExactJson(['code' => 'rename_conflict', 'workspaceName' => '先改名', 'documentTitle' => '畫布標題']);
        }
        $retry = ['baseName' => '先改名', 'name' => '稍後改名'];
        $this->putJson($url.'/name', $retry)->assertOk()->assertJsonPath('workspaceName', '稍後改名');
        $this->putJson($url.'/name', $retry)->assertOk();
        $this->putJson($url.'/name', ['baseName' => '稍後改名', 'name' => null])->assertOk();
        $this->putJson($url.'/name', $retry)->assertConflict()
            ->assertExactJson(['code' => 'rename_conflict', 'workspaceName' => null, 'documentTitle' => '畫布標題']);
        $this->assertDatabaseHas('sigil_pages', ['key' => 'race', 'workspace_name' => null, 'revision' => 1]);
    }

    public function test_named_pages_can_be_renamed_and_creation_receipts_remain_replayable(): void
    {
        $this->actingAs($this->user('owner@example.test'));
        $doc = $this->doc('正文標題');
        $this->putJson('/sigil/pages/source', ['baseRevision' => 0, 'doc' => $doc])->assertCreated();
        $id = '84f61968-df76-41c0-8003-db22de442671';
        foreach (['copy' => '/sigil/pages/source/copies/', 'restore' => '/sigil/restores/'] as $type => $prefix) {
            $creation = ['name' => '第一份', 'doc' => $doc];
            $this->putJson($prefix.$id, $creation)->assertCreated();
            $url = '/sigil/pages/'.$type.'-'.$id.'/name';
            $this->putJson($url, ['baseName' => '第一份', 'name' => '第二份'])->assertOk();
            $this->putJson('/sigil/pages/source/name', ['baseName' => null, 'name' => '第一份'])->assertOk();
            $this->putJson($prefix.$id, $creation)->assertOk()->assertExactJson(['key' => $type.'-'.$id]);
            $this->putJson($url, ['baseName' => '第二份', 'name' => '第一份'])->assertConflict()
                ->assertExactJson(['code' => 'rename_name_taken']);
            $this->assertSame([$type.'-'.$id], $this->matchingKeys('第二份'));
            $this->putJson($url, ['baseName' => '第二份', 'name' => null])->assertOk();
            $this->putJson('/sigil/pages/source/name', ['baseName' => '第一份', 'name' => null])->assertOk();
        }
        $this->assertDatabaseCount('sigil_pages', 3);
    }

    public function test_rename_validates_names_and_is_scoped_to_the_signed_in_owner(): void
    {
        $owner = $this->user('owner@example.test');
        $other = $this->user('other@example.test');
        $url = '/sigil/pages/event';
        $input = ['baseName' => null, 'name' => '我的草稿'];
        $this->putJson($url.'/name', $input)->assertUnauthorized();
        $this->actingAs($owner)->putJson($url, ['baseRevision' => 0, 'doc' => $this->doc('首頁')])->assertCreated();
        $this->actingAs($other)->putJson($url.'/name', $input)->assertNotFound();
        $this->putJson($url, ['baseRevision' => 0, 'doc' => $this->doc('他人首頁')])->assertCreated();
        $this->putJson($url.'/name', $input)->assertOk()->assertJsonPath('documentTitle', '他人首頁');
        $this->actingAs($owner)->putJson($url.'/name', $input)->assertOk()->assertJsonPath('documentTitle', '首頁');
        foreach ([['name' => null], ['baseName' => null], $input + ['doc' => []], ['name' => 1, 'baseName' => null],
            ['name' => null, 'baseName' => []], ['name' => '　', 'baseName' => null], ['name' => "a\0b", 'baseName' => null],
            ['name' => str_repeat('🎟', 41), 'baseName' => null]] as $invalid) {
            $this->putJson($url.'/name', $invalid)->assertUnprocessable();
        }
        $this->putJson($url.'/name', ['name' => str_repeat('a', 4096), 'baseName' => null])->assertStatus(413);
        $this->put($url.'/name', $input)->assertUnsupportedMediaType();
        $this->assertDatabaseHas('sigil_pages', ['user_id' => $owner->id, 'key' => 'event', 'workspace_name' => '我的草稿', 'revision' => 1]);
    }

    private function matchingKeys(string $query): array
    {
        return $this->getJson('/activities?'.http_build_query(['q' => $query, 'picker' => 1]))
            ->assertOk()->json('pages.*.key');
    }

    private function user(string $email): User
    {
        return User::create(['name' => 'Editor', 'email' => $email, 'password' => 'Test-password-12345']);
    }

    private function doc(string $title): array
    {
        return ['version' => 1, 'root' => ['id' => 'root', 'type' => 'section'], 'meta' => ['title' => $title]];
    }
}
