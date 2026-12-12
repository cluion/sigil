import { findNode, type Engine, type ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { measurePreviewHeading } from './preview-sections.js'
import {
  fontFamilyChoices,
  presetLabels,
  presets,
  sameTypography,
  typographyInheritanceChanges,
  typographyValues,
  type TypographyProperty,
} from './typography.js'

type Property = TypographyProperty | 'font-family'
type Changes = Partial<Record<Property, string>>
type Group = 'preset' | 'family' | 'weight'
type Choice = { id: string; label: readonly [string, string]; style: Changes }
const probes = {
  'font-family': fontFamilyChoices.map(([, value]) => value),
  'font-size': ['16px', '32px'],
  'line-height': ['1.15', '1.65'],
  'font-weight': ['400', '700'],
  'letter-spacing': ['1px', '2px'],
}
const properties = Object.keys(probes) as Property[]
const choices: Record<Group, Choice[]> = {
  preset: (Object.keys(presets) as (keyof typeof presets)[]).map((id) => ({
    id,
    label: presetLabels[id],
    style: presets[id],
  })),
  family: fontFamilyChoices.map(([id, value, zh, en]) => ({
    id,
    label: [zh, en],
    style: { 'font-family': value },
  })),
  weight: ['400', '500', '600', '700', '800'].map((value) => ({
    id: value,
    label: [value, value],
    style: { 'font-weight': value },
  })),
}
const groups = Object.keys(choices) as Group[]
const commands = new Map(
  groups.flatMap((group) =>
    choices[group].map((choice) => [choice.id, { group, choice }] as const),
  ),
)

export function createCanvasTypefaceDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  accepts?: (property: string, value: string) => boolean,
) {
  const node = findNode(engine.getTree(), element.dataset.sigilId ?? '')
  if (!node) return
  const preview = createLayoutStylePreview<Property>(
    { engine, element, device, canContinue },
    probes,
    undefined,
    Object.fromEntries(properties.map((key) => [key, [key]])),
  )
  if (!preview) return
  const initial = typographyValues(node, device)
  const selected: Partial<Record<Group, Choice>> = {}
  let changes: Changes = {}
  let inheriting = false
  const canReset =
    device !== 'desktop' &&
    preview.canInherit &&
    !preview.inheritanceProtected &&
    !typographyInheritanceChanges(node, device, properties).shorthand.length

  const allowed = (style: Changes) => {
    try {
      return properties.every((property) => {
        const value = style[property]
        return (
          !value ||
          (!preview.protectedProperties.has(property) && accepts?.(property, value) !== false)
        )
      })
    } catch {
      return false
    }
  }
  const update = () => {
    changes = {}
    for (const group of groups) Object.assign(changes, selected[group]?.style)
    for (const key of properties) {
      const value = changes[key]
      if (value && sameTypography(key, initial[key].effective, value)) delete changes[key]
    }
    preview.show(changes)
  }
  function renderedType() {
    const computed = element.ownerDocument.defaultView!.getComputedStyle(element)
    const size = Number.parseFloat(computed.fontSize)
    return {
      size: Number.isFinite(size) ? Number(size.toFixed(2)) + 'px' : computed.fontSize,
      weight: computed.fontWeight,
      family: computed.fontFamily,
    }
  }
  function measurement() {
    return { ...renderedType(), lines: measurePreviewHeading(element, true).lines }
  }
  const original = measurement()
  const changed = () => Object.keys(changes).length > 0
  return {
    kind: 'typeface',
    changed,
    original,
    renderedType,
    measurement,
    allowed,
    selected: (group: Group) => selected[group]?.id,
    value: () => selected.preset?.id ?? '',
    protected: () =>
      !groups.some((group) => choices[group].some((choice) => allowed(choice.style))),
    comparison: preview.comparison,
    canInherit: () => canReset,
    inherit() {
      if (!canReset || !preview.valid()) return false
      inheriting = preview.previewInheritance()
      if (!inheriting) preview.show(changes)
      return inheriting
    },
    resume() {
      inheriting = false
      preview.show(changes)
    },
    set(_scope: 'typeface', command: string): AppearanceResult {
      if (!preview.valid() || inheriting || preview.comparison.showingOriginal) return 'unchanged'
      const entry = commands.get(command)
      if (!entry) return 'invalid'
      const { group, choice } = entry
      if (selected[group] === choice) delete selected[group]
      else {
        if (!allowed(choice.style)) return 'unsupported'
        selected[group] = choice
        if (group === 'preset') delete selected.weight
      }
      update()
      return changed() ? 'changed' : 'unchanged'
    },
    apply() {
      if (!preview.valid() || preview.comparison.showingOriginal) return false
      if (inheriting) return canReset && preview.applyInheritance() === 'applied'
      if (!changed() || !allowed(changes)) return false
      const applied = preview.apply(changes) === 'applied'
      if (!applied && preview.valid()) preview.show(changes)
      return applied
    },
    valid: preview.valid,
    destroy: preview.destroy,
  } as const
}

