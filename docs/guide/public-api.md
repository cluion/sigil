# 公開 API 與相容性契約

本頁界定 Sigil 朝 `1.0` 穩定版收斂的公開契約。**目前工作區的 7 個套件版本仍為 `0.20.0`，含尚未發布的變更；本頁不代表 `1.0` 已發布，也不代表 npm 上既有 `0.20.0` 已具備以下全部行為。** 保存 API 的破壞性調整已記錄為未發布的 minor changeset，遷移方式見[文件保存](/guide/persistence)。

## 合法套件入口

以下 7 個套件的根入口均提供 ESM 與 TypeScript 宣告，App 另提供 CSS 入口。套件目前宣告 Node.js `>=24`，沒有 CommonJS `require` 入口；瀏覽器能力與實際驗證範圍另見[瀏覽器支援](/guide/browser-support)。

| 入口                           | 公開用途                                                                                                          |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `@cluion/sigil-app`            | 完整產品殼層：`createApp`、`AppOptions`、`SigilApp`，以及匯出的命令、hooks、rich-text 型別                        |
| `@cluion/sigil`                | 輕量編輯器 SDK：`createEditor`、`EditorOptions`、`SigilEditor`，以及匯出的命令、hooks、rich-text 型別             |
| `@cluion/sigil-core`           | 文件模型、engine、renderer、HTML policy、序列化、hydration、signals、i18n、命令、hooks、保存協調器與 adapter 型別 |
| `@cluion/sigil-ui`             | Canvas、Inspector、圖層、區塊、表單、素材、模板庫、主題、選單、拖曳與對齊等組件、工具及其型別                     |
| `@cluion/sigil-blocks`         | 區塊工廠、定義、基本與行銷區塊、模板轉區塊工具                                                                    |
| `@cluion/sigil-shortcode`      | Shortcode 定義、registry、resolver、render／bind context 與型別                                                   |
| `@cluion/sigil-store-json`     | `JsonProjectStore`、`MemoryAssetStore`、`MemoryTemplateStore`、`JsonTemplateStore`                                |
| `@cluion/sigil-app/tokens.css` | 產品殼層樣式及 `--sigil-*` 設計 token；由支援 CSS 的建置工具載入                                                  |

這張表是用途分類，並非縮減公開 API 的白名單。**從上述套件根入口實際匯出的所有值與型別都是公開 API**，包括 `runBeforeSave`、`runAfterSave`、`createProjectPersistence`、tree helpers、DnD、alignment 與 template-library 等低階工具。既有 re-export 也受相容性政策約束，不能因未列在快速入門就改稱 internal。

目前完整名稱清單存於 repository 的 `tests/public-api/exports.json`，由消費端契約檢查與實際 `dist` 宣告、ESM exports 比對。`packages/*/src/index.ts` 及 `package.json#exports` 是實作端的對照來源。

```ts
import { createApp } from '@cluion/sigil-app'
import type { ProjectStore, SigilDoc } from '@cluion/sigil-core'
import '@cluion/sigil-app/tokens.css'
```

`@cluion/sigil-core/src/...`、`@cluion/sigil-core/dist/...` 等未列入 export map 的深層路徑不是合法入口，即使檔案恰好存在於安裝目錄也不例外。CSS 入口實際位於套件的 `src/tokens.css`，不代表其餘 `src` 路徑可以匯入。

## 版本與棄用政策

`1.0` 起，公開入口、匯出名稱、型別與記載的行為遵守以下相容性政策：

| 變更                                                                                      | 版本原則                                                                           |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 保持契約的錯誤修正                                                                        | patch                                                                              |
| 相容的新 API、選用欄位或功能                                                              | minor；新增 union 成員等情況仍須評估消費端的窮舉檢查                               |
| 移除／更名入口或 export、收窄可接受輸入、改變回傳型別、同步改非同步、改變已承諾的保存語意 | major                                                                              |
| 廢棄既有 API                                                                              | 先標示 `@deprecated`，記錄 changeset、替代 API 與遷移方法；移除須在後續 major 發生 |

棄用本身不使 API 立即失效。公開 export 的新增或刪除都需要審查並同步更新契約清單，不能只重錄 baseline 來略過相容性判斷。UI 外觀修正仍需維持公開行為與可操作性，但不承諾每個像素不變。

目前仍在 `0.x`：已排定的 `toJSON()`／`save()` 調整會透過 minor 發布破壞性變更，須依 changeset 與遷移文件升級。這是進入 `1.0` 前的狀態，不延伸為 `1.x` 允許 minor 任意破壞 API。

## 文件格式與資料所有權

`SigilDoc.version` 與 `SCHEMA_VERSION` 目前均為 `1`。**資料格式版本與套件 SemVer 是不同的版本系統**；套件升到 `1.0` 不表示文件必須變成 `version: 2`。

```ts
const doc: SigilDoc = {
  version: 1,
  root: {
    id: 'root',
    type: 'section',
    attributes: {},
    style: {},
    children: [],
  },
  meta: { title: '活動頁', device: 'desktop' },
  stylesheets: [],
}
```

`root` 是 `ComponentNode`，其中 `id`、`type` 必填；整棵樹的 ID 須唯一。屬性與樣式是 map，`children`、`stylesheets` 是陣列。後端必須保留空 map `{}` 與空陣列 `[]` 的差別，並保留文件支援的 `meta`、`stylesheets`、responsive styles 與 shortcode props。`meta` 現有欄位為 `title`、`seoTitle`、`description`、`language`、`direction`、`device`、`updatedAt`；應用自訂 metadata 不應假設有任意頂層欄位的保留保證。

`engine.updateStylesheets(expected, next)` 會在樣式表仍是 `expected` 時，以一筆歷程套用 `next` 的規則與順序。`expected` 使用 `engine.toJSON().stylesheets` 的原參照。Studio 和 SDK 的宿主可用 `acceptsDocumentStylesheets(sheets)` 在編輯器預覽或套用前驗證完整草稿。文件載入及儲存仍由宿主依原有政策驗證。

`migrate(unknown)` 提供資料版本閘門，遇到過新版本或缺少 migration step 會拋錯。它目前沒有完整的結構驗證、HTML 清理或任意舊格式轉換能力，不能代替宿主的輸入驗證。schema 未來若改變，必須另外說明讀寫範圍與 migration 路徑。

資料所有權有明確區別：

- `app.toJSON()`／`editor.toJSON()` 回傳 detached snapshot；修改快照不會修改 engine，也不會觸發保存。
- `app.captureForSave()`／`editor.captureForSave()` 先提交當下的畫布文字，再回傳可寫入其他目的地的獨立快照。來源文件會保留自己的儲存狀態與復原紀錄，組字尚未完成時會拋錯。[保存契約](./persistence.md)
- `engine.getTree()` 與 `engine.toJSON()` 會共享內部樹或其他巢狀資料的參考。請視為唯讀，透過 engine 方法修改文件；需要可修改副本時自行 `structuredClone()`。
- 傳入 engine 的文件、tree helper 或記憶體 store 所持有的物件，也不應假設全部都會深拷貝。繞過 engine 直接改物件會破壞 history、訂閱與 dirty 判斷的前提。

要修改已存在的普通文字標籤，可呼叫 `engine.update(id, { tagName: 'h3' })`。訂閱者可由 `update` patch 的 `tagName` 取得新標籤。原生 renderer 會保留相同節點 ID 與子元件；持有舊 DOM 元素的宿主應使用節點 ID 重新取得該元素。如果變更涉及 shortcode 宿主等需重新掛載的結構，訂閱者會收到 `replace` patch。

自訂畫布工具列可用 `resolveComponentStructure(findComponentPath(engine.getTree(), id))` 取得選取元件的操作範圍。對於已指定手機圖的圖片，`node` 可包含整個 `<picture>` 及專用圖片連結，`parent` 為其直接父層。執行移動等修改前請檢查 `locked` 與父容器的限制。結果為 `null` 表示應改選外層容器，例如手寫 `<picture>` 中的圖源。要在複製後繼續編輯同一張圖，可對完整副本呼叫 `selectionIn(copy)`，再選取回傳的元件 ID。

### 在自訂工作區搜尋指令

Studio 和嵌入版可呼叫 `runCommand('command-palette')`。自組介面可從 `@cluion/sigil-ui` 匯入 `openCommandPalette({ mount, i18n, trigger, getCommands, run })`。在 `getCommands()` 傳回目前可用的 `{ id, label, keywords?, shortcut?, disabled? }` 清單。`keywords` 可放入其他語言的名稱，`shortcut` 是顯示給使用者的快捷鍵。

傳入 `approximateSearch: true` 可搜尋英文單字首字母的組合，或找出有單一字母拼寫差異的指令。Studio 與嵌入版預設開啟。

面板執行前會重新讀取清單。使用者確認後，焦點先回到開啟位置，再呼叫 `run(id)`，下一個工具可以直接接手焦點。宿主可在選取或權限改變時呼叫回傳 handle 的 `refresh()`，卸載時呼叫 `close()`。

`createApp()` 與 `createEditor()` 接受 `commandPaletteStorageKey?: string | false`。傳入帳號或工作區的本機儲存範圍，可在同一瀏覽器重開時保留最近使用、固定指令、自訂快捷鍵與手動儲存的搜尋。省略時沿用宿主提供的 `blockPinStorageKey`。兩個選項皆省略，或解析後的值為 `false` 時，這些設定會保留在目前編輯器。

Studio 與 SDK 的「最近搜尋」會在同一編輯器工作階段保留查詢、範圍與選取結果。自組介面可建立一個 `createCommandSearchHistory()`，每次開啟 `openCommandPalette()` 時透過 `searchHistory` 傳入同一個實例。

宿主自訂指令可用 `CommandDefinition.paletteCategory` 指定用途，自組指令面板則可在 `CommandPaletteItem` 設定 `category`。支援 `insert`、`content`、`style`、`canvas`、`page`、`workspace` 和 `other`。

自訂指令可提供 `CommandDefinition.paletteUnavailableReason`。當 `when` 回傳 `false`，指令面板會在關鍵字相符時顯示這段操作提示。可傳入已翻譯的字串，或以 `CommandContext` 回傳依情境而異的提示。自組指令面板可在停用的 `CommandPaletteItem` 設定 `unavailableReason`。

`selectionPinStorageKey?: string | false` 用於「最近選取」中的固定元件。請傳入同一份文件可重複取得的值，必要時納入帳號與頁面識別，讓使用同一範本的不同頁面也能各自保存。省略或設為 `false` 時，固定項目只保留在目前編輯器。固定元件的識別和順序保存在本機偏好中。

Studio 和 SDK 的閱讀書籤也採用這個文件範圍，並使用獨立的本機儲存項目。經由 `createCanvas()` 自組畫布時，可傳入 `readingBookmarkStorageKey` 啟用本機保留。書籤儲存元件識別、頁面位置與順序，省略儲存範圍或傳入 `false` 則只保留在當次編輯器。

圖層的「常用搜尋」也沿用 `selectionPinStorageKey`，以獨立的本機項目保存關鍵字、元件類型、圖層狀態、容器 ID 和自訂名稱。直接使用 `createLayersPanel()` 可傳入 `searchStorageKey`。省略或設為 `false` 時，常用搜尋會保留到編輯器卸載。

自組介面可用 `createCommandRecents(window, key, onChange)`，將回傳的 `ids` 傳給面板的 `getRecentCommands`，並在指令成功後呼叫 `record(id)`。要提供固定指令，將 `createCommandPins(window, key, onChange)` 的回傳值傳給 `commandPins`。可在 `onChange` 呼叫面板的 `refresh()`，以同步同一範圍內其他編輯器的偏好。卸載時呼叫 `destroy()`。

### 尋找與取代頁面文字

Studio 與嵌入版都支援 `runCommand('find-replace')`。自組介面可使用 `@cluion/sigil-ui` 的 `openPageTextDialog({ mount, engine, device, richText, onReveal })`。傳入目前的裝置和富文字 resolver，搜尋結果便會遵循相同的元件範圍。選「跳到畫布」時，視窗會關閉並將目標元件 ID 傳給 `onReveal`。

若要從結果直接編輯，將畫布的 `canEditTextMatch` 與 `editTextMatch` 分別傳給對話框的 `canEditMatch` 與 `onEditMatch`。兩者都接收 `PageTextMatch`，其中 `start` 和 `end` 是原始 `content` 的 UTF-16 起訖位置，`end` 不包含在範圍內。`onEditMatch` 會在視窗暫時解除模態後執行，成功選取指定文字時回傳 `true`。若內容已變更而無法編輯，回傳 `false` 可讓作者留在搜尋結果。

要提供「返回搜尋結果」，請加上 `onResume(point)`，並在回呼中對同一份文件重新呼叫 `openPageTextDialog({ ...options, resume: point })`。`point` 的型別是 `PageTextResumePoint`。對話框會重新搜尋目前內容並恢復清單位置。若自訂 `onEditMatch(match, backToResults)`，請在作者選擇返回、且文字成功套用後呼叫 `backToResults?.()`。若格式操作將選取文字拆成新元件，可傳入該元件 ID，讓清單定位到實際編輯的文字。

