# Laravel 活動頁編輯器範例

這是可在 Sigil monorepo 內執行的完整本機 Laravel app：登入後建立活動頁、編輯內容、上傳與選取圖片，並將文件和素材保存到 SQLite 與本機磁碟。前端使用 `createApp({ store, assets })`，後端提供 session 認證、owner 隔離、文件驗證與版本衝突保護。

這份範例直接使用 workspace 原始碼，可從桌面或手機編輯、另存及匯出完整活動頁。`await app.save()` 的保存契約屬於下一個尚未發布的 minor 變更，從 `0.20.x` 升級時請參閱[保存 API 遷移說明](../../docs/guide/persistence.md)。

## 環境需求

- Node.js **24 以上**、pnpm **10.27.0**，依根目錄 `package.json`。
- PHP **8.3 以上**、Composer 2，以及 GD、Fileinfo、PDO SQLite extensions；其餘 Laravel 所需 extensions 由 Composer 檢查。本機已在 PHP **8.3.36** 與 **8.5.12** 實際驗證。
- Composer lock 固定 Laravel **13.36.0** 與 PHPUnit **12.5.36**。
- 此範例只支援 **SQLite**。PHP 程序需要能寫入 `database/`、`storage/` 與 `bootstrap/cache/`。

圖片上傳的應用程式上限為 4 MiB。請先用 `php --ini` 找到 CLI 使用的設定，確認 `upload_max_filesize` 至少為 `4M`、`post_max_size` 大於 `4M`，例如 `8M`；變更後重啟伺服器。PHP 預設常見的 `upload_max_filesize=2M` 會先於應用程式拒絕較大的檔案。只在 `php artisan serve` 前加上 `php -d ...` 不會將該設定傳給它建立的 PHP server 子程序。

## 安裝與啟動

先在儲存庫根目錄安裝並建置前端：

```bash
pnpm install --frozen-lockfile
pnpm --filter sigil-example-laravel build
```

Vite 會輸出 `examples/laravel/public/build/manifest.json` 與靜態資源。Blade 使用此 manifest，不需要另外啟動 Vite dev server。

接著進入 Laravel 目錄：

```bash
cd examples/laravel
composer install
test -e .env || cp .env.example .env
```

上述複製不會覆寫既有 `.env`。繼續前確認 `.env` 的 `DB_DATABASE=database/database.sqlite` 是這個範例專用的資料庫，`DB_URL` 留空，`APP_URL=http://127.0.0.1:4175`。不要將範例指向既有業務資料庫。

第一次安裝、`.env` 的 `APP_KEY` 尚為空值時執行：

```bash
php artisan key:generate
```

若已有 `APP_KEY`，保留原值；重新產生金鑰會使既有加密 cookie／session 失效。

建立 SQLite 檔案並執行 migration：

```bash
touch database/database.sqlite
php artisan migrate
php artisan sigil:user editor@example.test --name="Content Editor"
```

`touch` 不會清空既有檔案；`migrate` 會修改 `.env` 所指定的資料庫。帳號指令會以隱藏輸入詢問密碼，要求至少 12 字元、最多 72 bytes，並拒絕重複 email。沒有預設帳號或密碼。自動化可使用 `--password-stdin` 從標準輸入讀取單一密碼；不要把真實密碼放進命令參數、版本庫或紀錄檔。

啟動本機伺服器：

```bash
php artisan serve --host=127.0.0.1 --port=4175
```

既有範例升級時，請先在 `examples/laravel` 執行 `php artisan migrate`。Migration 會從既有文件補上可搜尋的頁面標題，舊活動也能直接找回。

