import {
  createId,
  findNode,
  renameHtmlAnchor,
  type ComponentNode,
  type Engine,
  type I18n,
  type PageLinkCatalog,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { readImageLink, removeImageLink, setImageLink, type ImageLinkState } from './image-link.js'
import { attribute, destination, linkKind } from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'
import { createLinkSectionPreviewAction, createLinkTargetPicker } from './link-target-picker.js'
import type { LinkTargetVisit } from './link-target-visit.js'
import { createLinkTargetReveal, type LinkTargetViewport } from './link-target-reveal.js'
import { createLinkNameField } from './link-name-field.js'
import { createLinkAvailabilityNotice } from './link-availability-notice.js'
import { createPageLinkAction } from './page-link-picker.js'
import { createPageLinkBatchAction } from './page-link-batch-action.js'
import {
  collectPageLinkTargets,
  linkTargetsChanged,
  resolvePageLinkTarget,
  type PageLinkTargets,
} from './page-link-targets.js'

export function createImageLinkField(
  engine: Engine,
  image: ComponentNode,
  i18n?: I18n,
  richText?: Pick<RichTextResolver, 'supports'>,
  navigation?: {
    onRevealLinkTarget?: (visit: LinkTargetVisit) => void
    linkTargetViewport?: LinkTargetViewport
    linkPages?: PageLinkCatalog
    canvasFrame?: HTMLIFrameElement
  },
) {
  const options = { richText }
  const events = new AbortController()
  const { signal } = events
  const el = document.createElement('div')
  el.className = 'sigil-image-link-field sigil-link-fields'
  const address = document.createElement('input')
  address.type = 'text'
  address.inputMode = 'url'
  address.autocapitalize = 'none'
  address.enterKeyHint = 'go'
  address.spellcheck = false
  address.dataset.imageLinkAddress = ''
  const section = document.createElement('select')
  section.dataset.imageLinkSection = ''
  function field(control: HTMLInputElement | HTMLSelectElement) {
    const wrap = document.createElement('div')
    wrap.className = 'sigil-field'
    const label = document.createElement('label')
    label.className = 'sigil-field-label'
    control.id = 'sigil-image-link-' + createId()
    control.className = 'sigil-input'
    label.htmlFor = control.id
    wrap.append(label)
    el.append(wrap)
    return { wrap, label }
  }
  const url = field(address)
  const row = document.createElement('div')
  row.className = 'sigil-field-row'
  const apply = document.createElement('button')
  apply.type = 'button'
  apply.className = 'sigil-btn'
  apply.dataset.imageLinkApply = ''
  row.append(address, apply)
  const shared = document.createElement('p')
  shared.className = 'sigil-muted sigil-link-status'
  shared.id = address.id + '-shared'
  const error = document.createElement('p')
  error.id = address.id + '-error'
  error.className = 'sigil-muted sigil-link-error'
  error.setAttribute('role', 'status')
  const availability = createLinkAvailabilityNotice(el.ownerDocument, engine, i18n, richText)
  const pagePicker =
    navigation?.linkPages &&
    createPageLinkAction(el.ownerDocument, navigation.linkPages, i18n, signal, (href) => {
      if (!current()?.canEdit) return
      address.value = href
      showError(false)
      refreshApply()
      address.focus()
    })
  url.wrap.append(row)
  if (pagePicker) url.wrap.append(pagePicker)
  const replaceSame = createPageLinkBatchAction({
    owner: el,
    address,
    engine,
    selectionId: image.id,
    i18n,
    richText,
    canvasFrame: navigation?.canvasFrame,
    getDevice: navigation?.linkTargetViewport?.getDevice,
    readSource(root) {
      const state = readImageLink(root, image.id, options)
      const link = state?.canEdit ? state.link : null
      if (link && linkKind(attribute(link, 'href') ?? '') === 'url') return link
    },
  })
  if (replaceSame) url.wrap.append(replaceSame.el)
  url.wrap.append(shared, error, availability.el)
  const sections = field(section)
  const sectionPicker = createLinkTargetPicker(section, {
    i18n,
    signal,
    hideInvalid: true,
  })
  sections.wrap.prepend(sectionPicker.el)
  sections.wrap.append(section)
  const tabLabel = document.createElement('label')
  tabLabel.className = 'sigil-link-new-tab'
  const newTab = document.createElement('input')
  newTab.type = 'checkbox'
  newTab.dataset.imageLinkNewTab = ''
  const tabCaption = document.createElement('span')
  tabLabel.append(newTab, tabCaption)
  const remove = document.createElement('button')
  remove.type = 'button'
  remove.className = 'sigil-btn sigil-btn--ghost sigil-image-link-remove'
  remove.dataset.imageLinkRemove = ''
  function nameTarget(state: ImageLinkState | null) {
    if (!state?.link) return
    return {
      node: state.link,
      editable: state.canEdit,
      shared: state.shared,
      imageAlt: state.shared
        ? undefined
        : () => attribute(findNode(engine.getTree(), image.id) ?? undefined, 'alt'),
    }
  }
  const linkName = createLinkNameField(engine, () => nameTarget(current()), signal, i18n, richText)
  el.append(tabLabel, linkName.el, remove)

  let href = ''
  let linkId: string | undefined
  let available: PageLinkTargets | undefined
  let invalid = false
  const t = (key: string, fallback: string) => uiText(i18n, key, fallback)
  const sectionPreview =
    navigation?.canvasFrame &&
    createLinkSectionPreviewAction({
      mount: sections.wrap,
      engine,
      iframe: navigation.canvasFrame,
      i18n,
      signal,
      picker: sectionPicker,
      getDevice: navigation.linkTargetViewport?.getDevice,
      canChoose: () => !!current()?.canEdit && !!available?.targets.length,
      readTargets: () => ({
        available:
          available?.root === engine.getTree()
            ? available
            : collectPageLinkTargets(engine.getTree(), image.id, richText, linkId ?? image.id),
        selected: section.value,
        exclude: linkId,
      }),
      choose: chooseSection,
    })
  const reveal = createLinkTargetReveal({
    engine,
    mount: sections.wrap,
    i18n,
    signal,
    viewport: navigation?.onRevealLinkTarget ? navigation.linkTargetViewport : undefined,
    sourceId: image.id,
    kind: 'image',
    query: sectionPicker.getQuery,
    reachableOnly: sectionPicker.reachableOnly,
    canReveal: () => address.value.trim() === href && !!current()?.canEdit,
    onReveal: navigation?.onRevealLinkTarget,
  })
  function current() {
    if (signal.aborted || engine.getSelection() !== image.id) return null
    return readImageLink(engine.getTree(), image.id, options)
  }
  function showError(show: boolean) {
    invalid = show
    error.hidden = !show
    error.textContent = show ? t('link.invalid', '請輸入有效的網址或選擇頁內區段。') : ''
    if (show) address.setAttribute('aria-invalid', 'true')
    else address.removeAttribute('aria-invalid')
  }
  function refreshApply() {
    const draft = address.value.trim()
    apply.disabled = address.disabled || !draft || draft === href
    newTab.disabled = tabLabel.hidden || address.disabled || draft !== href
    availability.refresh(linkId ?? image.id, draft, href)
    reveal.refresh()
  }
  function refreshTargets() {
    const root = engine.getTree()
    available = collectPageLinkTargets(root, image.id, richText, linkId ?? image.id)
    sections.wrap.hidden = !sectionPicker.setTargets(root, available, linkId)
    sectionPreview?.refresh()
  }
  function sync(targetsChanged = false, discardDraft = false) {
    if (signal.aborted) return
    const state = current()
    el.hidden = !state
    sectionPreview?.refresh()
    address.disabled = !state?.canEdit
    replaceSame?.refresh()
    if (pagePicker) pagePicker.disabled = address.disabled
    remove.hidden = remove.disabled = !state?.canRemove
    shared.hidden = !state?.shared
    const link = state?.link ?? undefined
    const nextHref = attribute(link, 'href') ?? ''
    tabLabel.hidden = !/^(?:https?:\/\/|\/)/i.test(nextHref) || !destination('url', nextHref)
    newTab.checked = attribute(link, 'target')?.toLowerCase() === '_blank'
    address.setAttribute(
      'aria-describedby',
      [!shared.hidden && shared.id, error.id, availability.el.id].filter(Boolean).join(' '),
    )
    linkName.sync(nameTarget(state) ?? null)
    if (!state) {
      sectionPicker.setSelection('', true)
      refreshApply()
      return
    }
    const nextId = state.link?.id
    const linkChanged = nextId !== linkId
    if (discardDraft || !state.canEdit || linkChanged || nextHref !== href) {
      href = nextHref
      linkId = nextId
      address.value = href
      showError(false)
    }
    if (!available || targetsChanged || linkChanged) refreshTargets()
    const anchor = resolveLinkFragment(href, available!.hasTarget)
    const target = anchor && available!.targets.find((node) => attribute(node, 'id') === anchor)
    sectionPicker.setSelection(target ? target.id : '', !state.canEdit)
    reveal.setTarget(
      navigation?.onRevealLinkTarget && target && target.id !== linkId ? target.id : undefined,
    )
    refreshApply()
  }
  function refreshLocale() {
    url.label.textContent = t('image.link', '圖片連結')
    apply.textContent = t('link.apply', '套用')
    replaceSame?.refreshLocale()
    sections.label.textContent = t('link.section', '連到頁內區段')
    tabCaption.textContent = t('link.new_tab', '在新分頁開啟')
    remove.textContent = t('image.remove_link', '移除圖片連結')
    shared.textContent = t('image.shared_link', '變更這個網址也會套用至同一連結內的其他內容。')
    showError(invalid)
    sectionPicker.refreshLocale()
    sync()
    linkName.refreshLocale()
  }
  function submit() {
    if (!current()?.canEdit || !address.value.trim()) return
    const normalized = destination('url', address.value)
    if (!normalized || !setImageLink(engine, image.id, normalized, undefined, options)) {
      showError(true)
      address.focus()
      return
    }
    sync(false, true)
  }
  address.addEventListener(
    'input',
    () => {
      showError(false)
      refreshApply()
    },
    { signal },
  )
  address.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Enter') {
        event.preventDefault()
        submit()
      } else if (event.key === 'Escape' && (invalid || address.value !== href)) {
        event.preventDefault()
        event.stopPropagation()
        sync(false, true)
      }
    },
    { signal },
  )
  apply.addEventListener('click', submit, { signal })
  newTab.addEventListener(
    'change',
    () => {
      if (newTab.disabled || !current()?.canEdit) return
      setImageLink(engine, image.id, href, newTab.checked, options)
      sync()
    },
    { signal },
  )
  remove.addEventListener(
    'click',
    () => {
      if (current()?.canRemove && removeImageLink(engine, image.id, options)) {
        sync(true, true)
        if (el.isConnected) address.focus()
      }
    },
    { signal },
  )
  function chooseSection(targetId: string): boolean {
    const currentState = current()
    if (!currentState?.canEdit || !available) return false
    if (available.root !== engine.getTree()) refreshTargets()
    const target = resolvePageLinkTarget(available, targetId)
    let applied = false
    if (target && target.node.id !== linkId) {
      engine.batch(() => {
        if (target.assign && !renameHtmlAnchor(engine, target.node.id, target.anchor).ok) return
        applied = setImageLink(engine, image.id, target.href, undefined, options)
      })
    }
    sync(false, true)
    return applied
  }
  section.addEventListener('change', () => chooseSection(section.value), { signal })
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'history') return
    if (event.type !== 'patch' || event.patch.type !== 'update') {
      sync(true, event.type === 'tree' || event.type === 'selection')
      return
    }
    sync(linkTargetsChanged(event.patch, image.id))
  })
  refreshLocale()
  return {
    el,
    refreshLocale,
    destroy() {
      replaceSame?.destroy()
      events.abort()
      unsubscribe()
    },
  }
}