const labels = {
  title: ['文字試排', 'Adjust typography'],
  value: ['文字外觀', 'Text appearance'],
  hint: ['', ''],
  presets: ['排版預設', 'Typography presets'],
  original: ['查看原排版', 'Show original typography'],
  originalShown: ['畫布顯示原排版。', 'Showing the original typography.'],
  resume: ['返回試排', 'Return to preview'],
  inherit: ['試用上層排版', 'Preview inherited typography'],
  inherited: [
    '套用會移除此裝置的字型、字級、字重、行高及字距覆寫。',
    'Apply to remove family, size, weight, line height and letter spacing overrides on this device.',
  ],
  edit: ['返回排版調整', 'Back to typography'],
  apply: ['套用排版', 'Apply typography'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '目前的 CSS 或儲存限制不允許套用這些樣式。',
    'CSS or saving restrictions prevent applying these styles.',
  ],
  invalid: ['請選擇排版。', 'Choose a text style.'],
  unsupported: ['此排版無法儲存。', 'This style cannot be saved.'],
  failed: ['無法套用排版，請檢查樣式設定。', 'Could not apply typography. Check your styles.'],
  inheritFailed: ['無法預覽上層排版。', 'Could not preview inherited typography.'],
} as const

const styles = `
.sigil-type-options {flex:1 1 100%;min-inline-size:0;display:flex;gap:10px;flex-wrap:wrap;}
.sigil-type-options [role=group] {display:grid;grid-template-columns:repeat(var(--choice-count),minmax(0,1fr));gap:4px;
  min-inline-size:0;flex:1 1 15rem;}
.sigil-type-options [data-choices=preset] {flex-grow:1.25;flex-basis:18rem;}
.sigil-type-options [data-choices=weight] {flex-basis:14rem;}
.sigil-type-options [role=group] > small {grid-row:1;grid-column:1/-1;white-space:nowrap;color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-type-options [role=group] > button {grid-row:2;padding:4px 1px;min-width:0;display:grid;place-items:center;
  gap:1px;line-height:1.25;font-size:12px;min-height:44px;overflow-wrap:anywhere;}
.sigil-type-options [role=group] > button:enabled:hover {border-color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));}
.sigil-type-options button > b {block-size:25px;display:grid;align-items:center;line-height:1;}
.sigil-type-options [role=group] > button[aria-pressed=true] {color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
  background:var(--sigil-color-accent-soft,var(--chrome-tint,#eef2ff));border-color:currentColor;box-shadow:inset 0 0 0 .5px currentColor;}
.sigil-type-options [data-choices=weight] > button {font-size:14px;font-variant-numeric:tabular-nums;}
.sigil-appearance-controls[data-appearance-tool=typeface] .sigil-appearance-detail {flex:1 1 auto;text-align:end;font-variant-numeric:tabular-nums;}
.sigil-appearance-controls[data-appearance-tool=typeface] .sigil-appearance-fields {align-content:start;}
.sigil-appearance-controls[data-appearance-tool=typeface] .sigil-appearance-commit button:first-child {margin-inline-end:auto;}
.sigil-type-options [role=group] > button[data-current][aria-pressed=false] {
  box-shadow:inset 0 -3px var(--sigil-color-accent,var(--chrome-accent,#4338ca));
}
@media(max-width:760px) and (min-height:700px) {
  .sigil-appearance-controls[data-appearance-tool=typeface] {--sigil-appearance-max-block:46dvh;}
}
@media(max-width:480px) {
  .sigil-type-options {row-gap:6px;}
  .sigil-type-options [role=group] {row-gap:2px;}
  .sigil-type-options [role=group] > small {line-height:1.25;}
  .sigil-type-options [role=group] > button {padding-block:2px;}
  .sigil-appearance-controls[data-appearance-tool=typeface] .sigil-appearance-commit {flex-wrap:nowrap;}
  .sigil-appearance-controls[data-appearance-tool=typeface] .sigil-appearance-commit button {font-size:13px;padding:4px 6px;}
}
`
type Draft = NonNullable<ReturnType<typeof createCanvasTypefaceDraft>>
const captions = {
  preset: labels.presets,
  family: ['字型', 'Font family'],
  weight: ['字重', 'Font weight'],
} as const