`createEngine().updateTextContents(updates)` 接受以元件 ID 為鍵、完整新文字為值的 `ReadonlyMap<string, string>`。批次修改建立一筆歷程，略過鎖定分支、shortcode 及內建富文字。由宿主自訂的富文字 resolver 與裝置可見性由搜尋端處理。訂閱者會收到一個 `tree` 事件。若畫布仍顯示 `textChanges.from`，可套用 `textChanges.patches` 保留現有 DOM。其他時候可使用事件內的完整文件樹。自訂 `Engine` 可繼續以 `batch` 與 `update` 支援對話框。

內建引擎提供 `updateStyles(updates, device)`。以元件 ID 為鍵、CSS 宣告為值傳入 `ReadonlyMap<string, Style>`，可一次修改多個元件在指定裝置的樣式，回傳實際變更的元件數。宣告依傳入順序套用，鎖定分支會略過。單獨呼叫會將有變更的整批操作記為一步。訂閱者可在目前畫面仍對應 `styleChanges.from` 時套用 `styleChanges.patches`。在自訂 `Engine` 上此方法為選用，樣式面板也支援既有的 `batch` 與 `update`。

Studio 與嵌入版的批次樣式面板內建「預覽變更」。如果自行組合 UI，可以在 `createInspector()` 或 `createPropsPanel()` 的選項傳入 `canvasFrame: canvas.iframe`，使用同一個引擎的畫布建立唯讀預覽。預覽採用與裝置比較相同的內容呈現方式。互動式嵌入內容會以靜態替代畫面顯示。

`createApp()`、`createEditor()`、`createInspector()` 與 `createPropsPanel()` 都支援 `stylePresetStorageKey?: string | false`。傳入相同字串的編輯器可在同一來源、同一瀏覽器共用命名樣式預設。多帳號宿主可為各帳號或工作區提供不同字串。`createApp()` 與 `createEditor()` 預設沿用 `blockPinStorageKey`；兩者均未指定時使用網站預設範圍。傳入 `false` 只保留到該編輯器卸載。預設儲存在 IndexedDB；頁面文件和匯出 HTML 只包含編輯者實際套用的樣式。

`createApp()` 與 `createEditor()` 支援 `colorPinStorageKey?: string | false`。指定儲存範圍可讓同一來源、同一瀏覽器的編輯器共用釘選色彩。未指定時沿用 `blockPinStorageKey`。傳入 `false` 或省略兩個選項時，色彩只保留在該編輯器。自組介面可將 `createColorPins(window, scope)` 的同一個回傳值傳給 `createCanvas()` 和設定面板的 `colorPins` 選項。

### 讀取或跳至編輯歷程

`createEngine()`、`createApp().engine` 與 `createEditor().engine` 提供 `getHistory()` 和 `goToHistory(id)`。前者回傳 `{ entries, currentId }`。每筆資料含有 `id`、`kind`、`target`，部分文字修改另有簡短的 `detail`。第一筆代表本次開啟文件時的狀態。

使用該次歷程的 ID 呼叫 `goToHistory(id)`，可在一次文件更新內還原多步，成功時回傳 `true`。若 ID 已在目前位置或已被後續修改取代，則回傳 `false`。歷程屬於單一引擎執行個體，保存及匯出沿用目前選定的文件。Studio 與嵌入版的 `runCommand('edit-history')` 均可開啟歷程視窗。

`getHistoryDocument?.(id)` 可唯讀取得仍保留的歷程文件，包括當時的元件樹和頁面中繼資料。元件樹與樣式表可能共享內部參考。已被後續修改取代的 ID 會回傳 `undefined`。

從 `@cluion/sigil-core` 匯入 `comparePageDocuments(before, after, { stylesOnly: true })` 可比對兩份文件的 CSS 類別、基礎與裝置樣式、宣告順序和文件樣式表。元件樣式以兩份文件皆存在的元件為範圍。回傳值與完整文件比較使用相同的 `PageChange` 結構。

宿主若保留 `engine` 參考，卸載編輯器介面後仍可在該引擎逐步復原、重做或登記新的訂閱。重新建立編輯器會開啟獨立的歷程。

使用內建保存流程時，`createProjectPersistence().getSavedHistoryId()` 可讀取最後一次成功寫入所對應的編輯步驟。送出後繼續打字仍會保留該步驟。若宿主自行處理保存，可在擷取文件時呼叫 `engine.checkpointHistory()` 取得 ID 並結束本組連續輸入；在進行中的 `batch` 內會回傳 `undefined`。標記對應送出時的編輯狀態，宿主的 `beforeSave` 仍可轉換實際寫入的文件。

### 編輯現有元件的頁內錨點

要查詢或重新命名現有元件的 HTML ID，可從 `@cluion/sigil-core` 匯入 `getHtmlAnchorInfo(root, nodeId)` 與 `renameHtmlAnchor(engine, nodeId, name)`。前者提供名稱、可複製的網址片段、結構化參照的數目、重複與鎖定狀態。後者以單一復原步驟更新 HTML ID、同頁連結及相關 HTML／ARIA 屬性。空字串可移除沒有參照的錨點。名稱衝突或需更動鎖定元件時，回傳 `{ ok: false, reason }`。

`listHtmlAnchorReferences(root, nodeId)` 會回傳同一個錨點的資訊與 `references`。每筆記錄提供來源元件 `nodeId`、原始屬性名稱 `attribute` 與完整 `value`。每個參照屬性算一筆；若 HTML ID 重複，清單會標示 `duplicate`。搜尋範圍為文件模型中明確宣告的同頁片段與 HTML／ARIA 識別碼參照。

Studio 和嵌入版可在選取具有 HTML ID 的元件後執行 `runCommand('show-anchor-references')`。自訂宿主可從 `@cluion/sigil-ui` 匯入 `canInspectAnchorReferences(root, nodeId)` 及 `openAnchorReferencesDialog({ mount, engine, nodeId, device, onReveal })`。作者選擇某筆來源後，`onReveal(sourceId, device)` 可用來選取元件及切換到對應的畫布裝置。回呼的第三個參數為 `AnchorReferencesResume`。再次開啟時傳入 `resume`，即可沿用搜尋、類型及結果位置。

`@cluion/sigil-blocks` 提供 `blockDataTable({ caption, headers, rows })`。每個欄名都是非空字串，每列的儲存格數與欄數一致。預設區塊庫的識別字是 `data-table`。Studio 與 SDK 可從任一表格儲存格執行 `runCommand('edit-data-table')`。宿主可在 `validateDataTableDocument(doc)` 檢查候選文件，回傳一段給作者的提示即可保留草稿並阻止套用。

自組介面可從 `@cluion/sigil-ui` 匯入 `canEditDataTable(root, selectedId, { richText })` 和 `openDataTableDialog({ mount, engine, nodeId, trigger, richText, validateDocument })`。編輯器支援一列欄標題、單一表身且各列等寬的原生純文字表格。合併儲存格、宿主管理的內容及鎖定資料會保留原貌。

自行掛載畫布 DOM 的宿主可從 `@cluion/sigil-core` 取得 `DATA_TABLE_READER_CSS` 加入樣式表，讓內建資料表格在水平捲動時保留標題與首欄。內建畫布與 HTML 匯出會自動提供這份樣式。

自組工具列可使用同一套件的 `createAnchorReferencesControl(options)`。將它的 `returnButton` 加入工具列，並用 `open(nodeId, trigger)` 檢視所選元件的參照，作者即可從來源返回原本的搜尋位置。進入預覽時呼叫 `clear()`，卸載時呼叫 `destroy()`。

Studio 與嵌入版的 `runCommand('copy-section-link')` 開啟目前選取元件的區段連結。宿主可以在建立編輯器時提供 `publicPageUrl`，例如 `https://example.org/workshop?day=1`。作者可複製完整的讀者網址或頁內片段。複製完整網址時會保留查詢參數並換成所選元件的片段。請提供讀者實際可開啟的 HTTP(S) 頁面；省略時只提供頁內片段。

`createApp` 和 `createEditor` 可另外傳入 `linkPages`。其 `PageLinkCatalog.list(signal)` 回傳 `{ title, url, sections? }` 頁面清單，支援同步或非同步來源。網址可為 HTTP(S) 或以單一 `/` 開頭的站內路徑，使用整頁網址。選用的 `sections` 提供已存在的 `{ anchor, title }`，其中 `anchor` 是原始 HTML ID。編輯器會保留查詢參數並編碼選中的錨點。關閉選擇器時會中止 `signal`。

宿主可在瀏覽器中使用 `@cluion/sigil-ui` 的 `collectLinkPageSections(savedDoc.root)` 從已儲存的文件取得 `sections`。它會讀取可連結的標題和區段、略過重複的 ID，並以原始錨點回傳結果。

`LinkPage` 可選擇實作 `loadPreview(signal)`，同步或非同步回傳該頁的 `SigilDoc` 快照。作者按「預覽」時才會呼叫，離開預覽時會中止 `signal`。回傳 `null` 代表目前沒有可用快照。編輯器會在唯讀畫布中使用快照，保留內嵌圖片，並以佔位顯示需另行載入的圖片。

有提供頁面編輯入口的宿主可在 `LinkPage` 實作 `openEditor({ snapshot, componentId, device, signal })`。作者從畫布連結的預覽按「開啟草稿編輯」才會呼叫，章節可唯一辨認時會提供 `componentId`。宿主可核對快照是否仍有效及儲存目前的修改，並在切換前檢查 `signal`。回傳 `true` 會關閉預覽，回傳 `false` 或錯誤訊息會留在預覽。

宿主可用 `createIncomingPageLinkFinder(targetDoc)` 從其他文件找出指向目標正式網址的原生連結。目標缺少正式網址時回傳 `undefined`。將每份來源的 `SigilDoc` 傳給回傳的函式，即可取得 `IncomingPageLink[]`，包含來源元件、錨點、裝置及判定狀態。根相對網址會依來源的正式網址解析，來源有自訂 `base` 時只比對完整 HTTP(S) 網址。

`@cluion/sigil-blocks` 的 `navigationBlockDef` 可加入區塊庫。也可用 `blockNavigation({ label, layout, items })` 建立原生導覽，其中 `label` 是導覽區的無障礙名稱，`layout` 可為 `horizontal` 或 `vertical`，每個 `items` 項目提供 `{ label, href, newTab? }`。匯出以原生 `nav`、清單與連結呈現，支援瀏覽器原生導航。

自組介面可從 `@cluion/sigil-ui` 匯入 `canShareSectionLink(root, nodeId, { richText, registry })` 來控制入口，並用 `openSectionLinkDialog({ mount, engine, nodeId, publicPageUrl, richText, registry, i18n, trigger, onClose })` 開啟視窗。`nodeId` 應為目前的選取項目。宿主卸載時可呼叫回傳物件的 `close()`。

宿主使用 `engine.update()` 時，可用 `{ removeAttributes: ['title'] }` 明確移除已設定的 HTML 屬性。屬性名稱依 HTML 的大小寫規則比對，同一次更新中指定移除會優先於設定。

自訂宿主可透過 `canvas.canMoveSelection?.()` 判斷目前是否能搬移選取元件，並用 `canvas.moveSelection?.(trigger)` 開啟目的地與位置選擇器。`CanvasOptions.onComponentMoved(id)` 會在搬移成功後、畫布捲到元件前執行，可用來收合宿主面板。使用 `createApp()` 或 `createEditor()` 的宿主也可以呼叫 `runCommand('move-to')`。

以 `canvas.copySelectionTo?.(trigger)` 可直接進入建立副本模式，兩種模式共用目的地與位置選擇器。完成複製後，宿主可用 `CanvasOptions.onComponentCopied(copyId, sourceId)` 取得新元件與原元件的 ID。畫布會選取新元件，再定位到它。Studio 與嵌入版提供對應的 `runCommand('copy-to')`。

同一選擇器也支援一次搬移或複製多個同層元件。自訂介面可呼叫 `engine.moveChildren?.(sourceParentId, ids, targetParentId, index)`，引擎依文件順序搬移這些直接子元件。`index` 從 0 起算，同父層時以移除這些元件後的位置計算。若已準備好各自具有唯一元件 ID 的新子樹，可用 `engine.insertChildren?.(targetParentId, nodes, index)` 一起插入。兩個方法成功時會回傳 `true`，各建立一筆歷程。多選複製的畫布回呼會傳回最初選取元件及其對應副本的 ID。

跨父層搬移、整批插入及其復原可透過 `tree` 事件的 `childChanges` 更新自訂檢視。`parentIds` 列出受影響的父層。當檢視仍顯示 `childChanges.from` 時，依序套用 `patches` 可保留其他元件的 DOM；來源已變時，請從 `engine.getTree()` 同步。

