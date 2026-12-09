import { createId } from '@cluion/sigil-core'

interface DroppedReviewOptions {
  doc: Document
  signal: AbortSignal
  files: readonly File[]
  ignored: number
  text(key: string, zh: string, en: string): string
  canUpload(): boolean
  onConfirm(files: File[]): void
  onEmpty(): void
}

type Action = 'earlier' | 'later' | 'remove'

interface ReviewRow {
  file: File
  element: HTMLLIElement
  thumbnail: HTMLCanvasElement
  previewError: HTMLElement
  buttons: Record<Action, HTMLButtonElement>
}

const actions = ['earlier', 'later', 'remove'] as const
const controls = {
  earlier: ['↑', '往前移', 'Move earlier'],
  later: ['↓', '往後移', 'Move later'],
  remove: ['', '移除', 'Remove'],
} as const

export function createMediaDroppedReview(opts: DroppedReviewOptions) {
  const { doc, signal, text } = opts
  const element = doc.createElement('section')
  element.className = 'sigil-media-dropped-intake'
  const title = doc.createElement('h4')
  title.id = 'sigil-media-dropped-' + createId()
  element.setAttribute('aria-labelledby', title.id)
  const omitted = doc.createElement('p')
  omitted.hidden = !opts.ignored
  const empty = doc.createElement('p')
  const list = doc.createElement('ol')
  list.setAttribute('role', 'list')
  const announcement = doc.createElement('p')
  announcement.className = 'sigil-media-dropped-announcement'
  announcement.setAttribute('role', 'status')
  const upload = doc.createElement('button')
  upload.type = 'button'
  upload.className = 'sigil-btn sigil-btn--primary'
  element.append(title, omitted, empty, list, upload, announcement)

  const rows = opts.files.map(createRow)
  const byElement = new Map(rows.map((row) => [row.element, row]))
  const pending = new Set<ReviewRow>()
  let drawing = false
  let confirmed = false
  let library = true
  const observer =
    typeof IntersectionObserver === 'undefined'
      ? undefined
      : new IntersectionObserver(
          (entries) => {
            for (const { target, isIntersecting } of entries) {
              const row = byElement.get(target as HTMLLIElement)
              if (!row) continue
              if (isIntersecting) pending.add(row)
              else pending.delete(row)
            }
            void drawPending()
          },
          { root: list },
        )
  for (const row of rows) {
    list.append(row.element)
    if (observer) observer.observe(row.element)
    else pending.add(row)
  }
  if (!observer) void drawPending()
  signal.addEventListener('abort', clear, { once: true })

  function createRow(file: File): ReviewRow {
    const element = doc.createElement('li')
    const content = doc.createElement('div')
    content.className = 'sigil-media-dropped-row'
    const thumbnail = doc.createElement('canvas')
    thumbnail.width = 104
    thumbnail.height = 88
    thumbnail.setAttribute('aria-hidden', 'true')
    const details = doc.createElement('div')
    const name = doc.createElement('strong')
    name.textContent = file.name
    const previewError = doc.createElement('small')
    previewError.hidden = true
    details.append(name, previewError)
    const toolbar = doc.createElement('div')
    toolbar.className = 'sigil-media-dropped-actions'
    function button(action: Action) {
      const control = doc.createElement('button')
      control.type = 'button'
      control.dataset.droppedAction = action
      toolbar.append(control)
      return control
    }
    const buttons = { earlier: button('earlier'), later: button('later'), remove: button('remove') }
    content.append(thumbnail, details, toolbar)
    element.append(content)
    return { file, element, thumbnail, previewError, buttons }
  }

  async function drawPending() {
    if (drawing || signal.aborted || confirmed) return
    drawing = true
    for (const row of pending) {
      pending.delete(row)
      observer?.unobserve(row.element)
      let bitmap: ImageBitmap | undefined
      try {
        bitmap = await createImageBitmap(row.file)
        if (!byElement.has(row.element)) continue
        const { thumbnail } = row
        const context = thumbnail.getContext('2d')
        if (!context) {
          row.previewError.hidden = false
          continue
        }
        const scale = Math.min(thumbnail.width / bitmap.width, thumbnail.height / bitmap.height)
        const width = bitmap.width * scale
        const height = bitmap.height * scale
        context.drawImage(
          bitmap,
          (thumbnail.width - width) / 2,
          (thumbnail.height - height) / 2,
          width,
          height,
        )
      } catch {
        if (byElement.has(row.element)) row.previewError.hidden = false
      } finally {
        bitmap?.close()
      }
    }
    drawing = false
  }

  function sync() {
    element.hidden = !library || confirmed
    empty.hidden = rows.length > 0
    list.hidden = upload.hidden = !rows.length
    upload.disabled = !opts.canUpload()
    rows.forEach(({ buttons }, index) => {
      buttons.earlier.hidden = buttons.later.hidden = rows.length < 2
      buttons.earlier.disabled = index === 0
      buttons.later.disabled = index === rows.length - 1
    })
  }

  function clear() {
    observer?.disconnect()
    pending.clear()
    byElement.clear()
    rows.length = 0
    list.replaceChildren()
  }

  list.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>(
        'button[data-dropped-action]',
      )
      const li = button?.closest('li')
      const row = li && byElement.get(li)
      if (!row || !button || button.disabled) return
      const index = rows.indexOf(row)
      const action = button.dataset.droppedAction as Action
      if (action === 'remove') {
        rows.splice(index, 1)
        byElement.delete(row.element)
        observer?.unobserve(row.element)
        pending.delete(row)
        row.element.remove()
        sync()
        const next = rows[index] ?? rows[index - 1]
        if (next) next.buttons.remove.focus()
        else opts.onEmpty()
        announcement.textContent = text(
          'drop_removed',
          '已移除「{name}」。',
          'Removed “{name}”.',
        ).replace('{name}', () => row.file.name)
        return
      }
      const earlier = action === 'earlier'
      const nextIndex = index + (earlier ? -1 : 1)
      const other = rows[nextIndex]
      if (!other) return
      rows[index] = other
      rows[nextIndex] = row
      if (earlier) other.element.before(row.element)
      else other.element.after(row.element)
      sync()
      ;(button.disabled ? row.buttons[earlier ? 'later' : 'earlier'] : button).focus()
      announcement.textContent = text(
        'drop_moved',
        '已將「{name}」移至第 {position} 張。',
        'Moved “{name}” to position {position}.',
      )
        .replace('{position}', String(nextIndex + 1))
        .replace('{name}', () => row.file.name)
    },
    { signal },
  )
  upload.addEventListener(
    'click',
    () => {
      if (!opts.canUpload() || !rows.length) return
      const files = rows.map((row) => row.file)
      confirmed = true
      clear()
      sync()
      opts.onConfirm(files)
    },
    { signal },
  )

  return {
    element,
    upload,
    refresh(visible: boolean) {
      library = visible
      sync()
      title.textContent = text('dropped_files', '待上傳的圖片', 'Images to upload')
      upload.textContent = text('upload_dropped', '上傳所列圖片', 'Upload listed images')
      empty.textContent = text(
        'drop_empty',
        '已移除所有待上傳的圖片。',
        'All pending images removed.',
      )
      omitted.textContent = text(
        'dropped_ignored',
        '已略過 {count} 個非圖片檔案。',
        '{count} non-image files skipped.',
      ).replace('{count}', String(opts.ignored))
      for (const row of rows) {
        row.previewError.textContent = text(
          'drop_preview_error',
          '無法顯示預覽',
          'Preview unavailable',
        )
        for (const action of actions) {
          const [symbol, zh, en] = controls[action]
          const label = text('drop_' + action, zh, en)
          const control = row.buttons[action]
          control.textContent = symbol || label
          control.setAttribute('aria-label', label + ' · ' + row.file.name)
          control.title = label
        }
      }
    },
  }
}
