import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
} from './style-transfer-preview-panel.js'
import { createPageColorContrastPanel, type ContrastRow } from './page-color-contrast-panel.js'
import { firstContrastTextMatch } from './contrast-result-search.js'
import { scanPageColorContrast } from './page-color-contrast-scan.js'
import { nativeColorHex, reusableColorKey } from './page-colors.js'
import {
  applyPageColorReplacement,
  collectPageColorReplacementUpdates,
  collectPageColorUses,
  firstRejectedPageColorDeclaration,
  previewPageColorValue,
  validPageColorReplacement,
  type PageColorGroup,
  type PageColorUse,
} from './page-color-replace.js'

export interface PageColorDialogOptions {
  mount: HTMLElement
  engine: Engine
  device: ResponsiveDevice
  /** Source for the read-only before/after preview. */
  canvasFrame?: HTMLIFrameElement
  trigger?: HTMLElement
  getTrigger?: () => HTMLElement | undefined
  initialColor?: string
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
  acceptsColorValue?: (value: string) => boolean
  acceptsStyleDeclaration?: (property: string, value: string) => boolean
  /** Receives the number of changed components. */
  onClose?: (changed: number) => void
}

const captions = {
  ...previewCaptions,
  frame: ['配色預覽', 'Color preview'],
  preview: ['預覽配色', 'Preview colors'],
  contrast: ['檢查文字對比', 'Check text contrast'],
  back: ['返回使用位置', 'Back to color uses'],
  previewChanged: [
    '頁面已更新，請重新預覽配色。',
    'The page changed. Preview the updated colors again.',
  ],
  previewFailed: ['無法開啟配色預覽，請再試一次。', 'Could not open the color preview. Try again.'],
  title: ['全頁換色', 'Replace page color'],
  desktop: [
    '修改桌面樣式，較窄裝置會沿用未覆寫的值。',
    'Edit desktop styles. Narrower devices inherit these values unless overridden.',
  ],
  tablet: [
    '修改平板樣式，手機會沿用未覆寫的值。',
    'Edit tablet styles. Mobile inherits these values unless overridden.',
  ],
  mobile: ['只修改手機樣式。', 'Edit mobile styles only.'],
  source: ['來源顏色', 'Source color'],
  choose: ['選擇顏色', 'Choose a color'],
  palette: ['頁面配色', 'Page palette'],
  moreColors: ['顯示更多顏色', 'Show more colors'],
  destination: ['新顏色', 'New color'],
  picker: ['挑選新顏色', 'Pick new color'],
  uses: ['使用位置', 'Color uses'],
  search: ['搜尋使用位置', 'Search color uses'],
  show: ['顯示 CSS 值', 'Show CSS values'],
  all: ['全選', 'Select all'],
  clear: ['清除勾選', 'Clear selection'],
  allMatches: ['勾選相符位置', 'Select matches'],
  clearMatches: ['清除相符位置', 'Clear matches'],
  more: ['顯示更多位置', 'Show more uses'],
  empty: [
    '這個裝置的元件樣式沒有可替換的顏色。',
    'No replaceable colors in the component styles on this device.',
  ],
  noResults: ['找不到相符的使用位置。', 'No matching color uses.'],
  locked: ['已鎖定', 'Locked'],
  fromDesktop: ['沿用桌面', 'From desktop'],
  fromTablet: ['沿用平板', 'From tablet'],
  repeated: ['此屬性含 {n} 個相同色值', '{n} occurrences in this property'],
  same: ['新顏色與來源顏色相同。', 'The new color matches the source.'],
  invalid: ['請輸入有效的固定色值，例如 #243e83。', 'Enter a valid color such as #243e83.'],
  rejected: ['此編輯器無法儲存這個顏色。', 'This editor cannot save this color.'],
  rejectedStyle: [
    '此編輯器無法儲存換色後的 CSS 值。請縮短色值或取消勾選該位置。',
    'This editor cannot save a resulting CSS value. Use a shorter color or deselect the affected use.',
  ],
  showRejected: ['查看受影響位置', 'Show affected use'],
  selected: ['已選 {n} / {total} 處', '{n} of {total} selected'],
  apply: ['套用至 {n} 處', 'Replace {n} uses'],
  applyOne: ['套用至 1 處', 'Replace 1 use'],
  stale: ['頁面已更新。請重新確認勾選範圍。', 'The page changed. Review the selected uses.'],
  gone: [
    '此色的使用位置已變更，請重新選擇來源顏色。',
    'The uses of this color changed. Choose a source color again.',
  ],
  review: ['確認更新後的範圍', 'Review updated selection'],
  failed: [
    '無法套用這次換色，請確認使用位置後再試。',
    'Could not replace the color. Review the uses and try again.',
  ],
  cancel: ['取消', 'Cancel'],
} as const
type Caption = keyof typeof captions

