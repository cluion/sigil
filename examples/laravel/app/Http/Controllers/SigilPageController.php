<?php

namespace App\Http\Controllers;

use App\Models\SigilPage;
use App\Support\ActivitySearch;
use App\Support\SigilDocumentValidator;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use JsonException;
use Normalizer;
use stdClass;

class SigilPageController extends Controller
{
    private const TOO_LARGE = 'The document exceeds the configured size limit.';

    public function index(Request $request): Response|JsonResponse
    {
        $input = $request->query()['q'] ?? '';
        abort_unless(is_string($input) && mb_check_encoding($input, 'UTF-8') && mb_strlen($input, 'UTF-8') <= 200, 422, '請使用 200 字以內的搜尋文字。');
        $query = ActivitySearch::queryText($input);
        $owned = SigilPage::query()->where('user_id', $request->user()->getAuthIdentifier());
        foreach (ActivitySearch::terms($query) as $term) {
            $owned->where(fn ($match) => $match
                ->whereRaw('instr(search_identity, ?) > 0', [$term])
                ->orWhereRaw('instr(search_title, ?) > 0', [$term]));
        }
        $pages = $owned->orderByDesc('updated_at')->orderByDesc('id')
            ->simplePaginate(10, ['key', 'workspace_name', 'document_title', 'updated_at']);
        if ($query !== '') {
            $pages->appends(['q' => $query]);
        }

        $directory = $request->query('directory') === '1';
        $withDetails = $directory || $request->query('picker') === '1';
        if ($withDetails || $request->expectsJson()) {
            $result = ['pages' => $pages->getCollection()->map(function (SigilPage $page) use ($withDetails, $directory): array {
                $item = ['key' => $page->key, 'title' => $page->activityTitle()];
                if ($withDetails) {
                    $item['documentTitle'] = $page->documentTitle();
                }
                if ($directory) {
                    $item['named'] = $page->workspace_name !== null;
                    $item['updatedAt'] = $page->updated_at->toAtomString();
                    $item['updatedLabel'] = $page->updated_at->format('Y-m-d H:i T');
                }

                return $item;
            })];
            if ($withDetails) {
                $result['hasMore'] = $pages->hasMorePages();
            }

            return response()->json($result)->header('Vary', 'Accept')->header('Cache-Control', 'private, no-store');
        }

        return response()->view('activities', ['pages' => $pages, 'query' => $query])->header('Vary', 'Accept');
    }

    public function show(Request $request, string $key): JsonResponse|Response
    {
        $page = SigilPage::query()
            ->where('user_id', $request->user()->getAuthIdentifier())
            ->where('key', $key)
            ->first(['revision', 'doc', 'workspace_name']);

        if ($page === null) {
            return response()->noContent(404);
        }

        $result = ['revision' => $page->revision, 'doc' => $page->doc];
        if ($page->workspace_name !== null) {
            $result['workspaceName'] = $page->workspace_name;
        }

        return response()->json($result);
    }

