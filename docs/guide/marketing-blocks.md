# 官方行銷區塊

`@cluion/sigil-blocks` 除了基礎 section／text／image／button／column，也提供可直接加入 BlocksPanel 的產品級行銷區塊。

## Hero

```ts
import { basicBlockDefs, blockHero, marketingBlockDefs } from '@cluion/sigil-blocks'
import { createApp } from '@cluion/sigil-app'

const app = createApp({
  mount: '#app',
  blocks: [...basicBlockDefs, ...marketingBlockDefs],
})

const hero = blockHero({
  eyebrow: '新功能',
  title: '更快建立漂亮頁面',
  description: '使用清楚的區塊與直覺流程，建立適合各種裝置的內容。',
  ctaLabel: '免費試用',
  ariaLabel: '產品介紹',
})
```

Hero 是一般 `ComponentNode` 子樹，不是不可拆解的 HTML template：

```text
section 主視覺
├─ span 眉標
├─ h1 主標題
├─ p 說明
└─ button 主要行動
```

每個節點都有獨立 id，可在圖層、畫布與屬性面板分別編輯。`style` 提供 Desktop 基礎，`responsiveStyles` 覆寫 Tablet／Mobile；`toHTML()` 會輸出相同語意標籤與 media rules。

## 特色卡片

在區塊庫搜尋「特色卡片」，可直接預覽並加入一組活動亮點。畫布上的標題、說明和卡片內容可逐一修改。卡片依容器寬度自動排成最多三欄，放進窄欄也會自動換行。匯出的 HTML 使用原生標題與清單，離線開啟仍會依寬度調整。

宿主可用 `blockHighlights()` 建立區塊，以 `cards` 指定卡片順序。要自訂單張卡片，可用 `blockHighlightCard()` 建立 `li` 並插入特色清單。

```ts
import { blockHighlights } from '@cluion/sigil-blocks'

const highlights = blockHighlights({
  title: '這場工作坊會做什麼？',
  description: '從認識紙材開始，完成一張自己的版畫。',
  cards: [
    { title: '比較紙材', description: '試印不同紙材，觀察吸墨與紋理。' },
    { title: '完成一張版畫', description: '用選好的紙印出自己的作品。' },
  ],
})
```

## Pricing

Pricing 預設提供入門、專業、企業三個方案，專業方案標示為推薦。宿主可傳入完整方案陣列：

```ts
import { blockPricing } from '@cluion/sigil-blocks'

const pricing = blockPricing({
  eyebrow: '彈性方案',
  title: '選擇適合你的成長方案',
  description: '從免費開始，需要更多能力時再升級。',
  ariaLabel: '價格比較',
  plans: [
    {
      name: '入門',
      price: '免費',
      description: '適合個人快速開始。',
      features: ['1 個網站', '基礎區塊'],
      ctaLabel: '免費開始',
    },
    {
      name: '專業',
      price: 'NT$990',
      period: '／月',
      description: '給需要完整功能的團隊。',
      features: ['不限網站', '完整行銷區塊', '優先支援'],
      ctaLabel: '選擇專業版',
      featured: true,
      badgeLabel: '最受歡迎',
    },
  ],
})
```

Pricing 同樣是一般節點樹：外層 `section` 包含標題與方案列表，每個方案使用 `article`，功能清單使用 `ul/li`。Desktop 三欄、Tablet 兩欄、Mobile 單欄；推薦樣式只影響 presentation，不增加不可序列化狀態。

## 聯絡資訊

在區塊庫搜尋「聯絡資訊」並預覽。電子郵件、電話和地點會依所在容器的寬度排成一到三欄。加入後可選取任一欄的值，按「編輯文字」填入資訊，再按「編輯連結」設定電子郵件、電話、網址或頁內區段。欄位預設提供待填文字，設定連結後，匯出的 HTML 會保留相同的目的地。

選取整個區塊後，也可在屬性面板的「聯絡欄位」選一欄，一起修改欄名、顯示內容與連結。切換欄位會保留各自的草稿。若顯示內容已填有效的信箱或電話，選擇相應的連結類型時會帶入該值。按「套用聯絡欄位」只套用目前欄位，並可一次復原。要留下文字並去掉連結，可選「純文字」再套用。

需要更多聯絡方式時，點「新增欄位」並填寫內容，按「新增至區塊」就會在清單末端加入一欄。可從欄位選單回到「新欄位（草稿）」繼續填寫，也可隨時放棄草稿。新增的欄位可一次復原。

用「往前移」或「往後移」調整目前欄位的位置。畫布和欄位選單會立即更新順序，該欄的草稿仍可繼續編輯。每次移動可單獨復原。鎖定的欄位會留在原位。

