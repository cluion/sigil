# `@cluion/sigil-ui`

畫布與面板：`createCanvas`、`createBlocksPanel`、`createLayersPanel`、`createPropsPanel`、`createInspector`、`openContextMenu`。

```bash
pnpm add @cluion/sigil-ui
```

產品殼：`@cluion/sigil-app`。

`createCanvas()` 的 `setDevice()`／`subscribeDevice()` 可同步 Desktop、Tablet、Mobile 預覽與面板；`createPropsPanel()`、`createInspector()` 的 handle 提供 `setDevice()`，用來編輯對應 breakpoint 覆寫。

`createCanvas()` 與 `createLayersPanel()` 可透過 `onContextMenu` 回報命中節點與游標座標。`openContextMenu()` 提供 viewport 邊界定位、亮暗色主題、方向鍵焦點操作與 Esc 關閉。

自訂預覽工具列可在預覽模式呼叫 `canvas.setPreviewPicking(true)`，讓作者從頁面上挑選元件。以 `onPreviewPickingChange(active)` 同步按鈕狀態，並在 `onPreviewPick(nodeId)` 將焦點移入該元件的設定。此時畫布已回到編輯模式，engine 已選取該元件。按 Esc 或呼叫 `canvas.setPreviewPicking(false)` 可取消挑選並繼續預覽。

`createCanvas(engine, canvasHost, { selectionToolbarContainer: actionsHost })` 可將元件操作放在宿主配置的專用區域，例如畫布下方。選取元件捲出畫布時，作者可按「在畫布定位」返回。省略此選項時，工具列會浮動於畫布內。

自組面板可用 `createLayersPanel(engine, container, { searchable: true })` 開啟圖層搜尋。選擇結果會展開對應分支並觸發 `onActivate(id)`。`createApp()` 和 `createEditor()` 預設提供搜尋欄。

在畫布編輯純文字時，可反白一段文字並按 Ctrl+K（macOS 為 ⌘K）加入連結。設定 `selectionToolbarContainer` 的宿主也會在編輯工具列看到「加入連結」。作者可輸入網址，或按「選擇頁內區段」依標題與區段名稱挑選目的地。套用後選取新連結，可繼續修改網址或連結文字。

選取文字連結後，從「編輯連結」按「移除連結，保留文字」，即可留下原文與行內格式。復原一次會恢復原網址與開啟方式。

反白畫布中的原生文字後，可按 Ctrl+B／Ctrl+I（macOS 使用 ⌘），或在編輯工具列切換「粗體」與「斜體」。選取範圍會保留，兩種格式可獨立套用或解除。每次格式變更可復原或重做，匯出會保留語意標記。

「元件類型」可單獨使用，也可搭配關鍵字。結果列顯示元件名稱、類型和所在路徑，同名連結可透過目的地辨認。選單顯示每種類型的命中總數，結果每次載入 30 筆。

同名同類的結果可透過前方的章節標題辨認，例如「上午梯次」與「下午梯次」下各自的「預約名額」。可用「下午梯次 預約名額」縮小搜尋範圍。子容器繼承外層章節，其內部標題只適用於該容器。

自組編輯器可設定 `onPreviewLayer: canvas.previewLayer`，讓畫布跟隨搜尋結果的鍵盤焦點，直到作者按 Enter 確認或離開結果。Studio 與 SDK 已接好這個回呼。

自訂選圖按鈕可呼叫 `openMediaPicker({ pageImages: () => collectPageImages(engine.getTree()), onPick, onClose })`，讓作者依圖層名稱、替代文字或檔名重用本頁圖片。`onPick(item)` 可取用原始的 `item.url`。提供 `assets` 可加入宿主素材庫，有自訂富文字時將對應的 resolver 傳給 `collectPageImages` 的第二個參數。

若選圖器用於插入新圖片，可傳入 `onInsertUrl(url, alt)` 開啟「圖片網址」。使用者主動預覽且圖片載入成功後，才可確認插入。宿主可提供 `acceptsImageAttribute(name, value)` 檢查表單中的 `src` 和 `alt` 是否能保存。

