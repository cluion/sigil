import { createId, type ComponentNode, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { createBlockPreviewFrame } from './block-preview-frame.js'
import type { BlockPlacementPosition } from './block-placement.js'
import { createBlockPlacementControl } from './block-placement-control.js'
import { subscribeLocale, uiText } from './i18n.js'

interface PlacementOrder {
  parent: string
  previous?: string
  next?: string
}

interface PreviewBlock {
  id: string
  label: string
  category?: string
  preview: () => ComponentNode
  description?: () => string | undefined
}

interface BlockPreviewDialogOptions {
  mount: HTMLElement
  block: PreviewBlock
  browse?: { results: readonly PreviewBlock[]; sameNames: boolean }
  isCurrent?(id: string): boolean
  i18n?: I18n
  canvasFrame?: HTMLIFrameElement
  trigger: HTMLElement
  keepAdding?: boolean
  placement?: {
    position: BlockPlacementPosition
    read(
      position: BlockPlacementPosition,
      id: string,
    ): {
      positions: readonly BlockPlacementPosition[]
      caption?: string
      order?: PlacementOrder
    }
  }
  describeInsertionError?: () => string | undefined
  onInsert: (id: string, position?: BlockPlacementPosition) => boolean
  onClose: () => void
}

const labels = {
  title: ['區塊預覽', 'Block preview'],
  device: ['預覽裝置', 'Preview device'],
  desktop: ['桌面', 'Desktop'],
  mobile: ['手機', 'Mobile'],
  variants: ['同名範本', 'Templates with this name'],
  results: ['瀏覽區塊結果', 'Browse block results'],
  previous_result: ['上一個結果', 'Previous result'],
  next_result: ['下一個結果', 'Next result'],
  result_count: ['第 {index} 個，共 {count} 個', 'Result {index} of {count}'],
  variant_changed: [
    '該範本已更新或移除，請回圖庫重新開啟。',
    'This template changed or was removed. Open it again from the gallery.',
  ],
  close: ['關閉', 'Close'],
  insert: ['插入區塊', 'Insert block'],
  insert_more: ['插入並繼續新增', 'Insert and keep adding'],
  order: ['插入後順序', 'Order after insertion'],
  within: ['在「{parent}」內', 'Inside {parent}'],
  previous: ['前一個', 'Previous'],
  incoming: ['新增', 'New'],
  next: ['後一個', 'Next'],
  unavailable: ['無法顯示此區塊的預覽。', 'This block preview is unavailable.'],
  position_unavailable: [
    '這個插入位置已無法使用。',
    'This insertion position is no longer available.',
  ],
  retry_position: ['無法在此插入，請另選位置。', 'Could not insert here. Choose another position.'],
  insert_failed: [
    '無法在已選的位置插入。請關閉預覽，重新選擇插入位置。',
    'Could not insert at the selected location. Close the preview and choose the insertion point again.',
  ],
} as const

const css = `
.sigil-block-preview-dialog {
  --bp-bg:var(--sigil-color-surface,#fff);--bp-text:var(--sigil-color-text,#172033);
  --bp-muted:var(--sigil-color-muted,#475569);--bp-line:var(--sigil-color-border,#d5dce6);
  --bp-soft:var(--sigil-color-surface-2,#f4f6f9);--bp-accent:var(--sigil-color-accent,#4f46e5);--bp-on-accent:white;
  box-sizing:border-box;container:sigil-block-preview / inline-size;position:fixed;inset:0 auto 0 var(--bp-center,50%);transform:translateX(-50%);margin:auto 0;
  inline-size:min(64rem,calc(100% - 20px),var(--bp-host,100%));max-inline-size:100%;
  max-block-size:calc(100dvh - 20px);padding:0;overflow:hidden;color-scheme:light;
  color:var(--bp-text);background:var(--bp-bg);border:1px solid var(--bp-line);border-radius:var(--sigil-radius-md,10px);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 18px 60px #0f172a30;
}
.sigil-theme-dark .sigil-block-preview-dialog {color-scheme:dark;--bp-bg:var(--sigil-color-surface,#1e293b);
  --bp-text:var(--sigil-color-text,#f1f5f9);--bp-muted:var(--sigil-color-muted,#bcc9db);--bp-line:var(--sigil-color-border,#475569);
  --bp-soft:var(--sigil-color-surface-2,#334155);--bp-accent:var(--sigil-color-accent,#a5b4fc);--bp-on-accent:#0f172a;}
.sigil-block-preview-dialog::backdrop {background:#0f172a70;}
.sigil-block-preview-dialog[open] {display:flex;flex-direction:column;}
.sigil-block-preview-dialog [hidden] {display:none;}
.sigil-block-preview-heading {flex:none;display:flex;align-items:center;justify-content:space-between;
  gap:4px 12px;padding:4px 12px 4px 16px;border-bottom:1px solid var(--bp-line);}
.sigil-block-preview-dialog h2 {margin:0;padding-block:8px;min-inline-size:0;overflow-wrap:anywhere;font-size:1.125rem;line-height:1.3;}
.sigil-block-preview-results {display:flex;align-items:center;gap:2px;flex:none;color:var(--bp-muted);}
.sigil-block-preview-results span {min-inline-size:3ch;text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums;}
.sigil-block-preview-dialog .sigil-block-preview-results button {padding:0 6px;font-size:1.5rem;line-height:1;}
.sigil-block-preview-results button:dir(rtl) {transform:scaleX(-1);}
.sigil-block-preview-dialog .sigil-block-preview-results button[aria-disabled=true] {opacity:.45;cursor:default;text-decoration:none;}
.sigil-block-preview-body {min-block-size:0;overflow:auto;overscroll-behavior:contain;padding:12px 16px 16px;}
.sigil-block-preview-tools {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 16px;margin-bottom:12px;}
.sigil-block-preview-label {min-inline-size:0;flex:1 1 12rem;overflow-wrap:anywhere;}
.sigil-block-preview-label strong,.sigil-block-preview-label small {display:block;}
.sigil-block-preview-label strong {font-size:1rem;}
.sigil-block-preview-label small {color:var(--bp-muted);font-size:.8125rem;}
.sigil-block-preview-devices {display:inline-flex;gap:2px;padding:2px;flex-wrap:wrap;border-radius:7px;background:var(--bp-soft);}
.sigil-block-preview-variants {display:grid;gap:3px;margin-block-end:10px;max-inline-size:32rem;font-weight:550;}
.sigil-block-preview-dialog button {min-inline-size:44px;min-block-size:44px;max-inline-size:100%;padding:5px 12px;color:inherit;background:transparent;
  border:1px solid transparent;border-radius:5px;font:inherit;font-weight:550;overflow-wrap:anywhere;cursor:pointer;}
.sigil-block-preview-dialog button[aria-pressed=true] {background:var(--bp-bg);border-color:var(--bp-line);color:var(--bp-text);}
.sigil-block-preview-dialog button:focus-visible {outline:2px solid var(--bp-accent);outline-offset:-3px;}
.sigil-block-preview-dialog footer {flex:none;display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px;
  padding:8px 16px;border-top:1px solid var(--bp-line);}
.sigil-block-preview-dialog .sigil-block-placement-control {flex:1 1 14rem;max-inline-size:22rem;margin-inline-end:auto;min-inline-size:0;}
.sigil-block-preview-dialog :is(.sigil-block-preview-variants,.sigil-block-placement-control) {position:relative;}
.sigil-block-preview-dialog :is(.sigil-block-preview-variants,.sigil-block-placement-control)::after {
  content:'';pointer-events:none;position:absolute;inset-inline-end:13px;inset-block-end:19px;
  width:6px;height:6px;border-right:2px solid var(--bp-muted);border-bottom:2px solid var(--bp-muted);transform:rotate(45deg);}
.sigil-block-preview-dialog select {appearance:none;box-sizing:border-box;width:100%;min-width:0;max-width:100%;min-height:44px;
  padding-inline:8px 28px;color:var(--bp-text);background:var(--bp-bg);border:1px solid var(--bp-line);border-radius:5px;font:inherit;font-size:16px;}
.sigil-block-preview-dialog select:focus-visible {outline:2px solid var(--bp-accent);outline-offset:-3px;}
.sigil-block-preview-dialog button[data-primary] {background:var(--bp-accent);color:var(--bp-on-accent);}
.sigil-block-preview-dialog button[data-primary]:focus-visible {outline-color:var(--bp-on-accent);}
.sigil-block-preview-dialog button:disabled {cursor:default;opacity:.55;}
@media (hover:hover) { .sigil-block-preview-dialog button:not(:disabled):hover {text-decoration:underline;text-underline-offset:3px;} }
.sigil-block-preview-message {margin:0;padding:8px 16px;overflow-wrap:anywhere;font-weight:550;}
.sigil-block-preview-message:empty {padding:0;}
.sigil-block-preview-dialog[data-order-preview] {--bp-order-height:82px;}
.sigil-block-preview-order {padding:8px 10px;margin-block-end:10px;border:1px solid var(--bp-line);
  border-radius:6px;overflow-wrap:anywhere;}
.sigil-block-preview-order header {display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 12px;margin-block-end:6px;}
.sigil-block-preview-order h3,.sigil-block-preview-order p {margin:0;font-size:.875rem;}
.sigil-block-preview-order p {color:var(--bp-muted);}
.sigil-block-preview-order ol {display:flex;flex-wrap:wrap;gap:4px 8px;list-style:none;margin:0;padding:0;}
.sigil-block-preview-order li {display:flex;flex:1 1 10rem;align-items:baseline;gap:6px;
  min-inline-size:0;padding:3px 8px;border-inline-start:2px solid var(--bp-line);}
.sigil-block-preview-order small {flex:none;color:var(--bp-muted);}
.sigil-block-preview-order [data-block-order=incoming] {border-inline-start-color:var(--bp-accent);background:var(--bp-soft);font-weight:650;}
.sigil-block-preview-order [data-block-order=incoming] small {color:var(--bp-accent);}
.sigil-block-preview-dialog[data-variants] {--bp-variant-height:72px;}
.sigil-block-preview-frame-host {min-inline-size:0;--sigil-block-preview-height:clamp(128px,calc(100dvh - 276px - var(--bp-order-height,0px) - var(--bp-variant-height,0px)),640px);}
@container sigil-block-preview (max-width:480px) {
  .sigil-block-preview-label {flex-basis:6rem;}
  .sigil-block-preview-frame-host {margin-inline:-10px;--sigil-block-preview-height:clamp(128px,calc(100dvh - 212px - var(--bp-variant-height,0px)),640px);}
  .sigil-block-preview-dialog[data-placement] .sigil-block-preview-frame-host {--sigil-block-preview-height:clamp(128px,calc(100dvh - 288px - var(--bp-order-height,0px) - var(--bp-variant-height,0px)),640px);}
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-frame-host {--bp-order-height:120px;}
  .sigil-block-preview-order li {flex-basis:100%;}
  .sigil-block-preview-dialog .sigil-block-placement-control {flex-basis:100%;max-inline-size:none;}
}
`

/** 展開靜態預覽，只有明確確認時才要求區塊面板執行插入。 */
export function openBlockPreviewDialog(opts: BlockPreviewDialogOptions): {
  close(): void
  refreshPlacement?(): void
} {
  const { mount, trigger, i18n, browse } = opts
  let block = opts.block
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const available = () => mount.isConnected && !mount.closest('[hidden],[inert]')
  if (!available()) {
    opts.onClose()
    return { close() {} }
  }
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-block-preview-dialog'
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = css
  const title = doc.createElement('h2')
  title.id = 'sigil-block-preview-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const heading = doc.createElement('header')
  heading.className = 'sigil-block-preview-heading'
  heading.append(title)
  const navigation =
    browse && (!browse.sameNames || browse.results.some((result) => result.label !== block.label))
      ? createNavigation(browse.results)
      : undefined
  if (navigation) heading.append(navigation.element)
  const body = doc.createElement('div')
  body.className = 'sigil-block-preview-body'
  const tools = doc.createElement('div')
  tools.className = 'sigil-block-preview-tools'
  const label = doc.createElement('div')
  label.className = 'sigil-block-preview-label'
  label.id = title.id + '-name'
  const name = doc.createElement('strong')
  name.textContent = block.label
  name.setAttribute('aria-live', 'polite')
  label.append(name)
  const detail = doc.createElement('small')
  detail.id = title.id + '-detail'
  label.append(detail)
  dialog.setAttribute('aria-describedby', label.id)
  const devices = doc.createElement('div')
  devices.className = 'sigil-block-preview-devices'
  devices.setAttribute('role', 'group')
  function button(parent: HTMLElement) {
    const el = doc.createElement('button')
    el.type = 'button'
    parent.append(el)
    return el
  }
  const desktop = button(devices),
    mobile = button(devices)
  tools.append(label, devices)
  const stage = doc.createElement('div')
  stage.className = 'sigil-block-preview-frame-host'
  const orderPreview = opts.placement && createOrderPreview()
  body.append(tools)
  const variantControl = browse?.sameNames ? createVariantControl(browse.results) : undefined
  if (variantControl) body.append(variantControl.element)
  if (orderPreview) body.append(orderPreview.element)
  body.append(stage)
  const message = doc.createElement('p')
  message.className = 'sigil-block-preview-message'
  message.setAttribute('role', 'status')
  message.setAttribute('aria-atomic', 'true')
  const footer = doc.createElement('footer')
  let position = opts.placement?.position
  const positionControl =
    opts.placement &&
    createBlockPlacementControl({
      document: doc,
      i18n,
      onChange(next) {
        if (!live() || inserting || error === 'unavailable') return
        position = next
        error = undefined
        render()
      },
    })
  if (positionControl) {
    footer.append(positionControl.el)
    dialog.dataset.placement = ''
  }
  const dismiss = button(footer),
    insert = button(footer)
  insert.dataset.primary = ''
  if (positionControl) insert.setAttribute('aria-describedby', detail.id)
  dialog.append(style, heading, body, message, footer)
  mount.append(dialog)
  let device: 'desktop' | 'mobile' = 'desktop'
  let error: 'unavailable' | 'insert_failed' | undefined
  let frame: ReturnType<typeof createBlockPreviewFrame> | undefined
  let closed = false
  let inserting = false
  let loading = false
  const events = new AbortController()
  const { signal } = events
  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'block_preview.' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function selectResult(next?: PreviewBlock) {
    if (
      !next ||
      next.id === block.id ||
      !live() ||
      loading ||
      inserting ||
      opts.isCurrent?.(next.id) === false
    )
      return
    block = next
    loadPreview()
    if (live()) body.scrollTop = 0
  }
  function createNavigation(results: readonly PreviewBlock[]) {
    const element = doc.createElement('div')
    element.className = 'sigil-block-preview-results'
    element.setAttribute('role', 'group')
    const previous = button(element)
    previous.textContent = '‹'
    const count = doc.createElement('span')
    count.setAttribute('role', 'note')
    element.append(count)
    const next = button(element)
    next.textContent = '›'
    function visibleResults() {
      const available = results.filter(
        (result) => result.id === block.id || opts.isCurrent?.(result.id) !== false,
      )
      const index = available.findIndex((result) => result.id === block.id)
      return {
        index,
        total: available.length,
        previous: available[index - 1],
        next: available[index + 1],
      }
    }
    previous.addEventListener('click', () => selectResult(visibleResults().previous))
    next.addEventListener('click', () => selectResult(visibleResults().next))
    function update(button: HTMLButtonElement, caption: string, destination?: PreviewBlock) {
      button.setAttribute('aria-label', caption)
      button.setAttribute('aria-disabled', String(!destination))
      button.title = destination ? caption + ' · ' + destination.label : caption
    }
    return {
      element,
      first: previous,
      render() {
        const results = visibleResults()
        element.setAttribute('aria-label', t('results'))
        update(previous, t('previous_result'), results.previous)
        update(next, t('next_result'), results.next)
        count.textContent = results.index + 1 + ' / ' + results.total
        count.setAttribute(
          'aria-label',
          t('result_count')
            .replace('{index}', String(results.index + 1))
            .replace('{count}', String(results.total)),
        )
      },
    }
  }
  function createVariantControl(results: readonly PreviewBlock[]) {
    const element = doc.createElement('label')
    element.className = 'sigil-block-preview-variants'
    const caption = doc.createElement('span')
    const select = doc.createElement('select')
    const byName = new Map<string, PreviewBlock[]>()
    for (const result of results) {
      const same = byName.get(result.label)
      if (same) same.push(result)
      else byName.set(result.label, [result])
    }
    let displayed: readonly PreviewBlock[] = []
    const choices = () => byName.get(block.label) ?? []
    element.append(caption, select)
    select.addEventListener('change', () => {
      selectResult(choices().find((variant) => variant.id === select.value))
    })
    return {
      element,
      select,
      render() {
        caption.textContent = t('variants')
        const variants = choices()
        element.hidden = variants.length < 2
        dialog.toggleAttribute('data-variants', !element.hidden)
        if (element.hidden) return
        if (variants !== displayed) {
          select.replaceChildren(
            ...variants.map((variant) => {
              const option = doc.createElement('option')
              option.value = variant.id
              return option
            }),
          )
          displayed = variants
        }
        for (const [index, variant] of variants.entries()) {
          const option = select.options[index]!
          option.textContent = variant.description?.() || variant.label
          option.disabled = opts.isCurrent?.(variant.id) === false
        }
        select.value = block.id
      },
    }
  }
  function createOrderPreview() {
    const element = doc.createElement('section')
    element.className = 'sigil-block-preview-order'
    element.setAttribute('aria-live', 'polite')
    element.setAttribute('aria-atomic', 'true')
    const header = doc.createElement('header')
    const heading = doc.createElement('h3')
    heading.id = title.id + '-order'
    element.setAttribute('aria-labelledby', heading.id)
    const parent = doc.createElement('p')
    header.append(heading, parent)
    const list = doc.createElement('ol')
    list.setAttribute('role', 'list')
    const items = (['previous', 'incoming', 'next'] as const).map((key) => {
      const item = doc.createElement('li')
      item.dataset.blockOrder = key
      const label = doc.createElement('small')
      const value = doc.createElement('span')
      item.append(label, value)
      list.append(item)
      return { key, item, label, value }
    })
    element.append(header, list)
    function setText(node: HTMLElement, text: string) {
      if (node.textContent !== text) node.textContent = text
    }
    return {
      element,
      show(order?: PlacementOrder) {
        element.hidden = !order
        dialog.toggleAttribute('data-order-preview', !!order)
        if (!order) return
        setText(heading, t('order'))
        setText(
          parent,
          t('within').replace('{parent}', () => order.parent),
        )
        for (const { key, item, label, value } of items) {
          const text =
            key === 'incoming'
              ? [block.label, block.description?.()].filter(Boolean).join(' · ')
              : order[key]
          item.hidden = text === undefined
          setText(label, t(key) + ' ')
          setText(value, text ?? '')
        }
      },
    }
  }
  function render() {
    title.textContent = t('title')
    if (name.textContent !== block.label) name.textContent = block.label
    navigation?.render()
    variantControl?.render()
    const current = opts.isCurrent?.(block.id) !== false
    const placement = position && opts.placement?.read(position, block.id)
    const unavailable = !!(position && placement && !placement.positions.includes(position))
    const caption = placement
      ? (placement.caption ?? '')
      : block.description?.() || block.category || ''
    if (detail.textContent !== caption) detail.textContent = caption
    detail.hidden = !detail.textContent.trim()
    orderPreview?.show(error === 'unavailable' ? undefined : placement?.order)
    dismiss.textContent = t('close')
    insert.textContent = t(opts.keepAdding ? 'insert_more' : 'insert')
    const confirmHadFocus = doc.activeElement === insert
    insert.disabled = !!error || unavailable || !current
    if (positionControl && placement && position) {
      const hadFocus = positionControl.el.contains(doc.activeElement)
      const positions = error === 'unavailable' ? [] : placement.positions
      positionControl.el.hidden = error === 'unavailable'
      positionControl.refresh(positions, position)
      if (dialog.open && ((confirmHadFocus && insert.disabled) || (!positions.length && hadFocus)))
        (positions.length ? positionControl.select : dismiss).focus({ preventScroll: true })
    }
    devices.setAttribute('aria-label', t('device'))
    devices.hidden = error === 'unavailable' || !current
    desktop.textContent = t('desktop')
    desktop.setAttribute('aria-pressed', String(device === 'desktop'))
    mobile.textContent = t('mobile')
    mobile.setAttribute('aria-pressed', String(device === 'mobile'))
    message.textContent = !current
      ? t('variant_changed')
      : error === 'insert_failed'
        ? (opts.describeInsertionError?.() ??
          t(placement && placement.positions.length > 1 ? 'retry_position' : error))
        : error
          ? t(error)
          : unavailable
            ? t('position_unavailable')
            : ''
  }
  const stopLocale = subscribeLocale(i18n, render)
  function fit(): number {
    const rect = mount.getBoundingClientRect()
    const viewport = doc.documentElement.clientWidth || win.innerWidth
    const left = Math.max(0, rect.left),
      right = Math.min(rect.right, viewport)
    if (right > left) {
      dialog.style.setProperty('--bp-center', (left + right) / 2 + 'px')
      dialog.style.setProperty('--bp-host', Math.max(1, right - left - 16) + 'px')
    }
    return right > left ? right - left : viewport
  }
  const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit)
  resize?.observe(mount)
  // 宿主可直接收起抽屜或卸載根節點。僅監聽這些祖先，不訂閱整棵編輯樹。
  const hostObserver = new MutationObserver(() => {
    if (!dialog.isConnected || !available()) finish(false)
  })
  for (let ancestor: HTMLElement | null = mount; ancestor; ancestor = ancestor.parentElement) {
    hostObserver.observe(ancestor, { childList: true, attributeFilter: ['hidden', 'inert'] })
  }
  function finish(restore: boolean) {
    if (closed) return
    closed = true
    events.abort()
    resize?.disconnect()
    hostObserver.disconnect()
    stopLocale()
    frame?.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (
      restore &&
      trigger.isConnected &&
      !trigger.closest('[hidden],[inert]') &&
      !trigger.matches(':disabled')
    )
      trigger.focus({ preventScroll: true })
    opts.onClose()
  }
  function close() {
    finish(true)
  }
  const live = () => !closed && available() && dialog.open && dialog.isConnected
  function loadPreview() {
    loading = true
    frame?.destroy()
    frame = undefined
    error = undefined
    try {
      if (opts.isCurrent?.(block.id) === false) return
      const node = block.preview()
      if (!live()) finish(false)
      else if (!node || typeof node.type !== 'string') throw new Error('Invalid block preview')
      else
        frame = createBlockPreviewFrame(stage, node, {
          device,
          i18n,
          canvasFrame: opts.canvasFrame,
        })
    } catch {
      error = 'unavailable'
      stage.replaceChildren()
    } finally {
      loading = false
      if (live()) render()
    }
  }
  function setDevice(next: typeof device) {
    if (!live() || !frame || next === device) return
    try {
      frame.setDevice(next)
      device = next
    } catch {
      error = 'unavailable'
      frame.destroy()
      frame = undefined
      stage.replaceChildren()
      dismiss.focus({ preventScroll: true })
    }
    render()
  }
  desktop.addEventListener('click', () => setDevice('desktop'), { signal })
  mobile.addEventListener('click', () => setDevice('mobile'), { signal })
  dismiss.addEventListener('click', close, { signal })
  insert.addEventListener(
    'click',
    () => {
      if (!live() || loading || inserting || error || !frame) return
      inserting = true
      let inserted = false
      try {
        inserted = opts.onInsert(block.id, position)
      } catch {
        /* Report the failed insertion in the dialog. */
      }
      if (closed) return
      inserting = false
      if (inserted) finish(false)
      else {
        error = 'insert_failed'
        render()
        const select = positionControl?.select
        ;(select && !select.disabled ? select : dismiss).focus({ preventScroll: true })
      }
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (e) => {
      e.preventDefault()
      close()
    },
    { signal },
  )
  dialog.addEventListener('close', close, { signal })
  dialog.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        if ((e.target as Element | null)?.closest('select')) return
        e.preventDefault()
        close()
      } else if (e.key === 'Tab') {
        const first =
          navigation?.first ?? (devices.hidden ? (visibleVariantControl() ?? dismiss) : desktop)
        const last = insert.disabled ? dismiss : insert
        if (doc.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault()
          ;(e.shiftKey ? last : first).focus()
        }
      }
    },
    { signal },
  )
  win.addEventListener('resize', fit, { signal })
  doc.addEventListener(
    'scroll',
    (e) => {
      if (!dialog.contains(e.target as Node)) fit()
    },
    { signal, capture: true, passive: true },
  )
  if (fit() <= 480) device = 'mobile'
  render()
  try {
    dialog.showModal()
  } catch {
    finish(false)
    return { close }
  }
  loadPreview()
  function visibleVariantControl() {
    if (variantControl && !variantControl.element.hidden) return variantControl.select
  }
  if (live())
    (devices.hidden
      ? (visibleVariantControl() ?? navigation?.first ?? dismiss)
      : device === 'mobile'
        ? mobile
        : desktop
    ).focus({ preventScroll: true })
  return {
    close,
    refreshPlacement() {
      if (live() && !loading && !inserting) render()
    },
  }
}
