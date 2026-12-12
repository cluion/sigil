import {
  createId,
  findNode,
  type ComponentNode,
  type I18n,
  type PageChange,
  type PageChangeLocation,
  type ResponsiveDevice,
  type RichTextResolver,
  type SigilDoc,
} from '@cluion/sigil-core'
import {
  BLOCK_PREVIEW_DEVICE_WIDTHS,
  createBlockPreviewFrame,
  createBlockPreviewReadingLink,
  type BlockPreviewPage,
} from './block-preview-frame.js'
import { componentDisplayName } from './component-name.js'
import { createStylePreviewJump, type jumpCaptions } from './style-preview-jump.js'
import { createViewportWidthControl } from './viewport-width-control.js'
import { deviceForViewportWidth, isViewportWidth } from './viewport-width.js'

export const pageChangePreviewStyles = `
.sigil-page-change-preview-toolbar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin-block-end:10px; }
.sigil-page-change-preview-tools { display:flex; flex-wrap:wrap; gap:6px; }
.sigil-page-change-preview-size { display:flex; gap:6px; max-inline-size:100%; }
.sigil-page-change-preview-devices { display:flex; flex-wrap:wrap; gap:6px; }
.sigil-page-change-preview-nav { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:6px; max-inline-size:100%; }
.sigil-page-change-preview-position { display:flex; flex-wrap:wrap; justify-content:center; align-items:baseline; gap:0 8px; padding-inline:4px; text-align:center; }
.sigil-page-change-preview-position small { color:var(--page-change-muted); font-variant-numeric:tabular-nums; }
.sigil-page-change-preview-nav button[aria-disabled=true] { opacity:.55; }
.sigil-page-change-preview-search [role=search] {
  display:grid; gap:6px; margin-block-end:10px; padding:8px;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:6px;
}
.sigil-page-change-preview-search [role=search] > div:first-child {
  display:grid; grid-template-columns:minmax(0,1fr) auto; gap:6px;
}
.sigil-page-change-preview-search input { min-inline-size:0; }
.sigil-page-change-preview-search .sigil-style-preview-jump-results {
  display:grid; gap:4px; max-block-size:min(13rem,27dvh); overflow:auto; overscroll-behavior:contain;
}
.sigil-page-change-preview-search .sigil-style-preview-jump-results button { text-align:start; overflow-wrap:anywhere; }
.sigil-page-change-preview-search .sigil-style-preview-jump-results button:hover { background:var(--sigil-color-accent-soft,#eef2ff); }
.sigil-page-change-preview-versions { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; margin-block-end:8px; }
.sigil-page-change-preview-versions button { min-block-size:44px; font-weight:600; overflow-wrap:anywhere; }
:is(.sigil-page-change-preview-tools,.sigil-page-change-preview-versions) button[aria-pressed=true] { color:var(--sigil-color-accent,#4338ca); background:var(--sigil-color-accent-soft,#eef2ff); border-color:currentColor; }
.sigil-theme-dark :is(.sigil-page-change-preview-tools,.sigil-page-change-preview-versions) button[aria-pressed=true] { color:var(--sigil-color-accent,#a5b4fc); background:var(--sigil-color-accent-soft,#343d61); }
.sigil-page-change-detail .sigil-page-change-sync-status { margin-block-end:8px; }
.sigil-page-change-preview-panes { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
.sigil-page-change-preview-panes section { display:grid; align-content:start; gap:6px; min-inline-size:0; padding:8px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:6px; }
.sigil-page-change-preview-panes h4 { font-size:inherit; }
.sigil-page-change-preview-panes section > div { --sigil-block-preview-height:clamp(160px,44dvh,460px); }
.sigil-page-change-preview-panes [role=region]:focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:-2px; }
@container sigil-page-change (min-width:561px) {
  .sigil-page-change-preview-panes { row-gap:4px; }
  .sigil-page-change-preview-panes section { grid-row:span 4; grid-template-rows:subgrid; }
  .sigil-page-change-preview-panes h4 { grid-row:1; }
  .sigil-page-change-preview-panes section > .sigil-page-change-muted { grid-row:2; }
  .sigil-page-change-preview-panes section > div { grid-row:3; }
  .sigil-page-change-preview-panes section > [role=status] { grid-row:4; }
}
.sigil-page-change-preview-panes[data-single-pane] { grid-template-columns:minmax(0,1fr); }
.sigil-page-change-preview-panes[data-single-pane] section { grid-column:1; grid-row:1 / span 3; grid-template-rows:subgrid; }
.sigil-page-change-preview-panes[data-single-pane] section[inert] { visibility:hidden; }
.sigil-page-change-preview-panes[data-single-pane] h4 { position:absolute; inline-size:1px; block-size:1px; clip-path:inset(50%); overflow:hidden; }
.sigil-page-change-preview-panes[data-single-pane] section > .sigil-page-change-muted { grid-row:1; }
.sigil-page-change-preview-panes[data-single-pane] section > div { grid-row:2; --sigil-block-preview-height:clamp(148px,29dvh,310px); }
.sigil-page-change-preview-panes[data-single-pane] section > [role=status] { grid-row:3; }
@container sigil-page-change (max-width:560px) {
  .sigil-page-change-preview-nav { flex-basis:100%; }
  .sigil-page-change-preview-position { flex-direction:column; align-items:center; line-height:1.3; }
  .sigil-page-change-preview-search input { font-size:16px; }
}
@container sigil-page-change (max-width:420px) {
  .sigil-page-change-preview-tools { inline-size:100%; }
  .sigil-page-change-preview-size { display:grid; flex-basis:100%; grid-template-columns:minmax(0,1fr) auto; }
  .sigil-page-change-preview-devices { flex-wrap:nowrap; gap:4px; }
  .sigil-page-change-preview-devices button { flex:1 1 auto; padding-inline:3px; font-size:.9375em; overflow-wrap:anywhere; }
}
`