從區塊或清單的「聯絡欄位」選一欄，按「移除欄位」後核對欄名及頁內參照，再確認移除。可用「復原」還原已儲存的欄位。若清單已空，按「新增欄位」即可從頭填寫。

```ts
import { blockContactInfo } from '@cluion/sigil-blocks'

const contact = blockContactInfo({
  title: '洽詢與交通',
  details: [
    { label: '信箱', value: 'studio@example.com', href: 'mailto:studio@example.com' },
    { label: '地點', value: '查看交通資訊', href: '#venue' },
  ],
})
```

宿主可用 `blockContactDetail()` 建立一個欄位，加入現有的聯絡方式清單。

## 引言與出處

在區塊庫搜尋「引言與出處」。插入後可在畫布分別選取引言文字、作者或講者、出處名稱，使用「編輯文字」。編輯引言時可按 Enter 換行，填好後按「完成編輯」。選取出處名稱，再用「編輯連結」設定網址或頁內區段。完整 HTML 會保留 `figure`、`blockquote`、`figcaption`、`cite` 和引言中的換行。

選取整個區塊後，可在屬性面板的「引言內容」一次修改引言、署名、出處名稱與連結。署名與出處可留空。若填寫連結，也請填出處名稱。按「套用引言」可一起更新，再用一次復原還原整組內容。

```ts
import { blockQuotation } from '@cluion/sigil-blocks'

const quotation = blockQuotation({
  quote: '每一次試印，都是下一次的線索。',
  author: '工作坊講者',
  source: '工作坊手記',
  href: '#workshop-notes',
})
```

透過工廠傳入空字串可省略作者或出處。若提供 `href`，請同時提供出處名稱。

## FAQ

FAQ 預設提供六組完整顯示的問答。宿主可以覆寫區塊文案與完整問答陣列：

```ts
import { blockFAQ } from '@cluion/sigil-blocks'

const faq = blockFAQ({
  eyebrow: '支援中心',
  title: '開始之前，先了解這些',
  description: '整理導入時最常遇到的問題。',
  ariaLabel: '導入問答',
  items: [
    {
      question: '是否需要特定前端框架？',
      answer: '不需要，也能整合進 Vue、React 或其他框架。',
    },
    {
      question: '可以接到既有後端嗎？',
      answer: '可以，公開介面不綁定特定後端技術。',
    },
  ],
})
```

「FAQ 常見問題」使用 `dl`，每組問答以 `div` 包住一個 `dt` 與 `dd`。問題與答案會完整顯示，Desktop 為兩欄，Tablet 與 Mobile 為單欄。

## 折疊式 FAQ

在活動頁放入報到時間、工具或材料等常見問題，讓讀者自行展開需要的答案。已在 `createApp` 的 `blocks` 加入 `marketingBlockDefs` 的宿主可直接使用。

1. 打開「區塊」，搜尋「折疊式 FAQ」並插入。預設有三題，第一題是「需要自備工具嗎？」。
2. 選取「折疊式 FAQ」區塊，在檢查器點選一個題目，或選「新增問答」。
3. 填寫「問題」和「答案」。選「返回問答清單」可依最新題目找到對應的問答。單題的預設圖層名稱為「問答項目」，可依需要重新命名。
4. 切到「預覽」，點選題目展開或收合答案。也可用 Tab 移至題目，再按 Enter 或空白鍵操作。
5. 選「匯出」再選「下載 .html」。用瀏覽器打開下載檔時，每題預設收合，可直接展開閱讀。

若手上已有活動的問答稿，在題目清單選「批次加入問答」。從試算表複製問題和答案兩欄，從第一筆資料開始貼上。儲存格裡的換行會保留。也可以直接貼入以下格式，每組以空白行分隔。

```text
幾點可以報到？
上午九點在服務台集合。
請攜帶報名確認信。

工具需要自備嗎？
現場提供工具與材料。
```

若有題目缺少答案，按「前往錯誤行」即可在原稿補上。長稿可直接輸入預覽頁碼，核對最後幾題。確認題數與順序後，按「加入」將整批附加到原有題目後方。確認前可取消，確認後可一次復原整批。

清單有八題以上、題目同名或題目空白時，可以同時搜尋問題與答案。例如搜尋「集合 夜航碼頭」，可找到問題含「集合」、答案含「夜航碼頭」的那一題。結果會顯示原始題號和命中處的摘錄。點選結果，或在搜尋欄按 ↓ 選題再按 Enter，即可直接編輯命中的原文。

使用「上一題」與「下一題」校稿時，即使改掉關鍵字，也能按原來的結果順序繼續。選「返回問答清單」會保留搜尋詞並顯示最新結果。如果剛改完的題目已不符合，焦點會移到下一筆仍相符的題目。

