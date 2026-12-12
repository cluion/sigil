<?php

namespace App\Models;

use App\Support\ActivitySearch;
use Illuminate\Database\Eloquent\Model;

class SigilPage extends Model
{
    protected $fillable = ['user_id', 'key', 'revision', 'doc', 'workspace_name', 'copy_digest'];

    protected static function booted(): void
    {
        static::saving(function (self $page): void {
            if ($page->isDirty(['doc', 'key'])) {
                $page->forceFill(ActivitySearch::documentColumns($page->doc, $page->key));
            }
            if ($page->isDirty(['workspace_name', 'key'])) {
                $page->search_identity = ActivitySearch::identity($page->key, $page->workspace_name);
            }
        });
    }

    protected function casts(): array
    {
        // An array cast would change empty JSON maps into lists on the next response.
        return ['doc' => 'object', 'revision' => 'integer', 'user_id' => 'integer'];
    }

    public function activityTitle(): string
    {
        return $this->workspace_name ?? $this->documentTitle();
    }

    public function documentTitle(): string
    {
        return $this->document_title;
    }
}
