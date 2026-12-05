import { createId, type AssetItem, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { galleryImageFilename } from './page-images.js'

export interface MediaAlbumPhoto {
  item: AssetItem
  alt: string
  caption: string
}

interface AlbumOptions {
  doc: Document
  i18n?: I18n
  destination?: {
    el: HTMLElement
    hasChanged(): boolean
    confirmChange(): boolean
  }
  acceptsImageAttribute?(name: 'src' | 'alt', value: string): boolean
  acceptsCaption?(text: string): boolean
  isAvailable?(item: AssetItem): boolean
  submitLabel?(): string | undefined
  onBack(): void
  onChange(): void
  onSubmit(photos: readonly MediaAlbumPhoto[]): boolean | string | void
}

const words = {
  title: ['編排相簿', 'Arrange album'],
  review_additions: ['檢查新增照片', 'Review new photos'],
  back: ['繼續選圖', 'Choose photos'],
  submit: ['插入相簿', 'Insert album'],
  add_photos: ['加入相簿', 'Add photos'],
  count: ['{n} 張照片', '{n} photos'],
  one: ['1 張照片', '1 photo'],
  alt: ['替代文字', 'Alt text'],
  caption: ['圖說', 'Caption'],
  up: ['往前移', 'Move earlier'],
  down: ['往後移', 'Move later'],
  remove: ['移除', 'Remove'],
  empty: ['尚無照片。按「繼續選圖」加入照片。', 'Choose photos to add to this album.'],
  changed: [
    '這張素材已更新，請移除並重新選擇。',
    'This file has changed. Remove it and choose the updated photo.',
  ],
  moved: ['{name} 已移至第 {n} 張。', '{name} moved to position {n}.'],
  invalidAlt: ['這段替代文字無法儲存。請修改後再試。', 'Edit this alt text and try again.'],
  invalidCaption: ['這段圖說無法儲存。請修改後再試。', 'Edit this caption and try again.'],
  invalidSource: [
    '這張照片的網址無法儲存。請移除並重選照片。',
    'Remove this photo and choose another. Its URL cannot be saved.',
  ],
  rejected: [
    '目前無法插入相簿。照片與文字仍保留在這裡。',
    'Could not insert the album. Your photos and text are still here.',
  ],
  rejected_additions: [
    '目前無法加入照片。選取的照片與文字仍保留在這裡。',
    'Could not add the photos. Your photos and text are still here.',
  ],
  review_position: ['核對新的插入位置', 'Review updated position'],
  position_updated: [
    '已更新插入位置。核對後按「加入相簿」。',
    'Position updated. Check it above, then choose Add photos.',
  ],
} as const

const css = `
.sigil-media-album {display:grid;grid-template-rows:auto minmax(0,1fr) auto auto;gap:8px;min-width:0;max-height:calc(100dvh - 72px);color:var(--media-ink);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-media-album [hidden],.sigil-media-album[hidden] {display:none;}
.sigil-media-album header,.sigil-media-album footer,.sigil-album-actions {display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
.sigil-media-album header,.sigil-media-album footer {justify-content:space-between;}
.sigil-media-album h3,.sigil-media-album p {margin:0;}
.sigil-media-album h3 {font-size:1.125rem;color:var(--media-ink);}
.sigil-media-album ol {display:grid;align-content:start;gap:8px;overflow:auto;overscroll-behavior:contain;list-style:none;margin:0;padding:2px;scroll-padding:3px;}
.sigil-media-album li {display:grid;align-items:center;gap:8px;grid-template-columns:72px minmax(0,1fr) auto;padding:10px;border:1px solid var(--media-edge);border-radius:8px;background:var(--media-paper);}
.sigil-media-album li img {width:100%;height:60px;object-fit:cover;border-radius:4px;background:var(--media-fill);}
.sigil-album-title,.sigil-album-fields,.sigil-media-album label {display:grid;gap:3px;min-width:0;}
.sigil-album-title {overflow-wrap:anywhere;}
.sigil-album-filename,.sigil-media-album footer span {color:var(--media-muted);}
.sigil-album-fields {grid-column:1/-1;grid-template-columns:1fr 1fr;gap:6px 12px;}
.sigil-media-album label {font-size:.875rem;color:var(--media-muted);}
.sigil-media-album input,.sigil-media-album button {box-sizing:border-box;min-width:0;min-height:44px;border-radius:6px;border:1px solid var(--media-edge);background:var(--media-paper);color:var(--media-ink);font:inherit;padding:5px 9px;}
.sigil-media-album input {width:100%;}
.sigil-media-album button {min-width:44px;cursor:pointer;}
.sigil-media-album button:disabled {opacity:.45;cursor:default;}
.sigil-media-album [data-album-action=submit] {color:#fff;background:var(--media-accent);border-color:transparent;font-weight:650;}
.sigil-theme-dark .sigil-media-album [data-album-action=submit] {color:#101827;}
.sigil-media-album [data-album-action=up],.sigil-media-album [data-album-action=down] {font-size:1.15rem;}
.sigil-media-album :is(button,input):focus-visible {outline:2px solid var(--media-accent);outline-offset:-2px;}
.sigil-media-album [aria-invalid=true] {border-color:var(--sigil-color-danger,#b42318);}
.sigil-album-announce {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);}
@media(max-width:520px) {
  .sigil-media-album li {grid-template-columns:66px minmax(0,1fr);}
  .sigil-album-actions {grid-column:1/-1;}
  .sigil-album-fields {grid-template-columns:minmax(0,1fr);}
  .sigil-media-album input {font-size:16px;}
}
`

type Draft = MediaAlbumPhoto & { row?: ReturnType<typeof buildRow> }
function buildRow(doc: Document, photo: MediaAlbumPhoto) {
  const el = doc.createElement('li')
  el.dataset.albumRow = ''
  const img = doc.createElement('img')
  img.loading = 'lazy'
  img.alt = ''
  img.src = photo.item.thumbUrl ?? photo.item.url
  const title = doc.createElement('div')
  title.className = 'sigil-album-title'
  const name = doc.createElement('strong')
  const file = doc.createElement('small')
  file.className = 'sigil-album-filename'
  const filename = galleryImageFilename(photo.item.url)
  file.textContent = filename
  file.hidden = !photo.item.name || !filename || filename === photo.item.name
  title.append(name, file)
  const actions = doc.createElement('div')
  actions.className = 'sigil-album-actions'
  const buttons = (['up', 'down', 'remove'] as const).map((key) => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.albumAction = key
    actions.append(button)
    return button
  })
  const fields = doc.createElement('div')
  fields.className = 'sigil-album-fields'
  function field(key: 'alt' | 'caption') {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = 'text'
    input.dataset.albumField = key
    input.value = photo[key]
    label.append(caption, input)
    fields.append(label)
    return { caption, input }
  }
  const alt = field('alt'),
    caption = field('caption')
  el.append(img, title, actions, fields)
  return { el, name, alt, caption, up: buttons[0]!, down: buttons[1]!, remove: buttons[2]! }
}