使用 `canvas.canReorderChildren?.()` 判斷目前容器能否排序，透過 `canvas.reorderChildren?.(trigger)` 或 `runCommand('reorder-children')` 開啟排序清單。自訂介面可呼叫 `engine.reorderChildren?.(parentId, expectedIds, orderedIds)`，兩份清單分別是預覽時的完整子元件 ID 順序與想套用的新順序。成功時回傳 `true` 並建立一筆歷程；原順序已變、ID 遺漏或重複、未改動順序、移動或跨越鎖定項目時，皆回傳 `false`。

若目前選到相簿內的圖片，可用 `canvas.canReorderAlbumPhotos?.()` 和 `canvas.reorderAlbumPhotos?.(trigger)` 從這張照片開啟排序。Studio 和嵌入式編輯器都提供 `runCommand('reorder-album-photos')`。相簿可以是既有的原生容器，直接子項各是一張帶選填圖說的 `figure`。排序移動整個 `figure`，選取保留在原本的圖片。縮圖沿用畫布中可讀取的圖片像素，無法顯示縮圖時仍可搜尋文字。

自訂渲染器訂閱 `EngineEvent` 時，`tree` 事件可能附有 `reorderedChildren`。若目前掛載的樹就是 `reorderedChildren.from`，可把 `parentId` 和 `moves` 交給 `renderer.applyReorder?.(parentId, moves)` 重用原有 DOM。掛載來源不同，或該方法回傳 `false` 時，請用 `renderer.reconcile(engine.getTree())` 同步最新文件。

以 `canvas.canGroupSelection?.()` 判斷目前選取能否組成容器。`canvas.groupSelection?.(trigger)` 和 `runCommand('group-components')` 可開啟範圍、容器名稱與排列選擇。完成後 `CanvasOptions.onComponentsGrouped(groupId)` 會收到已選取的容器 ID。內建引擎也支援 `engine.wrapChildren?.(parentId, ids, wrapper)`，接收文件順序排列的連續子元件 ID 與具有新 ID 的空容器，將整項操作寫為一筆歷程。

圖層多選的「組成容器」可將不相鄰的同層元件收入容器。容器放在第一個所選元件原本的位置，位於所選元件之間的其他圖層會以原順序留在容器之後。可從確認視窗為容器命名並設定排列。自組宿主可呼叫 `engine.wrapSelectedChildren?.(expectedRoot, parentId, ids, wrapper)`，提供檢視時的樹、文件順序排列的所選 ID，以及具新 ID 的空容器。處理 `wrappedChildren` 事件的自組畫布可將 `beforeIds` 傳給 `renderer.applyWrap?.(parentId, wrapper, beforeIds)`，讓渲染器核對目前掛載的元件及中間圖層。

解除容器時，可用 `canvas.canUngroupSelection?.()` 判斷可用性，再用 `canvas.ungroupSelection?.(trigger)` 或 `runCommand('ungroup-components')` 開啟確認對話框。`CanvasOptions.onComponentsUngrouped(firstChildId, containerId)` 會收到目前選取的第一個子元件 ID 與已移除的外層 ID。低階引擎提供 `engine.unwrapChildren?.(parentId, containerId, expectedIds)`，子元件的 ID 與順序必須和目前文件一致。

核心的 `canUnwrapContainer(node, registry?)` 只檢查容器本身與直接子元件。自訂工具列可直接使用畫布的 `canUngroupSelection`，它還會確認上層結構、目前的編輯狀態，以及宿主管理的富文字元件。

用 `canvas.canAdjustPadding?.()` 判斷目前能否調整所選容器的內距。`canvas.adjustPadding?.(trigger)` 或 Studio 與嵌入版的 `runCommand('adjust-padding')` 會開啟畫布把手及數值欄位。自組畫布可透過 `CanvasOptions.acceptsSpacingValue` 驗證宿主可儲存的值。預覽期間 `toJSON()` 與 `toHTML()` 都使用已確認的文件。套用後，多邊修改會成為同一筆歷程。

用 `canvas.canAdjustGridSpan?.()` 檢查所選元件是否支援跨欄。`canvas.adjustGridSpan?.(trigger)` 開啟即時預覽，成功開啟時回傳 `true`。傳入觸發按鈕可在套用或取消時恢復焦點。Studio 與嵌入版也可呼叫 `runCommand('adjust-grid-span')`。

用 `canvas.canAdjustFlexLayout?.()` 或 `canvas.canAdjustGridColumns?.()` 檢查所選容器能否調整 Flex 或格線。`canvas.adjustFlexLayout?.(trigger)` 和 `canvas.adjustGridColumns?.(trigger)` 開啟該容器的即時預覽，成功開啟時回傳 `true`。Studio 與嵌入版也可呼叫 `runCommand('adjust-flex-layout')` 或 `runCommand('adjust-grid-columns')`。

選取橫向、不換行的 Flex 容器或其中一張卡片時，可用 `canvas.canEqualizeFlexWidths?.()` 檢查能否開啟等寬試排，再呼叫 `canvas.equalizeFlexWidths?.(trigger)` 或 `runCommand('equalize-flex-widths')`。試排會保留目前選取，確認套用時會建立一筆修改歷程。

自訂樣式控制可在 `engine.update(id, patch)` 的 patch 加入 `appendStyleDeclarations: true`，將指定的宣告移到該裝置樣式的末端。例如文件已有 `padding-left` 且後面跟著 `padding`，這樣可以用一次更新讓新左內距優先，同時保留簡寫提供的其餘三邊。宣告順序會保存在文件中。

用 `canvas.canResizeImage?.()` 判斷所選圖片能否調整寬度，再呼叫 `canvas.resizeImage?.(trigger)` 或 `runCommand('resize-image')` 開啟畫布工具。作者可預覽目前裝置的百分比寬度，或在平板與手機移除獨立寬度以恢復繼承。套用變更時會建立一筆修改歷程。

自行組裝畫布時，可在 `CanvasOptions.onEditImageLink(id, trigger)` 開啟 Inspector，再呼叫 `inspector.openImageLink?.(id)`，讓作者直接輸入該圖片的連結目的地。儲存文件使用原生 `a` 元件包住原圖；原圖的元件 ID 與替代文字會保留。若宿主樣式表以直接子元素選擇器定位圖片，須考量連結包覆後的 HTML 結構。

`createApp()` 與 `createEditor()` 將元件操作列放在畫布下方。自行組裝介面時，可將同一文件內的掛載元素傳給 `CanvasOptions.selectionToolbarContainer`，由宿主決定其位置。進入行內編輯時，這個區域會顯示「完成編輯」與「取消編輯」。省略掛載元素時使用畫布內的浮動工具列，普通文字可按 Enter 完成或 Esc 取消。進入預覽時會收起畫布操作。`canvas.destroy()` 會移除掛入的控制項並保留宿主元素。

嵌入 `createEditor()` 時，容器寬度在 768px 以內會將畫布移到上排，區塊與屬性面板在下排各自捲動。調整宿主寬度即可切回三欄，目前選取與畫布內容會保留。

三欄版的圖層清單和屬性可以各自捲動，兩個區域的標題與操作列會留在面板內。裝置與預覽控制列位於畫布上方。SDK 依 `theme` 和宿主的 `--sigil-color-*` 變數套用工作區顏色，即使宿主沒有載入 Studio 樣式表也可使用。

`createApp()` 與 `createEditor()` 會分別在同源瀏覽器中記住兩側面板的寬度。`createEditor()` 也會記住窄畫面的空間配置。宿主可用 `workspacePanelStorageKey` 為不同帳號或工作區指定範圍。省略時沿用 `blockPinStorageKey`，兩者都省略時使用各自的預設範圍。傳入 `false` 或瀏覽器封鎖本機儲存時，這些偏好只保留於目前的編輯器。偏好獨立於頁面文件和編輯歷程。

樣式欄位的釘選和排序也沿用 `workspacePanelStorageKey`。自行組裝 Inspector 或屬性面板時，可為 `createInspector()` 或 `createPropsPanel()` 傳入 `styleFieldPinStorageKey`。省略此選項或傳入 `false` 時，釘選保留至該面板卸載。

若要在自訂面板顯示「畫布快調」，請將同一引擎的 `canvas.styleTools` 傳給 `createInspector()` 或 `createPropsPanel()` 的 `canvasStyleTools` 選項，並讓面板與畫布使用相同的裝置。內建 Studio 與嵌入版已接上這組工具。省略選項時會保留原本的樣式欄位。

宿主可為 `createApp()`、`createEditor()` 或 `createCanvas()` 設定 `workspaceSessionStorageKey`。請使用能區分各文件的穩定值，例如 `'draft:' + draftId`。在同一瀏覽器分頁中重新開啟文件時，編輯器會從 `sessionStorage` 還原選取、模式、裝置、畫布寬度、倍率和捲動位置。這些工作位置與 `ProjectStore`、文件內容及修改歷程各自獨立。

`createApp()` 與 `createEditor()` 也使用此設定保存「稍後繼續」的區塊批次，以及從單份預覽加入批次的區塊。重開時會依文件根節點識別碼和工作區鍵還原順序、文案與預覽設定。成功插入或取消這批後會清除暫存。

再次開啟範本圖庫時，也會依同一工作區鍵及文件根節點，從分頁暫存還原最近操作過的搜尋、分類、範本來源與排序。若原分類已不可用，會顯示所有分類。

表格編輯器的「稍後繼續」會依根節點及表格識別碼保存草稿、定位與搜尋條件。未指定 `workspaceSessionStorageKey` 時，表格草稿只保留於目前的編輯器。原表格更新後可先匯出暫存資料，再載入目前版本。

「比較裝置」的版面檢視標記也會依 `workspaceSessionStorageKey` 與文件根節點保存於同一分頁。省略此設定時，標記可在目前編輯器中跨次比較使用。

宿主可呼叫 `app.revealComponent(id, deviceHint?)`，在編輯畫布選取並捲動到指定元件。元件若在目前裝置隱藏，畫布可切換至提示的裝置。畫布初始化期間會保留定位要求，待畫布就緒後再執行。回傳 `true` 代表編輯器已接受定位。

原生文字、按鈕或連結可同時含有 `content` 和 `children`。`content` 顯示在第一個子元件之前。自訂宿主可在 `CanvasOptions.onEditLeadingText(id, trigger)` 開啟設定面板，再呼叫 `inspector.openLeadingText?.(id)` 將焦點帶到「開頭文字」。Studio 和嵌入式編輯器已接上這個操作。

呼叫 `engine.update(id, { content })` 即可更新開頭文字並保留子元件。若另傳 `children`，引擎會以新陣列替換該節點的子樹，並建立獨立的復原步驟。`children: []` 會清空子元件。若目前選取的後代因此消失，宿主會收到清除選取的通知。

### 從預覽選取元件

自訂面板可由 `@cluion/sigil-ui` 匯入 `componentDisplayName(node, { root, i18n, richText })`，取得與編輯器一致的顯示名稱。三個選項都可省略。名稱反映目前節點，自訂元件可提供 `name` 或 `aria-label`。這個函式只讀取文件，沒有命名的節點仍可原樣儲存與匯出。

在 `canvas.setMode('preview')` 後呼叫 `canvas.setPreviewPicking(true)` 可開始挑選。自訂工具列可透過 `canvas.getPreviewPicking()` 讀取目前狀態，並在 `onPreviewPickingChange(active)` 同步按鈕。取消時會留在預覽，確認時畫布會選取元件並切回編輯，此時可在 `onPreviewPick(nodeId)` 將焦點帶到宿主的設定面板。

預覽中的自訂工具列也可呼叫 `canvas.openPreviewSections(trigger)`，搜尋目前裝置下文件的原生標題。確認時會捲動畫布並聚焦標題，取消時焦點回到 `trigger`。

呼叫 `canvas.openPreviewSections(trigger, { scope: 'page-text' })` 可直接搜尋渲染後的頁面文字。當工具列分別提供章節和文字入口時，章節入口可傳入 `{ scope: 'headings' }`。自組宿主可向 `createCanvas()` 傳入 `previewTextShortcut: { workspace, trigger }`，讓 Ctrl+Shift+F 或 ⌘⇧F 在指定工作區與預覽畫布內開啟搜尋。宿主同一快捷鍵的可用指令享有優先權。

`canvas.openPreviewBookmarks(trigger)` 會直接開啟目前草稿的閱讀書籤，與 `openPreviewSections` 裡的書籤共用資料。關閉時焦點回到 `trigger`。跳至元件書籤則會聚焦目標，並將這次跳轉記入預覽歷程。

### 控制畫布寬度

