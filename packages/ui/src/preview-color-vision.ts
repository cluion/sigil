import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { openContextMenu } from './context-menu.js'
import type { ClippingCause } from './device-compare-clipping.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  openPreviewTextClippingDialog,
  type PreviewClippingOptions,
} from './preview-text-clipping-dialog.js'

// WCAG 1.4.12 spacing overrides for the rendered page.
const textSpacing = `
@layer sigil-preview-text-spacing {
  body, body * { line-height:1.5!important; letter-spacing:.12em!important; word-spacing:.16em!important; }
  body :is(p,[role=paragraph]) { margin-block-end:2em!important; }
  [data-sigil-preview-clipping] { outline:2px solid #a21caf!important; outline-offset:-2px!important; }
}
`
const pauseAnimations = `
@layer sigil-preview-animation-pause {
  *, *::before, *::after { animation-play-state:paused!important; }
}
`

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
export type PreviewReadingSimulation = {
  color: ColorVision
  spacing: boolean
  animationsPaused: boolean
  clipping: PreviewClippingOptions
}
const defaultClippingOptions: PreviewClippingOptions = { compare: false, changedOnly: false }

const messages = {
  title: ['閱讀模擬', 'Reading simulation'],
  short: ['閱讀', 'Reading'],
  original: ['原始色彩', 'Original colors'],
  protanopia: ['紅色盲', 'Protanopia'],
  deuteranopia: ['綠色盲', 'Deuteranopia'],
  tritanopia: ['藍色盲', 'Tritanopia'],
  grayscale: ['灰階', 'Grayscale'],
  spacing: ['文字間距測試', 'Text spacing test'],
  spacing_short: ['間距', 'Spacing'],
  spacing_on: ['套用文字間距測試', 'Apply text spacing test'],
  spacing_off: ['還原文字間距', 'Restore text spacing'],
  clipping: ['檢查文字裁切', 'Review clipped text'],
  pause_animations: ['暫停 CSS 動畫', 'Pause CSS animations'],
  resume_animations: ['繼續播放 CSS 動畫', 'Resume CSS animations'],
  animations_paused: ['CSS 動畫已暫停', 'CSS animations paused'],
  motion_short: ['已暫停', 'Paused'],
} as const