export function createMediaAlbum(opts: AlbumOptions) {
  const { doc } = opts
  const events = new AbortController()
  const { signal } = events
  const ordered: Draft[] = []
  const selected = new Map<string, Draft>()
  const rowDraft = new WeakMap<Element, Draft>()
  let revision = 0
  let destroyed = false
  let submitting = false
  let issue: 'changed' | 'invalidSource' | 'invalidAlt' | 'invalidCaption' | 'rejected' | undefined
  let hostMessage: string | undefined
  let invalid: HTMLElement | undefined
  let positionUpdated = false
  function t(key: keyof typeof words) {
    if (key === 'rejected' && opts.destination) key = 'rejected_additions'
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(opts.i18n, 'media.album.' + key, words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  const el = doc.createElement('section')
  el.className = 'sigil-media-album'
  el.dataset.mediaAlbumReview = ''
  el.hidden = true
  const style = doc.createElement('style')
  style.textContent = css
  const head = doc.createElement('header')
  const title = doc.createElement('h3')
  title.id = 'sigil-album-title-' + createId()
  el.setAttribute('aria-labelledby', title.id)
  function action(key: 'back' | 'submit') {
    const b = doc.createElement('button')
    b.type = 'button'
    b.dataset.albumAction = key
    return b
  }
  const back = action('back'),
    submit = action('submit')
  head.append(title, back)
  const list = doc.createElement('ol')
  const empty = doc.createElement('p')
  const feedback = doc.createElement('p')
  feedback.id = title.id + '-error'
  feedback.setAttribute('role', 'alert')
  const messages = doc.createElement('div')
  messages.hidden = true
  const reviewPosition = doc.createElement('button')
  reviewPosition.type = 'button'
  reviewPosition.dataset.albumAction = 'review-position'
  reviewPosition.hidden = true
  messages.append(feedback, reviewPosition)
  const announce = doc.createElement('span')
  announce.className = 'sigil-album-announce'
  announce.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  const count = doc.createElement('span')
  footer.append(count, submit)
  el.append(style, head, list, empty, messages, footer, announce)

  function refreshLocale() {
    if (el.hidden || destroyed) return
    title.textContent = t(opts.destination ? 'review_additions' : 'title')
    back.textContent = t('back')
    submit.textContent = opts.submitLabel?.() ?? t(opts.destination ? 'add_photos' : 'submit')
    submit.disabled = !ordered.length
    count.textContent = (ordered.length === 1 ? t('one') : t('count')).replace(
      '{n}',
      String(ordered.length),
    )
    list.hidden = !ordered.length
    empty.hidden = !!ordered.length
    empty.textContent = t('empty')
    reviewPosition.textContent = t('review_position')
    feedback.textContent = positionUpdated
      ? t('position_updated')
      : (hostMessage ?? (issue ? t(issue) : ''))
    ordered.forEach((photo, i) => {
      const row = photo.row
      if (!row) return
      const name =
        i + 1 + '. ' + (photo.item.name || galleryImageFilename(photo.item.url) || photo.item.id)
      row.name.textContent = name
      for (const key of ['up', 'down', 'remove'] as const) {
        const button = row[key]
        button.textContent = key === 'up' ? '↑' : key === 'down' ? '↓' : t('remove')
        button.setAttribute('aria-label', t(key) + ' · ' + name)
        button.title = t(key)
      }
      row.up.disabled = i === 0
      row.down.disabled = i === ordered.length - 1
      for (const key of ['alt', 'caption'] as const) {
        row[key].caption.textContent = t(key)
        row[key].input.setAttribute('aria-label', t(key) + ' · ' + name)
      }
    })
  }
  function clearError() {
    if (positionUpdated) submit.removeAttribute('aria-describedby')
    invalid?.removeAttribute('aria-invalid')
    invalid?.removeAttribute('aria-describedby')
    invalid = undefined
    issue = undefined
    hostMessage = undefined
    feedback.textContent = ''
    feedback.setAttribute('role', 'alert')
    reviewPosition.hidden = true
    messages.hidden = true
    positionUpdated = false
  }
  function showError(key: NonNullable<typeof issue>, control: HTMLElement, message?: string) {
    clearError()
    issue = key
    hostMessage = message?.trim() || undefined
    invalid = control
    control.setAttribute('aria-describedby', feedback.id)
    if (key === 'invalidAlt' || key === 'invalidCaption')
      control.setAttribute('aria-invalid', 'true')
    messages.hidden = false
    feedback.textContent = hostMessage ?? t(key)
    if (key === 'rejected' && opts.destination) {
      try {
        reviewPosition.hidden = !opts.destination.hasChanged()
      } catch {
        reviewPosition.hidden = true
      }
    }
    control.focus()
  }
  reviewPosition.addEventListener(
    'click',
    () => {
      if (!active() || submitting || issue !== 'rejected' || reviewPosition.hidden) return
      const start = revision
      let updated: boolean
      try {
        updated = !!opts.destination?.confirmChange()
      } catch {
        updated = false
      }
      if (!active() || revision !== start || issue !== 'rejected') return
      if (!updated) {
        showError('rejected', submit, hostMessage)
        return
      }
      clearError()
      positionUpdated = true
      messages.hidden = false
      feedback.setAttribute('role', 'status')
      feedback.textContent = t('position_updated')
      submit.setAttribute('aria-describedby', opts.destination!.el.id + ' ' + feedback.id)
      submit.focus({ preventScroll: true })
    },
    { signal },
  )
  function render() {
    if (!el.hidden) {
      let next = list.firstElementChild
      for (const draft of ordered) {
        const row = (draft.row ??= buildRow(doc, draft))
        rowDraft.set(row.el, draft)
        if (row.el !== next) list.insertBefore(row.el, next)
        next = row.el.nextElementSibling
      }
    }
    refreshLocale()
  }
  function remove(draft: Draft) {
    selected.delete(draft.item.url)
    ordered.splice(ordered.indexOf(draft), 1)
    draft.row?.el.remove()
  }
  function changed() {
    revision++
    clearError()
    render()
    opts.onChange()
  }
  function append(item: AssetItem, alt = '') {
    const draft = { item: { ...item }, alt, caption: '' }
    selected.set(item.url, draft)
    ordered.push(draft)
  }
  const active = () => !destroyed && !el.hidden
  list.addEventListener(
    'input',
    (event) => {
      const input = event.target
      if (!active() || !(input instanceof HTMLInputElement)) return
      const row = input.closest('[data-album-row]')
      const draft = row && rowDraft.get(row)
      const key = input.dataset.albumField
      if (!draft || (key !== 'alt' && key !== 'caption')) return
      draft[key] = input.value
      revision++
      if (invalid === input || issue === 'rejected') clearError()
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const button = event.target instanceof Element ? event.target.closest('button') : null
      const row = button?.closest('[data-album-row]')
      const draft = row && rowDraft.get(row)
      if (!active() || !draft || !button || button.disabled) return
      const i = ordered.indexOf(draft)
      const key = button.dataset.albumAction
      if (key === 'remove') {
        remove(draft)
        changed()
        if (active()) (ordered[Math.min(i, ordered.length - 1)]?.row?.remove ?? back).focus()
      } else if (key === 'up' || key === 'down') {
        const target = i + (key === 'up' ? -1 : 1)
        if (target < 0 || target >= ordered.length) return
        ordered.splice(i, 1)
        ordered.splice(target, 0, draft)
        changed()
        if (active()) {
          const opposite = key === 'up' ? 'down' : 'up'
          ;(button.disabled ? draft.row![opposite] : button).focus()
          announce.textContent = t('moved')
            .replace('{name}', draft.item.name || draft.item.id)
            .replace('{n}', String(target + 1))
        }
      }
    },
    { signal },
  )
  back.addEventListener(
    'click',
    () => {
      if (active()) opts.onBack()
    },
    { signal },
  )
  submit.addEventListener(
    'click',
    () => {
      if (!active() || submitting || !ordered.length) return
      const start = revision
      submitting = true
      clearError()
      try {
        for (const draft of ordered) {
          const { item, alt, caption } = draft
          const available = opts.isAvailable?.(item)
          if (!active() || start !== revision) return
          if (available === false) {
            showError('changed', draft.row!.remove)
            return
          }
          for (const key of ['src', 'alt', 'caption'] as const) {
            const accepted =
              key === 'caption'
                ? opts.acceptsCaption?.(caption)
                : opts.acceptsImageAttribute?.(key, key === 'alt' ? alt : item.url)
            if (!active() || start !== revision) return
            if (accepted === false) {
              if (key === 'src') showError('invalidSource', draft.row!.remove)
              else showError(key === 'alt' ? 'invalidAlt' : 'invalidCaption', draft.row![key].input)
              return
            }
          }
        }
        const photos = ordered.map(({ item, alt, caption }) => ({
          item: { ...item },
          alt,
          caption,
        }))
        const result = opts.onSubmit(photos)
        if (active() && (result === false || typeof result === 'string'))
          showError('rejected', submit, typeof result === 'string' ? result : undefined)
      } catch {
        if (active()) showError('rejected', submit)
      } finally {
        submitting = false
      }
    },
    { signal },
  )
  return {
    el,
    add(items: readonly AssetItem[]) {
      if (destroyed) return
      const before = ordered.length
      for (const item of items) {
        if (!selected.has(item.url)) append(item)
      }
      if (ordered.length !== before) changed()
    },
    toggle(item: AssetItem, initialAlt = '') {
      if (destroyed) return
      const draft = selected.get(item.url)
      if (draft) remove(draft)
      else append(item, initialAlt)
      changed()
    },
    has: (item: AssetItem) => selected.has(item.url),
    size: () => ordered.length,
    show() {
      if (destroyed) return
      if (opts.destination) head.append(opts.destination.el)
      el.hidden = false
      render()
      back.focus({ preventScroll: true })
    },
    hide() {
      revision++
      clearError()
      el.hidden = true
    },
    refreshLocale,
    destroy() {
      destroyed = true
      events.abort()
      selected.clear()
      ordered.length = 0
      list.replaceChildren()
      el.remove()
    },
  }
}