在預覽模式中，自組宿主可用 `openDeviceCompareDialog({ mount, engine, canvasFrame: canvas.iframe, i18n, trigger, onClose })` 開啟雙裝置比較。`mount`、`engine` 與 `canvasFrame` 為必要參數，畫布須已載入這個引擎的文件。視窗以開啟當下的內容比較兩個獨立視口。每欄依自己的寬度套用 `picture`、`srcset` 與 `sizes`，並沿用宿主螢幕的像素密度。用回傳的 `close()` 可在宿主卸載時清理視窗。

每欄可帶入目前的畫布寬度。傳入 `onEditComponent(id, device, returnState)` 即可啟用「選取元件來編輯」。視窗會先關閉，再通知宿主。「檢查版面」的編輯入口另提供第 4 個參數 `styleProperty`，供宿主定位相關 CSS 欄位。搭配 `createCanvas()` 和 `createInspector()` 時，可把選取欄的寬度和目標欄位帶回樣式面板。

```ts
openDeviceCompareDialog({
  mount,
  engine,
  canvasFrame: canvas.iframe,
  onEditComponent(id, device, returnState, styleProperty) {
    const width = returnState.panes[returnState.editedPane].viewportWidth
    if (canvas.editComparedComponent(id, device, width))
      inspector.openStyles?.(id, styleProperty ? { property: styleProperty } : undefined)
  },
})
```

`editComparedComponent` 會檢查目標是否仍可編輯，以及指定寬度是否落在該裝置的斷點範圍，再回報是否成功選取。省略寬度會使用該裝置的預設值。自訂富文字宿主可將 resolver 傳入對話框的 `richText` 選項，使挑選時的名稱與畫布一致。

若要讓作者直接回看修改結果，可用 `createDeviceCompareControl({ mount, engine, canvas, onEdit, onError })`。將其 `returnButton` 放在編輯面板，透過 `setMode(mode)` 同步畫布模式，於預覽工具列呼叫 `open(trigger)`。首次開啟時，控制項會載入比較工具，再顯示視窗。控制項會在作者挑選元件後顯示返回按鈕，並以最新草稿重新開啟比較，沿用原先的單欄或雙欄模式。卸載時呼叫 `destroy()`。

自組 SDK 設定面板時，可在 `onEdit(id, styleProperty)` 顯示設定面板。收到 `styleProperty` 時，再呼叫 `props.revealStyleField?.(styleProperty)` 定位目前裝置的欄位。

自行管理按鈕時，可以保留 `onEditComponent(id, device, destination)` 的第三個參數，再透過 `returnState: destination` 開啟視窗。作者關閉回訪的比較視窗時，`onClose(destination)` 會提供最新位置。這個狀態僅供目前的編輯器實例使用。

從版面檢查進入編輯時，`destination.overflowReview` 會記錄原欄寬度、元件名稱和編輯前的測量值。文字裁切和觸控尺寸分別帶入 `check: 'clipping'` 和 `check: 'touch'`。完整傳回 `returnState` 時，比較視窗會重開對應報告，並用目前草稿重新量測。

使用斷點比較時，`returnState.layoutBreakpoint` 保留目前的斷點和切換前的兩欄尺寸。`singlePreviewIssues` 和 `differentPreviewIssues` 分別保留「單欄獨有」和「兩欄程度不同」的問題範圍。完整傳回這些設定即可在修正後接著檢查。

兩欄預設各自捲動。作者啟用「同步捲動」後，回傳的 `DeviceCompareReturnState.scrollLinked` 為 `true`。返回雙欄比較時，兩欄會以剛編輯的欄位為準重新對齊。若 `focusedPreview` 記錄了單欄模式，返回時會先恢復該欄並保留另一欄的位置，雙欄再次顯示後可繼續同步捲動。

自組工作區可呼叫 `canvas.setViewportWidth(600)`，以 600 個 CSS 像素編輯並預覽頁面。同一個 `canvas.getDevice()` 會回報 `'tablet'`，可用 `canvas.subscribeDevice(device => inspector.setDevice(device))` 同步樣式面板。

`canvas.setViewportWidth(width)` 接受 1 至 7680 的整數，無效寬度會拋出 `RangeError`。`canvas.getViewportWidth()` 回傳目前指定的寬度，使用裝置預設時回傳 `null`。`canvas.subscribeViewportWidth(listener)` 會立即以目前值呼叫 `listener`，之後在寬度設定改變時再次通知，並提供取消訂閱函式。`canvas.setDevice(canvas.getDevice())` 恢復目前裝置的預設寬度。若設定 `chrome: false`，可用 `createViewportWidthControl()` 將相同的寬度按鈕放在宿主工具列。

自組工具列也可傳入 `observeWidthOf: canvas.iframe`，讓按鈕在預設模式中透過 `getCurrentWidth()` 顯示實際寬度。當 iframe 尺寸改變時，按鈕會自動更新。

自組畫布可用 `previewViewportResize` 控制預覽的寬度把手，預設跟隨 `chrome` 選項。拖曳或用方向鍵調整後，同一個 `subscribeViewportWidth()` 訂閱可取得新寬度。

`createApp()`、`createEditor()` 和 `createCanvas()` 提供 `viewportWidthPinStorageKey` 來區隔常用畫布寬度。App 和 SDK 預設採用 `blockPinStorageKey` 提供的範圍，未設定時使用同源預設範圍。傳入 `false` 時只在目前編輯器保留。自組工具列可在 `createViewportWidthControl()` 的選項中傳入 `pinStorageKey: 'workspace-id'` 啟用相同功能。

自組的比較視窗可將寬度控制項的 `getPinnedWidths` 和 `getPinnedWidthName` 傳給 `openDeviceCompareDialog()`，使兩欄可套用相同的常用寬度並顯示自訂名稱。

### 在自訂工作區顯示元件路徑

從 `@cluion/sigil-ui` 匯入 `createSelectionPath`。傳入 engine、掛載元素與選項後，路徑會跟著目前選取及文件結構更新。宿主可在選取上層後將畫布捲到該元件，並在進入預覽時收起路徑。

```ts
const path = createSelectionPath(engine, footer, {
  i18n,
  onActivate: () => canvas.revealSelection?.(),
  onNavigate: () => canvas.revealSelection?.(),
})
const canvas = createCanvas(engine, canvasHost, {
  i18n,
  onModeChange: (mode) => path.setVisible(mode === 'edit'),
})
```

嵌入區域變窄時可呼叫 `path.setCompact(true)`，讓使用者從按鈕開啟整條路徑。卸載時呼叫 `path.destroy()` 與 `canvas.destroy()`。

Studio 與嵌入版可用 `runCommand('selection-back')` 和 `runCommand('selection-forward')` 切換最近選取過的元件。自訂宿主可用 `path.canNavigate(direction)` 查詢是否有目標，再用 `path.navigate(direction)` 導覽。方向參數可傳 `'back'` 或 `'forward'`。成功時會選取目標並回傳 `true`。若宿主必須先結束文字編輯，可在 `beforeNavigate` 回傳 `false` 以保留當下的選取與輸入。工作區最多保留最近 50 次選取。卸載後紀錄會清除，文件的復原、重做仍只記錄內容變更。

自訂宿主可在 `captureVisit(id)` 回傳 `canvas.captureSelectionVisit?.(id)`，讓前後選取一併還原畫布尺寸、縮放與捲動。若有自訂 `onNavigate(id, heading, restoreVisit)`，可在收起遮蔽畫布的面板後呼叫 `restoreVisit?.()`。回傳 `true` 時已安排還原，可結束原本的定位操作。

Studio 與嵌入版可用 `runCommand('recent-selections')` 開啟最近選取清單。自訂宿主可用 `path.canOpenRecent()` 查詢是否有目的地，再呼叫 `path.openRecent(trigger)`。可選的 `trigger` 是關閉後要還原焦點的元素。清單最多列出 20 個其他元件，可依名稱、上層路徑或所屬章節標題搜尋。選取清單項目後，可用「上一個選取」回到跳轉前的位置。

### 在圖層搜尋與設定之間切換

使用 `headingOutline: true` 可在圖層面板加入「標題大綱」。面板會依文件順序列出元件模型中的 H1–H6，選擇標題時選取該元件並觸發 `onActivate(id)`。`createApp()` 與 `createEditor()` 預設啟用此檢視。若自訂宿主有提供富文字編輯器，可將同一個 `richText` resolver 傳給圖層面板。大綱只列出可獨立定位的標題元件。

Studio 與嵌入版可用 `runCommand('review-heading-levels')` 開啟標題層級檢查，預設檢查目前的畫布裝置。自組宿主為圖層面板提供 `onReviewHeadingLevels(trigger)` 時，大綱會顯示檢查按鈕。可從 `@cluion/sigil-ui` 匯入 `openHeadingLevelDialog({ mount, engine, device, i18n, richText, trigger, onClose })` 開啟視窗。只有 `mount` 與 `engine` 為必填。`device` 預設為 `'desktop'`，`trigger` 用於關閉後返回焦點。使用者關閉時 `onClose` 收到 `'done'`，宿主呼叫回傳物件的 `close()` 時收到 `'dismiss'`。

自訂宿主可對 `createLayersPanel()` 傳入 `searchable: true` 與 `preserveSearchOnActivate: () => isCompact`。每次選取搜尋結果時，若回傳 `true`，圖層面板會保留搜尋詞及已載入的結果數；預設行為會清除查詢並回到圖層樹。宿主自行控制面板的顯示與鍵盤焦點。隱藏面板時呼叫 `layers.setSearchVisible(false)`，可將搜尋更新延到重新顯示時，再以 `layers.setSearchVisible(true)` 刷新結果。

自組工作區可為 `createLayersPanel()` 設定 `onHighlightLayer: canvas.highlightLayer`，使圖層列在指標移過或取得鍵盤焦點時標出畫布上已可見的元件。傳入 `null` 會清除標示，畫布捲動位置與目前選取會保留。

從元件設定返回面板後，呼叫 `layers.focus()` 可把鍵盤焦點移回目前檢視。若要讓使用者立即輸入新的搜尋詞，使用 `layers.focus('search')`。

圖層多選時，「動作」集中提供移動、建立副本、組成容器、裝置顯示及刪除。

`engine.setChildrenLocked?.(expectedRoot, parentId, ids, locked)` 可在一筆歷程中設定已核對的直接子圖層鎖定狀態，並回傳實際變更數量。它會檢查目前文件、父容器路徑和整批 ID，並發出 `layerLockChanges` 供仍顯示 `from` 文件的渲染器更新。

不同容器中的圖層可透過 `engine.setLayersLocked?.(expectedRoot, ids, locked)` 一併更新。方法會回傳實際變更數量，並在成功時建立一筆復原紀錄及發出 `layerLockChanges`。若目標包含頁面根節點、重複或不存在的 ID、位於已鎖定容器中的圖層，或 `expectedRoot` 已失效，整批會回傳 `0`。

要在同一工作區的不同頁面重用圖層，把同一個 `LayerClipboard` 傳給 `createApp()`、`createEditor()` 或 `createLayersPanel()` 的 `layerClipboard`。在 Studio 與 SDK 的元件操作或右鍵選單，可用「複製到暫存圖層」複製單一元件。從多選工具的「動作」也可以複製整批。切換至目的地頁面後，選取元件並使用「在此貼上圖層」，可先預覽放在所選元件後的位置。也可以從圖層面板的「貼上暫存圖層」搜尋目的地。兩個入口皆可調整容器和插入位置，確認前可查看相鄰元件的排列。貼上可一次復原，副本內的頁內連結會跟隨副本。宿主從儲存空間讀回暫存資料時，應先驗證 `LayerClipboardSnapshot` 中的元件樹。若另有文件格式或容量限制，可讓 `validatePaste(doc)` 拒絕不符合限制的候選文件。

`createApp()` 與 `createEditor()` 預設各自暫存最近六批複製內容，卸載後結束該工作階段。可傳入 `false` 關閉，或從 `@cluion/sigil-ui` 使用 `createLayerClipboard()` 建立共用實例。自訂 adapter 可實作 `readRecent()`，按由新到舊回傳 `read()` 所提供的最新批次之前的項目。

圖層多選模式支援「刪除所選」。鍵盤焦點在圖層列時，`Delete` 或 `Backspace` 也可開啟確認。確認前可檢查會失去原目標的頁內連結與 HTML ID 參照。所選圖層若包含鎖定子圖層，必須先解鎖。自組宿主可用 `listHtmlReferencesAffectedByRemoval(root, removedIds)` 檢查保留的參照，並呼叫 `engine.removeChildren(expectedRoot, parentId, ids)` 一次刪除並建立一筆歷史紀錄。若檢查後文件已改變，方法回傳 `false`。

圖層多選的「裝置顯示」可在桌面、平板和手機分別選擇保留原設定、全部顯示或全部隱藏。確認視窗顯示預計變更的圖層數，並提醒上層或既有樣式中可辨識的隱藏設定。自組宿主可呼叫 `engine.updateDeviceVisibility?.(expectedRoot, parentId, ids, { mobile: false })` 統一在手機隱藏所選圖層。這個方法回傳更新的圖層數，並發出 `visibilityChanges` 事件，可將其中的 `patches` 交給仍顯示 `from` 文件的渲染器。將原本全域隱藏的圖層顯示在指定裝置時，引擎會以各裝置的隱藏設定保留其餘裝置原有的顯示結果。