export function createPreviewColorVision(
  iframe: HTMLIFrameElement,
  {
    trigger,
    beforeOpen,
    locateClipping,
    editClipping,
  }: {
    trigger: HTMLButtonElement
    beforeOpen?: () => void
    locateClipping?(target: Element): boolean
    editClipping?: {
      canEdit(target: Element): boolean
      open(target: Element, cause: ClippingCause): boolean
    }
  },
  i18n?: I18n,
  reflow?: (update: () => void) => void,
) {
  const doc = iframe.ownerDocument
  const filterId = `sigil-vision-${createId()}`
  const svgNamespace = 'http://www.w3.org/2000/svg'
  let filters: SVGSVGElement | undefined
  let selected: ColorVision = 'original'
  let displayed: ColorVision = 'original'
  let spacing = false
  let spacingStyle: HTMLStyleElement | undefined
  let animationsPaused = false
  let animationStyle: HTMLStyleElement | undefined
  let clippingDialog: ReturnType<typeof openPreviewTextClippingDialog> | undefined
  let clippingOptions = defaultClippingOptions
  let clippingTarget: Element | undefined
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
    const colorActive = selected !== 'original'
    trigger.textContent = t(
      animationsPaused
        ? 'motion_short'
        : spacing
          ? 'spacing_short'
          : colorActive
            ? selected
            : 'short',
    )
    trigger.title = [
      t('title'),
      colorActive && t(selected),
      spacing && t('spacing'),
      animationsPaused && t('animations_paused'),
    ]
      .filter(Boolean)
      .join(' · ')
    trigger.setAttribute('aria-label', trigger.title)
    trigger.toggleAttribute('data-active', colorActive || spacing || animationsPaused)
  }

  function refreshAnimations(): void {
    const head = animationsPaused ? iframe.contentDocument?.head : null
    if (head && animationStyle?.parentNode === head) return
    animationStyle?.remove()
    animationStyle = undefined
    if (!head) return
    animationStyle = head.ownerDocument.createElement('style')
    animationStyle.dataset.sigilPreviewAnimationPause = ''
    animationStyle.textContent = pauseAnimations
    head.prepend(animationStyle)
  }

  function refreshFrame() {
    refreshSpacing()
    refreshAnimations()
  }

  function refreshSpacing(): void {
    const head = spacing ? iframe.contentDocument?.head : null
    if (head && spacingStyle?.parentNode === head) return
    clearClippingReview()
    if (!spacing) clippingOptions = defaultClippingOptions
    spacingStyle?.remove()
    spacingStyle = undefined
    if (!head) return
    spacingStyle = head.ownerDocument.createElement('style')
    spacingStyle.dataset.sigilPreviewTextSpacing = ''
    spacingStyle.textContent = textSpacing
    head.prepend(spacingStyle)
  }

  function clearClippingReview(): void {
    clippingDialog?.close(false)
    clippingTarget?.removeAttribute('data-sigil-preview-clipping')
    clippingTarget = undefined
  }

  function withOriginalSpacing<T>(read: () => T): T | undefined {
    const source = iframe.contentDocument
    const sheet = spacingStyle?.sheet
    if (!source?.body || spacingStyle?.parentNode !== source.head || !sheet || sheet.disabled)
      return
    const root = source.scrollingElement
    const positions: { element: Element; left: number; top: number }[] = []
    function save(element: Element) {
      const left = element.scrollLeft
      const top = element.scrollTop
      if (left || top) positions.push({ element, left, top })
    }
    if (root) save(root)
    if (source.body !== root) save(source.body)
    for (const element of source.body.querySelectorAll('*')) save(element)

    sheet.disabled = true
    try {
      return read()
    } finally {
      sheet.disabled = false
      for (const { element, left, top } of positions) {
        if (element.scrollLeft !== left || element.scrollTop !== top)
          element.scrollTo({ left, top, behavior: 'instant' })
      }
    }
  }

  function reviewClipping(editedId?: string): void {
    if (!previewing || !spacing || !locateClipping || clippingDialog) return
    clippingDialog = openPreviewTextClippingDialog({
      frame: iframe,
      trigger,
      i18n,
      edit: editClipping,
      editedId,
      initial: clippingOptions,
      withOriginalSpacing,
      onClose: (settings) => {
        clippingOptions = settings
        clippingDialog = undefined
      },
      onLocate(target) {
        if (!locateClipping(target)) return false
        clearClippingReview()
        clippingTarget = target
        target.setAttribute('data-sigil-preview-clipping', '')
        return true
      },
    })
  }

  function toggleSpacing(): void {
    function update() {
      spacing = !spacing
      refreshSpacing()
      renderTrigger()
    }
    if (reflow) reflow(update)
    else update()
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
      items: [
        ...visionModes.map((mode) => ({
          id: mode,
          label: t(mode),
          current: mode === selected,
          run() {
            selected = mode
            show(mode)
            renderTrigger()
          },
        })),
        { separator: true },
        {
          id: 'text-spacing',
          label: t(spacing ? 'spacing_off' : 'spacing_on'),
          run: toggleSpacing,
        },
        ...(spacing && locateClipping
          ? [
              {
                id: 'text-clipping',
                label: t('clipping'),
                opensDialog: true,
                run: reviewClipping,
              },
            ]
          : []),
        {
          id: 'preview-animations',
          label: t(animationsPaused ? 'resume_animations' : 'pause_animations'),
          run() {
            animationsPaused = !animationsPaused
            refreshAnimations()
            renderTrigger()
          },
        },
      ],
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
      spacing = false
      animationsPaused = false
      closeMenu?.(false)
      show(selected)
      refreshFrame()
      renderTrigger()
    }
  }

  return {
    setPreviewing,
    refreshFrame,
    clearClippingReview,
    reviewClipping,
    read(): PreviewReadingSimulation {
      return { color: selected, spacing, animationsPaused, clipping: { ...clippingOptions } }
    },
    restore(state: PreviewReadingSimulation) {
      if (!previewing) return
      selected = state.color
      spacing = state.spacing
      animationsPaused = state.animationsPaused
      clippingOptions = state.clipping
      show(selected)
      refreshFrame()
      renderTrigger()
    },
    destroy() {
      setPreviewing(false)
      trigger.removeEventListener('click', open)
      unsubscribe()
      filters?.remove()
    },
  }
}
