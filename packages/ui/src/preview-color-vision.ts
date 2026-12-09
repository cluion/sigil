import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { openContextMenu } from './context-menu.js'
import { subscribeLocale, uiText } from './i18n.js'

// Machado, Oliveira and Fernandes (2009), severity 1.0 in linear RGB.
// Each SVG row includes the alpha coefficient and offset. https://doi.org/10.1109/TVCG.2009.113
const matrices = {
  protanopia: `
    0.152286  1.052583 -0.204868 0 0
    0.114503  0.786281  0.099216 0 0
   -0.003882 -0.048116  1.051998 0 0
    0         0         0        1 0`,
  deuteranopia: `
    0.367322  0.860646 -0.227968 0 0
    0.280085  0.672501  0.047413 0 0
   -0.011820  0.042940  0.968881 0 0
    0         0         0        1 0`,
  tritanopia: `
    1.255528 -0.076749 -0.178779 0 0
   -0.078411  0.930809  0.147602 0 0
    0.004733  0.691367  0.303900 0 0
    0         0         0        1 0`,
} as const

const visionModes = ['original', 'protanopia', 'deuteranopia', 'tritanopia', 'grayscale'] as const
type ColorVision = (typeof visionModes)[number]

const messages = {
  title: ['色覺模擬', 'Color vision simulation'],
  short: ['色覺', 'Vision'],
  original: ['原始色彩', 'Original colors'],
  protanopia: ['紅色盲', 'Protanopia'],
  deuteranopia: ['綠色盲', 'Deuteranopia'],
  tritanopia: ['藍色盲', 'Tritanopia'],
  grayscale: ['灰階', 'Grayscale'],
} as const

export function createPreviewColorVision(
  iframe: HTMLIFrameElement,
  { trigger, beforeOpen }: { trigger: HTMLButtonElement; beforeOpen?: () => void },
  i18n?: I18n,
) {
  const doc = iframe.ownerDocument
  const filterId = `sigil-vision-${createId()}`
  const svgNamespace = 'http://www.w3.org/2000/svg'
  let filters: SVGSVGElement | undefined
  let selected: ColorVision = 'original'
  let displayed: ColorVision = 'original'
  let previewing = false
  let closeMenu: ((restoreFocus?: boolean) => void) | undefined

  function t(key: keyof typeof messages): string {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, `preview_vision.${key}`, messages[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function installFilters() {
    const svg = doc.createElementNS(svgNamespace, 'svg')
    svg.setAttribute('width', '0')
    svg.setAttribute('height', '0')
    svg.setAttribute('aria-hidden', 'true')
    svg.style.position = 'absolute'
    svg.style.pointerEvents = 'none'
    const definitions = doc.createElementNS(svgNamespace, 'defs')
    for (const [mode, matrix] of Object.entries(matrices)) {
      const filter = doc.createElementNS(svgNamespace, 'filter')
      filter.id = `${filterId}-${mode}`
      filter.setAttribute('color-interpolation-filters', 'linearRGB')
      const channels = doc.createElementNS(svgNamespace, 'feColorMatrix')
      channels.setAttribute('type', 'matrix')
      channels.setAttribute('values', matrix)
      filter.append(channels)
      definitions.append(filter)
    }
    svg.append(definitions)
    iframe.before(svg)
    return svg
  }

  function show(mode: ColorVision): void {
    if (mode === displayed) return
    displayed = mode
    if (mode === 'original') iframe.style.removeProperty('filter')
    else if (mode === 'grayscale') iframe.style.filter = 'grayscale(1)'
    else {
      filters ??= installFilters()
      iframe.style.filter = `url("#${filterId}-${mode}")`
    }
  }

  function renderTrigger(): void {
    const active = selected !== 'original'
    trigger.textContent = t(active ? selected : 'short')
    trigger.title = active ? `${t('title')} · ${t(selected)}` : t('title')
    trigger.setAttribute('aria-label', trigger.title)
    trigger.toggleAttribute('data-active', active)
  }

  function open(): void {
    if (!previewing || trigger.closest('[hidden],[inert]')) return
    if (closeMenu) {
      closeMenu()
      return
    }
    beforeOpen?.()
    trigger.setAttribute('aria-expanded', 'true')
    closeMenu = openContextMenu({
      anchor: trigger,
      theme: trigger.closest('.sigil-theme-dark') ? 'dark' : 'light',
      ariaLabel: t('title'),
      focusCurrentItem: true,
      items: visionModes.map((mode) => ({
        id: mode,
        label: t(mode),
        current: mode === selected,
        run() {
          selected = mode
          show(mode)
          renderTrigger()
        },
      })),
      onPreviewItem(id) {
        show(visionModes.find((mode) => mode === id) ?? selected)
      },
      onClose() {
        closeMenu = undefined
        trigger.setAttribute('aria-expanded', 'false')
        show(selected)
      },
    })
  }

  trigger.hidden = true
  trigger.setAttribute('aria-haspopup', 'menu')
  trigger.setAttribute('aria-expanded', 'false')
  trigger.addEventListener('click', open)
  renderTrigger()
  const unsubscribe = subscribeLocale(i18n, () => {
    closeMenu?.()
    renderTrigger()
  })

  function setPreviewing(active: boolean): void {
    if (previewing === active) return
    previewing = active
    trigger.hidden = !active
    if (!active) {
      selected = 'original'
      closeMenu?.(false)
      show(selected)
      renderTrigger()
    }
  }

  return {
    setPreviewing,
    destroy() {
      setPreviewing(false)
      trigger.removeEventListener('click', open)
      unsubscribe()
      filters?.remove()
    },
  }
}