`engine.updateLayerVisibility?.(expectedRoot, parentId, ids, { hidden: true })` 可在所有裝置隱藏已核對的同層圖層。傳入 `hidden: false` 會移除整體隱藏，讓各裝置原有的設定重新生效。可同時傳入 `devices` 來調整指定裝置的設定。整批共用一筆歷程，也會發出 `visibilityChanges` 事件。

搜尋結果跨容器時，可呼叫 `engine.updateLayersVisibility?.(expectedRoot, ids, edit)`。可同時提交容器與其中的圖層，整批沿用同一組 `edit`，並建立一筆復原紀錄。若有重複 ID、圖層已鎖定或受上層鎖定、目標不是有效的子圖層，或 `expectedRoot` 已失效，方法會回傳 `0`。

多選後開啟「批次命名」，可依圖層順序加上連續編號，或使用「尋找與取代」修改所選圖層的顯示名稱。比對區分大小寫，取代文字留空可移除相符文字。兩種方式都可先預覽改名前後，再套用並一次復原。宿主可用 `isValidComponentName(name)` 驗證自訂名稱，再呼叫 `engine.renameChildren?.(expectedRoot, parentId, names)` 套用直接子圖層的名稱。方法回傳實際更名的數量，並提供 `layerNameChanges` 事件中的 `patches` 供仍顯示 `from` 文件的渲染器使用。

跨容器的更名可呼叫 `engine.renameLayers?.(expectedRoot, names)`，其中 `names` 是圖層 ID 到新名稱的對應表。圖層須存在且可編輯，並位於頁面根節點之下。若其中一筆不符合、名稱無效、沒有名稱需要變更，或 `expectedRoot` 已失效，方法會回傳 `0`。成功時會建立一筆復原紀錄並送出 `layerNameChanges`。

在圖層樹按住 Shift 點選，或按 `Shift+↑`／`Shift+↓`，可擴大或縮小同層選取。`Shift+Home`／`Shift+End` 會延伸到鎖定界線內的首末圖層。連選保留先前個別加入的圖層。觸控使用者可先多選一列，再按「選取同層」，一次選取與該列位於同一鎖定區間的圖層。

Studio 與嵌入版可在畫布按住 Shift 點選同一容器內的元件。窄版也可按畫布下方的「多選」，逐一點選或取消選取同層元件，並用「取消多選」或 Esc 回到單選。畫布與圖層樹共用選取範圍。桌面可從任一已選元件拖曳整批，桌面與窄版都可透過「圖層動作」直接移動、建立副本、分組、調整裝置顯示或刪除。

使用 `createEngine` 時，選取同層圖片可從「圖層動作」預覽並批次套用裁切。作者可更新所有裝置、只寫入目前裝置的樣式層，或清除手機及平板的裁切覆寫。自組的圖層面板可傳入 `LayersPanelOptions.acceptsStyleDeclaration` 驗證宿主可儲存的樣式。套用時會以 `engine.updateStyleLayers` 一次更新各圖片的基礎與響應式樣式。

同一選取範圍也可用「批次編輯替代文字」更新描述或標為裝飾圖片。自組圖層面板可透過 `LayersPanelOptions.acceptsImageAttribute` 驗證描述。內建引擎以 `engine.updateImageAltTexts(expectedRoot, updates)` 一次寫入受管理圖片的 `alt` 並記錄一筆歷程。空字串表示裝飾圖片，編輯介面會在提交前檢查這批變更是否會讓連結或按鈕失去名稱。

要從內層元件切換到整張卡片，可在畫布的「圖層動作」選「選取父層」。此後點同層卡片內的內容即可選取或取消選取整張卡片。選取範圍會停在鎖定圖層前。

自組宿主可呼叫 `canvas.setLayerSelection(layers.canvasSelection)` 接上選取及動作，並在 `createCanvas()` 傳入 `layerSelectionToggleContainer` 放置畫布多選按鈕。傳入 `onOpenLayerActions` 可在選單中提供「在圖層面板查看」。

Studio 與嵌入版的 `runCommand('reveal-layer')` 會開啟圖層面板、展開目前選取的祖先，並聚焦該元件的樹列。自訂宿主可先用 `layers.canRevealSelection()` 判斷指令是否可用，顯示面板後再呼叫 `layers.revealSelection()`。後者在定位成功時回傳 `true`。若正在重新命名，兩者都回傳 `false` 並保留草稿。從圖層搜尋或標題大綱切到樹中時，面板提供返回入口，作者可接著操作原先的結果。

Studio 與嵌入版提供 `runCommand('search-within-container')`，可開啟圖層面板並搜尋所選容器內的元件。自訂宿主若啟用 `searchable: true`，可用 `layers.canSearchWithin(id)` 判斷是否有可用範圍，再顯示面板並呼叫 `layers.searchWithin(id)`。傳入葉節點會使用它的非根父容器。成功時會聚焦搜尋欄並回傳 `true`；選取結果後仍保留範圍。這項操作只影響該面板，文件與復原紀錄皆維持原狀。

要讓結果取得鍵盤焦點時在畫布標出對應元件，將 `onPreviewLayer: canvas.previewLayer` 傳給 `createLayersPanel()`。自行提供回呼時，傳入的 `id` 代表暫時定位的元件，回傳 `false` 可提示使用者畫布目前無法顯示它。`id` 為 `null` 表示結束定位，確認選取時會另外傳入 `{ keepScroll: true }`，讓畫布留在確認位置。

Studio 與嵌入版可用 `runCommand('rename-layer')` 開啟目前選取元件的改名欄位。自訂宿主應先顯示圖層面板，再呼叫 `layers.startRenaming(id)`。開啟成功時回傳 `true`，並展開該列的祖先及聚焦名稱欄位，畫布維持原選取。使用者選「套用並編輯下一個同層」後，畫布才會跟著選到下一個元件。名稱保存在元件的 `name` 欄位，下載的 HTML 沿用原本的內容與屬性。

### 插入讀者目錄

使用 `runCommand('insert-table-of-contents')` 可讓作者選擇標題並插入原生 `nav`。Studio 與嵌入版的 `validateTableOfContentsDocument(doc)` 可檢查包含目錄及新錨點的完整候選文件。回傳 `undefined` 表示接受，回傳的錯誤文字會顯示在編輯視窗中。

自組宿主可在圖層面板提供 `onInsertTableOfContents(trigger)`，從 `@cluion/sigil-ui` 匯入 `openTableOfContentsDialog({ mount, engine, i18n, richText, registry, trigger, validateDocument, onClose, onInserted })`。只有 `mount` 與 `engine` 為必填。`trigger` 用於返回焦點，`validateDocument` 的簽名與上述驗證函式相同。使用者關閉視窗時，`onClose` 收到 `'done'`，成功插入後另呼叫 `onInserted(navId)`，宿主可據此選取並顯示新元件。宿主呼叫回傳物件的 `close()` 時，`onClose` 收到 `'dismiss'`。

`createEngine()` 提供 `insertLinkedNavigation(expectedRoot, parentId, index, nav, anchors)`。它會將導覽元件與指定的 HTML ID 寫入同一步編輯歷程。呼叫端負責挑選目的地並產生唯一的錨點名稱。`anchors` 以元件 ID 為鍵，值為 `{ name, value }`，其中 `name` 是 HTML ID 屬性的原始拼法。送出後若文件已變更或無法執行，回傳 `false`。自訂 renderer 收到 `tree` 事件時可照完整樹更新，也可在目前掛載的樹與 `linkedNavigationChanges.from` 相同時，使用其中的 `structure` 與 `anchors` 增量更新。

選取既有目錄或其中一個連結後，Studio 與 SDK 提供 `runCommand('update-table-of-contents')`。自訂宿主可先用 `findTableOfContentsForSelection(root, selectedId, { richText })` 判斷選取位置是否屬於可更新的目錄，再呼叫 `openTableOfContentsUpdateDialog({ mount, engine, nodeId, validateDocument, onUpdated })`。兩者皆自 `@cluion/sigil-ui` 匯入。`nodeId` 可指定目錄或其中一個元件，`validateDocument`、`trigger` 和 `onClose` 的用法與插入視窗相同。更新成功後會呼叫 `onUpdated(navId)`。預覽與套用之間若文件改變，作者須重新核對。

Studio 與 SDK 的 `runCommand('review-page-contents')` 可檢查整頁目錄，作者可以從清單開啟個別目錄的更新預覽。自訂匯出流程可從 `@cluion/sigil-ui` 匯入 `scanTableOfContents(root, { richText, registry })`，取得 `menus`。每份目錄包含 `navId`、`title`、所在的 `section`、`status`、受影響的列數 `affectedRows` 和逐列的 `issues`。狀態分為 `current`（已同步）、`changed`（有可更新項目）、`unmatched`（只有未配對項目）及 `cannotReview`（結構受保護或無法安全更新）。掃描只讀取頁面，直接呼叫 `toHTML()` 仍會輸出目前文件。

若要沿用內建介面，可呼叫 `openContentsHealthDialog({ mount, engine, validateDocument })`，或在既有頁面內使用 `createContentsHealthPanel(mount, { root, onReview(navId, trigger) { … } })`。面板的 `refresh(root)` 可更新清單，`focusMenu(navId)` 將焦點送回該列，`destroy()` 會釋放面板。

新目錄的原生連結會在 `ComponentNode.contentsSource` 保存目標元件 ID、各裝置上次核對的文字，以及自訂命名、頁內連結和縮排等編輯資訊。匯出的 HTML 只包含讀者所需的導覽。自訂 JSON 儲存層若使用欄位白名單，請同步支援這個選填欄位。Laravel 範例提供用戶端與伺服器端驗證。

直接使用引擎時，`updateLinkedNavigation(expectedRoot, nav, anchors)` 可以同一步編輯歷程替換指定 ID 的目錄並更新錨點。`tree` 事件可攜帶 `linkedNavigationUpdate`，提供來源樹、目錄的 `replace` 與各錨點的屬性變更。自訂 renderer 可沿用完整樹更新。

### 區塊庫的釘選偏好

`createApp()`、`createEditor()` 與 `createBlocksPanel()` 都接受選項 `blockPinStorageKey`。預設使用同源瀏覽器儲存中的 `sigil-block-pins` 命名空間。宿主可依帳號或工作區指定自己的字串，或傳入 `false` 讓偏好只保留至面板卸載。釘選以區塊定義的 `id` 辨識，自訂範本重新命名時會保留偏好。文件存檔、復原與匯出只處理頁面內容。

「最近插入」以區塊定義的 `id` 記住最後插入的 8 種區塊。三個入口均可透過 `blockRecentStorageKey` 指定命名空間，也可以傳入 `false` 只保留至該面板卸載。省略此選項會沿用宿主的 `blockPinStorageKey` 設定。兩個選項都省略時，最近紀錄使用 `sigil-block-recents` 命名空間。後續插入會使用目前區塊庫提供的工廠。

### 指定區塊插入位置

自訂畫布可在 `CanvasOptions.onInsertBlock(id, trigger)` 顯示區塊面板，再呼叫 `panel.beginInsertAt?.(id, onFinish)`。面板會依元件種類提供同層之前與之後、容器內開頭或結尾，並將焦點移至位置選單。`onFinish(inserted)` 回報是否已插入。將 `() => panel.cancelInsertion?.()` 回傳給畫布，即可在離開編輯模式時收起選擇器。若使用自訂元件型別或富文字，請將畫布使用的 `registry` 與富文字 resolver 傳給面板的 `registry`、`richText` 選項。

使用 `onInsertAfter` 和 `beginInsertAfter` 的既有宿主仍會開啟固定同層下方的流程。當畫布同時提供兩個回呼時，「在此新增區塊」使用 `onInsertBlock`。

若要啟用畫布插入線上的「＋」，請提供 `CanvasOptions.onInsertAt(id, trigger, position)`。畫布會先選取目標元件，傳入同層的 `before` 或 `after`，或傳入 `last` 以加入空容器。顯示區塊庫後呼叫 `panel.beginInsertAt?.(id, onFinish, position)` 會預選該位置並聚焦搜尋。宿主可回傳關閉選擇器的函式，供畫布在預覽或卸載時呼叫。

從區塊庫直接拖到畫布時，以實際放開的位置插入。自組拖放可向 `startInsertDrag()` 傳入 `canInsert(target)`，依目前狀態回傳該落點是否可用。拖經元件與放開滑鼠時都會檢查這個條件。若區塊工廠在建立期間發現來源失效，可以回傳 `null` 取消此次拖放。

### 原生重點提示區塊

