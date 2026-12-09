import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

export type DragFeedbackPlacement = 'before' | 'after' | 'inside' | 'invalid' | 'outside'
type DragSurface = 'canvas' | 'layers' | 'both'

const words = {
  before: ['放在「{name}」之前', 'Before {name}'],
  after: ['放在「{name}」之後', 'After {name}'],
  inside: ['放入「{name}」', 'Inside {name}'],
  invalid: ['無法放在這裡', 'Cannot drop here'],
  outside: ['拖到畫布選擇位置', 'Drag over the canvas to place it'],
  outside_layers: ['拖到圖層樹選擇位置', 'Drag over the Layers panel to place it'],
  outside_both: ['拖到畫布或圖層樹放置', 'Drop on the canvas or in Layers'],
  block: ['區塊', 'Block'],
  copy: ['複製「{name}」', 'Copy {name}'],
} as const

const styles = `
.sigil-drag-feedback {position:fixed;z-index:2147483647;inset:0 auto auto 0;box-sizing:border-box;display:grid;
  align-content:center;gap:2px;padding:6px 9px 7px 11px;border:1px solid var(--sigil-drag-border);
  border-inline-start:3px solid var(--sigil-drag-accent);border-radius:8px;pointer-events:none;user-select:none;
  background:var(--sigil-drag-surface);color:var(--sigil-drag-text);text-align:start;
  box-shadow:0 8px 22px #0f172a40;font:600 13px/1.35 var(--sigil-drag-font);}
.sigil-drag-feedback[data-placement=invalid] {border-inline-start-color:var(--sigil-drag-danger);}
.sigil-drag-feedback :is(strong,span) {display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sigil-drag-feedback span {color:var(--sigil-drag-muted);font-size:12px;font-weight:500;}
.sigil-drag-feedback[data-placement=invalid] span {color:var(--sigil-drag-danger);}
`

const width = 222
const height = 54
const safeInset = 6

export function dragBatchName(doc: Document, i18n: I18n | undefined, count: number): string {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const fallback = /^en(?:-|$)/i.test(locale) ? '{count} components' : '{count} 個元件'
  return uiText(i18n, 'layers.batch_count', fallback).replace('{count}', String(count))
}

export function createDragFeedback(
  anchor: HTMLElement,
  i18n?: I18n,
  surface: DragSurface = 'canvas',
  copying = false,
) {
  const doc = anchor.ownerDocument
  const win = doc.defaultView!
  let root: HTMLElement | undefined
  let source: HTMLElement | undefined
  let caption: HTMLElement | undefined
  let style: HTMLStyleElement | undefined
  let inlineCursor: string | undefined
  let ownedCursor: string | undefined

  function t(key: keyof typeof words, name: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'drag_feedback.' + key,
      words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace('{name}', () => name)
  }

  function create() {
    const theme = win.getComputedStyle(anchor)
    const dark = !!anchor.closest('.sigil-theme-dark')
    root = doc.createElement('div')
    root.className = 'sigil-drag-feedback'
    root.setAttribute('aria-hidden', 'true')
    root.dir = theme.direction || doc.dir || 'ltr'
    root.style.height = `${height}px`
    const colors = {
      surface: ['surface', dark ? '#1e293b' : '#fff'],
      text: ['text', dark ? '#f8fafc' : '#172033'],
      border: ['border-strong', dark ? '#64748b' : '#a7b7cd'],
      muted: ['muted', dark ? '#cbd5e1' : '#475569'],
      accent: ['accent', dark ? '#a5b4fc' : '#4f46e5'],
      danger: ['danger', dark ? '#fda4af' : '#b42318'],
    }
    for (const [key, [token, fallback]] of Object.entries(colors)) {
      root.style.setProperty(
        '--sigil-drag-' + key,
        theme.getPropertyValue('--sigil-color-' + token).trim() || fallback!,
      )
    }
    root.style.setProperty(
      '--sigil-drag-font',
      theme.getPropertyValue('--sigil-font-sans').trim() || 'system-ui,sans-serif',
    )
    style = doc.createElement('style')
    style.textContent = styles
    source = doc.createElement('strong')
    caption = doc.createElement('span')
    root.append(source, caption)
    doc.body.append(style, root)
  }

  return {
    setCopying(value: boolean) {
      copying = value
    },
    cursor(next: string) {
      const body = doc.body
      inlineCursor ??= body.style.cursor
      if (body.style.cursor !== next) body.style.cursor = next
      ownedCursor = next
    },
    show(
      point: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
      label: string,
      placement: DragFeedbackPlacement,
      name = '',
      outsideSurface = surface,
    ) {
      if (!root) create()
      const block = label || t('block', '')
      const title = copying ? t('copy', block) : block
      const message = t(
        placement === 'outside' && outsideSurface !== 'canvas'
          ? `outside_${outsideSurface}`
          : placement,
        name,
      )
      if (source!.textContent !== title) source!.textContent = title
      if (caption!.textContent !== message) caption!.textContent = message
      root!.dataset.placement = placement
      const viewport = win.visualViewport
      const left = viewport?.offsetLeft ?? 0
      const top = viewport?.offsetTop ?? 0
      const right = left + (viewport?.width ?? win.innerWidth)
      const bottom = top + (viewport?.height ?? win.innerHeight)
      const cardWidth = Math.max(0, Math.min(width, right - left - 2 * safeInset))
      const touch = point.pointerType === 'touch'
      const x =
        point.clientX + 16 + cardWidth <= right - safeInset
          ? point.clientX + 16
          : point.clientX - cardWidth - 12
      const below = point.clientY + 16
      const above = point.clientY - height - (touch ? 24 : 12)
      const y =
        (touch && above >= top + safeInset) || below + height > bottom - safeInset ? above : below
      const px = Math.max(left + safeInset, Math.min(x, right - cardWidth - safeInset))
      const py = Math.max(top + safeInset, Math.min(y, bottom - height - safeInset))
      root!.style.width = `${cardWidth}px`
      root!.style.transform = `translate3d(${px}px,${py}px,0)`
    },
    clear() {
      root?.remove()
      style?.remove()
      if (ownedCursor && doc.body.style.cursor === ownedCursor)
        doc.body.style.cursor = inlineCursor ?? ''
    },
  }
}
