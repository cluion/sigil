<dialog id="activity-rename-dialog" class="host-copy-dialog" aria-labelledby="activity-rename-title">
  <form novalidate>
    <h2 id="activity-rename-title">重新命名活動</h2>
    <div class="host-rename-heading">
      <small>頁面標題</small>
      <span id="activity-rename-heading-text"></span>
    </div>
    <div class="host-copy-fields">
      <label for="activity-rename-name">工作區名稱</label>
      <input id="activity-rename-name" name="name" type="text" required autocomplete="off" aria-describedby="activity-rename-help activity-rename-status">
      <p id="activity-rename-help">這個名稱會顯示在活動清單與編輯器頁首。</p>
      <button type="button" data-rename-inherit hidden>沿用頁面標題</button>
    </div>
    <p id="activity-rename-status" role="status" aria-live="polite" aria-atomic="true"></p>
    <footer>
      <button type="button" data-rename-cancel>取消</button>
      <button type="submit" class="host-copy-primary">儲存名稱</button>
    </footer>
  </form>
</dialog>
