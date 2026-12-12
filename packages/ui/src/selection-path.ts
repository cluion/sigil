import {
  createId,
  findNode,
  type ComponentNode,
  type Engine,
  type EngineEvent,
  type I18n,
  type ReactiveI18n,
  type Patch,
  type RichTextResolver,
} from '@cluion/sigil-core'
import {
  componentDisplayName,
  componentNameUsesChildren,
  isOpaqueComponent,
} from './component-name.js'
import type { BookmarkPaletteItem } from './command-palette.js'
import { documentTag, findComponentPath, hasDocumentChildren } from './component-path.js'
import type { MenuActionItem } from './context-menu.js'
import { acceptsFlowComponents } from './flow-container.js'
import { subscribeLocale, uiText } from './i18n.js'
import type { PreviewSection } from './preview-sections.js'
import { createRecentSelectionSection } from './recent-selection-section.js'
import {
  openRecentSelectionDialog,
  type SelectionBookmarkReview,
} from './recent-selection-dialog.js'
import {
  hasBrowsableChildren,
  openSelectionChildrenDialog,
  selectionChildrenText,
  type ChildLayerBatch,
} from './selection-children-dialog.js'
import { describeSelectionDestination } from './selection-navigation-label.js'
import { createSelectionBookmarkReview } from './selection-bookmark-review.js'
import { createSelectionNavigation, type SelectionVisitPosition } from './selection-navigation.js'
import type {
  SelectionBookmarkActions,
  SelectionPinDetails,
  SelectionPinViewport,
} from './selection-pins.js'
import { deviceLabel } from './style-device.js'
import { groupMatchingLayers } from './sibling-transfer.js'

/** @inline */
type Direction = 'back' | 'forward'
/** @inline */
type StepDirection = 'previous' | 'next'

export interface SelectionPathOptions {
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  compact?: boolean
  /** Mount the active bookmark review next to the canvas. */
  bookmarkReviewContainer?: HTMLElement
  /** Persist pinned components under a stable document-specific key. */
  selectionPinStorageKey?: string | false
  onBookmarkCatalogChange?(): void
  pinViewport?: {
    read(): SelectionPinViewport
    restore(viewport: SelectionPinViewport): void
  }
  /** 選取祖先後，可將畫布捲到該元件。 */
  onActivate?: (id: string) => void
  /** Indicate an ancestor in the canvas without changing selection or scroll. */
  onHighlightAncestor?: (id: string | null) => void
  beforeNavigate?: () => boolean
  /** Capture the departing selection's editing position for previous/next navigation. */
  captureVisit?: (id: string) => SelectionVisitPosition | undefined
  onNavigate?: (
    id: string,
    heading?: { focusToolbar: boolean },
    restoreVisit?: () => boolean,
  ) => void
  getAdjacentHeading?: (direction: StepDirection) => PreviewSection | undefined
  childLayerBatch?: {
    available(): boolean
    select(ids: readonly string[]): boolean
  }
}

export interface SelectionPathHandle {
  canOpenRecent(): boolean
  openRecent(trigger?: HTMLElement): boolean
  hasPaletteBookmarks?(): boolean
  paletteBookmarks?(): readonly BookmarkPaletteItem[]
  paletteBookmarkLocation?(id: string): { layerId: string; hasSavedViewport: boolean } | undefined
  selectPaletteBookmark?(id: string, keepCurrentViewport?: boolean): boolean
  startPaletteBookmarkReview?(
    ids: readonly string[],
    first: string,
    returnToList: (trigger: HTMLElement, id: string) => boolean,
  ): boolean
  pinAction(): MenuActionItem | undefined
  componentBookmarks?: SelectionBookmarkActions
  canNavigate(direction: Direction): boolean
  navigate(direction: Direction): boolean
  canNavigateSibling(direction: StepDirection): boolean
  navigateSibling(direction: StepDirection): boolean
  canNavigateHeading(direction: StepDirection): boolean
  navigateHeading(direction: StepDirection): boolean
  setCompact(compact: boolean): void
  setVisible(visible: boolean): void
  destroy(): void
}

interface Entry {
  id: string
  label: string
}

export function selectionPathLabel(
  node: ComponentNode,
  root: boolean,
  i18n?: I18n,
  richText?: Pick<RichTextResolver, 'supports'>,
): string {
  return componentDisplayName(node, { root, i18n, richText })
}

function isLabelAttribute(key: string): boolean {
  const name = key.toLowerCase()
  return ['aria-label', 'id', 'href', 'alt', 'aria-hidden', 'hidden'].includes(name)
}

function changesLabel(patch: Extract<Patch, { type: 'update' }>): boolean {
  return (
    patch.name !== undefined ||
    patch.content !== undefined ||
    patch.tagName !== undefined ||
    patch.shortcode !== undefined ||
    patch.hidden !== undefined ||
    patch.hiddenOn !== undefined ||
    !!(patch.attrs && Object.keys(patch.attrs).some(isLabelAttribute)) ||
    !!patch.removeAttributes?.some(isLabelAttribute)
  )
}

