import type { ComponentNode } from '@cluion/sigil-core'
import { attribute } from './link-destination.js'
import { galleryImageFilename } from './page-images.js'
import { normalizeSearchText, searchExcerpt } from './search-excerpt.js'

export const albumPhotoPickerLabels = {
  photo: ['照片', 'Photo'],
  choose_photo: ['選擇照片', 'Choose a photo'],
  search_photos: ['搜尋照片', 'Find photos'],
  end_photo_search: ['完成搜尋', 'Done searching'],
  matching_photo: ['相符照片', 'Matching photo'],
  visit_photo: ['查看照片', 'Show photo'],
  photo_search_hint: ['圖說、替代文字、檔名或序號', 'Caption, alt text, filename, or number'],
  photo_search_count: ['找到 {count} 張照片', 'Matching photos: {count}'],
  photo_search_empty: [
    '找不到相符照片。可試試圖說、替代文字、檔名或序號。',
    'No matching photos. Try a caption, alt text, filename, or photo number.',
  ],
} as const

export interface AlbumLayoutPhoto {
  image: ComponentNode
  index: number
  lines: readonly string[]
}

export function albumLayoutPhotoName(image: ComponentNode): string {
  return (
    attribute(image, 'alt')?.trim() || image.name || galleryImageFilename(attribute(image, 'src'))
  )
}