    public function upsert(Request $request, string $key, SigilDocumentValidator $validator): JsonResponse
    {
        $limit = (int) config('sigil.document.max_bytes', 1048576);
        $payload = $this->documentPayload($request, $limit + strlen('{"baseRevision":2147483646,"doc":}'));
        if (array_diff(array_keys(get_object_vars($payload)), ['baseRevision', 'doc']) !== []
            || ! isset($payload->baseRevision, $payload->doc)
            || ! is_int($payload->baseRevision)
            || $payload->baseRevision < 0
            || $payload->baseRevision >= 2147483647
            || ! $payload->doc instanceof stdClass) {
            throw ValidationException::withMessages(['doc' => '需要有效的 baseRevision 與文件物件。']);
        }

        $bodyBytes = strlen($request->getContent());
        $envelopeBytes = $payload->baseRevision > 0 ? strlen('{"baseRevision":'.$payload->baseRevision.',"doc":}') : 0;
        abort_if($bodyBytes > $limit + $envelopeBytes, 413, self::TOO_LARGE);
        $docBytes = $validator->validate($payload->doc);
        // Above the normal request limit, only compact updates get space for their revision envelope.
        abort_if($bodyBytes > $limit && $bodyBytes !== $docBytes + $envelopeBytes, 413, self::TOO_LARGE);
        $owner = $request->user()->getAuthIdentifier();

        if ($payload->baseRevision === 0) {
            try {
                SigilPage::query()->create([
                    'user_id' => $owner,
                    'key' => $key,
                    'revision' => 1,
                    'doc' => $payload->doc,
                ]);
            } catch (UniqueConstraintViolationException $error) {
                // Only the page identity collision is a retryable revision conflict.
                if (! $this->isPageUniqueConflict($error, 'key')) {
                    throw $error;
                }

                return $this->conflict();
            }

            return response()->json(['revision' => 1], 201);
        }

        // One conditional UPDATE closes the check/write race; query updates bypass model casts.
        $updated = SigilPage::query()
            ->where('user_id', $owner)
            ->where('key', $key)
            ->where('revision', $payload->baseRevision)
            ->update([
                ...ActivitySearch::documentColumns($payload->doc, $key),
                'doc' => json_encode($payload->doc, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
                'revision' => $payload->baseRevision + 1,
                'updated_at' => now(),
            ]);

        if ($updated !== 1) {
            return $this->conflict();
        }

        return response()->json(['revision' => $payload->baseRevision + 1]);
    }

    public function rename(Request $request, string $key): JsonResponse
    {
        $payload = $this->documentPayload($request, 4096);
        if (! property_exists($payload, 'name') || ! property_exists($payload, 'baseName')
            || array_diff(array_keys(get_object_vars($payload)), ['name', 'baseName']) !== []) {
            throw ValidationException::withMessages(['name' => '需要目前名稱與新名稱。']);
        }
        $name = $payload->name === null ? null : $this->workspaceName($payload->name);
        $base = $payload->baseName === null ? null : $this->workspaceName($payload->baseName, 'baseName');
        $page = DB::table('sigil_pages')->where('user_id', $request->user()->getAuthIdentifier())->where('key', $key);

        try {
            return DB::transaction(function () use ($page, $key, $name, $base): JsonResponse {
                if ($base !== $name) {
                    // Renaming is independent of document revisions and the last content save time.
                    (clone $page)->where('workspace_name', $base)->update([
                        'workspace_name' => $name,
                        'search_identity' => ActivitySearch::identity($key, $name),
                    ]);
                }
                $current = $page->first(['workspace_name', 'document_title']);
                abort_if($current === null, 404);
                $state = ['workspaceName' => $current->workspace_name, 'documentTitle' => $current->document_title];
                if ($current->workspace_name !== $name) {
                    return response()->json(['code' => 'rename_conflict', ...$state], 409);
                }

                return response()->json($state);
            });
        } catch (UniqueConstraintViolationException $error) {
            if (! $this->isPageUniqueConflict($error, 'workspace_name')) {
                throw $error;
            }

            return response()->json(['code' => 'rename_name_taken'], 409);
        }
    }

    public function copy(Request $request, string $key, string $requestId, SigilDocumentValidator $validator): JsonResponse
    {
        return $this->createNamedPage($request, $requestId, $validator, $key);
    }

    public function restore(Request $request, string $requestId, SigilDocumentValidator $validator): JsonResponse
    {
        return $this->createNamedPage($request, $requestId, $validator);
    }

    private function createNamedPage(Request $request, string $requestId, SigilDocumentValidator $validator, ?string $sourceKey = null): JsonResponse
    {
        $owner = $request->user()->getAuthIdentifier();
        $owned = SigilPage::query()->where('user_id', $owner);
        if ($sourceKey !== null) {
            abort_unless((clone $owned)->where('key', $sourceKey)->exists(), 404);
        }
        $limit = (int) config('sigil.document.max_bytes', 1048576);
        $payload = $this->documentPayload($request, $sourceKey === null ? $limit + 1024 : $limit);
        if (array_diff(array_keys(get_object_vars($payload)), ['name', 'doc']) !== []
            || ! is_string($payload->name ?? null) || ! ($payload->doc ?? null) instanceof stdClass) {
            throw ValidationException::withMessages(['doc' => '需要活動名稱與文件物件。']);
        }
        $name = $this->workspaceName($payload->name);
        $validator->validate($payload->doc);
        $operation = $sourceKey === null ? 'restore' : 'copy';
        $key = $operation.'-'.strtolower($requestId);
        // The creation receipt survives later edits to the new page.
        $digest = hash('sha256', json_encode([$sourceKey, $name, $payload->doc], JSON_THROW_ON_ERROR));
        try {
            SigilPage::query()->create([
                'user_id' => $owner, 'key' => $key, 'workspace_name' => $name,
                'copy_digest' => $digest, 'revision' => 1, 'doc' => $payload->doc,
            ]);
        } catch (UniqueConstraintViolationException $error) {
            $nameTaken = $this->isPageUniqueConflict($error, 'workspace_name');
            if (! $nameTaken && ! $this->isPageUniqueConflict($error, 'key')) {
                throw $error;
            }
            $existing = (clone $owned)->where('key', $key)->first(['copy_digest']);
            if ($existing !== null) {
                return $existing->copy_digest === $digest
                    ? response()->json(['key' => $key])
                    : response()->json(['code' => $operation.'_request_conflict'], 409);
            }

            return response()->json(['code' => $operation.($nameTaken ? '_name_taken' : '_request_conflict')], 409);
        }

        return response()->json(['key' => $key], 201);
    }

    private function workspaceName(mixed $value, string $field = 'name'): string
    {
        if (! is_string($value)) {
            throw ValidationException::withMessages([$field => '活動名稱須為文字。']);
        }
        // Match String.trim() before normalizing the workspace name in both hosts.
        $space = '[\p{Zs}\x09-\x0d\x{2028}\x{2029}\x{feff}]';
        $trimmed = preg_replace('/\A'.$space.'++|(?<!'.$space.')'.$space.'++\z/u', '', $value);
        $name = $trimmed === null ? false : Normalizer::normalize($trimmed);
        if ($name === false || $name === '' || preg_match('/\p{Cc}/u', $name)
            || strlen(mb_convert_encoding($name, 'UTF-16LE', 'UTF-8')) > 160) {
            throw ValidationException::withMessages([$field => '請輸入 1 至 80 字的活動名稱。']);
        }
        return $name;
    }

    private function documentPayload(Request $request, int $maxRequestBytes): stdClass
    {
        abort_unless($request->isJson(), 415, 'A JSON document is required.');
        $raw = $request->getContent();
        abort_if(strlen($raw) > $maxRequestBytes, 413, self::TOO_LARGE);
        try {
            // JSON containers add levels beyond node depth; the validator bounds the tree itself.
            $payload = json_decode($raw, false, (int) config('sigil.document.max_depth', 32) * 2 + 8, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            throw ValidationException::withMessages(['doc' => '無效或巢狀過深的 JSON 文件。']);
        }
        if (! $payload instanceof stdClass) {
            throw ValidationException::withMessages(['doc' => '需要有效的文件物件。']);
        }
        return $payload;
    }

    private function conflict(): JsonResponse
    {
        return response()->json([
            'message' => '文件版本已變更，您的本機修改仍保留。請先備份，再決定是否重新載入。',
            'code' => 'revision_conflict',
        ], 409);
    }

    private function isPageUniqueConflict(UniqueConstraintViolationException $error, string $column): bool
    {
        $details = $error->errorInfo ?? [];
        $message = (string) ($details[2] ?? '');

        return DB::connection($error->getConnectionName())->getDriverName() === 'sqlite'
            && ($details[1] ?? null) === 19
            && $message === 'UNIQUE constraint failed: sigil_pages.user_id, sigil_pages.'.$column;
    }
}
