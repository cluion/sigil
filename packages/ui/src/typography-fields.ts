import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { componentDisplayName } from './component-name.js'
import { openFluidFontSize } from './fluid-font-size.js'
import { bindStyleDraft } from './style-draft.js'
import {
  decorateStyleControl,
  deviceLabel,
  getDeviceStyleValue,
  updateDeviceStyle,
  type DeviceStyleValue,
} from './style-device.js'
import {
  presets,
  presetLabels,
  sameTypography,
  typographyValues,
  validTypography,
  writeTypography,
  type AcceptsTypographyValue,
  type TypographyFieldProperty,
  type TypographyProperty,
} from './typography.js'

type Preset = keyof typeof presets
const labels = {
  'font-size': '字級',
  'font-weight': '字重',
  'line-height': '行高',
  'letter-spacing': '字距',
  'font-family': '字型',
}
const customValue = '__sigil_custom__'
const typeChoices = {
  'font-weight': [
    ['normal', 'normal', '一般', 'Regular'],
    ['600', '600', '半粗體', 'Semibold'],
    ['bold', 'bold', '粗體', 'Bold'],
  ],
  'font-family': [
    ['system', 'system-ui, sans-serif', '系統無襯線', 'System sans serif'],
    ['serif', 'Georgia, "Times New Roman", serif', '襯線', 'Serif'],
    ['monospace', 'ui-monospace, monospace', '等寬', 'Monospace'],
  ],
} as const
const wrapChoices = {
  'white-space': [
    ['normal', '一般換行', 'Normal wrapping'],
    ['nowrap', '不換行', 'Do not wrap'],
    ['pre-wrap', '保留空格並換行', 'Preserve spaces and wrap'],
    ['pre-line', '保留換行並自動折行', 'Preserve line breaks and wrap'],
    ['pre', '保留原格式', 'Preserve formatting'],
    ['break-spaces', '保留每個空格並換行', 'Wrap preserved spaces'],
  ],
  'overflow-wrap': [
    ['normal', '依一般斷行規則', 'Normal word breaks'],
    ['anywhere', '允許長字在任意處換行', 'Break long words anywhere'],
    ['break-word', '允許長字換行', 'Break long words'],
  ],
  'text-wrap-style': [
    ['auto', '自動分行', 'Automatic'],
    ['balance', '平衡各行長度', 'Balance line lengths'],
    ['pretty', '改善段落斷行', 'Improve paragraph wrapping'],
  ],
} as const
const wrapLabels = {
  'white-space': ['空白與換行', 'Whitespace and wrapping'],
  'overflow-wrap': ['長字換行', 'Long-word wrapping'],
  'text-wrap-style': ['換行分布', 'Line wrapping style'],
} as const

function option(value: string, label: string) {
  const element = document.createElement('option')
  element.value = value
  element.textContent = label
  return element
}

export function preserveTypographyFocus(container: HTMLElement, id: string | null) {
  const active = container.ownerDocument.activeElement
  if (!(active instanceof HTMLElement) || !container.contains(active)) return
  const group = active.closest<HTMLElement>('.sigil-typography-fields')
  if (!group || group.dataset.typographyNode !== id) return
  const customProperty = active.dataset.typographyCustom
  const property = active.dataset.styleProperty ?? active.dataset.styleReset
  const selector = customProperty
    ? `[data-typography-custom="${customProperty}"]`
    : property
      ? `[data-style-property="${property}"]`
      : active.hasAttribute('data-typography-fluid')
        ? '[data-typography-fluid]'
        : '[data-typography-preset]'
  return () => {
    const next = container.querySelector<HTMLElement>('.sigil-typography-fields ' + selector)
    if (next && !next.hidden && !next.matches(':disabled')) next.focus({ preventScroll: true })
    else if (customProperty)
      container
        .querySelector<HTMLElement>(`[data-style-property="${customProperty}"]:enabled`)
        ?.focus({ preventScroll: true })
  }
}

