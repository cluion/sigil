import {
  createId,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import {
  openBlockBatchVisibility,
  type BlockBatchVisibilityIssue,
} from './block-batch-visibility.js'
import {
  createBlockPagePreviewControls,
  type BlockPagePreviewMode,
  type BlockPagePreviewPhase,
} from './block-page-preview-controls.js'
import {
  BLOCK_PREVIEW_DEVICE_WIDTHS,
  createBlockPreviewFrame,
  createBlockPreviewReadingLink,
  type BlockPreviewContext,
} from './block-preview-frame.js'
import type { BlockDef } from './blocks-panel.js'
import { uiText } from './i18n.js'
import { createViewportWidthControl } from './viewport-width-control.js'
import { deviceForViewportWidth } from './viewport-width.js'

const labels = {
  devices: ['預覽裝置', 'Preview device'],
  compare_devices: ['比較裝置', 'Compare devices'],
  compare_short: ['比較', 'Compare'],
  comparison_device: ['對照裝置', 'Comparison device'],
  preview_width: ['預覽寬度', 'Preview width'],
  comparison_width: ['對照寬度', 'Comparison width'],
  visibility: ['可見性（{count}）', 'Visibility ({count})'],
  visibility_preview: ['{device} · {width} px', '{device} · {width} px'],
  primary_preview: ['主預覽 · {device}', 'Primary preview · {device}'],
  reference_preview: ['對照預覽 · {device}', 'Comparison preview · {device}'],
  sync_scrolling: ['同步捲動', 'Sync scrolling'],
  sync_short: ['同步', 'Sync'],
  no_scroll_match: ['目前沒有可對齊的內容。', 'No matching content at this position.'],
  device_preview: ['{device}預覽', '{device} preview'],
  review_block: ['預覽區塊', 'Preview block'],
  edit_block: ['編輯此區塊', 'Edit this block'],
  block_hidden: [
    '這個區塊在目前預覽中未顯示。',
    'This block is not visible in the current preview.',
  ],
  block_hidden_on: ['這個區塊在{device}未顯示。', 'This block is hidden on {device}.'],
  block_read_only: ['此區塊僅供預覽。', 'This block is preview only.'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  sample: ['依加入順序預覽區塊樣本。', 'Block samples in insertion order.'],
  single: ['區塊樣本', 'Block sample'],
  empty_draft: ['輸入有效的文字即可預覽。', 'Enter valid text to preview the draft.'],
  in_page: ['在頁面預覽', 'Preview in page'],
  before_hint: [
    '顯示插入位置附近的原始版面。',
    'Showing the original layout at the insertion point.',
  ],
  in_page_hint: ['框線標示即將插入的區塊。', 'Outlines mark the blocks to be inserted.'],
  page_unavailable: [
    '目前位置無法顯示頁面預覽。',
    'The page preview is unavailable at this position.',
  ],
  placeholder: ['「{name}」沒有可用的預覽', 'Preview unavailable for {name}'],
  unavailable: ['目前無法顯示版面預覽。', 'The layout preview is unavailable.'],
} as const

const deviceModes = ['desktop', 'tablet', 'mobile'] as const

function defaultComparison(device: ResponsiveDevice): ResponsiveDevice {
  return device === 'mobile' ? 'desktop' : 'mobile'
}

type BlockBatchPreviewOptions = {
  host: HTMLElement
  device: ResponsiveDevice
  viewportWidth?: number
  canvasFrame?: HTMLIFrameElement
  i18n?: I18n
  isOpen(): boolean
  onDevice(device: ResponsiveDevice, viewportWidth?: number): void
} & (
  | {
      picked: readonly BlockDef[]
      isCurrent(def: BlockDef): boolean
      review?: {
        index: number
        comparisonDevice?: ResponsiveDevice
        comparisonWidth?: number
        linkedScrolling?: boolean
        onComparison(
          device: ResponsiveDevice | undefined,
          linkedScrolling: boolean,
          width?: number,
        ): void
        describe(def: BlockDef): string
        canEdit(index: number): boolean
        edit(index: number): void
      }
      context?: {
        mode: BlockPagePreviewMode
        read(
          samples: readonly ComponentNode[],
          phase: BlockPagePreviewPhase,
        ): BlockPreviewContext | undefined
        onMode(mode: BlockPagePreviewMode): void
      }
      draft?: never
    }
  | {
      draft(): ComponentNode | undefined
      picked?: never
      isCurrent?: never
      review?: never
      context?: never
    }
)

export function createBlockBatchPreview(options: BlockBatchPreviewOptions) {
  const {
    host,
    picked = [],
    canvasFrame,
    i18n,
    isCurrent,
    isOpen,
    onDevice,
    review,
    context,
    draft,
  } = options
  const doc = host.ownerDocument
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const language = /^en(?:-|$)/i.test(locale) ? 1 : 0
  const text = (key: keyof typeof labels) =>
    uiText(i18n, 'blocks.batch_preview_' + key, labels[key][language])
  const tools = doc.createElement('div')
  tools.className = 'sigil-block-batch-preview-tools'
  const devices = doc.createElement('div')
  devices.className = 'sigil-block-batch-preview-devices'
  devices.setAttribute('role', 'group')
  devices.setAttribute('aria-label', text('devices'))
  const hint = doc.createElement('small')
  hint.setAttribute('aria-live', 'polite')
  tools.append(devices)
  const pageViews =
    context &&
    createBlockPagePreviewControls(doc, i18n, (mode) => {
      if (!isOpen()) return
      pageMode = mode
      renderLayout()
    })
  if (pageViews) tools.append(pageViews.element)
  const visibility = doc.createElement('button')
  visibility.type = 'button'
  visibility.hidden = true
  visibility.setAttribute('aria-haspopup', 'dialog')
  if (review) tools.append(visibility)
  function comparisonButton(label: keyof typeof labels, compact: keyof typeof labels) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.setAttribute('aria-label', text(label))
    const full = doc.createElement('span')
    full.className = 'sigil-block-batch-comparison-full'
    full.textContent = text(label)
    const short = doc.createElement('span')
    short.className = 'sigil-block-batch-comparison-short'
    short.textContent = text(compact)
    control.append(full, short)
    return control
  }
  const compare = comparisonButton('compare_devices', 'compare_short')
  const sync = comparisonButton('sync_scrolling', 'sync_short')
  const comparisonTools = doc.createElement('div')
  comparisonTools.className = 'sigil-block-batch-comparison-tools'
  const comparisonLabel = doc.createElement('label')
  comparisonLabel.className = 'sigil-block-batch-comparison-device'
  const comparisonCaption = doc.createElement('span')
  comparisonCaption.textContent = text('comparison_device')
  const comparisonSelect = doc.createElement('select')
  comparisonSelect.setAttribute('aria-label', text('comparison_device'))
  for (const mode of deviceModes) {
    const option = doc.createElement('option')
    option.value = mode
    option.textContent = text(mode)
    comparisonSelect.append(option)
  }
  comparisonLabel.append(comparisonCaption, comparisonSelect)
  comparisonTools.append(compare, comparisonLabel, sync)
  const syncStatus = doc.createElement('small')
  syncStatus.setAttribute('role', 'status')
  syncStatus.textContent = text('no_scroll_match')
  syncStatus.hidden = true
  if (review) tools.append(comparisonTools, syncStatus)
  tools.append(hint)
  const reviewControls = doc.createElement('div')
  reviewControls.className = 'sigil-block-batch-review-controls'
  const blockLabel = doc.createElement('label')
  const blockSelect = doc.createElement('select')
  blockLabel.append(text('review_block'), blockSelect)
  const editBlock = doc.createElement('button')
  editBlock.type = 'button'
  editBlock.textContent = text('edit_block')
  const blockStatus = doc.createElement('small')
  blockStatus.id = `sigil-block-batch-preview-status-${createId()}`
  blockStatus.setAttribute('role', 'status')
  blockSelect.setAttribute('aria-describedby', blockStatus.id)
  reviewControls.append(blockLabel, editBlock, blockStatus)
  if (review) {
    picked.forEach((def, index) => {
      const option = doc.createElement('option')
      option.value = String(index)
      option.textContent = `${index + 1}. ${review.describe(def)}`
      blockSelect.append(option)
    })
    blockSelect.value = String(review.index)
  }
  const stage = doc.createElement('div')
  stage.className = 'sigil-block-batch-preview-stage'
  stage.id = blockStatus.id + '-panes'
  compare.setAttribute('aria-controls', stage.id)
  sync.setAttribute('aria-controls', stage.id)
  function pane(name: string) {
    const element = doc.createElement('section')
    element.className = 'sigil-block-batch-preview-pane'
    const heading = doc.createElement('div')
    heading.className = 'sigil-block-batch-preview-pane-heading'
    const caption = doc.createElement('h3')
    caption.id = stage.id + '-' + name
    heading.append(caption)
    element.append(heading)
    return { element, heading, caption }
  }
  const primary = pane('primary')
  const reference = pane('reference')
  const readingLink = createBlockPreviewReadingLink((matched) => {
    syncStatus.hidden = matched
  })
  primary.element.addEventListener('focusin', () => readingLink.setSource('primary'))
  reference.element.addEventListener('focusin', () => readingLink.setSource('secondary'))
  const referenceError = doc.createElement('p')
  referenceError.setAttribute('role', 'status')
  referenceError.textContent = text('unavailable')
  reference.element.append(referenceError)
  const primaryError = doc.createElement('p')
  primaryError.setAttribute('role', 'status')
  primaryError.textContent = text('unavailable')
  primary.element.append(primaryError)
  stage.append(primary.element, reference.element)
  const buttons = new Map<ResponsiveDevice, HTMLButtonElement>()
  let width = options.viewportWidth
  let device = width === undefined ? options.device : deviceForViewportWidth(width)
  let comparisonWidth = review?.comparisonWidth
  let comparisonDevice = review?.comparisonDevice
  if (comparisonDevice && comparisonWidth !== undefined)
    comparisonDevice = deviceForViewportWidth(comparisonWidth)
  let lastComparison = comparisonDevice && { device: comparisonDevice, width: comparisonWidth }
  let linkedScrolling = review?.linkedScrolling === true
  let pageMode = context?.mode ?? 'sample'
  type PreviewFrame = ReturnType<typeof createBlockPreviewFrame>
  type PreviewLayout = {
    root: ComponentNode
    page?: BlockPreviewContext['page']
    batchBlocks?: readonly ComponentNode[]
  }
  let frame: PreviewFrame | undefined
  let referenceFrame: PreviewFrame | undefined
  let layout: PreviewLayout | undefined
  let referenceLayout: PreviewLayout | undefined
  let visibilityIssues: BlockBatchVisibilityIssue[] = []
  let visibilityReport: ReturnType<typeof openBlockBatchVisibility> | undefined

  const dialogMount = host.closest('dialog') ?? host
  const primaryWidthControl = createViewportWidthControl({
    mount: dialogMount,
    i18n,
    getTitle: () => text('preview_width'),
    getViewportWidth: () => width ?? null,
    getCurrentWidth: () => frame?.getViewportWidth() ?? BLOCK_PREVIEW_DEVICE_WIDTHS[device],
    setViewportWidth: (next) => setPrimary(deviceForViewportWidth(next), next),
    resetViewportWidth: () => setPrimary(device),
  })
  const comparisonWidthControl =
    review &&
    createViewportWidthControl({
      mount: dialogMount,
      i18n,
      getTitle: () => text('comparison_width'),
      getViewportWidth: () => comparisonWidth ?? null,
      getCurrentWidth: () =>
        referenceFrame?.getViewportWidth() ??
        BLOCK_PREVIEW_DEVICE_WIDTHS[comparisonDevice ?? defaultComparison(device)],
      setViewportWidth(next) {
        setComparison(deviceForViewportWidth(next), next)
        renderComparison(false)
      },
      resetViewportWidth() {
        setComparison(comparisonDevice)
        renderComparison(false)
      },
    })
  if (comparisonWidthControl) reference.heading.append(comparisonWidthControl.button)

  function showFrame(
    host: HTMLElement,
    current: PreviewLayout,
    mode: ResponsiveDevice,
    viewportWidth?: number,
  ) {
    try {
      return createBlockPreviewFrame(host, current.root, {
        device: mode,
        viewportWidth,
        canvasFrame,
        i18n,
        page: current.page,
        batchBlocks: current.batchBlocks,
      })
    } catch {
      return
    }
  }

  function syncBlockReview(reveal = true) {
    reviewControls.hidden =
      !(frame?.locateBatchBlock || referenceFrame?.locateBatchBlock) || pageMode === 'before'
    if (!review || reviewControls.hidden) return
    const index = blockSelect.selectedIndex
    const visible = frame?.locateBatchBlock?.(index, reveal)
    const referenceVisible = referenceFrame?.locateBatchBlock?.(index, reveal)
    const hiddenDevice =
      visible && referenceVisible === false
        ? comparisonDevice
        : referenceVisible && visible === false
          ? device
          : undefined
    editBlock.disabled = !review.canEdit(index)
    const message = hiddenDevice
      ? text('block_hidden_on').replace('{device}', text(hiddenDevice))
      : !(visible || referenceVisible)
        ? text('block_hidden')
        : editBlock.disabled
          ? text('block_read_only')
          : ''
    if (blockStatus.textContent !== message) blockStatus.textContent = message
    return !!visible && !!referenceVisible
  }
  function revealSelectedBlock() {
    if (syncBlockReview()) readingLink.align()
    else syncStatus.hidden = true
  }
  blockSelect.addEventListener('change', revealSelectedBlock)
  editBlock.addEventListener('click', () => {
    if (!review || !isOpen() || reviewControls.hidden || editBlock.disabled) return
    review.edit(blockSelect.selectedIndex)
  })

  function placeholder(def: BlockDef): ComponentNode {
    return {
      id: createId(),
      type: 'section',
      tagName: 'div',
      content: text('placeholder').replace('{name}', () => def.label),
      style: { padding: '16px', color: '#334155', background: '#f1f5f9' },
    }
  }

  function sample(def: BlockDef): ComponentNode | undefined {
    if (isOpen() && isCurrent?.(def) && def.preview) {
      try {
        const node = def.preview()
        if (isCurrent(def) && node && typeof node.type === 'string') return node
      } catch {
        return undefined
      }
    }
  }

  function readVisibilityIssues(): BlockBatchVisibilityIssue[] {
    if (!review || reviewControls.hidden) return []
    function inspect(
      preview: PreviewFrame | undefined,
      styleDevice: ResponsiveDevice,
      customWidth: number | undefined,
    ) {
      const pixels =
        preview?.getViewportWidth() ?? customWidth ?? BLOCK_PREVIEW_DEVICE_WIDTHS[styleDevice]
      return {
        name: text('visibility_preview')
          .replace('{device}', text(styleDevice))
          .replace('{width}', String(pixels)),
        blocks: preview?.readBatchBlockVisibility?.(),
      }
    }
    const previews = [inspect(frame, device, width)]
    if (comparisonDevice) previews.push(inspect(referenceFrame, comparisonDevice, comparisonWidth))
    const issues: BlockBatchVisibilityIssue[] = []
    for (const [index, candidate] of samples.entries()) {
      const affected: BlockBatchVisibilityIssue['previews'][number][] = []
      for (const preview of previews) {
        const shown = candidate ? preview.blocks?.get(index) : undefined
        if (shown !== true)
          affected.push({ name: preview.name, status: shown === false ? 'hidden' : 'unknown' })
      }
      const option = blockSelect.options[index]
      if (affected.length && option)
        issues.push({ index, name: option.textContent ?? '', previews: affected })
    }
    return issues
  }

  function updateVisibility() {
    visibilityIssues = readVisibilityIssues()
    const hadFocus = doc.activeElement === visibility
    visibility.hidden = !visibilityIssues.length
    const caption = text('visibility').replace('{count}', String(visibilityIssues.length))
    if (visibility.textContent !== caption) visibility.textContent = caption
    visibilityReport?.render(visibilityIssues)
    if (hadFocus && visibility.hidden && !reviewControls.hidden) blockSelect.focus()
  }
  visibility.addEventListener('click', () => {
    if (!isOpen() || visibilityReport || visibility.hidden) return
    updateVisibility()
    if (!visibilityIssues.length) return
    visibilityReport = openBlockBatchVisibility({
      mount: dialogMount,
      trigger: visibility,
      i18n,
      issues: visibilityIssues,
      choose(index) {
        if (!isOpen() || reviewControls.hidden) return
        blockSelect.value = String(index)
        revealSelectedBlock()
        blockSelect.focus()
      },
      fallbackFocus: () => (reviewControls.hidden ? undefined : blockSelect),
      onClose() {
        visibilityReport = undefined
      },
    })
  })

  function syncReading() {
    sync.hidden = !comparisonDevice
    sync.disabled = !frame || !referenceFrame
    const active = linkedScrolling && !sync.disabled && !sync.hidden
    sync.setAttribute('aria-pressed', String(active))
    if (active) readingLink.connect(frame, referenceFrame)
    else readingLink.disconnect()
  }

  function renderComparison(revealBlock = true) {
    const hadFocus = referenceFrame?.viewport === doc.activeElement
    if (!comparisonDevice || layout !== referenceLayout) {
      referenceFrame?.destroy()
      referenceFrame = undefined
      referenceLayout = layout
    }
    const active = !!comparisonDevice
    if (!active) readingLink.setSource('primary')
    stage.toggleAttribute('data-comparing', active)
    comparisonTools.toggleAttribute('data-comparing', active)
    primary.heading.hidden = !active
    const sameDevice = comparisonDevice === device
    primary.caption.textContent = text(sameDevice ? 'primary_preview' : 'device_preview').replace(
      '{device}',
      text(device),
    )
    const widthParent = active ? primary.heading : devices
    if (primaryWidthControl.button.parentElement !== widthParent)
      widthParent.append(primaryWidthControl.button)
    if (active) primary.element.setAttribute('aria-labelledby', primary.caption.id)
    else primary.element.removeAttribute('aria-labelledby')
    reference.element.hidden = !active
    comparisonLabel.hidden = !active
    compare.disabled = !layout && !active
    compare.setAttribute('aria-pressed', String(active))
    hint.hidden = !!review && pageMode === 'sample' && hint.textContent !== text('page_unavailable')
    if (comparisonDevice) {
      reference.caption.textContent = text(
        sameDevice ? 'reference_preview' : 'device_preview',
      ).replace('{device}', text(comparisonDevice))
      reference.element.setAttribute('aria-labelledby', reference.caption.id)
      comparisonSelect.value = comparisonDevice
      try {
        referenceFrame?.setDevice(comparisonDevice, comparisonWidth)
      } catch {
        referenceFrame?.destroy()
        referenceFrame = undefined
      }
      if (layout)
        referenceFrame ??= showFrame(reference.element, layout, comparisonDevice, comparisonWidth)
    }
    primaryWidthControl.button.disabled = !frame
    primaryWidthControl.refresh()
    if (comparisonWidthControl) {
      comparisonWidthControl.button.disabled = !referenceFrame
      comparisonWidthControl.refresh()
    }
    referenceError.hidden = !active || !!referenceFrame
    syncBlockReview(revealBlock)
    updateVisibility()
    syncReading()
    if (!revealBlock) readingLink.align()
    if (hadFocus) (referenceFrame?.viewport ?? compare).focus({ preventScroll: true })
  }

  function setComparison(next?: ResponsiveDevice, nextWidth?: number) {
    if (!isOpen() || !review) return
    comparisonDevice = next
    comparisonWidth = next && nextWidth
    if (next) lastComparison = { device: next, width: nextWidth }
    review.onComparison(next, linkedScrolling, comparisonWidth)
  }

  sync.addEventListener('click', () => {
    if (!isOpen() || sync.hidden || sync.disabled) return
    linkedScrolling = !linkedScrolling
    review?.onComparison(comparisonDevice, linkedScrolling, comparisonWidth)
    syncReading()
  })
  compare.addEventListener('click', () => {
    if (comparisonDevice) setComparison()
    else setComparison(lastComparison?.device ?? defaultComparison(device), lastComparison?.width)
    renderComparison(!linkedScrolling)
  })
  comparisonSelect.addEventListener('change', () => {
    const next = deviceModes.find((mode) => mode === comparisonSelect.value)
    if (!next) return
    setComparison(next)
    renderComparison(!linkedScrolling)
  })

  function setPrimary(next: ResponsiveDevice, nextWidth?: number) {
    if (!isOpen() || !frame || (next === device && nextWidth === width)) return
    try {
      frame.setDevice(next, nextWidth)
    } catch {
      renderLayout()
      return
    }
    const previous = device
    const previousWidth = width
    buttons.get(previous)?.setAttribute('aria-pressed', 'false')
    buttons.get(next)?.setAttribute('aria-pressed', 'true')
    device = next
    width = nextWidth
    onDevice(next, nextWidth)
    if (
      previous !== next &&
      next === comparisonDevice &&
      nextWidth === undefined &&
      comparisonWidth === undefined
    ) {
      setComparison(previous, previousWidth)
    }
    renderComparison(
      previousWidth === undefined &&
        nextWidth === undefined &&
        (!comparisonDevice || !linkedScrolling),
    )
  }

  for (const next of deviceModes) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.textContent = text(next)
    button.setAttribute('aria-pressed', String(next === device))
    button.addEventListener('click', () => setPrimary(next))
    devices.append(button)
    buttons.set(next, button)
  }

  // Each occurrence has its own preview root, including multiple copies of the same draft.
  const samples = picked.map(sample)
  const children = picked.map((def, index) => {
    const node = samples[index] ?? placeholder(def)
    return review ? { ...node } : node
  })
  if (!isOpen()) return
  const sampleRoot: ComponentNode = { id: createId(), type: 'section', children }
  const content = doc.createElement('div')
  content.className = 'sigil-block-batch-preview-content'
  if (review) {
    content.append(reviewControls, stage)
    host.replaceChildren(tools, content)
  } else host.replaceChildren(tools, stage)

  function readSample() {
    return draft ? draft() : sampleRoot
  }

  function renderLayout(sample = readSample()) {
    if (!isOpen()) return
    const hadViewportFocus = frame?.viewport === doc.activeElement
    const hadReviewFocus = reviewControls.contains(doc.activeElement)
    readingLink.disconnect()
    frame?.destroy()
    frame = undefined
    layout = undefined
    let pageUnavailable = false
    if (pageMode !== 'sample' && context) {
      try {
        const page = context.read(children, pageMode)
        if (page) {
          layout = {
            root: page.root,
            page: page.page,
            batchBlocks: review && page.page.incoming,
          }
          frame = showFrame(primary.element, layout, device, width)
        }
      } catch {
        // Keep the sample preview available when a page cannot be projected.
      }
      if (!frame) {
        pageMode = 'sample'
        pageUnavailable = true
      }
    }
    if (!frame && sample) {
      layout = { root: sample, batchBlocks: review && children }
      frame = showFrame(primary.element, layout, device, width)
    }
    primaryError.hidden = !sample || !!frame
    hint.textContent = draft
      ? sample
        ? ''
        : text('empty_draft')
      : text(
          pageUnavailable
            ? 'page_unavailable'
            : pageMode === 'before'
              ? 'before_hint'
              : pageMode === 'after'
                ? 'in_page_hint'
                : picked.length === 1
                  ? 'single'
                  : 'sample',
        )
    pageViews?.render(pageMode, text('in_page'))
    context?.onMode(pageMode)
    for (const button of buttons.values()) button.disabled = !frame
    renderComparison()
    if (hadViewportFocus) (frame?.viewport ?? pageViews?.toggle)?.focus({ preventScroll: true })
    else if (hadReviewFocus && reviewControls.hidden)
      pageViews?.toggle.focus({ preventScroll: true })
  }
  review?.onComparison(comparisonDevice, linkedScrolling, comparisonWidth)
  renderLayout()
  return {
    focusReview() {
      if (!reviewControls.hidden) (editBlock.disabled ? blockSelect : editBlock).focus()
    },
    refreshPlacement() {
      if (pageMode !== 'sample') renderLayout()
    },
    refreshDraft() {
      if (!draft || !isOpen()) return
      const sample = draft()
      if (frame && sample) {
        try {
          frame.setNode(sample)
          return
        } catch {
          // Rebuild through the ordinary preview path.
        }
      }
      renderLayout(sample)
    },
    destroy() {
      visibilityReport?.close(false)
      primaryWidthControl.destroy()
      comparisonWidthControl?.destroy()
      readingLink.disconnect()
      frame?.destroy()
      referenceFrame?.destroy()
      tools.remove()
      reviewControls.remove()
      stage.remove()
      content.remove()
    },
  }
}
