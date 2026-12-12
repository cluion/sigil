import { createId, type I18n, type ResponsiveDevice, type SigilDoc } from '@cluion/sigil-core'
import {
  createPagePreviewReadingLink,
  createReadOnlyPagePreview,
} from './read-only-page-preview.js'
import {
  readStylesheetSelectorMatches,
  type StylesheetPreviewSelector,
} from './stylesheet-selector-preview.js'
import { formatViewportSize } from './viewport-width.js'

export const stylesheetComparisonLabels = {
  compareDraft: ['對照草稿', 'Compare draft'],
  draftPreviews: ['套用前與草稿對照', 'Before and draft comparison'],
  compareBreakpoint: ['對照規則斷點', 'Compare rule breakpoint'],
  breakpointChoice: ['對照寬度', 'Width pair'],
  singleViewport: ['返回單欄', 'Back to single preview'],
  singleViewportShort: ['單欄', 'Single view'],
  breakpointPreviews: ['規則斷點對照', 'Rule breakpoint comparison'],
  mediaMatches: ['符合媒體條件', 'Media query matches'],
  mediaOutside: ['超出媒體條件', 'Outside the media query'],
  selectorOutside: ['此處未符合選擇器', 'Selector does not match here'],
  selectorInside: ['符合此欄選擇器', 'Selector matches here'],
  breakpointMissing: ['此元件在這個版面不可見', 'Component hidden at this width'],
} as const

export const stylesheetComparisonStyles = `
.sigil-stylesheet-comparison-preview {
  display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;
}
.sigil-stylesheet-comparison-pane {
  display:grid;grid-template-rows:auto 1fr;min-inline-size:0;align-content:start;
  padding:6px;border:1px solid var(--sheet-line);border-radius:6px;
}
.sigil-stylesheet-comparison-pane h3 {margin:0;font:inherit;font-weight:650;}
.sigil-stylesheet-comparison-heading {display:flex;flex-wrap:wrap;gap:4px 8px;align-items:baseline;}
.sigil-stylesheet-comparison-pane :is(p,small,code) {color:var(--sheet-muted);font-size:.875em;overflow-wrap:anywhere;}
.sigil-stylesheet-comparison-pane code {display:block;}
.sigil-stylesheet-comparison-pane p:not([hidden]) {min-block-size:1.4em;}
@media(min-width:601px) {
  @supports(grid-template-rows:subgrid) {
    .sigil-stylesheet-comparison-pane {grid-row:span 2;grid-template-rows:subgrid;row-gap:4px;}
  }
}
@media(max-width:600px) {
  .sigil-stylesheet-comparison-preview {grid-template-columns:minmax(0,1fr);}
  .sigil-stylesheet-comparison-pane {--sigil-block-preview-height:clamp(104px,19dvh,190px);}
}
`

type Matches = ReturnType<typeof readStylesheetSelectorMatches>
type Preview = ReturnType<typeof createReadOnlyPagePreview>
type Anchor = NonNullable<ReturnType<Preview['readAnchor']>>
type Pane = {
  snapshot: SigilDoc
  width: number
  height?: number
  device: ResponsiveDevice
  rule?: StylesheetPreviewSelector
  heading?: 'before' | 'after'
}

