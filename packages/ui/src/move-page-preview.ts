import {
  cloneWithNewIds,
  findNode,
  resolveHtmlIdConflicts,
  updateNode,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type SigilDoc,
} from '@cluion/sigil-core'
import { createBlockPreviewFrame, type BlockPreviewPage } from './block-preview-frame.js'
import { subscribeLocale, uiText } from './i18n.js'
import { cloneSiblingCopies, isSiblingCopyCount } from './sibling-transfer.js'
import { deviceLabel } from './style-device.js'

const labels = {
  open: ['預覽版面', 'Preview layout'],
  before: ['放置前', 'Before placement'],
  after: ['放置後', 'After placement'],
  beforeShort: ['放置前', 'Before'],
  afterShort: ['放置後', 'After'],
  phases: ['放置前後', 'Before and after placement'],
  back: ['返回放置設定', 'Back to placement settings'],
  backShort: ['返回設定', 'Back to settings'],
  changed: [
    '頁面已變更。請核對放置設定後重新預覽。',
    'The page changed. Review the placement and preview again.',
  ],
  unavailable: ['目前無法顯示放置預覽。', 'The placement preview is unavailable.'],
} as const

export function movePagePreviewText(
  doc: Document,
  i18n: I18n | undefined,
  key: keyof typeof labels,
) {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return uiText(i18n, 'move.layout_' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
}

export const movePagePreviewStyles = `
:is(.sigil-move-dialog,.sigil-layer-paste)[data-layout-preview] { inline-size:min(66rem,calc(100% - 20px)); }
.sigil-move-settings:not([hidden]) { display:contents; }
.sigil-move-layout-preview { display:grid; gap:8px; min-inline-size:0; }
.sigil-move-layout-toolbar,.sigil-move-layout-phases { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
.sigil-move-layout-toolbar small { color:var(--move-muted); }
.sigil-move-layout-toolbar > button { margin-inline-start:auto; }
.sigil-move-layout-phases button[aria-pressed=true] {
  background:var(--move-tint); color:var(--move-accent); border-color:currentColor; font-weight:600;
}
.sigil-move-layout-viewport { min-inline-size:0; --sigil-block-preview-height:clamp(155px,48dvh,520px); }
.sigil-move-layout-feedback:empty { display:none; }
@media (max-width:480px) {
  .sigil-move-layout-toolbar { display:grid; grid-template-columns:minmax(0,1fr) auto; }
  .sigil-move-layout-phases { grid-column:1/-1; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); }
  .sigil-move-layout-toolbar > button { margin-inline-start:0; justify-self:end; }
  .sigil-move-layout-viewport { --sigil-block-preview-height:clamp(135px,42dvh,360px); }
}
`

type Phase = 'before' | 'after'
type PageProjection = { root: ComponentNode; focus: NonNullable<BlockPreviewPage['focus']> }

export function projectMovePage(
  root: ComponentNode,
  source: ComponentNode,
  target: ComponentNode,
  members: readonly ComponentNode[],
  index: number,
  mode: 'move' | 'copy',
  copyCount = 1,
): Record<Phase, PageProjection> | undefined {
  if (!members.length || index < 0 || (mode === 'copy' && !isSiblingCopyCount(copyCount))) return
  const movedIds = new Set(members.map(({ id }) => id))
  const siblings = (target.children ?? []).filter(
    (child) => mode === 'copy' || !movedIds.has(child.id),
  )
  const before = {
    root,
    focus: { node: siblings[index] ?? siblings[index - 1] ?? target, outline: false },
  }
  const remaining =
    mode === 'move'
      ? updateNode(root, source.id, {
          children: source.children?.filter((child) => !movedIds.has(child.id)) ?? [],
        })
      : root
  const destination = findNode(remaining, target.id)
  if (!destination) return
  const children = destination.children ?? []
  if (index > children.length) return
  let inserted = members
  if (mode === 'copy') {
    inserted =
      members.length === 1 && copyCount === 1
        ? [resolveHtmlIdConflicts(cloneWithNewIds(members[0]!), root)]
        : cloneSiblingCopies(members, root, undefined, copyCount)
  }
  return {
    before,
    after: {
      root: updateNode(remaining, target.id, {
        children: [...children.slice(0, index), ...inserted, ...children.slice(index)],
      }),
      focus: { node: inserted[0]!, outline: true, others: inserted.slice(1) },
    },
  }
}

export function createMovePagePreview(
  host: HTMLElement,
  options: {
    pages: Record<Phase, PageProjection>
    canvasFrame: HTMLIFrameElement
    device: ResponsiveDevice
    width: number
    document: Pick<SigilDoc, 'meta' | 'stylesheets'>
    i18n?: I18n
    onBack(): void
  },
) {
  const { pages, canvasFrame, device, width, document, i18n } = options
  const doc = host.ownerDocument
  const text = (key: keyof typeof labels) => movePagePreviewText(doc, i18n, key)
  const toolbar = doc.createElement('div')
  toolbar.className = 'sigil-move-layout-toolbar'
  const phases = doc.createElement('div')
  phases.className = 'sigil-move-layout-phases'
  phases.setAttribute('role', 'group')
  const detail = doc.createElement('small')
  const back = doc.createElement('button')
  back.type = 'button'
  back.addEventListener('click', options.onBack)
  const viewport = doc.createElement('div')
  viewport.className = 'sigil-move-layout-viewport'
  const notice = doc.createElement('p')
  notice.className = 'sigil-move-layout-feedback'
  notice.setAttribute('role', 'status')
  toolbar.append(phases, detail, back)
  host.append(toolbar, viewport, notice)
  let phase: Phase = 'after'
  let frame: ReturnType<typeof createBlockPreviewFrame> | undefined
  let unavailable = false
  const controls = (['before', 'after'] as const).map((value) => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.addEventListener('click', () => {
      if (phase !== value) render(value)
    })
    phases.append(button)
    return { value, button }
  })

  function translate() {
    phases.setAttribute('aria-label', text('phases'))
    for (const { value, button } of controls) {
      button.textContent = text(value === 'before' ? 'beforeShort' : 'afterShort')
      button.setAttribute('aria-label', text(value))
    }
    detail.textContent = deviceLabel(device, i18n) + ' · ' + width + ' px'
    back.textContent = text('backShort')
    back.setAttribute('aria-label', text('back'))
    notice.textContent = unavailable ? text('unavailable') : ''
  }

  function render(next: Phase) {
    frame?.destroy()
    frame = undefined
    phase = next
    unavailable = false
    const { root, focus } = pages[phase]
    try {
      frame = createBlockPreviewFrame(viewport, root, {
        device,
        canvasFrame,
        i18n,
        page: { ...document, viewportWidth: width, focus },
      })
    } catch {
      unavailable = true
    }
    for (const { value, button } of controls)
      button.setAttribute('aria-pressed', String(value === phase))
    translate()
  }

  const stopLocale = subscribeLocale(i18n, translate)
  render(phase)
  return {
    firstControl: controls[0]!.button,
    focus: () => back.focus({ preventScroll: true }),
    destroy() {
      frame?.destroy()
      stopLocale()
      host.replaceChildren()
    },
  }
}
