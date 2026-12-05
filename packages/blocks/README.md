# `@cluion/sigil-blocks`

區塊工廠、`defineBlock` 與可直接使用的官方行銷區塊。

```bash
pnpm add @cluion/sigil-blocks
```

```ts
import { defineBlock, basicBlockDefs, blockHeading, blockShortcode } from '@cluion/sigil-blocks'

const blocks = [
  ...basicBlockDefs,
  defineBlock({
    id: 'hero',
    label: '主視覺',
    category: '媒體',
    icon: '🖼',
    keywords: ['banner', 'hero'],
    preview: () => blockHeading('Hi'),
    create: () => blockShortcode('banner', { title: 'Hi' }),
  }),
]

createApp({ mount: '#app', blocks })
```

仍支援舊式 `Record<string, () => ComponentNode>`（如 `basicBlocks`）。

在區塊庫按「預覽」才會呼叫 `preview`。上例用標題示意 banner 的內容，選「插入區塊」時才建立實際的 shortcode。

基本區塊庫的「標題」會插入可直接編輯的 H2。從 `@cluion/sigil-blocks` 匯入 `blockHeading` 後，也可呼叫 `blockHeading('交通資訊', 3)` 產生 H3，層級可選 1–6。它沿用原生 `text` 元件，因此支援畫布編輯、內容面板、復原及 HTML 匯出。

基本區塊庫的「清單」預設包含三個項目。在程式中可用 `blockList(['報到', '領取材料'], 'ol')` 建立編號清單，或傳入 `'ul'` 建立項目符號清單。每次呼叫都會為清單和各個 `li` 建立獨立的元件 ID。

基本區塊庫的「資料表格」預設為三欄工作坊時程表。自訂資料可傳給 `blockDataTable({ caption: '課程', headers: ['時間', '地點'], rows: [['09:00', '教室 A']] })`。每列的格數須與欄標題數相同。匯出後會保留原生表格標題和欄標頭，窄螢幕可在表格內水平捲動。

## Marketing Blocks

`marketingBlockDefs` 可直接加入 BlocksPanel，內含可拆解編輯、具響應式預設的產品級行銷區塊：

```ts
import {
  basicBlockDefs,
  blockAccordionFAQ,
  blockFAQ,
  blockHero,
  blockPricing,
  marketingBlockDefs,
} from '@cluion/sigil-blocks'

createApp({
  mount: '#app',
  blocks: [...basicBlockDefs, ...marketingBlockDefs],
})

const hero = blockHero({
  eyebrow: '新功能',
  title: '更快建立漂亮頁面',
  description: '所有文案與樣式仍是一般 ComponentNode，可在畫布與屬性面板編輯。',
  ctaLabel: '立即開始',
  ariaLabel: '產品主視覺',
})

const pricing = blockPricing({
  title: '選擇適合你的方案',
  plans: [
    {
      name: '專業',
      price: 'NT$990',
      period: '／月',
      features: ['不限網站', '完整行銷區塊'],
      ctaLabel: '開始使用',
      featured: true,
    },
  ],
})

const faq = blockFAQ({
  title: '開始之前，先了解這些',
  items: [
    {
      question: '需要特定前端框架嗎？',
      answer: '不需要，也能整合進 Vue、React 或其他框架。',
    },
  ],
})

const accordion = blockAccordionFAQ({
  title: '行前準備',
  items: [{ question: '需要自備工具嗎？', answer: '現場會提供所需工具與材料。' }],
})
```

「折疊式 FAQ」使用瀏覽器原生的 `details` 與 `summary`。匯出後每題預設收合，可用滑鼠或鍵盤展開。使用 `blockFAQItem({ question, answer })` 可另建一題並插入區塊。

「活動流程」將場次時間、標題及說明排成可編輯的清單，窄欄會自動改為上下排列。可透過 `blockEventAgenda({ title, items })` 自訂區塊，或以 `blockEventAgendaItem({ time, title, description })` 產生單個場次。[活動流程使用說明](../../docs/guide/marketing-blocks.md#活動流程)

這些區塊都能以原生 HTML 和 CSS 運作。完整結構與響應式行為見 [官方行銷區塊指南](../../docs/guide/marketing-blocks.md)。

## License

MIT