export function createStylesheetComparisonPreview(
  mount: HTMLElement,
  options: {
    panes: readonly [Pane, Pane]
    mode: 'breakpoint' | 'draft'
    showSelectors?: boolean
    anchor?: Anchor
    i18n?: I18n
    canvasFrame?: HTMLIFrameElement
    text(
      key: keyof typeof stylesheetComparisonLabels | 'before' | 'after' | 'selectorInvalid',
    ): string
    onMatches?(matches: readonly Matches[]): void
  },
) {
  const { ownerDocument: doc } = mount
  const { mode, text } = options
  const viewport = doc.createElement('div')
  viewport.className = 'sigil-stylesheet-comparison-preview'
  viewport.setAttribute('role', 'group')
  const panes = options.panes.map((config) => {
    const section = doc.createElement('section')
    section.className = 'sigil-stylesheet-comparison-pane'
    const heading = doc.createElement('h3')
    heading.id = 'sigil-stylesheet-comparison-' + createId()
    section.setAttribute('aria-labelledby', heading.id)
    const header = doc.createElement('header')
    const headingRow = doc.createElement('div')
    headingRow.className = 'sigil-stylesheet-comparison-heading'
    headingRow.append(heading)
    if (config.heading) {
      const size = doc.createElement('small')
      size.textContent = formatViewportSize(config.width, config.height)
      headingRow.append(size)
    }
    header.append(headingRow)
    if (options.showSelectors && config.rule) {
      const selector = doc.createElement('code')
      selector.textContent = config.rule.selector
      header.append(selector)
    }
    const status = doc.createElement('p')
    status.setAttribute('role', 'status')
    const frameMount = doc.createElement('div')
    header.append(status)
    section.append(header, frameMount)
    viewport.append(section)
    return {
      config,
      heading,
      frameMount,
      status,
      document: undefined as Document | undefined,
      ready: false,
      matches: undefined as Matches,
      preview: undefined as Preview | undefined,
      visible: false,
    }
  })
  mount.append(viewport)
  let selectedId: string | undefined
  let destroyed = false
  let scheduled = false
  let measured = false
  let frameRequest: number | undefined
  const readingLink =
    mode === 'draft' ? createPagePreviewReadingLink(() => {}, { alignOnConnect: false }) : undefined

  function refresh() {
    viewport.setAttribute(
      'aria-label',
      text(mode === 'draft' ? 'draftPreviews' : 'breakpointPreviews'),
    )
    for (const pane of panes) {
      const { config, heading, matches, status, visible } = pane
      heading.textContent = config.heading
        ? text(config.heading)
        : formatViewportSize(config.width, config.height)
      const message = matches
        ? [
            config.rule?.media?.length
              ? text(matches.mediaMatches ? 'mediaMatches' : 'mediaOutside')
              : '',
            selectedId && !matches.ids.has(selectedId)
              ? text('selectorOutside')
              : selectedId && mode === 'draft'
                ? text('selectorInside')
                : '',
            selectedId && !visible ? text('breakpointMissing') : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : measured && config.rule
          ? text('selectorInvalid')
          : ''
      if (status.textContent !== message) status.textContent = message
      status.hidden = !message
    }
  }

  function syncMatches() {
    if (scheduled || panes.some(({ ready }) => !ready)) return
    scheduled = true
    const measure = () => {
      scheduled = false
      frameRequest = undefined
      if (destroyed) return
      for (const pane of panes) {
        if (pane.document && pane.config.rule) {
          pane.document.documentElement.getBoundingClientRect()
          pane.matches = readStylesheetSelectorMatches(pane.document, pane.config.rule)
        }
      }
      measured = true
      const [first, second] = panes
      readingLink?.connect(first?.preview, second?.preview)
      options.onMatches?.(panes.map(({ matches }) => matches))
      refresh()
    }
    if (doc.defaultView) frameRequest = doc.defaultView.requestAnimationFrame(measure)
    else queueMicrotask(measure)
  }

  function destroy() {
    destroyed = true
    if (frameRequest !== undefined) doc.defaultView?.cancelAnimationFrame(frameRequest)
    readingLink?.disconnect()
    for (const pane of panes) pane.preview?.destroy()
    viewport.remove()
  }

  try {
    for (const pane of panes) {
      const { config } = pane
      pane.preview = createReadOnlyPagePreview(pane.frameMount, config.snapshot, {
        i18n: options.i18n,
        canvasFrame: options.canvasFrame,
        device: config.device,
        viewportWidth: config.width,
        viewportHeight: config.height,
        keepLocatedComponentInView: !!config.rule,
        onRendered(frameDoc) {
          pane.document = frameDoc
          pane.ready = true
          syncMatches()
        },
      })
      if (options.anchor) pane.preview.followAnchor(options.anchor)
    }
  } catch (error) {
    destroy()
    throw error
  }
  refresh()
  return {
    matchesDraft(id: string) {
      const matches = mode === 'draft' ? panes[1]?.matches : undefined
      return !!matches?.mediaMatches && matches.ids.has(id)
    },
    readTargets(id: string) {
      const selector = `[data-sigil-id="${CSS.escape(id)}"]`
      return [
        panes[0]?.document?.querySelector(selector) ?? undefined,
        panes[1]?.document?.querySelector(selector) ?? undefined,
      ] as const
    },
    readAnchor(index: 0 | 1) {
      return mode === 'draft' ? panes[index]?.preview?.readAnchor() : undefined
    },
    locate(id?: string) {
      selectedId = id
      for (const pane of panes) pane.visible = pane.preview?.locateComponent?.(id) ?? false
      refresh()
      return panes.some(({ visible }) => visible)
    },
    refresh,
    destroy,
  }
}