傳入 `headingOutline: true` 可加入「標題大綱」，讓作者依 H1–H6 或標題文字找到章節並選取元件。`createApp()` 和 `createEditor()` 預設啟用。面板隱藏後，大綱會等到再次開啟才更新。

自訂匯出介面可用 `createPageLinksPanel(snapshot.root, { i18n, richText, onEdit })`。將 `handle.el` 加到對話框，使用者首次展開時才整理這份快照中的連結。`onEdit(id)` 收到連結的元件 ID；若文件仍可編輯，先用 `handle.hasSource(engine.getTree(), id)` 確認來源還在，再選取該元件。省略 `onEdit` 可顯示唯讀清單。切換語系時呼叫 `handle.refreshLocale()`，關閉時呼叫 `handle.destroy()`。

若宿主會從搜尋結果切換到另一個面板，可用 `preserveSearchOnActivate: () => true` 保留查詢與已載入的結果數。宿主隱藏圖層時呼叫 `handle.setSearchVisible(false)` 可暫停搜尋更新，再次顯示時呼叫 `handle.setSearchVisible(true)` 即會補上隱藏期間的變更。

`createBlocksPanel()` 可搜尋並釘選區塊與自訂範本。同源的面板預設共用釘選偏好。宿主可用 `blockPinStorageKey` 依帳號或工作區分開保存，或傳入 `false` 讓釘選只保留到該面板卸載。

首次插入後，使用者可點「最近插入」或用鍵盤從這個按鈕按 ↓，再次使用最近 8 種區塊與範本。最近紀錄預設跟隨釘選的命名空間。可用 `blockRecentStorageKey` 單獨指定範圍，或設為 `false` 讓紀錄只保留在目前面板。

區塊有 `preview: () => ComponentNode` 時，名稱旁會出現預覽按鈕。作者可先比較桌面與手機的版面，再插入。獨立區塊庫可傳入 `previewMount`，讓視窗使用整個編輯器的寬度。

自組畫布可透過 `CanvasOptions.onInsertAt(id, trigger, position)` 啟用元件邊緣的「＋」。顯示區塊庫後，將位置傳給 `panel.beginInsertAt?.(id, onFinish, position)`，作者即可在指定位置搜尋並插入區塊。[區塊插入 API](../../docs/guide/public-api.md#指定區塊插入位置)

呼叫 `openSaveTemplateDialog({ mount, engine, library, onReveal })` 可將選取元件與子元件一起存入宿主的範本庫。使用者選「在區塊庫查看」時，可在 `onReveal(id)` 內顯示面板，再呼叫 `panel.revealBlock?.('template:' + id)` 聚焦新範本。[範本 API 與重試行為](../../docs/guide/public-api.md#儲存與定位元件範本)

`createSelectionPath(engine, container, { onActivate })` 顯示目前元件的上層路徑。元件名稱、HTML 的 `aria-label` 與 `id` 都可用來辨識匯入的區段。點擊上層會先選取該元件，再呼叫 `onActivate(id)`，宿主可在此呼叫 `canvas.revealSelection?.()`。用 `setCompact(true)` 可在窄版介面以單一按鈕開啟完整路徑。`setVisible(false)` 會收起路徑及其選擇視窗。

在自訂工具列上可用 `canvas.canMoveSelection?.()` 切換「移動元件」按鈕的可用狀態。呼叫 `canvas.moveSelection?.(button)` 後，使用者可選擇新容器與插入位置，取消時焦點會回到該按鈕。 也可用 `canvas.copySelectionTo?.(button)` 直接選位置建立副本，並透過 `onComponentCopied(copyId, sourceId)` 取得結果。

`createCanvas()` 的 `richText` 可注入 `RichTextAdapter`；PropsPanel／Inspector 接受同一 resolver 並只顯示唯讀摘要。高階 App／Editor 的安全接線見 [富文字指南](../../docs/guide/rich-text.md)。

## License

MIT
