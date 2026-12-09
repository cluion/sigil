import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import type { BlockDef } from './blocks-panel.js'
import { uiText } from './i18n.js'

const allBlocks = 'all-blocks'
const allTemplates = 'all-templates'
export const galleryViewScope = 'gallery-view'

function catalogCategoryScope(def: BlockDef): string {
  return 'block-category:' + (def.category?.trim() ?? '')
}

export function matchesCatalogScope(def: BlockDef, scope: string): boolean {
  return scope === allBlocks || scope === catalogCategoryScope(def)
}

function templateCategoryScope(def: BlockDef): string {
  return 'category:' + (def.category?.trim() ?? '')
}

export function matchesTemplateScope(def: BlockDef, scope: string): boolean {
  return (
    scope === allBlocks ||
    (!!def.templateSource && (scope === allTemplates || scope === templateCategoryScope(def)))
  )
}

export const templateCategoryFilterStyles = `
:is(.sigil-template-category-filter,.sigil-block-category-filter):not([hidden]) {
  position:relative;display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:8px;
  min-inline-size:0;font-size:.8125rem;
}
:is(.sigil-template-category-filter,.sigil-block-category-filter):not([hidden])::after {
  content:'';position:absolute;inset-inline-end:11px;inset-block-start:calc(50% - 5px);
  inline-size:6px;block-size:6px;border-right:1.5px solid;border-bottom:1.5px solid;
  transform:rotate(45deg);pointer-events:none;
}
:is(.sigil-template-category-filter,.sigil-block-category-filter) > select {
  appearance:none;box-sizing:border-box;inline-size:100%;min-inline-size:0;min-block-size:32px;
  padding-inline:8px 26px;border:1px solid var(--sigil-color-border-strong,#64748b);
  border-radius:6px;background:var(--sigil-color-surface,#fff);color:inherit;font:inherit;
  text-overflow:ellipsis;
}
.sigil-theme-dark :is(.sigil-template-category-filter,.sigil-block-category-filter) > select {
  background:var(--sigil-color-surface,#1e293b);color-scheme:dark;
}
:is(.sigil-template-category-filter,.sigil-block-category-filter) > select:focus-visible {
  outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:1px;
}
@media (pointer:coarse),(max-width:480px) {
  :is(.sigil-template-category-filter,.sigil-block-category-filter) > select {min-block-size:44px;font-size:16px;}
}
`

export function createBlockCategoryFilter(
  doc: Document,
  i18n?: I18n,
  options?:
    | { mode: 'catalog'; defaultCategory(): string; initialScope?: string }
    | { mode: 'template-batch'; initialScope: string; galleryView?(): string },
) {
  const label = doc.createElement('label')
  label.className =
    options?.mode === 'catalog' ? 'sigil-block-category-filter' : 'sigil-template-category-filter'
  label.hidden = true
  const caption = doc.createElement('span')
  const select = doc.createElement('select')
  label.append(caption, select)
  let previousDefs: readonly BlockDef[] | undefined
  let previousLocale: string | undefined
  const catalog = options?.mode === 'catalog' ? options : undefined
  const batch = options?.mode === 'template-batch'
  const allCategories = catalog ? allBlocks : allTemplates
  const categoryScope = catalog ? catalogCategoryScope : templateCategoryScope

  function refresh(defs: readonly BlockDef[]) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    if (defs === previousDefs && locale === previousLocale) return
    const previous = previousDefs ? select.value : (options?.initialScope ?? allCategories)
    previousDefs = defs
    previousLocale = locale
    const english = /^en(?:-|$)/i.test(locale)
    const text = (key: string, zh: string, en: string) =>
      uiText(i18n, 'blocks.' + key, english ? en : zh)
    caption.textContent = catalog
      ? text('catalog_category', '區塊分類', 'Block category')
      : batch
        ? text('batch_source', '區塊來源', 'Block source')
        : text('gallery_category', '範本分類', 'Template category')
    const choices: HTMLOptionElement[] = []
    function addOption(value: string, title: string) {
      const option = doc.createElement('option')
      option.value = value
      option.textContent = title
      choices.push(option)
    }
    if (batch) {
      addOption(allBlocks, text('batch_all_blocks', '所有區塊', 'All blocks'))
      if (options.galleryView) addOption(galleryViewScope, options.galleryView())
    }
    addOption(
      allCategories,
      batch
        ? text('batch_all_templates', '所有範本', 'All templates')
        : text('gallery_all_categories', '所有分類', 'All categories'),
    )
    const categories = new Map<string, string>()
    for (const def of defs) {
      if (catalog || def.templateSource)
        categories.set(categoryScope(def), def.category?.trim() ?? '')
    }
    const collator = new Intl.Collator(english ? 'en' : 'zh-Hant', { numeric: true })
    const sorted = [...categories].sort(([, a], [, b]) => collator.compare(a, b))
    for (const [value, category] of sorted) {
      addOption(
        value,
        category ||
          (catalog
            ? catalog.defaultCategory()
            : text('gallery_uncategorized', '未分類', 'Uncategorized')),
      )
    }
    select.replaceChildren(...choices)
    select.value = choices.some((option) => option.value === previous) ? previous : allCategories
  }

  return {
    label,
    select,
    refresh,
    reset() {
      select.value = allCategories
    },
    reveal(def: BlockDef) {
      if (select.value === allCategories || select.value === categoryScope(def)) return false
      select.value = categoryScope(def)
      return true
    },
  }
}