const pageSize = 40
const styles = `
.sigil-page-color-dialog {--pc-bg:var(--sigil-color-surface,#fff);--pc-text:var(--sigil-color-text,#172033);--pc-muted:var(--sigil-color-muted,#475569);--pc-line:var(--sigil-color-border-strong,#bac5d3);--pc-tint:var(--sigil-color-accent-soft,#eef2ff);--pc-accent:var(--sigil-color-accent,#4338ca);--pc-on:#fff;--pc-error:#a0211e;color-scheme:light;box-sizing:border-box;inline-size:min(42rem,calc(100% - 20px));max-inline-size:100%;max-block-size:calc(100dvh - 20px);margin:auto;padding:0;overflow:hidden;border:1px solid var(--pc-line);border-radius:10px;background:var(--pc-bg);color:var(--pc-text);box-shadow:0 14px 48px #0f172a50;font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-theme-dark .sigil-page-color-dialog {color-scheme:dark;--pc-bg:var(--sigil-color-surface,#1e293b);--pc-text:var(--sigil-color-text,#f1f5f9);--pc-muted:var(--sigil-color-muted,#c5d0df);--pc-line:var(--sigil-color-border-strong,#64748b);--pc-accent:var(--sigil-color-accent,#a5b4fc);--pc-tint:var(--sigil-color-accent-soft,#343557);--pc-on:#111827;--pc-error:#ffb4aa;}
.sigil-page-color-dialog[open]{display:flex;flex-direction:column;}
.sigil-page-color-dialog::backdrop{background:#0f172a70;}
.sigil-page-color-dialog [hidden]{display:none!important;}
.sigil-page-color-dialog :is(h2,h3,p){margin:0;}
.sigil-page-color-dialog h2 {font-size:1.15rem;}
.sigil-page-color-dialog h3 {font-size:1rem;}
.sigil-pc-head,.sigil-pc-body,.sigil-pc-foot{padding:12px 16px;}
.sigil-pc-head{border-block-end:1px solid var(--pc-line);}
.sigil-pc-head p,.sigil-pc-path,.sigil-pc-note,.sigil-pc-count {color:var(--pc-muted);}
.sigil-pc-body{min-block-size:0;overflow:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:10px;}
.sigil-pc-body > *{flex:none;}
.sigil-pc-pair {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;}
.sigil-pc-label{display:block;font-weight:600;margin-block-end:4px;}
.sigil-pc-control {display:flex;align-items:center;gap:6px;min-inline-size:0;}
.sigil-page-color-dialog :where(select,input:not([type=checkbox]):not([type=color]),button){box-sizing:border-box;min-inline-size:0;min-block-size:40px;border:1px solid var(--pc-line);border-radius:6px;background:var(--pc-bg);color:inherit;padding:4px 9px;font:inherit;}
.sigil-page-color-dialog button{cursor:pointer;}
.sigil-page-color-dialog button:disabled{opacity:.55;cursor:default;}
.sigil-page-color-dialog :is(button,select,input):focus-visible,.sigil-pc-chip:focus-within{outline:2px solid var(--pc-accent);outline-offset:-2px;}
.sigil-pc-control :is(select,input[type=text]){flex:1;width:0;}
.sigil-pc-control input[type=text]{font-family:var(--sigil-font-mono,ui-monospace,monospace);}
.sigil-pc-chip,.sigil-page-color-dialog button.sigil-pc-swatch {position:relative;display:grid;place-items:center;flex:none;inline-size:40px;block-size:40px;box-sizing:border-box;padding:4px;border-radius:6px;border:1px solid var(--pc-line);background:var(--pc-bg);}
.sigil-pc-chip > span,.sigil-pc-swatch > span{display:block;inline-size:100%;block-size:100%;box-sizing:border-box;border-radius:3px;border:1px solid #80808060;background:repeating-conic-gradient(#e1e5e9 0 25%,white 0 50%) 0 0/10px 10px;}
.sigil-pc-chip i,.sigil-pc-swatch i{display:block;inline-size:100%;block-size:100%;border-radius:inherit;}
.sigil-pc-chip input[type=color]{position:absolute;inset:0;inline-size:100%;block-size:100%;padding:0;border:0;opacity:0;cursor:pointer;}
.sigil-pc-swatch[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--pc-accent);}
.sigil-pc-palette{display:flex;gap:6px;flex-wrap:wrap;}
.sigil-pc-tools,.sigil-pc-options,.sigil-pc-foot{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;}
.sigil-pc-tools input[type=search]{flex:1 1 10rem;inline-size:100%;}
.sigil-pc-options label,.sigil-pc-use label{display:flex;align-items:center;gap:8px;cursor:pointer;}
.sigil-pc-options label{margin-inline-start:auto;}
.sigil-page-color-dialog input[type=checkbox]{flex:none;inline-size:16px;block-size:16px;margin:0;accent-color:var(--pc-accent);}
.sigil-pc-list{border:1px solid var(--pc-line);border-radius:6px;max-block-size:min(34dvh,20rem);overflow:auto;overscroll-behavior:contain;}
.sigil-pc-use {padding:0 10px;}
.sigil-pc-use + .sigil-pc-use{border-block-start:1px solid var(--pc-line);}
.sigil-pc-use label{min-block-size:44px;padding:3px 0;}
.sigil-pc-use label:has(:disabled){cursor:default;}
.sigil-pc-use label:has(:focus-visible){outline:2px solid var(--pc-accent);outline-offset:-2px;}
.sigil-pc-use label > span {min-inline-size:0;flex:1;overflow-wrap:anywhere;}
.sigil-pc-use strong,.sigil-pc-path,.sigil-pc-note {display:block;}
.sigil-pc-path,.sigil-pc-note,.sigil-pc-sample{font-size:.82rem;}
.sigil-pc-use code,.sigil-pc-sample {font-family:var(--sigil-font-mono,ui-monospace,monospace);overflow-wrap:anywhere;}
.sigil-pc-sample {display:block;padding:4px 8px;background:var(--pc-tint);border-radius:4px;margin-block-end:6px;white-space:pre-wrap;}
.sigil-pc-error{color:var(--pc-error);}
.sigil-page-color-dialog.sigil-style-preview-open{--st-line:var(--pc-line);--st-bg:var(--pc-bg);--st-soft:var(--pc-tint);--st-accent:var(--pc-accent);--st-muted:var(--pc-muted);--st-text:var(--pc-text);inline-size:min(71rem,calc(100% - 20px));block-size:min(52rem,calc(100dvh - 20px));}
.sigil-page-color-dialog .sigil-style-target-preview{min-block-size:0;flex:1 1 0;}
.sigil-pc-contrast-overlay{position:absolute;inset:0;z-index:6;background:var(--pc-bg);overflow:hidden;}
.sigil-pc-summary{display:flex;align-items:center;gap:7px;min-inline-size:0;margin-block-start:5px;}
.sigil-pc-summary i{flex:none;inline-size:1rem;block-size:1rem;border-radius:3px;border:1px solid var(--pc-line);}
.sigil-pc-summary code{min-inline-size:0;max-inline-size:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
@media(max-width:520px),(orientation:landscape) and (max-height:440px){.sigil-page-color-dialog.sigil-style-preview-open{inline-size:calc(100% - 8px);block-size:calc(100dvh - 8px);max-block-size:calc(100dvh - 8px);}}
@media(orientation:landscape) and (max-height:440px){.sigil-style-preview-open .sigil-pc-head{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:0 12px;padding:4px 10px;} .sigil-style-preview-open .sigil-pc-head h2{grid-row:span 2;} .sigil-style-preview-open .sigil-pc-summary{margin:0;}}
.sigil-pc-foot {flex:none;justify-content:flex-end;border-block-start:1px solid var(--pc-line);}
.sigil-pc-count{margin-inline-end:auto;}
.sigil-page-color-dialog .sigil-pc-primary{color:var(--pc-on);background:var(--pc-accent);border-color:transparent;font-weight:600;}
@media(max-width:520px),(pointer:coarse){.sigil-page-color-dialog :is(select,input:not([type=checkbox]):not([type=color]),button),.sigil-pc-options label,.sigil-pc-chip {min-block-size:44px;} .sigil-page-color-dialog button.sigil-pc-swatch,.sigil-pc-chip{inline-size:44px;block-size:44px;}}
@media(max-width:480px){.sigil-pc-pair{grid-template-columns:minmax(0,1fr);gap:6px;} .sigil-pc-options label{margin-inline-start:0;} .sigil-pc-head,.sigil-pc-body,.sigil-pc-foot{padding:8px 10px;} .sigil-pc-foot{gap:4px 8px;}.sigil-pc-count{font-size:.85rem;} .sigil-pc-palette{flex-wrap:nowrap;overflow-x:auto;} .sigil-pc-control input[type=text]{font-size:16px;}}
@media(max-height:460px){.sigil-pc-head,.sigil-pc-foot{padding-block:6px;}.sigil-pc-list{max-block-size:none;}}
`

