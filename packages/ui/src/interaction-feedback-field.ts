import {
  findComponentPath,
  INTERACTION_FEEDBACK_ATTRIBUTE,
  isInteractionFeedback,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import type { CanvasHandle } from './canvas.js'
import { uiText } from './i18n.js'
import { attribute, attributeKey } from './link-destination.js'

const copy = {
  title: ['互動效果', 'Interaction feedback'],
  inherit: ['沿用頁面樣式', 'Use page styling'],
  tone: ['明暗回饋', 'Shade'],
  lift: ['浮起與按下', 'Lift and press'],
  underline: ['互動底線', 'Underline on interaction'],
  preview: ['互動狀態預覽', 'Preview interaction state'],
  rest: ['預設狀態', 'Resting'],
  hover: ['滑鼠移上', 'Hover'],
  pressed: ['按下', 'Pressed'],
} as const

const styles = `
.sigil-interaction-select {display:block;position:relative;min-inline-size:0;}
.sigil-interaction-select > select {
  appearance:none;display:block;inline-size:100%;min-block-size:44px;
  padding-inline-end:28px;background-image:none;
}
.sigil-interaction-select::after {
  content:'';position:absolute;inset-block-start:50%;inset-inline-end:12px;
  inline-size:6px;block-size:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;
  transform:translateY(-75%) rotate(45deg);pointer-events:none;
}
@media (pointer:coarse),(max-width:480px) {
  .sigil-interaction-select > select {font-size:16px;}
}
`

function targetTag(node: ComponentNode | undefined) {
  if (!node || node.shortcode || node.type === 'shortcode') return
  const tag = node.tagName?.toLowerCase() ?? (node.type === 'button' ? 'button' : undefined)
  if (tag === 'a' || tag === 'button') return tag
}

export function preserveInteractionFeedbackFocus(container: HTMLElement, id: string | null) {
  const active = container.ownerDocument.activeElement
  if (!(active instanceof HTMLSelectElement) || !container.contains(active)) return
  if (active.closest<HTMLElement>('[data-interaction-for]')?.dataset.interactionFor !== id) return
  const control = active.dataset.interactionControl
  if (control !== 'preset' && control !== 'preview') return
  return () =>
    container
      .querySelector<HTMLSelectElement>(`[data-interaction-control="${control}"]:enabled`)
      ?.focus({ preventScroll: true })
}

export function createInteractionFeedbackField(
  engine: Engine,
  node: ComponentNode,
  doc: Document,
  i18n?: I18n,
  preview?: CanvasHandle['previewInteractionFeedback'],
) {
  const tag = targetTag(node)
  if (!tag) return
  const el = doc.createElement('div')
  el.dataset.interactionFor = node.id
  const style = doc.createElement('style')
  style.textContent = styles
  el.append(style)
  const preset = control('preset', 'title', [
    'inherit',
    'tone',
    tag === 'button' ? 'lift' : 'underline',
  ])
  const sample = preview && control('preview', 'preview', ['rest', 'hover', 'pressed'])

  function control(
    key: 'preset' | 'preview',
    label: keyof typeof copy,
    choices: readonly (keyof typeof copy)[],
  ) {
    const wrap = doc.createElement('label')
    wrap.className = 'sigil-field'
    const caption = doc.createElement('span')
    caption.className = 'sigil-field-label'
    const selectWrap = doc.createElement('span')
    selectWrap.className = 'sigil-interaction-select'
    const select = doc.createElement('select')
    select.className = 'sigil-input'
    select.dataset.interactionControl = key
    const options = choices.map((id) => {
      const option = doc.createElement('option')
      option.value = id
      select.append(option)
      return { id, option }
    })
    selectWrap.append(select)
    wrap.append(caption, selectWrap)
    el.append(wrap)
    return { caption, select, options, label }
  }

  function currentPath() {
    return findComponentPath(engine.getTree(), node.id)
  }
  function resetPreview() {
    if (!sample) return
    sample.select.value = 'rest'
    preview?.(node.id, null)
  }
  function sync() {
    const path = currentPath()
    const current = path.at(-1)
    el.hidden =
      targetTag(current) !== tag || (tag === 'a' && attribute(current, 'href') === undefined)
    preset.select.disabled = el.hidden || path.some((part) => part.locked)
    const value = attribute(current, INTERACTION_FEEDBACK_ATTRIBUTE)
    preset.select.value =
      value && preset.options.some((entry) => entry.id === value) ? value : 'inherit'
    if (sample) {
      sample.select.disabled =
        el.hidden ||
        preset.select.value === 'inherit' ||
        (tag === 'button' && attribute(current, 'disabled') !== undefined) ||
        attribute(current, 'aria-disabled')?.toLowerCase() === 'true'
      if (sample.select.disabled) resetPreview()
    }
  }
  function refreshLocale() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    function t(key: keyof typeof copy) {
      return uiText(
        i18n,
        'interaction_feedback.' + key,
        copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
      )
    }
    for (const field of [preset, sample]) {
      if (!field) continue
      field.caption.textContent = t(field.label)
      for (const { id, option } of field.options) option.textContent = t(id)
    }
  }
  preset.select.addEventListener('change', () => {
    const value = preset.select.value
    sync()
    if (
      value === preset.select.value ||
      preset.select.disabled ||
      engine.getSelection() !== node.id ||
      el.closest('[hidden],[inert]')
    )
      return
    const current = currentPath().at(-1)!
    const key = attributeKey(current, INTERACTION_FEEDBACK_ATTRIBUTE)
    if (value === 'inherit') engine.update(node.id, { removeAttributes: [key] })
    else if (isInteractionFeedback(value) && preset.options.some((entry) => entry.id === value))
      engine.update(node.id, { attributes: { [key]: value } })
    sync()
  })
  sample?.select.addEventListener('change', () => {
    const state = sample.select.value
    if (
      sample.select.disabled ||
      el.closest('[hidden],[inert]') ||
      (state !== 'hover' && state !== 'pressed') ||
      !preview?.(node.id, state)
    )
      resetPreview()
  })

  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'patch') {
      const { patch } = event
      if (
        (patch.type !== 'insert' && patch.id === node.id) ||
        (patch.type === 'update' && patch.locked !== undefined)
      )
        sync()
    }
  })
  refreshLocale()
  sync()
  return {
    el,
    refreshLocale,
    destroy() {
      resetPreview()
      unsubscribe()
    },
  }
}
