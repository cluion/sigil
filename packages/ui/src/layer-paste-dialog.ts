import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type PageLinkCatalog,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { acceptsFlowComponents } from './flow-container.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  createTransferDestinationHistory,
  rememberTransferDestination,
  transferDestinationHistoryStyles,
} from './transfer-destination-history.js'
import {
  layerPasteIndex,
  pasteLayerClipboard,
  prepareLayerPaste,
  projectLayerPaste,
  type LayerClipboard,
  type LayerClipboardSnapshot,
  type LayerPastePlacement,
  type LayerPastePlan,
  type LayerPasteTarget,
} from './layer-clipboard.js'
import {
  inspectLayerPasteLinks,
  resolveLayerPasteLinkChoice,
  retargetLayerPasteLinks,
  type LayerPasteLinkChoice,
  type LayerPasteLinkGroup,
} from './layer-paste-links.js'
import {
  inspectLayerPasteReferences,
  retargetLayerPasteReference,
} from './layer-paste-references.js'
import {
  describeDestinations,
  destinationMatches,
  placementLabel,
  placementName,
  searchableComponent,
  searchTerms,
  type Destination,
} from './move-destinations.js'
import {
  createMovePagePreview,
  movePagePreviewStyles,
  movePagePreviewText,
} from './move-page-preview.js'
import { createMovePlacementPreview, movePlacementPreviewStyles } from './move-placement-preview.js'
import { siblingText } from './move-source-picker.js'
import { openPageIdReferenceDialog } from './page-id-reference-dialog.js'
import { createPageLinkAction } from './page-link-picker.js'
import type { PageIdReferenceIssue, PageIdReferenceReport } from './page-id-references.js'
import type { SiblingTransferResult } from './sibling-transfer.js'
import { createTransferDestinationContext } from './transfer-destination-context.js'
import { createTransferSourceContext } from './transfer-source-context.js'
import {
  addTransferSearchHint,
  createTransferSearch,
  transferSearchHintText,
  transferSearchStyles,
} from './transfer-search.js'
import { deviceForViewportWidth } from './viewport-width.js'

const styles = `
.sigil-layer-paste {
  --move-accent:var(--sigil-color-accent,#4338ca); --move-tint:var(--sigil-color-accent-soft,#eef2ff);
  --move-muted:var(--sigil-color-muted,#475569); --move-on-accent:#fff;
  --move-surface:var(--sigil-color-surface,#fff);
  box-sizing:border-box; width:min(28rem,calc(100% - 24px)); max-height:calc(100dvh - 24px);
  padding:0; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  color:var(--sigil-color-text,#0f172a); background:var(--move-surface);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
  overflow:hidden;
}
.sigil-layer-paste.sigil-theme-dark {
  color-scheme:dark; --move-surface:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f1f5f9);
  --move-accent:var(--sigil-color-accent,#a5b4fc); --move-tint:var(--sigil-color-accent-soft,#343557);
  --move-muted:var(--sigil-color-muted,#bac7d7); --move-on-accent:#111827;
}
.sigil-layer-paste::backdrop { background:#0f172a70; }
.sigil-layer-paste [hidden] { display:none; }
.sigil-layer-paste-field { display:grid; min-width:0; gap:4px; }
.sigil-layer-paste form { display:flex; flex-direction:column; max-height:calc(100dvh - 26px); }
.sigil-layer-paste-body {
  display:grid; align-content:start; gap:12px; min-height:0;
  padding:10px 16px 16px; overflow:auto; overscroll-behavior:contain;
}
.sigil-layer-paste :is(h2,p) { margin:0; overflow-wrap:anywhere; }
.sigil-layer-paste h2 {
  flex:none; padding:12px 16px; border-block-end:1px solid var(--sigil-color-border,#cbd5e1);
  font-size:1.125rem;
}
.sigil-layer-paste :is(input,select,button) {
  box-sizing:border-box; min-width:0; min-height:36px; padding:4px 8px; font:inherit; color:inherit;
  background:transparent; border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
}
.sigil-layer-paste :is(input,select,button,[role=region]):focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
.sigil-layer-paste-settings:not([hidden]) {display:contents;}
.sigil-layer-paste-actions {
  display:flex; flex:none; flex-wrap:wrap; justify-content:flex-end; gap:8px; padding:8px 16px;
  background:var(--move-surface); border-block-start:1px solid var(--sigil-color-border,#cbd5e1);
}
.sigil-layer-paste .sigil-layer-paste-confirm:not(:disabled) {
  background:var(--move-accent); color:var(--sigil-color-on-accent,var(--move-on-accent));
  border-color:transparent; font-weight:600;
}
.sigil-layer-paste button:disabled { opacity:.55; }
.sigil-layer-paste [role=status]:empty { display:none; }
.sigil-layer-paste select { width:100%; }
.sigil-layer-paste-copy-field { flex:none; padding:8px 16px; border-block-end:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-layer-paste[data-layout-preview] .sigil-layer-paste-copy-field { display:none; }
.sigil-layer-paste .sigil-layer-paste-copy {
  appearance:none; padding-inline-end:24px; text-overflow:ellipsis;
  background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),
    linear-gradient(135deg,currentColor 50%,transparent 50%);
  background-position:right 12px center,right 8px center;
  background-size:4px 4px; background-repeat:no-repeat;
}
@media (forced-colors:active) {
  .sigil-layer-paste .sigil-layer-paste-copy { appearance:auto; background-image:none; }
}
.sigil-layer-paste-more { justify-self:start; }
.sigil-layer-paste-links {
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:8px; min-width:0;
}
.sigil-layer-paste-links > summary { padding:8px 10px; font-weight:600; cursor:pointer; }
.sigil-layer-paste-links > summary:focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:-2px; }
.sigil-layer-paste-link-list {
  display:grid; gap:8px; max-height:min(40dvh,18rem); overflow:auto; overscroll-behavior:contain;
  padding:0 10px 10px; margin:0; list-style:none;
}
.sigil-layer-paste-link-list li { display:grid; gap:4px; min-width:0; overflow-wrap:anywhere; }
.sigil-layer-paste-link-list li + li { padding-block-start:8px; border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-layer-paste-link-list small,.sigil-layer-paste-link-note { color:var(--move-muted); }
.sigil-layer-paste-page-link { justify-self:start; }
.sigil-layer-paste-link-changes { margin:0; padding-inline-start:1.3em; overflow-wrap:anywhere; }
.sigil-layer-paste-references { display:grid; justify-items:start; gap:6px; }
.sigil-layer-paste-references > p { color:var(--move-muted); }
.sigil-layer-paste-reference-actions { display:flex; flex-wrap:wrap; gap:6px; }
@media (pointer:coarse), (max-width:480px) {
  .sigil-layer-paste :is(input,select,button) { min-height:44px; }
  .sigil-layer-paste-links > summary { box-sizing:border-box; min-height:44px; }
}
${transferSearchStyles}
${transferDestinationHistoryStyles}
${movePlacementPreviewStyles}
${movePagePreviewStyles}
`

