import { createId, cloneWithNewIds, type ComponentNode, type TemplateDef } from '@cluion/sigil-core'
import { blockCallout, calloutBlockDef } from './callout.js'
import { blockDataTable } from './data-table.js'

export { blockCallout, calloutBlockDef, type CalloutBlockOptions } from './callout.js'
export { blockDataTable, type DataTableBlockOptions } from './data-table.js'
export {
  blockNavigation,
  navigationBlockDef,
  type NavigationBlockOptions,
  type NavigationItem,
} from './navigation.js'
export {
  blockCheckboxField,
  checkboxFieldBlockDef,
  type CheckboxFieldBlockOptions,
} from './checkbox-field.js'
export {
  blockDropdownField,
  dropdownFieldBlockDef,
  type DropdownChoice,
  type DropdownFieldOptions,
} from './dropdown-field.js'
export {
  blockRadioGroup,
  radioGroupBlockDef,
  type RadioGroupBlockOptions,
  type RadioGroupChoice,
} from './radio-group.js'
export {
  blockRegistrationForm,
  registrationFormBlockDef,
  type RegistrationFormOptions,
} from './registration-form.js'
export {
  blockDateField,
  blockFileField,
  blockNumberField,
  blockTextField,
  dateFieldBlockDef,
  fileFieldBlockDef,
  multilineFieldBlockDef,
  numberFieldBlockDef,
  textFieldBlockDef,
  type DateFieldBlockOptions,
  type FileFieldBlockOptions,
  type NumberFieldBlockOptions,
  type TextFieldBlockOptions,
} from './text-field.js'
export { blockQuotation, quotationBlockDef, type QuotationBlockOptions } from './quotation.js'
export {
  blockContactDetail,
  blockContactInfo,
  contactInfoBlockDef,
  type ContactDetailOptions,
  type ContactInfoBlockOptions,
} from './contact-info.js'
export {
  blockEventAgenda,
  blockEventAgendaItem,
  eventAgendaBlockDef,
  type EventAgendaOptions,
  type EventAgendaItemOptions,
} from './event-agenda.js'
export {
  blockHighlightCard,
  blockHighlights,
  highlightsBlockDef,
  type HighlightCardOptions,
  type HighlightsBlockOptions,
} from './highlights.js'

export {
  blockHero,
  blockPricing,
  blockFAQ,
  blockAccordionFAQ,
  blockFAQItem,
  heroBlockDef,
  pricingBlockDef,
  faqBlockDef,
  accordionFAQBlockDef,
  marketingBlockDefs,
  type HeroBlockOptions,
  type PricingBlockOptions,
  type PricingPlanOptions,
  type FAQBlockOptions,
  type FAQItemOptions,
} from './marketing.js'

/**
 * 區塊定義 — 圖示、分類、搜尋關鍵字 + create 工廠
 */
export interface BlockDefinition {
  id: string
  label: string
  category?: string
  /** 短圖示，emoji 或單字 */
  icon?: string
  keywords?: string[]
  usageNote?: string
  /** Expected root tag for drag feedback before the factory runs. */
  rootTag?: string
  /** Static component shown in the template gallery. */
  templateSource?: ComponentNode
  /** Supplies a read-only sample when an author opens the block preview. */
  preview?: () => ComponentNode
  /** Clones an edited preview sample for a single insertion. */
  createFromTemplate?: (sample: ComponentNode) => ComponentNode
  create: () => ComponentNode
}

/** 舊 API：label → 工廠 */
export type BlockFactory = () => ComponentNode

export type BlocksInput = Record<string, BlockFactory> | BlockDefinition[]

/**
 * 宣告區塊定義
 */
export function defineBlock(def: BlockDefinition): BlockDefinition {
  return def
}

/**
 * 轉換為 BlockDefinition 陣列
 */
export function normalizeBlocks(input: BlocksInput | undefined): BlockDefinition[] {
  if (!input) return []
  if (Array.isArray(input)) return input.map((d) => ({ category: '一般', ...d }))
  return Object.entries(input).map(([label, create]) =>
    defineBlock({
      id: label,
      label,
      category: '一般',
      create,
    }),
  )
}

export function blockSection(): ComponentNode {
  return { id: createId(), type: 'section', children: [] }
}

export function blockText(content = '文字'): ComponentNode {
  return { id: createId(), type: 'text', content }
}

export function blockHeading(content = '標題', level: 1 | 2 | 3 | 4 | 5 | 6 = 2): ComponentNode {
  if (!Number.isInteger(level) || level < 1 || level > 6) {
    throw new RangeError('Heading level must be an integer from 1 to 6')
  }
  return { ...blockText(content), tagName: `h${level}`, name: '標題' }
}

export function blockList(
  items: readonly string[] = ['項目一', '項目二', '項目三'],
  tagName: 'ul' | 'ol' = 'ul',
): ComponentNode {
  if (tagName !== 'ul' && tagName !== 'ol') throw new RangeError('List tag must be ul or ol')
  return {
    ...blockSection(),
    tagName,
    name: '清單',
    children: items.map((content) => ({ ...blockText(content), tagName: 'li' })),
  }
}

export function blockImage(src = 'https://placehold.co/120'): ComponentNode {
  return { id: createId(), type: 'image', attributes: { src } }
}

export function blockButton(label = '按鈕'): ComponentNode {
  return { id: createId(), type: 'button', content: label }
}

