<dialog id="activity-copy-dialog" class="host-copy-dialog" aria-labelledby="activity-copy-title">
  <form novalidate>
    <h2 id="activity-copy-title">另存副本</h2>
    <div class="host-copy-fields">
      <p id="activity-copy-help">副本包含目前的編輯內容。名稱用於辨認草稿，活動頁上的標題會保留。</p>
      <label for="activity-copy-name">副本名稱</label>
      <input id="activity-copy-name" name="name" type="text" required autocomplete="off" aria-describedby="activity-copy-help activity-copy-status">
    </div>
    <p id="activity-copy-status" role="status" aria-live="polite"></p>
    <footer>
      <button data-copy-close type="button">取消</button>
      <button class="host-copy-primary" type="submit">儲存副本</button>
      <a class="host-copy-primary" target="_blank" rel="noopener" hidden>開啟副本（新分頁）</a>
    </footer>
  </form>
</dialog>
