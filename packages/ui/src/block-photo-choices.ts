import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import type { prepareBlockPhotoReuse } from './block-photo-reuse.js'
import { uiText } from './i18n.js'
import { galleryImageFilename } from './page-images.js'

type Photos = NonNullable<ReturnType<typeof prepareBlockPhotoReuse>>

const labels = {
  title: ['沿用原區塊圖片', 'Reuse original photos'],
  count: ['已配對 {count} 張', '{count} matched'],
  target: ['範本圖片', 'Template photo'],
  source: ['原區塊圖片', 'Original photo'],
  keep: ['保留範本圖片', 'Keep template photo'],
  photo: ['圖片', 'Photo'],
  matched: ['已配對', 'Matched'],
} as const

export function createBlockPhotoChoices(
  doc: Document,
  i18n: I18n | undefined,
  options: {
    signal: AbortSignal
    canChange(): boolean
    onTarget(id: string): void
    onChange(control: HTMLSelectElement): void
  },
) {
  const element = doc.createElement('details')
  element.className = 'sigil-block-preview-links sigil-block-preview-photos'
  element.hidden = true
  const title = doc.createElement('summary')
  const controls = doc.createElement('div')
  function createField() {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const select = doc.createElement('select')
    const wrap = doc.createElement('span')
    wrap.className = 'sigil-block-preview-link-select'
    wrap.append(select)
    label.append(caption, wrap)
    controls.append(label)
    return { caption, select }
  }
  const target = createField()
  const source = createField()
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  controls.append(status)
  element.append(title, controls)

  let photos: Photos | undefined
  let choices: Map<string, string> | undefined
  let targetOptions: HTMLOptionElement[] = []
  let sourceOptions: HTMLOptionElement[] = []
  let keepOption: HTMLOptionElement
  function option(id: string) {
    const entry = doc.createElement('option')
    entry.value = id
    return entry
  }
  function text(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'blocks.preview_photo_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function describe(photo: Photos['targets'][number], index: number) {
    const filename = galleryImageFilename(photo.src)
    const name = (photo.alt?.trim() || photo.name?.trim() || filename || text('photo')).slice(0, 96)
    return index + 1 + ' · ' + name + (filename && filename !== name ? ' · ' + filename : '')
  }
  function refresh() {
    const draft = choices
    if (!photos || !draft) return
    title.textContent = text('title')
    target.caption.textContent = text('target')
    source.caption.textContent = text('source')
    keepOption.textContent = text('keep')
    photos.targets.forEach((photo, index) => {
      const label = describe(photo, index)
      targetOptions[index]!.textContent = draft.has(photo.id)
        ? label + ' · ' + text('matched')
        : label
    })
    photos.sources.forEach((photo, index) => {
      sourceOptions[index]!.textContent = describe(photo, index)
    })
    source.select.value = draft.get(target.select.value) ?? ''
    const count = text('count').replace('{count}', String(draft.size))
    if (status.textContent !== count) status.textContent = count
  }
  target.select.addEventListener(
    'change',
    () => {
      if (!options.canChange()) return
      refresh()
      options.onTarget(target.select.value)
    },
    { signal: options.signal },
  )
  source.select.addEventListener(
    'change',
    () => {
      if (!photos || !choices || !options.canChange()) return
      const id = target.select.value
      const value = source.select.value
      if (!photos.targets.some((photo) => photo.id === id)) return
      if (!value) choices.delete(id)
      else if (photos.sources.some((photo) => photo.id === value)) choices.set(id, value)
      else return
      refresh()
      options.onChange(source.select)
    },
    { signal: options.signal },
  )

  return {
    element,
    targetId: () => target.select.value,
    load(next: Photos | undefined, draft: Map<string, string>) {
      const previous = choices === draft ? target.select.value : ''
      photos = next?.single ? undefined : next
      choices = draft
      if (!photos) return
      keepOption = option('')
      targetOptions = photos.targets.map(({ id }) => option(id))
      sourceOptions = photos.sources.map(({ id }) => option(id))
      target.select.replaceChildren(...targetOptions)
      source.select.replaceChildren(keepOption, ...sourceOptions)
      if (photos.targets.some(({ id }) => id === previous)) target.select.value = previous
      refresh()
    },
    render(allowed: boolean): boolean {
      const shown = allowed && !!photos
      element.hidden = !shown
      if (shown) refresh()
      return shown
    },
  }
}
