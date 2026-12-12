import {
  createId,
  findNode,
  linkRelForNewTab,
  renameHtmlAnchor,
  type ComponentNode,
  type Engine,
  type I18n,
  type PageLinkCatalog,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { canRemoveTextLink, removeTextLink } from './remove-text-link.js'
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
} from './page-link-targets.js'
import {
  buttonLinkUpdate,
  canLinkButton,
  editableButtonPath,
  isConvertedButton,
  restoreButtonUpdate,
  type ButtonLinkOptions,
} from './button-link.js'
import {
  addressFor,
  attribute,
  attributeKey,
  destination,
  linkKind,
  type LinkKind,
} from './link-destination.js'

export function isNativeLink(node: ComponentNode): boolean {
  return node.tagName?.toLowerCase() === 'a' && !node.shortcode
}

export function supportsLinkSettings(
  root: ComponentNode,
  node: ComponentNode,
  options?: ButtonLinkOptions,
): boolean {
  return isNativeLink(node) || canLinkButton(root, node, options)
}

export function createLinkFields(
  engine: Engine,
  link: ComponentNode,
  options?: {
    i18n?: I18n
    richText?: Pick<RichTextResolver, 'supports'>
    onRevealLinkTarget?: (visit: LinkTargetVisit) => void
    linkTargetViewport?: LinkTargetViewport
    linkPages?: PageLinkCatalog
    canvasFrame?: HTMLIFrameElement
  },
) {
  const i18n = options?.i18n
  const events = new AbortController()
  const { signal } = events
  const t = (key: string, fallback: string) => uiText(i18n, 'link.' + key, fallback)
  const el = document.createElement('div')
  el.className = 'sigil-link-fields'
  const kind = document.createElement('select')
  kind.dataset.linkKind = ''
  const section = document.createElement('select')
  const address = document.createElement('input')
  address.type = 'text'
  address.spellcheck = false
  const row = document.createElement('div')
  row.className = 'sigil-field-row'
  function button(className: string) {
    const control = document.createElement('button')
    control.type = 'button'
    control.className = className
    return control
  }
  const apply = button('sigil-btn sigil-link-apply')
  const remove = button('sigil-btn sigil-btn--ghost sigil-text-link-remove')
  const settingButton = !isNativeLink(link)
  const restoreButton = isConvertedButton(link)
  row.append(address, apply)

  function field(
    name: string,
    control: HTMLInputElement | HTMLSelectElement,
    content: HTMLElement,
  ) {
    const wrap = document.createElement('div')
    wrap.className = 'sigil-field sigil-link-' + name
    const label = document.createElement('label')
    label.className = 'sigil-field-label'
    control.id = 'sigil-link-' + createId()
    control.className = 'sigil-input'
    label.htmlFor = control.id
    wrap.append(label, content)
    el.append(wrap)
    return { wrap, label }
  }
  function status(name: string) {
    const message = document.createElement('p')
    message.className = 'sigil-muted sigil-link-' + name
    message.setAttribute('role', 'status')
    message.id = 'sigil-link-' + createId()
    return message
  }
  function option(value: string, text: string) {
    const item = document.createElement('option')
    item.value = value
    item.textContent = text
    return item
  }

  const kindField = field('kind', kind, kind)
  const buttonHint = settingButton ? document.createElement('p') : undefined
  if (buttonHint) {
    buttonHint.className = 'sigil-muted'
    kindField.wrap.prepend(buttonHint)
  }
  const sections = field('section', section, section)
  const sectionPicker = createLinkTargetPicker(section, {
    i18n,
    signal,
  })
  sections.wrap.prepend(sectionPicker.el)
  const notice = status('status')
  section.setAttribute('aria-describedby', notice.id)
  const url = field('address', address, row)
  const error = status('error')
  const availability = createLinkAvailabilityNotice(
    el.ownerDocument,
    engine,
    i18n,
    options?.richText,
  )
  const pagePicker =
    options?.linkPages &&
    createPageLinkAction(el.ownerDocument, options.linkPages, i18n, signal, (href) => {
      if (mode !== 'url' || !currentLink() || address.disabled) return
      address.value = href
      resetError()
      refreshApply()
      address.focus()
    })
  if (pagePicker) url.wrap.append(pagePicker)
  url.wrap.append(availability.el)
  address.setAttribute('aria-describedby', error.id + ' ' + availability.el.id)
  const tabLabel = document.createElement('label')
  tabLabel.className = 'sigil-link-new-tab'
  const newTab = document.createElement('input')
  newTab.type = 'checkbox'
  const tabText = document.createElement('span')
  tabLabel.append(newTab, tabText)
  const linkName = createLinkNameField(
    engine,
    () => {
      if (settingButton) return
      const node = currentLink()
      return node ? { node } : undefined
    },
    signal,
    i18n,
    options?.richText,
  )
  el.append(error, tabLabel, linkName.el, remove)

  let href = attribute(link, 'href') ?? ''
  let mode = linkKind(href)
  let available = collectPageLinkTargets(engine.getTree(), link.id, options?.richText)
  const drafts = new Map<LinkKind, string>()
  address.value = addressFor(mode, href)
  const replaceSame = createPageLinkBatchAction({
    owner: el,
    address,
    engine,
    selectionId: link.id,
    i18n,
    richText: options?.richText,
    canvasFrame: options?.canvasFrame,
    getDevice: options?.linkTargetViewport?.getDevice,
    readSource(root) {
      if (settingButton || mode !== 'url') return
      const source = findNode(root, link.id)
      if (source && isNativeLink(source)) return source
    },
  })
  if (replaceSame) url.wrap.insertBefore(replaceSame.el, availability.el)
  const sectionPreview =
    options?.canvasFrame &&
    createLinkSectionPreviewAction({
      mount: sections.wrap,
      engine,
      iframe: options.canvasFrame,
      i18n,
      signal,
      picker: sectionPicker,
      getDevice: options.linkTargetViewport?.getDevice,
      canChoose: () =>
        mode === 'url' && !address.disabled && !!currentLink() && !!available.targets.length,
      readTargets: () => ({
        available:
          available.root === engine.getTree()
            ? available
            : collectPageLinkTargets(engine.getTree(), link.id, options.richText),
        selected: section.value,
      }),
      choose: chooseSection,
    })
  const reveal = createLinkTargetReveal({
    engine,
    mount: sections.wrap,
    i18n,
    signal,
    viewport: options?.onRevealLinkTarget ? options.linkTargetViewport : undefined,
    kind: 'link',
    sourceId: link.id,
    query: sectionPicker.getQuery,
    reachableOnly: sectionPicker.reachableOnly,
    canReveal: () =>
      mode === 'url' && address.value.trim() === addressFor(mode, href) && !!currentLink(),
    onReveal: options?.onRevealLinkTarget,
  })
  sections.wrap.append(notice)
  function currentLink(): ComponentNode | undefined {
    if (signal.aborted || engine.getSelection() !== link.id) return
    const root = engine.getTree()
    const current = findNode(root, link.id)
    if (!current) return
    if (settingButton ? canLinkButton(root, current, options) : isNativeLink(current))
      return current
  }

  function focusRefreshedField(selector: string) {
    const panel = el.parentElement
    if (!panel) return
    const doc = panel.ownerDocument
    const previous = doc.activeElement
    doc.defaultView?.requestAnimationFrame(() => {
      const active = doc.activeElement
      if (
        engine.getSelection() !== link.id ||
        !panel.isConnected ||
        panel.closest('[hidden],[inert]') ||
        (active !== previous &&
          active !== doc.body &&
          active !== doc.documentElement &&
          !panel.contains(active))
      )
        return
      panel.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })
    })
  }

  function resetError(): void {
    error.hidden = true
    error.textContent = ''
    address.removeAttribute('aria-invalid')
  }
  function errorMessage(): string {
    if (mode === 'email') return t('invalid_email', '請輸入有效的電子郵件地址。')
    if (mode === 'tel') return t('invalid_phone', '請輸入有效的電話號碼。')
    return t('invalid', '請輸入有效的網址或選擇頁內區段。')
  }
  function refreshApply(): void {
    apply.disabled = address.disabled || address.value.trim() === addressFor(mode, href)
    availability.refresh(link.id, mode === 'url' ? address.value : '', href)
    reveal.refresh()
  }
  function sync(): void {
    const current = currentLink()
    kind.disabled = address.disabled = !current || !!current.locked
    tabLabel.hidden = settingButton || mode !== 'url'
    newTab.disabled = tabLabel.hidden || address.disabled
    newTab.checked = attribute(current, 'target')?.toLowerCase() === '_blank'
    kind.value = mode
    address.inputMode = mode
    replaceSame?.refresh()
    sections.wrap.hidden = mode !== 'url'
    if (pagePicker) {
      pagePicker.hidden = mode !== 'url'
      pagePicker.disabled = address.disabled
    }
    if (mode === 'email') url.label.textContent = t('email_address', '電子郵件地址')
    else if (mode === 'tel') url.label.textContent = t('phone_number', '電話號碼')
    else url.label.textContent = t('address', '連結網址')
    const fragment = resolveLinkFragment(href, available.hasTarget)
    const target = fragment && available.targets.find((node) => attribute(node, 'id') === fragment)
    sectionPicker.setSelection(target ? target.id : '', address.disabled || mode !== 'url')
    sectionPreview?.refresh()
    reveal.setTarget(target ? target.id : undefined)
    let message = ''
    if (fragment && !target) {
      const count = available.counts.get(fragment) ?? 0
      if (count > 1) message = t('duplicate_section', '這個錨點有多個區段使用，請重新選擇。')
      else if (available.hasTarget(fragment))
        message = t('unavailable_section', '這個目標無法在畫布定位。')
      else if (fragment.toLowerCase() !== 'top')
        message = t('missing_section', '找不到這個頁內區段，請重新選擇。')
    }
    notice.textContent = message
    notice.hidden = !message
    if (!error.hidden) error.textContent = errorMessage()
    refreshApply()
  }
  function refreshTargets(): void {
    sectionPicker.setTargets(engine.getTree(), available)
  }
  function refreshLocale(): void {
    if (buttonHint)
      buttonHint.textContent = t('button_hint', '設定目的地後，讀者可以點擊這個按鈕前往。')
    kindField.label.textContent = t('kind', '連結類型')
    kind.replaceChildren(
      option('url', t('web', '網址或頁內區段')),
      option('email', t('email', '電子郵件')),
      option('tel', t('phone', '電話')),
    )
    sections.label.textContent = t('section', '連到頁內區段')
    apply.textContent = t('apply', '套用')
    replaceSame?.refreshLocale()
    tabText.textContent = t('new_tab', '在新分頁開啟')
    remove.textContent = restoreButton
      ? t('restore_button', '移除連結並還原按鈕')
      : t('remove_text_link', '移除連結，保留文字')
    sectionPicker.refreshLocale()
    sync()
    linkName.refreshLocale()
  }
  function showSaved(saved: string): void {
    href = saved
    mode = linkKind(saved)
    drafts.clear()
    address.value = addressFor(mode, saved)
    resetError()
    sync()
  }
  kind.addEventListener(
    'change',
    () => {
      if (kind.disabled || !currentLink() || !['url', 'email', 'tel'].includes(kind.value)) return
      drafts.set(mode, address.value)
      mode = kind.value as LinkKind
      address.value = drafts.get(mode) ?? addressFor(mode, href)
      resetError()
      sync()
    },
    { signal },
  )
  function updateDestination(current: ComponentNode, next: string) {
    if (settingButton) {
      focusRefreshedField('.sigil-link-address input:enabled')
      engine.update(link.id, buttonLinkUpdate(current, next))
      return
    }
    const attributes: Record<string, string> = { [attributeKey(current, 'href')]: next }
    if (linkKind(next) !== 'url' && attribute(current, 'target')?.toLowerCase() === '_blank') {
      attributes[attributeKey(current, 'target')] = '_self'
    }
    engine.update(link.id, { attributes })
  }
  function saveAddress(): void {
    const current = currentLink()
    if (address.disabled || !current || current.locked) return
    const next = destination(mode, address.value)
    if (next === undefined) {
      error.textContent = errorMessage()
      error.hidden = false
      address.setAttribute('aria-invalid', 'true')
      address.focus()
      return
    }
    if (next === href) {
      showSaved(href)
      return
    }
    updateDestination(current, next)
  }
  address.addEventListener(
    'input',
    () => {
      resetError()
      refreshApply()
    },
    { signal },
  )
  address.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault()
        saveAddress()
      }
    },
    { signal },
  )
  apply.addEventListener('click', saveAddress, { signal })
  function chooseSection(targetId: string): boolean {
    const current = currentLink()
    if (mode !== 'url' || section.disabled || !current) {
      sync()
      return false
    }
    if (available.root !== engine.getTree()) {
      available = collectPageLinkTargets(engine.getTree(), link.id, options?.richText)
      refreshTargets()
    }
    const target = resolvePageLinkTarget(available, targetId)
    if (!target) {
      sync()
      return false
    }
    if (!target.assign && target.href === href) {
      showSaved(href)
      return true
    }
    engine.batch(() => {
      if (target.assign && !renameHtmlAnchor(engine, target.node.id, target.anchor).ok) {
        sync()
        return
      }
      if (target.href === href) showSaved(href)
      else {
        const active = currentLink()
        if (active) updateDestination(active, target.href)
      }
    })
    return (
      attribute(findNode(engine.getTree(), link.id) ?? undefined, 'href') === target.href &&
      attribute(findNode(engine.getTree(), targetId) ?? undefined, 'id') === target.anchor
    )
  }
  section.addEventListener('change', () => chooseSection(section.value), { signal })
  remove.addEventListener(
    'click',
    () => {
      if (remove.hidden) return
      const current = currentLink()
      if (!current) return
      if (restoreButton && isConvertedButton(current)) {
        if (!editableButtonPath(engine.getTree(), current, options ?? {})) return
        focusRefreshedField('[data-link-kind]:enabled')
        engine.update(link.id, restoreButtonUpdate(current))
        return
      }
      const panel = el.parentElement
      if (!removeTextLink(engine, link.id, options)) return
      if (!panel || engine.getSelection() !== link.id) return
      // Removing the link can replace the entire content panel, including the focused button.
      const input = panel.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        '.sigil-text-content',
      )
      if (!input || input.disabled) return
      const feedback = status('removed')
      input.closest('.sigil-field, label')?.after(feedback)
      feedback.textContent = t('text_link_removed', '已移除連結，文字已保留。')
      input.setAttribute('aria-describedby', feedback.id)
      input.focus()
      const dismiss = () => {
        feedback.remove()
        input.removeAttribute('aria-describedby')
        input.removeEventListener('blur', dismiss)
        input.removeEventListener('input', dismiss)
      }
      input.addEventListener('blur', dismiss)
      input.addEventListener('input', dismiss)
    },
    { signal },
  )
  newTab.addEventListener(
    'change',
    () => {
      const current = currentLink()
      if (newTab.disabled || !current || current.locked) return
      const target = newTab.checked ? '_blank' : '_self'
      const targetKey = attributeKey(current, 'target')
      const relKey = attributeKey(current, 'rel')
      const attributes: Record<string, string> = { [targetKey]: target }
      if (newTab.checked) {
        const rel = current.attributes?.[relKey] ?? ''
        const nextRel = linkRelForNewTab(rel)
        if (nextRel !== rel) attributes[relKey] = nextRel
      }
      if (current.attributes?.[targetKey] !== target || attributes[relKey] !== undefined)
        engine.update(link.id, { attributes })
    },
    { signal },
  )
  resetError()
  function refreshRemove() {
    const current = currentLink()
    remove.hidden = !(
      current &&
      (restoreButton
        ? isConvertedButton(current) && editableButtonPath(engine.getTree(), current, options ?? {})
        : canRemoveTextLink(engine, link.id, options))
    )
  }
  refreshRemove()
  refreshLocale()
  refreshTargets()
  const unsubscribe = engine.subscribe((event) => {
    if (signal.aborted || event.type !== 'patch') return
    refreshRemove()
    const patch = event.patch
    const changed =
      patch.type === 'update'
        ? [...Object.keys(patch.attrs ?? {}), ...(patch.removeAttributes ?? [])].map((key) =>
            key.toLowerCase(),
          )
        : []
    if (linkTargetsChanged(patch, link.id)) {
      available = collectPageLinkTargets(engine.getTree(), link.id, options?.richText)
      refreshTargets()
      sync()
    }
    if (patch.type === 'update' && patch.id === link.id) {
      if (changed.includes('href')) showSaved(attribute(currentLink(), 'href') ?? '')
      else if (changed.includes('target') || changed.includes('rel')) sync()
    }
    if (patch.type === 'update' && patch.id !== link.id && changed.includes('href'))
      replaceSame?.refresh()
    if (settingButton) sync()
    linkName.sync()
  })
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