`@cluion/sigil-blocks` 的 `calloutBlockDef` 已包含在 `basicBlockDefs`。宿主也可用 `blockCallout({ tone, title, text, action })` 建立原生 `aside` 提示。`tone` 可用 `note`、`tip` 或 `important`，預設為 `note`。選填的 `action` 接受有文字標籤的 `{ label, href }`，可連至頁內錨點或受支援的網址。

### 原生下拉欄位

宿主的文件格式若支援原生 `label`、`select` 和 `option`，可將 `@cluion/sigil-blocks` 的 `dropdownFieldBlockDef` 加到 `blocks`。也可用 `blockDropdownField({ label, name, placeholder, required, choices })` 自訂欄位。`choices` 的每一筆包含 `label`，也可提供 `value` 與 `disabled`。使用空字串 `placeholder` 可省略提示選項。

宿主若也支援 `form`、`input` 和提交按鈕，可加入 `registrationFormBlockDef`。`blockRegistrationForm({ title, description, nameLabel, emailLabel, session, submitLabel, action })` 提供標題、欄位文案、場次與提交網址設定。`session` 可使用 `DropdownFieldOptions` 或傳入 `false` 省略場次。`action` 可用站內絕對路徑或 HTTP(S) 網址，設定時匯出的表單使用 `POST`。省略 `action` 的表單會使用 `method="dialog"`，可在畫布預覽模擬提交。宿主為既有草稿接上收件網址時，需一起設定 `action` 與 `method="post"`。

宿主也可加入 `textFieldBlockDef` 和 `multilineFieldBlockDef`，或用 `blockTextField({ kind, label, name, placeholder, required, autocomplete })` 建立帶可見標籤的原生文字欄位。`kind` 支援 `text`、`email`、`tel`、`url`、`search` 與 `textarea`。

`numberFieldBlockDef` 和 `dateFieldBlockDef` 分別提供原生數字與日期欄位。`blockNumberField({ label, name, required, min, max, step, defaultValue })` 接受數字上下限，`step` 可為正數或 `'any'`。`blockDateField({ label, name, required, min, max, defaultValue })` 的上下限與預設值使用 `YYYY-MM-DD`。省略上下限即可保留瀏覽器的原生行為。

`fileFieldBlockDef` 提供帶可見標籤的原生檔案欄位。`blockFileField({ label, name, required, accept, multiple })` 可指定 `accept` 格式提示及是否允許選擇多個檔案。宿主可在表單設定 `method="post"`、`enctype="multipart/form-data"` 和接收檔案的 `action`，讓匯出頁面以原生表單提交。

`checkboxFieldBlockDef` 提供原生核取方塊。`blockCheckboxField({ label, name, value, required, checked })` 可指定可見標籤、提交名稱與預設狀態。省略 `value` 會沿用瀏覽器預設值 `on`。傳入空字串會保留 `value=""`。

`radioGroupBlockDef` 提供由 `fieldset`、`legend` 與原生 radio 組成的單選群組。`blockRadioGroup({ label, name, required, choices, defaultIndex })` 接受 `{ label, value }` 選項及從零開始的預設選項索引。省略 `defaultIndex` 時不預選。省略 `name` 時使用群組 ID 作為提交名稱，複製區塊會為副本產生獨立名稱。若既有表單收件端要求固定欄位名稱，可傳入 `name`。

`engine.updateFormFieldSettings?.(expectedRoot, updates)` 可一次更新已核對的原生表單欄位。傳入核對時的 `engine.getTree()`，以及以元件 ID 對應 `{ name?: string, required?: boolean }` 的 `Map`。省略屬性會沿用現值，`name: ''` 移除提交名稱，`required: false` 移除必填。成功時只新增一筆歷程。若樹已變更、欄位鎖定或批次含無法套用的設定，整批不寫入並回傳 `false`。宿主應先依實際表單歸屬選定欄位，單選群組更名時須把同組項目一起加入。

### 區塊版面預覽

區塊定義可提供 `preview?: () => ComponentNode`。區塊庫只在使用者開啟預覽時呼叫這個函式，切換桌面與手機會沿用同一份內容。按「插入區塊」才會呼叫 `create()`。宿主可回傳一份能代表動態元件的靜態範例。覆寫既有區塊的 `create` 時，若輸出也改變，請一併更新它的 `preview`。

`templateToBlockDef()` 會將儲存的元件提供給範本圖庫。自組 `BlockDef` 或 `BlockDefinition` 可提供 `templateSource?: ComponentNode`，用靜態元件顯示圖卡。搜尋可比對圖卡所擷取的標題、內文、替代文字及圖片檔名。圖庫可顯示內嵌點陣圖，以及編輯畫布已載入且可讀取的同源圖片。來源尚未載入時會顯示檔名或「無縮圖」。瀏覽與搜尋都不會呼叫 `preview()` 或 `create()`。

預覽以原生元件與文件中的裝置樣式呈現版面。可顯示內嵌點陣圖，另可顯示編輯畫布已載入且可讀取的同源圖片，每次預覽最多 12 種。同源圖片沿用瀏覽器快取規則，需要時會向原站重新取得。其他圖片以替代文字表示，動態元件以名稱表示。宿主樣式表與 shortcode 的最終外觀可在頁面預覽中確認。

單一預覽最多顯示 200 個元件，超過時會在畫面說明，插入時仍使用完整內容。自組 `createBlocksPanel()` 可傳入 `previewMount` 指定預覽視窗的編輯器範圍，並在切離編輯模式時呼叫 `panel.closePreview?.()`。

Studio 與 SDK 會在有可插入區塊和有效目標時提供 `quick-insert-block` 指令。畫布與元件工具列可按 `/` 開啟。自組面板可用 `panel.canQuickInsert?.()` 檢查目前位置，再呼叫 `panel.openQuickInsert?.(trigger, onInserted)`。回傳 `true` 表示選單已開啟，成功插入後才呼叫 `onInserted`。搜尋與瀏覽清單不會執行區塊工廠。文件樹、選取元件或區塊目錄發生變化時會關閉快速選單，切離編輯模式時可用 `panel.closePreview?.()` 關閉。

`templateToBlockDef()` 產生的範本支援插入前修改文案。若宿主自行定義範本，可提供 `BlockDefinition.createFromTemplate(sample)`。回呼取得包含這次文案的預覽子樹，應回傳使用新元件 ID 的副本。一般插入與未修改文案的預覽插入沿用 `create()`。

### 儲存與定位元件範本

`TemplateDef.usageNote` 可儲存範本作者的使用備註。`templateToBlockDef()` 會帶入這個欄位供區塊庫搜尋和預覽。自訂 `TemplateStore` 可沿用選填欄位，讓備註隨範本儲存與更新。

`createApp()` 與 `createEditor()` 在提供 `templates: TemplateStore` 時會註冊 `save-as-template`。選取元件後可用 `runCommand('save-as-template')` 開啟表單。等候這個命令可等到成功寫入並完成首次清單查詢，或等到使用者關閉視窗。

自組介面可用 `openSaveTemplateDialog({ mount, engine, library, i18n, trigger, onReveal })`，將 `createTemplateLibraryController()` 回傳的物件傳給 `library`。使用者選「在區塊庫查看」時，`onReveal(templateId)` 會收到範本 ID。先顯示區塊面板，再呼叫 `panel.revealBlock?.('template:' + templateId)` 即可聚焦該項目。面板會保留仍符合的篩選條件，找不到項目或面板隱藏時回傳 `false`。宿主卸載時呼叫視窗 handle 的 `close()`。

自訂儲存命令可用 `getTemplateSource(root, selectionId, richText?)` 取得可存為範本的元件。選取 Sigil 手機圖片的 `img` 時，會取得完整 `picture` 與包住它的專用連結。無可用來源時回傳 `null`。若宿主有自訂富文字元件，可將同一份 `richText` 傳給此函式與 `openSaveTemplateDialog()`。從區塊庫插入這類封面會選取副本中的照片，方便接著編輯。

若宿主自行製作表單，可用 `library.saveWithResult(template)` 區分三種結果。`saved` 代表已寫入且可在清單中找到，`failed` 可在修正後重新儲存，`saved-needs-reload` 則可呼叫 `library.reloadSaved(template.id)` 重新查詢已寫入的資料。

更新既有範本時，用 `library.listForUpdate()` 取得可選範本，將選定的原始快照與新版元件傳給 `library.updateWithResult(expected, node)`。回傳 `stale` 表示需要重新載入並選取版本。更新成功保留同一個範本 ID。共用表單可接受 `device` 和 `canvasFrame`，使用者能在預覽內切換裝置。新舊版本只差手機圖時會先顯示手機版。比較時可重用該畫布最近看過的同源響應式照片；尚未載入的網址會顯示替代資訊。

只提供 `list` 與 `save` 的儲存介面會在寫入前再比對快照。若宿主允許多人同時更新，請實作 `TemplateStore.updateIfCurrent(expected, next, canWrite?)`，在儲存端把版本比對和寫入放進同一筆交易。可用 `sameTemplateSnapshot(a, b)` 比較範本內容。接受更新後回傳 `true`，目標已變更或移除時回傳 `false`。若提供了 `canWrite`，應在提交前確認來源仍然有效。

### 自訂格線欄寬的宿主限制

`createApp()`、`createEditor()`、`createInspector()` 與 `createPropsPanel()` 支援 `acceptsCustomGridTracks?: (value: string) => boolean`。自訂欄寬通過瀏覽器的 CSS 語法檢查後，編輯器會將該值交給宿主判斷。若回傳 `false`，欄位會顯示提示並保留輸入供修正。Laravel 範例使用與文件存檔相同的樣式檢查規則。

### 文字顏色與背景顏色的宿主限制

相同四個入口都接受 `acceptsColorValue?: (value: string) => boolean`。若後端只儲存特定 CSS 色值，可傳入與存檔相同的限制。編輯器會在套用前檢查文字輸入與系統選色器的色值，頁面色票也只列出宿主可儲存的顏色。未指定時使用瀏覽器支援的 CSS 顏色語法。

### 間距值的宿主限制

`createApp()`、`createEditor()`、`createInspector()` 與 `createPropsPanel()` 都接受 `acceptsSpacingValue?: (value: string) => boolean`。這個函式會收到作者輸入的 CSS 內距或外距值。若後端有額外限制，回傳 `false` 會將輸入保留在欄位供修正。Laravel 範例沿用文件儲存時的 CSS 規則，可接受 `calc(1rem + 4px)`，並會在套用 `var(--card-space)` 前提示。

同一組入口支援 `acceptsTypographyValue(property, value)`。宿主可以依 `font-size`、`font-weight`、`line-height` 或 `letter-spacing` 決定是否接受作者輸入的 CSS 值。任何一項遭拒時，對應的排版預設會停用。若自行組裝畫布和 Inspector，可在 `createCanvas()` 的 `onEditTypography(id, trigger)` 開啟設定面板，再呼叫 `inspector.openTypography?.(id)` 將焦點帶到預設選單。

### 插入含 HTML 錨點的元件

自訂插入流程可從 `@cluion/sigil-core` 匯入 `resolveHtmlIdConflicts(subtree, documentRoot)`。它會檢查結構化 `attributes` 的 HTML ID，為衝突的副本分配名稱，並調整子樹內的頁內連結及 HTML／ARIA ID 參照。元件的 Sigil 節點 ID 由 `cloneWithNewIds()` 負責。內建複製與貼上會先重建 Sigil 節點 ID。區塊面板會對區塊工廠傳回的節點處理 HTML ID 衝突。自訂 CSS 選擇器、富文字 HTML 與 shortcode 輸出仍由宿主維護。

## 同步、非同步與保存

| API                                                                         | 執行契約                                                                           |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `createApp(options)`／`createEditor(options)`                               | 同步建立並掛載；需要 DOM，不會代為等待 store load                                  |
| Engine 編輯、選取、undo／redo、`toJSON()`                                   | 同步；engine 本身沒有 `save()`                                                     |
| App／Editor `toJSON()`、`toHTML()`、`isDirty()`、`isSaving()`               | 同步；讀取與輸出不代表已寫入後端                                                   |
| App／Editor `save()`                                                        | `Promise<SigilDoc>`；等待該次保存完成，失敗 reject                                 |
| App／Editor `runCommand(id)`                                                | `Promise<boolean>`；未知或不可執行時為 `false`，成功執行為 `true`，命令失敗 reject |
| `ProjectStore.load()`／`save()`                                             | adapter 可同步或回傳 Promise；高階保存會等待 `save()`                              |
| `AssetStore.list()`／選用的 `upload(file)`                                  | 可同步或回傳 Promise。支援上傳時可選填 `uploadAccept` 和 `describeUploadError`     |
| `TemplateStore.list()`／`save()`／選用的 `remove(id)`                       | adapter 可同步或回傳 Promise                                                       |
| `SanitizeFn`、rich-text resolver、`RichTextAdapter.start()` 與 session 方法 | 同步；不能回傳 Promise 取代 HTML 字串或 session                                    |
| Shortcode `render`／`bind`、resolver `resolve`／`renderStatic`              | 同步；`bind` 可回傳 cleanup，非同步工作須由 context 與生命週期自行管理             |