const styles = `
.sigil-selection-path { display: flex; align-items: center; min-inline-size: 0; max-inline-size: 100%; color: var(--sigil-color-text, inherit); }
.sigil-selection-path[hidden], .sigil-selection-path [hidden] { display: none; }
.sigil-selection-path ol { list-style: none; margin: 0; padding: 0; }
.sigil-selection-path button { font: inherit; cursor: pointer; color: inherit; }
.sigil-selection-path button:focus-visible, .sigil-selection-path [aria-current]:focus-visible {
  outline: 2px solid var(--sigil-color-focus, var(--chrome-accent, #4f46e5)); outline-offset: -2px;
}
.sigil-selection-path .sigil-path-trail {
  display: flex; align-items: center; min-inline-size: 0; overflow-x: auto; scrollbar-width: thin;
}
.sigil-path-history { display: flex; flex: none; align-items: center; gap: 2px; }
.sigil-path-history:not([hidden]) + .sigil-path-trail:not(:empty) {
  margin-inline-start: 5px; padding-inline-start: 5px; border-inline-start: 1px solid var(--sigil-color-border, var(--chrome-line, #e2e8f0));
}
.sigil-path-history button {
  display: grid; place-items: center; min-inline-size: 28px; min-block-size: 28px;
  padding: 0; border: 0; border-radius: 4px; background: transparent;
}
.sigil-path-history button:disabled { opacity: .4; cursor: default; background: transparent; }
.sigil-path-arrow {
  display: inline-block; flex: none; box-sizing: border-box; inline-size: 8px; block-size: 8px;
  border-top: 1.5px solid currentColor; border-left: 1.5px solid currentColor; transform: rotate(-45deg);
}
[data-direction="forward"] .sigil-path-arrow { transform: rotate(135deg); }
[data-direction="back"]:dir(rtl) .sigil-path-arrow { transform: rotate(135deg); }
[data-direction="forward"]:dir(rtl) .sigil-path-arrow { transform: rotate(-45deg); }
.sigil-path-history .sigil-path-detail {
  position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%);
}
.sigil-path-dialog-history { display: grid; gap: 4px; padding: 8px; border-block-end: 1px solid var(--sigil-color-border, var(--chrome-line, #e2e8f0)); }
.sigil-path-dialog-history button {
  display: grid; grid-template-columns: 18px minmax(0, 1fr); align-items: center; column-gap: 5px;
  box-sizing: border-box; inline-size: 100%; min-block-size: 44px; padding: 8px 10px; border: 0;
  border-radius: 5px; background: var(--sigil-color-surface-2, var(--chrome-surface, transparent)); text-align: start;
}
.sigil-path-dialog-history .sigil-path-arrow { grid-row: span 2; justify-self: center; }
.sigil-path-dialog-history .sigil-path-action { font-weight: 600; }
.sigil-path-dialog-history .sigil-path-detail { color: var(--sigil-color-muted, var(--chrome-muted, #475569)); font-size: .875em; overflow-wrap: anywhere; }
.sigil-path-clock {
  position: relative;
  display: inline-block;
  box-sizing: border-box;
  inline-size: 15px;
  block-size: 15px;
  border: 1.5px solid currentColor;
  border-radius: 50%;
}
.sigil-path-clock::after {
  content: '';
  position: absolute;
  inset: 2px auto auto 5px;
  inline-size: 3px;
  block-size: 4px;
  border-left: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
}
.sigil-path-bookmark {
  display: inline-block; inline-size: 11px; block-size: 15px; background: currentColor;
  clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 72%, 0 100%);
}
@media (forced-colors: active) {
  .sigil-path-bookmark { background: ButtonText; forced-color-adjust: none; }
}
.sigil-path-dialog-history :is(.sigil-path-clock, .sigil-path-bookmark) {
  justify-self: center;
}
.sigil-path-pin-controls {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 7rem), 1fr)); gap: 4px;
}
.sigil-path-pin-controls > button {
  border: 1px solid var(--sigil-color-border, var(--chrome-line, #e2e8f0));
}
.sigil-path-pin-controls .sigil-path-action { min-inline-size: 0; overflow-wrap: anywhere; }
.sigil-path-pin-notice {
  position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%);
}
@media (pointer: coarse) { .sigil-path-history button { min-inline-size: 44px; min-block-size: 44px; } }
.sigil-path-trail > li { display: flex; align-items: center; flex: none; }
.sigil-path-trail > li + li::before {
  content: ''; inline-size: 4px; block-size: 4px; margin-inline: 3px;
  border-block-start: 1px solid var(--sigil-color-muted, var(--chrome-muted, #64748b));
  border-inline-end: 1px solid var(--sigil-color-muted, var(--chrome-muted, #64748b)); transform: rotate(45deg);
}
.sigil-path-trail button, .sigil-path-trail [aria-current] {
  display: block; box-sizing: border-box; max-inline-size: 16em; padding: 4px 6px;
  overflow: hidden; white-space: nowrap; text-overflow: ellipsis; border: 0; border-radius: 4px;
  background: transparent; line-height: 1.4;
}
.sigil-path-trail button { color: var(--sigil-color-muted, var(--chrome-muted, #475569)); }
.sigil-path-trail [aria-current] { font-weight: 600; }
.sigil-selection-path button:hover { background-color: var(--sigil-color-accent-soft, var(--chrome-tint, #eef2ff)); }
.sigil-selection-path-trigger, .sigil-path-close {
  min-inline-size: 44px; min-block-size: 44px; padding: 0 9px; white-space: nowrap;
  border: 1px solid var(--sigil-color-border-strong, var(--chrome-line, #cbd5e1)); border-radius: 6px;
  background: var(--sigil-color-surface, var(--chrome-surface, #fff));
}
.sigil-path-children-trigger {
  flex: none; margin-inline-start: 5px; min-block-size: 28px; padding: 3px 7px;
  border: 1px solid var(--sigil-color-border, var(--chrome-line, #e2e8f0)); border-radius: 5px;
  background: var(--sigil-color-surface-2, var(--chrome-surface, transparent)); white-space: nowrap;
}
.sigil-path-dialog > .sigil-path-children-trigger {
  margin: 0 8px 8px; min-block-size: 44px; white-space: normal;
}
@media (pointer: coarse) {
  .sigil-path-children-trigger { min-block-size: 44px; min-inline-size: 44px; }
}
.sigil-path-dialog {
  box-sizing: border-box; inline-size: min(24rem, calc(100% - 2rem)); max-inline-size: 100%;
  max-block-size: calc(100dvh - 2rem); overflow: auto; overscroll-behavior: contain;
  margin: auto; padding: 0; border: 1px solid var(--sigil-color-border-strong, var(--chrome-line, #cbd5e1));
  border-radius: 12px; color: var(--sigil-color-text, var(--chrome-text, #172033));
  background: var(--sigil-color-surface, var(--chrome-surface, #fff)); box-shadow: 0 18px 60px #0f172a40;
  font: 400 14px/1.4 var(--sigil-font-sans, system-ui, sans-serif);
}
.sigil-theme-dark .sigil-path-dialog { color-scheme: dark; }
.sigil-path-dialog::backdrop { background: rgb(15 23 42 / 42%); }
.sigil-path-dialog header {
  position: sticky; inset-block-start: 0; z-index: 1; display: flex; align-items: center;
  justify-content: space-between; gap: 12px; padding: 10px 14px;
  border-block-end: 1px solid var(--sigil-color-border, var(--chrome-line, #e2e8f0));
  background: var(--sigil-color-surface, var(--chrome-surface, #fff));
}
.sigil-path-dialog h2 { margin: 0; font: 600 1.1rem/1.3 var(--sigil-font-sans, system-ui, sans-serif); }
.sigil-path-dialog ol { padding: 8px; }
.sigil-path-dialog li + li { border-block-start: 1px solid var(--sigil-color-border, var(--chrome-line, #e2e8f0)); }
.sigil-path-dialog li > * {
  display: flex; align-items: center; box-sizing: border-box; inline-size: 100%; min-block-size: 44px;
  padding: 8px 10px; overflow-wrap: anywhere; text-align: start; border: 0; border-radius: 4px;
  background: transparent;
}
.sigil-path-dialog li + li > * { padding-inline-start: calc(10px + var(--sigil-path-inset, 0px)); }
.sigil-path-dialog li + li > *::before {
  content: ''; flex: none; inline-size: 7px; block-size: 8px;
  margin-inline-end: 9px; margin-block-start: -4px;
  border-inline-start: 1px solid var(--sigil-color-border-strong, var(--chrome-line, #94a3b8));
  border-block-end: 1px solid var(--sigil-color-border-strong, var(--chrome-line, #94a3b8));
}
.sigil-path-dialog [aria-current] {
  font-weight: 600; color: var(--sigil-color-accent, var(--chrome-accent, #4338ca));
  background: var(--sigil-color-accent-soft, var(--chrome-tint, #eef2ff));
}
.sigil-path-steps {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; padding: 8px;
  border-block-start: 1px solid var(--sigil-color-border, var(--chrome-line, #e2e8f0));
}
.sigil-path-steps button {
  display: grid; align-content: start; gap: 2px; min-block-size: 44px; min-inline-size: 0;
  padding: 7px 8px; border: 1px solid var(--sigil-color-border, var(--chrome-line, #e2e8f0)); border-radius: 6px;
  background: var(--sigil-color-surface-2, var(--chrome-surface, #f8fafc)); text-align: start; overflow-wrap: anywhere;
}
.sigil-path-steps button:disabled {
  color: var(--sigil-color-muted, var(--chrome-muted, #475569)); background: transparent; cursor: default;
}
`

const bookmarkCommandPrefix = 'selection-bookmark:'