function navigateChoices(event: KeyboardEvent) {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const element = event.currentTarget as HTMLElement
  const groups = Array.from(element.querySelectorAll('[data-choices]'))
    .map((row) => Array.from(row.querySelectorAll<HTMLButtonElement>('button:enabled')))
    .filter((buttons) => buttons.length)
  const current = event.target as HTMLButtonElement
  const row = groups.findIndex((buttons) => buttons.includes(current))
  if (row < 0) return
  const buttons = groups[row]!
  let next: HTMLButtonElement | undefined
  if (event.key === 'Home') next = buttons[0]
  else if (event.key === 'End') next = buttons.at(-1)
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    const all = groups.flat()
    next = all[all.indexOf(current) + (event.key === 'ArrowLeft' ? -1 : 1)]
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    const adjacent = groups[row + (event.key === 'ArrowUp' ? -1 : 1)]
    next = adjacent?.[buttons.indexOf(current)] ?? adjacent?.at(-1)
  } else return
  event.preventDefault()
  event.stopPropagation()
  next?.focus()
}

export function createCanvasTypefaceControls(
  options: AppearanceControlsOptions<'typeface'> & {
    draft: Pick<Draft, 'measurement' | 'original' | 'renderedType' | 'selected' | 'allowed'>
  },
) {
  const { draft } = options
  const metrics = (value: Draft['original'], english: boolean) => {
    const { size, weight, lines } = value
    return [
      size,
      weight,
      lines && (english ? lines + (lines === 1 ? ' line' : ' lines') : lines + ' 行'),
    ]
      .filter(Boolean)
      .join(' · ')
  }
  return createCanvasAppearanceControls<'typeface'>({
    ...options,
    availableTools: [],
    name: 'typeface',
    primary: 'typeface',
    labels,
    presets: [],
    announceDetail: true,
    pinDetail: true,
    pinComparison: true,
    compactInheritance: true,
    detail() {
      const current = draft.measurement()
      const description = (en: boolean) => {
        const now = metrics(current, en)
        const before = metrics(draft.original, en)
        return before === now ? now : before + ' → ' + now
      }
      return [description(false), description(true)]
    },
    valueField(doc, onInput) {
      const element = doc.createElement('div')
      element.className = 'sigil-type-options'
      element.addEventListener('keydown', navigateChoices)
      const sheet = doc.createElement('style')
      sheet.textContent = styles
      element.append(sheet)
      let command = ''
      const rows = groups.map((group) => {
        const row = doc.createElement('div')
        row.style.setProperty('--choice-count', String(choices[group].length))
        row.dataset.choices = group
        row.setAttribute('role', 'group')
        const title = doc.createElement('small')
        row.append(title)
        element.append(row)
        const items = choices[group].map((choice, index) => {
          const button = doc.createElement('button')
          button.type = 'button'
          const caption = doc.createElement('span')
          if (group !== 'weight') {
            const sample = doc.createElement('b')
            sample.setAttribute('aria-hidden', 'true')
            sample.textContent = 'Aa'
            sample.style.fontSize = group === 'family' ? '21px' : [24, 20, 16, 13][index] + 'px'
            sample.style.fontWeight = choice.style['font-weight'] ?? '500'
            if (choice.style['font-family']) sample.style.fontFamily = choice.style['font-family']
            button.append(sample)
          } else button.style.fontWeight = choice.id
          button.append(caption)
          button.addEventListener('click', () => {
            // WebKit otherwise leaves Escape outside the active editor after a click.
            button.focus({ preventScroll: true })
            command = choice.id
            onInput()
            options.revealPreview()
          })
          row.append(button)
          return { choice, caption, button }
        })
        return { group, title, row, items }
      })
      return {
        element,
        get focusTarget() {
          return element.querySelector<HTMLButtonElement>('button:enabled') ?? element
        },
        read: () => command,
        write(value) {
          command = value
        },
        refresh({ language, disabled, statusId }) {
          const current = draft.renderedType()
          for (const { group, title, row, items } of rows) {
            title.textContent = captions[group][language]
            row.setAttribute('aria-label', title.textContent)
            for (const { choice, button, caption } of items) {
              caption.textContent = choice.label[language]
              button.disabled = disabled || !draft.allowed(choice.style)
              button.setAttribute('aria-pressed', String(draft.selected(group) === choice.id))
              const active =
                group === 'weight'
                  ? current.weight === choice.id
                  : group === 'family' &&
                    sameTypography('font-family', current.family, choice.style['font-family']!)
              button.toggleAttribute('data-current', active)
              if (active) button.setAttribute('aria-current', 'true')
              else button.removeAttribute('aria-current')
              const sample = button.querySelector('b')
              if (sample && group === 'preset') sample.style.fontFamily = current.family
              button.setAttribute('aria-describedby', statusId)
              button.title = Object.values(choice.style).join(' · ')
            }
          }
        },
      }
    },
  })
}