App 與 Editor 共用保存契約：呼叫 `save()` 時擷取文件，單一實例依序寫入 store；成功後以提交當下的 tree 作為 checkpoint。存檔期間的新編輯仍為 dirty，undo 回到該 checkpoint 可恢復 clean。失敗不會清除 dirty，也不會讓後續重試永久卡住。`beforeSave` 可轉換保存 payload，但不會把轉換結果寫回 engine。

畫布文字已改動且游標仍在欄位時，`isDirty()` 會回傳 `true`。`save()` 會先取回此次輸入，再將文件交給 store。`toJSON()` 仍可純讀取文件樹。[畫布編輯與保存](./persistence.md)

初始文件先被視為 clean；這不證明它已存在於後端。首次建立文件的狀態、revision、備份與離頁策略由宿主追蹤。`isDirty()` 也不代表後端是否被其他分頁更新。單一實例的寫入佇列沒有跨分頁、跨使用者的版本衝突防護，宿主須在 adapter／後端實作 revision 或 ETag 的條件寫入。

App／Editor 沒有 `load()` API，也不會自動呼叫 `ProjectStore.load()`。請先 `await store.load()`、完成驗證，再傳 `doc` 建立實例。只有確認不存在才回傳 `null`；HTTP 失敗應拋錯，保存也必須檢查 `response.ok`。

預設的 JSON／Memory stores 保存於記憶體，不會自動寫入檔案、LocalStorage 或伺服器。`MemoryAssetStore` 的 object URL 也不是可跨重啟使用的永久素材網址。完整例子與錯誤處理見[文件保存](/guide/persistence)與[擴充機制](/guide/extensibility)。

`destroy()` 後，高階實例的新保存與尚未送出的排隊保存會 reject。已交給 adapter 的請求無法由 Sigil 撤回；卸載後不再回寫 UI 或觸發保存通知。宿主仍須管理自己建立的網路請求、訂閱及外部編輯器資源。

## Hooks 與低階工具

`EditorHooks` 的 callback 都是選用項，但執行時機及錯誤語意不同：

| Hook                                  | App／Editor 行為                                                                          |
| ------------------------------------- | ----------------------------------------------------------------------------------------- |
| `onSelect(id, { engine })`            | 同步通知；錯誤隔離                                                                        |
| `beforeSave(doc, { engine })`         | 可同步或非同步回傳轉換後文件；throw／reject 阻止寫入並使保存失敗                          |
| `afterSave(doc, { engine })`          | 已確認寫入後的通知，可回傳 Promise；通知錯誤不把成功寫入改成保存失敗                      |
| `onSaveError(error, { engine, doc })` | 通知保存前處理或 store 的失敗，含 UI／快捷鍵觸發的保存；自身錯誤隔離，不取代原錯誤        |
| `afterLoad(doc, { engine })`          | 初始文件掛載後通知，可回傳 Promise；同步的 `createApp`／`createEditor` 不等待它，錯誤隔離 |
| `beforeDestroy({ engine })`           | 同步卸載通知；錯誤隔離                                                                    |

`beforeSave`、store 與保存通知收到隔離的文件資料。呼叫者仍需處理 `save()`／`runCommand()` 的 rejection，不能只安裝 `onSaveError` 就省略 `await` 的錯誤處理。

低階工具保留自身的簽章與語意。例如直接呼叫匯出的 `runAfterSave()` 會等待 callback，且將其 rejection 傳給呼叫者；是高階保存協調器負責隔離它。`runOnSaveError()` 本身則會隔離通知失敗。不要把高階殼層的錯誤處理一律套用到所有 helper。

同樣地，`createTemplateLibraryController()` 的 `reload()`／`save()` 回傳 `Promise<boolean>`，以 `false` 表示未完成並更新 UI 狀態；這與 `ProjectStore.save()` 的 reject 契約不同。以各個公開介面為準。

## 擴充點與宿主責任

`AppOptions` 與 `EditorOptions` 均接受 `assets?: AssetStore`，可搭配文件 store、templates、blocks、shortcodes、rich text、hooks 與自訂 commands。既有 `basicBlocks` 的 record 形式與 `BlockDefinition[]` 都是受支援輸入。

`BlockDefinition.rootTag` 可提供區塊預期的 HTML 標籤。區塊庫據此在拖曳期間判斷清單能否接收它，放下時還會檢查工廠實際產生的元件。`@cluion/sigil-core` 的 `nativeListTag(node)` 可辨識直接子元件皆為 `li` 的原生清單（含空清單），回傳 `'ul'`、`'ol'` 或 `undefined`。`canPlaceListChild(parent, child)` 可檢查新增、移動或貼上時的清單父子關係。

自行組裝 `createPropsPanel` 或 `createInspector` 時，可將 `mayReloadListFrames(id)` 接到 `canvas.mayReloadListFrames?.(id) ?? false`。若切換清單標籤會使內嵌頁面重載，編輯者會先看到確認提示。`revealListSelection` 可接到 `() => canvas.revealSelection?.()`，讓作者從面板點選項目時能在畫布看見它。`createApp` 與 `createEditor` 會自動接上這兩個回呼。