export function openLayerPasteDialog(options: {
  engine: Engine
  trigger: HTMLElement
  snapshot: LayerClipboardSnapshot
  recent?: readonly LayerClipboardSnapshot[]
  initialPlacement?: LayerPasteTarget
  i18n?: I18n
  linkPages?: PageLinkCatalog
  richText?: Pick<RichTextResolver, 'supports'>
  getCanvasDocument?: () => Document | null
  getDevice?: () => ResponsiveDevice
  validatePaste?: LayerClipboard['validatePaste']
  onClose(result?: SiblingTransferResult): void
}): () => void {
  const { engine, trigger, richText, i18n } = options
  const copies = [options.snapshot, ...(options.recent ?? [])]
  let copyIndex = 0
  let snapshot = options.snapshot
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-paste'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-paste-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const summary = doc.createElement('p')
  summary.hidden = copies.length > 1
  const copy = doc.createElement('select')
  copy.className = 'sigil-layer-paste-copy'
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  const destination = doc.createElement('select')
  const position = doc.createElement('select')
  const option = (value: string, text = '') => {
    const item = doc.createElement('option')
    item.value = value
    item.textContent = text
    return item
  }
  const end = option('end')
  const start = option('start')
  const before = option('before')
  const after = option('after')
  position.append(end, start, before, after)
  const searchAnchor = doc.createElement('input')
  searchAnchor.type = 'search'
  searchAnchor.autocomplete = 'off'
  const anchor = doc.createElement('select')
  const moreAnchors = doc.createElement('button')
  moreAnchors.type = 'button'
  moreAnchors.className = 'sigil-layer-paste-more'
  const placementPreview = createMovePlacementPreview(doc, i18n)
  placementPreview.element.id = title.id + '-preview'
  const linkReview = doc.createElement('details')
  linkReview.className = 'sigil-layer-paste-links'
  linkReview.hidden = true
  const linkSummary = doc.createElement('summary')
  linkSummary.id = title.id + '-links'
  const linkList = doc.createElement('ul')
  linkList.className = 'sigil-layer-paste-link-list'
  linkReview.append(linkSummary, linkList)
  const layoutLinkNote = doc.createElement('p')
  layoutLinkNote.className = 'sigil-layer-paste-link-note'
  const layoutLinkChanges = doc.createElement('ul')
  layoutLinkChanges.className = 'sigil-layer-paste-link-changes'
  const referenceReview = doc.createElement('section')
  referenceReview.className = 'sigil-layer-paste-references'
  referenceReview.hidden = true
  const referenceNote = doc.createElement('p')
  referenceNote.id = title.id + '-references'
  const referenceActions = doc.createElement('div')
  referenceActions.className = 'sigil-layer-paste-reference-actions'
  const openReferences = doc.createElement('button')
  openReferences.type = 'button'
  openReferences.setAttribute('aria-haspopup', 'dialog')
  openReferences.setAttribute('aria-describedby', referenceNote.id)
  const resetReferences = doc.createElement('button')
  resetReferences.type = 'button'
  referenceActions.append(openReferences, resetReferences)
  referenceReview.append(referenceNote, referenceActions)
  const layoutReferenceNote = doc.createElement('p')
  layoutReferenceNote.className = 'sigil-layer-paste-link-note'
  const openLayout = doc.createElement('button')
  openLayout.className = 'sigil-layer-paste-more'
  openLayout.type = 'button'
  openLayout.addEventListener('click', showLayout)
  const layout = doc.createElement('div')
  layout.className = 'sigil-move-layout-preview'
  layout.hidden = true
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const confirm = doc.createElement('button')
  confirm.type = 'button'
  confirm.className = 'sigil-layer-paste-confirm'
  confirm.setAttribute('aria-describedby', placementPreview.element.id)
  const searchKeys = createTransferSearch(confirm)
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-paste-actions'
  actions.append(cancel, confirm)

  function field(control: HTMLInputElement | HTMLSelectElement, name: string) {
    const wrapper = doc.createElement('div')
    wrapper.className = 'sigil-layer-paste-field'
    const caption = doc.createElement('label')
    control.id = `${title.id}-${name}`
    caption.htmlFor = control.id
    wrapper.append(caption, control)
    return { wrapper, caption }
  }
  const query = field(search, 'query')
  const copyChoice = field(copy, 'source')
  copyChoice.wrapper.classList.add('sigil-layer-paste-copy-field')
  copyChoice.wrapper.hidden = copies.length < 2
  const target = field(destination, 'destination')
  const destinationHistory = createTransferDestinationHistory(
    doc,
    engine,
    i18n,
    target.caption,
    reuseDestination,
    (child, destination) => describeAnchor(child, destination).name,
  )
  const edge = field(position, 'position')
  const anchorQuery = field(searchAnchor, 'anchor-query')
  const anchorChoice = field(anchor, 'anchor')
  const searchHint = addTransferSearchHint(search, query.caption)
  const anchorSearchHint = addTransferSearchHint(searchAnchor, anchorQuery.caption)
  anchorChoice.wrapper.append(moreAnchors)
  const settings = doc.createElement('div')
  const scroll = doc.createElement('div')
  scroll.className = 'sigil-layer-paste-body'
  settings.className = 'sigil-layer-paste-settings'
  settings.append(
    summary,
    query.wrapper,
    target.wrapper,
    destinationHistory.element,
    edge.wrapper,
    anchorQuery.wrapper,
    anchorChoice.wrapper,
    placementPreview.element,
    linkReview,
    referenceReview,
    openLayout,
  )
  scroll.append(settings, layout, status)
  form.append(title, copyChoice.wrapper, scroll, actions)
  dialog.append(style, form)

  const context = createTransferDestinationContext(richText)
  const sourceContext = createTransferSourceContext(richText)
  const exclude = new Set<string>()
  const anchorPageSize = 40
  let anchorLimit = anchorPageSize
  let anchorId = ''
  let reason:
    | 'no-results'
    | 'anchor-removed'
    | 'unavailable'
    | 'rejected'
    | 'preview-changed'
    | 'preview-unavailable'
    | 'link-choices-changed'
    | 'reference-choices-changed'
    | undefined
  let closed = false
  let applying = false
  let pagePreview: ReturnType<typeof createMovePagePreview> | undefined
  let referenceDialog: ReturnType<typeof openPageIdReferenceDialog> | undefined
  let settingsScroll = 0
  let describedRoot = engine.getTree()
  let described = readDestinations()
  let prepared:
    | { plan: LayerPastePlan; groups: LayerPasteLinkGroup[]; references?: PageIdReferenceReport }
    | undefined
  let stagedReferences:
    | {
        originalCopies: LayerPastePlan['copies']
        copies: LayerPastePlan['copies']
        selectedId: string
        count: number
      }
    | undefined
  const linkChoices = new Map<string, LayerPasteLinkChoice>()
  let linkPickerEvents: AbortController | undefined
  function readDestinations() {
    return acceptsFlowComponents(describedRoot, richText)
      ? describeDestinations(describedRoot, exclude, context, richText, i18n)
      : { targets: [], labels: new Map<string, string>() }
  }
  function translate(key: string, zh: string, en: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'layers.paste_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  function announce(noAnchors: boolean) {
    if (reason === 'no-results') {
      status.textContent = translate(
        'no_results',
        '找不到可貼上的容器。',
        'No matching containers.',
      )
    } else if (reason === 'anchor-removed') {
      status.textContent = translate(
        'anchor_removed',
        '參照元件已移出。請重新選擇插入位置。',
        'The anchor was removed. Choose the insertion position again.',
      )
    } else if (reason === 'unavailable') {
      status.textContent = translate(
        'unavailable',
        '無法貼上。請確認目的地仍可編輯。',
        'Could not paste. Check that the destination is editable.',
      )
    } else if (reason === 'rejected') {
      status.textContent = translate(
        'rejected',
        '貼上後的內容超出此頁面支援的格式或大小。',
        'The pasted content exceeds this page’s format or size limits.',
      )
    } else if (reason === 'preview-changed' || reason === 'preview-unavailable') {
      status.textContent = movePagePreviewText(
        doc,
        i18n,
        reason === 'preview-changed' ? 'changed' : 'unavailable',
      )
    } else if (reason === 'link-choices-changed') {
      status.textContent = translate(
        'link_choices_changed',
        '部分新目的地已變更，請重新核對頁內連結。',
        'Some replacement targets changed. Review the links again.',
      )
    } else if (reason === 'reference-choices-changed') {
      status.textContent = translate(
        'reference_choices_changed',
        '目的頁已變更。請重新核對已暫存的參照替換。',
        'The destination changed. Review the staged reference replacements again.',
      )
    } else status.textContent = noAnchors ? siblingText(doc, i18n, 'no_before_matches') : ''
  }

  function updateLinkSummary() {
    let remaining = 0
    let changed = 0
    const changes = doc.createDocumentFragment()
    for (const group of prepared?.groups ?? []) {
      const choice = linkChoices.get(group.fragment)
      if (choice) {
        changed += group.sources.length
        const item = doc.createElement('li')
        const href = doc.createElement('bdi')
        href.textContent = 'pageHref' in choice ? choice.pageHref : choice.href
        item.append('#' + group.fragment + ' → ', href)
        changes.append(item)
      } else remaining += group.sources.length
    }
    const pending = remaining
      ? translate('links_pending', '{n} 個頁內連結待核對', '{n} pasted links to review').replace(
          '{n}',
          String(remaining),
        )
      : ''
    const updated = changed
      ? translate(
          'links_updated',
          '{n} 個頁內連結會改指向',
          '{n} pasted links will be retargeted',
        ).replace('{n}', String(changed))
      : ''
    linkSummary.textContent = [pending, updated].filter(Boolean).join(' · ')
    linkReview.hidden = !remaining && !changed
    layoutLinkNote.textContent = linkSummary.textContent
    layoutLinkNote.hidden = linkReview.hidden
    layoutLinkChanges.setAttribute(
      'aria-label',
      translate('link_changes', '連結新目的地', 'New link destinations'),
    )
    layoutLinkChanges.hidden = !changed
    layoutLinkChanges.replaceChildren(changes)
    updateReferenceSummary()
  }

  function updateReferenceSummary() {
    const pending = prepared?.references?.issues.length ?? 0
    const staged = stagedReferences?.count ?? 0
    const hasFocus = referenceReview.contains(doc.activeElement)
    const resetHadFocus = doc.activeElement === resetReferences
    referenceReview.hidden = !prepared || (!pending && !staged)
    if (referenceReview.hidden && hasFocus) search.focus({ preventScroll: true })
    resetReferences.hidden = !staged
    referenceNote.textContent = [
      pending
        ? translate(
            'references_pending',
            '{n} 筆標籤與描述參照待核對',
            pending === 1 ? '{n} pasted reference to review' : '{n} pasted references to review',
          ).replace('{n}', String(pending))
        : '',
      staged
        ? translate(
            'references_staged',
            '會替換 {n} 筆標籤與描述參照',
            staged === 1
              ? '{n} pasted reference will be replaced'
              : '{n} pasted references will be replaced',
          ).replace('{n}', String(staged))
        : '',
    ]
      .filter(Boolean)
      .join(' · ')
    confirm.setAttribute(
      'aria-describedby',
      [
        placementPreview.element.id,
        !linkReview.hidden && linkSummary.id,
        !referenceReview.hidden && referenceNote.id,
      ]
        .filter(Boolean)
        .join(' '),
    )
    layoutReferenceNote.hidden = referenceReview.hidden
    layoutReferenceNote.textContent = referenceNote.textContent
    if (!referenceReview.hidden && resetReferences.hidden && resetHadFocus)
      openReferences.focus({ preventScroll: true })
  }

  function stageReference(
    report: PageIdReferenceReport,
    issue: PageIdReferenceIssue,
    targetId: string,
  ) {
    if (
      closed ||
      applying ||
      !prepared ||
      prepared.references !== report ||
      prepared.plan.root !== engine.getTree()
    )
      return false
    const next = retargetLayerPasteReference(prepared.plan, report, issue, targetId)
    const references = next && inspectLayerPasteReferences(next, i18n, richText)
    if (!next || !references) return false
    stagedReferences = {
      originalCopies: stagedReferences?.originalCopies ?? prepared.plan.copies,
      copies: next.copies,
      selectedId: next.selectedId,
      count: (stagedReferences?.count ?? 0) + 1,
    }
    prepared = { ...prepared, plan: next, references }
    if (reason === 'reference-choices-changed') {
      reason = undefined
      announce(false)
    }
    updateReferenceSummary()
    return true
  }

  openReferences.addEventListener('click', () => {
    if (closed || applying || pagePreview || referenceDialog) return
    refreshDestinations()
    const initial = prepared?.references
    if (!initial) return
    referenceDialog = openPageIdReferenceDialog({
      mount: doc.body,
      trigger: openReferences,
      i18n,
      draft: {
        inspect: () => prepared?.references ?? initial,
        replace: stageReference,
      },
      onClose() {
        referenceDialog = undefined
      },
    })
  })

  resetReferences.addEventListener('click', () => {
    if (closed || applying || !prepared || !stagedReferences || pagePreview || referenceDialog)
      return
    const plan = { ...prepared.plan, copies: stagedReferences.originalCopies }
    stagedReferences = undefined
    prepared = { ...prepared, plan, references: inspectLayerPasteReferences(plan, i18n, richText) }
    updateReferenceSummary()
  })

  function renderLinkReview() {
    linkPickerEvents?.abort()
    linkPickerEvents = undefined
    const focused = linkList.contains(doc.activeElement)
      ? (doc.activeElement as HTMLElement)
      : undefined
    const focusedFragment = focused?.dataset.linkFragment
    const rows = doc.createDocumentFragment()
    for (const group of prepared?.groups ?? []) {
      const catalog = group.canReplace ? options.linkPages : undefined
      const row = doc.createElement('li')
      const title = doc.createElement('strong')
      title.textContent = '#' + group.fragment
      const issue = doc.createElement('small')
      const description = {
        missing: translate('link_missing', '目的頁沒有這個錨點', 'Anchor missing on this page'),
        duplicate: translate(
          'link_duplicate',
          '目的頁有重複錨點',
          'Duplicate anchors on this page',
        ),
        visibility: translate(
          'link_hidden',
          '錨點在部分裝置無法使用',
          'Anchor unavailable on some devices',
        ),
        unconfirmed: translate(
          'link_unconfirmed',
          '需在頁面預覽確認錨點',
          'Check the anchor in page preview',
        ),
      }[group.issue]
      const names = group.sources.slice(0, 2).map((source) => source.name || source.href)
      issue.textContent = [
        description,
        names.join('、'),
        group.sources.length > names.length
          ? translate('link_more', '等 {n} 處', '{n} links').replace(
              '{n}',
              String(group.sources.length),
            )
          : '',
      ]
        .filter(Boolean)
        .join(' · ')
      row.append(title, issue)
      if (group.targets.length || catalog) {
        const choice = doc.createElement('select')
        choice.dataset.linkFragment = group.fragment
        choice.setAttribute(
          'aria-label',
          translate(
            'link_target',
            '更換 #{fragment} 的目的地',
            'Replace destination for #{fragment}',
          ).replace('{fragment}', () => group.fragment),
        )
        choice.append(
          option('', translate('link_keep', '保留原連結', 'Keep original link')),
          ...group.targets.map((target) => option(target.id, target.label + ' · ' + target.href)),
        )
        const pageOption = option(createId())
        function showChoice() {
          const selected = linkChoices.get(group.fragment)
          if (selected && 'pageHref' in selected) {
            pageOption.textContent = selected.pageHref
            choice.append(pageOption)
            choice.value = pageOption.value
          } else {
            pageOption.remove()
            choice.value = selected?.id ?? ''
          }
        }
        function changeChoice(target?: LayerPasteLinkChoice) {
          if (target) linkChoices.set(group.fragment, target)
          else linkChoices.delete(group.fragment)
          showChoice()
          if (reason === 'link-choices-changed') {
            reason = undefined
            announce(false)
          }
          updateLinkSummary()
        }
        showChoice()
        choice.addEventListener('change', () => {
          if (choice.value !== pageOption.value)
            changeChoice(group.targets.find(({ id }) => id === choice.value))
        })
        row.append(choice)
        if (catalog) {
          linkPickerEvents ??= new AbortController()
          const pickPage = createPageLinkAction(
            doc,
            catalog,
            i18n,
            linkPickerEvents.signal,
            (pageHref) => {
              if (!prepared?.groups.includes(group)) return
              const selected = resolveLayerPasteLinkChoice(group, { pageHref })
              if (selected) {
                changeChoice(selected)
                choice.focus({ preventScroll: true })
              }
            },
            trigger,
          )
          pickPage.classList.add('sigil-layer-paste-page-link')
          title.id = 'sigil-paste-link-' + createId()
          pickPage.setAttribute('aria-describedby', title.id)
          pickPage.dataset.linkFragment = group.fragment
          row.append(pickPage)
        }
      } else {
        const unavailable = doc.createElement('small')
        unavailable.textContent = translate(
          'link_no_choices',
          '沒有可選的替換目的地',
          'No replacement targets available',
        )
        row.append(unavailable)
      }
      rows.append(row)
    }
    linkList.replaceChildren(rows)
    updateLinkSummary()
    if (focused) {
      const matching = Array.from(
        linkList.querySelectorAll<HTMLElement>('[data-link-fragment]'),
      ).find(
        (control) =>
          control.dataset.linkFragment === focusedFragment && control.tagName === focused.tagName,
      )
      ;(matching ?? (linkReview.hidden ? search : linkSummary)).focus({ preventScroll: true })
    }
  }

  function preparePaste(target: Destination | undefined, index: number | undefined) {
    if (
      prepared &&
      prepared.plan.root === describedRoot &&
      prepared.plan.target.id === target?.node.id &&
      index !== undefined
    ) {
      if (prepared.plan.index !== index) prepared.plan = { ...prepared.plan, index }
      return
    }
    prepared = undefined
    if (target && index !== undefined) {
      try {
        const next = prepareLayerPaste(describedRoot, {
          snapshot,
          targetId: target.node.id,
          placement: selectedPlacement(),
          richText,
        })
        if (next) {
          const plan = stagedReferences
            ? { ...next, copies: stagedReferences.copies, selectedId: stagedReferences.selectedId }
            : next
          const groups = inspectLayerPasteLinks(plan, i18n, richText)
          prepared = { plan, groups, references: inspectLayerPasteReferences(plan, i18n, richText) }
          for (const [fragment, previous] of linkChoices) {
            const group = groups.find((entry) => entry.fragment === fragment)
            const chosen = group && resolveLayerPasteLinkChoice(group, previous)
            if (chosen) linkChoices.set(fragment, chosen)
            else {
              linkChoices.delete(fragment)
              reason ??= 'link-choices-changed'
            }
          }
        }
      } catch {
        reason ??= 'unavailable'
      }
      if (!prepared) reason ??= 'unavailable'
    }
    renderLinkReview()
  }

  function selectedDestination() {
    return described.targets.find((item) => item.node.id === destination.value)
  }
  function selectedPlacement(): LayerPastePlacement {
    const edge = position.value
    if (edge === 'before' || edge === 'after') return { edge, anchorId }
    return { edge: edge === 'start' ? 'start' : 'end' }
  }
  function resetAnchor() {
    anchorId = searchAnchor.value = ''
    anchorLimit = anchorPageSize
    if (!selectedDestination()?.node.children?.length) position.value = 'end'
  }
  function describeAnchor(child: ComponentNode, target: Destination) {
    const name = placementLabel(
      child,
      described.labels.get(child.id) ?? child.id,
      target.visibility,
      richText,
    )
    return searchableComponent(child, name, name, () =>
      sourceContext(child, name, target.visibility),
    )
  }
  function anchorOptions(
    target: Destination,
    children: readonly ComponentNode[],
    chooseUnique: boolean,
  ) {
    const terms = searchTerms(searchAnchor.value)
    const matches = destinationMatches(
      children.map((child) => describeAnchor(child, target)),
      terms,
    )
    if (!matches.some((item) => item.node.id === anchorId))
      anchorId = chooseUnique && terms.length && matches.length === 1 ? matches[0]!.node.id : ''
    const visible = matches.filter(
      (item, index) => index < anchorLimit || item.node.id === anchorId,
    )
    anchor.replaceChildren(
      option('', translate('choose_anchor', '選擇參照元件', 'Choose an insertion anchor')),
      ...visible.map((item) =>
        option(item.node.id, placementName(item.name, item.excerpts(), terms, true)),
      ),
    )
    anchor.value = anchorId
    anchor.disabled = !matches.length
    const moreHadFocus = doc.activeElement === moreAnchors
    moreAnchors.hidden = visible.length >= matches.length
    if (moreHadFocus && moreAnchors.hidden)
      (anchor.disabled ? searchAnchor : anchor).focus({ preventScroll: true })
    return !matches.length
  }
  function renderPosition(chooseUnique = false) {
    const target = selectedDestination()
    const children = target?.node.children ?? []
    const relative = 'anchorId' in selectedPlacement()
    const oldFocus = doc.activeElement
    position.disabled = !target
    before.disabled = after.disabled = !children.length
    anchorQuery.wrapper.hidden = anchorChoice.wrapper.hidden = !target || !relative
    const noAnchors = !!target && relative && anchorOptions(target, children, chooseUnique)
    const index = layerPasteIndex(children, selectedPlacement())
    preparePaste(target, reason === 'anchor-removed' ? undefined : index)
    confirm.disabled = !prepared
    openLayout.hidden = confirm.disabled || !canvasFrame()
    const anchorHadFocus =
      anchorQuery.wrapper.contains(oldFocus) || anchorChoice.wrapper.contains(oldFocus)
    if (
      (anchorHadFocus && anchorChoice.wrapper.hidden) ||
      (oldFocus === position && position.disabled)
    )
      (target ? position : search).focus({ preventScroll: true })
    else if (oldFocus === confirm && confirm.disabled)
      (target ? (relative ? (anchor.disabled ? searchAnchor : anchor) : position) : search).focus({
        preventScroll: true,
      })
    announce(noAnchors)
    if (!target || index === undefined || confirm.disabled) {
      placementPreview.show()
      return
    }
    const nameAt = (index: number) => {
      const child = children[index]
      if (!child) return
      const item = describeAnchor(child, target)
      return placementName(
        item.name,
        item.excerpts(),
        relative ? searchTerms(searchAnchor.value) : [],
      )
    }
    placementPreview.show({
      target: placementName(target.path, target.excerpts(), searchTerms(search.value)),
      previous: nameAt(index - 1),
      incoming: snapshot.nodes
        .slice(0, 2)
        .map((node) => componentDisplayName(node, { i18n, richText })),
      count: snapshot.nodes.length,
      next: nameAt(index),
      mode: 'copy',
    })
  }
  function render(
    preferred = destination.value,
    {
      requireChoice = false,
      destinationChanged = false,
      placement,
    }: {
      requireChoice?: boolean
      destinationChanged?: boolean
      placement?: LayerPastePlacement
    } = {},
  ) {
    const matches = destinationMatches(described.targets, searchTerms(search.value))
    const keep = matches.some((item) => item.node.id === preferred)
    destination.replaceChildren(...matches.map((item) => option(item.node.id, item.path)))
    if (keep) destination.value = preferred
    else if (requireChoice && matches.length) {
      destination.prepend(
        option('', translate('choose_destination', '重新選擇目的地', 'Choose a destination again')),
      )
      destination.value = ''
    }
    if (destination.value !== preferred || destinationChanged) resetAnchor()
    if (keep && placement) {
      position.value = placement.edge
      anchorId = 'anchorId' in placement ? placement.anchorId : ''
    }
    destination.disabled = matches.length === 0
    if (!matches.length) reason = 'no-results'
    else if (requireChoice && !keep) reason = 'unavailable'
    if (
      destinationHistory.update(describedRoot, described.targets, destination.value) &&
      !destinationChanged
    )
      search.focus({ preventScroll: true })
    renderPosition()
  }
  function localize() {
    title.textContent = translate('title', '貼上暫存圖層', 'Paste copied layers')
    const count = String(snapshot.nodes.length)
    summary.textContent = snapshot.sourceLabel
      ? translate('source', '來自「{page}」的 {count} 個圖層', '{count} layers from “{page}”')
          .replace('{count}', count)
          .replace('{page}', () => snapshot.sourceLabel!)
      : translate('count', '{count} 個已複製的圖層', '{count} copied layers').replace(
          '{count}',
          count,
        )
    if (copies.length > 1) {
      copyChoice.caption.textContent = translate(
        'copy_choice',
        '選擇已複製的圖層',
        'Choose copied layers',
      )
      copy.replaceChildren(
        ...copies.map((item, index) => {
          const layer = item.nodes[item.anchorIndex]
          const name = layer ? componentDisplayName(layer, { i18n, richText }) : ''
          const excerpt = layer && sourceContext(layer, name)[0]
          const count =
            item.nodes.length > 1
              ? translate('copy_count', '{count} 個圖層', '{count} layers').replace(
                  '{count}',
                  String(item.nodes.length),
                )
              : ''
          const label = [name, count, excerpt, item.sourceLabel].filter(Boolean).join(' · ')
          return option(
            String(index),
            index === 0
              ? translate('latest_copy', '最近複製 · {name}', 'Most recent · {name}').replace(
                  '{name}',
                  () => label,
                )
              : label,
          )
        }),
      )
      copy.value = String(copyIndex)
    }
    query.caption.textContent = translate('search', '搜尋目的地', 'Search destinations')
    searchHint.textContent = anchorSearchHint.textContent = transferSearchHintText(doc, i18n)
    target.caption.textContent = translate('destination', '目的地', 'Destination')
    edge.caption.textContent = translate('position', '插入位置', 'Position')
    start.textContent = translate('start', '容器開頭', 'Start of container')
    end.textContent = translate('end', '容器結尾', 'End of container')
    before.textContent = translate('before', '指定元件之前', 'Before a component')
    after.textContent = translate('after', '指定元件之後', 'After a component')
    anchorQuery.caption.textContent = siblingText(doc, i18n, 'search_before')
    searchAnchor.placeholder = siblingText(doc, i18n, 'search_hint')
    anchorChoice.caption.textContent = translate('anchor', '插入參照元件', 'Insertion anchor')
    moreAnchors.textContent = translate('more_anchors', '顯示更多元件', 'Show more components')
    cancel.textContent = translate('cancel', '取消', 'Cancel')
    confirm.textContent = translate('commit', '貼上', 'Paste')
    openLayout.textContent = movePagePreviewText(doc, i18n, 'open')
    openReferences.textContent = translate(
      'review_references',
      '核對標籤與描述',
      'Review labels and descriptions',
    )
    resetReferences.textContent = translate(
      'reset_references',
      '重設參照替換',
      'Reset reference replacements',
    )
    renderLinkReview()
  }
  function canvasFrame() {
    const frame = options.getCanvasDocument?.()?.defaultView?.frameElement
    return frame?.localName === 'iframe' ? (frame as HTMLIFrameElement) : undefined
  }
  function focusLayoutEntry() {
    ;(openLayout.hidden ? search : openLayout).focus({ preventScroll: true })
  }
  function leaveLayout(restoreFocus = true) {
    pagePreview?.destroy()
    pagePreview = undefined
    layoutLinkNote.remove()
    layoutLinkChanges.remove()
    layoutReferenceNote.remove()
    layout.hidden = true
    settings.hidden = false
    dialog.removeAttribute('data-layout-preview')
    scroll.scrollTop = settingsScroll
    if (restoreFocus) focusLayoutEntry()
  }
  function showLayout() {
    if (closed || applying || pagePreview || searchKeys.ignoreKey()) return
    refreshDestinations()
    const root = describedRoot
    const frame = canvasFrame()
    const width = frame?.contentWindow?.innerWidth || frame?.clientWidth || 0
    if (confirm.disabled || !frame || !width || !prepared) return
    try {
      const pages = projectLayerPaste(
        retargetLayerPasteLinks(prepared.plan, prepared.groups, linkChoices),
      )
      const { meta, stylesheets } = engine.toJSON()
      if (engine.getTree() !== root) {
        reason = 'preview-changed'
        if (!refreshDestinations()) renderPosition()
        return
      }
      reason = undefined
      status.textContent = ''
      settingsScroll = scroll.scrollTop
      settings.hidden = true
      layout.hidden = false
      dialog.setAttribute('data-layout-preview', '')
      pagePreview = createMovePagePreview(layout, {
        pages,
        device: options.getDevice?.() ?? deviceForViewportWidth(width),
        width,
        canvasFrame: frame,
        document: { meta, stylesheets },
        i18n,
        onBack: () => leaveLayout(),
      })
      layout.append(layoutLinkNote, layoutLinkChanges, layoutReferenceNote)
      scroll.scrollTop = 0
      pagePreview.focus()
    } catch {
      leaveLayout(false)
      layout.replaceChildren()
      reason = 'preview-unavailable'
      renderPosition()
      focusLayoutEntry()
    }
  }
  function finish(result?: SiblingTransferResult) {
    if (closed) return
    closed = true
    linkPickerEvents?.abort()
    referenceDialog?.close()
    pagePreview?.destroy()
    searchKeys.dispose()
    unsubscribe()
    stopLocale()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden], [inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(result)
  }
  function refreshDestinations() {
    if (closed || applying || engine.getTree() === describedRoot) return false
    const needsReview = !!referenceDialog || !!stagedReferences
    referenceDialog?.close()
    stagedReferences = undefined
    if (needsReview) reason = 'reference-choices-changed'
    const previous = destination.value
    describedRoot = engine.getTree()
    described = readDestinations()
    const target = selectedDestination()
    if (target && anchorId && !target.node.children?.some((child) => child.id === anchorId)) {
      const relative = 'anchorId' in selectedPlacement()
      anchorId = ''
      if (relative) reason = 'anchor-removed'
    }
    render(previous, { requireChoice: !!previous || reason === 'unavailable' })
    return true
  }
  const unsubscribe = engine.subscribe((event) => {
    if (closed || applying) return
    const stalePreview =
      !!pagePreview &&
      (event.type === 'patch' || event.type === 'tree' || event.type === 'metadata')
    if (stalePreview) {
      leaveLayout(false)
      reason = 'preview-changed'
    }
    const refreshed = refreshDestinations()
    if (stalePreview) {
      if (!refreshed) renderPosition()
      focusLayoutEntry()
    }
  })
  const stopLocale = subscribeLocale(i18n, () => {
    described = readDestinations()
    localize()
    render(destination.value, { requireChoice: reason === 'unavailable' && !destination.value })
  })
  searchKeys.bind(search, destination, position, () => {
    reason = undefined
    render()
  })
  searchKeys.bind(searchAnchor, anchor, confirm, () => {
    reason = undefined
    anchorLimit = anchorPageSize
    renderPosition(true)
  })
  function reuseDestination(id: string, placement?: LayerPastePlacement) {
    if (closed || applying || searchKeys.isComposing()) return
    refreshDestinations()
    const target = described.targets.find(({ node }) => node.id === id)
    if (closed || !target || (id === destination.value && !placement)) return
    if (placement && layerPasteIndex(target.node.children ?? [], placement) === undefined) return
    search.value = ''
    reason = undefined
    destinationHistory.close()
    render(id, { destinationChanged: true, placement })
    position.focus()
  }
  copy.addEventListener('change', () => {
    const index = Number(copy.value)
    const next = copies[index]
    if (closed || applying || pagePreview || !next || index === copyIndex) return
    copyIndex = index
    snapshot = next
    prepared = undefined
    stagedReferences = undefined
    linkChoices.clear()
    if (reason !== 'anchor-removed') reason = undefined
    renderPosition()
  })
  destination.addEventListener('change', () => {
    reason = undefined
    render(destination.value, { destinationChanged: true })
  })
  position.addEventListener('change', () => {
    reason = undefined
    renderPosition()
  })
  anchor.addEventListener('change', () => {
    anchorId = anchor.value
    reason = undefined
    renderPosition()
  })
  moreAnchors.addEventListener('click', () => {
    anchorLimit += anchorPageSize
    renderPosition()
  })
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (searchKeys.ignoreKey()) return
    if (pagePreview) leaveLayout()
    else finish()
  })
  dialog.addEventListener('keydown', (event) => {
    if (
      event.key !== 'Escape' ||
      !pagePreview ||
      event.defaultPrevented ||
      searchKeys.ignoreKey(event)
    )
      return
    event.preventDefault()
    event.stopPropagation()
    leaveLayout()
  })
  form.addEventListener('submit', (event) => event.preventDefault())
  confirm.addEventListener('click', () => {
    if (closed || confirm.disabled || !prepared || applying || searchKeys.isComposing()) return
    const { plan, groups } = prepared
    const targetId = plan.target.id
    const placement = selectedPlacement()
    applying = true
    let result: SiblingTransferResult | null = null
    try {
      result = pasteLayerClipboard({
        engine,
        plan: retargetLayerPasteLinks(plan, groups, linkChoices),
        validatePaste: options.validatePaste,
      })
      reason = 'unavailable'
    } catch {
      reason = 'rejected'
    } finally {
      applying = false
    }
    if (result) {
      rememberTransferDestination(engine, targetId, placement)
      finish(result)
    } else announce(false)
  })
  localize()
  const initial = options.initialPlacement
  if (initial) {
    position.value = initial.placement.edge
    if ('anchorId' in initial.placement) anchorId = initial.placement.anchorId
  }
  render(initial?.targetId ?? engine.getSelection() ?? '', { requireChoice: !!initial })
  doc.body.append(dialog)
  dialog.showModal()
  if (!initial || confirm.disabled) search.focus()
  else if (!linkReview.hidden) linkSummary.focus()
  else if (!referenceReview.hidden) openReferences.focus()
  else confirm.focus()
  return () => finish()
}