function equivalent(a: PageColorUse, b: PageColorUse): boolean {
  return a.value === b.value && a.source === b.source && a.locked === b.locked
}

/** Replace reviewed uses of one authored color on the active device. */
export function openPageColorDialog(opts: PageColorDialogOptions): { close(): void } {
  const { engine, mount, device, i18n } = opts
  const doc = mount.ownerDocument
  const trigger = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const prefix = 'sigil-pc-' + createId()
  function styled<T extends HTMLElement>(element: T, className: string): T {
    element.className = className
    return element
  }
  function t(key: Caption) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'page_color.' + key, captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function btn(handler: () => void) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.addEventListener('click', handler)
    return button
  }
  function chip(wrapper: HTMLElement) {
    const checker = doc.createElement('span')
    checker.setAttribute('aria-hidden', 'true')
    const ink = doc.createElement('i')
    checker.append(ink)
    wrapper.append(checker)
    return ink
  }
  const dialog = styled(doc.createElement('dialog'), 'sigil-page-color-dialog')
  dialog.setAttribute('aria-modal', 'true')
  const sheet = doc.createElement('style')
  sheet.textContent = styleChangesPreviewStyles + styles
  const head = styled(doc.createElement('div'), 'sigil-pc-head')
  const title = doc.createElement('h2')
  title.id = prefix
  dialog.setAttribute('aria-labelledby', title.id)
  const description = doc.createElement('p')
  description.id = prefix + '-device'
  dialog.setAttribute('aria-describedby', description.id)
  const summary = styled(doc.createElement('div'), 'sigil-pc-summary')
  summary.hidden = true
  summary.setAttribute('role', 'img')
  const originalInk = doc.createElement('i')
  const proposedInk = doc.createElement('i')
  const originalCode = doc.createElement('code')
  const proposedCode = doc.createElement('code')
  const arrow = doc.createElement('span')
  arrow.textContent = '→'
  arrow.setAttribute('aria-hidden', 'true')
  summary.append(originalInk, originalCode, arrow, proposedInk, proposedCode)
  head.append(title, description, summary)
  const body = styled(doc.createElement('div'), 'sigil-pc-body')
  const pair = styled(doc.createElement('div'), 'sigil-pc-pair')
  const source = doc.createElement('select')
  const replacement = doc.createElement('input')
  replacement.type = 'text'
  replacement.autocomplete = 'off'
  replacement.spellcheck = false
  replacement.placeholder = '#243e83'
  const sourceChip = styled(doc.createElement('span'), 'sigil-pc-chip')
  const sourceInk = chip(sourceChip)
  const newChip = styled(doc.createElement('span'), 'sigil-pc-chip')
  const newInk = chip(newChip)
  const picker = doc.createElement('input')
  picker.type = 'color'
  newChip.append(picker)
  function field(control: HTMLInputElement | HTMLSelectElement, visual: HTMLElement, id: string) {
    const wrap = doc.createElement('div')
    const label = styled(doc.createElement('label'), 'sigil-pc-label')
    control.id = prefix + '-' + id
    label.htmlFor = control.id
    const inputs = styled(doc.createElement('div'), 'sigil-pc-control')
    inputs.append(visual, control)
    wrap.append(label, inputs)
    pair.append(wrap)
    return label
  }
  const sourceLabel = field(source, sourceChip, 'source')
  const replacementLabel = field(replacement, newChip, 'replacement')
  const error = styled(doc.createElement('p'), 'sigil-pc-error')
  error.setAttribute('role', 'status')
  error.id = prefix + '-error'
  replacement.setAttribute('aria-describedby', error.id)
  const locateRejected = btn(() => {
    const use = rejectedUse
    if (!use) return
    search.value = use.path + ' ' + use.property
    limit = pageSize
    updateFilter()
    rowInputs.get(use.key)?.focus()
  })
  const palette = styled(doc.createElement('div'), 'sigil-pc-palette')
  palette.setAttribute('role', 'group')
  const moreColors = btn(() => {
    colorLimit += pageSize
    renderPalette()
    source.focus()
  })
  const tools = styled(doc.createElement('div'), 'sigil-pc-tools')
  const usesTitle = doc.createElement('h3')
  usesTitle.id = prefix + '-uses'
  const search = doc.createElement('input')
  search.type = 'search'
  tools.append(usesTitle, search)
  const rule = styled(doc.createElement('div'), 'sigil-pc-options')
  const all = btn(() => checkMatches(true))
  const clear = btn(() => checkMatches(false))
  const revealCss = doc.createElement('label')
  const showValues = doc.createElement('input')
  showValues.type = 'checkbox'
  const showLabel = doc.createElement('span')
  revealCss.append(showValues, showLabel)
  rule.append(all, clear, revealCss)
  const list = styled(doc.createElement('div'), 'sigil-pc-list')
  list.setAttribute('role', 'group')
  list.setAttribute('aria-labelledby', usesTitle.id)
  const empty = styled(doc.createElement('p'), 'sigil-pc-note')
  const more = btn(() => {
    const first = filtered.slice(limit, limit + pageSize).find((use) => !use.locked)
    limit += pageSize
    renderRows()
    if (first) rowInputs.get(first.key)?.focus()
    else if (more.hidden) search.focus()
  })
  const changed = doc.createElement('p')
  changed.setAttribute('role', 'status')
  const foot = styled(doc.createElement('div'), 'sigil-pc-foot')
  const count = styled(doc.createElement('span'), 'sigil-pc-count')
  count.setAttribute('role', 'status')
  const previewMount = styled(doc.createElement('div'), 'sigil-style-target-preview')
  previewMount.hidden = true
  const contrastMount = styled(doc.createElement('div'), 'sigil-pc-contrast-overlay')
  contrastMount.hidden = true
  const checkContrast = btn(openContrast)
  const showPreview = btn(openPreview)
  showPreview.hidden = !opts.canvasFrame
  const back = btn(() => leavePreview())
  back.hidden = true
  const cancel = btn(() => finish(0))
  const apply = btn(submit)
  apply.className = 'sigil-pc-primary'
  foot.append(count, back, cancel, showPreview, apply)
  body.append(
    pair,
    palette,
    moreColors,
    error,
    locateRejected,
    tools,
    rule,
    list,
    empty,
    more,
    changed,
  )
  dialog.append(sheet, head, body, previewMount, foot, contrastMount)

  let tree = engine.getTree()
  let groups = collectPageColorUses(tree, device, opts)
  const initialKey = opts.initialColor && reusableColorKey(opts.initialColor)
  let group: PageColorGroup | undefined =
    groups.find((item) => item.key === initialKey) ?? groups[0]
  let chosen = new Set(group?.uses.filter((use) => !use.locked).map((use) => use.key))
  let colorLimit = pageSize
  let limit = pageSize
  let filtered: PageColorUse[] = []
  let rejectedUse: PageColorUse | undefined
  let stale = false
  let notice: Caption | undefined
  let closed = false
  let applying = false
  let composing = false
  let queued = false
  let pageRevision = 0
  let previewRevision = 0
  let previewSource: Document | null = null
  let previewWidth = 0
  let previewEvents: AbortController | undefined
  let preview: ReturnType<typeof createStyleChangesPreviewPanel> | undefined
  let contrast: ReturnType<typeof createPageColorContrastPanel> | undefined
  let contrastTargets = new Set<string>()
  const contrastLocations = new WeakMap<ContrastRow, Text>()
  let savedScroll = { body: 0, list: 0 }
  const rowInputs = new Map<string, HTMLInputElement>()
  const samples = new Map<PageColorUse, HTMLElement>()

  function renderPalette() {
    const visible = groups.slice(0, colorLimit)
    if (group && !visible.includes(group)) visible.push(group)
    source.replaceChildren()
    if (!group) {
      const option = doc.createElement('option')
      option.value = ''
      option.textContent = t('choose')
      source.append(option)
    }
    for (const item of visible) {
      const option = doc.createElement('option')
      option.value = item.key
      option.textContent = item.value + ' · ' + item.uses.length
      source.append(option)
    }
    source.value = group?.key ?? ''
    source.disabled = !groups.length
    sourceInk.style.backgroundColor = group?.value ?? 'transparent'
    palette.replaceChildren()
    // The select also includes colors beyond the quick swatches.
    for (const item of groups.slice(0, 6)) {
      const button = btn(() => {
        selectGroup(item.key)
        palette.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
      })
      button.className = 'sigil-pc-swatch'
      button.title = item.value + ' · ' + item.uses.length
      button.setAttribute('aria-label', button.title)
      button.setAttribute('aria-pressed', String(group?.key === item.key))
      chip(button).style.backgroundColor = item.value
      palette.append(button)
    }
    palette.hidden = groups.length < 2
    moreColors.hidden = groups.length <= colorLimit
  }
  function selectGroup(key: string) {
    if (group?.key === key) return
    group = groups.find((item) => item.key === key)
    chosen = new Set(group?.uses.filter((use) => !use.locked).map((use) => use.key))
    stale = false
    notice = undefined
    search.value = ''
    limit = pageSize
    renderPalette()
    updateFilter()
  }
  function updateFilter() {
    const query = search.value.trim().normalize('NFKC').toLowerCase()
    filtered =
      group?.uses.filter(
        (use) =>
          !query ||
          [use.name, use.path, use.property]
            .join(' ')
            .normalize('NFKC')
            .toLowerCase()
            .includes(query),
      ) ?? []
    renderRows()
  }
  function renderRows() {
    const focused = doc.activeElement as HTMLInputElement | null
    const oldKey = focused && list.contains(focused) ? focused.value : undefined
    list.replaceChildren()
    rowInputs.clear()
    samples.clear()
    const frag = doc.createDocumentFragment()
    for (const use of filtered.slice(0, limit)) {
      const row = styled(doc.createElement('div'), 'sigil-pc-use')
      const label = doc.createElement('label')
      const input = doc.createElement('input')
      input.type = 'checkbox'
      input.dataset.colorUse = ''
      input.dataset.nodeId = use.id
      input.dataset.property = use.property
      input.value = use.key
      input.checked = chosen.has(use.key)
      input.disabled = use.locked
      rowInputs.set(use.key, input)
      const text = doc.createElement('span')
      const name = doc.createElement('strong')
      name.textContent = use.name
      const path = styled(doc.createElement('span'), 'sigil-pc-path')
      path.textContent = [use.path !== use.name ? use.path : '', use.property]
        .filter(Boolean)
        .join(' · ')
      text.append(name, path)
      const note = [
        use.locked ? t('locked') : '',
        use.source !== device ? t(use.source === 'desktop' ? 'fromDesktop' : 'fromTablet') : '',
        use.count > 1 ? t('repeated').replace('{n}', String(use.count)) : '',
      ].filter(Boolean)
      if (note.length) {
        const state = styled(doc.createElement('small'), 'sigil-pc-note')
        state.textContent = note.join(' · ')
        text.append(state)
      }
      label.append(input, text)
      row.append(label)
      if (showValues.checked) {
        const preview = styled(doc.createElement('code'), 'sigil-pc-sample')
        samples.set(use, preview)
        row.append(preview)
      }
      frag.append(row)
    }
    list.append(frag)
    if (oldKey) {
      const next = rowInputs.get(oldKey)
      if (next && !next.disabled) next.focus({ preventScroll: true })
      else search.focus({ preventScroll: true })
    }
    empty.hidden = !!filtered.length || (!group && !!groups.length)
    empty.textContent = t(groups.length ? 'noResults' : 'empty')
    list.hidden = !filtered.length
    more.hidden = filtered.length <= limit
    tools.hidden = rule.hidden = !group
    search.disabled = !group
    replacement.disabled = picker.disabled = !group
    renderAction()
  }
  function renderAction() {
    const value = replacement.value.trim()
    // Validate on the whole string before using it for a swatch or a declaration.
    const key = value && reusableColorKey(value)
    let problem: Caption | undefined
    rejectedUse = undefined
    if (group && value) {
      if (!key) problem = 'invalid'
      else if (key === group.key) problem = 'same'
      else if (!validPageColorReplacement(group, value, opts)) problem = 'rejected'
      else if (opts.acceptsStyleDeclaration) {
        rejectedUse = firstRejectedPageColorDeclaration(group, chosen, value, opts)
        if (rejectedUse) problem = 'rejectedStyle'
      }
    }
    error.textContent = problem
      ? [t(problem), rejectedUse?.name, rejectedUse?.property].filter(Boolean).join(' · ')
      : ''
    error.hidden = !problem
    locateRejected.hidden = !rejectedUse
    replacement.setAttribute(
      'aria-invalid',
      String(problem === 'invalid' || problem === 'rejected' || problem === 'rejectedStyle'),
    )
    newInk.style.backgroundColor = key ? value : 'transparent'
    const hex = nativeColorHex(key ? value : (group?.value ?? ''))
    if (hex && picker.value !== hex) picker.value = hex
    for (const [use, label] of samples) {
      const after =
        value && (!problem || problem === 'rejectedStyle') && chosen.has(use.key)
          ? previewPageColorValue(use, value)
          : use.value
      label.textContent = after !== use.value ? use.value + ' → ' + after : use.value
    }
    const selecting = !!search.value.trim()
    all.textContent = t(selecting ? 'allMatches' : 'all')
    clear.textContent = t(selecting ? 'clearMatches' : 'clear')
    all.disabled = !filtered.some((use) => !use.locked && !chosen.has(use.key))
    clear.disabled = !filtered.some((use) => chosen.has(use.key))
    count.textContent = group
      ? t('selected')
          .replace('{n}', String(chosen.size))
          .replace('{total}', String(group.uses.length))
      : ''
    apply.textContent = stale
      ? t('review')
      : t(chosen.size === 1 ? 'applyOne' : 'apply').replace('{n}', String(chosen.size))
    apply.disabled = !group || !chosen.size || (!stale && (!value || !!problem))
    showPreview.disabled = stale || apply.disabled
    changed.textContent = notice ? t(notice) : ''
    changed.hidden = !notice
  }
  function previewTargets(changes?: ReadonlyMap<string, unknown>) {
    const targets = new Map<string, { id: string; path: string }>()
    for (const use of group?.uses ?? []) {
      if (chosen.has(use.key) && !targets.has(use.id) && (!changes || changes.has(use.id))) {
        targets.set(use.id, { id: use.id, path: use.path })
      }
    }
    return [...targets.values()]
  }

  function previewLayout(open: boolean) {
    dialog.classList.toggle('sigil-style-preview-open', open)
    body.hidden = cancel.hidden = open
    previewMount.hidden = back.hidden = summary.hidden = !open
    showPreview.hidden = open || !opts.canvasFrame
  }

  function focusUses() {
    const control = !showPreview.disabled
      ? showPreview
      : stale && !apply.disabled
        ? apply
        : rejectedUse
          ? locateRejected
          : !source.disabled
            ? source
            : cancel
    control.focus({ preventScroll: true })
  }

  function showContrast(open: boolean) {
    contrastMount.hidden = !open
    head.inert = foot.inert = previewMount.inert = open
  }

  function closeContrast(discard = false) {
    const wasOpen = !contrastMount.hidden
    if (discard || contrast?.isScanning()) {
      contrast?.destroy()
      contrast = undefined
    }
    showContrast(false)
    if (wasOpen && !discard) checkContrast.focus({ preventScroll: true })
  }

  function openContrast() {
    if (closed || composing || !preview || !contrastMount.hidden || rescan()) return
    const active = preview
    showContrast(true)
    contrast ??= createPageColorContrastPanel(contrastMount, {
      i18n,
      scan: (signal, onProgress) =>
        scanPageColorContrast({
          root: tree,
          frame: active.frame,
          selected: contrastTargets,
          showingAfter: active.getAfter(),
          setAfter: active.setDraft,
          signal,
          onProgress,
          locations: contrastLocations,
          i18n,
          richText: opts.richText,
          registry: opts.registry,
        }),
      onBack() {
        closeContrast()
      },
      onAdjustColor() {
        if (rescan()) return
        leavePreview(false)
        replacement.focus({ preventScroll: true })
        replacement.select()
      },
      onReveal(row, terms) {
        if (rescan()) return
        const text = contrastLocations.get(row)
        closeContrast()
        if (!text) return
        const range = text.ownerDocument.createRange()
        const hit = terms && firstContrastTextMatch(text.data, terms)
        if (hit) {
          range.setStart(text, hit.start)
          range.setEnd(text, hit.end)
        } else range.selectNodeContents(text)
        active.showText(row.targetId, row.path, { range, highlightMatch: !!hit })
      },
    })
    contrast.focus()
  }

  function stopPreview() {
    closeContrast(true)
    contrastTargets.clear()
    previewEvents?.abort()
    previewEvents = undefined
    previewSource = null
    preview?.destroy()
    preview = undefined
  }

  function leavePreview(focus = true) {
    stopPreview()
    previewMount.replaceChildren()
    previewLayout(false)
    body.scrollTop = savedScroll.body
    list.scrollTop = savedScroll.list
    if (focus) focusUses()
  }

  function openPreview() {
    if (
      !opts.canvasFrame ||
      preview ||
      closed ||
      composing ||
      !dialog.open ||
      !dialog.isConnected ||
      mount.closest('[hidden],[inert]') ||
      rescan() ||
      !group ||
      !chosen.size
    )
      return
    renderAction()
    if (showPreview.disabled) return
    const value = replacement.value.trim()
    previewRevision = pageRevision
    savedScroll = { body: body.scrollTop, list: list.scrollTop }
    try {
      const changes = collectPageColorReplacementUpdates(tree, device, group, chosen, value, opts)
      if (previewRevision !== pageRevision || tree !== engine.getTree()) {
        rescan(true)
        return
      }
      if (!changes.size) {
        notice = 'previewFailed'
        renderAction()
        return
      }
      originalCode.textContent = originalCode.title = group.value
      proposedCode.textContent = proposedCode.title = value
      originalInk.style.backgroundColor = group.value
      proposedInk.style.backgroundColor = value
      notice = undefined
      previewLayout(true)
      previewSource = opts.canvasFrame.contentDocument
      previewWidth = previewSource?.defaultView?.innerWidth || opts.canvasFrame.clientWidth
      contrastTargets = new Set(changes.keys())
      preview = createStyleChangesPreviewPanel(previewMount, {
        extraAction: checkContrast,
        canvasFrame: opts.canvasFrame,
        root: tree,
        device,
        changes,
        targets: previewTargets(changes),
        stylesheets: engine.toJSON().stylesheets,
        text: t,
        onEscape: () => {
          if (composing) return
          if (!contrastMount.hidden) closeContrast()
          else leavePreview()
        },
      })
      previewEvents = new AbortController()
      const watch = { signal: previewEvents.signal }
      const checkFrame = () => rescan()
      opts.canvasFrame.addEventListener('load', checkFrame, watch)
      previewSource?.defaultView?.addEventListener('resize', checkFrame, watch)
      describePreview()
      preview.focus()
    } catch {
      leavePreview()
      notice = 'previewFailed'
      renderAction()
    }
  }

  function describePreview() {
    summary.setAttribute(
      'aria-label',
      t('source') +
        ' ' +
        originalCode.textContent +
        ' · ' +
        t('destination') +
        ' ' +
        proposedCode.textContent,
    )
  }

  function checkMatches(on: boolean) {
    for (const use of filtered) {
      if (on && !use.locked) chosen.add(use.key)
      else if (!on) chosen.delete(use.key)
      const input = rowInputs.get(use.key)
      if (input) input.checked = chosen.has(use.key)
    }
    renderAction()
  }
  function rescan(force = false) {
    if (closed || applying) return false
    const nextTree = engine.getTree()
    const outOfDate =
      !!preview &&
      (previewRevision !== pageRevision ||
        nextTree !== tree ||
        opts.canvasFrame?.contentDocument !== previewSource ||
        (previewSource?.defaultView?.innerWidth || opts.canvasFrame?.clientWidth) !== previewWidth)
    if (!force && !outOfDate && nextTree === tree) return false
    if (outOfDate) {
      leavePreview(false)
      notice = 'previewChanged'
    }
    const active = doc.activeElement
    const focused = active && dialog.contains(active) ? active : undefined
    const previous = group
    const samePage = nextTree.id === tree.id
    tree = nextTree
    groups = collectPageColorUses(tree, device, opts)
    group = samePage ? groups.find((item) => item.key === previous?.key) : undefined
    let different = false
    if (group && previous) {
      const old = new Map(previous.uses.map((use) => [use.key, use]))
      different = old.size !== group.uses.length
      const keep = new Set<string>()
      for (const use of group.uses) {
        const former = old.get(use.key)
        if (!former || !equivalent(former, use)) different = true
        else if (chosen.has(use.key) && !use.locked) keep.add(use.key)
      }
      chosen = keep
      if (different) {
        stale = true
        notice = 'stale'
      }
    } else {
      chosen.clear()
      stale = false
      if (previous) {
        notice = 'gone'
        different = true
      }
    }
    renderPalette()
    updateFilter()
    if (outOfDate) focusUses()
    else if (preview) {
      describePreview()
      preview.translate(previewTargets())
    } else if (
      focused &&
      (focused.closest('[hidden]') ||
        focused.matches(':disabled') ||
        !dialog.contains(doc.activeElement))
    ) {
      const next = source.disabled ? cancel : source
      next.focus({ preventScroll: true })
    }
    return different || outOfDate
  }
  function submit() {
    if (
      closed ||
      composing ||
      applying ||
      !contrastMount.hidden ||
      !dialog.open ||
      !dialog.isConnected ||
      mount.closest('[inert],[hidden]')
    )
      return
    if (rescan()) return
    if (!group || !chosen.size) return
    if (stale) {
      stale = false
      notice = undefined
      renderAction()
      return
    }
    renderAction()
    if (apply.disabled) {
      if (preview) leavePreview()
      return
    }
    applying = true
    let affected = 0
    try {
      affected = applyPageColorReplacement(
        engine,
        device,
        group,
        chosen,
        replacement.value.trim(),
        opts,
      )
    } catch {
      notice = 'failed'
    } finally {
      applying = false
    }
    if (affected) {
      finish(affected)
      return
    }
    if (preview) leavePreview()
    rescan(true)
    notice ??= 'failed'
    renderAction()
  }
  function translate(refreshNames = true) {
    title.textContent = t('title')
    description.textContent = t(device)
    sourceLabel.textContent = t('source')
    replacementLabel.textContent = t('destination')
    picker.setAttribute('aria-label', t('picker'))
    locateRejected.textContent = t('showRejected')
    palette.setAttribute('aria-label', t('palette'))
    moreColors.textContent = t('moreColors')
    usesTitle.textContent = t('uses')
    search.setAttribute('aria-label', t('search'))
    search.placeholder = t('search')
    showLabel.textContent = t('show')
    more.textContent = t('more')
    cancel.textContent = t('cancel')
    back.textContent = t('back')
    showPreview.textContent = t('preview')
    checkContrast.textContent = t('contrast')
    contrast?.translate()
    if (refreshNames) rescan(true)
    else {
      renderPalette()
      updateFilter()
    }
  }
  source.addEventListener('change', () => selectGroup(source.value))
  replacement.addEventListener('input', renderAction)
  picker.addEventListener('input', () => {
    replacement.value = picker.value
    renderAction()
  })
  search.addEventListener('input', () => {
    limit = pageSize
    updateFilter()
  })
  list.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement
    if (rowInputs.get(input.value) !== input || input.disabled) return
    if (input.checked) chosen.add(input.value)
    else chosen.delete(input.value)
    renderAction()
  })
  showValues.addEventListener('change', renderRows)
  dialog.addEventListener('compositionstart', () => {
    composing = true
  })
  dialog.addEventListener('compositionend', () => {
    composing = false
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229 || composing || event.defaultPrevented) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (!contrastMount.hidden) closeContrast()
      else if (preview) leavePreview()
      else finish(0)
    } else if (event.key === 'Tab') {
      const report = contrastMount.hidden ? undefined : contrast
      const first =
        report?.firstControl ?? preview?.firstControl ?? (source.disabled ? cancel : source)
      const last = report?.lastControl() ?? (apply.disabled ? cancel : apply)
      if (event.shiftKey && doc.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && doc.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (composing) return
    if (!contrastMount.hidden) closeContrast()
    else if (preview) leavePreview()
    else finish(0)
  })
  dialog.addEventListener('close', () => finish(0))
  const unsubscribe = engine.subscribe((event) => {
    if (applying || (event.type !== 'patch' && event.type !== 'tree')) return
    pageRevision++
    if (queued) return
    queued = true
    queueMicrotask(() => {
      queued = false
      rescan()
    })
  })
  const stopLocale = subscribeLocale(i18n, () => translate())
  function finish(count: number) {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    stopPreview()
    if (dialog.open) dialog.close()
    dialog.remove()
    const back = opts.getTrigger?.() ?? trigger
    if (back?.isConnected && !back.closest('[inert],[hidden]') && !back.matches(':disabled'))
      back.focus({ preventScroll: true })
    opts.onClose?.(count)
  }
  try {
    mount.append(dialog)
    translate(false)
    dialog.showModal()
    const initialFocus = source.disabled ? cancel : source
    initialFocus.focus({ preventScroll: true })
  } catch (error) {
    finish(0)
    throw error
  }
  return { close: () => finish(0) }
}
