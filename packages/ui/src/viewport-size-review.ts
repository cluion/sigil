import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import {
  viewportSizeKey,
  type ViewportSize,
  type ViewportSizeShortcut,
} from './viewport-size-shortcuts.js'
import { formatViewportSize } from './viewport-width.js'

const labels = {
  choose: ['目前預覽尺寸', 'Current preview size'],
  previous_short: ['上一個', 'Previous'],
  previous: ['上一個尺寸', 'Previous size'],
  next_short: ['下一個', 'Next'],
  next: ['下一個尺寸', 'Next size'],
  position: ['第 {index} 組，共 {total} 組', 'Size {index} of {total}'],
  cancel: ['取消', 'Cancel'],
  keep: ['保留此尺寸', 'Keep this size'],
} as const

export function createViewportSizeReview(
  doc: Document,
  i18n: I18n | undefined,
  sizes: readonly ViewportSizeShortcut[],
  current: ViewportSize | undefined,
  actions: {
    change(size: ViewportSize): void
    restore(): void
    keep(size: ViewportSize): void
    cancel(): void
  },
) {
  const form = doc.createElement('form')
  form.className = 'sigil-viewport-size-review'
  const select = doc.createElement('select')
  select.append(
    ...sizes.map((item) => {
      const option = doc.createElement('option')
      option.value = viewportSizeKey(item)
      const dimensions = formatViewportSize(item.width, item.height)
      option.textContent = item.name ? `${item.name} · ${dimensions}` : dimensions
      return option
    }),
  )
  if (current && sizes.some((item) => viewportSizeKey(item) === viewportSizeKey(current)))
    select.value = viewportSizeKey(current)

  const navigation = doc.createElement('div')
  navigation.className = 'sigil-viewport-size-review-navigation'
  const previous = doc.createElement('button')
  const next = doc.createElement('button')
  const position = doc.createElement('p')
  position.setAttribute('role', 'status')
  navigation.append(previous, position, next)
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  const keep = doc.createElement('button')
  previous.type = next.type = cancel.type = 'button'
  keep.type = 'submit'
  footer.append(cancel, keep)
  form.append(select, navigation, footer)

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'viewport_size_review.' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function render() {
    const index = select.selectedIndex
    select.setAttribute('aria-label', t('choose'))
    previous.textContent = t('previous_short')
    previous.setAttribute('aria-label', t('previous'))
    previous.setAttribute('aria-disabled', String(index <= 0))
    next.textContent = t('next_short')
    next.setAttribute('aria-label', t('next'))
    next.setAttribute('aria-disabled', String(index >= sizes.length - 1))
    cancel.textContent = t('cancel')
    keep.textContent = t('keep')
    const value = t('position')
      .replace('{index}', String(index + 1))
      .replace('{total}', String(sizes.length))
    if (position.textContent !== value) position.textContent = value
  }
  function choose(index: number) {
    const size = sizes[index]
    if (!size) return
    select.selectedIndex = index
    actions.change(size)
    render()
  }

  select.addEventListener('change', () => choose(select.selectedIndex))
  previous.addEventListener('click', () => choose(select.selectedIndex - 1))
  next.addEventListener('click', () => choose(select.selectedIndex + 1))
  cancel.addEventListener('click', actions.cancel)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const size = sizes[select.selectedIndex]
    if (size) actions.keep(size)
  })
  return {
    form,
    first: select,
    last: keep,
    render,
    start() {
      choose(select.selectedIndex)
      select.focus({ preventScroll: true })
    },
    restore: actions.restore,
  }
}