要調整出場順序，在正在編輯的題目選「移動問答」。已知新題號時可直接輸入，例如把第 43 題移到第 3 題；也可以選「依問答找位置」，用目的題的問題或答案搜尋，再選要排在它之前或之後。同名問題可用答案摘錄辨認，套用前可核對新位置前後的題目。題號只計入問答，標題與分隔內容會留在原位，移動結果可一次復原。

宿主也可以用 `blockAccordionFAQ()` 建立整組問答，或用 `blockFAQItem()` 在既有區塊末尾新增一題。

```ts
import { blockAccordionFAQ, blockFAQItem } from '@cluion/sigil-blocks'

const faq = blockAccordionFAQ({
  title: '行前準備',
  items: [{ question: '需要自備工具嗎？', answer: '活動現場會提供所需工具與材料。' }],
})

// 先插入整組，再加入另一題。app 為上方 createApp 建立的實例。
app.engine.insert(app.engine.getTree().id, faq)
app.engine.insert(
  faq.id,
  blockFAQItem({ question: '幾點開始報到？', answer: '上午九點開放報到。' }),
)
```

區塊的每題都是 `section` 下的直屬 `details`，首個子節點 `summary` 是問題，接著的 `p` 是答案。下載檔使用瀏覽器內建的展開行為。

直接使用 `@cluion/sigil-ui` 組裝面板時，可在 `createInspector` 或 `createPropsPanel` 的選項傳入 `faq: { createItem: blockFAQItem }`，讓作者能從面板新增問答。

## 活動流程

在區塊庫搜尋「活動流程」或 `schedule`，預覽後即可加入三個工作坊場次。選取整個活動流程或「場次清單」，在屬性面板填入時間、場次名稱及選填的說明，再按「新增場次」。新場次會加在清單末尾，可一次復原。同一時間有多場活動時，屬性面板和「排列子元件」會同時顯示時間與場次名稱。

已有試算表時，選「批次貼上場次」，依序貼上時間、場次名稱和選填的說明。如果複製時包含標題列，可勾選「第一列是欄標題」。預覽會保留說明中的換行。如有缺漏，可按「前往錯誤行」更正。確認後，整批依原順序加到清單末尾，可一起復原。

要把活動流程交給其他人校稿，選「複製或下載場次」。可決定是否包含欄標題，直接複製到試算表或下載 UTF-8 TSV。輸出依清單順序保留時間、名稱和說明換行，也包含已鎖定或隱藏的場次。自訂結構或缺少時間、名稱的項目會在預覽中列出省略數量。類似公式的文字會加上單引號，以文字開啟。

從屬性面板的「活動場次」點選一場，即可一起改時間、名稱和說明。按「套用場次修改」後，三個欄位可一次復原。若同一場次的文字在編輯期間被更新，可先複製草稿，再按「載入目前場次」從最新內容繼續。

也可直接在畫布編輯單一欄位，或選取整個場次，按「複製元件」新增同版型的副本。選取「場次清單」後，可用「排列子元件」調整出場順序。

較寬的欄位會將時間與場次內容並排，窄欄會自動改為上下排列。匯出的 HTML 保有原生清單和標題，版面可離線閱讀。

```ts
import { blockEventAgenda, blockEventAgendaItem } from '@cluion/sigil-blocks'

const agenda = blockEventAgenda({
  title: '週末工作坊',
  items: [{ time: '09:00–09:30', title: '報到', description: '請先到入口服務台。' }],
})

const nextSession = blockEventAgendaItem({ time: '09:30–11:00', title: '技法示範' })
```

`blockEventAgendaItem()` 產生可加入場次清單的 `li`。時間使用可自由編輯的文字，可輸入單一時間、區間或「下午」等說法。

直接使用 `@cluion/sigil-ui` 組裝面板時，可在 `createInspector` 或 `createPropsPanel` 傳入 `createEventAgendaItem: blockEventAgendaItem`，啟用新增場次的欄位。

## 設計邊界

- 不依賴 shortcode、富文字 adapter 或第三方 runtime
- 不寫死遠端圖片、品牌字型或全域 CSS selector
- CTA 預設使用 `type="button"`，實際 click 行為由宿主接管。若行動要帶讀者前往某處，可在畫布選取按鈕並按「編輯連結」，設定網址、頁內區段、電子郵件或電話。套用後會匯出可直接跳轉的原生連結。
- `marketingBlockDefs` 包含 Hero、Pricing、FAQ 常見問題、折疊式 FAQ、活動流程、特色卡片與聯絡資訊