export function createAlbumLayoutPhotoPicker({
  doc,
  id,
  photos,
  initialId,
  canSearch,
  signal,
  t,
  onSelect,
  onSearch,
}: {
  doc: Document
  id: string
  photos: readonly AlbumLayoutPhoto[]
  initialId: string
  canSearch: boolean
  signal: AbortSignal
  t: (key: keyof typeof albumPhotoPickerLabels) => string
  onSelect: (photo: AlbumLayoutPhoto) => void
  onSearch: () => void
}) {
  const el = doc.createElement('div')
  el.className = 'sigil-album-photo-picker'
  const searchFields = doc.createElement('div')
  searchFields.className = 'sigil-album-photo-search'
  searchFields.id = id + '-search'
  searchFields.hidden = true
  const searchLabel = doc.createElement('label')
  const searchTitle = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.spellcheck = false
  search.setAttribute('aria-controls', id)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const closeSearch = doc.createElement('button')
  closeSearch.type = 'button'
  searchLabel.append(searchTitle, search)
  searchFields.append(searchLabel, closeSearch, status)
  const photoLabel = doc.createElement('label')
  const photoTitle = doc.createElement('span')
  const choice = doc.createElement('select')
  choice.id = id
  const placeholder = doc.createElement('option')
  placeholder.value = ''
  placeholder.disabled = true
  photoLabel.append(photoTitle, choice)
  const toggle = doc.createElement('button')
  toggle.type = 'button'
  toggle.hidden = !canSearch
  toggle.setAttribute('aria-controls', searchFields.id)
  const visit = doc.createElement('button')
  visit.type = 'button'
  el.append(searchFields, photoLabel, toggle, visit)

  const entries = photos.map((photo) => {
    const { image } = photo
    const name = albumLayoutPhotoName(image)
    const option = doc.createElement('option')
    option.value = image.id
    return { photo, name, option, keywords: photo.lines.map(normalizeSearchText) }
  })
  const byId = new Map(entries.map((entry) => [entry.photo.image.id, entry]))
  let selected = byId.get(initialId) ?? entries[0]
  let matches = entries
  let composing = false

  function render() {
    const searching = !searchFields.hidden
    const query = searching ? normalizeSearchText(search.value) : ''
    const terms = query ? query.split(' ') : []
    const number = /^#?(\d+)$/.exec(query)?.[1]
    const numberOnly = number !== undefined && query.startsWith('#')
    const candidate = searching ? byId.get(choice.value) : selected
    matches = !query
      ? entries
      : entries.filter(
          ({ photo, keywords }) =>
            (number !== undefined && photo.index + 1 === Number(number)) ||
            (!numberOnly &&
              terms.every((term) => keywords.some((keyword) => keyword.includes(term)))),
        )
    const options = doc.createDocumentFragment()
    for (const { photo, option, name, keywords } of matches) {
      const detailIndex = keywords.findIndex((keyword) =>
        terms.some((term) => keyword.includes(term)),
      )
      const detail = photo.lines[detailIndex]
      const context = detail && detail !== name ? searchExcerpt(detail, terms) : ''
      option.textContent = `${photo.index + 1}. ${name || t('photo')}${context ? ` · ${context}` : ''}`
      options.append(option)
    }
    options.append(placeholder)
    choice.replaceChildren(options)
    choice.value =
      candidate && matches.includes(candidate)
        ? candidate.photo.image.id
        : searching
          ? (matches[0]?.photo.image.id ?? '')
          : ''
    choice.disabled = !matches.length
    const message = !query
      ? ''
      : matches.length
        ? t('photo_search_count').replace('{count}', String(matches.length))
        : t('photo_search_empty')
    if (status.textContent !== message) status.textContent = message
    status.hidden = !message
    photoTitle.textContent = t(searching ? 'matching_photo' : 'photo')
    toggle.hidden = searching || !canSearch
    toggle.setAttribute('aria-expanded', String(searching))
    visit.hidden = !searching
    visit.disabled = !choice.value
  }
  function setSearch(open: boolean) {
    searchFields.hidden = !open
    render()
    if (open) {
      search.focus({ preventScroll: true })
      search.select()
    }
  }
  function pick(entry?: (typeof entries)[number]) {
    if (!entry) return
    const searching = !searchFields.hidden
    selected = entry
    if (searching) setSearch(false)
    onSelect(entry.photo)
    if (searching) choice.focus({ preventScroll: true })
  }
  function endSearch() {
    setSearch(false)
    toggle.focus({ preventScroll: true })
  }
  toggle.addEventListener(
    'click',
    () => {
      onSearch()
      setSearch(true)
    },
    { signal },
  )
  closeSearch.addEventListener('click', endSearch, { signal })
  visit.addEventListener('click', () => pick(byId.get(choice.value)), { signal })
  choice.addEventListener(
    'change',
    () => {
      if (searchFields.hidden) pick(byId.get(choice.value))
      else visit.disabled = !choice.value
    },
    { signal },
  )
  search.addEventListener(
    'input',
    () => {
      if (!composing) render()
    },
    { signal },
  )
  search.addEventListener(
    'compositionstart',
    () => {
      composing = true
    },
    { signal },
  )
  search.addEventListener(
    'compositionend',
    () => {
      composing = false
      if (!searchFields.hidden) render()
    },
    { signal },
  )
  el.addEventListener(
    'keydown',
    (event) => {
      if (searchFields.hidden) return
      if (event.key === 'Escape') {
        event.stopPropagation()
        if (composing || event.isComposing || event.keyCode === 229) return
        event.preventDefault()
        endSearch()
        return
      }
      if (composing || event.isComposing || event.keyCode === 229 || event.target !== search) return
      if (event.key === 'Enter' && search.value.trim()) {
        event.preventDefault()
        pick(matches[0])
      } else if (event.key === 'ArrowDown' && matches.length) {
        event.preventDefault()
        choice.focus()
      }
    },
    { signal },
  )

  function translate() {
    searchTitle.textContent = t('search_photos')
    search.placeholder = t('photo_search_hint')
    placeholder.textContent = t('choose_photo')
    toggle.textContent = t('search_photos')
    closeSearch.textContent = t('end_photo_search')
    visit.textContent = t('visit_photo')
    render()
  }
  translate()
  return {
    el,
    translate,
    get selected() {
      return selected?.photo
    },
    select(imageId?: string) {
      const next = imageId === undefined ? undefined : byId.get(imageId)
      if (next === selected && searchFields.hidden) return
      selected = next
      setSearch(false)
    },
    focus: () => choice.focus({ preventScroll: true }),
  }
}
