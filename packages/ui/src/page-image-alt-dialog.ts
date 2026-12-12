import {
  createId,
  findNode,
  type AssetItem,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { subscribeLocale } from './i18n.js'
import { createPageImageAltPanel, type PageImageAltReviewResume } from './page-image-alt-panel.js'

export type { PageImageAltReviewResume } from './page-image-alt-panel.js'

export interface PageImageAltDialogOptions {
  mount: HTMLElement
  engine: Engine
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
  acceptsImageAttribute?: (name: 'src' | 'alt', value: string) => boolean
  initialFilter?: 'all' | 'missing'
  initialDevice?: ResponsiveDevice
  imageId?: string
  /** Review descriptions at the positions that use this exact authored image URL. */
  asset?: Pick<AssetItem, 'url' | 'name'>
  resume?: PageImageAltReviewResume
  trigger?: HTMLElement
  onReveal?: (id: string) => void
  onVisit?: (id: string, resume: PageImageAltReviewResume) => void
  onEditSource?: (id: string, source: ResponsiveDevice, resume: PageImageAltReviewResume) => void
  onClose?: (reason: 'done' | 'reveal' | 'dismiss') => void
}

const captions = {
  title: ['圖片替代文字', 'Image alternative text'],
  edit_description: ['編輯圖片描述', 'Edit image description'],
  asset_title: ['素材使用位置的描述', 'Descriptions for this asset'],
  asset_scope: [
    '每個位置的描述由該處的所有裝置圖源共用。',
    'The description at each location is shared by its sources on all devices.',
  ],
  done: ['完成', 'Done'],
  draft: ['還有未套用的圖片描述。要放棄草稿嗎？', 'Discard your unapplied image descriptions?'],
  keep: ['繼續編輯', 'Keep editing'],
  discard: ['放棄草稿', 'Discard drafts'],
} as const

const styles = `
.sigil-alt-dialog { box-sizing:border-box; inline-size:min(46rem,calc(100% - 24px)); max-inline-size:100%;
  max-block-size:calc(100dvh - 24px); margin:auto; padding:0; overflow:auto; overscroll-behavior:contain;
  border:1px solid var(--sigil-color-border-strong,#94a3b8); border-radius:12px; background:var(--sigil-color-surface,#fff);
  color:var(--sigil-color-text,#172033); box-shadow:0 14px 48px #0f172a40; font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif); }
.sigil-alt-dialog.sigil-theme-dark { color-scheme:dark; color:var(--sigil-color-text,#f1f5f9); background:var(--sigil-color-surface,#1e293b); }
.sigil-alt-dialog[data-single-image] {inline-size:min(30rem,calc(100% - 24px));}
.sigil-alt-dialog::backdrop { background:#0f172a70; }
.sigil-alt-dialog [hidden] { display:none; }
.sigil-alt-head { position:sticky; inset-block-start:0; z-index:1; display:flex; align-items:center; justify-content:space-between;
  gap:8px; padding:6px 16px; background:inherit; border-block-end:1px solid var(--sigil-color-border,#94a3b8); }
.sigil-alt-head h2 { margin:0; font-size:1.15rem; }
.sigil-alt-asset { display:grid; gap:3px; padding:10px 16px 0; overflow-wrap:anywhere; }
.sigil-alt-asset p { margin:0; color:var(--sigil-color-muted,#475569); }
.sigil-alt-dialog > .sigil-alt-panel { padding:12px 16px 16px; }
@media (max-width:540px) { .sigil-alt-dialog > .sigil-alt-panel { padding:8px; } }
.sigil-alt-head button,.sigil-alt-discard button { min-block-size:44px; padding:0 12px; border-radius:6px;
  font:inherit; color:inherit; background:transparent; border:1px solid var(--sigil-color-border-strong,#94a3b8); cursor:pointer; }
.sigil-alt-discard { padding:12px 16px; }
.sigil-alt-discard p { margin:0 0 12px; }
.sigil-alt-discard button + button { margin-inline-start:8px; }
.sigil-alt-dialog button:focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
`

/** Open a live, per-image review. The handle lets the host dismiss it when leaving edit mode. */
export function openPageImageAltDialog(options: PageImageAltDialogOptions): { close(): void } {
  const { mount, engine, i18n } = options
  const doc = mount.ownerDocument
  const trigger = options.trigger ?? (doc.activeElement as HTMLElement | null)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-alt-dialog'
  dialog.toggleAttribute('data-single-image', !!options.imageId)
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  dialog.setAttribute('aria-modal', 'true')
  dialog.setAttribute('role', 'dialog')
  const style = doc.createElement('style')
  style.textContent = styles
  const head = doc.createElement('div')
  head.className = 'sigil-alt-head'
  const title = doc.createElement('h2')
  title.id = 'sigil-alt-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  function button(handler: () => void) {
    const element = doc.createElement('button')
    element.type = 'button'
    element.addEventListener('click', handler)
    return element
  }
  const done = button(() => requestExit())
  head.append(title, done)
  const assetContext = doc.createElement('div')
  assetContext.className = 'sigil-alt-asset'
  const assetNote = doc.createElement('p')
  if (options.asset) {
    const assetName = doc.createElement('strong')
    assetName.textContent = options.asset.name ?? ''
    assetName.hidden = !assetName.textContent
    assetContext.append(assetName, assetNote)
  }
  const confirm = doc.createElement('div')
  confirm.className = 'sigil-alt-discard'
  confirm.hidden = true
  const message = doc.createElement('p')
  message.setAttribute('role', 'alert')
  const keep = button(resume)
  const discard = button(() => finish(pendingId ? 'reveal' : 'done', pendingId))
  confirm.append(message, keep, discard)
  const panel = createPageImageAltPanel(engine, {
    ownerDocument: doc,
    i18n,
    richText: options.richText,
    registry: options.registry,
    acceptsImageAttribute: options.acceptsImageAttribute,
    initialFilter: options.initialFilter,
    initialDevice: options.initialDevice,
    imageId: options.imageId,
    sourceUrl: options.asset?.url,
    resume: options.resume,
    onReveal: options.onReveal || options.onVisit ? (id) => requestExit(id) : undefined,
    onEditSource: options.onEditSource
      ? (id, source) => {
          if (!canVisit(id)) return
          const review = panel.snapshot()
          finish('reveal')
          options.onEditSource?.(id, source, review)
        }
      : undefined,
  })
  dialog.append(style, head)
  if (options.asset) dialog.append(assetContext)
  dialog.append(panel.el, confirm)
  mount.append(dialog)
  let closed = false
  let composing = false
  let pendingId: string | undefined
  let previous: HTMLElement | null = null
  function translate() {
    function t(key: keyof typeof captions) {
      const name = 'page_image_alt.' + key
      const value = i18n?.t(name)
      const locale =
        (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
      return value && value !== name ? value : captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0]
    }
    title.textContent = t(
      options.imageId ? 'edit_description' : options.asset ? 'asset_title' : 'title',
    )
    if (options.asset) assetNote.textContent = t('asset_scope')
    done.textContent = t('done')
    message.textContent = t('draft')
    keep.textContent = t('keep')
    discard.textContent = t('discard')
  }
  function resume() {
    pendingId = undefined
    confirm.hidden = true
    done.hidden = panel.el.hidden = false
    if (previous?.isConnected && !previous.closest('[hidden],[inert]')) previous.focus()
    else panel.focus()
  }
  function canVisit(id: string) {
    return (
      !closed &&
      !composing &&
      !mount.closest('[hidden],[inert]') &&
      !!findNode(engine.getTree(), id)
    )
  }
  function requestExit(id?: string) {
    if (id && options.onVisit) {
      if (!canVisit(id)) return
      const review = panel.snapshot()
      finish('reveal')
      options.onVisit(id, review)
      return
    }
    if (!panel.hasDraft()) {
      finish(id ? 'reveal' : 'done', id)
      return
    }
    previous = doc.activeElement as HTMLElement | null
    pendingId = id
    done.hidden = panel.el.hidden = true
    confirm.hidden = false
    keep.focus()
  }
  function finish(reason: 'done' | 'reveal' | 'dismiss', id?: string) {
    if (closed) return
    closed = true
    unsubscribe()
    panel.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose?.(reason)
    if (reason === 'reveal' && id && !mount.closest('[inert]') && findNode(engine.getTree(), id))
      options.onReveal?.(id)
  }
  dialog.addEventListener('compositionstart', () => {
    composing = true
  })
  dialog.addEventListener('compositionend', () => {
    composing = false
  })
  dialog.addEventListener('keydown', (event) => {
    if (composing || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (confirm.hidden) requestExit()
      else resume()
    } else if (event.key === 'Tab') {
      const stops = [
        ...dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
        ),
      ].filter((el) => el.tabIndex >= 0 && !el.closest('[hidden],[inert]'))
      const next =
        event.shiftKey && doc.activeElement === stops[0]
          ? stops.at(-1)
          : !event.shiftKey && doc.activeElement === stops.at(-1)
            ? stops[0]
            : undefined
      if (next) {
        event.preventDefault()
        next.focus()
      }
    }
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (composing) return
    if (confirm.hidden) requestExit()
    else resume()
  })
  dialog.addEventListener('close', () => finish('dismiss'))
  const unsubscribe = subscribeLocale(i18n, translate)
  translate()
  dialog.showModal()
  panel.focus(!!options.resume)
  return { close: () => finish('dismiss') }
}