開啟 [我的活動頁](http://127.0.0.1:4175/activities)，使用剛建立的帳號登入。清單只列出自己已儲存的頁面，最近儲存的排在最前面。此命令是本機開發伺服器，不是正式部署方式。`.env.example` 的 `SESSION_SECURE_COOKIE=false` 對應本機 HTTP；正式 HTTPS 宿主需要自己的部署與安全設定。

修改前端時，在另一個終端機從儲存庫根目錄執行：

```bash
pnpm --filter sigil-example-laravel dev
```

這會持續重建靜態資源；完成後手動重新整理瀏覽器。

## 完成一張活動頁

1. 在「我的活動頁」按「新增活動頁」，填寫活動名稱，再按「建立活動頁」儲存範本。之後可從編輯器左上角回到「我的活動頁」，以儲存後的活動標題找回頁面。直接開啟既有的 `/editor/{key}` 網址仍受支援。
2. 在畫布點選活動標題或圖片。在手機上，點底部的「編輯」和元件名稱會直接打開內容欄位；「更多工具」可切換裝置。樣式面板的「內距」可以選擇緊湊、標準、寬鬆，也可輸入自訂值。
3. 選取圖片區塊，從素材面板上傳或選取圖片。素材保存成功後才會回傳持久化網址。
4. 按儲存，等待成功狀態，再重新整理確認內容與圖片仍存在。按「預覽」檢查連結及排版。手機可從「更多工具」匯出 HTML。「下載 .html」會將本活動使用的範本圖與本站上傳照片放進檔案，可離線開啟。自己貼入的其他圖片網址需要連線。
5. 在另一個分頁開啟相同 page key，先讓一個分頁儲存，再從舊版本儲存，確認衝突提示與本機內容保留。

在桌面或手機的「圖層」面板展開「切換活動頁」，會先列出最近儲存的十份活動。輸入名稱、頁面標題或活動代碼即可搜尋自己的所有活動。可繼續載入下一批，或按「所有活動頁」帶著搜尋詞開啟完整清單。另存副本或從備份還原後，如果活動名稱和頁面標題不同，結果會同時列出兩者。

要把一組圖層用到另一份活動，在原頁「圖層」按「多選」，選取同一容器內的圖層後按「複製圖層」。在同一瀏覽器分頁切換活動，按「貼上暫存圖層」，搜尋目的地並選擇放在容器開頭或結尾。副本沿用來源順序，組內的頁內連結會跟隨副本，可整批復原。暫存會在登出或關閉分頁後清除。

清理一組圖層時，按「刪除所選」。確認視窗會顯示所選圖層，以及保留的連結或其他參照有幾處會失去目標。若包含鎖定子圖層，需先解鎖。刪除後可用一次「復原」取回整批圖層。

也可在桌面畫布按住 Shift 點選同容器元件，從任一已選元件拖曳整批。手機可先在圖層面板多選，再關閉面板看畫布上的選取範圍。從畫布按「圖層動作」可回到同一組圖層的複製、移動與刪除入口。

多選後可按「組成容器」，輸入名稱並選擇一般、水平或垂直排列。確認視窗會說明容器的位置及哪些中間圖層會留在容器外。按一次「復原」可恢復原有的同層順序。

在「圖層」多選後也可按「裝置顯示」，分別調整桌面、平板與手機的顯示方式。可先檢查每種裝置會顯示或隱藏多少圖層，再一次套用。選「保留原設定」會保留該裝置上各圖層原有的差異。

在圖層樹按住 Shift 點選或搭配上下鍵，可延伸同層選取。手機可先在多選模式選一列，再按「選取同層」選取同一鎖定區間內的圖層。

整理草稿時，可在「我的活動頁」按該列的「改名」，或在編輯器的「頁面選項」選「重新命名活動」。例如把工作區命名為「編輯部十二月審稿」，讀者仍會在頁面與下載的 HTML 看到原有標題。改名後沿用原網址，畫布上的修改可繼續編輯，再按「存檔」。選「沿用頁面標題」可恢復以儲存後的標題顯示。

選取畫布元件後可直接複製、刪除或選取父層。左側「新增區塊」支援點選加入頁尾及拖放到指定位置。

`/editor/activity` 的 `activity` 是文件 key，也可開啟 `/editor/summer-event`。key 限英數開頭，後續可含英數、點、底線及連字號，總長最多 120 字元。同一 key 在不同帳號下是不同文件。

要從目前的活動開始規劃下一場，可在頁首「頁面選項」選「另存副本」，命名後按「儲存副本」，再從新分頁開啟。我的活動頁會以副本名稱列出新草稿，內文標題、桌面與手機照片、連結與尚未儲存的編輯都會一起帶入。原稿持續使用自己的儲存版本及復原紀錄。

收到 **409** 時，可按提示旁的「另存目前修改」保留手上的版本，再重新載入原稿查看另一分頁的修改。也可按「下載內容備份」匯出 JSON。重新載入會捨棄目前尚未儲存的修改。401／419 表示需要重新登入，請先下載備份。

### 繼續分頁暫存草稿

編輯活動時，未存修改會暫存在目前的瀏覽器分頁。使用瀏覽器重新整理或在同一分頁返回活動時，如果伺服器版本與草稿相符，可按「繼續編輯草稿」，核對後再按「存檔」。若伺服器已有較新的版本，請先「下載草稿備份」，即可從「我的活動頁」另建活動並保留兩份內容。讀取伺服器失敗時也可以下載已有的暫存。

暫存適用於目前登入的同一分頁。需要留下可攜副本時，可使用 JSON 備份。頁面選項內的「重新載入」仍會在確認後捨棄未存修改，登出也會先詢問是否清除分頁暫存。

### 從 JSON 備份繼續編輯

在編輯器的「頁面選項」按「下載內容備份」可保留目前畫布上的修改，包括剛輸入的文字。若輸入法仍在組字，請先確認文字再下載。

1. 到「我的活動頁」按「從備份還原」，選取或拖入先前下載的 `*-backup.json`。
2. 核對標題、章節、元件與圖片數量，填寫新活動的名稱。
3. 按「建立新活動」，成功後按「開啟活動」繼續編輯，或按「返回清單」查看新活動。

既有的版本 1 備份也能使用。新活動從自己的第一版開始，保留備份裡的正文標題、版面、樣式與連結。原活動先前的儲存版本會保留。JSON 保存的是圖片網址，還原時仍需能讀取該網址的圖片；若要移轉整個站點，請一併保留媒體檔案與對應的資料庫紀錄。

## 文件與素材契約

所有文件與素材清單／上傳路由都在 `routes/web.php` 的 `auth` group，使用 session 與 Laravel CSRF middleware。前端請求使用同源 credentials，寫入另帶 Blade 提供的 `X-CSRF-TOKEN`。

| 請求                                        | 成功回應                                             | 行為                                                                                                                       |
| ------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `GET /activities`（Accept JSON）            | `{ "pages": [{ "key": "...", "title": "..." }] }`    | 只列出登入者的活動，預設為最近十張                                                                                         |
| `GET /sigil/pages/{key}`                    | `{ "revision": 1, "doc": { ... } }`                  | 僅讀取登入者的文件；不存在才回 404                                                                                         |
| `PUT /sigil/pages/{key}`                    | `{ "revision": 2 }`                                  | 請求為 `{ "baseRevision": 1, "doc": { ... } }`                                                                             |
| `PUT /sigil/pages/{key}/name`               | `{ "workspaceName": "...", "documentTitle": "..." }` | 送出 `{ "baseName": null, "name": "審稿版" }`。兩個欄位均可為 `null`，代表沿用頁面標題。                                   |
| `PUT /sigil/pages/{key}/copies/{requestId}` | `{ "key": "copy-…" }`                                | 以 `{ "name": "副本名稱", "doc": { ... } }` 建立登入者的獨立文件，首次成功回 201，重送相同請求回 200。                     |
| `PUT /sigil/restores/{requestId}`           | `{ "key": "restore-…" }`                             | 以 `{ "name": "新活動名稱", "doc": { ... } }` 建立登入者的活動，毋須提供原活動的 key。首次成功回 201，重送相同請求回 200。 |
| `GET /sigil/assets`                         | `AssetItem[]`                                        | 僅列出登入者上傳的素材，不暴露磁碟路徑                                                                                     |
| `POST /sigil/assets`                        | `AssetItem`，HTTP 201                                | multipart form 的 `file` 欄位                                                                                              |
| `GET /sigil/media/{uuid}`                   | 圖片 bytes                                           | **公開讀取**；知道網址者不必登入                                                                                           |

`GET /activities` 接受 `q` 與 `page`。搜尋字詞以空白分隔，每個詞都須符合名稱、頁面標題或代碼中的一處。`Accept: application/json` 搭配 `picker=1` 時，每筆活動另外包含 `documentTitle`，回應的 `hasMore` 表示還有下一批。

目錄使用 `directory=1` 取得同一頁搜尋結果及每筆的 `named`、`updatedAt`、`updatedLabel`。改名以舊的工作區名稱比對，同名衝突回 `409 rename_name_taken`，已有其他視窗改名時回 `409 rename_conflict` 與最新名稱。改名和內容存檔各自確認，文件 revision 與最後儲存時間僅隨內容存檔更新。

首次保存使用 `baseRevision: 0`，成功建立後回傳 revision 1 與 HTTP 201；owner 與 key 的唯一約束防止兩個首次保存互相覆寫。後續更新以同一條 SQL 同時檢查 owner、key、revision 並更新，成功回 HTTP 200。舊 revision 回 409，其他資料庫故障保留為伺服器錯誤，不偽裝成衝突或不存在。

另存副本使用獨立的 UUID 作為 `requestId`。第一次提交的回應遺失時，可重送同一份內容及名稱取得原副本的 key。讀取副本的 `GET /sigil/pages/{key}` 會另外回傳 `workspaceName`，供宿主顯示其名稱。

HTTP adapter 只將載入時的 404 視為新文件；其他錯誤中止載入。宿主先 `await store.load()`、檢查回應，再建立 App；App 本身沒有遠端 `load()` API。初始範本也必須成功寫入，才能把它視為已保存內容。

`app.toJSON()` 是隔離的純快照，**不會寫入**；保存請使用 `await app.save()`。`isDirty()` 與 `isSaving()` 分別表示未保存修改與寫入狀態。保存期間繼續編輯，不會因較早的寫入完成而錯誤清除 dirty。`0.20.x` 依賴 `toJSON()` 觸發保存的呼叫者需要遷移，完整說明見[保存、載入與遷移](../../docs/guide/persistence.md)。

### JSON 物件不能轉成陣列

文件使用 Sigil version 1。以下是可接受的最小文件範例：

```json
{
  "version": 1,
  "root": {
    "id": "root",
    "type": "section",
    "attributes": {},
    "style": {},
    "responsiveStyles": {},
    "children": []
  },
  "meta": { "title": "活動頁", "device": "desktop" },
  "stylesheets": []
}
```

`style`、`attributes`、`responsiveStyles` 等 map 即使為空也必須是 `{}`，`children` 與 `stylesheets` 是 `[]`。Controller 從 raw JSON 解碼成 `stdClass`，model 使用 `object` cast，保留這項差異。改用 `$request->all()` 或 PHP array cast 再寫回會使空 map 變成空陣列。經本範例驗證接受的 `stylesheets` 會依序套用在編輯畫布與下載頁面。例如可在文件樣式表設定工作坊主圖的預設構圖，再以元件的 `responsiveStyles.mobile` 調整手機版本。

### 圖片保存與公開範圍

僅接受實際可解碼的 PNG、JPEG、WebP，單檔最多 4 MiB、寬高各最多 4096 px；拒絕 SVG、偽造圖片及超限檔案。檔名使用隨機 UUID，bytes 存在 `storage/app/private/sigil-media/`，透過 controller 回傳圖片內容及正確 MIME、`nosniff` header，不需要 `storage:link`。

**上傳圖片對外可讀，請只使用可公開的素材。** 只有素材清單與上傳操作限本人。資料庫寫入失敗會清理該次上傳的檔案。要備份可繼續編輯的活動，請同時保存 SQLite 資料庫與圖片檔案。

選取工作坊封面，在圖片設定按「選擇手機圖片」，即可替 480 px 以下的螢幕指定另一張照片。兩張照片共用替代文字。按「沿用預設圖片」可恢復原本的封面。儲存後重開活動頁會保留這項設定。

下載 HTML 時，範例會將桌面與手機使用的本站上傳照片和內建封面寫入下載檔。每張最多 4 MiB，內嵌素材的原始大小合計最多 16 MiB。相同圖片只讀取一次，每個使用位置各計入一次。若準備失敗，可重試，或選「依原網址下載」。原網址版及複製的 HTML 片段若含有本站相對路徑，請放回原網站使用。

## 驗證與安全邊界

`SigilDocumentValidator` 是此範例對原生區塊的接收規則，並非完整 Sigil 格式的通用驗證器：

- 支援 `section`、`column`、`text`、`image`、`button`；檢查 version、遞迴結構、唯一 ID、欄位型別，以及 tag、attributes、URL、CSS allowlist。
- 預設文件上限為 1 MiB、32 層、5,000 個元件。編輯器與備份預覽使用宿主設定的 `sigil.document.max_bytes`。變更深度或節點上限時，需同步調整前端驗證與共享測試資料。
- 新增原稿與另存副本的整個 request body 都須在大小上限內。更新既有文件時，若請求超過該上限，緊湊 JSON 可另外使用實際版本號及包裝欄位所需的 bytes。這讓已達上限的內容仍能儲存等長修改。
- 還原時依文件緊湊 JSON 的 UTF-8 大小檢查同一上限，原本下載檔的排版空白不佔文件額度。還原請求另為活動名稱與 JSON 包裝保留 1,024 bytes。
- 拒絕事件屬性、危險 URL、未允許的 CSS，以及此範例未支援的 shortcode／自訂節點。新增區塊時需要同步擴充驗證與測試。

登入會更新 session ID，登出會使 session 失效並更新 CSRF token；登入及上傳均有限流。此範例沒有註冊、忘記密碼、角色管理或多因素認證流程。

安全 middleware 提供 CSP、`X-Content-Type-Options: nosniff`、Referrer Policy，以及編輯頁／API 的 `private, no-store`。CSP 限制同源腳本、連線及 iframe，圖片允許同源與 HTTPS，並啟用 Sigil 的 Trusted Types policies；樣式仍允許 inline style。Laravel 13 的 CSRF middleware 可能接受可信同源來源訊號，否則檢查 token；範例仍主動送出 token，沒有停用 CSRF。這些措施不取代文件驗證與[Sigil 安全模型](../../docs/guide/security.md)。

## 測試與目前證據

PHP 測試會重建測試資料表，**只能對獨立測試資料庫執行**。目前 `phpunit.xml` 固定 `APP_ENV=testing`、SQLite `DB_DATABASE=database/sigil_testing`、空 `DB_URL`，與開發用的 `database/database.sqlite` 分離。不要改成開發資料庫、共用檔案或正式資料庫，也不要使用 Laravel 的已快取設定執行測試。

於 `examples/laravel` 使用儲存庫提供的安全入口。它會核對 `.env`、`phpunit.xml` 與 Laravel 實際解析的資料庫，拒絕設定快取、共用資料庫及不安全的路徑；測試檔不存在時以不覆寫的方式建立：

```bash
php scripts/test.php --check-only
php scripts/test.php tests/Feature
php scripts/test.php tests/Unit/SigilDocumentValidatorTest.php
```

`composer test -- --testsuite=Feature` 也會使用相同入口。若 PATH 中已有本機 `safe-laravel-test`，入口會沿用它；其他使用者不需要安裝這個個人工具。不要繞過資料庫檢查直接執行 PHPUnit。

HTTP adapters 的 Vitest 測試可從儲存庫根目錄執行：

```bash
pnpm exec vitest run --config examples/laravel/vitest.config.ts
pnpm --filter sigil-example-laravel typecheck
```

瀏覽器與真 HTTP 驗證使用獨立入口，不會讓一般 Vite E2E 依賴 PHP：

```bash
pnpm --filter sigil-example-laravel build
pnpm exec playwright install chromium
pnpm test:laravel:e2e
```

啟動器只綁定 `127.0.0.1:4185`，每次建立新的暫存 SQLite、storage 與測試帳號，結束後清理。它不重用既有伺服器或開發資料庫；測試用密碼只對該次暫存帳號有效。PHP server 明確設定 `upload_max_filesize=4M`、`post_max_size=8M`。

2026-10-23 的本機證據（SQLite、macOS Chromium）：

- Feature **23 案／174 assertions**、文件驗證 Unit **124 案／236 assertions**、前端 adapters **55 案**通過。
- 最低 PHP 版本以 **8.3.36** 實際執行安全測試入口，**147 案／410 assertions** 全數通過，`composer check-platform-reqs` 通過；同一版本的 **5 個端到端／真 HTTP 案例**亦全部通過。
- **5 個端到端／真 HTTP 案例**通過：登入、範本建立、Undo／Redo、圖片上傳與原始 bytes 重載、Mobile 樣式編輯與保存、預覽錨點、HTML 匯出、409 備份與確認重載、503 重試、匿名權限及 CSRF 拒絕。
- 真 HTTP 上傳超過 2 MiB 的合法 PNG 成功，匿名讀取可取得相同原始 bytes；缺失或錯誤 CSRF token 被拒，非法文件不覆寫既存版本。
- 在不含原有 `.env`、vendor、node_modules 或資料庫的暫存來源副本，完成依 lock 安裝、建置、migration、stdin 建帳與 HTTP 登入；pnpm 使用複製的快取，並非全冷快取下載驗收。Composer audit 未回報已知公告或 abandoned packages。

2026-11-24，PHP 8.3.37 與 8.5.13 各通過 **148 案／429 assertions**。兩個版本各通過 **8／8** 個 Chromium 活動頁及真實 HTTP 案例，包含儲存後重新開啟、下載 HTML 後在手機尺寸點選頁內連結，以及切回桌面確認排列。

2026-11-24 的工作樹中，三個引擎的活動頁各 **6／6** 通過；連同 demo、保存及安全流程的完整矩陣為 **78／78**，實際版本與平台見[瀏覽器支援](../../docs/guide/browser-support.md)。[效能量測](../../docs/guide/performance.md)另有 100／1,000／5,000 節點的本機證據；5,000 節點 fixture 超過此範例的 1 MiB 接收界限，不能據此宣稱該文件可在 Laravel 保存。

2026-10-23 首個候選的 [CI run 39952171811](https://github.com/cluion/sigil/actions/runs/39952171811) 七個 jobs 全部成功，包含 PHP 8.3／8.5 各自的 PHP、adapters、型別／build 與 5 案瀏覽器／真 HTTP 驗證；Linux 三引擎矩陣為 45／45，零 skipped／flaky／retry。候選 head 與實際 merge checkout 的完整 SHA 見[交付記錄](../../RELEASING.md)；後續 commit 須確認自己的 CI。

真實使用者 [15 分鐘任務驗收](../../docs/guide/usability-check.md) 目前尚未安排，保留待驗收，不以自動化測試替代。固定版本交付、正式部署與備份復原演練也不在本次已驗證範圍。

## 實作入口

- [Web routes](routes/web.php)、[帳號 CLI](routes/console.php)
- [文件 Controller](app/Http/Controllers/SigilPageController.php)、[文件驗證](app/Support/SigilDocumentValidator.php)
- [素材 Controller](app/Http/Controllers/SigilAssetController.php)
- [前端入口](resources/js/sigil-editor.ts)、[HTTP ProjectStore](resources/js/http-project-store.ts)、[HTTP AssetStore](resources/js/http-asset-store.ts)
- [Getting Started](../../docs/guide/getting-started.md)、[App API](../../packages/app/README.md)
