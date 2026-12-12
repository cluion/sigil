import { readPageIcon, readPageIconDimensions } from '@cluion/sigil-core'

const inputLimit = 1024 * 1024
const dimensionLimit = 1024
const iconSize = 32

export function createPageIconField(
  doc: Document,
  id: string,
  initial: string | undefined,
  refresh: () => void,
) {
  const el = doc.createElement('div')
  el.className = 'sigil-page-metadata-field'
  const caption = doc.createElement('span')
  caption.id = id + '-caption'
  caption.className = 'sigil-page-icon-caption'
  const actions = doc.createElement('div')
  actions.className = 'sigil-page-icon-actions'
  const label = doc.createElement('label')
  label.id = id + '-choose'
  label.htmlFor = id
  const input = doc.createElement('input')
  input.id = id
  input.type = 'file'
  input.className = 'sigil-page-icon-file'
  input.accept = 'image/png,.png'
  input.setAttribute('aria-labelledby', caption.id + ' ' + label.id)
  const hint = doc.createElement('small')
  hint.id = id + '-hint'
  hint.setAttribute('aria-live', 'polite')
  input.setAttribute('aria-describedby', hint.id)
  const clear = doc.createElement('button')
  clear.type = 'button'
  clear.className = 'sigil-page-icon-clear'
  actions.append(input, label, clear)
  el.append(caption, actions, hint)

  const preview = doc.createElement('canvas')
  preview.width = iconSize
  preview.height = iconSize
  preview.className = 'sigil-page-icon-preview'
  preview.setAttribute('aria-hidden', 'true')
  preview.hidden = true
  let icon = initial
  let issue: 'iconReading' | 'iconInvalid' | undefined
  let generation = 0
  function update() {
    preview.hidden = !icon
    clear.hidden = !icon && !issue
    input.setAttribute('aria-invalid', String(issue === 'iconInvalid'))
    refresh()
  }
  function draw(bitmap: ImageBitmap) {
    const context = preview.getContext('2d')
    if (!context) throw new Error('Canvas unavailable')
    const scale = iconSize / Math.max(bitmap.width, bitmap.height)
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    context.clearRect(0, 0, iconSize, iconSize)
    context.drawImage(bitmap, (iconSize - width) >> 1, (iconSize - height) >> 1, width, height)
  }
  async function previewExisting(bytes: Uint8Array<ArrayBuffer>) {
    try {
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      try {
        if (generation === 0) {
          draw(bitmap)
          preview.hidden = false
        }
      } finally {
        bitmap.close()
      }
    } catch {
      if (generation === 0) preview.hidden = true
    }
  }
  const saved = readPageIcon(initial)
  if (saved) void previewExisting(saved)
  clear.hidden = !initial

  async function choose(file: File) {
    const request = ++generation
    issue = 'iconReading'
    update()
    try {
      if (file.size > inputLimit) throw new Error('PNG input exceeds size limit')
      const bytes = new Uint8Array(await file.arrayBuffer())
      const size = readPageIconDimensions(bytes)
      if (!size || Math.max(size.width, size.height) > dimensionLimit)
        throw new Error('Invalid PNG dimensions')
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      try {
        if (request !== generation) return
        draw(bitmap)
        const next = preview.toDataURL('image/png')
        if (!readPageIcon(next)) throw new Error('Could not encode PNG icon')
        icon = next
        issue = undefined
      } finally {
        bitmap.close()
      }
    } catch {
      if (request === generation) issue = 'iconInvalid'
    } finally {
      if (request === generation) update()
    }
  }
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    input.value = ''
    if (file) void choose(file)
  })
  clear.addEventListener('click', () => {
    generation++
    if (!issue) icon = undefined
    issue = undefined
    update()
    input.focus()
  })
  return {
    el,
    preview,
    get value() {
      return icon
    },
    get issue() {
      return issue
    },
    translate(
      text: (
        key:
          | 'icon'
          | 'iconHint'
          | 'iconChoose'
          | 'iconClear'
          | 'iconCancel'
          | 'iconReading'
          | 'iconInvalid',
      ) => string,
    ) {
      caption.textContent = text('icon')
      label.textContent = text('iconChoose')
      const detail = text(issue ?? 'iconHint')
      if (hint.textContent !== detail) hint.textContent = detail
      clear.textContent = text(issue ? 'iconCancel' : 'iconClear')
    },
    destroy() {
      generation++
    },
  }
}
