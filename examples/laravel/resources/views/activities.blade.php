<!DOCTYPE html>
<html lang="zh-Hant">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>我的活動頁 — Sigil</title>
    @vite(['resources/css/editor.css', 'resources/js/activity-directory.ts'])
  </head>
  <body>
    <main class="host-card host-directory">
      <header>
        <h1>我的活動頁</h1>
        <div class="host-actions">
          <a class="host-primary" href="{{ route('activities.new') }}">新增活動頁</a>
          <button id="restore-backup" type="button" aria-haspopup="dialog" hidden>從備份還原</button>
          <form method="post" action="{{ route('logout') }}">
            @csrf
            <button type="submit">登出</button>
          </form>
        </div>
      </header>
      <p id="restore-directory-status" role="status" hidden>
        <span></span>
        <a hidden>開啟活動</a>
      </p>
      <p id="directory-rename-status" role="status" hidden>
        <span></span>
        <a href="{{ request()->fullUrl() }}" hidden>重新整理搜尋結果</a>
      </p>
      <form class="host-directory-search" role="search" aria-label="活動頁清單" method="get" action="{{ route('activities') }}">
        <label for="activity-query">搜尋活動頁</label>
        <div>
          <input id="activity-query" name="q" type="search" maxlength="200" value="{{ $query }}"
            placeholder="名稱、頁面標題或代碼" enterkeyhint="search">
          <button type="submit">搜尋</button>
        </div>
      </form>
      @if ($query !== '')
        <div class="host-directory-filter">
          <p>{{ $pages->isEmpty() && $pages->currentPage() === 1 ? '找不到符合「'.$query.'」的活動頁。' : '「'.$query.'」的搜尋結果' }}</p>
          <a href="{{ route('activities') }}">清除搜尋</a>
        </div>
      @endif
      <p class="host-empty" @unless ($pages->isEmpty()) hidden @endunless>
        @if ($pages->currentPage() > 1)
          這一頁已經沒有活動。可回到上一頁繼續查看。
        @elseif ($query === '')
          目前沒有活動頁。新增後即可在這裡找到已儲存的頁面。
        @else
          可改用較短的名稱、頁面標題或活動代碼搜尋。
        @endif
      </p>
      <ul class="host-page-list" data-page="{{ $pages->currentPage() }}" @if ($pages->isEmpty()) hidden @endif>
        @foreach ($pages as $page)
          <li>
            <div class="host-page-identity">
              <a href="{{ route('editor', ['key' => $page->key]) }}"><span>{{ $page->activityTitle() }}</span></a>
              <small class="host-document-title" @if ($page->documentTitle() === $page->activityTitle()) hidden @endif>頁面標題 · <span>{{ $page->documentTitle() !== $page->activityTitle() ? $page->documentTitle() : '' }}</span></small>
            </div>
            <small>最後儲存 <time datetime="{{ $page->updated_at->toAtomString() }}">{{ $page->updated_at->format('Y-m-d H:i T') }}</time></small>
            <button id="rename-{{ $page->key }}" data-rename-key="{{ $page->key }}" @if ($page->workspace_name === null) data-inherits-title @endif
              type="button" aria-haspopup="dialog" aria-label="重新命名「{{ $page->activityTitle() }}」" hidden>改名</button>
          </li>
        @endforeach
      </ul>
      <nav aria-label="活動頁清單分頁" @unless ($pages->previousPageUrl() || $pages->hasMorePages()) hidden @endunless>
        @if ($pages->previousPageUrl())
          <a href="{{ $pages->previousPageUrl() }}">上一頁</a>
        @endif
        <span aria-current="page">第 {{ $pages->currentPage() }} 頁</span>
        <a rel="next" href="{{ $pages->url($pages->currentPage() + 1) }}" @unless ($pages->hasMorePages()) hidden @endunless>下一頁</a>
      </nav>
    </main>
    <dialog id="restore-dialog" class="host-copy-dialog host-restore-dialog" aria-labelledby="restore-title"
      data-max-bytes="{{ config('sigil.document.max_bytes') }}">
      <form novalidate>
        <h2 id="restore-title">從備份還原</h2>
        <div id="restore-fields" class="host-copy-fields">
          <p id="restore-help">選取從編輯器下載的 JSON 備份，確認內容後建立一份獨立活動。</p>
          <label for="restore-file">備份檔案</label>
          <div id="restore-drop" class="host-restore-file">
            <div class="host-restore-picker">
              <span aria-hidden="true">選擇備份檔</span>
              <span id="restore-filename">尚未選取檔案</span>
              <input id="restore-file" type="file" accept=".json,application/json" aria-describedby="restore-help restore-status">
            </div>
            <p id="restore-drop-help">也可將檔案拖放到這裡。</p>
          </div>
          <div id="restore-details" class="host-copy-fields" hidden>
            <section aria-labelledby="restore-preview-title" class="host-restore-preview">
              <h3 id="restore-preview-title">備份內容</h3>
              <strong id="restore-document-title"></strong>
              <p id="restore-counts"></p>
              <ul id="restore-headings" aria-label="備份中的章節" hidden></ul>
            </section>
            <p id="restore-media-note" hidden>圖片沿用備份中的網址，原素材須可讀取。</p>
            <label for="restore-name">新活動名稱</label>
            <input id="restore-name" type="text" autocomplete="off" required aria-describedby="restore-status">
          </div>
        </div>
        <p id="restore-status" role="status" aria-live="polite" aria-atomic="true"></p>
        <a id="restore-reload" href="{{ route('activities') }}" hidden>重新開啟活動清單</a>
        <footer>
          <button id="restore-dismiss" type="button">取消</button>
          <a id="restore-return" href="{{ route('activities') }}" hidden>返回清單</a>
          <button id="restore-submit" class="host-copy-primary" type="submit" disabled>建立新活動</button>
          <a id="restore-open" class="host-copy-primary" hidden>開啟活動</a>
        </footer>
      </form>
    </dialog>
    @include('activity-rename-dialog')
  </body>
</html>
