import {
  createId,
  updateNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type SigilDoc,
  type Style,
} from '@cluion/sigil-core'
import {
  batchBoxSpacingChanges,
  batchBoxSpacingInheritance,
  boxSides,
  isBoxSideValue,
  readBoxSpacing,
  readBoxSpacingReference,
  type BoxProperty,
  type BoxSide,
} from './box-spacing.js'
import { createPaletteColorField } from './canvas-color-edit.js'
import { canvasColorPaletteStyles } from './canvas-color-palette.js'
import { keepsInlinePriority } from './canvas-padding-draft.js'
import type { ColorPins } from './color-pins.js'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { firstContrastTextMatch } from './contrast-result-search.js'
import { acceptsFlowComponents } from './flow-container.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  batchLayerAppearanceChanges,
  isLayerAppearanceColor,
  layerAppearanceProperties,
  normalizeLayerAppearance,
  type LayerAppearanceValues,
} from './layer-appearance.js'
import { createLayerStyleReference, layerStyleReferenceStyles } from './layer-style-reference.js'
import {
  batchLayerSizeChanges,
  readLayerSizeReference,
  type LayerSizeValues,
} from './layer-size.js'
import {
  layoutSizeProperties,
  normalizeLayoutSize,
  type LayoutSizeProperty,
} from './layout-size-value.js'
import {
  createPageColorContrastPanel,
  type ContrastRow,
  type ContrastSearchState,
} from './page-color-contrast-panel.js'
import { scanPageColorContrast } from './page-color-contrast-scan.js'
import { collectPageColors } from './page-colors.js'
import { deviceLabel } from './style-device.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
  type StylePreviewView,
} from './style-transfer-preview-panel.js'