function blockLink(): ComponentNode {
  return { ...blockText('連結'), tagName: 'a', attributes: { href: '#' } }
}

function blockDivider(): ComponentNode {
  return {
    id: createId(),
    type: 'section',
    tagName: 'hr',
    style: {
      'box-sizing': 'content-box',
      width: '100%',
      height: '2px',
      margin: '0 auto',
      padding: '21px 0',
      border: '0',
      background: 'content-box',
      'background-color': '#94a3b8',
    },
  }
}

export function blockColumn(): ComponentNode {
  return { id: createId(), type: 'column', children: [] }
}

export function blockShortcode(name: string, props: Record<string, unknown> = {}): ComponentNode {
  return { id: createId(), type: 'shortcode', shortcode: { name, props } }
}

/**
 * 範本轉 BlockDefinition — 插入時 cloneWithNewIds 並重設鎖定／隱藏
 *
 * 與 paste 命令同路徑：clone 帶新 id 避免衝突，重設 locked／hidden 維持乾淨插入
 */
export function templateToBlockDef(tpl: TemplateDef): BlockDefinition {
  function createFromTemplate(sample: ComponentNode) {
    const cloned = cloneWithNewIds(sample)
    delete cloned.locked
    delete cloned.hidden
    return cloned
  }
  return defineBlock({
    id: `template:${tpl.id}`,
    label: tpl.label,
    rootTag: tpl.node.tagName,
    templateSource: tpl.node,
    category: tpl.category ?? '範本',
    usageNote: tpl.usageNote,
    icon: tpl.icon,
    preview: () => structuredClone({ ...tpl.node, hidden: false, locked: false }),
    create: () => createFromTemplate(tpl.node),
    createFromTemplate,
  })
}

/** 舊版 Record 預設區塊 */
export const basicBlocks: Record<string, BlockFactory> = {
  section: blockSection,
  text: blockText,
  heading: blockHeading,
  list: blockList,
  'data-table': blockDataTable,
  image: blockImage,
  button: blockButton,
  link: blockLink,
  column: blockColumn,
  divider: blockDivider,
  callout: blockCallout,
}

/** 含分類與圖示的預設區塊 */
export const basicBlockDefs: BlockDefinition[] = [
  defineBlock({
    id: 'section',
    rootTag: 'section',
    label: '容器',
    category: '版面',
    icon: '▦',
    keywords: ['section', 'container', '區塊'],
    preview: blockSection,
    create: blockSection,
  }),
  defineBlock({
    id: 'column',
    rootTag: 'div',
    label: '欄',
    category: '版面',
    icon: '▥',
    keywords: ['column', 'col'],
    preview: blockColumn,
    create: blockColumn,
  }),
  defineBlock({
    id: 'text',
    rootTag: 'span',
    label: '文字',
    category: '內容',
    icon: 'T',
    keywords: ['text', 'paragraph'],
    preview: blockText,
    create: blockText,
    createFromTemplate: cloneWithNewIds,
  }),
  defineBlock({
    id: 'heading',
    rootTag: 'h2',
    label: '標題',
    category: '內容',
    icon: 'H',
    keywords: ['heading', 'title', '章節', '標頭', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
    preview: blockHeading,
    create: blockHeading,
    createFromTemplate: cloneWithNewIds,
  }),
  defineBlock({
    id: 'list',
    rootTag: 'ul',
    label: '清單',
    category: '內容',
    icon: '•',
    keywords: [
      '步驟',
      '項目符號',
      '編號',
      '列表',
      '清單',
      'list',
      'bullets',
      'numbered',
      'ordered',
      'steps',
      'ul',
      'ol',
    ],
    preview: blockList,
    create: blockList,
    createFromTemplate: cloneWithNewIds,
  }),
  defineBlock({
    id: 'data-table',
    rootTag: 'div',
    label: '資料表格',
    category: '內容',
    icon: '▤',
    keywords: [
      '表格',
      '時程表',
      '課表',
      '時間表',
      '比較',
      'table',
      'schedule',
      'data',
      'comparison',
    ],
    preview: blockDataTable,
    create: blockDataTable,
  }),
  defineBlock({
    id: 'image',
    rootTag: 'img',
    label: '圖片',
    category: '媒體',
    icon: '🖼',
    keywords: ['image', 'img', 'media'],
    preview: blockImage,
    create: blockImage,
  }),
  defineBlock({
    id: 'button',
    rootTag: 'button',
    label: '按鈕',
    category: '內容',
    icon: '▢',
    keywords: ['button', 'btn', 'cta'],
    preview: blockButton,
    create: blockButton,
    createFromTemplate: cloneWithNewIds,
  }),
  defineBlock({
    id: 'link',
    rootTag: 'a',
    label: '連結',
    category: '內容',
    icon: '↗',
    keywords: ['link', 'url', 'anchor', '網址'],
    preview: blockLink,
    create: blockLink,
    createFromTemplate: cloneWithNewIds,
  }),
  defineBlock({
    id: 'divider',
    rootTag: 'hr',
    label: '分隔線',
    category: '版面',
    icon: '━',
    keywords: ['divider', 'separator', 'horizontal rule', 'hr', '分隔', '水平線'],
    preview: blockDivider,
    create: blockDivider,
  }),
  calloutBlockDef,
]
