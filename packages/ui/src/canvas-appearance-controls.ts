import { createId, type I18n, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import { canvasColorPaletteStyles } from './canvas-color-palette.js'
import { subscribeLocale, uiText } from './i18n.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import { deviceLabel } from './style-device.js'

type Copy = readonly [zh: string, en: string]
export type AppearanceResult = 'changed' | 'unchanged' | 'invalid' | 'unsupported'
export type CanvasAppearanceTool =
  'border' | 'radius' | 'shadow' | 'background-color' | 'gradient' | 'opacity' | 'orientation'

const tools = {
  border: ['邊框', 'Border'],
  radius: ['圓角', 'Corners'],
  shadow: ['陰影', 'Shadow'],
  'background-color': ['底色', 'Fill'],
  gradient: ['漸層', 'Gradient'],
  opacity: ['透明度', 'Opacity'],
  orientation: ['方向', 'Orientation'],
} as const

const switchCopy = {
  tools: ['外觀工具', 'Appearance tools'],
  confirmation: ['切換外觀工具', 'Switch appearance tool'],
  pending: [
    '目前的調整尚未套用。接著要切換到「{tool}」。',
    'Apply or discard the preview before opening {tool}.',
  ],
  invalid: [
    '目前的輸入無法套用。可返回修正，或放棄後切換。',
    'These settings cannot be applied. Keep editing to correct them, or discard and switch.',
  ],
  original: [
    '可返回預覽後套用，或放棄後切換。',
    'Return to the preview to apply it, or discard and switch.',
  ],
  keep: ['繼續編輯', 'Keep editing'],
  discard: ['放棄並切換', 'Discard and switch'],
  apply: ['套用並切換', 'Apply and switch'],
} as const

type AppearanceLabels = Record<
  | 'title'
  | 'value'
  | 'hint'
  | 'presets'
  | 'original'
  | 'originalShown'
  | 'resume'
  | 'inherit'
  | 'inherited'
  | 'edit'
  | 'apply'
  | 'cancel'
  | 'protected'
  | 'invalid'
  | 'unsupported'
  | 'failed'
  | 'inheritFailed',
  Copy
> &
  Partial<Record<'scope' | 'cornerHint' | 'scopedInherit' | 'scopedInherited', Copy>>

export interface AppearanceControlsOptions<Scope extends string> {
  container: HTMLElement
  mount: HTMLElement
  device: ResponsiveDevice
  i18n?: I18n
  applyAndRetest?: boolean
  availableTools: readonly CanvasAppearanceTool[]
  draft: {
    value(scope: Scope): string
    changed(): boolean
    protected(scope: Scope): boolean
    set(scope: Scope, raw: string): AppearanceResult
    canInherit(scope: Scope): boolean
    comparison: { showingOriginal: boolean; available(): boolean; toggle(): boolean }
    inherit(scope: Scope): boolean
    resume(): void
    apply(): boolean
  }
  onClose(): void
  onSwitch(tool: CanvasAppearanceTool): void
  revealPreview(): void
}

export interface AppearanceValueField {
  element: HTMLElement
  focusTarget: HTMLElement
  destroy?(): void
  read(): string
  write(value: string): void
  refresh(state: {
    label: string
    hint: string
    disabled: boolean
    invalid: boolean
    statusId: string
    language: 0 | 1
  }): void
}

export interface AppearancePreviewFeedback<Scope extends string = string> {
  element: HTMLElement
  refresh(state: {
    scope: Scope
    value: string
    variant: 'original' | 'preview' | 'inherited'
    language: 0 | 1
    editable: boolean
  }): void
  destroy(): void
}

const styles = `
.sigil-appearance-controls {box-sizing:border-box;display:grid;grid-template-columns:minmax(0,1fr);
 grid-template-rows:auto minmax(0,1fr);align-items:start;gap:6px;
 max-block-size:var(--sigil-appearance-max-block,50dvh);
 min-width:0;padding:8px;background:var(--sigil-color-surface,var(--chrome-surface,#fff));color:var(--sigil-color-text,var(--chrome-text,#172033));
 border:1px solid var(--sigil-color-border-strong,var(--chrome-line,#94a3b8));border-radius:7px;font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-theme-dark .sigil-appearance-controls {color-scheme:dark;}
.sigil-appearance-controls--floating {position:absolute;z-index:9;inset:auto 4px 4px;}
.sigil-appearance-controls[data-appearance-tool=text-color] {block-size:min(18rem,var(--sigil-appearance-max-block,50dvh));}
.sigil-appearance-controls [hidden] {display:none;}
.sigil-appearance-title {display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:4px;}
.sigil-appearance-editor {display:grid;grid-template-rows:minmax(0,1fr) auto;gap:4px;min-block-size:0;align-self:stretch;}
.sigil-appearance-fields {display:flex;flex-wrap:wrap;align-items:end;align-content:start;gap:6px 10px;
 overflow:auto;scroll-padding:4px;min-block-size:0;padding:4px;}
.sigil-appearance-commit {justify-content:flex-end;padding:6px 4px 0;
 border-block-start:1px solid var(--sigil-color-border,var(--chrome-line,#e2e8f0));}
.sigil-appearance-controls[data-retest] .sigil-appearance-commit button {touch-action:manipulation;}
.sigil-appearance-tools {display:flex;flex-wrap:wrap;gap:4px;margin-inline-end:auto;}
.sigil-appearance-tools button[aria-pressed=true] {color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
 background:var(--sigil-color-accent-soft,var(--chrome-tint,#eef2ff));border-color:currentColor;font-weight:650;}
.sigil-appearance-title small,.sigil-appearance-controls label > span:first-child,.sigil-appearance-detail {color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-appearance-detail {flex-basis:100%;}
.sigil-appearance-anchor-spacing-trial {display:flex;flex:0 1 auto;flex-wrap:wrap;align-items:center;gap:6px 8px;}
.sigil-appearance-anchor-spacing-trial button {touch-action:manipulation;}
.sigil-appearance-anchor-spacing-trial [role=status] {flex:1 1 100%;min-width:0;overflow-wrap:anywhere;}
.sigil-appearance-anchor-spacing-trial [role=status]:not([data-result]) {
 position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);
}
.sigil-appearance-stacking-value {display:flex;flex:1 1 100%;align-items:end;gap:6px;min-inline-size:0;}
.sigil-appearance-stacking-value button[aria-pressed=true] {color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));border-color:currentColor;}
.sigil-appearance-stacking-references {display:flex;flex:1 1 100%;flex-wrap:wrap;align-items:end;gap:4px 8px;min-inline-size:0;}
.sigil-appearance-stacking-reference-name {flex:1 1 11em;min-inline-size:0;align-self:center;overflow-wrap:anywhere;}
.sigil-appearance-stacking-references > label.sigil-appearance-scope {flex:1 1 14em;}
.sigil-appearance-stacking-references select {text-overflow:ellipsis;}
.sigil-appearance-position-fields {display:grid;flex:1 1 100%;gap:6px;min-inline-size:0;}
.sigil-appearance-position-insets {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;}
.sigil-appearance-controls label {display:grid;gap:2px;flex:1 1 9em;min-width:0;}
.sigil-appearance-controls[data-appearance-tool=anchor-spacing] label {flex-basis:6em;}
.sigil-appearance-controls .sigil-appearance-scope {flex:0 1 9em;}
.sigil-appearance-controls:is([data-appearance-tool=text-spacing],[data-appearance-tool=text-wrap]) .sigil-appearance-scope {flex-grow:1;}
.sigil-appearance-scope-input {position:relative;}
.sigil-appearance-scope-input::after {content:'';position:absolute;inset-inline-end:10px;top:50%;
 width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-75%) rotate(45deg);pointer-events:none;}
.sigil-appearance-controls :is(input,select,textarea) {width:100%;}
.sigil-appearance-controls :is(input,select,textarea,button) {box-sizing:border-box;min-height:32px;min-width:44px;
 padding:4px 8px;border:1px solid var(--sigil-color-border-strong,var(--chrome-line,#94a3b8));border-radius:5px;
 color:inherit;background:var(--sigil-color-surface,var(--chrome-surface,#fff));font:inherit;}
.sigil-appearance-controls select {appearance:none;padding-inline-end:24px;}
.sigil-appearance-value-fields {display:flex;flex:1 1 24em;align-items:start;flex-wrap:wrap;gap:8px;min-width:0;}
.sigil-appearance-value-fields label {flex:1 1 5.5em;}
.sigil-appearance-step-field {display:grid;grid-template-columns:minmax(0,1fr) auto auto;
 align-items:end;gap:6px;flex:1 1 14em;min-inline-size:0;}
${canvasColorPaletteStyles}
.sigil-appearance-shadow-fields {display:grid;flex:1 1 100%;gap:6px;min-width:0;}
.sigil-appearance-shadow-heading {display:flex;flex-wrap:wrap;align-items:end;gap:6px;}
.sigil-appearance-shadow-heading label {flex:1 1 7em;max-inline-size:11em;}
.sigil-appearance-shadow-heading > button {margin-inline-start:auto;}
.sigil-appearance-shadow-fields textarea {resize:vertical;min-block-size:3.5em;}
.sigil-appearance-shadow-fields .sigil-appearance-value-fields > button {align-self:end;}
.sigil-appearance-shadow-fields .sigil-appearance-value-fields > button[aria-pressed=true] {
 color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));background:var(--sigil-color-accent-soft,var(--chrome-tint,#eef2ff));border-color:currentColor;}
.sigil-appearance-controls :is(input,textarea)[aria-invalid=true] {border-color:var(--sigil-color-danger,#b91c1c);}
.sigil-appearance-range-field {display:grid;flex:1 1 100%;grid-template-columns:minmax(7em,9em) minmax(44px,1fr);
 align-items:end;gap:8px;min-inline-size:0;}
.sigil-appearance-range-field input[type=range] {accent-color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));margin:0;}
.sigil-appearance-orientation {display:grid;flex:1 1 100%;gap:6px;min-inline-size:0;}
.sigil-appearance-orientation button[aria-pressed=true]{color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
 background:var(--sigil-color-accent-soft,var(--chrome-tint,#eef2ff));border-color:currentColor;}
.sigil-appearance-gradient-fields {display:flex;flex:1 1 100%;flex-wrap:wrap;align-items:center;gap:6px 8px;min-width:0;}
.sigil-appearance-gradient-fields .sigil-appearance-value-fields {flex-basis:100%;}
.sigil-appearance-gradient-angle {display:grid;grid-template-columns:minmax(0,68px) minmax(44px,1fr);align-items:end;flex:2 1 9em;gap:6px;}
.sigil-appearance-gradient-angle input[type=range] {padding-inline:4px;accent-color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));}
.sigil-appearance-gradient-ramp {--sigil-gradient-thumb-size:20px;position:relative;flex:1 1 100%;direction:ltr;}
.sigil-appearance-gradient-track {position:absolute;inset-inline:calc(var(--sigil-gradient-thumb-size) / 2);top:50%;transform:translateY(-50%);block-size:14px;
 border:1px solid var(--sigil-color-border-strong,var(--chrome-line,#94a3b8));border-radius:4px;background-color:var(--sigil-color-surface-2,#f1f5f9);pointer-events:none;}
.sigil-appearance-gradient-track span {position:absolute;top:50%;inline-size:2px;block-size:10px;transform:translate(-50%,-50%);
 background:#172033;box-shadow:0 0 0 1px #fff;}
.sigil-appearance-gradient-ramp input[type=range] {appearance:none;position:relative;display:block;margin:0;padding:0;border:0;background:transparent;cursor:ew-resize;touch-action:pan-y;}
.sigil-appearance-gradient-ramp input[type=range]:focus-visible {outline-offset:-2px;}
.sigil-appearance-gradient-ramp input[type=range]:disabled {cursor:default;opacity:.55;}
.sigil-appearance-gradient-ramp input::-webkit-slider-runnable-track {block-size:22px;background:transparent;}
.sigil-appearance-gradient-ramp input::-moz-range-track {block-size:22px;background:transparent;}
.sigil-appearance-gradient-ramp input::-webkit-slider-thumb {appearance:none;box-sizing:border-box;inline-size:var(--sigil-gradient-thumb-size);block-size:22px;
 border:2px solid #fff;border-radius:4px;background:var(--sigil-gradient-thumb-color,#64748b);box-shadow:0 0 0 1px var(--sigil-color-text,var(--chrome-text,#172033));}
.sigil-appearance-gradient-ramp input::-moz-range-thumb {box-sizing:border-box;inline-size:var(--sigil-gradient-thumb-size);block-size:22px;
 border:2px solid #fff;border-radius:4px;background:var(--sigil-gradient-thumb-color,#64748b);box-shadow:0 0 0 1px var(--sigil-color-text,var(--chrome-text,#172033));}
.sigil-appearance-gradient-stops {display:flex;flex-wrap:wrap;gap:4px;}
.sigil-appearance-gradient-stops button {display:inline-flex;align-items:center;justify-content:center;gap:4px;}
.sigil-appearance-gradient-stops button[aria-pressed=true] {color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));border-color:currentColor;}
.sigil-appearance-controls :is(input,select,textarea,button):focus-visible {outline:2px solid var(--sigil-color-focus,var(--chrome-accent,#4f46e5));outline-offset:1px;}
.sigil-appearance-presets,.sigil-appearance-actions {display:flex;flex-wrap:wrap;gap:4px;}
.sigil-appearance-presets[data-samples] {gap:8px;}
.sigil-appearance-presets[data-samples] button {display:inline-flex;align-items:center;justify-content:center;gap:6px;}
.sigil-appearance-swatch {display:inline-block;inline-size:14px;block-size:12px;flex:none;
 box-sizing:border-box;border:1px solid #94a3b8;border-radius:3px;background:#fff;}
.sigil-appearance-presets button[aria-pressed=true] {color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));border-color:currentColor;}
.sigil-appearance-actions button:is([type=submit],[data-appearance-switch-apply]):not(:disabled) {color:var(--sigil-color-on-accent,var(--chrome-on-accent,#fff));background:var(--sigil-color-accent,var(--chrome-accent,#4338ca));border-color:transparent;}
.sigil-appearance-switch {display:grid;gap:8px;min-block-size:0;align-self:stretch;overflow:auto;padding:4px;}
.sigil-appearance-controls button:disabled {opacity:.55;}
.sigil-appearance-controls [role=status] {flex-basis:100%;margin:0;color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-appearance-contrast-panel {display:flex;flex:1 1 100%;flex-wrap:wrap;align-items:center;gap:4px 8px;min-inline-size:0;}
.sigil-appearance-controls .sigil-appearance-contrast {
  box-sizing:border-box;flex:1 1 16rem;min-block-size:calc(2lh + 8px);padding:4px 8px;border-radius:5px;line-height:1.45;overflow-wrap:anywhere;
  background:var(--sigil-color-surface-2,var(--chrome-tint,#f1f5f9));
  color:var(--sigil-color-text,var(--chrome-text,#172033));font-variant-numeric:tabular-nums;
}
.sigil-appearance-contrast-suggestion {
  display:inline-flex;align-items:center;gap:6px;max-inline-size:100%;text-align:start;
}
.sigil-appearance-contrast-suggestion span:last-child {overflow-wrap:anywhere;}
.sigil-appearance-contrast-source {
  position:fixed;inset:0 auto auto 0;overflow:hidden;pointer-events:none;opacity:0;
}
.sigil-appearance-controls [role=status]:empty {display:none;}
@media(pointer:coarse),(max-width:760px){.sigil-appearance-controls :is(input,select,textarea,button){min-height:44px;}.sigil-appearance-controls :is(input,select,textarea){font-size:16px;}}
@media(max-width:760px){
 .sigil-appearance-controls{--sigil-appearance-max-block:42dvh;}
 .sigil-appearance-controls[data-appearance-tool=radius]{--sigil-appearance-max-block:min(50dvh,22rem);}
 .sigil-appearance-controls[data-appearance-tool=radius] .sigil-appearance-fields .sigil-appearance-actions {flex:1 1 100%;}
 .sigil-appearance-controls[data-appearance-tool=radius] .sigil-appearance-fields .sigil-appearance-actions button {flex:1 1 0;overflow-wrap:anywhere;}
 .sigil-appearance-controls:is([data-appearance-tool=grid-flow],[data-appearance-tool=text-wrap]){--sigil-appearance-max-block:45dvh;}
 .sigil-appearance-controls[data-appearance-tool=text-wrap] .sigil-appearance-presets{flex-basis:100%;}
 .sigil-appearance-controls[data-appearance-tool=grid-flow] .sigil-appearance-presets:not([hidden]){
  flex-basis:100%;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));}
 .sigil-appearance-shadow-heading:has(label:not([hidden])){display:grid;grid-template-columns:minmax(0,1fr) auto;}
 .sigil-appearance-shadow-heading:has(label:not([hidden])) .sigil-appearance-actions{grid-row:2;grid-column:1/-1;}
 .sigil-appearance-shadow-fields .sigil-appearance-value-fields:not([hidden]){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));}
 .sigil-appearance-shadow-fields .sigil-appearance-color-field{grid-column:1/-1;}
 .sigil-appearance-tools{order:1;flex:1 1 15em;flex-wrap:nowrap;gap:4px;min-inline-size:0;max-inline-size:100%;
  margin-inline-end:0;padding:3px;overflow-x:auto;scrollbar-width:thin;scroll-padding-inline:3px;}
 .sigil-appearance-tools button{flex:none;white-space:nowrap;padding-inline:6px;}
 .sigil-appearance-controls[data-appearance-tool=stacking]:has(.sigil-appearance-stacking-references) .sigil-appearance-title{
  display:grid;grid-template-columns:minmax(0,1fr) minmax(0,max-content);row-gap:0;}
 .sigil-appearance-controls[data-appearance-tool=stacking]:has(.sigil-appearance-stacking-references) .sigil-appearance-title small{
  grid-column:1;}
 .sigil-appearance-controls[data-appearance-tool=stacking]:has(.sigil-appearance-stacking-references) .sigil-appearance-tools{
  grid-area:1 / 2 / span 2;padding:1px;}
 .sigil-appearance-presets[data-samples]{flex-basis:100%;display:grid;grid-template-columns:repeat(auto-fit,minmax(65px,1fr));gap:4px;}
 .sigil-appearance-presets[data-samples] button{gap:4px;padding-inline:3px;}
 .sigil-appearance-controls[data-appearance-tool=shadow] .sigil-appearance-presets button{white-space:nowrap;}
 .sigil-appearance-controls[data-appearance-tool=shadow] .sigil-appearance-presets .sigil-appearance-swatch{inline-size:10px;}
 .sigil-appearance-gradient-stops{gap:6px;}
 .sigil-appearance-gradient-stops button{padding-inline:4px;}
}
@media(max-width:480px) {
 .sigil-appearance-position-insets {grid-template-columns:repeat(2,minmax(0,1fr));}
 .sigil-appearance-controls[data-appearance-tool=position] {--sigil-appearance-max-block:min(51dvh,24rem);}
}
@media(max-width:360px){
 .sigil-appearance-title:has(.sigil-appearance-tools button:nth-child(4)) strong{position:absolute;inline-size:1px;block-size:1px;clip-path:inset(50%);overflow:hidden;white-space:nowrap;}
}
@media(max-height:650px){
 .sigil-appearance-controls{--sigil-appearance-max-block:36dvh;}
}
@media(max-width:760px) and (max-height:650px){
 .sigil-appearance-controls[data-appearance-tool=max-width]{--sigil-appearance-max-block:min(50dvh,17rem);}
 .sigil-appearance-controls[data-appearance-tool=max-width]:has(.sigil-section-width-fields){--sigil-appearance-max-block:min(54dvh,18.5rem);}
}
@media(max-width:480px) and (min-height:700px){
 .sigil-appearance-controls[data-appearance-tool=text-color]{--sigil-appearance-max-block:46dvh;}
 .sigil-appearance-controls[data-appearance-tool=stacking]:has(.sigil-appearance-stacking-references){--sigil-appearance-max-block:49dvh;}
}
`

export function createCanvasAppearanceControls<Scope extends string>(
  options: AppearanceControlsOptions<Scope> & {
    name:
      | CanvasAppearanceTool
      | 'min-height'
      | 'max-width'
      | 'font-size'
      | 'typeface'
      | 'grid-flow'
      | 'text-spacing'
      | 'text-wrap'
      | 'text-align'
      | 'text-color'
      | 'overflow'
      | 'sticky'
      | 'stacking'
      | 'position'
      | 'anchor-spacing'
    primary: Scope
    initialScope?: Scope
    scopes?: Readonly<Partial<Record<Scope, Copy>>>
    labels: AppearanceLabels
    presets: readonly {
      value: string
      label?: Copy
      sample?: 'boxShadow' | 'border' | 'backgroundImage'
      scope?: Scope
    }[]
    valueField?:
      | false
      | ((doc: Document, onInput: () => void, onOtherInput: () => void) => AppearanceValueField)
    detail?: (scope: Scope) => Copy | undefined
    announceDetail?: boolean
    pinDetail?: boolean
    pinComparison?: boolean
    compactInheritance?: boolean
    feedback?: (
      choose: (value: string, options?: { keepFocus: boolean }) => void,
      selectScope: (scope: Scope) => void,
    ) => AppearancePreviewFeedback<Scope>
  },
) {
  const { container, mount, device, i18n, draft, labels, primary, scopes } = options
  const initial = options.initialScope ?? primary
  const doc = mount.ownerDocument
  function languageIndex(): 0 | 1 {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale) ? 1 : 0
  }
  function text(key: keyof typeof labels) {
    if (key === 'apply' && options.applyAndRetest) {
      return uiText(
        i18n,
        'preview_focus.apply_and_retest',
        languageIndex() ? 'Apply and retest' : '套用並重測',
      )
    }
    return uiText(i18n, 'canvas.' + options.name + '_' + key, labels[key]?.[languageIndex()] ?? '')
  }
  const form = doc.createElement('form')
  form.noValidate = true
  form.className = 'sigil-appearance-controls'
  form.dataset.appearanceTool = options.name
  form.toggleAttribute('data-retest', !!options.applyAndRetest)
  form.classList.toggle('sigil-appearance-controls--floating', container === mount)
  form.setAttribute('role', 'group')
  const style = doc.createElement('style')
  style.textContent = styles
  const heading = doc.createElement('div')
  heading.className = 'sigil-appearance-title'
  const title = doc.createElement('strong')
  title.id = 'sigil-appearance-' + createId()
  form.setAttribute('aria-labelledby', title.id)
  const deviceText = doc.createElement('small')
  const toolGroup = doc.createElement('div')
  toolGroup.className = 'sigil-appearance-tools'
  toolGroup.setAttribute('role', 'group')
  toolGroup.hidden = options.availableTools.length === 0
  const toolButtons = options.availableTools.map((tool) => {
    const trigger = button()
    trigger.setAttribute('aria-pressed', String(tool === options.name))
    trigger.addEventListener('click', () => requestSwitch(tool, trigger))
    toolGroup.append(trigger)
    return { tool, trigger }
  })
  heading.append(title, toolGroup, deviceText)
  const scopeFields = scopes && createScopeFields(scopes)
  function createScopeFields(choices: Readonly<Partial<Record<Scope, Copy>>>) {
    const field = doc.createElement('label')
    field.className = 'sigil-appearance-scope'
    const caption = doc.createElement('span')
    const control = doc.createElement('span')
    control.className = 'sigil-appearance-scope-input'
    const select = doc.createElement('select')
    const entries = (Object.keys(choices) as Scope[]).flatMap((property) => {
      const label = choices[property]
      if (!label) return []
      const choice = doc.createElement('option')
      choice.value = property
      select.append(choice)
      return [{ property, choice, label }]
    })
    select.value = initial
    control.append(select)
    field.append(caption, control)
    return { field, caption, select, entries }
  }
  const field =
    options.valueField === false
      ? undefined
      : (options.valueField ?? createTextValueField)(doc, updateInput, () => {
          issue = undefined
          refresh()
        })
  let chosenValue = draft.value(initial)
  field?.write(chosenValue)
  const detail = doc.createElement('small')
  detail.className = 'sigil-appearance-detail'
  detail.id = title.id + '-detail'
  if (options.announceDetail) detail.setAttribute('role', 'status')
  const presets = doc.createElement('div')
  presets.className = 'sigil-appearance-presets'
  presets.setAttribute('role', 'group')
  presets.hidden = options.presets.length === 0
  function button(type: 'button' | 'submit' = 'button') {
    const el = doc.createElement('button')
    el.type = type
    return el
  }
  presets.toggleAttribute(
    'data-samples',
    options.presets.some((preset) => preset.sample),
  )
  const presetButtons = options.presets.map(({ value, label, sample, scope: presetScope }) => {
    const preset = button()
    const caption = doc.createElement('span')
    if (sample) {
      const swatch = doc.createElement('span')
      swatch.className = 'sigil-appearance-swatch'
      swatch.setAttribute('aria-hidden', 'true')
      swatch.style[sample] = value
      preset.append(swatch)
    }
    preset.append(caption)
    preset.addEventListener('click', () => {
      if (presetScope !== undefined && presetScope !== scope) return
      chosenValue = value
      field?.write(value)
      updateInput()
    })
    presets.append(preset)
    return { element: preset, value, label, caption, presetScope }
  })
  const previewActions = doc.createElement('div')
  previewActions.className = 'sigil-appearance-actions'
  const compare = button()
  const inherit = button()
  previewActions.append(compare, inherit)
  const commitActions = doc.createElement('div')
  if (options.pinComparison) commitActions.append(compare)
  commitActions.className = 'sigil-appearance-actions sigil-appearance-commit'
  const cancel = button()
  const apply = button('submit')
  if (options.applyAndRetest) {
    activatePreviewButtonOnTap(cancel)
    activatePreviewButtonOnTap(apply)
  }
  commitActions.append(cancel, apply)
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  const editor = doc.createElement('div')
  editor.className = 'sigil-appearance-editor'
  const fields = doc.createElement('div')
  fields.className = 'sigil-appearance-fields'
  fields.addEventListener('focusin', () => {
    // Some browsers only scroll a newly focused control into partial view.
    doc.defaultView?.requestAnimationFrame(() => {
      const focused = fields.querySelector(':focus-visible')
      if (!focused) return
      const fieldBounds = focused.getBoundingClientRect()
      const area = fields.getBoundingClientRect()
      const top = area.top + 4
      const bottom = area.bottom - 4
      if (fieldBounds.height > bottom - top || fieldBounds.top < top)
        fields.scrollTop += fieldBounds.top - top
      else if (fieldBounds.bottom > bottom) fields.scrollTop += fieldBounds.bottom - bottom
    })
  })
  fields.append(status)
  if (options.detail) (options.pinDetail ? heading : fields).append(detail)
  if (scopeFields) fields.append(scopeFields.field)
  if (field) fields.append(field.element)
  const feedback = options.feedback?.((value, chooseOptions) => {
    if (
      !field ||
      editor.hidden ||
      draft.protected(scope) ||
      draft.comparison.showingOriginal ||
      inheriting
    )
      return
    field.write(value)
    updateInput()
    if (!chooseOptions?.keepFocus) (apply.disabled ? cancel : apply).focus({ preventScroll: true })
  }, selectScope)
  if (feedback) fields.append(feedback.element)
  fields.append(presets, previewActions)
  editor.append(fields, commitActions)
  const confirmation = doc.createElement('div')
  confirmation.className = 'sigil-appearance-switch'
  confirmation.setAttribute('role', 'group')
  const switchMessage = doc.createElement('p')
  switchMessage.id = title.id + '-switch'
  switchMessage.setAttribute('role', 'status')
  const switchActions = doc.createElement('div')
  switchActions.className = 'sigil-appearance-actions'
  const keepEditing = button()
  keepEditing.setAttribute('aria-describedby', switchMessage.id)
  const discardAndSwitch = button()
  const applyAndSwitch = button()
  applyAndSwitch.setAttribute('data-appearance-switch-apply', '')
  switchActions.append(keepEditing, discardAndSwitch, applyAndSwitch)
  confirmation.append(switchMessage, switchActions)
  form.append(heading, editor, confirmation)
  mount.append(style, form)

  let result: ReturnType<typeof draft.set> = 'unchanged'
  let scope = initial
  let inheriting = false
  let issue: 'failed' | 'inheritFailed' | undefined
  let pendingSwitch: { tool: CanvasAppearanceTool; trigger: HTMLButtonElement } | undefined

  function toolLabel(tool: CanvasAppearanceTool, lang: 0 | 1) {
    return uiText(i18n, 'canvas.appearance_tool_' + tool, tools[tool][lang])
  }

  function refreshSwitch(lang: 0 | 1): void {
    const t = (key: keyof typeof switchCopy) =>
      uiText(i18n, 'canvas.appearance_switch_' + key, switchCopy[key][lang])
    toolGroup.setAttribute('aria-label', t('tools'))
    for (const { tool, trigger } of toolButtons) trigger.textContent = toolLabel(tool, lang)
    toolGroup.inert = !!pendingSwitch
    editor.hidden = !!pendingSwitch
    confirmation.hidden = !pendingSwitch
    const next = pendingSwitch?.tool
    if (!next) return
    confirmation.setAttribute('aria-label', t('confirmation'))
    switchMessage.textContent = draft.comparison.showingOriginal
      ? t('original')
      : apply.disabled
        ? t('invalid')
        : t('pending').replace('{tool}', () => toolLabel(next, lang))
    keepEditing.textContent = t('keep')
    discardAndSwitch.textContent = t('discard')
    applyAndSwitch.textContent = t('apply')
    applyAndSwitch.disabled = apply.disabled
  }

  function refresh(): void {
    const original = draft.comparison.showingOriginal
    const protectedScope = draft.protected(scope)
    const frozen = protectedScope || original || inheriting
    const compactInheritance = !!options.compactInheritance && inheriting
    if (field) field.element.hidden = compactInheritance
    title.textContent = text('title')
    deviceText.textContent = deviceLabel(device, i18n)
    const language = languageIndex()
    if (scopeFields && scopes) {
      scopeFields.caption.textContent = text('scope')
      scopeFields.select.disabled = original || inheriting
      for (const { property, choice, label } of scopeFields.entries) {
        choice.textContent = uiText(
          i18n,
          'canvas.' + options.name + '_scope_' + property,
          label[language],
        )
      }
    }
    const detailText = options.detail?.(scope)?.[language]
    if (detail.textContent !== (detailText ?? '')) detail.textContent = detailText ?? ''
    detail.hidden = !detailText
    field?.refresh({
      label: text('value'),
      hint: text(scope !== primary && labels.cornerHint ? 'cornerHint' : 'hint'),
      disabled: frozen,
      invalid: !frozen && (result === 'invalid' || result === 'unsupported'),
      statusId: detailText ? `${detail.id} ${status.id}` : status.id,
      language,
    })
    presets.setAttribute('aria-label', text('presets'))
    const currentValue = (field?.read() ?? draft.value(scope)).trim()
    for (const { element, value, label, caption, presetScope } of presetButtons) {
      caption.textContent = label?.[language] ?? value
      element.hidden = presetScope !== undefined && presetScope !== scope
      element.disabled = frozen
      element.setAttribute('aria-pressed', String(!frozen && currentValue === value))
      if (!field) element.setAttribute('aria-describedby', status.id)
    }
    presets.hidden = compactInheritance || presetButtons.every(({ element }) => element.hidden)
    compare.hidden = !draft.comparison.available()
    compare.textContent = text(original ? 'resume' : 'original')
    inherit.hidden = !inheriting && !draft.canInherit(scope)
    previewActions.hidden = (compare.hidden || !!options.pinComparison) && inherit.hidden
    inherit.disabled = original
    const scopeKey = scope !== primary && labels.scopedInherit ? 'scopedInherit' : 'inherit'
    inherit.textContent = text(inheriting ? 'edit' : scopeKey)
    cancel.textContent = text('cancel')
    apply.textContent = text('apply')
    apply.disabled =
      original ||
      (!inheriting && (!draft.changed() || result === 'invalid' || result === 'unsupported'))
    const note =
      issue ??
      (protectedScope
        ? 'protected'
        : inheriting
          ? scope !== primary && labels.scopedInherited
            ? 'scopedInherited'
            : 'inherited'
          : result === 'invalid' || result === 'unsupported'
            ? result
            : undefined)
    const message = original ? text('originalShown') : note ? text(note) : ''
    if (status.textContent !== message) status.textContent = message
    feedback?.refresh({
      scope,
      language,
      value: draft.value(scope),
      editable: !pendingSwitch && !frozen && result !== 'invalid' && result !== 'unsupported',
      variant: original
        ? 'original'
        : inheriting
          ? 'inherited'
          : draft.changed()
            ? 'preview'
            : 'original',
    })
    refreshSwitch(language)
  }

  function updateInput(): void {
    issue = undefined
    inheriting = false
    result = draft.set(scope, field?.read() ?? chosenValue)
    refresh()
  }

  function requestSwitch(tool: CanvasAppearanceTool, trigger: HTMLButtonElement): void {
    if (pendingSwitch || tool === options.name) return
    if (!draft.changed() && !inheriting && result !== 'invalid' && result !== 'unsupported') {
      options.onSwitch(tool)
      return
    }
    pendingSwitch = { tool, trigger }
    refresh()
    keepEditing.focus({ preventScroll: true })
  }

  function resumeEditing(): void {
    const trigger = pendingSwitch?.trigger
    pendingSwitch = undefined
    refresh()
    options.revealPreview()
    trigger?.focus({ preventScroll: true })
  }

  keepEditing.addEventListener('click', resumeEditing)
  discardAndSwitch.addEventListener('click', () => {
    if (pendingSwitch) options.onSwitch(pendingSwitch.tool)
  })
  applyAndSwitch.addEventListener('click', () => {
    if (!pendingSwitch || apply.disabled) return
    if (draft.apply()) options.onSwitch(pendingSwitch.tool)
    else {
      issue = 'failed'
      resumeEditing()
    }
  })

  function selectScope(next: Scope) {
    if (!scopeFields || scopeFields.select.disabled || !scopes?.[next] || pendingSwitch) return
    scopeFields.select.value = next
    scope = next
    result = 'unchanged'
    issue = undefined
    chosenValue = draft.value(scope)
    field?.write(chosenValue)
    refresh()
  }
  if (scopeFields)
    scopeFields.select.addEventListener('change', () =>
      selectScope(scopeFields.select.value as Scope),
    )
  compare.addEventListener('click', () => {
    compare.focus({ preventScroll: true })
    draft.comparison.toggle()
    refresh()
  })
  inherit.addEventListener('click', () => {
    inherit.focus({ preventScroll: true })
    if (inheriting) {
      draft.resume()
      inheriting = false
      issue = undefined
    } else {
      inheriting = draft.inherit(scope)
      issue = inheriting ? undefined : 'inheritFailed'
    }
    refresh()
  })
  cancel.addEventListener('click', options.onClose)
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      if (pendingSwitch) resumeEditing()
      else options.onClose()
    }
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (pendingSwitch || apply.disabled) return
    if (draft.apply()) options.onClose()
    else {
      issue = 'failed'
      refresh()
    }
  })
  const stopLocale = subscribeLocale(i18n, refresh)
  refresh()
  if (toolGroup.scrollWidth > toolGroup.clientWidth)
    toolButtons
      .find(({ tool }) => tool === options.name)
      ?.trigger.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
      })
  const visiblePresets = presetButtons.filter(({ element }) => !element.hidden)
  const focus = draft.protected(scope)
    ? (scopeFields?.select ?? cancel)
    : (field?.focusTarget ??
      visiblePresets.find(({ value }) => value === chosenValue)?.element ??
      visiblePresets[0]?.element ??
      cancel)
  focus.focus()
  return {
    destroy() {
      stopLocale()
      field?.destroy?.()
      feedback?.destroy()
      style.remove()
      form.remove()
    },
  }
}

export function createTextValueField(doc: Document, onInput: () => void): AppearanceValueField {
  const field = doc.createElement('label')
  const label = doc.createElement('span')
  const input = doc.createElement('input')
  input.type = 'text'
  input.autocomplete = 'off'
  input.spellcheck = false
  field.append(label, input)
  input.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) onInput()
  })
  input.addEventListener('compositionend', onInput)
  return {
    element: field,
    focusTarget: input,
    read: () => input.value,
    write: (value) => (input.value = value),
    refresh(state) {
      label.textContent = state.label
      input.placeholder = state.hint
      input.disabled = state.disabled
      input.setAttribute('aria-invalid', String(state.invalid))
      input.setAttribute('aria-describedby', state.statusId)
    },
  }
}