const copy = {
  title: ['批次調整內外距', 'Adjust spacing for selected layers'],
  property: ['間距類型', 'Spacing type'],
  padding: ['內距', 'Padding'],
  margin: ['外距', 'Margin'],
  both: ['內距與外距', 'Padding and margin'],
  top: ['上', 'Top'],
  right: ['右', 'Right'],
  bottom: ['下', 'Bottom'],
  left: ['左', 'Left'],
  sides: ['四邊的間距', 'Spacing on each side'],
  presets: ['四邊同值', 'Set all sides'],
  keep: ['留空維持', 'Keep current'],
  inherit: ['沿用上層裝置', 'Inherit from wider device'],
  inherit_hint: [
    '套用後會移除這組間距在目前裝置的覆寫。',
    'Applying removes this spacing override from the current device.',
  ],
  count: ['{device} · {n} 個所選圖層', '{device} · {n} selected layers'],
  skipped_locked: ['略過 {n} 個鎖定的圖層。', 'Locked layers skipped: {n}.'],
  skipped_unsupported: ['略過 {n} 個不支援此操作的圖層。', 'Unsupported layers skipped: {n}.'],
  review: ['查看所選圖層', 'Review selected layers'],
  changed: ['將更新 {n} 個圖層', '{n} layers will change'],
  changed_one: ['將更新 1 個圖層', '1 layer will change'],
  guarded_one: [
    '有 1 個圖層的間距受到其他 CSS 宣告控制。',
    'Other CSS declarations control spacing on 1 layer.',
  ],
  guarded: [
    '有 {n} 個圖層的間距受到其他 CSS 宣告控制。',
    'Other CSS declarations control spacing on {n} layers.',
  ],
  invalid: ['請修正標記的間距數值。', 'Check the highlighted spacing values.'],
  stale: [
    '文件、選取範圍或畫布尺寸已變更。請關閉後重新核對。',
    'The document, selection, or canvas width changed. Reopen to review the current layout.',
  ],
  failed: ['無法套用間距，請重新核對。', 'Could not apply spacing. Review the current layout.'],
  preview: ['預覽間距', 'Preview spacing'],
  contrast: ['檢查文字對比', 'Check text contrast'],
  contrast_return: ['返回文字對比', 'Return to text contrast'],
  contrast_adjust: ['調整外觀', 'Adjust appearance'],
  back: ['返回間距設定', 'Back to spacing settings'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用間距', 'Apply spacing'],
  width: ['寬度', 'Width'],
  'max-width': ['最大寬度', 'Maximum width'],
  'min-height': ['最小高度', 'Minimum height'],
  'border-radius': ['圓角', 'Corner radius'],
  opacity: ['不透明度（%）', 'Opacity (%)'],
  'background-color': ['背景顏色', 'Background color'],
  color: ['文字顏色', 'Text color'],
  size_hint: [
    '留空保留目前值。數字預設為 px，也可以輸入 100% 或 18rem。',
    'Leave a field blank to keep its value. Numbers default to px. You can also enter 100% or 18rem.',
  ],
  size_source: ['尺寸來源', 'Size source'],
  size_manually: ['自行輸入', 'Enter manually'],
  size_reference: ['參照所選圖層', 'Use a selected layer'],
  size_reference_hint: [
    '勾選的尺寸會套用到其他所選圖層。',
    'Apply the checked sizes to the other selected layers.',
  ],
  size_reference_fields: ['選擇要沿用的尺寸', 'Sizes to use'],
  size_reference_unavailable: ['無可沿用的值', 'Unavailable'],
  reference_kept: ['保留參照圖層', 'Reference layer kept'],
  will_change: ['將更新尺寸', 'Will change size'],
  unchanged: ['保留目前尺寸', 'Current size kept'],
  protected: ['尺寸受其他 CSS 宣告控制', 'Other CSS declarations control size'],
} as const

const sizeCopy: Partial<Record<keyof typeof copy, readonly [string, string]>> = {
  title: ['批次調整尺寸', 'Adjust size for selected layers'],
  sides: ['尺寸欄位', 'Size fields'],
  inherit_hint: [
    '勾選要清除覆寫的尺寸。這些欄位會沿用較寬裝置的樣式。',
    'Choose which size overrides to remove. These fields will use styles from wider devices.',
  ],
  invalid: [
    '請輸入有效的非負尺寸。寬度也可用 auto，最大寬度可用 none。',
    'Enter a valid non-negative size. Width also accepts auto, and maximum width accepts none.',
  ],
  guarded_one: [
    '有 1 個圖層的尺寸受到其他 CSS 宣告控制。',
    'Other CSS declarations control size on 1 layer.',
  ],
  guarded: [
    '有 {n} 個圖層的尺寸受到其他 CSS 宣告控制。',
    'Other CSS declarations control size on {n} layers.',
  ],
  failed: ['無法套用尺寸，請重新核對。', 'Could not apply the sizes. Review the current layout.'],
  preview: ['預覽尺寸', 'Preview size'],
  back: ['返回尺寸設定', 'Back to size settings'],
  apply: ['套用尺寸', 'Apply size'],
}

const spacingCopy: typeof sizeCopy = {
  size_source: ['間距來源', 'Spacing source'],
  size_reference_fields: ['選擇要沿用的邊', 'Sides to use'],
  size_reference_hint: [
    '勾選的邊會套用到其他所選圖層。',
    'Apply the checked sides to the other selected layers.',
  ],
  will_change: ['將更新間距', 'Will change spacing'],
  unchanged: ['保留目前間距', 'Current spacing kept'],
  protected: ['間距受其他 CSS 宣告控制', 'Other CSS declarations control spacing'],
}

const appearanceCopy: typeof sizeCopy = {
  title: ['批次調整外觀', 'Adjust appearance for selected layers'],
  sides: ['外觀欄位', 'Appearance fields'],
  size_hint: [
    '留空保留原值。圓角可輸入 12px 或 50%，不透明度可輸入 0 至 100。',
    'Leave a field blank to keep its value. Enter a radius like 12px or 50% and an opacity from 0 to 100.',
  ],
  inherit_hint: [
    '勾選要清除的外觀覆寫，讓欄位沿用較寬裝置的樣式。',
    'Choose which appearance overrides to remove so these fields inherit from wider devices.',
  ],
  invalid: ['請修正標記的外觀欄位。', 'Check the highlighted appearance fields.'],
  guarded_one: [
    '有 1 個圖層的外觀受到其他 CSS 宣告控制。',
    'Other CSS declarations control appearance on 1 layer.',
  ],
  guarded: [
    '有 {n} 個圖層的外觀受到其他 CSS 宣告控制。',
    'Other CSS declarations control appearance on {n} layers.',
  ],
  will_change: ['將更新外觀', 'Will change appearance'],
  unchanged: ['保留目前外觀', 'Current appearance kept'],
  protected: ['外觀受其他 CSS 宣告控制', 'Other CSS declarations control appearance'],
  failed: ['無法套用外觀，請重新核對。', 'Could not apply the appearance. Review the changes.'],
  preview: ['預覽外觀', 'Preview appearance'],
  back: ['返回外觀設定', 'Back to appearance settings'],
  apply: ['套用外觀', 'Apply appearance'],
}

export type LayerBoxMode = 'spacing' | 'size' | 'appearance'

export function acceptsLayerBoxMode(
  node: ComponentNode,
  mode: LayerBoxMode,
  richText?: Pick<RichTextResolver, 'supports'>,
): boolean {
  return (
    !node.locked &&
    (acceptsFlowComponents(node, richText) ||
      (!isOpaqueComponent(node, { richText }) &&
        ((mode !== 'spacing' && node.type === 'button') ||
          (mode === 'appearance' && node.type === 'image'))))
  )
}

const spacingProperties = ['padding', 'margin'] as const
const combinedSpacing = spacingProperties.map((property) => ({
  property,
  fields: boxSides.map((side) => ({ side, key: `${property}-${side}` as const })),
}))
type SpacingReferenceField = BoxSide | `${BoxProperty}-${BoxSide}`
type SpacingValues = Partial<Record<BoxSide, string>>
const combinedSpacingFields = new Map(
  combinedSpacing.flatMap(({ property, fields }) =>
    fields.map(({ key, side }) => [key, { property, side }] as const),
  ),
)

const styles = `
.sigil-layer-spacing {box-sizing:border-box;inline-size:min(32rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
 --spacing-dialog-padding:12px; margin:auto;padding:var(--spacing-dialog-padding);overflow:auto;
 border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:12px;
 background:var(--st-bg);color:var(--st-text);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
 --st-bg:var(--sigil-color-surface,#fff);--st-text:var(--sigil-color-text,#172033);--st-line:var(--sigil-color-border,#cbd5e1);
 --st-accent:var(--sigil-color-accent,#4338ca);--st-muted:var(--sigil-color-muted,#475569);--st-soft:var(--sigil-color-surface-2,#eef2ff);--spacing-on:#fff;}
.sigil-layer-spacing.sigil-theme-dark {color-scheme:dark;--st-bg:var(--sigil-color-surface,#1e293b);--st-text:var(--sigil-color-text,#f1f5f9);
 --st-line:var(--sigil-color-border,#64748b);--st-accent:var(--sigil-color-accent,#a5b4fc);--st-muted:var(--sigil-color-muted,#cbd5e1);--st-soft:var(--sigil-color-surface-2,#343d61);--spacing-on:#101827;}
.sigil-layer-spacing::backdrop {background:#0f172a70;}
.sigil-layer-spacing [hidden] {display:none;}
.sigil-layer-spacing :is(form,header,.sigil-layer-spacing-fields,label):not([hidden]) {display:grid;gap:6px;min-inline-size:0;}
.sigil-layer-spacing :is(h2,p,fieldset,ul) {margin:0;overflow-wrap:anywhere;}
.sigil-layer-spacing h2 {font-size:1.12rem;}
.sigil-layer-spacing fieldset {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;border:0;padding:0;min-inline-size:0;}
${layerStyleReferenceStyles}
.sigil-layer-spacing :is(input,select,button) {box-sizing:border-box;min-inline-size:0;min-block-size:44px;padding:4px 8px;
 border:1px solid var(--st-line);border-radius:6px;background:var(--st-bg);color:inherit;font:inherit;}
.sigil-layer-spacing input[type=text] {inline-size:100%;font-size:16px;}
.sigil-layer-spacing input[type=checkbox] {min-block-size:0;inline-size:18px;block-size:18px;margin:0;accent-color:var(--st-accent);}
.sigil-layer-spacing label:has(input[type=checkbox]):not([hidden]) {display:flex;align-items:center;gap:7px;min-block-size:44px;cursor:pointer;}
.sigil-layer-spacing [aria-invalid=true] {border-color:var(--sigil-color-danger,#b91c1c);}
.sigil-layer-spacing :is(input,select,button,summary):focus-visible {outline:2px solid var(--st-accent);outline-offset:-2px;}
.sigil-layer-spacing :is(footer,.sigil-layer-spacing-presets):not([hidden]) {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-layer-spacing footer {justify-content:flex-end;}
.sigil-layer-spacing footer button[type=submit]:not(:disabled) {background:var(--st-accent);color:var(--spacing-on);border-color:transparent;font-weight:650;}
.sigil-layer-spacing button:disabled {opacity:.55;}
.sigil-layer-spacing summary {min-block-size:44px;align-content:center;cursor:pointer;}
.sigil-layer-spacing-fields ul {max-block-size:8em;overflow:auto;padding-inline-start:20px;}
.sigil-layer-spacing-fields li small {display:block;color:var(--st-muted);}
.sigil-layer-spacing [data-spacing-note] {color:var(--st-muted);}
.sigil-layer-spacing .sigil-appearance-color-field {grid-column:1/-1;overflow-wrap:anywhere;}
.sigil-layer-spacing .sigil-appearance-color-heading label {color:inherit;}
.sigil-layer-spacing:not([data-preview]) {overflow:hidden;}
.sigil-layer-spacing:not([data-preview]) > form:not([hidden]) {
 display:flex;flex-direction:column;max-block-size:calc(100dvh - 26px - 2 * var(--spacing-dialog-padding));}
.sigil-layer-spacing:not([data-preview]) .sigil-layer-spacing-fields {
 min-block-size:0;overflow:auto;overscroll-behavior:contain;padding:2px;margin:-2px;}
.sigil-layer-spacing:not([data-preview]) :is(header,[data-spacing-status],footer) {flex:none;}
@media(max-width:480px) {
 .sigil-layer-spacing[data-box-reference] footer:not([hidden]) {
  display:grid;grid-template-columns:auto repeat(2,minmax(0,1fr));}
 .sigil-layer-spacing[data-box-reference] footer button {overflow-wrap:anywhere;}
 .sigil-layer-spacing[data-box-reference] footer button[type=submit] {grid-column:-2;}
}
.sigil-layer-spacing[data-preview] {inline-size:min(68rem,calc(100% - 16px));block-size:min(46rem,calc(100dvh - 24px));}
.sigil-layer-spacing[data-preview] > form:not([hidden]) {display:flex;flex-direction:column;block-size:100%;}
.sigil-layer-spacing .sigil-style-target-preview:not([hidden]) {flex:1 1 0;min-block-size:6rem;}
.sigil-layer-spacing[data-search-batch] .sigil-style-preview-location {flex:none;}
@media(max-width:620px) {
 .sigil-layer-spacing:is([data-box-reference],[data-search-batch])[data-preview] {overflow:hidden;}
 .sigil-layer-spacing:is([data-box-reference],[data-search-batch])[data-preview] > form:not([hidden]):has(.sigil-style-preview-panes[data-comparing]) {min-block-size:0;}
 .sigil-layer-spacing:is([data-box-reference],[data-search-batch])[data-preview] .sigil-style-target-preview:not([hidden]) {
  overflow:auto;overscroll-behavior:contain;}
 .sigil-layer-spacing:is([data-box-reference],[data-search-batch])[data-preview] .sigil-style-preview-viewport {min-block-size:8rem;}
 .sigil-layer-spacing:is([data-box-reference],[data-search-batch])[data-preview] .sigil-style-preview-viewport:has([data-comparing]) {
  min-block-size:12rem;}
 .sigil-layer-spacing:is([data-box-reference],[data-search-batch])[data-preview] :is(header,[data-spacing-status],footer) {flex:none;}
}
.sigil-layer-spacing[data-contrast] {overflow:hidden;}
.sigil-layer-contrast {
 position:absolute;inset:0;z-index:6;overflow:hidden;
 --pc-bg:var(--st-bg);--pc-text:var(--st-text);--pc-muted:var(--st-muted);--pc-line:var(--st-line);
 --pc-accent:var(--st-accent);--pc-tint:var(--st-soft);--pc-error:var(--sigil-color-danger,#a0211e);
 background:var(--pc-bg);}
.sigil-layer-contrast input[type=search] {font-size:16px;}
.sigil-layer-spacing.sigil-theme-dark .sigil-layer-contrast {--pc-error:#ffb4aa;}
${styleChangesPreviewStyles}
`

export function openLayerBoxDialog(options: {
  mode: LayerBoxMode
  engine: Engine
  trigger: HTMLElement
  members: readonly ComponentNode[]
  search?: { paths: ReadonlyMap<string, string>; lockedCount: number; unsupportedCount: number }
  device: ResponsiveDevice
  canvasFrame?: HTMLIFrameElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  acceptsSpacingValue?: (value: string) => boolean
  acceptsStyleDeclaration?: (property: string, value: string) => boolean
  colorPins?: ColorPins
  isCurrent(): boolean
  onClose(count: number): void
}) {
  const { engine, trigger, members, device, canvasFrame, i18n, search } = options
  const sizing = options.mode === 'size'
  const appearance = options.mode === 'appearance'
  const spacing = options.mode === 'spacing'
  const modeCopy = appearance ? appearanceCopy : sizing ? sizeCopy : spacingCopy
  const expected = engine.getTree()
  const doc = trigger.ownerDocument
  const scratch = doc.createElement('span').style
  const events = new AbortController()
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-spacing'
  dialog.toggleAttribute('data-appearance', appearance)
  dialog.toggleAttribute('data-box-reference', sizing || spacing)
  dialog.toggleAttribute('data-search-batch', !!search)
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = appearance ? styles + canvasColorPaletteStyles : styles
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-spacing-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const header = doc.createElement('header')
  const context = doc.createElement('p')
  const skipped = doc.createElement('p')
  skipped.dataset.spacingNote = ''
  skipped.hidden = !search || !(search.lockedCount || search.unsupportedCount)
  header.append(title, context)
  const form = doc.createElement('form')
  form.noValidate = true
  const settings = doc.createElement('div')
  settings.className = 'sigil-layer-spacing-fields'
  if (search) settings.append(skipped)
  const propertyLabel = doc.createElement('label')
  const propertyText = doc.createElement('span')
  const propertyInput = doc.createElement('select')
  const properties = spacingProperties.map((property) => {
    const option = doc.createElement('option')
    option.value = property
    propertyInput.append(option)
    return { property, option }
  })
  const combinedOption = doc.createElement('option')
  combinedOption.value = 'both'
  combinedOption.hidden = combinedOption.disabled = true
  propertyInput.append(combinedOption)
  let lastSpacingProperty: BoxProperty = 'padding'
  propertyLabel.append(propertyText, propertyInput)
  propertyLabel.hidden = !spacing
  const inheritLabel = doc.createElement('label')
  const inherit = doc.createElement('input')
  inherit.type = 'checkbox'
  const inheritText = doc.createElement('span')
  inheritLabel.append(inherit, inheritText)
  inheritLabel.hidden = device === 'desktop'
  const inheritHint = doc.createElement('p')
  inheritHint.dataset.spacingNote = ''
  inheritHint.id = title.id + '-inherit'
  inherit.setAttribute('aria-describedby', inheritHint.id)
  const fields = doc.createElement('fieldset')
  const fieldTitle = doc.createElement('legend')
  fields.append(fieldTitle)
  const sizeHint = doc.createElement('p')
  sizeHint.id = title.id + '-size-hint'
  sizeHint.dataset.spacingNote = ''
  const referenceOptions = {
    doc,
    id: title.id,
    members,
    name,
    fieldName: t,
    labels: () => ({
      source: t('size_source'),
      manual: t('size_manually'),
      layers: t('size_reference'),
      fields: t('size_reference_fields'),
      hint: t('size_reference_hint'),
      unavailable: t('size_reference_unavailable'),
    }),
  }
  const sizeReference = sizing
    ? createLayerStyleReference<LayoutSizeProperty>({
        ...referenceOptions,
        sections: [{ properties: layoutSizeProperties }],
        defaults: ['width'],
        read: (node) => readLayerSizeReference(node, device),
        accepts: acceptsDeclaration,
      })
    : undefined
  const spacingReference = spacing
    ? createLayerStyleReference<SpacingReferenceField>({
        ...referenceOptions,
        sections: [
          { properties: boxSides, visible: () => propertyInput.value !== 'both' },
          ...combinedSpacing.map(({ property, fields }) => ({
            properties: fields.map(({ key }) => key),
            visible: () => propertyInput.value === 'both',
            title: () => t(property),
          })),
        ],
        defaults: [...boxSides, ...combinedSpacingFields.keys()],
        read: readSpacingReference,
        fieldName: (key) => t(spacingReferenceField(key).side),
        accepts(key, value) {
          const { property, side } = spacingReferenceField(key)
          return accepts(property, side, value)
        },
      })
    : undefined
  const referenceControl = sizeReference ?? spacingReference
  const values = (
    sizing
      ? layoutSizeProperties.map((key) => ({ kind: 'size', key }) as const)
      : appearance
        ? layerAppearanceProperties.map((key) => ({ kind: 'appearance', key }) as const)
        : boxSides.map((key) => ({ kind: 'spacing', key }) as const)
  ).map((value) => {
    const key = value.key
    const colorField = isLayerAppearanceColor(key)
      ? createPaletteColorField(doc, editValues, {
          i18n,
          colorPins: options.colorPins,
          labelPaletteByField: true,
          acceptsColorValue: (color) => acceptsDeclaration(key, color),
          pageColors: () =>
            collectPageColors(expected, device, (color) => acceptsDeclaration(key, color)),
        })
      : undefined
    const label = colorField?.element ?? doc.createElement('label')
    const caption = colorField ? undefined : doc.createElement('span')
    const input = colorField?.focusTarget ?? doc.createElement('input')
    if (caption) {
      input.type = 'text'
      if (key === 'opacity') input.inputMode = 'decimal'
      input.autocomplete = 'off'
      input.spellcheck = false
      label.append(caption, input)
    }
    fields.append(label)
    if (value.kind === 'spacing') return { ...value, label, caption, input }
    input.setAttribute('aria-describedby', sizeHint.id)
    const resetLabel = doc.createElement('label')
    const reset = doc.createElement('input')
    reset.type = 'checkbox'
    const resetCaption = doc.createElement('span')
    resetLabel.append(reset, resetCaption)
    fields.append(resetLabel)
    return { ...value, label, caption, input, resetLabel, reset, resetCaption, colorField }
  })
  const presets = doc.createElement('div')
  presets.className = 'sigil-layer-spacing-presets'
  presets.setAttribute('role', 'group')
  const presetTitle = doc.createElement('span')
  presetTitle.id = title.id + '-presets'
  presetTitle.dataset.spacingNote = ''
  presetTitle.style.flexBasis = '100%'
  presets.setAttribute('aria-labelledby', presetTitle.id)
  presets.append(presetTitle)
  for (const px of spacing ? [0, 8, 16, 24, 32] : []) {
    const preset = button(() => {
      for (const { input } of values) input.value = `${px}px`
      failure = false
      refresh()
    })
    preset.textContent = `${px}px`
    presets.append(preset)
  }
  const details = doc.createElement('details')
  const summary = doc.createElement('summary')
  const list = doc.createElement('ul')
  details.append(summary, list)
  details.addEventListener('toggle', () => {
    if (details.open && !list.childElementCount) fillNames()
  })
  const changeSummary = doc.createElement('p')
  changeSummary.setAttribute('role', 'status')
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  status.dataset.spacingNote = ''
  status.dataset.spacingStatus = ''
  settings.append(propertyLabel)
  if (referenceControl) settings.append(referenceControl.element)
  settings.append(inheritLabel, inheritHint, sizeHint, fields, presets, changeSummary, details)
  const previewMount = doc.createElement('div')
  previewMount.className = 'sigil-style-target-preview'
  previewMount.hidden = true
  const contrastMount = doc.createElement('div')
  contrastMount.className = 'sigil-layer-contrast'
  contrastMount.hidden = true
  const footer = doc.createElement('footer')
  const cancel = button(() => close())
  const showPreview = button(openPreview)
  const back = button(leavePreview)
  const checkContrast = button(openContrast)
  back.hidden = true
  const apply = doc.createElement('button')
  apply.type = 'submit'
  footer.append(cancel, showPreview, back, apply)
  form.append(header, settings, previewMount, status, footer)
  dialog.append(style, form, contrastMount)

  let closed = false
  let composing = false
  let applying = false
  let failure = false
  let plan = new Map<string, Style>()
  let referenceId: string | undefined
  const guardedMembers = new Set<string>()
  let preview:
    | {
        panel: ReturnType<typeof createStyleChangesPreviewPanel>
        signature: string
        width: number
        frame: Document
        meta: SigilDoc['meta']
        stylesheets: SigilDoc['stylesheets']
        nodes: readonly ComponentNode[]
      }
    | undefined
  let settingsScroll = 0
  let savedPreview: StylePreviewView | undefined
  let contrast:
    | {
        report: ReturnType<typeof createPageColorContrastPanel>
        source: ReturnType<typeof contrastSource>
        events: AbortController
        invalidated: boolean
      }
    | undefined
  let contrastSearch: ContrastSearchState | undefined
  let contrastScroll = 0
  const readings = new Map<BoxProperty, Map<string, ReturnType<typeof readBoxSpacing>>>()

  function english() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale)
  }
  function t(key: keyof typeof copy) {
    const labels = modeCopy?.[key] ?? copy[key]
    return uiText(i18n, `layers.${options.mode}_${key}`, labels[english() ? 1 : 0])
  }
  function button(action: () => void) {
    const element = doc.createElement('button')
    element.type = 'button'
    element.addEventListener('click', action)
    return element
  }
  function name(node: ComponentNode) {
    const label = componentDisplayName(node, { richText: options.richText, i18n })
    const path = search?.paths.get(node.id)
    return path ? path + ' › ' + label : label
  }
  function previewTargets(nodes: readonly ComponentNode[]) {
    return nodes.map((node) => ({ id: node.id, path: name(node) }))
  }
  function fillNames() {
    list.replaceChildren(
      ...members.map((node) => {
        const item = doc.createElement('li')
        item.textContent = name(node)
        if (!spacing || referenceId || search) {
          const note = doc.createElement('small')
          note.textContent = t(
            node.id === referenceId
              ? 'reference_kept'
              : guardedMembers.has(node.id)
                ? 'protected'
                : plan.has(node.id)
                  ? 'will_change'
                  : 'unchanged',
          )
          item.append(note)
        }
        return item
      }),
    )
  }
  function alive() {
    return (
      !closed &&
      expected === engine.getTree() &&
      options.isCurrent() &&
      !dialog.closest('[hidden],[inert]')
    )
  }
  function width() {
    return canvasFrame?.contentWindow?.innerWidth ?? 0
  }
  function accepts(property: BoxProperty, side: BoxSide, value: string) {
    try {
      return (
        isBoxSideValue(property, value) &&
        options.acceptsSpacingValue?.(value) !== false &&
        options.acceptsStyleDeclaration?.(`${property}-${side}`, value) !== false
      )
    } catch {
      return false
    }
  }
  function acceptsDeclaration(property: string, value: string) {
    if (!value) return false
    try {
      return options.acceptsStyleDeclaration?.(property, value) !== false
    } catch {
      return false
    }
  }
  function styleEdit(style: Style) {
    return device === 'desktop' ? { style } : { responsiveStyles: { [device]: style } }
  }

  function spacingReferenceField(key: SpacingReferenceField) {
    return (
      combinedSpacingFields.get(key as `${BoxProperty}-${BoxSide}`) ?? {
        property: lastSpacingProperty,
        side: key as BoxSide,
      }
    )
  }
  function readSpacingReference(
    node: ComponentNode,
  ): Partial<Record<SpacingReferenceField, string>> {
    if (propertyInput.value !== 'both')
      return readBoxSpacingReference(node, device, lastSpacingProperty)
    const result: Partial<Record<SpacingReferenceField, string>> = {}
    for (const { property, fields } of combinedSpacing) {
      const available = readBoxSpacingReference(node, device, property)
      for (const { side, key } of fields) result[key] = available[side]
    }
    return result
  }
  function selectedSpacingValues(values: Partial<Record<SpacingReferenceField, string>>) {
    if (propertyInput.value !== 'both') return [{ property: lastSpacingProperty, values }]
    return combinedSpacing.map(({ property, fields }) => {
      const selected: SpacingValues = {}
      for (const { side, key } of fields) if (values[key]) selected[side] = values[key]
      return { property, values: selected }
    })
  }
  function spacingReadings(property: BoxProperty) {
    let current = readings.get(property)
    if (!current) {
      current = new Map(members.map((node) => [node.id, readBoxSpacing(node, device, property)]))
      readings.set(property, current)
    }
    return current
  }

  function refresh() {
    if (propertyInput.value === 'padding' || propertyInput.value === 'margin')
      lastSpacingProperty = propertyInput.value
    const sourceSize = sizeReference?.refresh()
    const sourceSpacing = spacingReference?.refresh()
    if (!sourceSpacing && propertyInput.value === 'both') propertyInput.value = lastSpacingProperty
    combinedOption.hidden = combinedOption.disabled = !sourceSpacing
    const showedReference = referenceId !== undefined
    referenceId = sourceSize?.id ?? sourceSpacing?.id
    const usingReference = referenceId !== undefined
    const showOutcomes = !spacing || usingReference || !!search
    const inheriting = !usingReference && inherit.checked
    inheritLabel.hidden = device === 'desktop' || usingReference
    fields.hidden = usingReference || (spacing && inheriting)
    presets.hidden = !spacing || inheriting || usingReference
    inheritHint.hidden = !inheriting
    sizeHint.hidden = spacing || inheriting || usingReference
    const changes: Partial<Record<SpacingReferenceField, string>> = sourceSpacing?.values ?? {}
    const sizes: LayerSizeValues = sourceSize?.values ?? {}
    const appearanceValues: LayerAppearanceValues = {}
    let invalid = false
    for (const field of usingReference ? [] : values) {
      const { input } = field
      const raw = input.value.trim()
      if (field.kind !== 'spacing') {
        field.label.hidden = inheriting
        field.resetLabel.hidden = !inheriting
        const value =
          field.kind === 'size'
            ? normalizeLayoutSize(field.key, raw)
            : normalizeLayerAppearance(field.key, raw, scratch)
        const bad = !inheriting && !!raw && !acceptsDeclaration(field.key, value)
        if (field.colorField)
          field.colorField.refresh({
            label: t(field.key),
            hint: t('keep'),
            disabled: inheriting,
            invalid: bad,
            statusId: `${sizeHint.id} ${status.id}`,
            language: english() ? 1 : 0,
          })
        else input.setAttribute('aria-invalid', String(bad))
        if (bad) invalid = true
        else if (inheriting ? field.reset.checked : !!value) {
          const next = inheriting ? '' : value
          if (field.kind === 'size') sizes[field.key] = next
          else appearanceValues[field.key] = next
        }
        continue
      }
      const value = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw) ? `${raw}px` : raw
      const bad = !inheriting && !!value && !accepts(lastSpacingProperty, field.key, value)
      input.setAttribute('aria-invalid', String(bad))
      if (bad) invalid = true
      else if (value) changes[field.key] = value
    }
    const documentState = preview ? engine.toJSON() : undefined
    const stale =
      !alive() ||
      (!!preview &&
        (width() !== preview.width ||
          canvasFrame?.contentDocument !== preview.frame ||
          documentState?.stylesheets !== preview.stylesheets ||
          documentState?.meta !== preview.meta))
    plan = new Map()
    guardedMembers.clear()
    let guarded = 0
    const requested = spacing
      ? inheriting || Object.keys(changes).length
      : Object.keys(appearance ? appearanceValues : sizes).length
    if (!invalid && !stale && requested) {
      const spacingEdits =
        spacing && !inheriting
          ? selectedSpacingValues(changes)
              .filter(({ values }) => Object.keys(values).length)
              .map(({ property, values }) => ({
                property,
                values,
                current: spacingReadings(property),
              }))
          : []
      const priorities = new Map<string, HTMLElement>()
      for (const target of canvasFrame?.contentDocument?.querySelectorAll<HTMLElement>(
        '[data-sigil-id][style*="important" i]',
      ) ?? []) {
        priorities.set(target.dataset.sigilId!, target)
      }
      for (const node of members) {
        if (node.id === referenceId) continue
        const patch = appearance
          ? batchLayerAppearanceChanges(node, device, appearanceValues)
          : sizing
            ? batchLayerSizeChanges(node, device, sizes)
            : inheriting
              ? batchBoxSpacingInheritance(node, device, lastSpacingProperty)
              : Object.assign(
                  {},
                  ...spacingEdits.map(({ property, values, current }) =>
                    batchBoxSpacingChanges(node, device, property, values, current.get(node.id)),
                  ),
                )
        if (!patch) {
          guarded++
          if (showOutcomes) guardedMembers.add(node.id)
          continue
        }
        if (!Object.keys(patch).length) continue
        const target = priorities.get(node.id)
        if (
          target &&
          !keepsInlinePriority(
            target,
            updateNode(node, node.id, { ...styleEdit(patch), appendStyleDeclarations: true }),
            device,
          )
        ) {
          guarded++
          if (showOutcomes) guardedMembers.add(node.id)
          continue
        }
        plan.set(node.id, patch)
      }
    }
    const stalePreview = !!preview && preview.signature !== JSON.stringify([...plan])
    apply.disabled = composing || !plan.size || stalePreview || !alive()
    checkContrast.disabled = apply.disabled
    if (checkContrast.disabled && contrast) closeContrast({ restoreFocus: true, discard: true })
    showPreview.hidden = !!preview || !canvasFrame
    showPreview.disabled = apply.disabled
    changeSummary.textContent = t(
      showOutcomes && plan.size === 1 ? 'changed_one' : 'changed',
    ).replace('{n}', String(plan.size))
    if (details.open && (showOutcomes || showedReference)) fillNames()
    const message =
      stale || stalePreview
        ? t('stale')
        : invalid
          ? t('invalid')
          : failure
            ? t('failed')
            : guarded
              ? t(showOutcomes && guarded === 1 ? 'guarded_one' : 'guarded').replace(
                  '{n}',
                  String(guarded),
                )
              : ''
    status.textContent = message
    status.hidden = !message
  }

  function openPreview() {
    refresh()
    const frame = canvasFrame?.contentDocument
    if (!canvasFrame?.isConnected || !frame || preview || apply.disabled) return
    settingsScroll = settings.scrollTop
    dialog.scrollTop = 0
    dialog.setAttribute('data-preview', '')
    settings.hidden = showPreview.hidden = true
    back.hidden = previewMount.hidden = false
    try {
      const { meta, stylesheets } = engine.toJSON()
      const viewportWidth = width()
      const nodes = members.filter(({ id }) => plan.has(id))
      const canCheckContrast =
        appearance &&
        [...plan.values()].some((style) =>
          Object.keys(style).some((key) => isLayerAppearanceColor(key) || key === 'opacity'),
        )
      const panel = createStyleChangesPreviewPanel(previewMount, {
        root: expected,
        device,
        canvasFrame,
        stylesheets,
        changes: plan,
        previewDeviceLabel: (target) => deviceLabel(target, i18n),
        initialView: savedPreview,
        extraAction: canCheckContrast ? checkContrast : undefined,
        comparisonProperties: spacing
          ? propertyInput.value === 'both'
            ? [...combinedSpacingFields.keys()]
            : boxSides.map((side) => `${lastSpacingProperty}-${side}`)
          : appearance
            ? [...layerAppearanceProperties]
            : [...layoutSizeProperties],
        widthControl: { mount: dialog, i18n },
        targets: previewTargets(nodes),
        text: (key) => uiText(i18n, 'style.bulk_' + key, previewCaptions[key][english() ? 1 : 0]),
        onEscape: leavePreview,
      })
      preview = {
        panel,
        signature: JSON.stringify([...plan]),
        width: viewportWidth,
        frame,
        meta,
        stylesheets,
        nodes,
      }
      panel.focus()
    } catch {
      previewMount.replaceChildren()
      failure = true
      leavePreview()
    }
  }
  function contrastSource(panel: ReturnType<typeof createStyleChangesPreviewPanel>) {
    return {
      document: panel.frame.contentDocument,
      device: panel.getDevice(),
      width: panel.frame.contentWindow?.innerWidth,
      height: panel.frame.contentWindow?.innerHeight,
    }
  }
  function contrastCaption() {
    checkContrast.textContent = t(contrastSearch ? 'contrast_return' : 'contrast')
  }
  function saveContrastSearch() {
    if (contrast?.report.isReady()) contrastSearch = contrast.report.searchState()
  }
  function discardContrastReport() {
    contrast?.events.abort()
    contrast?.report.destroy()
    contrast = undefined
  }
  function closeContrast({ restoreFocus = false, discard = false } = {}) {
    saveContrastSearch()
    if (discard || !contrast?.report.isReady()) discardContrastReport()
    contrastCaption()
    if (contrastMount.hidden) return
    contrastMount.hidden = true
    dialog.removeAttribute('data-contrast')
    form.inert = false
    dialog.scrollTop = contrastScroll
    if (restoreFocus) (checkContrast.disabled ? back : checkContrast).focus({ preventScroll: true })
  }
  function openContrast() {
    if (!preview || !contrastMount.hidden || checkContrast.disabled || !alive()) return
    const { panel, nodes } = preview
    contrastScroll = dialog.scrollTop
    dialog.scrollTop = 0
    dialog.setAttribute('data-contrast', '')
    contrastMount.hidden = false
    form.inert = true
    const source = contrastSource(panel)
    if (contrast) {
      const previous = contrast.source
      if (
        !contrast.invalidated &&
        source.document === previous.document &&
        source.device === previous.device &&
        source.width === previous.width &&
        source.height === previous.height
      ) {
        contrast.report.focus()
        return
      }
      saveContrastSearch()
      discardContrastReport()
    }
    const selected = new Set(nodes.map(({ id }) => id))
    const locations = new WeakMap<ContrastRow, Text>()
    const view = panel.captureView()
    const report = createPageColorContrastPanel(contrastMount, {
      i18n,
      initialSearch: contrastSearch,
      scan: (signal, onProgress) =>
        scanPageColorContrast({
          root: expected,
          frame: panel.frame,
          selected,
          showingAfter: !!view.comparing || panel.getAfter(),
          setAfter: panel.setDraft,
          signal,
          onProgress,
          locations,
          i18n,
          richText: options.richText,
          isolated: true,
        }),
      onBack: () => closeContrast({ restoreFocus: true }),
      adjustLabel: () => t('contrast_adjust'),
      onAdjustColor() {
        const modified = new Set([...plan.values()].flatMap((style) => Object.keys(style)))
        const updated =
          values.find(({ key }) => isLayerAppearanceColor(key) && modified.has(key)) ??
          values.find(({ key }) => key === 'opacity' && modified.has(key))
        leavePreview()
        if (updated)
          (inherit.checked && updated.kind !== 'spacing' ? updated.reset : updated.input).focus()
      },
      onReveal(row, terms) {
        const text = locations.get(row)
        closeContrast({ restoreFocus: true })
        if (!text) return
        const range = text.ownerDocument.createRange()
        const match = terms && firstContrastTextMatch(text.data, terms)
        if (match) {
          range.setStart(text, match.start)
          range.setEnd(text, match.end)
        } else range.selectNodeContents(text)
        panel.showText(row.targetId, row.path, { range, highlightMatch: !!match }, true)
      },
    })
    const changes = new AbortController()
    const current = { report, source, events: changes, invalidated: false }
    contrast = current
    const invalidate = () => {
      current.invalidated = true
    }
    source.document?.addEventListener('load', invalidate, { capture: true, signal: changes.signal })
    source.document?.addEventListener('toggle', invalidate, {
      capture: true,
      signal: changes.signal,
    })
    source.document?.fonts?.addEventListener('loadingdone', invalidate, { signal: changes.signal })
  }
  function leavePreview() {
    closeContrast({ discard: true })
    if (preview) savedPreview = preview.panel.captureView()
    preview?.panel.destroy()
    preview = undefined
    dialog.removeAttribute('data-preview')
    settings.hidden = false
    back.hidden = previewMount.hidden = true
    settings.scrollTop = settingsScroll
    refresh()
    ;(showPreview.disabled ? cancel : showPreview).focus()
  }
  function close(count = 0) {
    if (closed) return
    closed = true
    events.abort()
    unsubscribe()
    stopLocale()
    closeContrast({ discard: true })
    for (const field of values) if (field.kind !== 'spacing') field.colorField?.destroy?.()
    preview?.panel.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(count)
  }

  form.addEventListener('compositionstart', () => {
    composing = true
  })
  form.addEventListener('compositionend', () => {
    composing = false
    refresh()
  })
  function editValues() {
    if (composing) return
    failure = false
    refresh()
  }
  form.addEventListener('input', (event) => {
    if (!(event.target as Element).closest('.sigil-appearance-color-field')) editValues()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (applying || composing) return
    refresh()
    if (apply.disabled) return
    applying = true
    try {
      const count =
        alive() && engine.getTree() === expected ? (engine.updateStyles?.(plan, device) ?? 0) : 0
      if (count) close(count)
      else failure = true
    } catch {
      failure = true
    } finally {
      applying = false
      if (!closed) refresh()
    }
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!contrastMount.hidden) closeContrast({ restoreFocus: true })
    else if (preview) leavePreview()
    else if (!composing) close()
  })
  dialog.addEventListener('close', () => close())

  function translate() {
    title.textContent = t('title')
    context.textContent = t('count')
      .replace('{device}', deviceLabel(device, i18n))
      .replace('{n}', String(members.length))
    if (search) {
      skipped.textContent = [
        search.lockedCount && t('skipped_locked').replace('{n}', String(search.lockedCount)),
        search.unsupportedCount &&
          t('skipped_unsupported').replace('{n}', String(search.unsupportedCount)),
      ]
        .filter(Boolean)
        .join(' ')
    }
    propertyText.textContent = t('property')
    for (const { property, option } of properties) option.textContent = t(property)
    combinedOption.textContent = t('both')
    inheritText.textContent = t('inherit')
    inheritHint.textContent = t('inherit_hint')
    sizeHint.textContent = spacing ? '' : t('size_hint')
    referenceControl?.translate()
    fieldTitle.textContent = t('sides')
    for (const field of values) {
      const { key, caption, input } = field
      if (caption) caption.textContent = t(key)
      input.placeholder = t('keep')
      if (field.kind !== 'spacing') field.resetCaption.textContent = t(key)
    }
    presetTitle.textContent = t('presets')
    summary.textContent = t('review')
    if (details.open) fillNames()
    cancel.textContent = t('cancel')
    showPreview.textContent = t('preview')
    contrastCaption()
    back.textContent = t('back')
    apply.textContent = t('apply')
    if (preview) preview.panel.translate(previewTargets(preview.nodes))
    contrast?.report.translate()
    refresh()
  }
  const stopLocale = subscribeLocale(i18n, translate)
  const unsubscribe = engine.subscribe(() => {
    if (!applying) refresh()
  })
  doc.defaultView?.addEventListener('resize', refresh, { signal: events.signal })
  canvasFrame?.addEventListener('load', refresh, { signal: events.signal })
  const mount = trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body
  mount.append(dialog)
  translate()
  dialog.showModal()
  ;(spacing ? propertyInput : values[0]?.input)?.focus()
  return () => close()
}