const devices = ['desktop', 'tablet', 'mobile'] as const
const singlePaneWidth = 528
type PreviewVersion = 'saved' | 'current'
export type PageChangePreviewCaption =
  | ResponsiveDevice
  | 'saved'
  | 'current'
  | 'preview_device'
  | 'previewVersions'
  | 'previewWidth'
  | 'preview_missing'
  | 'preview_failed'
  | 'previewSync'
  | 'previewSyncMissing'
  | 'previewLayers'
  | 'previewLayerPosition'
  | 'previewPrevious'
  | 'previewNext'
  | 'previewPreviousLayer'
  | 'previewNextLayer'
  | 'previewLayerUnavailable'
  | 'previewBatchMissing'
  | 'previewBatchRemoved'
  | 'previewJump'
  | 'previewFindLayer'
  | 'previewFindHint'
  | 'previewCloseSearch'
  | 'previewNoLayers'
  | 'previewMoreLayers'

export type PageChangePreviewTarget =
  | { change: PageChange; layers?: never; describePath?: never }
  | {
      change?: never
      layers: ReadonlyMap<string, PageChangeLocation>
      describePath(location: PageChangeLocation): string
    }

export interface PageChangePreviewViewport {
  device: ResponsiveDevice
  widths: readonly (readonly [ResponsiveDevice, number])[]
  version?: PreviewVersion
}

const searchCaptions = {
  jump: 'previewJump',
  findComponent: 'previewFindLayer',
  closeSearch: 'previewCloseSearch',
  noComponents: 'previewNoLayers',
  moreComponents: 'previewMoreLayers',
} as const satisfies Record<keyof typeof jumpCaptions, PageChangePreviewCaption>

