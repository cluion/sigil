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

const devices = ['desktop', 'tablet', 'mobile'] as const
type Caption =
  | ResponsiveDevice
  | 'saved'
  | 'current'
  | 'preview_device'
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
}

const searchCaptions = {
  jump: 'previewJump',
  findComponent: 'previewFindLayer',
  closeSearch: 'previewCloseSearch',
  noComponents: 'previewNoLayers',
  moreComponents: 'previewMoreLayers',
} as const satisfies Record<keyof typeof jumpCaptions, Caption>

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
    text(key: Caption): string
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
  const targets = layers ? batchTargets(reference.root, layers.keys()) : []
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
    pane('saved', reference, change?.before, change?.after, targets),
    pane(
      'current',
      current,
      change?.after,
      change?.before,
      layers ? batchTargets(current.root, layers.keys()) : [],
    ),
  ]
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
  mount.replaceChildren(toolbar, syncStatus, layout)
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
    version: 'saved' | 'current',
    snapshot: SigilDoc,
    location: PageChangeLocation | undefined,
    counterpart: PageChangeLocation | undefined,
    members: readonly ComponentNode[],
  ) {
    const section = doc.createElement('section')
    const title = doc.createElement('h4')
    title.id = 'sigil-change-preview-' + createId()
    section.setAttribute('aria-labelledby', title.id)
    const note = doc.createElement('p')
    note.className = 'sigil-page-change-muted'
    const missingComponent = !location && !!counterpart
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
      : focusTarget(snapshot.root, location, counterpart)
    const indexes = new Map(members.map((member, index) => [member.id, index]))
    let frame: ReturnType<typeof createBlockPreviewFrame> | undefined
    function locate(id: string) {
      const index = indexes.get(id)
      if (index === undefined) note.hidden = !frame
      else frame?.locateBatchBlock?.(index)
    }
    return {
      locate,
      getFrame: () => frame,
      translate() {
        title.textContent = text(version)
        note.textContent = text(missingComponent ? 'preview_missing' : 'previewLayerUnavailable')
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
                readingLink.setSource(version === 'saved' ? 'primary' : 'secondary')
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

  for (const side of panes) side.show(device, currentWidth())
  updateReadingLink()
  translate()
  return {
    readViewport(): PageChangePreviewViewport {
      return { device, widths: [...widths] }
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
      widthControl.destroy()
      navigation?.destroy()
      readingLink.disconnect()
      for (const side of panes) side.destroy()
      mount.replaceChildren()
    },
  }
}
