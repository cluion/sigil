import {
  createId,
  findComponentPath,
  isLinkDestination,
  linkRelForNewTab,
  updateNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type PageLinkCatalog,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { documentTag } from './component-path.js'
import { formSettingsStyles } from './form-settings-styles.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { createLinkTargetPicker } from './link-target-picker.js'
import { createPageLinkBatchAction, type PageLinkChoice } from './page-link-batch-picker.js'
import { createPageLinkAction } from './page-link-picker.js'
import { collectPageLinkTargets, resolvePageLinkTarget } from './page-link-targets.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'

const copy = {
  title: ['導覽選單設定', 'Navigation menu settings'],
  name: ['導覽名稱', 'Navigation name'],
  layout: ['排列方式', 'Layout'],
  horizontal: ['橫向排列', 'Horizontal'],
  vertical: ['直向排列', 'Vertical'],
  items: ['編輯連結', 'Edit a link'],
  label: ['連結文字', 'Link text'],
  url: ['連結網址', 'Link address'],
  section: ['連到頁內區段', 'Link to a page section'],
  tab: ['在新分頁開啟', 'Open in a new tab'],
  add: ['新增連結', 'Add link'],
  remove: ['刪除連結', 'Remove link'],
  up: ['上移', 'Move up'],
  down: ['下移', 'Move down'],
  newLink: ['新連結', 'New link'],
  incomplete: ['待完成', 'Incomplete'],
  locked: ['請先解鎖導覽選單與連結。', 'Unlock the navigation menu and its links.'],
  invalidName: ['請填寫導覽名稱。', 'Enter a navigation name.'],
  invalidLink: [
    '請為每個連結填寫文字與有效網址。',
    'Enter text and a valid address for every link.',
  ],
  sectionChanged: [
    '頁內區段已變更，請重新選擇目的地。',
    'A page section changed. Choose its destination again.',
  ],
  stale: [
    '導覽選單已變更，請關閉後重新開啟。',
    'The navigation menu changed. Close and reopen these settings.',
  ],
  failed: ['無法套用導覽設定，請再試一次。', 'Could not apply the navigation settings. Try again.'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用導覽設定', 'Apply navigation settings'],
} as const

const styles =
  formSettingsStyles +
  `
.sigil-navigation-settings[open] { display:flex; flex-direction:column; gap:8px; overflow:hidden; }
.sigil-navigation-settings form {
  min-block-size:0; overflow:auto; overscroll-behavior:contain; padding:3px;
}
.sigil-navigation-settings :is(h2,footer,[role=status]) { flex:none; }
.sigil-navigation-settings .sigil-navigation-actions {
  display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px;
}
.sigil-navigation-settings .sigil-navigation-links {
  border-block:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1)); padding-block:10px;
}
.sigil-navigation-settings [data-navigation-destinations]:not([hidden]) { display:grid; gap:8px; }
.sigil-navigation-settings button { touch-action:manipulation; }
`

type CopyKey = keyof typeof copy
type Text = (key: CopyKey) => string
type Options = { i18n?: I18n; linkPages?: PageLinkCatalog }
type Item = {
  row: ComponentNode
  link: ComponentNode
  text: string
  href: string
  newTab: boolean
  sectionId?: string
}
const invalidText = /[\p{Cc}\p{Cs}]/u

function nativeTag(node: ComponentNode | undefined) {
  if (!node || node.shortcode || node.type === 'shortcode' || node.type === 'rich-text') return ''
  return documentTag(node)
}

function readMenu(engine: Engine, selectedId: string) {
  const path = findComponentPath(engine.getTree(), selectedId)
  const index = path.findIndex(
    (node) => nativeTag(node) === 'nav' && attribute(node, 'data-sigil-navigation') === 'v1',
  )
  const nav = path[index]
  const ul = nav?.children?.[0]
  if (
    !nav ||
    nav.content ||
    nav.children?.length !== 1 ||
    !ul ||
    nativeTag(ul) !== 'ul' ||
    ul.content ||
    !ul.children?.length
  )
    return
  const items: Item[] = []
  for (const row of ul.children) {
    const link = row.children?.[0]
    if (
      nativeTag(row) !== 'li' ||
      row.content ||
      row.children?.length !== 1 ||
      !link ||
      nativeTag(link) !== 'a' ||
      link.children?.length
    )
      return
    items.push({
      row,
      link,
      text: link.content ?? '',
      href: attribute(link, 'href') ?? '',
      newTab: attribute(link, 'target')?.toLowerCase() === '_blank',
    })
  }
  const locked =
    path.slice(0, index + 1).some((node) => node.locked) ||
    !!ul.locked ||
    items.some(({ row, link }) => row.locked || link.locked)
  return {
    nav,
    ul,
    items,
    locked,
    name: attribute(nav, 'aria-label') ?? '',
    layout: ul.style?.['flex-direction'] === 'column' ? 'vertical' : 'horizontal',
  }
}

export function createNavigationSettingsButton(
  engine: Engine,
  node: ComponentNode,
  container: HTMLElement,
  options?: Options,
) {
  if (!['nav', 'ul', 'li', 'a'].includes(nativeTag(node))) return
  const initial = readMenu(engine, node.id)
  if (!initial) return
  const menuId = initial.nav.id
  const doc = container.ownerDocument
  const mount = container.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
  const trigger = doc.createElement('button')
  trigger.type = 'button'
  trigger.className = 'sigil-btn'
  trigger.dataset.navigationSettingsFor = menuId
  trigger.setAttribute('aria-haspopup', 'dialog')
  activatePreviewButtonOnTap(trigger)
  const t: Text = (key) => {
    const locale =
      (options?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      doc.documentElement.lang
    return uiText(
      options?.i18n,
      'navigation_settings.' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  let active: ReturnType<typeof openMenu> | undefined
  function current() {
    const state = readMenu(engine, node.id)
    return state?.nav.id === menuId ? state : undefined
  }
  function refreshTrigger() {
    const state = current()
    trigger.hidden = !state
    trigger.disabled = !state || state.locked
    trigger.textContent = t('title')
    trigger.title = state?.locked ? t('locked') : ''
  }
  trigger.addEventListener('click', () => {
    if (active || engine.getSelection() !== node.id) return
    const state = current()
    if (!state || state.locked) return
    active = openMenu(mount, engine, node.id, state, t, options, () => (active = undefined))
  })
  const stop = engine.subscribe((event) => {
    if (event.type === 'patch' || event.type === 'tree') refreshTrigger()
  })
  refreshTrigger()
  container.append(trigger)
  return {
    refreshLocale() {
      refreshTrigger()
      active?.refresh()
    },
    destroy() {
      stop()
      active?.dispose()
    },
  }
}

function openMenu(
  mount: HTMLElement,
  engine: Engine,
  selectedId: string,
  original: NonNullable<ReturnType<typeof readMenu>>,
  t: Text,
  options: Options | undefined,
  onClose: () => void,
) {
  const { nav, ul, items } = original
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-form-settings-dialog sigil-navigation-settings'
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const form = doc.createElement('form')
  form.noValidate = true
  const title = doc.createElement('h2')
  title.id = 'sigil-navigation-' + createId()
  form.id = title.id + '-form'
  dialog.setAttribute('aria-labelledby', title.id)
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  const labels = new Map<CopyKey, Node>()
  const events = new AbortController()

  function labeled<T extends HTMLInputElement | HTMLSelectElement>(
    parent: HTMLElement,
    key: CopyKey,
    control: T,
  ) {
    const label = doc.createElement('label')
    const caption = doc.createTextNode('')
    labels.set(key, caption)
    control.setAttribute('aria-describedby', status.id)
    if (control.type === 'checkbox') label.append(control, caption)
    else label.append(caption, control)
    parent.append(label)
    return control
  }
  function input(parent: HTMLElement, key: CopyKey, value = '') {
    const control = doc.createElement('input')
    control.type = 'text'
    control.autocomplete = 'off'
    control.value = value
    return labeled(parent, key, control)
  }
  function button(parent: HTMLElement, key: CopyKey, type: 'button' | 'submit' = 'button') {
    const control = doc.createElement('button')
    control.type = type
    labels.set(key, control)
    activatePreviewButtonOnTap(control)
    parent.append(control)
    return control
  }
  const name = input(form, 'name', original.name)
  const layout = labeled(form, 'layout', doc.createElement('select'))
  const layouts = ['horizontal', 'vertical'] as const
  for (const value of layouts) {
    const option = doc.createElement('option')
    option.value = value
    labels.set(value, option)
    layout.append(option)
  }
  layout.value = original.layout
  const links = doc.createElement('section')
  links.className = 'sigil-navigation-links'
  form.append(links)
  const list = labeled(links, 'items', doc.createElement('select'))
  const batchPicker = createPageLinkBatchAction(doc, {
    i18n: options?.i18n,
    signal: events.signal,
    catalog: options?.linkPages,
    existing: existingDestinations,
    sections: () =>
      targets.targets.flatMap((target) => {
        const anchor = attribute(target, 'id')
        const resolved = resolvePageLinkTarget(targets, target.id)
        if (!anchor || !resolved) return []
        const title =
          targets.headingTitles.get(target.id) ||
          attribute(target, 'aria-label') ||
          target.name ||
          target.content ||
          anchor
        return [{ title, href: resolved.href, sectionId: target.id, anchor }]
      }),
    onPick: (choices) => {
      if (!sync()) return
      const existing = existingDestinations()
      const first = draft.length
      for (const choice of choices) {
        if (existing.has(choice.href) || !isLinkDestination(choice.href)) continue
        existing.add(choice.href)
        draft.push(createItem(choice))
      }
      if (draft.length === first) return
      index = first
      rebuildList()
      list.focus()
    },
  })
  links.append(batchPicker)
  const text = input(links, 'label')
  const href = input(links, 'url')
  href.inputMode = 'url'
  href.spellcheck = false
  const local = doc.createElement('div')
  local.dataset.navigationDestinations = ''
  links.append(local)
  const sections = labeled(local, 'section', doc.createElement('select'))
  sections.id = title.id + '-sections'
  const targetPicker = createLinkTargetPicker(sections, {
    i18n: options?.i18n,
    signal: events.signal,
    hideInvalid: true,
  })
  local.prepend(targetPicker.el)
  const pagePicker =
    options?.linkPages &&
    createPageLinkAction(doc, options.linkPages, options.i18n, events.signal, (url) => {
      if (stale) return
      setDestination(url)
      href.focus()
    })
  if (pagePicker) links.append(pagePicker)
  const tabInput = doc.createElement('input')
  tabInput.type = 'checkbox'
  const newTab = labeled(links, 'tab', tabInput)
  const actions = doc.createElement('div')
  actions.className = 'sigil-navigation-actions'
  links.append(actions)
  const add = button(actions, 'add')
  const remove = button(actions, 'remove')
  const up = button(actions, 'up')
  const down = button(actions, 'down')
  const footer = doc.createElement('footer')
  const cancel = button(footer, 'cancel')
  const apply = button(footer, 'apply', 'submit')
  apply.setAttribute('form', form.id)
  dialog.append(sheet, title, form, status, footer)

  const draft = items.map((item) => ({ ...item }))
  const originalItems = new Map(items.map((item) => [item.row, item]))
  let index = Math.max(
    0,
    draft.findIndex(({ row, link }) => row.id === selectedId || link.id === selectedId),
  )
  let stale = false
  let applying = false
  let composing = false
  let closed = false
  let failed = false
  let targets = collectTargets()

  function collectTargets() {
    const all = collectPageLinkTargets(engine.getTree(), nav.id)
    return { ...all, targets: all.targets.filter((target) => !!attribute(target, 'id')) }
  }

  function existingDestinations() {
    return new Set(draft.map(({ href }) => href.trim()).filter(Boolean))
  }

  function refreshTargets() {
    local.hidden = !targetPicker.setTargets(targets.root, targets)
    targetPicker.refreshLocale()
  }

  function incomplete(item: Item) {
    return (
      !item.text.trim() ||
      invalidText.test(item.text.trim()) ||
      !isLinkDestination(item.href.trim())
    )
  }

  function sectionChanged({ sectionId, href }: Item) {
    return !!sectionId && resolvePageLinkTarget(targets, sectionId)?.href !== href
  }

  function rebuildList() {
    list.replaceChildren(
      ...draft.map(({ row }) => {
        const option = doc.createElement('option')
        option.value = row.id
        return option
      }),
    )
    showItem()
  }

  function showItem() {
    const item = draft[index]!
    list.value = item.row.id
    text.value = item.text
    href.value = item.href
    newTab.checked = item.newTab
    refresh()
  }

  function refresh() {
    title.textContent = t('title')
    for (const [key, label] of labels) {
      const caption = t(key)
      if (label.textContent !== caption) label.textContent = caption
    }
    Array.from(list.options).forEach((option, i) => {
      const item = draft[i]!
      const label = item.text.trim() || t('newLink')
      const caption =
        incomplete(item) || sectionChanged(item) ? label + ' · ' + t('incomplete') : label
      if (option.textContent !== caption) option.textContent = caption
    })
    const selected = draft[index]!
    const invalidName = !name.value.trim() || invalidText.test(name.value.trim())
    const invalidLink = draft.some(incomplete)
    const moved = draft.length !== items.length || draft.some(({ row }, i) => row !== items[i]?.row)
    const edited = draft.some(({ row, text, href, newTab }) => {
      const before = originalItems.get(row)
      return !before || text !== before.text || href !== before.href || newTab !== before.newTab
    })
    for (const control of [name, layout, list, text, href, newTab, pagePicker, batchPicker, add]) {
      if (control) control.disabled = stale
    }
    batchPicker.hidden = !options?.linkPages && !targets.targets.length
    const targetChanged = sectionChanged(selected)
    targetPicker.setSelection(targetChanged ? '' : (selected.sectionId ?? ''), stale)
    for (const [control, invalid] of [
      [name, invalidName],
      [text, !selected.text.trim() || invalidText.test(selected.text.trim())],
      [href, targetChanged || !isLinkDestination(selected.href.trim())],
    ] as const) {
      if (invalid && !stale) control.setAttribute('aria-invalid', 'true')
      else control.removeAttribute('aria-invalid')
    }
    const changedSection = draft.some(sectionChanged)
    remove.disabled = stale || draft.length === 1
    up.disabled = stale || index === 0
    down.disabled = stale || index >= draft.length - 1
    apply.disabled =
      stale ||
      composing ||
      invalidName ||
      invalidLink ||
      changedSection ||
      (!moved && !edited && name.value === original.name && layout.value === original.layout)
    const problem = stale
      ? 'stale'
      : failed
        ? 'failed'
        : invalidName
          ? 'invalidName'
          : invalidLink
            ? 'invalidLink'
            : changedSection
              ? 'sectionChanged'
              : undefined
    status.textContent = problem ? t(problem) : ''
  }

  function setDestination(url: string, sectionId?: string) {
    const item = draft[index]!
    item.href = href.value = url
    item.sectionId = sectionId
    refresh()
  }

  function sync() {
    const current = readMenu(engine, selectedId)
    stale ||= current?.nav !== nav || current.locked || engine.getSelection() !== selectedId
    if (!stale && targets.root !== engine.getTree()) {
      targets = collectTargets()
      refreshTargets()
    }
    refresh()
    return !stale
  }

  function close(restoreFocus: boolean) {
    if (closed) return
    closed = true
    stop()
    events.abort()
    dialog.close()
    dialog.remove()
    onClose()
    if (restoreFocus) {
      Array.from(mount.querySelectorAll<HTMLButtonElement>('[data-navigation-settings-for]'))
        .find(
          (trigger) =>
            trigger.dataset.navigationSettingsFor === nav.id &&
            !trigger.closest('[hidden],[inert]'),
        )
        ?.focus({ preventScroll: true })
    }
  }

  list.addEventListener('change', () => {
    index = list.selectedIndex
    showItem()
  })
  sections.addEventListener('change', () => {
    const targetId = sections.value
    if (!sync()) return
    const target = resolvePageLinkTarget(targets, targetId)
    if (target) setDestination(target.href, target.node.id)
  })
  form.addEventListener('input', (event) => {
    const item = draft[index]!
    item.text = text.value
    item.newTab = newTab.checked
    if (event.target === href) {
      item.href = href.value
      item.sectionId = undefined
    }
    failed = false
    if (event.target !== sections) refresh()
  })
  form.addEventListener('compositionstart', () => {
    composing = true
    refresh()
  })
  form.addEventListener('compositionend', () => {
    composing = false
    refresh()
  })
  function createItem(choice: PageLinkChoice): Item {
    const reference = draft[index]!
    const title =
      choice.title
        .replace(/[\p{Cc}\p{Cs}]/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim() || choice.href
    const link: ComponentNode = {
      id: createId(),
      type: reference.link.type,
      tagName: 'a',
      style: reference.link.style,
      responsiveStyles: reference.link.responsiveStyles,
      content: title,
      ...(choice.href && { attributes: { href: choice.href } }),
    }
    const row: ComponentNode = {
      id: createId(),
      type: reference.row.type,
      tagName: 'li',
      style: reference.row.style,
      responsiveStyles: reference.row.responsiveStyles,
      children: [link],
    }
    return { row, link, text: title, href: choice.href, newTab: false, sectionId: choice.sectionId }
  }
  add.addEventListener('click', () => {
    index = draft.push(createItem({ title: t('newLink'), href: '' })) - 1
    rebuildList()
    text.focus()
    text.select()
  })
  function move(delta: -1 | 1, trigger: HTMLButtonElement) {
    const next = index + delta
    draft.splice(next, 0, draft.splice(index, 1)[0]!)
    index = next
    rebuildList()
    if (trigger.disabled) list.focus()
  }
  up.addEventListener('click', () => move(-1, up))
  down.addEventListener('click', () => move(1, down))
  remove.addEventListener('click', () => {
    draft.splice(index, 1)
    index = Math.min(index, draft.length - 1)
    rebuildList()
    if (remove.disabled) list.focus()
  })
  cancel.addEventListener('click', () => close(true))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) close(true)
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (applying || !sync() || apply.disabled) return
    applying = true
    try {
      const children = draft.map(({ row, link, text, href, newTab }) => {
        if (
          link.content === text &&
          attribute(link, 'href') === href &&
          (attribute(link, 'target')?.toLowerCase() === '_blank') === newTab
        )
          return row
        const target = newTab !== (attribute(link, 'target')?.toLowerCase() === '_blank')
        return updateNode(row, link.id, {
          content: text.trim(),
          attributes: {
            href: href.trim(),
            ...(target &&
              newTab && { target: '_blank', rel: linkRelForNewTab(attribute(link, 'rel') ?? '') }),
          },
          ...(target && !newTab && { removeAttributes: ['target'] }),
        })
      })
      engine.update(nav.id, {
        attributes: { 'aria-label': name.value.trim() },
        children: [
          {
            ...ul,
            ...(layout.value !== original.layout && {
              style: {
                ...ul.style,
                'flex-direction': layout.value === 'vertical' ? 'column' : 'row',
              },
            }),
            children,
          },
        ],
      })
      if (engine.getSelection() === null) engine.select(nav.id)
    } catch {
      failed = true
      refresh()
      return
    } finally {
      applying = false
    }
    close(true)
  })
  const stop = engine.subscribe((event) => {
    if (
      !applying &&
      (event.type === 'patch' || event.type === 'tree' || event.type === 'selection')
    )
      sync()
  })
  refreshTargets()
  rebuildList()
  mount.append(dialog)
  dialog.showModal()
  name.focus()
  return {
    refresh() {
      targetPicker.refreshLocale()
      refresh()
    },
    dispose() {
      if (!applying) close(false)
    },
  }
}