function focusTarget(
  root: SigilDoc['root'],
  location?: PageChangeLocation,
  counterpart?: PageChangeLocation,
): BlockPreviewPage['focus'] {
  if (location) {
    const node = location.node
    const picture = node.tagName?.toLowerCase() === 'source' ? location.parent?.node : node
    const image =
      picture?.tagName?.toLowerCase() === 'picture'
        ? picture.children?.find(
            (child) =>
              child.tagName?.toLowerCase() === 'img' || (!child.tagName && child.type === 'image'),
          )
        : undefined
    return { node: image ?? node, outline: true }
  }
  for (let ancestor = counterpart?.parent; ancestor; ancestor = ancestor.parent) {
    const node = findNode(root, ancestor.node.id)
    if (node) return { node, outline: false }
  }
}

function batchTargets(root: ComponentNode, ids: Iterable<string>): ComponentNode[] {
  const remaining = new Set(ids)
  const nodes: ComponentNode[] = []
  function collect(node: ComponentNode) {
    if (!remaining.size) return
    if (remaining.delete(node.id)) nodes.push(node)
    node.children?.forEach(collect)
  }
  collect(root)
  return nodes
}

export function openPageChangePreview(
  options: {
    mount: HTMLElement
    reference: SigilDoc
    current: SigilDoc
    context?: { canvasFrame?: HTMLIFrameElement; device?: ResponsiveDevice; viewportWidth?: number }
    initialViewport?: PageChangePreviewViewport
    initialTarget?: { id: string; index: number }
    linkedScroll?: boolean
    keepFocusInView?: boolean
    i18n?: I18n
    richText?: Pick<RichTextResolver, 'supports'>
    text(key: PageChangePreviewCaption): string
  } & PageChangePreviewTarget,
) {
  const { mount, reference, current, change, layers, describePath, context, i18n, richText, text } =
    options
  const doc = mount.ownerDocument
  const toolbar = doc.createElement('div')
  toolbar.className = 'sigil-page-change-preview-toolbar'
  const tools = doc.createElement('div')
  tools.className = 'sigil-page-change-preview-tools'
  const sizeTools = doc.createElement('div')
  sizeTools.className = 'sigil-page-change-preview-size'
  const controls = doc.createElement('div')
  controls.className = 'sigil-page-change-preview-devices'
  controls.setAttribute('role', 'group')
  const layout = doc.createElement('div')
  layout.className = 'sigil-page-change-preview-panes'
  const versionControls = doc.createElement('div')
  versionControls.className = 'sigil-page-change-preview-versions'
  versionControls.setAttribute('role', 'group')
  versionControls.hidden = true
  const sync = doc.createElement('button')
  sync.type = 'button'
  const syncStatus = doc.createElement('p')
  syncStatus.className = 'sigil-page-change-sync-status sigil-page-change-muted'
  syncStatus.setAttribute('role', 'status')
  syncStatus.hidden = true
  const readingLink = createBlockPreviewReadingLink(
    (matched) => {
      syncStatus.hidden = matched
    },
    { alignOnConnect: false },
  )
  let linked = options.linkedScroll ?? false
  let version = options.initialViewport?.version ?? 'current'
  let compact = false
  const beforeTargets = layers ? batchTargets(reference.root, layers.keys()) : []
  const afterTargets = layers ? batchTargets(current.root, layers.keys()) : []
  const afterIds = new Set(afterTargets.map(({ id }) => id))
  const targets = [...afterTargets, ...beforeTargets.filter(({ id }) => !afterIds.has(id))]
  let targetIndex = 0
  if (options.initialTarget && targets.length) {
    const matching = targets.findIndex(({ id }) => id === options.initialTarget?.id)
    targetIndex =
      matching < 0 ? Math.min(options.initialTarget.index, targets.length - 1) : matching
  }
  let device =
    options.initialViewport?.device ??
    context?.device ??
    (doc.documentElement.clientWidth <= 480 ? 'mobile' : 'desktop')
  const sourceWidth = context?.viewportWidth
  const canvasWidth =
    sourceWidth !== undefined && isViewportWidth(sourceWidth) ? sourceWidth : undefined
  const widths = new Map<ResponsiveDevice, number>(options.initialViewport?.widths)
  if (!options.initialViewport && canvasWidth !== undefined && context?.device)
    widths.set(context.device, canvasWidth)
  const currentWidth = () => widths.get(device) ?? BLOCK_PREVIEW_DEVICE_WIDTHS[device]
  const panes = [
    pane('saved', reference, change?.before, change?.after, beforeTargets),
    pane('current', current, change?.after, change?.before, afterTargets),
  ]
  versionControls.append(...panes.map((side) => side.button))
  const widthControl = createViewportWidthControl({
    mount: mount.closest('dialog') ?? mount,
    i18n,
    getTitle: () => text('previewWidth'),
    observeWidthOf: mount,
    getCurrentWidth: currentWidth,
    getViewportWidth: () => widths.get(device) ?? null,
    getReferenceWidth: () => canvasWidth ?? null,
    setViewportWidth(width) {
      const next = deviceForViewportWidth(width)
      widths.set(next, width)
      setViewport(next)
    },
    resetViewportWidth() {
      widths.delete(device)
      setViewport(device)
    },
  })
  sizeTools.append(controls, widthControl.button)
  tools.append(sizeTools, sync)
  toolbar.append(tools)
  mount.replaceChildren(toolbar, syncStatus, versionControls, layout)
  const navigation =
    layers && targets.length > 1 ? createNavigation(layers, describePath) : undefined
  const buttons = devices.map((size) => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.addEventListener('click', () => {
      if (size !== device) setViewport(size)
    })
    controls.append(button)
    return { size, button }
  })
  sync.addEventListener('click', () => {
    linked = !linked
    updateReadingLink()
    readingLink.align()
  })

  function updatePaneVisibility() {
    const active = doc.activeElement
    const activePane = panes.find((side) => side.section.contains(active))
    const activeControl = panes.find((side) => side.button === active)
    const selectedPane = panes.find((side) => side.version === version)!
    if (compact) readingLink.setSource(version === 'saved' ? 'primary' : 'secondary')
    versionControls.hidden = !compact
    layout.toggleAttribute('data-single-pane', compact)
    for (const side of panes) {
      side.section.inert = compact && side !== selectedPane
      side.button.setAttribute('aria-pressed', String(side === selectedPane))
    }
    if (compact && activePane && activePane !== selectedPane)
      selectedPane.button.focus({ preventScroll: true })
    else if (!compact && activeControl)
      (activeControl.getFrame()?.viewport ?? controls.querySelector('button'))?.focus({
        preventScroll: true,
      })
  }

  function fitLayout() {
    const width = mount.clientWidth
    if (!width) return
    const next = width <= singlePaneWidth
    if (next === compact) return
    compact = next
    if (compact) {
      const focused = panes.find(({ section }) => section.contains(doc.activeElement))
      if (focused) version = focused.version
    }
    updatePaneVisibility()
  }

  function setViewport(next: ResponsiveDevice) {
    device = next
    for (const side of panes) side.show(device, currentWidth())
    updateReadingLink()
    readingLink.align()
    translate()
  }

  function updateReadingLink() {
    const [referencePane, currentPane] = panes
    const before = referencePane?.getFrame()
    const after = currentPane?.getFrame()
    sync.disabled = !before || !after
    sync.setAttribute('aria-pressed', String(linked && !sync.disabled))
    if (linked) readingLink.connect(before, after)
    else readingLink.disconnect()
  }

  function createNavigation(
    locations: ReadonlyMap<string, PageChangeLocation>,
    describe: (location: PageChangeLocation) => string,
  ) {
    const group = doc.createElement('div')
    group.className = 'sigil-page-change-preview-nav'
    group.setAttribute('role', 'group')
    const position = doc.createElement('p')
    position.className = 'sigil-page-change-preview-position'
    position.setAttribute('role', 'status')
    position.setAttribute('aria-atomic', 'true')
    const count = doc.createElement('small')
    const label = doc.createElement('strong')
    position.append(count, ' ', label)
    const previous = doc.createElement('button')
    const next = doc.createElement('button')
    previous.type = next.type = 'button'
    group.append(previous, position, next)
    toolbar.append(group)
    const trigger = doc.createElement('button')
    trigger.type = 'button'
    tools.append(trigger)
    const search = doc.createElement('div')
    search.className = 'sigil-page-change-preview-search'
    mount.insertBefore(search, layout)
    const jump = createStylePreviewJump(search, trigger, (key) => text(searchCaptions[key]), goTo, {
      minimumTargets: 2,
      includeIds: true,
      placeholder: () => text('previewFindHint'),
    })

    function goTo(index: number) {
      const target = targets[index]
      if (!target) return
      targetIndex = index
      for (const side of panes) side.locate(target.id)
      syncStatus.hidden = true
      updatePosition()
    }
    function updatePosition() {
      const target = targets[targetIndex]!
      count.textContent = text('previewLayerPosition')
        .replace('{index}', String(targetIndex + 1))
        .replace('{total}', String(targets.length))
      label.textContent = componentDisplayName(target, {
        i18n,
        richText,
        root: target === reference.root,
      })
      previous.setAttribute('aria-disabled', String(targetIndex === 0))
      next.setAttribute('aria-disabled', String(targetIndex === targets.length - 1))
    }
    previous.addEventListener('click', () => goTo(targetIndex - 1))
    next.addEventListener('click', () => goTo(targetIndex + 1))
    return {
      destroy: jump.destroy,
      translate() {
        group.setAttribute('aria-label', text('previewLayers'))
        previous.textContent = text('previewPrevious')
        previous.setAttribute('aria-label', text('previewPreviousLayer'))
        next.textContent = text('previewNext')
        next.setAttribute('aria-label', text('previewNextLayer'))
        updatePosition()
        const paths = targets.map(({ id }) => ({ id, path: describe(locations.get(id)!) }))
        const duplicatePaths = new Set<string>()
        const known = new Set<string>()
        for (const { path } of paths) {
          if (known.has(path)) duplicatePaths.add(path)
          known.add(path)
        }
        jump.update(
          paths.map((target) =>
            duplicatePaths.has(target.path)
              ? { ...target, path: target.path + ' · ' + target.id }
              : target,
          ),
        )
      },
    }
  }

  function pane(
    key: PreviewVersion,
    snapshot: SigilDoc,
    location: PageChangeLocation | undefined,
    counterpart: PageChangeLocation | undefined,
    members: readonly ComponentNode[],
  ) {
    const section = doc.createElement('section')
    section.id = 'sigil-change-preview-' + createId()
    const button = doc.createElement('button')
    button.type = 'button'
    button.setAttribute('aria-controls', section.id)
    button.addEventListener('click', () => {
      version = key
      updatePaneVisibility()
    })
    const title = doc.createElement('h4')
    title.id = section.id + '-title'
    section.setAttribute('aria-labelledby', title.id)
    const note = doc.createElement('p')
    note.className = 'sigil-page-change-muted'
    const batchLocation = targets.length === 1 ? layers?.get(targets[0]!.id) : undefined
    const missingComponent = (!location && !!counterpart) || (!!batchLocation && !members.length)
    const missingCaption = key === 'current' && layers ? 'previewBatchRemoved' : 'preview_missing'
    let noteCaption: PageChangePreviewCaption = missingComponent
      ? missingCaption
      : 'previewLayerUnavailable'
    note.hidden = !missingComponent
    const surface = doc.createElement('div')
    const status = doc.createElement('p')
    status.setAttribute('role', 'status')
    status.hidden = true
    section.append(title, note, surface, status)
    layout.append(section)
    const [node, ...others] = members
    const focus = node
      ? { node, others, outline: true, openDisclosures: options.keepFocusInView }
      : focusTarget(snapshot.root, location, counterpart ?? batchLocation)
    const indexes = new Map(members.map((member, index) => [member.id, index]))
    let frame: ReturnType<typeof createBlockPreviewFrame> | undefined
    function locate(id: string) {
      const index = indexes.get(id)
      noteCaption =
        index === undefined
          ? key === 'current'
            ? 'previewBatchRemoved'
            : 'previewBatchMissing'
          : 'previewLayerUnavailable'
      note.textContent = text(noteCaption)
      if (index === undefined) {
        frame?.locateBatchBlock?.(-1, false)
        const container = focusTarget(snapshot.root, undefined, layers?.get(id))
        frame?.locateComponent?.(container?.node.id)
        note.hidden = !frame
      } else {
        frame?.locateComponent?.()
        frame?.locateBatchBlock?.(index)
      }
    }
    return {
      section,
      button,
      version: key,
      locate,
      getFrame: () => frame,
      translate() {
        title.textContent = button.textContent = text(key)
        note.textContent = text(noteCaption)
        status.textContent = frame ? '' : text('preview_failed')
        status.hidden = !!frame
      },
      show(size: ResponsiveDevice, width: number) {
        try {
          if (frame) frame.setDevice(size, width)
          else {
            frame = createBlockPreviewFrame(surface, snapshot.root, {
              device: size,
              viewportWidth: width,
              i18n,
              canvasFrame: context?.canvasFrame,
              preserveComponentIds: true,
              keepLocatedComponentInView: options.keepFocusInView,
              onReadingInteraction() {
                readingLink.setSource(key === 'saved' ? 'primary' : 'secondary')
              },
              page: {
                meta: snapshot.meta,
                stylesheets: snapshot.stylesheets,
                focus,
              },
              ...(targets.length > 1 && {
                batchBlocks: members,
                batchLocation: {
                  openDisclosures: true,
                  onVisibility(visible) {
                    note.hidden = visible
                  },
                },
              }),
            })
            if (targets.length > 1) locate(targets[targetIndex]!.id)
            else if (options.keepFocusInView && focus) frame.locateComponent?.(focus.node.id)
          }
        } catch {
          frame?.destroy()
          frame = undefined
          note.hidden = !missingComponent
        }
      },
      destroy() {
        frame?.destroy()
      },
    }
  }

  function translate() {
    controls.setAttribute('aria-label', text('preview_device'))
    versionControls.setAttribute('aria-label', text('previewVersions'))
    sync.textContent = text('previewSync')
    syncStatus.textContent = text('previewSyncMissing')
    for (const { size, button } of buttons) {
      button.textContent = text(size)
      button.setAttribute('aria-pressed', String(size === device))
    }
    navigation?.translate()
    for (const side of panes) side.translate()
    widthControl.refresh()
  }

  fitLayout()
  const ResizeObserver = doc.defaultView?.ResizeObserver
  const resize = ResizeObserver && new ResizeObserver(fitLayout)
  resize?.observe(mount)
  for (const side of panes) side.show(device, currentWidth())
  updateReadingLink()
  translate()
  return {
    readViewport(): PageChangePreviewViewport {
      return { device, widths: [...widths], version }
    },
    isScrollLinked: () => linked,
    getTarget() {
      const target = targets[targetIndex]
      if (target) return { id: target.id, index: targetIndex }
    },
    focus() {
      buttons.find(({ size }) => size === device)?.button.focus()
    },
    translate,
    destroy() {
      resize?.disconnect()
      widthControl.destroy()
      navigation?.destroy()
      readingLink.disconnect()
      for (const side of panes) side.destroy()
      mount.replaceChildren()
    },
  }
}
