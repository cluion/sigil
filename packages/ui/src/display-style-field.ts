import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { visibilityStyleProperties, type VisibilityStyleProperty } from './device-visibility.js'
import {
  decorateStyleControl,
  getDeviceStyleValue,
  updateDeviceStyle,
  type DeviceStyleValue,
} from './style-device.js'

export const displayStyleChoices = [
  ['block', '區塊', 'Block'],
  ['inline', '行內', 'Inline'],
  ['inline-block', '行內區塊', 'Inline block'],
  ['flex', '彈性排列', 'Flex'],
  ['inline-flex', '行內彈性排列', 'Inline flex'],
  ['grid', '格線', 'Grid'],
  ['none', '隱藏', 'Hidden'],
] as const

const fields = {
  display: { label: ['顯示方式', 'Display'], choices: displayStyleChoices },
  visibility: {
    label: ['可見性', 'Visibility'],
    choices: [
      ['visible', '可見', 'Visible'],
      ['hidden', '隱藏', 'Hidden'],
      ['collapse', '收合', 'Collapse'],
    ],
  },
  'content-visibility': {
    label: ['內容可見性', 'Content visibility'],
    choices: [
      ['visible', '可見', 'Visible'],
      ['hidden', '隱藏', 'Hidden'],
      ['auto', '自動', 'Auto'],
    ],
  },
} as const

export function createDisplayStyleField(
  engine: Engine,
  node: ComponentNode,
  device: ResponsiveDevice,
  signal: AbortSignal,
  i18n?: I18n,
  accepts?: (property: string, value: string) => boolean,
) {
  return createVisibilityStyleField('display', engine, node, device, signal, i18n, accepts)
}

export function createAuthoredVisibilityFields(
  engine: Engine,
  node: ComponentNode,
  device: ResponsiveDevice,
  signal: AbortSignal,
  i18n?: I18n,
  accepts?: (property: string, value: string) => boolean,
) {
  return visibilityStyleProperties
    .filter(
      (property) => property !== 'display' && getDeviceStyleValue(node, device, property).effective,
    )
    .map((property) =>
      createVisibilityStyleField(property, engine, node, device, signal, i18n, accepts),
    )
}

function createVisibilityStyleField(
  property: VisibilityStyleProperty,
  engine: Engine,
  node: ComponentNode,
  device: ResponsiveDevice,
  signal: AbortSignal,
  i18n?: I18n,
  accepts?: (property: string, value: string) => boolean,
) {
  const t = (key: string, fallback: string) => uiText(i18n, key, fallback)
  const english = /^en(?:-|$)/i.test(
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? document.documentElement.lang,
  )
  const el = document.createElement('div')
  el.className = 'sigil-field'
  el.dataset.layoutNode = node.id
  const label = document.createElement('label')
  label.className = 'sigil-field-label'
  label.textContent = t('style.property.' + property, fields[property].label[english ? 1 : 0])
  const control = document.createElement('select')
  control.className = 'sigil-input'
  control.id = 'sigil-' + property + '-' + createId()
  label.htmlFor = control.id
  control.dataset.styleProperty = property
  const unset = document.createElement('option')
  unset.value = ''
  control.append(unset)
  const choices = new Map<string, string>()
  for (const [value, zh, en] of fields[property].choices) {
    const option = document.createElement('option')
    option.value = value
    option.textContent = t(`style.option.${property}.${value}`, english ? en : zh)
    option.disabled = accepts?.(property, value) === false
    choices.set(value, option.textContent)
    control.append(option)
  }
  const authored = document.createElement('option')
  authored.disabled = true
  control.append(authored)
  let describe!: (value: DeviceStyleValue) => void
  const row = decorateStyleControl(
    control,
    engine,
    node,
    device,
    property,
    getDeviceStyleValue(node, device, property),
    i18n,
    (refresh) => {
      describe = refresh
    },
    signal,
    () => {
      updateDeviceStyle(engine, node.id, device, property, '')
      control.focus({ preventScroll: true })
    },
  )
  el.append(label, row)
  control.addEventListener(
    'change',
    () => {
      if (control.disabled || control.selectedOptions[0]?.disabled) return
      if (
        control.value &&
        (!choices.has(control.value) || accepts?.(property, control.value) === false)
      )
        return
      updateDeviceStyle(engine, node.id, device, property, control.value)
    },
    { signal },
  )
  function refresh(current: ComponentNode) {
    const value = getDeviceStyleValue(current, device, property)
    const own = value.override ?? ''
    authored.hidden = !own || choices.has(own)
    authored.value = authored.hidden ? '__sigil_authored__' : own
    authored.textContent = own
    const inherited = choices.get(value.effective ?? '') ?? value.effective
    unset.textContent =
      value.inherited && inherited
        ? `${t('style.inherit', english ? 'Inherited' : '繼承')} ${inherited}`
        : t('style.unset_short', english ? 'Unset' : '未設')
    control.value = own
    control.disabled = !!current.locked
    describe(value)
  }
  refresh(node)
  return { el, refresh }
}
