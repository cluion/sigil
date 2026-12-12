import {
  createId,
  findNode,
  matchShortcut,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type SigilDoc,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { BLOCK_PREVIEW_DEVICE_WIDTHS } from './block-preview-frame.js'
import { createReadOnlyPagePreview } from './read-only-page-preview.js'
import { deviceLabel } from './style-device.js'
import {
  createStylesheetDiagnostics,
  stylesheetDiagnosticLabels,
  stylesheetDiagnosticStyles,
} from './stylesheet-diagnostics-panel.js'
import { planStylesheetSyntaxFixes, type StylesheetSyntaxFix } from './stylesheet-diagnostics.js'
import {
  createStylesheetSyntaxReview,
  stylesheetSyntaxReviewLabels,
  stylesheetSyntaxReviewStyles,
  type ReviewedStylesheetFixes,
} from './stylesheet-syntax-review.js'
import {
  collectStylesheetDraftChanges,
  restoreStylesheetDiffBlock,
} from './stylesheet-draft-changes.js'
import {
  createStylesheetDraftReview,
  stylesheetDraftReviewLabels,
  stylesheetDraftReviewStyles,
} from './stylesheet-draft-review.js'
import {
  mediaQueryWidthEdges,
  mediaQueryWidthPairs,
  type MediaQueryWidthPair,
} from './stylesheet-media-widths.js'
import {
  createStylesheetComparisonPreview,
  stylesheetComparisonLabels,
  stylesheetComparisonStyles,
} from './stylesheet-comparison-preview.js'
import {
  createStylesheetComputedStyles,
  stylesheetComputedLabels,
  stylesheetComputedStylesCss,
} from './stylesheet-computed-styles.js'
import { createViewportWidthControl } from './viewport-width-control.js'
import { deviceForViewportWidth } from './viewport-width.js'
import {
  appendClassRule,
  classRuleLabels,
  classRuleStyles,
  createClassRuleBuilder,
} from './stylesheet-class-rule.js'
import {
  createStylesheetDeclarationEditor,
  declarationEditorLabels,
  declarationEditorStyles,
} from './stylesheet-declaration-editor.js'
import {
  createStylesheetRuleCopy,
  ruleCopyLabels,
  ruleCopyStyles,
  type StylesheetRuleTarget,
} from './stylesheet-rule-copy.js'
import {
  createStylesheetRuleOrder,
  ruleOrderLabels,
  ruleOrderStyles,
} from './stylesheet-rule-order.js'
import {
  moveStylesheetRule,
  readStylesheetRule,
  readStylesheetRuleBlock,
  removeStylesheetRule,
  stylesheetSourceOffsets,
  type EditableStylesheetRule,
} from './stylesheet-search.js'
import {
  createStylesheetValueReplace,
  valueReplaceLabels,
  valueReplaceStyles,
} from './stylesheet-value-replace.js'
import {
  createStylesheetSearch,
  revealStylesheetRange,
  stylesheetSearchStyles,
} from './stylesheet-search-panel.js'
import {
  createStylesheetSelectorPreview,
  readStylesheetSelectorMatches,
  selectorPreviewLabels,
  selectorPreviewStyles,
  type StylesheetPreviewSelector,
  type StylesheetSelectorView,
} from './stylesheet-selector-preview.js'

type Sheets = NonNullable<SigilDoc['stylesheets']>
type RuleSource = { sheet: Sheets[number]; source: string; rule: EditableStylesheetRule }
type SelectedSelector = StylesheetPreviewSelector & {
  beforeSelector?: string
  ruleSource?: RuleSource
}
type TextControl = HTMLInputElement | HTMLTextAreaElement
type TextRange = { start: number; end: number; direction: 'forward' | 'backward' | 'none' }
type TextEdit = { control: TextControl; range: TextRange }
type SelectorOrigins = ReadonlyMap<number, string>
type RuleChange = { kind: 'removal' | 'order'; before: Sheets }
type DraftSnapshot = {
  sheets: { sheet: Sheets[number]; id: string; rules: string; origins?: SelectorOrigins }[]
  selected: number
  selector?: SelectedSelector
  ruleTarget?: StylesheetRuleTarget
  ruleChange?: RuleChange
  nameRange: TextRange
  sourceRange: TextRange
  sourceScroll: number
}

const draftHistoryLimit = 30
const typingPauseMs = 750

const labels = {
  ...classRuleLabels,
  ...declarationEditorLabels,
  ...ruleCopyLabels,
  ...ruleOrderLabels,
  ...valueReplaceLabels,
  ...selectorPreviewLabels,
  ...stylesheetComparisonLabels,
  ...stylesheetComputedLabels,
  ...stylesheetDraftReviewLabels,
  ...stylesheetDiagnosticLabels,
  ...stylesheetSyntaxReviewLabels,
  title: ['文件樣式表', 'Document stylesheets'],
  order: ['樣式表順序', 'Stylesheet order'],
  add: ['新增樣式表', 'Add stylesheet'],
  up: ['上移', 'Move up'],
  down: ['下移', 'Move down'],
  remove: ['移除', 'Remove stylesheet'],
  id: ['樣式表名稱', 'Stylesheet name'],
  css: ['CSS 規則', 'CSS rules'],
  selectRuleAtCursor: ['選取游標所在規則', 'Select rule at cursor'],
  cursorRuleMissing: [
    '請將游標放在一條完整的 CSS 規則內。',
    'Place the cursor inside a complete CSS rule.',
  ],
  selectedRule: ['選取的 CSS 規則', 'Selected CSS rule'],
  moreRuleActions: ['更多規則操作', 'More rule actions'],
  empty: ['此文件尚未設定樣式表。', 'This document has no stylesheets.'],
  unnamed: ['未命名樣式表', 'Unnamed stylesheet'],
  ordered: ['樣式表會依清單順序套用。', 'Stylesheets apply in the order listed.'],
  draft: ['變更尚未套用。', 'Changes are ready to review.'],
  invalid: ['請為每份樣式表設定不同的名稱。', 'Give each stylesheet a distinct name.'],
  stale: [
    '文件樣式表已更新。請複製需要保留的草稿，再載入目前的樣式表。',
    'The stylesheets changed. Copy any draft you want to keep before reloading the current list.',
  ],
  rejected: [
    '草稿不符合此網站允許的 CSS 規則。',
    'The draft does not match this site’s CSS rules.',
  ],
  previewFailed: ['無法開啟版面預覽。', 'The layout preview could not be opened.'],
  failed: ['無法套用樣式表。', 'The stylesheets could not be applied.'],
  reload: ['載入目前樣式表', 'Reload stylesheets'],
  before: ['套用前', 'Before'],
  after: ['草稿效果', 'Draft'],
  removeRule: ['移除 CSS 規則', 'Remove CSS rule'],
  removeRuleStage: ['從草稿移除', 'Remove from draft'],
  removeRuleCancel: ['取消移除', 'Cancel removal'],
  removeRuleHint: [
    '可在套用樣式表前復原這項移除。',
    'You can undo this removal before applying the stylesheet.',
  ],
  ruleRemoved: ['已從草稿移除 CSS 規則。', 'Removed the CSS rule from the draft.'],
  compareRemoval: ['對照移除效果', 'Compare removal'],
  removalPreviews: ['移除前與移除後對照', 'Rule removal comparison'],
  beforeRemoval: ['移除前', 'Before removal'],
  afterRemoval: ['移除後', 'After removal'],
  compareRuleOrder: ['對照規則順序', 'Compare rule order'],
  orderPreviews: ['調整前與調整後對照', 'Rule order comparison'],
  beforeRuleOrder: ['調整順序前', 'Before reordering'],
  afterRuleOrder: ['調整順序後', 'After reordering'],
  device: ['預覽裝置', 'Preview device'],
  width: ['預覽寬度', 'Preview width'],
  size: ['預覽尺寸', 'Preview size'],
  preview: ['預覽版面', 'Preview layout'],
  back: ['返回 CSS 編輯', 'Back to CSS editor'],
  sideBySideDraft: ['對照草稿版面', 'Compare draft layout'],
  backToSyntaxReview: ['返回語法檢查', 'Back to syntax check'],
  backToDraftReview: ['返回草稿差異', 'Back to draft changes'],
  backToDraftComparison: ['返回草稿對照', 'Return to draft comparison'],
  sourceDeclaration: ['{property} 宣告', '{property} declaration'],
  sourceDeclarationPosition: [
    '{property} 宣告 · 第 {index}／{total} 筆',
    '{property} declaration · {index} of {total}',
  ],
  nextSourceDeclaration: ['下一筆宣告', 'Next declaration'],
  draftHistory: ['草稿記錄', 'Draft history'],
  undo: ['復原', 'Undo'],
  redo: ['重做', 'Redo'],
  undoDraft: ['復原草稿變更', 'Undo draft change'],
  redoDraft: ['重做草稿變更', 'Redo draft change'],
  draftUndone: ['已復原上一步草稿變更。', 'Undid the last draft change.'],
  draftRedone: ['已重做草稿變更。', 'Redid the draft change.'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用樣式表', 'Apply stylesheets'],
} as const

const css = `
.sigil-page-stylesheets {
  --sheet-surface:var(--sigil-color-surface,#fff);--sheet-text:var(--sigil-color-text,#172033);
  --sheet-line:var(--sigil-color-border,#cbd5e1);--sheet-tint:var(--sigil-color-surface-2,#f1f5f9);
  --sheet-muted:var(--sigil-color-muted,#475569);
  --sheet-accent:var(--sigil-color-accent,#4338ca);--sheet-on-accent:var(--sigil-color-on-accent,#fff);
  box-sizing:border-box;inline-size:min(55rem,calc(100% - 16px));max-block-size:calc(100dvh - 16px);
  padding:0;overflow:hidden;border:1px solid var(--sheet-line);border-radius:12px;
  background:var(--sheet-surface);color:var(--sheet-text);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-page-stylesheets.sigil-theme-dark {
  --sheet-surface:var(--sigil-color-surface,#1e293b);--sheet-text:var(--sigil-color-text,#f1f5f9);
  --sheet-line:var(--sigil-color-border,#475569);--sheet-tint:var(--sigil-color-surface-2,#28354a);
  --sheet-muted:var(--sigil-color-muted,#cbd5e1);
  --sheet-accent:var(--sigil-color-accent,#a5b4fc);--sheet-on-accent:var(--sigil-color-on-accent,#172033);
  color-scheme:dark;
}
.sigil-page-stylesheets[open],.sigil-page-stylesheets form {display:flex;flex-direction:column;min-block-size:0;}
.sigil-page-stylesheets [hidden] {display:none;}
.sigil-page-stylesheets::backdrop {background:#0f172a70;}
.sigil-page-stylesheets :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-page-stylesheets h2 {font-size:1.125rem;min-inline-size:0;}
.sigil-page-stylesheets-header {
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:8px 12px;border-block-end:1px solid var(--sheet-line);
}
.sigil-page-stylesheets-history {display:flex;gap:6px;flex:none;}
.sigil-page-stylesheets-history button {min-inline-size:44px;}
.sigil-page-stylesheets :is(button,input,select,textarea) {
  box-sizing:border-box;min-block-size:44px;max-inline-size:100%;min-inline-size:0;
  padding:6px 8px;border:1px solid var(--sheet-line);border-radius:6px;
  font:inherit;color:inherit;background:var(--sheet-surface);
}
.sigil-page-stylesheets :is(input,select,textarea) {font-size:16px;inline-size:100%;}
.sigil-page-stylesheets button {white-space:normal;overflow-wrap:anywhere;}
.sigil-page-stylesheets button:disabled {opacity:.55;}
.sigil-page-stylesheets :is(button,input,select,textarea):focus-visible {outline:2px solid var(--sheet-accent);outline-offset:-2px;}
.sigil-page-stylesheets button[type=submit]:enabled {background:var(--sheet-accent);color:var(--sheet-on-accent);}
.sigil-page-stylesheets-workspace {
  padding:12px;display:grid;grid-template-columns:minmax(10rem,.65fr) minmax(0,2fr);align-items:start;
  gap:12px;min-block-size:0;overflow:auto;overscroll-behavior:contain;
}
.sigil-page-stylesheets :is(aside,section,label) {display:grid;gap:5px;min-inline-size:0;}
.sigil-page-stylesheets label > span {font-weight:600;}
.sigil-page-stylesheets textarea {resize:vertical;min-block-size:9em;font:14px/1.45 ui-monospace,monospace;tab-size:2;background:var(--sheet-tint);}
.sigil-page-stylesheets-css-heading {
  display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 8px;
}
.sigil-page-stylesheets-css-heading > label {font-weight:600;}
.sigil-page-stylesheets-css-feedback {color:var(--sheet-muted);font-size:.875em;}
.sigil-page-stylesheets-rule-target {
  padding:7px 8px;border-radius:6px;background:var(--sheet-tint);overflow-wrap:anywhere;
}
.sigil-page-stylesheets-rule-target:focus-visible {outline:2px solid var(--sheet-accent);outline-offset:-2px;}
.sigil-page-stylesheets-rule-target > small {color:var(--sheet-muted);}
.sigil-page-stylesheets-rule-actions > summary {
  box-sizing:border-box;min-block-size:44px;padding:10px 8px;cursor:pointer;
  border:1px solid var(--sheet-line);border-radius:6px;font-weight:600;
}
.sigil-page-stylesheets-rule-actions > summary:focus-visible {outline:2px solid var(--sheet-accent);outline-offset:-2px;}
.sigil-page-stylesheets-rule-actions[open] > .sigil-page-stylesheets-rule-actions-body {display:grid;gap:5px;margin-block-start:5px;}
.sigil-page-stylesheets-controls,.sigil-page-stylesheets-actions,.sigil-page-stylesheets-preview-tools {
  display:flex;align-items:center;gap:6px;flex-wrap:wrap;
}
.sigil-page-stylesheets-source p {flex-basis:100%;color:var(--sheet-muted);font-size:.875em;}
.sigil-stylesheet-rule-removal {border:1px solid var(--sheet-line);border-radius:6px;padding:8px;}
.sigil-stylesheet-rule-removal > small {color:var(--sheet-muted);overflow-wrap:anywhere;}
.sigil-stylesheet-rule-removal > pre {
  margin:0;padding:8px;background:var(--sheet-tint);border-radius:4px;max-block-size:9rem;
  overflow:auto;overscroll-behavior:contain;white-space:pre-wrap;overflow-wrap:anywhere;
}
.sigil-stylesheet-rule-removal button[data-remove-rule-stage]:enabled {
  border-color:var(--sigil-color-danger,#dc2626);
}
.sigil-page-stylesheets-actions {padding:8px 12px;justify-content:flex-end;border-block-start:1px solid var(--sheet-line);}
.sigil-page-stylesheets-status {padding:0 12px 8px;}
.sigil-page-stylesheets-preview {overflow:auto;overscroll-behavior:contain;padding:8px 12px;min-block-size:0;}
.sigil-page-stylesheets-preview-tools label {flex:1 1 8rem;}
.sigil-page-stylesheets-preview-tools .sigil-viewport-width-trigger {align-self:end;}
.sigil-page-stylesheets-preview-tools [data-stylesheet-compare] {align-self:end;}
.sigil-page-stylesheets-preview-tools [data-breakpoint-choice] {max-inline-size:15rem;}
.sigil-page-stylesheets-preview-tools button[aria-pressed=true] {background:var(--sheet-tint);border-color:var(--sheet-accent);}
.sigil-page-stylesheets[data-focus-rule-editor]:has(.sigil-sheet-declaration-edit:not([hidden]))
  .sigil-page-stylesheets-workspace {grid-template-columns:minmax(0,1fr);}
.sigil-page-stylesheets[data-focus-rule-editor]:has(.sigil-sheet-declaration-edit:not([hidden])) :is(
  .sigil-page-stylesheets-workspace > :not([data-css-editor]),
  [data-css-editor] > :not(.sigil-sheet-declaration-edit),
  .sigil-page-stylesheets-history,
  .sigil-page-stylesheets-status,
  .sigil-page-stylesheets-actions
) {display:none;}
@media(max-width:520px) {
  .sigil-page-stylesheets-workspace {grid-template-columns:minmax(0,1fr);padding:8px;}
  .sigil-page-stylesheets textarea {font-size:16px;}
  .sigil-page-stylesheets-actions {padding-inline:8px;}
}
${stylesheetSearchStyles}
${classRuleStyles}
${declarationEditorStyles}
${ruleCopyStyles}
${ruleOrderStyles}
${valueReplaceStyles}
${selectorPreviewStyles}
${stylesheetComparisonStyles}
${stylesheetComputedStylesCss}
${stylesheetDraftReviewStyles}
${stylesheetDiagnosticStyles}
${stylesheetSyntaxReviewStyles}
`

export function openPageStylesheetsDialog(options: {
  engine: Engine
  mount: HTMLElement
  trigger: HTMLElement
  canvasFrame?: HTMLIFrameElement
  findClass?: string
  findComponent?: string
  i18n?: I18n
  device: ResponsiveDevice
  initialRule?: {
    sheetId: string
    selector: string
    range?: readonly [number, number]
    viewportWidth: number
    viewportHeight?: number
    focusId: string
  }
  accepts?: (sheets: readonly Sheets[number][]) => boolean
  onClose(applied: boolean): void
}): () => void {
  const { engine, mount, trigger, i18n, canvasFrame, findComponent, initialRule } = options
  const doc = mount.ownerDocument
  function english() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale)
  }
  const t = (key: keyof typeof labels) =>
    uiText(i18n, 'page_stylesheets.' + key, labels[key][english() ? 1 : 0])
  const originalPositions = new WeakMap<Sheets[number], number>()
  function createDraftSheets(source?: Sheets) {
    return (source ?? []).map((entry, index) => {
      const sheet = { ...entry }
      originalPositions.set(sheet, index)
      return sheet
    })
  }
  let expected = engine.toJSON().stylesheets
  let sheets = createDraftSheets(expected)
  const originRoot = initialRule ? engine.getTree().id : undefined
  let selected = initialRule
    ? Math.max(
        0,
        sheets.findIndex(({ id }) => id === initialRule.sheetId),
      )
    : 0
  let preview: ReturnType<typeof createReadOnlyPagePreview> | undefined
  let comparisonPreview: ReturnType<typeof createStylesheetComparisonPreview> | undefined
  let breakpointPairs: MediaQueryWidthPair[] = []
  let activePair: MediaQueryWidthPair | undefined
  let draftComparison = false
  let previewFromReview = false
  let reviewFromSyntax = false
  let previewSource: SigilDoc | undefined
  let previewTrigger: HTMLButtonElement | undefined
  let previewVersion = 0
  let restoreComputedFocus = false
  let selectedSelector: SelectedSelector | undefined
  let ruleChange: RuleChange | undefined
  let sourceReview: { property: string; index: number; view: StylesheetSelectorView } | undefined
  const selectorOrigins = new WeakMap<Sheets[number], SelectorOrigins>()
  const past: DraftSnapshot[] = []
  const future: DraftSnapshot[] = []
  let lastTyping: { control: TextControl; kind: string; caret: number; time: number } | undefined
  let composing = false
  let previewDevice = options.device
  let previewWidth = initialRule?.viewportWidth
  let previewHeight = initialRule?.viewportHeight
  let showingDraft = true
  let applying = false
  let closed = false
  let message:
    | 'rejected'
    | 'failed'
    | 'previewFailed'
    | 'ruleInserted'
    | 'ruleValuesUpdated'
    | 'copyStaged'
    | 'ruleRemoved'
    | 'ruleOrderMoved'
    | 'replaceStaged'
    | 'draftUndone'
    | 'draftRedone'
    | 'reviewRestored'
    | 'cssFixStaged'
    | 'cssBatchStaged'
    | undefined
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-page-stylesheets'
  dialog.toggleAttribute('data-focus-rule-editor', !!initialRule)
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = css
  const header = doc.createElement('header')
  header.className = 'sigil-page-stylesheets-header'
  const title = doc.createElement('h2')
  title.id = 'sigil-page-stylesheets-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const form = doc.createElement('form')
  const workspace = doc.createElement('div')
  workspace.className = 'sigil-page-stylesheets-workspace'
  function field(control: HTMLElement) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    label.append(caption, control)
    return { label, caption }
  }
  const order = doc.createElement('select')
  const orderField = field(order)
  const list = doc.createElement('aside')
  const controls = doc.createElement('div')
  controls.className = 'sigil-page-stylesheets-controls'
  const button = () => {
    const result = doc.createElement('button')
    result.type = 'button'
    return result
  }
  const history = doc.createElement('div')
  history.className = 'sigil-page-stylesheets-history'
  history.setAttribute('role', 'group')
  const undo = button()
  undo.setAttribute('aria-keyshortcuts', 'Control+Z Meta+Z')
  const redo = button()
  redo.setAttribute('aria-keyshortcuts', 'Control+Shift+Z Meta+Shift+Z Control+Y')
  history.append(undo, redo)
  header.append(title, history)
  const add = button()
  const up = button()
  const down = button()
  const remove = button()
  const outline = button()
  const checkSyntax = button()
  const returnToSyntax = button()
  let canReturnToSyntax = false
  let syntaxOrigin: HTMLButtonElement | undefined
  controls.append(add, up, down, remove)
  const empty = doc.createElement('p')
  list.append(orderField.label, empty, controls, outline, checkSyntax)
  const editor = doc.createElement('section')
  editor.setAttribute('data-css-editor', '')
  const id = doc.createElement('input')
  id.spellcheck = false
  id.autocapitalize = 'none'
  id.autocomplete = 'off'
  const nameField = field(id)
  const rules = doc.createElement('textarea')
  rules.rows = 14
  rules.spellcheck = false
  rules.autocapitalize = 'none'
  rules.wrap = 'soft'
  rules.placeholder = '.workshop-card { border-radius: 12px; }'
  rules.id = title.id + '-rules'
  const rulesCaption = doc.createElement('label')
  rulesCaption.htmlFor = rules.id
  const selectAtCursor = button()
  selectAtCursor.setAttribute('aria-keyshortcuts', 'Alt+Enter')
  selectAtCursor.setAttribute('aria-controls', title.id + '-selected-rule')
  const rulesHeader = doc.createElement('div')
  rulesHeader.className = 'sigil-page-stylesheets-css-heading'
  rulesHeader.append(rulesCaption, selectAtCursor, returnToSyntax)
  const cursorFeedback = doc.createElement('p')
  cursorFeedback.className = 'sigil-page-stylesheets-css-feedback'
  cursorFeedback.setAttribute('role', 'status')
  cursorFeedback.hidden = true
  const diagnostics = createStylesheetDiagnostics(rules, {
    text: t,
    locate: (start, end) => revealStylesheetRange(rules, start, end),
    applyFix(fix, checked) {
      const sheet = sheets[selected]
      if (!sheet || rules.value !== checked) return false
      const caret = stageSyntaxFix(sheet, checked, fix)
      if (caret === undefined) return false
      loadSelection()
      revealStylesheetRange(rules, caret, caret)
      return true
    },
  })
  const rulesEditor = doc.createElement('section')
  rulesEditor.append(rulesHeader, cursorFeedback, diagnostics.element, diagnostics.status, rules)
  const ruleContext = doc.createElement('section')
  ruleContext.id = title.id + '-selected-rule'
  ruleContext.className = 'sigil-page-stylesheets-rule-target'
  ruleContext.tabIndex = -1
  const ruleContextSelector = doc.createElement('code')
  ruleContextSelector.id = ruleContext.id + '-selector'
  const ruleContextScope = doc.createElement('small')
  ruleContextScope.id = ruleContext.id + '-scope'
  ruleContext.setAttribute('aria-describedby', `${ruleContextSelector.id} ${ruleContextScope.id}`)
  ruleContext.append(ruleContextSelector, ruleContextScope)
  const moreRuleActions = doc.createElement('details')
  moreRuleActions.className = 'sigil-page-stylesheets-rule-actions'
  const moreRuleActionsSummary = doc.createElement('summary')
  const moreRuleActionsBody = doc.createElement('div')
  moreRuleActionsBody.className = 'sigil-page-stylesheets-rule-actions-body'
  moreRuleActions.append(moreRuleActionsSummary, moreRuleActionsBody)
  const previewSelector = button()
  const previewRuleChange = button()
  const removeRule = button()
  const removalReview = doc.createElement('section')
  removalReview.id = title.id + '-remove-rule'
  removalReview.className = 'sigil-stylesheet-rule-removal'
  removalReview.hidden = true
  removeRule.setAttribute('aria-controls', removalReview.id)
  const removalScope = doc.createElement('small')
  const removalCode = doc.createElement('pre')
  removalCode.tabIndex = 0
  const removalHint = doc.createElement('p')
  const removalActions = doc.createElement('div')
  removalActions.className = 'sigil-page-stylesheets-controls'
  const cancelRemoval = button()
  const stageRemoval = button()
  stageRemoval.dataset.removeRuleStage = ''
  removalActions.append(cancelRemoval, stageRemoval)
  removalReview.append(removalScope, removalCode, removalHint, removalActions)
  const sourceTools = doc.createElement('div')
  sourceTools.className = 'sigil-page-stylesheets-controls sigil-page-stylesheets-source'
  sourceTools.hidden = true
  const sourcePosition = doc.createElement('p')
  sourcePosition.setAttribute('role', 'status')
  const nextSource = button()
  const backToDraft = button()
  sourceTools.append(sourcePosition, nextSource, backToDraft)
  const computedStyles = createStylesheetComputedStyles(dialog, i18n, t, locateComputedDeclaration)
  const selectorReview = createStylesheetSelectorPreview(doc, {
    i18n,
    text: t,
    locate(id) {
      const located = comparisonPreview?.locate(id) ?? preview?.locateComponent?.(id) ?? false
      computedStyles.setTargets(
        draftComparison && id ? comparisonPreview?.readTargets(id) : undefined,
        previewDevice,
        draftComparison && id && comparisonPreview?.matchesDraft(id)
          ? activeRuleSource()?.rule.declarations
          : undefined,
      )
      return located
    },
  })
  const search = createStylesheetSearch(doc, {
    i18n,
    className: options.findClass,
    readComponent:
      canvasFrame && findComponent
        ? () => {
            const root = engine.getTree()
            const node = findNode(root, findComponent)
            const target = canvasFrame.contentDocument?.querySelector(
              `[data-sigil-id="${CSS.escape(findComponent)}"]`,
            )
            if (node && target)
              return { name: componentDisplayName(node, { i18n, root: node === root }), target }
          }
        : undefined,
    read: () => sheets,
    locate({ sheet, start, end, selector, context, media }, mode) {
      if (declarations.focusPending()) return
      const target = sheets[sheet]
      if (!target) return
      if (sheet !== selected) {
        selected = sheet
        loadSelection()
      }
      const block = readStylesheetRuleBlock(target.rules, start, end)
      selectFoundRule(
        target,
        start,
        end,
        block,
        selector ? { selector, context, media } : undefined,
        mode === 'component' ? findComponent : undefined,
      )
      revealStylesheetRange(rules, start, end)
    },
  })
  outline.addEventListener('click', () => search.openOutline(outline))
  const classRule = createClassRuleBuilder(doc, {
    className: options.findClass,
    text: t,
    english,
    read: () => sheets,
    insert(target, rule, device) {
      if (declarations.focusPending()) return
      if (isStale() || (target && !sheets.includes(target))) return
      let appended: ReturnType<typeof appendClassRule>
      try {
        appended = appendClassRule(target?.rules ?? '', rule)
      } catch {
        return
      }
      if (!appended) return
      rememberDraft()
      let sheet = target
      if (!sheet) {
        let id = 'class-rules'
        let next = 2
        while (sheets.some((entry) => entry.id === id)) id = 'class-rules-' + next++
        sheet = { id, rules: '' }
        sheets.push(sheet)
      }
      sheet.rules = appended.rules
      selected = sheets.indexOf(sheet)
      if (device) {
        previewDevice = device
        previewWidth = undefined
      }
      message = 'ruleInserted'
      loadSelection()
      const offset = textareaOffset(appended.rules, appended.start)
      revealStylesheetRange(rules, offset, rules.value.length)
      return sheet
    },
  })
  const declarations = createStylesheetDeclarationEditor(doc, {
    text: t,
    english,
    changed: render,
    focusSource: () => rules.focus(),
    ...(initialRule && {
      preview() {
        if (selectedSelector) startPreview(previewSelector, selectedSelector)
      },
    }),
    isCurrent: ({ sheet, source }) =>
      !isStale() && sheets.includes(sheet) && sheet.rules === source,
    stage({ sheet, rule, source: expectedSource }, source, end) {
      if (isStale() || !sheets.includes(sheet) || sheet.rules !== expectedSource) return false
      const start = textareaOffset(source, rule.start)
      const updated = readStylesheetRule(source, start)
      if (!updated || updated.end !== end) return false
      rememberDraft()
      const origins = selectorOrigins.get(sheet)
      const originalSelector = origins?.get(rule.start) ?? rule.selector
      if (origins || originalSelector !== updated.selector) {
        const delta = source.length - expectedSource.length
        const nextOrigins = new Map<number, string>()
        for (const [at, original] of origins ?? [])
          if (at !== rule.start) nextOrigins.set(at >= rule.end ? at + delta : at, original)
        if (originalSelector !== updated.selector) nextOrigins.set(updated.start, originalSelector)
        selectorOrigins.set(sheet, nextOrigins)
      }
      selectedSelector = {
        selector: updated.selector,
        context: updated.context,
        media: updated.media,
        focusId: selectedSelector?.focusId,
        beforeSelector: originalSelector,
        ruleSource: { sheet, source, rule: updated },
      }
      sheet.rules = source
      selected = sheets.indexOf(sheet)
      message = 'ruleValuesUpdated'
      loadSelection(true)
      declarations.select({ sheet, source, rule: updated })
      const block = readStylesheetRuleBlock(source, start)
      selectRuleTarget(block && { sheet, source, rule: block })
      revealStylesheetRange(rules, start, textareaOffset(source, end))
      return true
    },
  })
  const ruleCopy = createStylesheetRuleCopy(doc, {
    text: t,
    current: isRuleCurrent,
    stage({ sheet, source }, copy) {
      if (
        isStale() ||
        sheet !== sheets[selected] ||
        sheet.rules !== source ||
        declarations.pending()
      )
        return false
      const start = textareaOffset(copy.rules, copy.start)
      const end = textareaOffset(copy.rules, copy.end)
      const block = readStylesheetRuleBlock(copy.rules, start, end)
      if (block?.start !== copy.start || block.end !== copy.end) return false

      rememberDraft()
      rebaseSelectorOrigins(sheet, copy.insertAt, copy.insertAt, copy.rules.length - source.length)
      const rule = block.standalone ? readStylesheetRule(copy.rules, start, end) : undefined
      const ruleSource = rule ? { sheet, source: copy.rules, rule } : undefined
      selectedSelector = block.standalone
        ? {
            selector: block.selector,
            context: block.context,
            media: block.media,
            focusId: selectedSelector?.focusId,
            ruleSource,
          }
        : undefined
      sourceReview = undefined
      sheet.rules = copy.rules
      message = 'copyStaged'
      loadSelection(true)
      declarations.select(ruleSource)
      selectRuleTarget({ sheet, source: copy.rules, rule: block })
      revealStylesheetRange(rules, start, end)
      return true
    },
  })
  const ruleOrder = createStylesheetRuleOrder(doc, {
    id: title.id + '-rule-order',
    text: t,
    current: isRuleCurrent,
    focusSource: () => rules.focus({ preventScroll: true }),
    stage(target, plan) {
      if (!isRuleCurrent(target) || composing || declarations.pending()) return false
      const { sheet, source, rule } = target
      const moved = moveStylesheetRule(source, rule, plan)
      const start = textareaOffset(moved.rules, moved.start)
      const end = textareaOffset(moved.rules, moved.end)
      const block = readStylesheetRuleBlock(moved.rules, start, end)
      if (block?.start !== moved.start || block.end !== moved.end) return false
      const focusId = selectedSelector?.focusId

      rememberDraft()
      ruleChange = { kind: 'order', before: sheets.map((entry) => ({ ...entry })) }
      const origins = selectorOrigins.get(sheet)
      if (origins)
        selectorOrigins.set(
          sheet,
          new Map(Array.from(origins, ([at, original]) => [moved.remapOffset(at), original])),
        )
      const editable = block.standalone ? readStylesheetRule(moved.rules, start, end) : undefined
      const ruleSource = editable ? { sheet, source: moved.rules, rule: editable } : undefined
      selectedSelector = block.standalone
        ? {
            selector: block.selector,
            context: block.context,
            media: block.media,
            focusId,
            beforeSelector: origins?.get(rule.start),
            ruleSource,
          }
        : undefined
      sourceReview = undefined
      message = 'ruleOrderMoved'
      sheet.rules = moved.rules
      selectRuleTarget({ sheet, source: sheet.rules, rule: block }, true)
      loadSelection(true)
      declarations.select(ruleSource)
      rules.setSelectionRange(start, end)
      return true
    },
  })
  const valueReplace = createStylesheetValueReplace(doc, {
    text: t,
    english,
    read: () => sheets,
    stage(edits) {
      if (
        isStale() ||
        declarations.pending() ||
        edits.some(({ sheet, source }) => !sheets.includes(sheet) || sheet.rules !== source)
      )
        return false
      rememberDraft()
      for (const edit of edits) {
        selectorOrigins.delete(edit.sheet)
        edit.sheet.rules = edit.rules
      }
      message = 'replaceStaged'
      loadSelection(true)
      return true
    },
    focusPreview() {
      ;(openPreview.disabled ? rules : openPreview).focus()
    },
  })
  const ruleActions = doc.createElement('div')
  ruleActions.className = 'sigil-page-stylesheets-controls'
  ruleActions.append(declarations.trigger, previewSelector, previewRuleChange)
  const moreRuleControls = doc.createElement('div')
  moreRuleControls.className = 'sigil-page-stylesheets-controls'
  moreRuleControls.append(ruleCopy.trigger, ruleOrder.trigger, removeRule)
  moreRuleActionsBody.append(moreRuleControls, ruleCopy.element, ruleOrder.element, removalReview)
  editor.append(
    nameField.label,
    ruleContext,
    ruleActions,
    declarations.element,
    moreRuleActions,
    sourceTools,
    rulesEditor,
  )
  function textareaOffset(source: string, offset: number) {
    return source.slice(0, offset).replace(/\r\n?/gu, '\n').length
  }
  function selectFoundRule(
    sheet: Sheets[number],
    start: number,
    end: number,
    block: ReturnType<typeof readStylesheetRuleBlock>,
    fallback?: StylesheetPreviewSelector,
    focusId?: string,
  ) {
    sourceReview = undefined
    ruleChange = undefined
    cursorFeedback.hidden = true
    moreRuleActions.open = false
    const source = sheet.rules
    const rule = block?.standalone === false ? undefined : readStylesheetRule(source, start, end)
    const ruleSource = rule ? { sheet, source, rule } : undefined
    declarations.select(ruleSource)
    selectRuleTarget(block && { sheet, source, rule: block })
    const previewRule = rule ?? (block?.standalone ? block : fallback)
    selectedSelector = previewRule
      ? {
          selector: previewRule.selector,
          context: previewRule.context,
          media: previewRule.media,
          focusId,
          beforeSelector: rule && selectorOrigins.get(sheet)?.get(rule.start),
          ruleSource,
        }
      : undefined
    syncSelectorAction()
    reviewSource()
  }
  function selectCursorRule() {
    if (previewSource || isStale() || composing || declarations.focusPending()) return
    const sheet = sheets[selected]
    if (!sheet) return
    const { selectionStart: start, selectionEnd: end } = rules
    const block = readStylesheetRuleBlock(sheet.rules, start, end)
    cursorFeedback.hidden = !!block
    if (!block) return
    selectFoundRule(sheet, start, end, block)
    ruleContext.focus()
  }
  selectAtCursor.addEventListener('click', selectCursorRule)
  rules.addEventListener('keydown', (event) => {
    if (
      event.isComposing ||
      composing ||
      event.keyCode === 229 ||
      !matchShortcut('alt+enter', event)
    )
      return
    event.preventDefault()
    event.stopPropagation()
    selectCursorRule()
  })
  moreRuleActions.addEventListener('keydown', (event) => {
    if (event.isComposing || event.key !== 'Escape' || !moreRuleActions.open) return
    event.preventDefault()
    event.stopPropagation()
    moreRuleActions.open = false
    moreRuleActionsSummary.focus()
  })
  function isRuleCurrent({ sheet, source }: StylesheetRuleTarget) {
    return !isStale() && sheet === sheets[selected] && sheet.rules === source
  }
  function rebaseSelectorOrigins(sheet: Sheets[number], start: number, end: number, delta: number) {
    const origins = selectorOrigins.get(sheet)
    if (!origins) return
    const rebased = new Map<number, string>()
    for (const [at, original] of origins) {
      if (at < start) rebased.set(at, original)
      else if (at >= end) rebased.set(at + delta, original)
    }
    selectorOrigins.set(sheet, rebased)
  }
  function selectRuleTarget(target?: StylesheetRuleTarget, keepOrderOpen = false) {
    removalReview.hidden = true
    ruleCopy.select(target)
    ruleOrder.select(target, keepOrderOpen)
    syncRuleTarget()
  }
  function syncRuleTarget() {
    const target = ruleCopy.currentSelection()
    ruleContext.hidden = moreRuleActions.hidden = !target
    const selector = target?.rule.selector ?? ''
    const scope = target?.rule.context ?? ''
    if (ruleContextSelector.textContent !== selector) ruleContextSelector.textContent = selector
    if (ruleContextScope.textContent !== scope) ruleContextScope.textContent = scope
    ruleContextScope.hidden = !scope
    const disabled = !target || composing || declarations.pending()
    if (!target) removalReview.hidden = true
    if (target && !removalReview.hidden)
      removalScope.textContent = [target.sheet.id || t('unnamed'), target.rule.context]
        .filter(Boolean)
        .join(' · ')
    removeRule.hidden = !target
    removeRule.disabled = stageRemoval.disabled = disabled
    removeRule.setAttribute('aria-expanded', String(!removalReview.hidden))
  }
  function closeRemovalReview() {
    removalReview.hidden = true
    syncRuleTarget()
    ;(removeRule.disabled ? rules : removeRule).focus({ preventScroll: true })
  }
  ruleCopy.trigger.addEventListener('click', () => {
    ruleOrder.close()
    removalReview.hidden = true
    syncRuleTarget()
  })
  ruleOrder.trigger.addEventListener('click', () => {
    ruleCopy.select(ruleCopy.currentSelection())
    removalReview.hidden = true
    syncRuleTarget()
  })
  removeRule.addEventListener('click', () => {
    const target = ruleCopy.currentSelection()
    if (!target || removeRule.disabled) return
    if (!removalReview.hidden) return closeRemovalReview()
    ruleOrder.close()
    ruleCopy.select(target)
    removalCode.textContent = target.source.slice(target.rule.start, target.rule.end)
    removalReview.hidden = false
    syncRuleTarget()
    cancelRemoval.focus({ preventScroll: true })
    removalReview.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
  cancelRemoval.addEventListener('click', closeRemovalReview)
  removalReview.addEventListener('keydown', (event) => {
    if (event.isComposing || event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    closeRemovalReview()
  })
  stageRemoval.addEventListener('click', () => {
    const target = ruleCopy.currentSelection()
    if (!target || removalReview.hidden || stageRemoval.disabled) return
    const { sheet, source, rule } = target
    const removed = removeStylesheetRule(source, rule)
    rememberDraft()
    ruleChange = { kind: 'removal', before: sheets.map((entry) => ({ ...entry })) }
    rebaseSelectorOrigins(sheet, removed.start, removed.end, removed.rules.length - source.length)
    selectedSelector = rule.standalone
      ? {
          selector: rule.selector,
          context: rule.context,
          media: rule.media,
          focusId: selectedSelector?.focusId,
        }
      : undefined
    sourceReview = undefined
    message = 'ruleRemoved'
    sheet.rules = removed.rules
    selectRuleTarget()
    loadSelection(true)
    const caret = textareaOffset(sheet.rules, removed.start)
    rules.setSelectionRange(caret, caret)
    ;(previewRuleChange.disabled ? rules : previewRuleChange).focus({ preventScroll: true })
  })
  function activeRuleSource(): RuleSource | undefined {
    const selection = selectedSelector
    const target = selection?.ruleSource
    if (!selection || !target || target.sheet !== sheets[selected]) return
    const source = target.sheet.rules
    if (source === target.source) return target
    const rule = readStylesheetRule(source, textareaOffset(target.source, target.rule.start))
    if (!rule) return
    const oldHeader = target.source.slice(0, target.rule.bodyStart).replace(/\r\n?/gu, '\n')
    const header = source.slice(0, rule.bodyStart).replace(/\r\n?/gu, '\n')
    if (header !== oldHeader) return
    const updated = { sheet: target.sheet, source, rule }
    selection.ruleSource = updated
    return updated
  }
  function reviewSource(jump = false) {
    const review = sourceReview
    const target = review && !previewSource ? activeRuleSource() : undefined
    sourceTools.hidden = !target
    if (!review || !target) return
    const declarations = target.rule.declarations.filter(
      ({ property }) => property === review.property,
    )
    const total = declarations.length
    sourcePosition.hidden = !total
    nextSource.hidden = total < 2
    if (!total) return
    review.index %= total
    const description = t(total > 1 ? 'sourceDeclarationPosition' : 'sourceDeclaration')
      .replace('{property}', () => review.property)
      .replace('{index}', String(review.index + 1))
      .replace('{total}', String(total))
    if (sourcePosition.textContent !== description) sourcePosition.textContent = description
    const declaration = declarations[review.index]!
    if (jump)
      revealStylesheetRange(
        rules,
        textareaOffset(target.source, declaration.propertyStart),
        textareaOffset(target.source, declaration.statementEnd),
      )
  }
  function locateComputedDeclaration(property: string) {
    const view = selectorReview.readView()
    const target = activeRuleSource()
    if (
      !draftComparison ||
      !view.id ||
      !comparisonPreview?.matchesDraft(view.id) ||
      !target?.rule.declarations.some((declaration) => declaration.property === property)
    )
      return
    sourceReview = { property, index: 0, view }
    closePreview(false)
    render()
    reviewSource(true)
  }
  nextSource.addEventListener('click', () => {
    if (!sourceReview) return
    sourceReview.index++
    reviewSource(true)
  })
  backToDraft.addEventListener('click', () => {
    if (sourceReview && selectedSelector && activeRuleSource())
      startPreview(previewSelector, selectedSelector, sourceReview.view)
  })
  workspace.append(search.element, classRule.element, valueReplace.element, list, editor)
  const previewArea = doc.createElement('section')
  previewArea.className = 'sigil-page-stylesheets-preview'
  previewArea.hidden = true
  const previewTools = doc.createElement('div')
  previewTools.className = 'sigil-page-stylesheets-preview-tools'
  const before = button()
  const after = button()
  const device = doc.createElement('select')
  const deviceField = field(device)
  const devices = ['desktop', 'tablet', 'mobile'] as const
  const deviceOptions = devices.map((key) => {
    const item = doc.createElement('option')
    item.value = key
    device.append(item)
    return { item, key }
  })
  const viewport = doc.createElement('div')
  viewport.id = title.id + '-viewport'
  const compareBreakpoint = button()
  compareBreakpoint.dataset.stylesheetCompare = ''
  compareBreakpoint.setAttribute('aria-controls', viewport.id)
  const compareDraft = button()
  compareDraft.dataset.stylesheetCompare = ''
  compareDraft.setAttribute('aria-controls', viewport.id)
  const pairSelect = doc.createElement('select')
  const pairField = field(pairSelect)
  pairField.label.dataset.breakpointChoice = ''
  const widthControl = createViewportWidthControl({
    mount: dialog,
    i18n,
    getTitle: () => t(initialRule ? 'size' : 'width'),
    observeWidthOf: viewport,
    getCurrentWidth: () =>
      preview?.getViewportWidth() ?? previewWidth ?? BLOCK_PREVIEW_DEVICE_WIDTHS[previewDevice],
    getViewportWidth: () => previewWidth ?? null,
    getReferenceWidth: () => options.canvasFrame?.contentWindow?.innerWidth ?? null,
    getRuleBreakpointWidths: () =>
      previewTrigger === previewSelector || previewTrigger === previewRuleChange
        ? mediaQueryWidthEdges(selectedSelector?.media ?? [])
        : [],
    setViewportWidth: (width) => setPreviewSize(deviceForViewportWidth(width), width),
    resetViewportWidth: () => setPreviewSize(previewDevice),
    ...(initialRule && {
      previewSize: {
        readHeight: () => previewHeight,
        set: (width, height) =>
          setPreviewSize(
            width === null ? previewDevice : deviceForViewportWidth(width),
            width ?? undefined,
            height,
          ),
      },
    }),
  })
  previewTools.append(
    before,
    after,
    deviceField.label,
    widthControl.button,
    compareDraft,
    compareBreakpoint,
    pairField.label,
  )
  previewArea.append(previewTools, selectorReview.element, computedStyles.element, viewport)
  const status = doc.createElement('p')
  status.className = 'sigil-page-stylesheets-status'
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-page-stylesheets-actions'
  const cancel = button()
  const reload = button()
  const openReview = button()
  const openPreview = button()
  const back = button()
  const apply = button()
  apply.type = 'submit'
  const draftReview = createStylesheetDraftReview(doc, {
    id: title.id,
    text: t,
    locate(index, line) {
      if (isStale() || !sheets[index]) return
      if (reviewFromSyntax) canReturnToSyntax = true
      closeDraftReview(false)
      selected = index
      loadSelection()
      const source = rules.value
      let start = 0
      for (let at = 1; at < line; at++) {
        const next = source.indexOf('\n', start)
        if (next < 0) break
        start = next + 1
      }
      const end = source.indexOf('\n', start)
      revealStylesheetRange(rules, start, end < 0 ? source.length : end)
    },
    restore({ before, after }, source, block): boolean {
      if (
        !before ||
        !after ||
        closed ||
        draftReview.element.hidden ||
        isStale() ||
        declarations.pending()
      )
        return false
      const { sheet, index } = after
      if (
        sheets[index] !== sheet ||
        sheet.rules !== source ||
        expected?.[before.index] !== before.sheet
      )
        return false
      const restored = restoreStylesheetDiffBlock(before.sheet.rules, source, block)
      if (restored.rules === source) return false
      rememberDraft()
      rebaseSelectorOrigins(
        sheet,
        restored.start,
        restored.previousEnd,
        restored.rules.length - source.length,
      )
      sheet.rules = restored.rules
      message = 'reviewRestored'
      if (dirty()) {
        if (selected === index) loadSelection()
        draftReview.open(
          collectStylesheetDraftChanges(expected ?? [], sheets, originalPositions),
          index,
        )
        render()
      } else {
        if (reviewFromSyntax) canReturnToSyntax = true
        closeDraftReview(false)
        selected = index
        loadSelection()
        revealStylesheetRange(
          rules,
          textareaOffset(sheet.rules, restored.start),
          textareaOffset(sheet.rules, restored.end),
        )
      }
      return true
    },
  })
  const syntaxReview = createStylesheetSyntaxReview(doc, {
    id: title.id,
    text: t,
    read: () => sheets,
    locate(sheet, raw, problem) {
      const index = sheets.indexOf(sheet)
      if (isStale() || index < 0 || sheet.rules !== raw) return
      closeSyntaxReview(false)
      canReturnToSyntax = true
      selected = index
      loadSelection()
      revealStylesheetRange(rules, problem.start, problem.end)
    },
    applyFix(sheet, raw, checked, fix) {
      if (sheet.rules !== raw || stageSyntaxFix(sheet, checked, fix) === undefined) return false
      if (sheets[selected] === sheet) loadSelection()
      else render()
      return true
    },
    applyBatch(changes) {
      if (!syntaxReview.batchOpen() || !stageSyntaxFixes(changes, 'cssBatchStaged')) return false
      if (changes.some(({ sheet }) => sheets[selected] === sheet)) loadSelection()
      return true
    },
    batchModeChanged: render,
  })
  actions.append(cancel, reload, openReview, openPreview, back, apply, syntaxReview.batchActions)
  form.append(workspace, previewArea, draftReview.element, syntaxReview.element, status, actions)
  dialog.append(style, header, form)

  function textRange(control: TextControl): TextRange {
    const start = control.selectionStart ?? 0
    return {
      start,
      end: control.selectionEnd ?? start,
      direction: control.selectionDirection ?? 'none',
    }
  }
  function snapshot(edit?: TextEdit): DraftSnapshot {
    return {
      sheets: sheets.map((sheet) => ({ ...sheet, sheet, origins: selectorOrigins.get(sheet) })),
      selected,
      selector: selectedSelector && { ...selectedSelector },
      ruleTarget: ruleCopy.currentSelection(),
      ruleChange,
      nameRange: edit?.control === id ? edit.range : textRange(id),
      sourceRange: edit?.control === rules ? edit.range : textRange(rules),
      sourceScroll: rules.scrollTop,
    }
  }
  function rememberDraft(edit?: TextEdit) {
    past.push(snapshot(edit))
    if (past.length > draftHistoryLimit) past.shift()
    future.length = 0
    lastTyping = undefined
    if (ruleChange?.kind === 'removal') selectedSelector = undefined
    ruleChange = undefined
    removalReview.hidden = true
  }
  function stageSyntaxFix(sheet: Sheets[number], checked: string, fix: StylesheetSyntaxFix) {
    const plans = stageSyntaxFixes(
      [{ sheet, raw: sheet.rules, source: checked, fixes: [fix] }],
      'cssFixStaged',
    )
    const plan = plans?.[0]
    const edit = plan?.edits[0]
    if (plan && edit) return textareaOffset(plan.rules, edit.start + edit.replacement.length)
  }
  function stageSyntaxFixes(
    changes: readonly ReviewedStylesheetFixes[],
    status: 'cssFixStaged' | 'cssBatchStaged',
  ) {
    if (closed || isStale() || composing || declarations.pending() || !changes.length) return
    const current = new Set(sheets)
    const plans = []
    for (const { sheet, raw, source, fixes } of changes) {
      if (!current.delete(sheet) || sheet.rules !== raw) return
      const plan = planStylesheetSyntaxFixes(raw, source, fixes)
      if (!plan) return
      plans.push({ sheet, ...plan })
    }
    rememberDraft()
    for (const { sheet, rules, edits } of plans) {
      for (let index = edits.length - 1; index >= 0; index--) {
        const { start, end, replacement } = edits[index]!
        rebaseSelectorOrigins(sheet, start, end, replacement.length - (end - start))
      }
      sheet.rules = rules
    }
    message = status
    return plans
  }
  function stepDraft(direction: 'undo' | 'redo', origin?: HTMLButtonElement) {
    if (
      closed ||
      previewSource ||
      !draftReview.element.hidden ||
      isStale() ||
      composing ||
      declarations.pending()
    )
      return
    const from = direction === 'undo' ? past : future
    const to = direction === 'undo' ? future : past
    const next = from.pop()
    if (!next) return
    lastTyping = undefined
    to.push(snapshot())
    const focused = origin ?? doc.activeElement
    // Keep stylesheet identity for tools that track the selected sheet.
    sheets = next.sheets.map(({ sheet, id, rules, origins }) => {
      sheet.id = id
      sheet.rules = rules
      if (origins) selectorOrigins.set(sheet, origins)
      else selectorOrigins.delete(sheet)
      return sheet
    })
    selected = next.selected
    selectedSelector = next.selector && { ...next.selector }
    ruleChange = next.ruleChange
    sourceReview = undefined
    message = direction === 'undo' ? 'draftUndone' : 'draftRedone'
    loadSelection(true)
    declarations.select(selectedSelector?.ruleSource)
    selectRuleTarget(next.ruleTarget)
    id.setSelectionRange(next.nameRange.start, next.nameRange.end, next.nameRange.direction)
    rules.setSelectionRange(
      next.sourceRange.start,
      next.sourceRange.end,
      next.sourceRange.direction,
    )
    rules.scrollTop = next.sourceScroll
    syntaxReview.refresh()
    if (focused === undo && undo.disabled) redo.focus({ preventScroll: true })
    else if (focused === redo && redo.disabled) undo.focus({ preventScroll: true })
    else if (origin) origin.focus({ preventScroll: true })
    else if (!dialog.contains(doc.activeElement) || focused?.closest('[hidden]')) {
      if (!syntaxReview.element.hidden) syntaxReview.focus()
      else (sheets.length ? order : add).focus({ preventScroll: true })
    }
  }

  function isStale() {
    return (
      engine.toJSON().stylesheets !== expected ||
      (originRoot !== undefined && engine.getTree().id !== originRoot)
    )
  }
  function dirty() {
    const previous = expected ?? []
    return (
      previous.length !== sheets.length ||
      sheets.some(
        ({ id, rules }, index) => previous[index]?.id !== id || previous[index]?.rules !== rules,
      )
    )
  }
  function invalidNames() {
    const ids = sheets.map((sheet) => sheet.id)
    return ids.some((name) => !name.trim()) || new Set(ids).size !== ids.length
  }
  function syncSelectorAction(disabled = isStale() || invalidNames() || declarations.pending()) {
    previewSelector.hidden = !selectedSelector || ruleChange?.kind === 'removal'
    previewRuleChange.hidden = !ruleChange
    previewRuleChange.textContent = t(
      ruleChange?.kind === 'order' ? 'compareRuleOrder' : 'compareRemoval',
    )
    previewSelector.disabled = previewRuleChange.disabled = disabled
    syncRuleTarget()
  }
  function comparisonText(key: keyof typeof labels) {
    if (previewTrigger === previewRuleChange && ruleChange) {
      const orderChanged = ruleChange.kind === 'order'
      if (key === 'before') return t(orderChanged ? 'beforeRuleOrder' : 'beforeRemoval')
      if (key === 'after') return t(orderChanged ? 'afterRuleOrder' : 'afterRemoval')
      if (key === 'draftPreviews') return t(orderChanged ? 'orderPreviews' : 'removalPreviews')
      if (key === 'compareDraft') return t(orderChanged ? 'compareRuleOrder' : 'compareRemoval')
    }
    return t(key)
  }
  function render() {
    const stale = isStale()
    const invalid = invalidNames()
    const changed = dirty()
    const pendingRule = declarations.pending()
    const reviewing = !draftReview.element.hidden
    const checkingSyntax = !syntaxReview.element.hidden
    const reviewingFixes = syntaxReview.batchOpen()
    const canCompare = changed || previewTrigger === previewRuleChange
    history.hidden = !!previewSource || reviewing
    undo.disabled = stale || pendingRule || composing || !past.length
    redo.disabled = stale || pendingRule || composing || !future.length
    id.readOnly = rules.readOnly = stale
    selectAtCursor.disabled = stale || pendingRule || composing || !rules.value.length
    diagnostics.refreshFixes(stale || pendingRule || composing)
    add.disabled = order.disabled = stale || pendingRule
    remove.disabled = stale || pendingRule || !sheets.length
    up.disabled = stale || pendingRule || selected === 0
    down.disabled = stale || pendingRule || selected >= sheets.length - 1
    openPreview.disabled = stale || invalid || !changed || pendingRule
    apply.disabled = openPreview.disabled || reviewingFixes
    backToDraft.disabled = openPreview.disabled
    reviewSource()
    editor.hidden = orderField.label.hidden = !sheets.length
    outline.hidden = !sheets.length
    checkSyntax.hidden = !sheets.length
    checkSyntax.disabled = stale || pendingRule || composing
    returnToSyntax.hidden = !canReturnToSyntax
    returnToSyntax.disabled = checkSyntax.disabled
    empty.hidden = !!sheets.length
    valueReplace.element.hidden = !sheets.length
    id.setAttribute('aria-invalid', String(invalid))
    cancel.hidden = reviewingFixes
    reload.hidden = !stale
    back.hidden = reviewingFixes || (!previewSource && !reviewing && !checkingSyntax)
    back.textContent = t(
      previewFromReview
        ? 'backToDraftReview'
        : reviewing && reviewFromSyntax
          ? 'backToSyntaxReview'
          : 'back',
    )
    openReview.hidden = !!previewSource || reviewing || reviewingFixes || !changed
    openReview.disabled = stale || !changed || pendingRule || composing
    openPreview.hidden = !!previewSource || checkingSyntax
    openPreview.textContent = t(reviewing ? 'sideBySideDraft' : 'preview')
    apply.hidden = reviewingFixes || (!!previewSource && !changed)
    status.hidden =
      !stale &&
      !invalid &&
      !message &&
      (reviewing || checkingSyntax || (!!previewSource && !changed))
    before.hidden = after.hidden = !canCompare || draftComparison
    before.textContent = comparisonText('before')
    after.textContent = comparisonText('after')
    deviceField.label.hidden = widthControl.button.hidden = !!activePair
    widthControl.button.disabled = !preview && !draftComparison
    widthControl.refresh()
    compareDraft.hidden = !canCompare || !!activePair
    compareDraft.textContent = comparisonText(
      draftComparison ? 'singleViewportShort' : 'compareDraft',
    )
    compareDraft.setAttribute(
      'aria-label',
      comparisonText(draftComparison ? 'singleViewport' : 'compareDraft'),
    )
    compareBreakpoint.hidden = !breakpointPairs.length || draftComparison
    compareBreakpoint.textContent = t(activePair ? 'singleViewportShort' : 'compareBreakpoint')
    compareBreakpoint.setAttribute(
      'aria-label',
      t(activePair ? 'singleViewport' : 'compareBreakpoint'),
    )
    pairField.label.hidden = !activePair || breakpointPairs.length < 2
    pairSelect.value = activePair ? String(breakpointPairs.indexOf(activePair)) : ''
    const text = t(
      stale
        ? 'stale'
        : invalid
          ? 'invalid'
          : pendingRule
            ? 'ruleValuesPending'
            : (message ?? (changed ? 'draft' : 'ordered')),
    )
    if (status.textContent !== text) status.textContent = text
    search.refresh()
    classRule.refresh(stale || pendingRule)
    declarations.refresh()
    ruleCopy.refresh(pendingRule || composing)
    ruleOrder.refresh(pendingRule || composing)
    syncSelectorAction(stale || invalid || pendingRule)
    valueReplace.refresh(stale, pendingRule)
  }
  function syncOrder() {
    const rows = sheets.map(({ id }, index) => {
      const row = doc.createElement('option')
      row.value = String(index)
      row.textContent = id || t('unnamed')
      return row
    })
    order.replaceChildren(...rows)
    order.size = Math.min(5, Math.max(2, rows.length))
    order.value = String(selected)
  }
  function loadSelection(keepSelector = false) {
    const current = sheets[selected]
    id.value = current?.id ?? ''
    rules.value = current?.rules ?? ''
    cursorFeedback.hidden = true
    diagnostics.check()
    if (!keepSelector) {
      selectedSelector = undefined
      ruleChange = undefined
      sourceReview = undefined
      moreRuleActions.open = false
      selectRuleTarget()
    }
    declarations.select()
    syncOrder()
    render()
  }
  function acceptsDraft(candidate = sheets) {
    try {
      if (options.accepts?.(candidate.map((sheet) => ({ ...sheet }))) === false) {
        message = 'rejected'
        render()
        return false
      }
    } catch {
      message = 'rejected'
      render()
      return false
    }
    return !isStale()
  }
  function paintPreview() {
    if (!previewSource) return
    const version = ++previewVersion
    const anchor = preview?.readAnchor() ?? comparisonPreview?.readAnchor(showingDraft ? 1 : 0)
    clearFrames()
    const beforeSheets =
      (previewTrigger === previewRuleChange ? ruleChange?.before : undefined) ?? expected
    const snapshot = { ...previewSource, stylesheets: showingDraft ? sheets : beforeSheets }
    const target =
      previewTrigger === previewSelector || previewTrigger === previewRuleChange
        ? selectedSelector
        : undefined
    const original =
      previewTrigger !== previewRuleChange && target?.beforeSelector
        ? { ...target, selector: target.beforeSelector }
        : target
    const rule = showingDraft ? target : original
    try {
      if (draftComparison) {
        const width = previewWidth ?? BLOCK_PREVIEW_DEVICE_WIDTHS[previewDevice]
        const showSelectors = original?.selector !== target?.selector
        comparisonPreview = createStylesheetComparisonPreview(viewport, {
          mode: 'draft',
          panes: [
            {
              snapshot: { ...previewSource, stylesheets: beforeSheets },
              width,
              height: previewHeight,
              device: previewDevice,
              rule: original,
              heading: 'before',
            },
            {
              snapshot: { ...previewSource, stylesheets: sheets },
              width,
              height: previewHeight,
              device: previewDevice,
              rule: target,
              heading: 'after',
            },
          ],
          showSelectors,
          anchor,
          i18n,
          canvasFrame,
          text: comparisonText,
          onMatches(matches) {
            if (target && previewVersion === version) {
              selectorReview.showMatches(matches, target, {
                displaySelector: !showSelectors,
                draftComparison: true,
              })
              if (restoreComputedFocus) {
                restoreComputedFocus = false
                computedStyles.focusSearch()
              }
            }
          },
        })
      } else if (activePair && rule) {
        const [lower, upper] = activePair
        comparisonPreview = createStylesheetComparisonPreview(viewport, {
          mode: 'breakpoint',
          panes: [
            {
              snapshot,
              width: lower,
              height: previewHeight,
              device: deviceForViewportWidth(lower),
              rule,
            },
            {
              snapshot,
              width: upper,
              height: previewHeight,
              device: deviceForViewportWidth(upper),
              rule,
            },
          ],
          i18n,
          canvasFrame,
          text: t,
          onMatches(matches) {
            if (previewVersion === version) selectorReview.showMatches(matches, rule)
          },
        })
      } else {
        preview = createReadOnlyPagePreview(viewport, snapshot, {
          device: previewDevice,
          viewportWidth: previewWidth,
          viewportHeight: previewHeight,
          canvasFrame,
          keepLocatedComponentInView: !!rule,
          onRendered: rule
            ? (frameDoc) =>
                queueMicrotask(() => {
                  if (previewVersion === version)
                    selectorReview.showMatches(
                      [readStylesheetSelectorMatches(frameDoc, rule)],
                      rule,
                    )
                })
            : undefined,
        })
        if (anchor) preview.followAnchor(anchor)
      }
      before.setAttribute('aria-pressed', String(!showingDraft))
      after.setAttribute('aria-pressed', String(showingDraft))
    } catch {
      closePreview(false)
      message = 'previewFailed'
    }
    render()
  }
  function clearFrames() {
    computedStyles.setTargets(undefined, previewDevice)
    preview?.destroy()
    comparisonPreview?.destroy()
    preview = undefined
    comparisonPreview = undefined
    viewport.replaceChildren()
  }
  function closePreview(restoreFocus = true) {
    const origin = previewTrigger
    if (previewFromReview) draftReview.element.hidden = false
    previewFromReview = false
    previewVersion++
    widthControl.close()
    computedStyles.element.open = false
    clearFrames()
    previewSource = undefined
    previewTrigger = undefined
    activePair = undefined
    draftComparison = false
    restoreComputedFocus = false
    breakpointPairs = []
    selectorReview.clear()
    previewArea.hidden = true
    workspace.hidden = !draftReview.element.hidden || !syntaxReview.element.hidden
    if (restoreFocus) {
      render()
      ;(origin ?? openPreview).focus({ preventScroll: true })
    }
  }
  function closeDraftReview(restoreFocus = true) {
    if (draftReview.element.hidden) return
    const returnToSyntax = reviewFromSyntax && restoreFocus
    reviewFromSyntax = false
    draftReview.close()
    if (returnToSyntax) {
      syntaxReview.element.hidden = false
      syntaxReview.refresh()
    } else if (syntaxOrigin) closeSyntaxReview(false)
    workspace.hidden = returnToSyntax
    if (restoreFocus) {
      render()
      openReview.focus({ preventScroll: true })
    }
  }
  function closeSyntaxReview(restoreFocus = true) {
    if (!syntaxOrigin) return
    const origin = syntaxOrigin
    syntaxOrigin = undefined
    syntaxReview.close()
    workspace.hidden = false
    if (restoreFocus) {
      render()
      origin.focus({ preventScroll: true })
    }
  }
  function translate() {
    title.textContent = t('title')
    history.setAttribute('aria-label', t('draftHistory'))
    undo.setAttribute('aria-label', t('undoDraft'))
    redo.setAttribute('aria-label', t('redoDraft'))
    undo.textContent = t('undo')
    redo.textContent = t('redo')
    orderField.caption.textContent = t('order')
    outline.textContent = search.outlineLabel()
    nameField.caption.textContent = t('id')
    rulesCaption.textContent = t('css')
    selectAtCursor.textContent = t('selectRuleAtCursor')
    cursorFeedback.textContent = t('cursorRuleMissing')
    diagnostics.translate()
    ruleContext.setAttribute('aria-label', t('selectedRule'))
    moreRuleActionsSummary.textContent = t('moreRuleActions')
    classRule.translate()
    declarations.translate()
    ruleCopy.translate()
    ruleOrder.translate()
    valueReplace.translate()
    empty.textContent = t('empty')
    removalReview.setAttribute('aria-label', t('removeRule'))
    removalHint.textContent = t('removeRuleHint')
    nextSource.textContent = t('nextSourceDeclaration')
    backToDraft.textContent = t('backToDraftComparison')
    deviceField.caption.textContent = t('device')
    pairField.caption.textContent = t('breakpointChoice')
    selectorReview.refresh()
    computedStyles.translate()
    draftReview.translate()
    syntaxReview.translate()
    comparisonPreview?.refresh()
    for (const { item, key } of deviceOptions) item.textContent = deviceLabel(key, i18n)
    for (const [control, key] of [
      [add, 'add'],
      [up, 'up'],
      [down, 'down'],
      [remove, 'remove'],
      [cancel, 'cancel'],
      [reload, 'reload'],
      [checkSyntax, 'checkCssSyntax'],
      [returnToSyntax, 'returnToCssSyntax'],
      [openReview, 'reviewChanges'],
      [previewSelector, 'selectorPreview'],
      [removeRule, 'removeRule'],
      [cancelRemoval, 'removeRuleCancel'],
      [stageRemoval, 'removeRuleStage'],
      [apply, 'apply'],
    ] as const)
      control.textContent = t(key)
    syncOrder()
    render()
  }
  order.addEventListener('change', () => {
    selected = Number(order.value)
    loadSelection()
  })
  undo.addEventListener('click', () => stepDraft('undo', undo))
  redo.addEventListener('click', () => stepDraft('redo', redo))
  for (const [control, key] of [
    [id, 'id'],
    [rules, 'rules'],
  ] as const) {
    let previous: TextRange | undefined
    let compositionRecorded = false
    control.addEventListener('blur', () => {
      lastTyping = previous = undefined
    })
    control.addEventListener('compositionstart', () => {
      composing = true
      compositionRecorded = false
      lastTyping = undefined
      if (key === 'rules') diagnostics.pause()
      render()
    })
    control.addEventListener('compositionend', () => {
      composing = false
      if (key === 'rules') diagnostics.defer()
      render()
    })
    control.addEventListener('beforeinput', (rawEvent) => {
      const event = rawEvent as InputEvent
      previous = textRange(control)
      if (
        event.cancelable &&
        (event.inputType === 'historyUndo' || event.inputType === 'historyRedo')
      ) {
        event.preventDefault()
        previous = undefined
        stepDraft(event.inputType === 'historyUndo' ? 'undo' : 'redo')
      }
    })
    control.addEventListener('input', (rawEvent) => {
      const event = rawEvent as InputEvent
      const range = previous
      previous = undefined
      const changed = sheets[selected]
      const kind = event.inputType
      if (!changed) return
      if (kind === 'historyUndo' || kind === 'historyRedo') {
        control.value = changed[key]
        if (range) control.setSelectionRange(range.start, range.end, range.direction)
        stepDraft(kind === 'historyUndo' ? 'undo' : 'redo')
        return
      }
      if (isStale() || changed[key].replace(/\r\n?/gu, '\n') === control.value) return
      const typing =
        kind === 'insertText' || kind === 'deleteContentBackward' || kind === 'deleteContentForward'
      const grouped =
        typing &&
        !!range &&
        range.start === range.end &&
        lastTyping?.control === control &&
        lastTyping.kind === kind &&
        lastTyping.caret === range.start &&
        event.timeStamp - lastTyping.time <= typingPauseMs
      if (!grouped && !(composing && compositionRecorded))
        rememberDraft(range && { control, range })
      if (composing) compositionRecorded = true
      const caret = control.selectionStart
      lastTyping =
        typing && !composing && caret !== null
          ? { control, kind, caret, time: event.timeStamp }
          : undefined
      if (key === 'rules') {
        selectorOrigins.delete(changed)
        cursorFeedback.hidden = true
        if (!composing) diagnostics.defer()
      }
      changed[key] = control.value
      message = undefined
      if (key === 'id' && order.options[selected])
        order.options[selected]!.textContent = id.value || t('unnamed')
      render()
    })
  }
  add.addEventListener('click', () => {
    rememberDraft()
    let number = sheets.length + 1
    while (sheets.some(({ id }) => id === 'stylesheet-' + number)) number++
    selected = sheets.length
    sheets.push({ id: 'stylesheet-' + number, rules: '' })
    message = undefined
    loadSelection()
    id.focus()
    id.select()
  })
  for (const [control, step] of [
    [up, -1],
    [down, 1],
  ] as const)
    control.addEventListener('click', () => {
      rememberDraft()
      const next = selected + step
      const [entry] = sheets.splice(selected, 1)
      sheets.splice(next, 0, entry!)
      selected = next
      message = undefined
      loadSelection(true)
      if (control.disabled) order.focus({ preventScroll: true })
    })
  remove.addEventListener('click', () => {
    rememberDraft()
    sheets.splice(selected, 1)
    selected = Math.max(0, Math.min(selected, sheets.length - 1))
    message = undefined
    loadSelection()
    ;(sheets.length ? order : add).focus()
  })
  reload.addEventListener('click', () => {
    closePreview(false)
    closeDraftReview(false)
    closeSyntaxReview(false)
    expected = engine.toJSON().stylesheets
    sheets = createDraftSheets(expected)
    selected = 0
    canReturnToSyntax = false
    past.length = future.length = 0
    lastTyping = undefined
    message = undefined
    loadSelection()
    ;(sheets.length ? order : add).focus()
  })
  function openSyntaxReview(resume = false) {
    if (checkSyntax.disabled || checkSyntax.hidden || isStale()) return
    message = undefined
    syntaxOrigin = resume ? returnToSyntax : checkSyntax
    workspace.hidden = true
    syntaxReview.open(resume)
    render()
  }
  checkSyntax.addEventListener('click', () => openSyntaxReview())
  returnToSyntax.addEventListener('click', () => openSyntaxReview(true))
  openReview.addEventListener('click', () => {
    if (openReview.disabled || openReview.hidden || isStale()) return
    const changes = collectStylesheetDraftChanges(expected ?? [], sheets, originalPositions)
    if (!changes.length) return
    reviewFromSyntax = !syntaxReview.element.hidden
    const scope = reviewFromSyntax ? syntaxReview.activeStylesheet() : undefined
    if (reviewFromSyntax) syntaxReview.element.hidden = true
    message = undefined
    workspace.hidden = true
    draftReview.open(changes, scope ? sheets.indexOf(scope) : selected)
    render()
  })
  function startPreview(
    origin: HTMLButtonElement,
    rule?: StylesheetPreviewSelector,
    resume?: StylesheetSelectorView,
  ) {
    const changed = dirty()
    const comparisonBaseline = origin === previewRuleChange ? ruleChange?.before : undefined
    if (
      origin.disabled ||
      isStale() ||
      (changed && !acceptsDraft()) ||
      (comparisonBaseline && !acceptsDraft(comparisonBaseline))
    )
      return
    message = undefined
    sourceReview = undefined
    previewFromReview = origin === openPreview && !draftReview.element.hidden
    if (previewFromReview) draftReview.element.hidden = true
    previewSource = engine.toJSON()
    previewTrigger = origin
    if (!resume) showingDraft = true
    draftComparison = !!resume || !!comparisonBaseline || previewFromReview
    restoreComputedFocus = !!resume
    computedStyles.element.open = !!resume
    if (rule) {
      const canvasWidth = canvasFrame?.contentWindow?.innerWidth
      if (!resume && rule.focusId && canvasWidth && !initialRule) {
        previewDevice = options.device
        previewWidth = canvasWidth
      }
      selectorReview.begin(rule, previewSource.root, resume)
      breakpointPairs = mediaQueryWidthPairs(rule.media ?? [])
      pairSelect.replaceChildren(
        ...breakpointPairs.map(([lower, upper], index) => {
          const option = doc.createElement('option')
          option.value = String(index)
          option.textContent = `${lower} / ${upper} px`
          return option
        }),
      )
    }
    workspace.hidden = true
    previewArea.hidden = false
    device.value = previewDevice
    paintPreview()
    if ((comparisonBaseline || previewFromReview) && comparisonPreview) compareDraft.focus()
    else if (preview) (changed ? after : device).focus()
    else if (!previewSource) origin.focus({ preventScroll: true })
  }
  function setPreviewSize(next: ResponsiveDevice, width?: number, height = previewHeight ?? null) {
    if (!preview && !draftComparison) return
    previewDevice = next
    previewWidth = width
    previewHeight = height ?? undefined
    device.value = next
    if (draftComparison) paintPreview()
    else preview?.setDevice(next, width, height)
    widthControl.refresh()
  }
  openPreview.addEventListener('click', () => startPreview(openPreview))
  previewSelector.addEventListener('click', () => {
    if (selectedSelector) startPreview(previewSelector, selectedSelector)
  })
  previewRuleChange.addEventListener('click', () => {
    if (ruleChange) startPreview(previewRuleChange, selectedSelector)
  })
  for (const [control, draft] of [
    [before, false],
    [after, true],
  ] as const)
    control.addEventListener('click', () => {
      if (showingDraft === draft) return
      showingDraft = draft
      paintPreview()
    })
  device.addEventListener('change', () => {
    setPreviewSize(devices.find((key) => key === device.value) ?? options.device)
  })
  function leaveComparison() {
    const control = draftComparison ? compareDraft : compareBreakpoint
    activePair = undefined
    draftComparison = false
    paintPreview()
    control.focus({ preventScroll: true })
  }
  compareDraft.addEventListener('click', () => {
    if (draftComparison) return leaveComparison()
    if (!preview || (!dirty() && previewTrigger !== previewRuleChange)) return
    draftComparison = true
    paintPreview()
  })
  compareBreakpoint.addEventListener('click', () => {
    if (activePair) return leaveComparison()
    const [first, ...remaining] = breakpointPairs
    if (!preview || !first) return
    const width = preview.getViewportWidth()
    const distance = ([lower, upper]: MediaQueryWidthPair) => Math.abs((lower + upper) / 2 - width)
    activePair = remaining.reduce(
      (best, pair) => (distance(pair) < distance(best) ? pair : best),
      first,
    )
    paintPreview()
  })
  pairSelect.addEventListener('change', () => {
    const pair = breakpointPairs[Number(pairSelect.value)]
    if (!activePair || !pair || activePair === pair) return
    activePair = pair
    paintPreview()
  })
  back.addEventListener('click', () => {
    if (previewSource) closePreview()
    else if (!syntaxReview.element.hidden) closeSyntaxReview()
    else closeDraftReview()
  })

  const stopLocale = subscribeLocale(i18n, translate)
  const resizeObserver =
    canvasFrame && findComponent && typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => search.refresh())
      : undefined
  if (resizeObserver && canvasFrame) resizeObserver.observe(canvasFrame)
  const unsubscribe = engine.subscribe((event) => {
    if (applying || event.type !== 'stylesheets') return
    const reviewing =
      previewFromReview || !draftReview.element.hidden || !syntaxReview.element.hidden
    closePreview(false)
    closeDraftReview(false)
    closeSyntaxReview(false)
    render()
    if (reviewing && !reload.hidden) reload.focus({ preventScroll: true })
  })
  function finish(applied = false) {
    if (closed) return
    closed = true
    previewVersion++
    stopLocale()
    diagnostics.dispose()
    resizeObserver?.disconnect()
    unsubscribe()
    clearFrames()
    selectorReview.destroy()
    computedStyles.destroy()
    widthControl.destroy()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(applied)
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled || !acceptsDraft()) return
    applying = true
    let applied = false
    try {
      applied = engine.updateStylesheets?.(expected, sheets) ?? false
    } catch {
      message = 'failed'
    } finally {
      applying = false
    }
    if (applied) finish(true)
    else {
      message = 'failed'
      render()
    }
  })
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('keydown', (event) => {
    if (
      previewSource ||
      !draftReview.element.hidden ||
      event.defaultPrevented ||
      event.isComposing ||
      composing ||
      event.keyCode === 229
    )
      return
    const isUndo = matchShortcut('mod+z', event)
    const isRedo =
      matchShortcut('mod+shift+z', event) || (event.ctrlKey && matchShortcut('mod+y', event))
    if (isUndo || isRedo) {
      const target = event.target as HTMLElement | null
      if (
        target !== rules &&
        target !== id &&
        target?.closest('input:not([type=checkbox]), textarea, [contenteditable]')
      )
        return
      event.preventDefault()
      event.stopPropagation()
      stepDraft(isUndo ? 'undo' : 'redo')
    } else if (syntaxReview.element.hidden && matchShortcut('mod+f', event)) {
      event.preventDefault()
      search.focus()
    }
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (previewFromReview) closePreview()
    else if (activePair || draftComparison) leaveComparison()
    else if (previewSource) closePreview()
    else if (!syntaxReview.element.hidden) {
      if (!syntaxReview.cancelBatch()) closeSyntaxReview()
    } else if (!draftReview.element.hidden) closeDraftReview()
    else finish()
  })
  dialog.addEventListener('close', () => finish())
  mount.append(dialog)
  translate()
  loadSelection()
  try {
    dialog.showModal()
    const target = initialRule && sheets[selected]?.id === initialRule.sheetId && sheets[selected]
    if (initialRule && target) {
      const range = initialRule.range
      const block = range && readStylesheetRuleBlock(target.rules, ...range)
      if (range && block?.selector === initialRule.selector) {
        selectFoundRule(target, ...range, block, undefined, initialRule.focusId)
        const [start] = stylesheetSourceOffsets(target.rules, ...range)
        if (!declarations.open(start)) revealStylesheetRange(rules, ...range)
      } else search.openOutline(outline, { query: initialRule.selector, sheet: target })
    } else if (options.findClass || findComponent) search.focus()
    else (sheets.length ? order : add).focus({ preventScroll: true })
  } catch (error) {
    finish()
    throw error
  }
  return () => finish()
}