/** 顯示目前選取元件的路徑，按祖先即可切換選取。 */
export function createSelectionPath(
  engine: Engine,
  container: HTMLElement,
  opts: SelectionPathOptions = {},
): SelectionPathHandle {
  const doc = container.ownerDocument
  const style = doc.createElement('style')
  style.textContent = styles
  const nav = doc.createElement('nav')
  nav.className = 'sigil-selection-path'
  const trail = doc.createElement('ol')
  trail.className = 'sigil-path-trail'
  const trigger = doc.createElement('button')
  trigger.type = 'button'
  trigger.className = 'sigil-selection-path-trigger'
  trigger.setAttribute('aria-haspopup', 'dialog')
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-path-dialog'
  dialog.setAttribute('role', 'dialog')
  dialog.id = 'sigil-path-' + createId()
  trigger.setAttribute('aria-controls', dialog.id)
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = dialog.id + '-title'
  dialog.setAttribute('aria-labelledby', title.id)
  const close = doc.createElement('button')
  close.type = 'button'
  close.className = 'sigil-path-close'
  header.append(title, close)
  const list = doc.createElement('ol')
  const history = doc.createElement('div')
  history.className = 'sigil-path-history'
  const dialogHistory = doc.createElement('div')
  dialogHistory.className = 'sigil-path-dialog-history'
  function childrenTrigger() {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-path-children-trigger'
    button.hidden = true
    button.setAttribute('aria-haspopup', 'dialog')
    button.addEventListener('click', () => openChildren(button))
    return button
  }
  const desktopChildren = childrenTrigger()
  const mobileChildren = childrenTrigger()
  dialog.append(header, dialogHistory, list, mobileChildren)
  nav.append(history, trail, desktopChildren, trigger, dialog)
  container.append(style, nav)

  const directions = ['back', 'forward'] as const
  function historyButton(group: HTMLElement, direction: Direction) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.direction = direction
    const icon = doc.createElement('span')
    icon.className = 'sigil-path-arrow'
    icon.setAttribute('aria-hidden', 'true')
    const action = doc.createElement('span')
    action.className = 'sigil-path-action'
    action.hidden = group === history
    const detail = doc.createElement('span')
    detail.id = dialog.id + '-' + group.className + '-' + direction
    detail.className = 'sigil-path-detail'
    button.setAttribute('aria-describedby', detail.id)
    button.append(icon, action, detail)
    group.append(button)
    button.addEventListener('click', () => {
      if (button.closest('[hidden]') || (group === dialogHistory && !dialog.open)) return
      button.focus({ preventScroll: true })
      navigate(direction)
    })
    return { button, action, detail }
  }
  const controls = directions.map((direction) => ({
    direction,
    desktop: historyButton(history, direction),
    mobile: historyButton(dialogHistory, direction),
  }))
  function recentButton(group: HTMLElement, pinned = false) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.setAttribute('aria-haspopup', 'dialog')
    button.className = pinned ? 'sigil-path-pinned' : 'sigil-path-recent'
    const icon = doc.createElement('span')
    icon.className = pinned ? 'sigil-path-bookmark' : 'sigil-path-clock'
    icon.setAttribute('aria-hidden', 'true')
    const label = doc.createElement('span')
    label.className = 'sigil-path-action'
    label.hidden = group === history
    button.append(icon, label)
    group.append(button)
    button.addEventListener('click', () => {
      if (!button.closest('[hidden]') && (group === history || dialog.open))
        openRecent(button, pinned)
    })
    return { button, label }
  }
  const desktopRecent = recentButton(history)
  const mobileRecent = recentButton(dialogHistory)
  const desktopPinned = recentButton(history, true)
  const mobilePins = doc.createElement('div')
  mobilePins.className = 'sigil-path-pin-controls'
  dialogHistory.append(mobilePins)
  const mobilePinned = recentButton(mobilePins, true)
  const mobilePin = doc.createElement('button')
  mobilePin.type = 'button'
  const mobilePinIcon = doc.createElement('span')
  mobilePinIcon.className = 'sigil-path-bookmark'
  mobilePinIcon.setAttribute('aria-hidden', 'true')
  const mobilePinLabel = doc.createElement('span')
  mobilePinLabel.className = 'sigil-path-action'
  mobilePin.append(mobilePinIcon, mobilePinLabel)
  mobilePin.addEventListener('click', () => {
    if (dialog.open) pinAction()?.run()
  })
  mobilePins.append(mobilePin)

  function pinNotice(parent: HTMLElement) {
    const notice = doc.createElement('span')
    notice.className = 'sigil-path-pin-notice'
    notice.setAttribute('aria-live', 'polite')
    notice.setAttribute('aria-atomic', 'true')
    parent.append(notice)
    return notice
  }
  const desktopPinNotice = pinNotice(nav)
  const mobilePinNotice = pinNotice(dialog)
  function stepGroup(
    kind: 'siblings' | 'headings',
    read: (direction: StepDirection) => { id: string; label: string } | undefined,
    navigate: (direction: StepDirection) => boolean,
  ) {
    const group = doc.createElement('div')
    group.className = 'sigil-path-steps'
    group.setAttribute('role', 'group')
    group.hidden = true
    dialog.append(group)
    const steps = (['previous', 'next'] as const).map((direction) => {
      const button = doc.createElement('button')
      button.type = 'button'
      const action = doc.createElement('span')
      const detail = doc.createElement('small')
      detail.id = dialog.id + '-' + kind + '-' + direction
      detail.className = 'sigil-path-detail'
      button.setAttribute('aria-describedby', detail.id)
      button.append(action, detail)
      group.append(button)
      button.addEventListener('click', () => {
        if (!dialog.open || group.hidden || button.disabled) return
        button.focus({ preventScroll: true })
        const target = read(direction)
        if (!target || target.id !== button.dataset.destination) refresh()
        else navigate(direction)
      })
      return { direction, button, action, detail }
    })

    function refresh() {
      if (!dialog.open) return
      const focused = steps.find(({ button }) => button === doc.activeElement)
      for (const { direction, button, detail } of steps) {
        const target = read(direction)
        const label = target?.label ?? ''
        if (detail.textContent !== label) detail.textContent = label
        button.dataset.destination = target?.id ?? ''
        button.disabled = !target
      }
      const available = steps.find(({ button }) => !button.disabled)
      group.hidden = !available
      if (focused?.button.disabled) (available?.button ?? close).focus({ preventScroll: true })
    }

    return {
      refresh,
      translate() {
        const headings = kind === 'headings'
        const labels = headings
          ? ['上一個標題', '下一個標題']
          : ['上一個同層元件', '下一個同層元件']
        group.setAttribute(
          'aria-label',
          uiText(opts.i18n, 'path.' + kind, headings ? '相鄰標題' : '相鄰元件'),
        )
        for (const [index, { direction, button, action }] of steps.entries()) {
          const name = uiText(
            opts.i18n,
            'path.' + direction + (headings ? '_heading' : '_sibling'),
            labels[index]!,
          )
          action.textContent = name
          button.setAttribute('aria-label', name)
        }
      },
    }
  }

  const siblingSteps = stepGroup(
    'siblings',
    (direction) => {
      const target = sibling(direction)
      if (target)
        return {
          id: target.node.id,
          label:
            target.position +
            '. ' +
            selectionPathLabel(target.node, false, opts.i18n, opts.richText),
        }
    },
    navigateSibling,
  )
  const headingSteps = stepGroup(
    'headings',
    (direction) => {
      const heading = opts.getAdjacentHeading?.(direction)
      if (heading)
        return {
          id: heading.id,
          label: heading.section ? heading.title + ' · ' + heading.section : heading.title,
        }
    },
    navigateHeading,
  )
  type Sibling = { node: ComponentNode; position: number }
  let siblingCache:
    ({ root: ComponentNode; id: string } & Partial<Record<StepDirection, Sibling>>) | undefined
  let recentDialog: ReturnType<typeof openRecentSelectionDialog> | undefined
  let recentReview: { rootId: string; state: SelectionBookmarkReview } | undefined
  let bookmarkReview:
    | {
        rootId: string
        ids: readonly string[]
        target: string
        keepCurrentViewport: boolean
        returnToList?: (trigger: HTMLElement, target: string) => boolean
      }
    | undefined
  let childrenDialog: ReturnType<typeof openSelectionChildrenDialog> | undefined
  let openingRecent = false
  const destinations = new Map<Direction, ReturnType<typeof describeSelectionDestination>>()
  let bookmarkDestinations = new Map<string, ReturnType<typeof describeSelectionDestination>>()
  const bookmarkSection = createRecentSelectionSection(opts.richText)
  let navigating = false
  let steppingTo: string | null = null
  let path: Entry[] = []
  let pathNodes: ComponentNode[] = []
  let labelBranch: ComponentNode | undefined
  let selected = engine.getSelection()
  let compact = opts.compact ?? false
  let visible = true
  let destroyed = false
  let revealPending = false
  let navigationChanged = false
  let highlightedAncestor: { button: HTMLButtonElement; source: 'pointer' | 'focus' } | undefined
  const navigation = createSelectionNavigation(
    engine,
    (fromStorage) => {
      navigationChanged = true
      if (fromStorage) {
        recentDialog?.refresh()
        flushNavigation()
        opts.onBookmarkCatalogChange?.()
      }
    },
    opts.selectionPinStorageKey
      ? { view: doc.defaultView, key: opts.selectionPinStorageKey }
      : undefined,
    opts.captureVisit,
  )
  const reviewElement = opts.bookmarkReviewContainer ?? doc.createElement('div')
  if (!opts.bookmarkReviewContainer) container.append(reviewElement)
  const reviewBar = createSelectionBookmarkReview(reviewElement, opts.i18n, {
    move: moveBookmarkReview,
    complete: completeBookmarkReview,
    list(trigger) {
      const review = bookmarkReview
      if (!review?.returnToList?.(trigger, review.target)) openRecent(trigger, true)
    },
    end() {
      bookmarkReview = undefined
      reviewBar.hide()
      const focus = compact
        ? trigger
        : desktopPinned.button.hidden
          ? desktopRecent.button
          : desktopPinned.button
      focus.focus({ preventScroll: true })
    },
  })

  function canNavigate(direction: Direction) {
    return visible && !destroyed && navigation.target(direction) !== null
  }

  function navigate(direction: Direction) {
    const id = navigation.target(direction)
    return (
      !!id &&
      selectTarget(
        id,
        () => navigation.target(direction) === id,
        () => navigation.navigate(direction),
        undefined,
        opts.captureVisit ? () => navigation.restoreCurrentVisit(id) : undefined,
      )
    )
  }

  function sibling(direction: StepDirection): Sibling | undefined {
    const id = engine.getSelection()
    if (!id) return
    const root = engine.getTree()
    if (siblingCache?.root === root && siblingCache.id === id) return siblingCache[direction]
    const children = findComponentPath(root, id).at(-2)?.children ?? []
    const index = children.findIndex((node) => node.id === id)
    const previous = index > 0 ? children[index - 1] : undefined
    const next = index >= 0 ? children[index + 1] : undefined
    siblingCache = {
      root,
      id,
      previous: previous && { node: previous, position: index },
      next: next && { node: next, position: index + 2 },
    }
    return siblingCache[direction]
  }

  function canNavigateSibling(direction: StepDirection): boolean {
    return visible && !destroyed && sibling(direction) !== undefined
  }

  function navigateSibling(direction: StepDirection): boolean {
    const id = sibling(direction)?.node.id
    if (!id) return false
    return selectTarget(
      id,
      () => sibling(direction)?.node.id === id,
      () => {
        engine.select(id)
        return id
      },
    )
  }

  function canNavigateHeading(direction: StepDirection): boolean {
    return visible && !destroyed && !!opts.getAdjacentHeading?.(direction)
  }

  function navigateHeading(direction: StepDirection): boolean {
    const id = opts.getAdjacentHeading?.(direction)?.id
    if (!id) return false
    return selectTarget(
      id,
      () => opts.getAdjacentHeading?.(direction)?.id === id,
      () => {
        engine.select(id)
        return id
      },
      { focusToolbar: !dialog.open },
    )
  }

  function selectTarget(
    target: string,
    available: () => boolean,
    select: () => string | null,
    heading?: { focusToolbar: boolean },
    restoreVisit?: () => boolean,
  ) {
    if (!visible || destroyed || navigating || !available()) return false
    const original = engine.getSelection()
    navigating = true
    try {
      if (
        opts.beforeNavigate?.() === false ||
        !visible ||
        destroyed ||
        !available() ||
        engine.getSelection() !== original
      )
        return false
      steppingTo = target
      const id = select()
      if (!id || destroyed || !visible || engine.getSelection() !== id) return false
      if (opts.onNavigate && restoreVisit) opts.onNavigate(id, heading, restoreVisit)
      else if (opts.onNavigate) opts.onNavigate(id, heading)
      else if (!restoreVisit?.()) opts.onActivate?.(id)
      return true
    } finally {
      steppingTo = null
      navigating = false
      flushNavigation()
    }
  }

  function canOpenRecent() {
    return (
      visible &&
      !destroyed &&
      (navigation.current() !== null ||
        navigation.recent().length > 0 ||
        navigation.pinned().length > 0)
    )
  }

  function pickBookmark(id: string, keepCurrentViewport: boolean, afterPrepare?: () => boolean) {
    navigation.syncPins()
    const rootId = engine.getTree().id
    return selectTarget(
      id,
      () => engine.getTree().id === rootId && navigation.hasDestination(id),
      () => {
        if (afterPrepare?.() === false) return null
        const selected = navigation.selectRecent(id)
        if (!selected || destroyed || !visible || engine.getTree().id !== rootId) return null
        const viewport = navigation.pinnedViewport(selected)
        if (!keepCurrentViewport && viewport && engine.getSelection() === selected)
          opts.pinViewport?.restore(viewport)
        return selected
      },
    )
  }

  function paletteBookmarks(): readonly BookmarkPaletteItem[] {
    if (!visible || destroyed) return []
    const root = engine.getTree()
    const next = new Map<string, ReturnType<typeof describeSelectionDestination>>()
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const kind = uiText(
      opts.i18n,
      'path.bookmark_result',
      /^en(?:-|$)/i.test(locale) ? 'Bookmark' : '書籤',
    )
    const items: BookmarkPaletteItem[] = []
    for (const id of navigation.pinned()) {
      const destination = describeSelectionDestination(
        root,
        id,
        (node, root) => selectionPathLabel(node, root, opts.i18n, opts.richText),
        bookmarkDestinations.get(id),
      )
      if (!destination.steps.length) continue
      next.set(id, destination)
      const details = navigation.pinnedDetails(id)
      const viewport = navigation.pinnedViewport(id)
      const size = viewport
        ? [
            deviceLabel(viewport.device, opts.i18n),
            viewport.width !== null && `${viewport.width} px`,
          ]
            .filter(Boolean)
            .join(' · ')
        : ''
      items.push({
        id: bookmarkCommandPrefix + id,
        label: details?.name || destination.name,
        category: 'canvas',
        description: [
          kind,
          size,
          [destination.context, bookmarkSection(destination), details?.name && destination.name]
            .filter(Boolean)
            .join(' › '),
        ]
          .filter(Boolean)
          .join(' · '),
        keywords: [id, ...(viewport?.width != null ? [`${viewport.width}px`] : [])],
        searchableContent: [...(details?.tags ?? []), ...(details?.note ? [details.note] : [])],
        review: details?.note
          ? { note: details.note, completed: details.completed === true }
          : undefined,
        pinnable: false,
      })
    }
    bookmarkDestinations = next
    return items
  }

  function paletteBookmarkLocation(command: string) {
    if (!visible || destroyed || !command.startsWith(bookmarkCommandPrefix)) return
    const id = command.slice(bookmarkCommandPrefix.length)
    if (!navigation.pinned().includes(id)) return
    return { layerId: id, hasSavedViewport: !!navigation.pinnedViewport(id) }
  }

  function selectPaletteBookmark(command: string, keepCurrentViewport = false) {
    const location = paletteBookmarkLocation(command)
    return (
      location !== undefined &&
      pickBookmark(location.layerId, keepCurrentViewport, () =>
        navigation.pinned().includes(location.layerId),
      )
    )
  }

  function startPaletteBookmarkReview(
    commands: readonly string[],
    first: string,
    returnToList: (trigger: HTMLElement, command: string) => boolean,
  ) {
    navigation.syncPins()
    const target = paletteBookmarkLocation(first)?.layerId
    if (target === undefined) return false
    const ids = commands.flatMap((command) => {
      const id = paletteBookmarkLocation(command)?.layerId
      return id === undefined ? [] : [id]
    })
    if (
      !startBookmarkReview(ids, target, false, (trigger, id) =>
        returnToList(trigger, bookmarkCommandPrefix + id),
      )
    )
      return false
    reviewBar.focus()
    return true
  }

  function reviewDetails(id: string) {
    const details = navigation.pinnedDetails(id)
    return details?.note ? details : undefined
  }

  function reviewNeighbors(review: NonNullable<typeof bookmarkReview>) {
    const index = review.ids.indexOf(review.target)
    return {
      previous: review.ids.slice(0, index).reverse().find(reviewDetails),
      next: review.ids.slice(index + 1).find(reviewDetails),
    }
  }

  function refreshBookmarkReview() {
    if (!bookmarkReview) {
      reviewBar.hide()
      return
    }
    const root = engine.getTree()
    if (bookmarkReview.rootId !== root.id) bookmarkReview = undefined
    const review = bookmarkReview
    if (!visible || !review) {
      reviewBar.hide()
      return
    }
    const entries = review.ids.map(reviewDetails).filter((item) => item !== undefined)
    const details = reviewDetails(review.target)
    const node = details && findNode(root, review.target)
    const { previous, next } = reviewNeighbors(review)
    reviewBar.show({
      current:
        details && node
          ? {
              id: review.target,
              label:
                details.name ?? selectionPathLabel(node, node === root, opts.i18n, opts.richText),
              details,
            }
          : undefined,
      selected: navigation.current() === review.target,
      done: entries.filter((item) => item.completed).length,
      total: entries.length,
      canMoveBack: previous !== undefined,
      canMoveNext: next !== undefined,
    })
  }

  function startBookmarkReview(
    ids: readonly string[],
    target: string,
    keepCurrentViewport: boolean,
    returnToList?: (trigger: HTMLElement, target: string) => boolean,
  ) {
    const available = ids.filter((id) => {
      const details = reviewDetails(id)
      return details && !details.completed
    })
    if (!available.includes(target)) return false
    const previous = bookmarkReview
    bookmarkReview = {
      rootId: engine.getTree().id,
      ids: available,
      target,
      keepCurrentViewport,
      returnToList,
    }
    reviewBar.reset()
    refreshBookmarkReview()
    if (pickBookmark(target, keepCurrentViewport)) return true
    bookmarkReview = previous
    refreshBookmarkReview()
    return false
  }

  function moveBookmarkReview(direction: -1 | 0 | 1) {
    const review = bookmarkReview
    if (!review) return
    navigation.syncPins()
    const neighbors = reviewNeighbors(review)
    const target =
      direction === 0 ? review.target : direction < 0 ? neighbors.previous : neighbors.next
    if (
      target &&
      reviewDetails(target) &&
      pickBookmark(target, review.keepCurrentViewport, () => !!reviewDetails(target))
    ) {
      review.target = target
      reviewBar.clearNotice()
    }
    refreshBookmarkReview()
  }

  function completeBookmarkReview(item: { id: string; details: SelectionPinDetails }) {
    const review = bookmarkReview
    const { id, details } = item
    const { note, name } = details
    if (!review || id !== review.target || engine.getSelection() !== id || !note) return
    navigation.syncPins()
    const index = review.ids.indexOf(id)
    const pending = (candidate: string) => {
      const details = reviewDetails(candidate)
      return details && !details.completed
    }
    const target =
      review.ids.slice(index + 1).find(pending) ?? review.ids.slice(0, index).find(pending) ?? id
    let changed = false
    if (
      pickBookmark(target, review.keepCurrentViewport || target === id, () => {
        changed =
          bookmarkReview !== review ||
          (target !== id && !pending(target)) ||
          !navigation.updatePinDetails(id, details, name ?? '', note, true)
        return !changed
      })
    ) {
      review.target = target
      reviewBar.clearNotice()
    } else if (changed) reviewBar.changed()
    refreshBookmarkReview()
  }

  function pinLabel(pinned: boolean) {
    return pinned
      ? uiText(opts.i18n, 'path.unpin_current_selection', '取消固定目前元件')
      : uiText(opts.i18n, 'path.pin_current_selection', '固定目前元件')
  }

  function pinAction(): MenuActionItem | undefined {
    if (!visible || destroyed || !container.isConnected || container.closest('[hidden],[inert]'))
      return
    const id = navigation.current()
    if (id === null) return
    navigation.syncPins()
    const pinned = navigation.pinned().includes(id)
    const rootId = engine.getTree().id
    return {
      id: 'toggle-component-pin',
      label: pinLabel(pinned),
      run() {
        if (
          !visible ||
          destroyed ||
          !container.isConnected ||
          container.closest('[hidden],[inert]')
        )
          return
        const root = engine.getTree()
        if (root.id !== rootId || engine.getSelection() !== id) return
        navigation.syncPins()
        if (navigation.pinned().includes(id) !== pinned || !navigation.togglePin(id)) return
        flushNavigation()
        const node = findNode(root, id)
        if (!node) return
        const message = pinned
          ? uiText(opts.i18n, 'path.pin_removed', '已取消固定「{name}」。')
          : uiText(opts.i18n, 'path.pin_added', '已固定「{name}」。')
        const name = selectionPathLabel(node, node === root, opts.i18n, opts.richText)
        const notice = dialog.open ? mobilePinNotice : desktopPinNotice
        notice.textContent = message.replace('{name}', () => name)
      },
    }
  }

  function openRecent(source?: HTMLElement, pinned = false) {
    navigation.syncPins()
    if (
      !canOpenRecent() ||
      (pinned && !navigation.pinned().length) ||
      recentDialog ||
      childrenDialog ||
      openingRecent ||
      navigating ||
      !container.isConnected ||
      container.closest('[hidden],[inert]')
    )
      return false
    const active = doc.activeElement as HTMLElement | null
    const modal = active?.closest('dialog[open]')
    if (modal && modal !== dialog) return false
    const original = engine.getSelection()
    openingRecent = true
    try {
      if (
        opts.beforeNavigate?.() === false ||
        !canOpenRecent() ||
        (pinned && !navigation.pinned().length) ||
        engine.getSelection() !== original
      )
        return false
      const opener =
        source ??
        (active && active !== doc.body ? active : compact ? trigger : desktopRecent.button)
      const fromPath = dialog.open
      const pathScroll = dialog.scrollTop
      const reviewRootId = engine.getTree().id
      let startedReview = false
      if (fromPath) closeDialog(false)
      recentDialog = openRecentSelectionDialog(container, {
        i18n: opts.i18n,
        richText: opts.richText,
        initiallyPinned: pinned,
        review: recentReview?.rootId === reviewRootId ? recentReview.state : undefined,
        root: () => engine.getTree(),
        current: navigation.current,
        recent: () => navigation.recent(),
        pinned: navigation.pinned,
        pinnedDetails: navigation.pinnedDetails,
        updatePinDetails(id, previous, name, note, completed, tags) {
          const changed =
            visible &&
            !destroyed &&
            navigation.updatePinDetails(id, previous, name, note, completed, tags)
          flushNavigation()
          return changed
        },
        pinnedViewport: navigation.pinnedViewport,
        currentViewport: opts.pinViewport?.read,
        setPinnedViewport(id, viewport) {
          const changed = visible && !destroyed && navigation.setPinnedViewport(id, viewport)
          flushNavigation()
          return changed
        },
        hasSessionPins: navigation.hasSessionPins,
        togglePin(id) {
          const changed = visible && !destroyed && navigation.togglePin(id)
          flushNavigation()
          return changed
        },
        movePin(id, direction) {
          const position = visible && !destroyed ? navigation.movePin(id, direction) : undefined
          flushNavigation()
          return position
        },
        label: (node, root) => selectionPathLabel(node, root, opts.i18n, opts.richText),
        pick: pickBookmark,
        startReview(ids, first, keepCurrentViewport) {
          startedReview = startBookmarkReview(ids, first, keepCurrentViewport)
          return startedReview
        },
        onClose(picked, review) {
          recentDialog = undefined
          if (review) recentReview = { rootId: reviewRootId, state: review }
          if (!visible || destroyed) return
          if (startedReview) {
            reviewBar.focus()
            return
          }
          if (!picked && fromPath && compact && !nav.hidden) {
            openPathDialog()
            dialog.scrollTop = pathScroll
          }
          const restore = picked && fromPath ? trigger : opener
          const usable = (node: HTMLElement | null) =>
            !!node?.isConnected &&
            !node.closest('[hidden],[inert],dialog:not([open])') &&
            !node.matches(':disabled')
          if (usable(restore)) restore.focus({ preventScroll: true })
          else if (!nav.hidden) {
            const resumePath = pinned && !mobileRecent.button.hidden ? mobileRecent.button : close
            const fallback = dialog.open
              ? resumePath
              : compact
                ? trigger
                : desktopRecent.button.hidden
                  ? trail.querySelector<HTMLElement>('[aria-current]')
                  : desktopRecent.button
            fallback?.focus({ preventScroll: true })
          }
        },
      })
      if (!visible || destroyed) {
        recentDialog.close()
        return false
      }
      return true
    } finally {
      openingRecent = false
    }
  }

  function refreshChildrenTriggers() {
    const hasChildren = hasBrowsableChildren(pathNodes.at(-1), opts)
    desktopChildren.hidden = compact || !hasChildren
    mobileChildren.hidden = !hasChildren
  }

  function openChildren(opener: HTMLButtonElement) {
    if (destroyed || nav.hidden || opener.hidden || childrenDialog || recentDialog) return
    const parentId = engine.getSelection()
    const rootId = engine.getTree().id
    const readBranch = () => {
      const root = engine.getTree()
      if (
        !parentId ||
        selected !== parentId ||
        engine.getSelection() !== parentId ||
        root.id !== rootId
      )
        return
      const parent = findNode(root, parentId)
      if (parent && hasDocumentChildren(documentTag(parent)) && !isOpaqueComponent(parent, opts))
        return parent
    }
    if (!hasBrowsableChildren(readBranch(), opts)) return
    function canPick(id: string, scopeId: string, includeNested: boolean) {
      const parent = readBranch()
      if (!parent) return false
      const path = findComponentPath(parent, id)
      const scopeIndex = path.findIndex((node) => node.id === scopeId)
      return (
        scopeIndex >= 0 &&
        scopeIndex < path.length - 1 &&
        (includeNested || scopeIndex === path.length - 2) &&
        path.slice(0, -1).every((node) => hasBrowsableChildren(node, opts))
      )
    }
    const childBatch = opts.childLayerBatch
    function batchGroups({ scopeId, ids, includeNested }: ChildLayerBatch) {
      const parent = readBranch()
      if (!parent || !childBatch?.available() || ids.length < 2) return []
      const path = findComponentPath(engine.getTree(), scopeId)
      if (
        !path.includes(parent) ||
        !path.every((node) => acceptsFlowComponents(node, opts.richText))
      )
        return []
      return groupMatchingLayers(
        path.at(-1)!,
        ids,
        false,
        opts.richText,
        includeNested ? 'subtree' : 'children',
      )
    }
    const fromPath = dialog.open
    const scroll = dialog.scrollTop
    if (fromPath) closeDialog(false)
    childrenDialog = openSelectionChildrenDialog(nav, {
      i18n: opts.i18n,
      richText: opts.richText,
      root: parentId === rootId,
      fromPath,
      branch: readBranch,
      batch: childBatch && {
        groups: batchGroups,
        prepare: (batch) =>
          opts.beforeNavigate?.() !== false &&
          batchGroups(batch).some(
            ({ members }) =>
              members.length === batch.ids.length &&
              members.every(({ id }, index) => id === batch.ids[index]),
          ),
      },
      pick: (id, scopeId, includeNested) =>
        selectTarget(
          id,
          () => canPick(id, scopeId, includeNested),
          () => {
            engine.select(id)
            return id
          },
        ),
      onClose(picked, batch) {
        childrenDialog = undefined
        if (!visible || destroyed || nav.hidden) return
        if (batch && childBatch?.select(batch.ids)) return
        if ((!picked || batch) && fromPath && compact) {
          openPathDialog()
          dialog.scrollTop = scroll
          ;(mobileChildren.hidden ? close : mobileChildren).focus({ preventScroll: true })
        } else {
          const target = compact
            ? trigger
            : desktopChildren.hidden
              ? trail.querySelector<HTMLElement>('[aria-current]')
              : desktopChildren
          target?.focus({ preventScroll: true })
        }
      },
    })
  }

  function refreshDestinationLabels() {
    for (const { direction, desktop, mobile } of controls) {
      const id = navigation.target(direction)
      const previous = destinations.get(direction)
      let detail = ''
      if (id && visible) {
        const destination = describeSelectionDestination(
          engine.getTree(),
          id,
          (node, root) => selectionPathLabel(node, root, opts.i18n, opts.richText),
          previous,
        )
        destinations.set(direction, destination)
        const position = navigation.targetPosition(direction)
        const viewport = position
          ? [
              deviceLabel(position.device, opts.i18n),
              position.width === null ? '' : `${position.width} px`,
            ]
          : []
        detail = [destination.title, ...viewport].filter(Boolean).join(' · ')
      } else destinations.delete(direction)
      if (desktop.detail.textContent !== detail)
        desktop.detail.textContent = mobile.detail.textContent = detail
      const tooltip = desktop.action.textContent + (detail ? ' · ' + detail : '')
      if (desktop.button.title !== tooltip) desktop.button.title = tooltip
    }
  }

  function refreshNavigation() {
    refreshDestinationLabels()
    const active = doc.activeElement
    const focused = controls.find(
      ({ desktop, mobile }) => desktop.button === active || mobile.button === active,
    )
    const hasDestination = canNavigate('back') || canNavigate('forward')
    for (const { direction, desktop, mobile } of controls) {
      const id = navigation.target(direction)
      desktop.button.disabled = !id
      desktop.button.hidden = !hasDestination
      mobile.button.hidden = !id
    }
    showControls()
    refreshBookmarkReview()
    if (focused && !navigation.target(focused.direction) && !nav.hidden) {
      const opposite = controls.find(({ direction }) => navigation.target(direction))
      const next = dialog.open
        ? (opposite?.mobile.button ?? close)
        : (opposite?.desktop.button ?? trail.querySelector<HTMLElement>('[aria-current]'))
      next?.focus({ preventScroll: true })
    }
  }

  function flushNavigation() {
    if (!navigationChanged || destroyed) return
    navigationChanged = false
    refreshNavigation()
  }

  function revealCurrent() {
    if (revealPending || compact || nav.hidden) return
    revealPending = true
    queueMicrotask(() => {
      revealPending = false
      if (destroyed || compact || nav.hidden) return
      if (!trail.contains(doc.activeElement) || doc.activeElement?.hasAttribute('aria-current'))
        trail.scrollLeft = trail.scrollWidth
    })
  }
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(revealCurrent)
  observer?.observe(trail)

  function closeDialog(restore: boolean) {
    if (!dialog.open) return
    dialog.close()
    trigger.setAttribute('aria-expanded', 'false')
    list.replaceChildren()
    if (restore && !trigger.closest('[hidden], [inert]')) trigger.focus({ preventScroll: true })
  }

  function showControls() {
    const recentAvailable = canOpenRecent()
    desktopRecent.button.hidden = mobileRecent.button.hidden = !recentAvailable
    const pinned = navigation.pinned()
    const active = doc.activeElement
    const losingPinFocus =
      !pinned.length && (active === desktopPinned.button || active === mobilePinned.button)
    desktopPinned.button.hidden = mobilePinned.button.hidden = !pinned.length
    const current = navigation.current()
    mobilePin.hidden = current === null
    mobilePins.hidden = mobilePinned.button.hidden && mobilePin.hidden
    const pinText = pinLabel(current !== null && pinned.includes(current))
    if (mobilePinLabel.textContent !== pinText) mobilePinLabel.textContent = pinText
    dialogHistory.hidden = !canNavigate('back') && !canNavigate('forward') && !recentAvailable
    nav.hidden = !visible || (!path.length && dialogHistory.hidden)
    trail.hidden = compact
    trigger.hidden = !compact
    history.hidden = compact || dialogHistory.hidden
    refreshChildrenTriggers()
    if (nav.hidden || !compact) closeDialog(false)
    if (losingPinFocus && recentAvailable) {
      ;(dialog.open ? mobileRecent.button : compact ? trigger : desktopRecent.button).focus({
        preventScroll: true,
      })
    }
  }

  function breadcrumb(target: EventTarget | null) {
    const item = target instanceof Element ? target.closest<HTMLElement>('[data-path-id]') : null
    return item && (trail.contains(item) || list.contains(item)) ? item : null
  }

  function setAncestorHighlight(next?: typeof highlightedAncestor) {
    if (
      next?.button === highlightedAncestor?.button &&
      next?.source === highlightedAncestor?.source
    )
      return
    highlightedAncestor = next
    opts.onHighlightAncestor?.(next?.button.dataset.pathId ?? null)
  }

  function highlightAncestor(target: EventTarget | null, source: 'pointer' | 'focus') {
    if (!opts.onHighlightAncestor) return
    const item = breadcrumb(target)
    const button =
      item instanceof HTMLButtonElement &&
      trail.contains(item) &&
      !compact &&
      visible &&
      !destroyed &&
      !item.closest('[hidden],[inert]') &&
      (source === 'pointer' || item.matches(':focus-visible'))
        ? item
        : undefined
    if (button || highlightedAncestor?.source === source)
      setAncestorHighlight(button ? { button, source } : undefined)
  }

  function fill(target: HTMLOListElement) {
    if (target === trail) setAncestorHighlight()
    target.replaceChildren(
      ...path.map(({ id, label }, index) => {
        const li = doc.createElement('li')
        if (target === list && index > 0) {
          li.style.setProperty('--sigil-path-inset', Math.min(index - 1, 4) * 9 + 'px')
        }
        let item: HTMLElement
        if (index === path.length - 1) {
          item = doc.createElement('span')
          item.setAttribute('aria-current', 'location')
          item.tabIndex = -1
        } else {
          const button = doc.createElement('button')
          button.type = 'button'
          item = button
        }
        item.dataset.pathId = id
        item.setAttribute(
          'aria-keyshortcuts',
          target === list ? 'ArrowUp ArrowDown Home End' : 'ArrowLeft ArrowRight Home End',
        )
        item.title = label + ' · ' + id
        item.textContent = label
        li.append(item)
        return li
      }),
    )
  }

  function refresh() {
    const nodes = selected ? findComponentPath(engine.getTree(), selected) : []
    pathNodes = nodes
    refreshChildrenTriggers()
    labelBranch = nodes.find((node) => node.children?.length && componentNameUsesChildren(node))
    const next = nodes.map((node, index) => ({
      id: node.id,
      label: selectionPathLabel(node, index === 0, opts.i18n, opts.richText),
    }))
    if (next.length === path.length && next.every((item, i) => item.id === path[i]!.id)) {
      for (const [index, item] of next.entries()) {
        if (item.label === path[index]!.label) continue
        for (const control of [trail, list]) {
          const current = control.children[index]?.firstElementChild as HTMLElement | undefined
          if (!current) continue
          current.textContent = item.label
          current.title = item.label + ' · ' + item.id
        }
        revealCurrent()
      }
      path = next
      return
    }
    const active = doc.activeElement
    const focusedId = nav.contains(active) ? active?.getAttribute('data-path-id') : null
    path = next
    if (!compact) fill(trail)
    if (dialog.open) fill(list)
    showControls()
    if (focusedId && !nav.hidden) {
      const items = (dialog.open ? list : trail).querySelectorAll<HTMLElement>('[data-path-id]')
      const target = Array.from(items).find((item) => item.dataset.pathId === focusedId)
      ;(target ?? items[items.length - 1])?.focus({ preventScroll: true })
    }
    revealCurrent()
  }

  function translate() {
    bookmarkDestinations.clear()
    const label = uiText(opts.i18n, 'path.title', '元件路徑')
    title.textContent = trigger.textContent = label
    nav.setAttribute('aria-label', label)
    close.textContent = uiText(opts.i18n, 'path.close', '關閉')
    desktopChildren.textContent = mobileChildren.textContent = selectionChildrenText(
      doc,
      opts.i18n,
      'title',
    )
    for (const { button, label } of [desktopRecent, mobileRecent]) {
      button.title = label.textContent = uiText(opts.i18n, 'path.recent', '最近選取')
      button.setAttribute('aria-label', button.title)
    }
    for (const { button, label } of [desktopPinned, mobilePinned]) {
      button.title = label.textContent = uiText(opts.i18n, 'path.pinned', '已固定的元件')
      button.setAttribute('aria-label', button.title)
    }
    for (const { direction, desktop, mobile } of controls) {
      const action =
        direction === 'back'
          ? uiText(opts.i18n, 'path.previous', '上一個選取')
          : uiText(opts.i18n, 'path.next', '下一個選取')
      for (const { button, action: text } of [desktop, mobile]) {
        button.setAttribute('aria-label', action)
        text.textContent = action
      }
    }
    siblingSteps.translate()
    headingSteps.translate()
    destinations.clear()
    refresh()
    refreshNavigation()
    siblingSteps.refresh()
    headingSteps.refresh()
    recentDialog?.refresh(true)
    childrenDialog?.refresh(true)
  }

  trigger.setAttribute('aria-expanded', 'false')
  function openPathDialog() {
    if (destroyed || !compact || nav.hidden || dialog.open) return
    fill(list)
    dialog.showModal()
    trigger.setAttribute('aria-expanded', 'true')
    siblingSteps.refresh()
    headingSteps.refresh()
    ;(
      list.querySelector<HTMLElement>('li:nth-last-child(2) > button') ??
      dialogHistory.querySelector<HTMLButtonElement>('button:not([hidden])') ??
      close
    ).focus()
  }
  trigger.addEventListener('click', openPathDialog)
  close.addEventListener('click', () => closeDialog(true))
  trail.addEventListener('pointerover', (event) => {
    if ((event.pointerType === 'mouse' || event.pointerType === 'pen') && !event.buttons)
      highlightAncestor(event.target, 'pointer')
  })
  trail.addEventListener('pointerout', (event) => {
    if (
      highlightedAncestor?.source === 'pointer' &&
      breadcrumb(event.relatedTarget) !== highlightedAncestor.button
    )
      setAncestorHighlight()
  })
  trail.addEventListener('focusin', (event) => highlightAncestor(event.target, 'focus'))
  trail.addEventListener('focusout', (event) => {
    if (
      highlightedAncestor?.source === 'focus' &&
      breadcrumb(event.relatedTarget) !== highlightedAncestor.button
    )
      setAncestorHighlight()
  })
  nav.addEventListener('keydown', (event) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    const current = breadcrumb(event.target)
    if (!current) return
    const row = trail.contains(current) ? trail : list
    const items = Array.from(row.querySelectorAll<HTMLElement>('[data-path-id]'))
    const index = items.indexOf(current)
    let next: HTMLElement | undefined
    if (event.key === 'Home') next = items[0]
    else if (event.key === 'End') next = items.at(-1)
    else if (row === list && event.key === 'ArrowUp') next = items[Math.max(0, index - 1)]
    else if (row === list && event.key === 'ArrowDown')
      next = items[Math.min(index + 1, items.length - 1)]
    else if (row === trail && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      const rtl = doc.defaultView?.getComputedStyle(row).direction === 'rtl'
      const step = (event.key === 'ArrowRight' ? 1 : -1) * (rtl ? -1 : 1)
      next = items[Math.max(0, Math.min(items.length - 1, index + step))]
    }
    if (!next) return
    event.preventDefault()
    next.focus()
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    closeDialog(true)
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    closeDialog(true)
  })
  nav.addEventListener('click', (event) => {
    if (event.target === dialog) closeDialog(true)
    const button = (event.target as Element | null)?.closest?.<HTMLButtonElement>(
      'button[data-path-id]',
    )
    if (!button || nav.hidden || destroyed) return
    const id = button.dataset.pathId!
    const previous = engine.getSelection()
    if (
      opts.beforeNavigate?.() === false ||
      destroyed ||
      !visible ||
      engine.getSelection() !== previous ||
      !path.slice(0, -1).some((entry) => entry.id === id)
    )
      return
    setAncestorHighlight()
    closeDialog(true)
    engine.select(id)
    if (destroyed || !visible || selected !== id) return
    if (!compact) trail.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true })
    opts.onActivate?.(id)
  })

  function updatePath(event: EngineEvent) {
    if (event.type === 'history') return
    const id = engine.getSelection()
    const patch = event.type === 'patch' ? event.patch : undefined
    const labelsChanged = patch?.type !== 'update' || changesLabel(patch) || !!opts.richText
    if (
      !navigationChanged &&
      visible &&
      destinations.size &&
      event.type !== 'selection' &&
      labelsChanged
    )
      refreshDestinationLabels()
    if (patch && selected === id) {
      if (!id) return
      const targetId = patch.type === 'insert' ? patch.parentId : patch.id
      const target = pathNodes.find((node) => node.id === targetId)
      const inLabel = (nodeId: string) => !!labelBranch && !!findNode(labelBranch, nodeId)
      if (patch.type === 'update') {
        if (!labelsChanged) return
        if ((!target || (target.name?.trim() && patch.name === undefined)) && !inLabel(targetId))
          return
      } else {
        const childrenChanged =
          (patch.type === 'insert' && patch.parentId === id) ||
          (patch.type === 'move' && patch.newParentId === id) ||
          ((patch.type === 'remove' || patch.type === 'move') &&
            pathNodes.at(-1)?.children?.some((child) => child.id === patch.id))
        const affectsTarget =
          patch.type === 'insert' ? target && componentNameUsesChildren(target) : target
        const affectsDestination =
          patch.type === 'move' &&
          (inLabel(patch.newParentId) ||
            pathNodes.some(
              (node) => node.id === patch.newParentId && componentNameUsesChildren(node),
            ))
        const loadsSelection =
          !path.length &&
          (patch.type === 'insert' || patch.type === 'replace') &&
          findNode(patch.node, id)
        if (
          !childrenChanged &&
          !affectsTarget &&
          !affectsDestination &&
          !loadsSelection &&
          !inLabel(targetId)
        )
          return
      }
    }
    if (selected !== id) {
      if (!steppingTo || steppingTo !== id) closeDialog(!recentDialog)
    } else if (event.type === 'selection') return
    selected = id
    refresh()
  }
  const unsubscribe = engine.subscribe((event) => {
    if (
      recentDialog &&
      event.type !== 'history' &&
      (navigationChanged ||
        event.type === 'selection' ||
        event.type === 'tree' ||
        (event.type === 'patch' &&
          (event.patch.type !== 'update' ||
            changesLabel(event.patch) ||
            event.patch.attrs ||
            event.patch.removeAttributes ||
            event.patch.style ||
            event.patch.responsiveStyles ||
            opts.richText)))
    )
      recentDialog.refresh()
    updatePath(event)
    if (bookmarkReview && !navigationChanged && !navigating && event.type !== 'history')
      refreshBookmarkReview()
    flushNavigation()
    if (event.type !== 'history') {
      if (!navigating) childrenDialog?.refresh()
      siblingSteps.refresh()
      if (dialog.open) queueMicrotask(headingSteps.refresh)
    }
  })
  const unsubscribeLocale = subscribeLocale(opts.i18n, translate)
  translate()
  showControls()

  return {
    canOpenRecent,
    openRecent,
    hasPaletteBookmarks: () => visible && !destroyed && navigation.pinned().length > 0,
    paletteBookmarks,
    paletteBookmarkLocation,
    selectPaletteBookmark,
    startPaletteBookmarkReview,
    pinAction,
    componentBookmarks: {
      pinnedViewport: navigation.pinnedViewport,
      savePinAtViewport: navigation.savePinAtViewport,
    },
    canNavigate,
    navigate,
    canNavigateSibling,
    navigateSibling,
    canNavigateHeading,
    navigateHeading,
    setCompact(next) {
      if (destroyed || compact === next) return
      const hadFocus = nav.contains(doc.activeElement)
      setAncestorHighlight()
      compact = next
      if (compact) trail.replaceChildren()
      else fill(trail)
      showControls()
      revealCurrent()
      if (hadFocus && !nav.hidden) {
        const focus = compact
          ? trigger
          : (trail.querySelector<HTMLElement>('[aria-current]') ??
            history.querySelector<HTMLButtonElement>('button:enabled'))
        focus?.focus({ preventScroll: true })
      }
    },
    setVisible(next) {
      if (destroyed || visible === next) return
      visible = next
      if (!next) {
        setAncestorHighlight()
        recentDialog?.close()
        childrenDialog?.close()
      }
      refreshNavigation()
      revealCurrent()
    },
    destroy() {
      destroyed = true
      setAncestorHighlight()
      recentDialog?.close()
      childrenDialog?.close()
      observer?.disconnect()
      unsubscribe()
      navigation.destroy()
      unsubscribeLocale()
      closeDialog(false)
      reviewElement.remove()
      nav.remove()
      style.remove()
    },
  }
}