export function createTypographyFields(
  engine: Engine,
  node: ComponentNode,
  device: ResponsiveDevice,
  signal: AbortSignal,
  i18n?: I18n,
  accepts?: AcceptsTypographyValue,
  acceptsDeclaration?: (property: string, value: string) => boolean,
) {
  const el = document.createElement('div')
  el.className = 'sigil-typography-fields'
  el.dataset.typographyNode = node.id
  const t = (key: string, fallback: string) => uiText(i18n, key, fallback)
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? document.documentElement.lang
  const en = /^en(?:-|$)/i.test(locale)

  function field(
    label: string,
    control: HTMLInputElement | HTMLSelectElement,
    contents: HTMLElement,
  ) {
    const wrap = document.createElement('div')
    wrap.className = 'sigil-field'
    const caption = document.createElement('label')
    caption.className = 'sigil-field-label'
    caption.htmlFor = control.id = 'sigil-typography-' + createId()
    caption.textContent = label
    control.classList.add('sigil-input')
    wrap.append(caption, contents)
    el.append(wrap)
    return wrap
  }

  const preset = document.createElement('select')
  preset.dataset.typographyPreset = ''
  const custom = option('', t('typography.custom', '自訂'))
  custom.disabled = true
  preset.append(custom)
  const names = Object.keys(presets) as Preset[]
  for (const name of names) {
    const item = option(name, t('typography.' + name, presetLabels[name][en ? 1 : 0]))
    item.disabled = !Object.entries(presets[name]).every(
      ([prop, value]) => accepts?.(prop as TypographyProperty, value) !== false,
    )
    preset.append(item)
  }
  field(t('typography.preset', '文字排版預設'), preset, preset)
  const syncFields: ((values: ReturnType<typeof typographyValues>, locked: boolean) => void)[] = []
  const syncWrap: ((
    current: ComponentNode,
    values: ReturnType<typeof typographyValues>,
  ) => void)[] = []
  const drafts: ReturnType<typeof bindStyleDraft>[] = []
  const initial = typographyValues(node, device)

  function addField(prop: Exclude<TypographyFieldProperty, 'text-wrap-style'>) {
    const choices = prop === 'font-weight' || prop === 'font-family' ? typeChoices[prop] : undefined
    const hostAccepts = (value: string) =>
      (prop === 'font-family' ? acceptsDeclaration?.(prop, value) : accepts?.(prop, value)) !==
      false
    const input = document.createElement('input')
    input.type = 'text'
    input.className = 'sigil-input'
    input.spellcheck = false
    const select = choices && document.createElement('select')
    const control = select ?? input
    control.dataset.styleProperty = prop
    const label = t('style.property.' + prop, labels[prop])
    const unset = option('', '')
    if (select && choices) {
      select.append(unset)
      for (const [key, value, zh, english] of choices) {
        const item = option(value, t('style.option.' + prop + '.' + key, en ? english : zh))
        item.disabled = !hostAccepts(value)
        select.append(item)
      }
      select.append(option(customValue, t('style.custom_value', '自訂 CSS 值')))
      input.classList.add('sigil-style-custom')
      input.dataset.typographyCustom = prop
      input.setAttribute('aria-label', t('style.custom_value', '自訂 CSS 值') + ' · ' + label)
    }
    let editing = false
    let previous: string | undefined
    function validate(value: string) {
      if (!validTypography(prop, value)) return t('typography.invalid', '請輸入有效的 CSS 值')
      return hostAccepts(value) ? '' : t('typography.unsupported', '此編輯器無法儲存這個值')
    }
    const draft = bindStyleDraft(input, signal, {
      live: prop === 'font-size' || prop === 'font-weight',
      errorClass: 'sigil-typography-error',
      editable: () => engine.getSelection() === node.id,
      validate,
      write(value) {
        if (select) previous = value || undefined
        writeTypography(engine, node.id, device, { [prop]: value }, false)
      },
    })
    drafts.push(draft)
    let describe!: (value: DeviceStyleValue) => void
    const row = decorateStyleControl(
      control,
      engine,
      node,
      device,
      prop,
      initial[prop],
      i18n,
      (refresh) => {
        describe = refresh
      },
      signal,
      () => {
        writeTypography(engine, node.id, device, { [prop]: '' }, false)
        control.focus({ preventScroll: true })
      },
    )
    const wrap = field(label, control, row)
    if (select) wrap.append(input)
    draft.appendError(wrap)
    let effective = initial[prop].effective
    const fluid = prop === 'font-size' ? document.createElement('button') : undefined
    if (fluid) {
      fluid.type = 'button'
      fluid.className = 'sigil-btn sigil-btn--ghost'
      fluid.dataset.typographyFluid = ''
      fluid.style.cssText = 'min-block-size:44px;white-space:normal'
      fluid.setAttribute('aria-haspopup', 'dialog')
      fluid.textContent = t('typography.fluid_title', en ? 'Fluid font size' : '流體字級')
      fluid.addEventListener(
        'click',
        () => {
          if (fluid.disabled || engine.getSelection() !== node.id) return
          const current = effective
          openFluidFontSize({
            trigger: fluid,
            signal,
            i18n,
            english: en,
            target: deviceLabel(device, i18n),
            sample: componentDisplayName(node, { i18n }),
            current,
            validate(value) {
              if (fluid.disabled || engine.getSelection() !== node.id || effective !== current)
                return t(
                  'typography.fluid_stale',
                  en
                    ? 'The selected font size changed. Reopen to edit it.'
                    : '選取元件的字級已變更，請重新開啟。',
                )
              return validate(value)
            },
            write(value) {
              draft.restore()
              writeTypography(engine, node.id, device, { 'font-size': value }, false)
            },
          })
        },
        { signal },
      )
      wrap.append(fluid)
    }
    function sync(value: DeviceStyleValue, locked: boolean) {
      control.disabled = input.disabled = locked
      effective = value.effective
      if (fluid) fluid.disabled = locked
      describe(value)
      if (select) input.placeholder = !value.override ? (value.effective ?? '') : ''
      else if (!value.override && !value.inherited && value.effective)
        input.placeholder = value.effective
      if (select) {
        if (value.override !== previous) editing = false
        previous = value.override
        unset.textContent =
          value.effective && value.override === undefined
            ? value.effective
            : t('style.unset_short', '未設')
        const raw = value.override ?? ''
        const match = choices?.find(([, value]) => sameTypography(prop, raw, value))
        const showCustom = editing || (!!raw && !match)
        select.value = showCustom ? customValue : (match?.[1] ?? '')
        input.hidden = !showCustom
      }
      draft.sync(value.override ?? '', locked)
    }
    syncFields.push((values, locked) => sync(values[prop], locked))
    select?.addEventListener(
      'change',
      () => {
        if (select.disabled || select.selectedOptions[0]?.disabled) return
        editing = select.value === customValue
        input.hidden = !editing
        if (editing) input.focus()
        else {
          draft.restore()
          writeTypography(engine, node.id, device, { [prop]: select.value }, false)
        }
      },
      { signal },
    )
  }
  addField('font-family')
  addField('font-size')
  addField('font-weight')
  addField('line-height')
  addField('letter-spacing')
  function addWrapField(property: keyof typeof wrapChoices) {
    const select = document.createElement('select')
    select.dataset.styleProperty = property
    const unset = option('', t('style.unset_short', en ? 'Not set' : '未設'))
    const custom = option('', '')
    custom.disabled = true
    select.append(unset)
    for (const [value, zh, english] of wrapChoices[property]) {
      const item = option(value, t('style.option.' + property + '.' + value, en ? english : zh))
      item.disabled =
        acceptsDeclaration?.(property, value) === false ||
        (property === 'text-wrap-style' && globalThis.CSS?.supports(property, value) === false)
      select.append(item)
    }
    select.append(custom)

    const read = (current: ComponentNode, values: ReturnType<typeof typographyValues>) =>
      property === 'text-wrap-style'
        ? values[property]
        : getDeviceStyleValue(current, device, property)
    const write = (value: string) => {
      if (property === 'text-wrap-style')
        writeTypography(engine, node.id, device, { [property]: value }, false)
      else updateDeviceStyle(engine, node.id, device, property, value)
    }
    let describe!: (value: DeviceStyleValue) => void
    const row = decorateStyleControl(
      select,
      engine,
      node,
      device,
      property,
      read(node, initial),
      i18n,
      (refresh) => {
        describe = refresh
      },
      signal,
      () => {
        write('')
        select.focus({ preventScroll: true })
      },
    )
    field(t('style.property.' + property, wrapLabels[property][en ? 1 : 0]), select, row)
    select.addEventListener(
      'change',
      () => {
        const selected = select.options[select.selectedIndex]
        if (!selected || selected.disabled || select.disabled || engine.getSelection() !== node.id)
          return
        write(selected.value)
      },
      { signal },
    )
    syncWrap.push((current, values) => {
      const value = read(current, values)
      const override = value.override ?? ''
      custom.hidden = !override || wrapChoices[property].some(([known]) => known === override)
      custom.value = custom.hidden ? '' : override
      custom.textContent = custom.value
      unset.textContent =
        !override && value.effective
          ? (Array.from(select.options).find((item) => item.value === value.effective)
              ?.textContent ?? value.effective)
          : t('style.unset_short', en ? 'Not set' : '未設')
      select.value = override
      select.disabled = !!current.locked
      describe(value)
    })
  }
  addWrapField('white-space')
  addWrapField('overflow-wrap')
  addWrapField('text-wrap-style')
  preset.addEventListener(
    'change',
    () => {
      const name = preset.value as Preset
      if (preset.disabled || !Object.hasOwn(presets, name) || preset.selectedOptions[0]?.disabled)
        return
      for (const draft of drafts) draft.restore()
      writeTypography(engine, node.id, device, presets[name], true)
    },
    { signal },
  )
  function refresh(current: ComponentNode) {
    const values = typographyValues(current, device)
    preset.disabled = !!current.locked
    preset.value =
      names.find((name) =>
        Object.entries(presets[name]).every(([key, requested]) =>
          sameTypography(
            key as TypographyProperty,
            values[key as TypographyProperty].effective,
            requested,
          ),
        ),
      ) ?? ''
    for (const sync of syncFields) sync(values, preset.disabled)
    for (const sync of syncWrap) sync(current, values)
  }
  refresh(node)
  return { el, refresh }
}