將同一引擎的 `canvas.iframe` 傳入面板的 `canvasFrame`，圖片構圖就能根據畫布實際載入的照片與框尺寸顯示裁切結果。「原圖」仍可單獨使用。[圖片構圖操作](./responsive-styles.md#調整活動主圖的構圖)

樣式筆也使用 `canvasFrame` 讓作者在畫布挑選套用樣式的元件。若設定面板會遮住畫布，可用 `prepareStyleBrush` 暫時收起面板，並回傳接收 `returnToPanel: boolean` 的函式。作者確認或取消且仍在原元件與裝置時，面板以 `true` 通知宿主還原。改選元件、切換裝置或卸載時傳入 `false`。

`createApp` 的頁尾插圖入口接受圖片網址。`AppOptions.acceptsImageAttribute(name, value)` 可依宿主的保存規則檢查 `'src'` 或 `'alt'`，回傳 `false` 會在對應欄位提示作者修改。自組選圖器可在 `openMediaPicker` 提供同一個檢查函式及 `onInsertUrl(url, alt)` 啟用此分頁。選用既有圖片時仍會呼叫 `onPick(item)`。若是替現有元件選擇圖源，可改用 `onSelectUrl(url)`，網址表單會沿用該元件的替代文字。在此模式下，素材庫與本頁圖片的選擇也會經過 `acceptsImageAttribute('src', url)`。

`@cluion/sigil-ui` 提供 `collectPageImages(root, richText?)`。它依文件順序整理原生 `<img src>` 及在「平板版圖片」與「手機版圖片」指定的來源。同一圖片元件的多個裝置使用同一網址時只計一次。相同網址共用一筆結果，`id` 是第一次使用該來源的元件 ID。`uses` 記錄使用次數，`searchTerms` 包含各處的區段、圖層名稱、替代文字及檔名。回傳的 `locations` 保存各處的名稱、區段路徑、替代文字和來源類型。`variant` 為 `multiple` 時，`variants` 列出共用同一網址的圖源。自訂選圖介面可把這個函式接到 `openMediaPicker` 的選用回呼 `pageImages`，首次瀏覽本頁圖片時才讀取文件。宿主自行提供 `PageImage` 時可省略 `locations`。

若要讓選圖器定位到實際使用處，可將 `canvas.preparePageImageLocation` 傳給 `openMediaPicker`。定位使用位置的 `componentId`，連同當前圖源和可顯示的裝置一起檢查。選圖器會先關閉，再執行定位。覆蓋畫布的面板可由 `CanvasOptions.beforeRevealPageImage` 收起。

Studio 與嵌入版的圖片設定可批次替換同一個網址。`engine.replaceImageSources(expectedRoot, source, replacement, targets)` 接受已核對的元件 ID 與 `src`／`srcset` 屬性名稱。引擎會驗證目前的版本、原網址與鎖定邊界，才一起套用到原生圖片和可編輯的平板與手機圖源。每批替換只產生一步復原。

`engine.swapImageSourcesWithFocus(expectedRoot, first, second, focus)` 在同一步復原內交換兩個已核對的圖源，並套用指定裝置的裁切焦點。`first` 與 `second` 各是 `[id, attribute, source]`，`focus.positions` 使用實際圖片元件的 ID。當圖源在 `<source>` 時，焦點應指定同一個 `<picture>` 的 `<img>` 元件。

單張換圖可用 `engine.replaceImageSourceWithAlt(expectedRoot, source, replacement, [sourceId, attribute], { imageId, value }, focus)`，將圖源、變更後的替代文字與選用的裝置焦點寫入同一筆歷程。引擎會核對替代文字所屬的圖片，介面則會先檢查裝飾設定是否會讓連結或按鈕失去名稱。

素材卡可用 `AssetItem.thumbUrl` 顯示縮圖，「查看大圖」會讀取 `AssetItem.url`。若 `openMediaPicker` 提供 `currentUrl`，作者可將其他候選圖與目前圖源並列比較。

素材提供者可在 `AssetItem` 同時附上 `width`、`height`，以正整數像素記錄 `url` 指向的原圖尺寸。素材卡會顯示尺寸，並支援尺寸搜尋與方向篩選。省略尺寸的素材仍可預覽及選用。

宿主也可提供 `AssetItem.size`，以正整數位元組記錄 `url` 指向的原圖檔案大小。這項資料會用於素材排序和圖像比較。`MemoryAssetStore` 上傳時會帶入 `File.size`。

「最近選用」在同一個 `AssetStore` 實例內保留最多八個素材 ID。宿主可設定 `AssetStore.recentStorageKey`，以穩定的素材 ID 在同一瀏覽器的儲存範圍內保留紀錄。清單使用目前素材庫提供的項目。

批次匯入會依序呼叫同一個 `AssetStore.upload(file)`，每次只有一個上傳請求。宿主可用 `describeUploadError(error)` 控制該檔的提示及重試。已上傳的項目可在素材庫中預覽，`onPick` 會在作者選用圖片時觸發。關閉視窗時，選圖器會放棄未送出的檔案，忽略已送出請求的延遲回應。

自組畫布可提供 `CanvasOptions.imageFileDrop.replace(id, trigger, source, file)`，接收拖到可編輯圖片中央的單張檔案。`source` 是落點當下顯示的 `'default'`、`'mobile'` 或 `'tablet'` 圖源。可將參數交給 `inspector.replaceImage?.(id, trigger, source, file)` 開啟核對，並回傳關閉視窗的函式。原有 `imageFileDrop.open` 繼續處理插入位置與多檔拖放。

自組選圖器可在 `openMediaPicker` 提供 `onInsertGallery(photos)` 啟用相簿。作者確認後，回呼會依編排順序收到 `readonly MediaAlbumPhoto[]`，每項包含 `item: AssetItem`、`alt: string` 與 `caption: string`。回傳 `true` 或 `void` 表示成功；回傳 `false` 或給作者的錯誤訊息會保留草稿。單張選用仍走原本的回呼。

宿主可設定 `customizeAlbumLayout: true` 啟用欄數、間距與裁切比例調整。作者有自訂設定時，`onInsertGallery(photos, layout)` 的第二個參數 `MediaAlbumLayout` 可包含 `columns`、`gap` 和 `photoRatio`。欄數依 `desktop`、`tablet`、`mobile` 分別指定為 `1` 到 `4`，未指定的裝置使用自動欄數。`gap` 可為 `'compact'`、`'standard'` 或 `'spacious'`。`photoRatio` 可為 `'1 / 1'`、`'4 / 3'`、`'16 / 9'` 或 `'3 / 4'`。省略 `photoRatio` 時沿用原始比例。使用 `insertPhotoAlbum` 的宿主可直接把 `layout` 傳入該函式的 options。

有使用裁切比例時，個別照片可包含 `cropFocus: { x, y }`。兩軸為 `0` 到 `100` 的 `object-position` 百分比，省略時採用置中。`insertPhotoAlbum` 和 `insertPhotoAlbumAt` 會把這些座標寫入各張照片的基礎樣式。

Studio 與嵌入式編輯器提供 `runCommand('adjust-album-layout')`。選取格線相簿內的照片後，自組工具列可用 `canvas.canAdjustAlbumLayout?.()` 查詢狀態，再呼叫 `canvas.adjustAlbumLayout?.(trigger)` 開啟各裝置的預覽與設定。使用 `createEngine` 時可在同一視窗統一相簿的裁切比例。套用時會以單一文件編輯更新已調整的欄數、間距和裁切比例。

Studio 預設將相簿插入頁尾。`AppOptions.acceptsGalleryCaption(text)` 可檢查個別圖說。`validateGalleryDocument(doc, operation)` 收到變更後的完整文件副本，宿主可檢查節點數與儲存容量。新增整個相簿或在既有相簿補入照片時，`operation` 為 `'insert-album'`，從圖片設定編輯既有頁面的圖說時為 `'edit-caption'`。回傳 `undefined` 接受變更，或回傳字串在原表單提示作者修正。

Studio 與嵌入式編輯器提供 `runCommand('add-album-photos')`。選取相簿內的原生圖片後，從指定照片的後方加入一批照片。自組面板可使用 `inspector.canAddAlbumPhotos?.()` 和 `inspector.addAlbumPhotos?.(trigger)`，或在 `createPropsPanel` 回傳的 handle 上呼叫同名方法。兩個面板的 `onAlbumPhotosAdded(count)` 可在成功後顯示新增數量。

自組選圖器可傳 `galleryDestination: { albumName, photoLabel }` 和 `onInsertGallery(photos)`，直接進入新照片的多選流程。確認前可再次排列與編輯，提交回傳錯誤時保留草稿。若宿主允許編輯期間換圖，可在目的地提供 `hasChanged()` 和 `confirmChange()`。前者判斷原照片是否已更新，後者在作者核對時回傳新的 `{ albumName, photoLabel }`。作者仍需再次確認加入。若要在頁尾建立新相簿，可從 `@cluion/sigil-ui` 呼叫 `insertPhotoAlbum(engine, photos, { name, canInsert, validateGalleryDocument })`。

`createEditor`、`createInspector` 與 `createPropsPanel` 也可傳入這兩個檢查函式。選取原生 `figure` 中的單張圖片即可新增、修改或移除純文字 `figcaption`，專用圖片連結或響應式 `picture` 包住的圖片也適用。具有格式化子內容的圖說會保留原有的編輯方式。

Studio 和嵌入式編輯器均支援 `runCommand('page-color-replace')`。自組介面可從 `@cluion/sigil-ui` 匯入 `openPageColorDialog({ mount, engine, device, canvasFrame, initialColor, acceptsColorValue, acceptsStyleDeclaration, onClose })`。選填的 `canvasFrame` 指向已掛載的編輯畫布，提供後即可在換色對話框內預覽整頁，以及檢查受影響文字換色前後的對比。

`initialColor` 可預選來源色，`acceptsColorValue` 檢查新色值，`acceptsStyleDeclaration(property, value)` 檢查換色後整條 CSS 宣告的值。任一勾選的宣告不符合宿主限制，整次套用就會暫停。`onClose(changed)` 回傳實際改動的元件數，取消時為零。回傳的 `close()` 可在切換裝置或卸載時關閉視窗。

透過 `app.runCommand('page-image-alt')`、`editor.runCommand('page-image-alt')` 或 `openPageImageAltDialog({ mount, engine, i18n, richText, acceptsImageAttribute, onReveal, onClose })` 可以開啟逐張圖片的替代文字檢查。自組宿主可用 `onReveal(id)` 將選取移到畫布，並用回傳 handle 的 `close()` 在退出編輯時關閉視窗。`onClose(reason)` 的值為 `done`、`reveal` 或 `dismiss`。檢查器遵循元件與祖先的鎖定狀態，套用前會再次核對圖片來源和原有描述。

`app.runCommand('repair-page-links')` 與 `editor.runCommand('repair-page-links')` 開啟頁內連結修復。自組介面可從 `@cluion/sigil-ui` 匯入 `openLinkRepairDialog({ mount, engine, i18n, richText, trigger, onClose })`。提供畫布的富文字 resolver，讓修復視窗辨識由宿主管理的內容。使用者關閉時，`onClose` 收到 `'done'`。宿主呼叫回傳物件的 `close()` 時，則收到 `'dismiss'`。內建引擎會把整組修復存成一筆歷史紀錄。自訂引擎需實作 `Engine.updateLinkAttributes` 才能套用。

`openPageQualityDialog` 的 `onVisitLinkName(id, device, resume)` 可搭配 `createLinkNameReviewVisit({ mount, engine, canvas, i18n, canReturn, prepareReturn })`。把回呼的三個參數和重開檢查的函式傳給 `visit(id, device, resume, reopen)`，控制器會定位連結並提供返回按鈕。返回時，控制器會恢復原本的畫布寬度，再將 `resume` 傳給 `reopen`。以 `linkNameResume: resume` 重開檢查即可接續原查詢及裝置篩選。沿用 `onRevealLinkName(id, device)` 的宿主可繼續只接收畫布定位事件。

Studio 與嵌入式編輯器可從多選圖層的動作選單批次修改原生連結的目的地。`engine.updateLinkDestinations(expectedRoot, updates)` 接收元件 ID 對應的 `{ name, value }`。傳入現有的 `href` 屬性名稱與新目的地，保留原本的大小寫。引擎會核對文件快照、鎖定狀態和目的地格式，並以一步復原套用整批變更。`isLinkDestination(value)` 可用於驗證目的地格式。

`AppOptions.prepareDownload(doc, signal)` 可選填，接收開啟匯出視窗時的文件副本，回傳準備好的 `SigilDoc` 或 `Promise<SigilDoc>`。例如 Laravel 會把本站照片內嵌到下載的 HTML。關閉對話框或銷毀 App 會觸發 `AbortSignal`。處理失敗時，使用者可重試或依原網址下載。HTML 片段及 `toHTML()` 都以原文件輸出。匯出視窗的「完整 HTML」在下載前顯示原文件產生的網頁，下載後則顯示實際下載的 HTML，也可直接複製。

Studio 和嵌入式編輯器可執行 `runCommand('page-metadata')`，修改讀者的分頁標題與頁面摘要。Studio 在匯出視窗也提供入口。結果保存於 `meta.seoTitle` 與 `meta.description`，可分別填 120 與 320 個 Unicode 字元。Studio 下載完整 HTML 時，會將兩者寫入頁首。分頁標題留空時，依序使用宿主的 `getExportTitle`、文件名稱、根元件名稱與預設標題。

可選填 `meta.canonicalUrl`、`meta.shareImageUrl` 與 `meta.shareImageAlt`。Studio 會將有效的正式網址寫成 `rel="canonical"`。正式網址和分享圖片網址齊備時才輸出 Open Graph 卡片的標記；圖片描述最多 320 個 Unicode 字元。自行驗證文件的宿主可用 `readPageMetadataUrl` 檢查並正規化 HTTP 或 HTTPS 網址。

在同一個視窗選擇 PNG 可預覽分頁圖示。套用後，正規化的 32 × 32 PNG 會儲存在 `meta.icon`，並內嵌到 Studio 下載的完整 HTML，離線開啟時仍可讀取。原圖可為 1 MB 以內、最長邊 1024 px 的 PNG。

嵌入式宿主可從 `toJSON().meta` 取得這些欄位。自訂介面可從 `@cluion/sigil-ui` 呼叫 `openPageMetadataDialog({ mount, engine, i18n, trigger, onClose })`，也可先讀取 `engine.toJSON().meta` 並作為 `engine.updatePageMetadata(expected, patch)` 的基準。更新物件可只包含有變更的欄位，文字欄位可用空字串清除，圖示可傳 `{ icon: undefined }` 清除。成功更新以一步復原記錄，並透過 `metadata` 事件通知訂閱者。`isPageMetadataText`、`PAGE_METADATA_LIMITS` 和 `readPageIcon` 可用於宿主輸入驗證。

`engine.restorePageFields?.(expected, { components, metadata })` 可把多個元件與頁面資料的欄位放入同一筆歷程。`expected` 使用審查時的 `engine.toJSON()`，`components` 以元件 ID 對應 `RestoreComponentChanges`，`metadata` 為可選的 `PageMetadataPatch`。審查版本過期或任一目標已鎖定時，整批取消。採用自訂 `Engine` 的宿主可藉此提供跨元件還原。

`engine.previewPageFields?.(expected, edits)` 接受同一組 `PageFieldEdits`，回傳套用後的文件供預覽。預覽期間文件、選取與歷程維持原狀。若無法套用整批欄位，回傳 `undefined`。

`engine.previewPageEdits?.(expected, edits)` 與 `engine.applyPageEdits?.(expected, edits)` 接受同時含欄位修改、搬移、移除及插入的 `PageEdits`。欄位修改先套用，再依序處理 `moves`、`removals` 和 `insertions`。同容器搬移的 `index` 以移出該元件後的容器為準，插入的 `index` 則以已完成搬移、移除及先前插入後的容器為準。任一來源或目的地不合法、元件 ID 衝突或快照已變更時，整批都會拒絕。成功套用會產生一步復原。

Studio 與 SDK 可執行 `runCommand('page-reading-settings')`，搭配預覽設定頁面內容語言與閱讀方向。自訂介面可將 `section: 'reading'` 傳給 `openPageMetadataDialog`。`meta.language` 接受最多 255 個字元的 BCP 47 語言標籤，`meta.direction` 接受 `'ltr'` 或 `'rtl'`。畫布、裝置比較與 Studio 下載的完整 HTML 會採用這些資料。留空語言或選取預設方向會移除對應設定。宿主可用 `isPageLanguageTag` 與 `isPageDirection` 驗證輸入。

`RichTextAdapter` 透過同步的 resolver 讀取內容，`start(context)` 回傳含 `focus()`、`getValue()`、`destroy()` 的 session；session 應能安全重複清理。啟用 rich text 時必須提供同步 `sanitize`，目前這個配對要求會在執行期檢查，並未由 options 型別完全表達。見[Rich text adapter](/guide/rich-text)。

Shortcode 的 template、`render` 與 `bind` 是宿主信任的程式碼，並非不受信任外掛的隔離環境。動態字串必須依上下文 escape 或 sanitize。`bind` 中的非同步工作應使用 `ctx.abort` 或 cleanup；需追蹤 props 更新時，在 `ctx.effect()` 內讀取 `ctx.props`，不要把先前解構的值視為持續響應。

宿主負責權限、登入、CSRF、輸入驗證、持久保存、衝突處理、素材 MIME／大小／URL 驗證，以及與自身 CSP 一致的 HTML 清理策略。Sigil 的型別、HtmlPolicy 與 iframe 不構成整個應用的安全邊界。`toHTML()` 提供同步的 static／hydrated 輸出；hydrate 所需 shortcode 定義及執行資源也由宿主供應。詳見[安全設計](/guide/security)。

## DOM、CSS 與實作細節

以下屬於可依賴的公開介面：

- 公開 handle 明列的成員，例如 `CanvasHandle.iframe`，以及其方法與回傳的 cleanup。
- `tokens.css` 入口內宣告的 `--sigil-*` token 名稱及用途；目前契約清單記錄 32 個 token。預設色值、尺寸及外觀可在保持用途的前提下調整。
- 產品殼層 `.sigil-app` 的 token 作用域，以及公開 `applyTheme()` 記載的 `.sigil-theme-dark` 主題 class。
- 文件輸出與對應 hydrate／responsive stylesheet 的互通行為。既有 `data-shortcode`、`data-props`、`data-sigil-id`、`data-sigil-r` 等協定用途不因屬於 DOM attribute 而自動失去相容性承諾。

其餘未記載的工具列 DOM 層級、面板子節點、選取框、CSS selector、測試定位方式、生成 ID 的具體字串、attribute 排列與 HTML 空白格式，均不保證固定。不要把所有 `.sigil-*` 或 `data-*` 都當成額外的擴充 API；自訂 UI 應優先使用公開 handle、options、commands 與 tokens。

原始碼的私有 helper、未匯出模組、demo fixture、視覺截圖 baseline 及效能測量值也不是 package API。這不排除它們具有品質驗收用途，僅表示消費端不應依賴其內部形狀。

## 消費端契約驗證

在 repository 根目錄先建立新的套件產物，再執行：

```sh
pnpm build
node scripts/check-public-api.mjs
```

檢查器把各 package manifest 的 `files` 所列產物複製到隔離的暫存消費端，不複製工作區的 `src/index.ts`，也不繼承根目錄 tsconfig 的 source `paths`。它會：

1. 分別用 TypeScript `Bundler` 與 `NodeNext` resolution、`skipLibCheck: false` 編譯 `tests/public-api/consumer.ts`。
2. 確認 7 個根入口的型別來自宣告的 `dist/index.d.ts`，並比對全部公開型別與值的名稱。
3. 實際載入 ESM 根入口、比對 runtime exports 與版本常數，確認 `tokens.css` 可解析且 token 清單一致。
4. 確認 14 個未公開的 `src/index.js`／`dist/index.js` 深層匯入遭 export map 拒絕。

Compile fixture 覆蓋核心型別與同步／非同步契約，不代表每個函式的完整行為都已測試。這項驗證也不會自動重建 `dist`，必須搭配前一步 build；它檢查的是 staged 發布檔案，不等於實際 registry 安裝、npm tarball、瀏覽器互動、SSR 或完整 `1.0` 發布驗收。封裝檢查、行為測試與使用者驗收仍須分別完成。
