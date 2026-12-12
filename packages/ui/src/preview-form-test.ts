import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { openCanvasDisclosures } from './canvas-visibility.js'
import {
  attachmentDeliveryIssue,
  fileFormEncoding,
  formSubmitters,
  isNativeSubmitter,
  readFormDelivery,
} from './form-attachment-delivery.js'
import { subscribeLocale, uiText } from './i18n.js'
import { createPreviewFormComparison } from './preview-form-comparison.js'
import {
  canRevealFormControl,
  formIssueLabel,
  formIssueTarget,
  nativeFormControlLabel,
  nativeFormControls,
  readFormIssues,
  sampleForFormIssue,
  type NativeFormControl,
  type PreviewFormIssue,
  type ValidationReason,
} from './preview-form-validation.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import { indexSubmissionFields, type FormOmissionReason } from './preview-form-submission-fields.js'

const copy = {
  title: ['表單測試結果', 'Form test results'],
  count: ['已模擬提交 {count} 個值。', 'Simulated submission with {count} values.'],
  one: ['已模擬提交 1 個值。', 'Simulated submission with 1 value.'],
  empty: ['這次提交沒有包含任何欄位值。', 'This submission contains no field values.'],
  invalid: ['有 {count} 個欄位未通過驗證。', '{count} fields need attention.'],
  invalidOne: ['有 1 個欄位未通過驗證。', '1 field needs attention.'],
  firstField: ['前往第一個欄位', 'Go to first field'],
  reviewFields: ['查看問題欄位', 'Review fields'],
  editSettings: ['編輯設定', 'Edit settings'],
  editField: ['編輯「{field}」的設定', 'Edit settings for {field}'],
  unnamedField: ['未命名欄位', 'Unnamed field'],
  unavailable: ['目前預覽中無法前往此欄位。', 'This field is unavailable in the current preview.'],
  minimum: ['請輸入 {limit} 以上的數字。', 'Enter {limit} or greater.'],
  maximum: ['請輸入 {limit} 以下的數字。', 'Enter {limit} or less.'],
  earliest: ['請選擇 {limit} 或之後的日期。', 'Choose {limit} or later.'],
  latest: ['請選擇 {limit} 或之前的日期。', 'Choose {limit} or earlier.'],
  close: ['關閉', 'Close'],
  failed: ['無法讀取本次提交的欄位值。', 'Could not read the values for this submission.'],
  masked: ['已隱藏', 'Hidden value'],
  blank: ['空白值', 'Empty value'],
  file: ['檔案「{name}」', 'File “{name}”'],
  noFile: ['未選擇檔案', 'No file selected'],
  attachmentGet: [
    '這次使用的送出方式是 GET。發布後，附件內容不會隨表單送出。',
    'This submission uses GET. The published form omits file contents.',
  ],
  attachmentEncoding: [
    '這次使用的 POST 編碼未包含檔案內容。若要收附件，請使用 multipart/form-data。',
    'This POST encoding omits file contents. Use multipart/form-data to receive attachments.',
  ],
  editSubmission: ['編輯提交設定', 'Edit submission settings'],
  editSubmitButton: ['編輯送出按鈕設定', 'Edit submit button settings'],
  delivery: ['提交明細', 'Submission details'],
  deliverySubmitter: ['送出按鈕', 'Submit button'],
  deliveryUnnamedButton: ['未命名的送出按鈕', 'Unnamed submit button'],
  deliveryForm: ['由表單送出', 'Submitted by the form'],
  deliveryMethod: ['提交方式', 'Method'],
  deliveryAction: ['設定的提交網址', 'Configured URL'],
  deliveryEncoding: ['提交編碼', 'Encoding'],
  deliveryValidation: ['欄位驗證', 'Validation'],
  deliveryValidate: ['驗證欄位', 'Validate fields'],
  deliverySkipValidation: ['略過驗證', 'Skip validation'],
  deliveryCurrentPage: ['目前發布頁面', 'Current published page'],
  deliveryDialog: ['只在畫布試填', 'Canvas testing only'],
  deliveryOverride: ['按鈕覆寫', 'Button override'],
  deliveryInherited: ['表單設定', 'Form setting'],
  deliveryEditForm: ['開啟表單設定', 'Open form settings'],
  deliveryEditButton: ['開啟按鈕設定', 'Open button settings'],
  compareSubmitters: ['比較送出按鈕', 'Compare submit buttons'],
  currentSubmitter: ['本次測試', 'Current test'],
  testSubmitter: ['試填', 'Test'],
  testNamedSubmitter: ['以「{button}」試填', 'Test {button}'],
  submitterPasses: ['目前欄位值可通過驗證。', 'Current field values pass validation.'],
  submitterBlockedOne: ['會因 1 個欄位未通過驗證而停止。', 'Blocked by 1 invalid field.'],
  submitterBlocked: ['會因 {count} 個欄位未通過驗證而停止。', 'Blocked by {count} invalid fields.'],
  submitterIncludesFiles: ['包含所選附件內容。', 'Includes selected file contents.'],
  submitterOmitsFiles: ['省略所選附件內容。', 'Omits selected file contents.'],
  moreSubmitters: ['顯示更多送出按鈕', 'Show more submit buttons'],
  unavailableSubmitter: ['這個送出按鈕目前無法試填。', 'This submit button is unavailable.'],
  inspectResult: ['查看「{name}」的欄位', 'Inspect fields for {name}'],
  resultFields: ['這次以此名稱提交的欄位', 'Fields submitted under this name'],
  omittedFields: ['未提交的欄位 · {count}', 'Omitted fields · {count}'],
  moreOmitted: ['顯示更多未提交欄位', 'Show more omitted fields'],
  backToResults: ['返回提交結果', 'Back to results'],
  more: ['顯示更多欄位', 'Show more fields'],
  back: ['返回表單', 'Return to form'],
  reset: ['恢復表單預設值', 'Reset to defaults'],
  resetDone: ['已恢復表單預設值。', 'Form defaults restored.'],
  resetFailed: ['無法恢復表單預設值。', 'Could not restore the form defaults.'],
  fillSamples: ['填入範例文字', 'Fill sample text'],
  sampleHint: [
    '只填可通過驗證的空白必填文字欄位。',
    'Fills blank required text fields when the sample passes validation.',
  ],
  sampleText: ['測試範例', 'Sample entry'],
  samplesFilled: ['已填入 {count} 個範例值。', 'Filled {count} sample values.'],
  samplesUnavailable: ['目前沒有可填入範例的欄位。', 'No fields can use the available samples.'],
} as const

const reasonCopy = {
  customError: ['請檢查這個欄位的內容。', 'Check the value for this field.'],
  valueMissing: ['請填寫此欄位。', 'Fill in this field.'],
  choose: ['請選擇一個選項。', 'Choose an option.'],
  check: ['請勾選此項目。', 'Check this box.'],
  badInput: ['請輸入有效的值。', 'Enter a valid value.'],
  typeMismatch: ['請使用欄位要求的格式。', 'Use the format requested for this field.'],
  email: ['請輸入有效的電子郵件地址。', 'Enter a valid email address.'],
  url: ['請輸入有效的網址。', 'Enter a valid URL.'],
  patternMismatch: ['請依欄位要求的格式輸入。', 'Match the format requested for this field.'],
  tooShort: ['輸入內容太短。', 'The value is too short.'],
  tooLong: ['輸入內容太長。', 'The value is too long.'],
  rangeUnderflow: ['輸入值低於允許的最小值。', 'The value is below the allowed minimum.'],
  rangeOverflow: ['輸入值高於允許的最大值。', 'The value is above the allowed maximum.'],
  stepMismatch: ['請選擇符合欄位間距的值。', 'Choose a value that matches the allowed increment.'],
} as const satisfies Record<ValidationReason, readonly [string, string]>
const omissionCopy = {
  noName: ['缺少提交名稱。', 'This field has no submission name.'],
  disabled: ['此欄位已停用。', 'This field is disabled.'],
  unchecked: ['此核取方塊未勾選。', 'This checkbox is unchecked.'],
  noRadio: ['此單選題未選擇答案。', 'No answer was selected for this radio group.'],
  noOption: ['沒有選到可提交的選項。', 'No eligible option was selected.'],
} as const satisfies Record<FormOmissionReason, readonly [string, string]>
const messages = { ...copy, ...reasonCopy, ...omissionCopy }

const styles = `
.sigil-preview-form-status,.sigil-preview-form-report {
  --preview-form-surface:var(--sigil-color-surface,var(--chrome-surface,#fff));
  --preview-form-text:var(--sigil-color-text,var(--chrome-text,#172033));
  --preview-form-muted:var(--sigil-color-muted,var(--chrome-muted,#475569));
  --preview-form-line:var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  --preview-form-accent:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
  --preview-form-focus:var(--sigil-color-focus,var(--preview-form-accent));
}
.sigil-theme-dark :is(.sigil-preview-form-status,.sigil-preview-form-report) { color-scheme:dark; }
.sigil-preview-form-status:not([data-visible]) {
  position:absolute; inline-size:1px; block-size:1px; overflow:hidden; clip-path:inset(50%);
}
.sigil-preview-form-status[data-visible] {
  box-sizing:border-box; display:flex; flex:none; flex-wrap:wrap; align-items:center;
  gap:4px 10px; padding:4px 8px; margin:0;
  border:1px solid var(--preview-form-line);
  border-inline-start:3px solid var(--sigil-color-warning,#b45309);
  border-radius:6px; background:var(--preview-form-surface);
  color:var(--preview-form-text); font:13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-preview-form-status[data-visible][data-floating] { position:absolute; inset:auto 8px 8px; z-index:9; }
.sigil-preview-form-status p { margin:0; }
.sigil-preview-form-status [data-actions]:not([hidden]) { display:flex; flex-wrap:wrap; gap:4px; }
.sigil-preview-form-status button {
  min-block-size:44px; padding:4px 8px; border:1px solid var(--sigil-color-border-strong,var(--preview-form-line));
  border-radius:6px; color:inherit; background:transparent; font:inherit; touch-action:manipulation;
}
.sigil-preview-form-status button:focus-visible { outline:2px solid var(--preview-form-focus); outline-offset:2px; }
.sigil-preview-form-report {
  box-sizing:border-box; inline-size:min(36rem,calc(100% - 24px));
  max-block-size:calc(100dvh - 24px); overflow:hidden;
  padding:0; border:1px solid var(--preview-form-line); border-radius:12px;
  color:var(--preview-form-text); background:var(--preview-form-surface);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a40;
}
.sigil-preview-form-report[open] { display:flex; flex-direction:column; }
.sigil-preview-form-report-body {
  min-block-size:0; overflow:auto; overscroll-behavior:contain; padding:clamp(12px,3vw,20px);
}
.sigil-preview-form-report::backdrop { background:#0f172a70; }
.sigil-preview-form-report :is(h2,p,dl,dd) { margin:0; overflow-wrap:anywhere; }
.sigil-preview-form-report h2 { font-size:1.16rem; }
.sigil-preview-form-report h2:focus { outline:none; }
.sigil-preview-form-report p { margin-block:4px 12px; }
.sigil-preview-form-delivery {
  margin-block:0 10px; border:1px solid var(--preview-form-line); border-radius:6px;
}
.sigil-preview-form-delivery summary {
  box-sizing:border-box; min-block-size:44px; padding:11px 8px; cursor:pointer; font-weight:600;
}
.sigil-preview-form-delivery summary:focus-visible { outline:2px solid var(--preview-form-focus); outline-offset:2px; }
.sigil-preview-form-omissions {
  margin-block-start:10px; border:1px solid var(--preview-form-line); border-radius:6px;
}
.sigil-preview-form-omissions summary {
  box-sizing:border-box; min-block-size:44px; padding:11px 8px; cursor:pointer; font-weight:600;
}
.sigil-preview-form-omissions summary:focus-visible { outline:2px solid var(--preview-form-focus); outline-offset:2px; }
.sigil-preview-form-omissions > button { margin:8px; }
.sigil-preview-form-delivery summary small { margin-inline-start:8px; color:var(--preview-form-muted); font-weight:400; }
.sigil-preview-form-delivery table { width:100%; border-collapse:collapse; table-layout:fixed; }
.sigil-preview-form-delivery :is(th,td) { padding:6px 8px; vertical-align:top; overflow-wrap:anywhere; border-block-start:1px solid var(--preview-form-line); }
.sigil-preview-form-delivery th { width:34%; text-align:start; font-weight:600; }
.sigil-preview-form-delivery td small { display:block; margin-block-start:2px; color:var(--preview-form-muted); }
.sigil-preview-form-delivery-actions:not([hidden]) { display:flex; flex-wrap:wrap; gap:6px; padding:8px; border-block-start:1px solid var(--preview-form-line); }
.sigil-preview-form-report .sigil-preview-attachment:not([hidden]) {
  display:grid; justify-items:start; gap:6px; padding:8px; margin-block:0 10px;
  border-inline-start:3px solid var(--sigil-color-warning,#b45309);
  border-radius:6px; background:var(--sigil-color-surface-2,var(--chrome-tint,#64748b1a));
}
.sigil-preview-form-report .sigil-preview-attachment p { margin:0; }
.sigil-preview-form-report dl { border-block-start:1px solid var(--preview-form-line); }
.sigil-preview-form-report dl > div {
  display:grid; grid-template-columns:minmax(0,2fr) minmax(0,3fr); align-items:center; gap:8px;
  padding:8px 4px; border-block-end:1px solid var(--preview-form-line);
}
.sigil-preview-form-report dt { font-weight:600; }
.sigil-preview-form-report dt button[data-result-name] {
  max-inline-size:100%; padding:4px; border:0; color:inherit; font-weight:600;
  text-align:start; text-decoration:underline; text-underline-offset:3px; overflow-wrap:anywhere;
  cursor:pointer;
}
.sigil-preview-form-report dt button[data-result-name]:hover {
  background:var(--sigil-color-accent-soft,var(--chrome-tint,#64748b1a));
}
.sigil-preview-form-report dd { white-space:pre-wrap; }
.sigil-preview-form-report dd[data-kind]:not([data-kind=text]) { color:var(--preview-form-muted); }
.sigil-preview-form-report footer {
  flex:none; display:flex; flex-wrap:wrap; justify-content:flex-end; gap:6px;
  padding:8px clamp(12px,3vw,20px); border-block-start:1px solid var(--preview-form-line);
}
.sigil-preview-form-report button {
  min-block-size:44px; padding:5px 10px; border:1px solid var(--sigil-color-border-strong,var(--preview-form-line));
  border-radius:6px; color:inherit; background:transparent; font:inherit; touch-action:manipulation;
}
.sigil-preview-form-report button:focus-visible { outline:2px solid var(--preview-form-focus); outline-offset:2px; }
.sigil-preview-form-report footer button:last-child {
  background:var(--preview-form-accent); color:var(--sigil-color-on-accent,var(--chrome-on-accent,#fff));
  border-color:transparent;
}
.sigil-preview-form-report ol {
  list-style:none; margin:0; padding:0; border-block-start:1px solid var(--preview-form-line);
}
.sigil-preview-form-report ol li {
  border-block-end:1px solid var(--preview-form-line); overflow-wrap:anywhere;
}
.sigil-preview-form-report ol :is(button:not([data-edit-field]),[data-unavailable]) {
  display:grid; gap:2px; box-sizing:border-box; inline-size:100%;
  padding:8px; color:inherit; text-align:start;
}
.sigil-preview-form-report ol bdi { font-weight:600; }
.sigil-preview-form-report ol button:not([data-edit-field]) {
  position:relative; border:0; cursor:pointer; padding-inline-end:32px;
}
.sigil-preview-form-report ol button:not([data-edit-field])::after {
  content:''; position:absolute; inset-block-start:50%; inset-inline-end:12px;
  inline-size:6px; block-size:6px; border:solid currentColor; border-width:1.5px 1.5px 0 0;
  transform:translateY(-50%) rotate(45deg); color:var(--preview-form-muted);
}
.sigil-preview-form-report ol button:dir(rtl)::after { transform:translateY(-50%) rotate(-135deg); }
.sigil-preview-form-report ol button:is(:hover,:focus-visible) {
  background:var(--sigil-color-accent-soft,var(--chrome-tint,#64748b1a));
}
.sigil-preview-form-report ol span {
  color:var(--preview-form-muted);
}
.sigil-preview-form-report li[data-editable] {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px;
  padding-inline-end:4px;
}
.sigil-preview-form-report [data-edit-field] { font-size:13px; padding-inline:8px; }
.sigil-preview-form-sample:not([hidden]) {display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin-block-end:10px;}
.sigil-preview-form-sample small {flex:1 1 12rem;min-inline-size:0;color:var(--preview-form-muted);}
.sigil-preview-form-comparison {margin-block:0 10px;}
.sigil-preview-form-submitters ul {
  display:grid;gap:8px;list-style:none;margin:0;padding:0 8px 8px;
}
.sigil-preview-form-submitters li {
  display:grid;gap:5px;min-inline-size:0;padding:8px;
  border:1px solid var(--preview-form-line);border-radius:6px;
}
.sigil-preview-form-submitters li[data-current] {
  background:var(--sigil-color-accent-soft,var(--chrome-tint,#64748b1a));
}
.sigil-preview-form-submitters header {display:flex;gap:4px 8px;align-items:baseline;flex-wrap:wrap;}
.sigil-preview-form-submitters h3 {margin:0;font-size:inherit;overflow-wrap:anywhere;}
.sigil-preview-form-submitters :is(p,small) {margin:0;color:var(--preview-form-muted);}
.sigil-preview-form-submitters bdi,.sigil-preview-form-submitters code {overflow-wrap:anywhere;}
.sigil-preview-form-submitters li button {justify-self:start;min-inline-size:44px;}
.sigil-preview-form-submitters > button {margin:0 8px 8px;}
@media (min-width:600px) {
  .sigil-preview-form-submitters ul {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-preview-form-submitters li {grid-template-rows:auto 1fr auto;}
}
.sigil-preview-form-comparison-tools {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-preview-form-comparison [role=status] {color:var(--preview-form-muted);margin-block:4px;}
.sigil-preview-form-comparison details {margin-block-start:6px;border:1px solid var(--preview-form-line);border-radius:6px;}
.sigil-preview-form-comparison summary {box-sizing:border-box;min-block-size:44px;padding:11px 8px;font-weight:600;cursor:pointer;}
.sigil-preview-form-comparison summary:focus-visible {outline:2px solid var(--preview-form-focus);outline-offset:-2px;}
.sigil-preview-form-comparison details p {margin:0;padding:0 8px 8px;color:var(--preview-form-muted);}
.sigil-preview-form-comparison table {inline-size:100%;table-layout:fixed;border-collapse:collapse;}
.sigil-preview-form-comparison :is(th,td) {padding:6px 8px;border-block-start:1px solid var(--preview-form-line);text-align:start;vertical-align:top;overflow-wrap:anywhere;}
.sigil-preview-form-comparison th:first-child {inline-size:42%;}
.sigil-preview-form-comparison details button {margin:8px;}
@media (max-width:480px) {
  .sigil-preview-form-comparison th:first-child {inline-size:30%;}
  .sigil-preview-form-comparison :is(th,td) {padding-inline:5px;}
}
`

type Row = { name: string } & (
  { kind: 'text' | 'file'; value: string } | { kind: 'masked' | 'blank' | 'noFile' }
)

function readPreviewValues(frame: Document, form: HTMLFormElement, submitter: HTMLElement | null) {
  const masked = new Set<string>()
  frame.querySelectorAll<HTMLInputElement>('input[name]').forEach((input) => {
    if (input.form === form && (input.type === 'password' || input.type === 'hidden')) {
      masked.add(input.name)
    }
  })
  const rows: Row[] = []
  let selectedFile = false
  const data = new FormData(form, submitter ?? undefined)
  data.forEach((value, name) => {
    if (typeof value !== 'string' && value.name) selectedFile = true
    if (masked.has(name)) rows.push({ name, kind: 'masked' })
    else if (typeof value === 'string') {
      rows.push(value ? { name, kind: 'text', value } : { name, kind: 'blank' })
    } else
      rows.push(value.name ? { name, kind: 'file', value: value.name } : { name, kind: 'noFile' })
  })
  return { rows, selectedFile }
}

export function createPreviewFormTest({
  host,
  before,
  i18n,
  active,
  editSettings,
  editSubmission,
  editSubmitButton,
}: {
  host: HTMLElement
  before?: HTMLElement
  i18n?: I18n
  active: () => boolean
  editSettings?: {
    available(field: NativeFormControl, form: HTMLFormElement): boolean
    open(field: NativeFormControl, form: HTMLFormElement): void
  }
  editSubmission?: {
    available(form: HTMLFormElement): boolean
    open(form: HTMLFormElement, submitter: HTMLElement | null): void
  }
  editSubmitButton?: {
    available(form: HTMLFormElement, button: HTMLInputElement | HTMLButtonElement): boolean
    open(form: HTMLFormElement, button: HTMLInputElement | HTMLButtonElement): void
  }
}) {
  const doc = host.ownerDocument
  const style = doc.createElement('style')
  style.textContent = styles
  const notice = doc.createElement('div')
  notice.className = 'sigil-preview-form-status'
  notice.toggleAttribute('data-floating', !before)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.dataset.actions = ''
  actions.hidden = true
  const firstField = doc.createElement('button')
  const review = doc.createElement('button')
  firstField.type = review.type = 'button'
  review.setAttribute('aria-haspopup', 'dialog')
  actions.append(firstField, review)
  notice.append(status, actions)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-preview-form-report'
  const title = doc.createElement('h2')
  title.id = `sigil-preview-form-${createId()}`
  title.tabIndex = -1
  title.setAttribute('autofocus', '')
  dialog.setAttribute('aria-labelledby', title.id)
  const summary = doc.createElement('p')
  const delivery = doc.createElement('details')
  delivery.className = 'sigil-preview-form-delivery'
  delivery.hidden = true
  const deliverySummary = doc.createElement('summary')
  const deliveryHeading = doc.createElement('span')
  const deliveryMethod = doc.createElement('small')
  deliverySummary.append(deliveryHeading, deliveryMethod)
  const deliveryTable = doc.createElement('table')
  const deliveryRows = doc.createElement('tbody')
  deliveryTable.append(deliveryRows)
  const deliveryActions = doc.createElement('div')
  deliveryActions.className = 'sigil-preview-form-delivery-actions'
  const editFormRoute = doc.createElement('button')
  const editButtonRoute = doc.createElement('button')
  editFormRoute.type = editButtonRoute.type = 'button'
  activatePreviewButtonOnTap(editFormRoute)
  activatePreviewButtonOnTap(editButtonRoute)
  deliveryActions.append(editFormRoute, editButtonRoute)
  delivery.append(deliverySummary, deliveryTable, deliveryActions)
  const attachmentNotice = doc.createElement('div')
  attachmentNotice.className = 'sigil-preview-attachment'
  attachmentNotice.hidden = true
  const attachmentMessage = doc.createElement('p')
  const openSubmission = doc.createElement('button')
  openSubmission.type = 'button'
  activatePreviewButtonOnTap(openSubmission)
  attachmentNotice.append(attachmentMessage, openSubmission)
  const values = doc.createElement('dl')
  const omissions = doc.createElement('details')
  omissions.className = 'sigil-preview-form-omissions'
  omissions.hidden = true
  const omissionSummary = doc.createElement('summary')
  const omissionList = doc.createElement('ol')
  omissionList.setAttribute('role', 'list')
  const moreOmitted = doc.createElement('button')
  moreOmitted.type = 'button'
  activatePreviewButtonOnTap(moreOmitted)
  omissions.append(omissionSummary, omissionList, moreOmitted)
  const fields = doc.createElement('ol')
  fields.setAttribute('role', 'list')
  const footer = doc.createElement('footer')
  const more = doc.createElement('button')
  const reset = doc.createElement('button')
  const back = doc.createElement('button')
  more.type = reset.type = back.type = 'button'
  for (const button of [firstField, review, more, reset, back]) activatePreviewButtonOnTap(button)
  footer.append(more, reset, back)
  const reportNotice = doc.createElement('p')
  reportNotice.setAttribute('role', 'status')
  reportNotice.hidden = true
  const sampleTools = doc.createElement('div')
  sampleTools.className = 'sigil-preview-form-sample'
  sampleTools.hidden = true
  const fillSamples = doc.createElement('button')
  fillSamples.type = 'button'
  activatePreviewButtonOnTap(fillSamples)
  const sampleHint = doc.createElement('small')
  sampleHint.id = title.id + '-sample-hint'
  fillSamples.setAttribute('aria-describedby', sampleHint.id)
  sampleTools.append(fillSamples, sampleHint)
  const comparison = createPreviewFormComparison(doc, i18n)
  const submitterReview = doc.createElement('details')
  submitterReview.className = 'sigil-preview-form-delivery sigil-preview-form-submitters'
  submitterReview.hidden = true
  const submitterSummary = doc.createElement('summary')
  const submitterList = doc.createElement('ul')
  submitterList.setAttribute('role', 'list')
  const moreSubmitters = doc.createElement('button')
  moreSubmitters.type = 'button'
  activatePreviewButtonOnTap(moreSubmitters)
  submitterReview.append(submitterSummary, submitterList, moreSubmitters)
  const reportBody = doc.createElement('div')
  reportBody.className = 'sigil-preview-form-report-body'
  reportBody.append(
    title,
    summary,
    reportNotice,
    sampleTools,
    attachmentNotice,
    delivery,
    submitterReview,
    comparison.el,
    values,
    omissions,
    fields,
  )
  dialog.append(reportBody, footer)
  if (before) before.before(style, notice, dialog)
  else host.append(style, notice, dialog)

  const batchSize = 24
  const submitterPageSize = 8
  let limit = batchSize
  let omissionLimit = batchSize
  let submitterLimit = submitterPageSize
  let rows: Row[] = []
  let submission:
    | {
        form: HTMLFormElement
        fields: ReturnType<typeof indexSubmissionFields>
        issue?: 'get' | 'encoding'
        submitter: HTMLElement | null
        selectedFile: boolean
        buttonIssue: boolean
        delivery: ReturnType<typeof readFormDelivery>
      }
    | undefined
  let inspected: { name: string; scrollTop: number; reportLimit: number } | undefined
  let frame: Document | null = null
  let returnTarget: HTMLElement | null = null
  let problem: { form: HTMLFormElement; issues: PreviewFormIssue[] } | undefined
  let pending: { form: HTMLFormElement; timer: number; openReview?: boolean } | undefined
  let reviewing = false
  let failed = false

  function t(key: keyof typeof messages) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'preview_form.' + key, messages[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function issueCount() {
    const count = problem?.issues.length ?? 0
    return count === 1
      ? t('invalidOne')
      : count > 1
        ? t('invalid').replace('{count}', String(count))
        : ''
  }

  function renderStatus() {
    notice.toggleAttribute('data-visible', !!problem || failed)
    actions.hidden = !problem
    firstField.hidden = !problem?.issues.some(formIssueTarget)
    firstField.textContent = t('firstField')
    review.textContent = t('reviewFields')
    const message = failed ? t('failed') : issueCount()
    if (status.textContent !== message) status.textContent = message
  }

  function issueMessage(issue: PreviewFormIssue) {
    if (issue.reason !== 'rangeUnderflow' && issue.reason !== 'rangeOverflow')
      return t(issue.reason)
    const control = issue.controls[0]!
    const type = control.type
    const lower = issue.reason === 'rangeUnderflow'
    if (type === 'number' || type === 'date') {
      const limit = control.getAttribute(lower ? 'min' : 'max')?.trim()
      if (limit) {
        const message =
          type === 'date' ? (lower ? 'earliest' : 'latest') : lower ? 'minimum' : 'maximum'
        return t(message).replace('{limit}', () => limit)
      }
    }
    return t(issue.reason)
  }

  function settingsButton(
    target: NativeFormControl,
    form: HTMLFormElement,
    name: string,
    available: () => boolean,
  ) {
    if (!editSettings?.available(target, form)) return
    const edit = doc.createElement('button')
    edit.type = 'button'
    edit.dataset.editField = ''
    edit.textContent = t('editSettings')
    edit.setAttribute(
      'aria-label',
      t('editField').replace('{field}', () => name),
    )
    edit.addEventListener('click', () => {
      if (active() && available()) editSettings.open(target, form)
    })
    activatePreviewButtonOnTap(edit)
    return edit
  }

  function renderIssues() {
    title.textContent = t('reviewFields')
    summary.textContent = issueCount()
    values.hidden = true
    omissions.hidden = true
    fields.hidden = false
    attachmentNotice.hidden = true
    delivery.hidden = true
    comparison.el.hidden = true
    renderSubmitterReview()
    back.textContent = t('close')
    renderReset(problem?.form)
    const issues = problem?.issues ?? []
    const example = t('sampleText')
    sampleTools.hidden = !issues.some((issue) => sampleForFormIssue(issue, example))
    fillSamples.textContent = t('fillSamples')
    sampleHint.textContent = t('sampleHint')
    more.textContent = t('more')
    more.hidden = limit >= issues.length
    const items = doc.createDocumentFragment()
    for (const issue of issues.slice(0, limit)) {
      const row = doc.createElement('li')
      const target = formIssueTarget(issue)
      const name = doc.createElement('bdi')
      name.textContent = formIssueLabel(issue, target) || t('unnamedField')
      const reason = doc.createElement('span')
      reason.textContent = issueMessage(issue)
      if (target) {
        const jump = doc.createElement('button')
        jump.type = 'button'
        name.id = `sigil-preview-field-${createId()}`
        reason.id = name.id + '-reason'
        jump.setAttribute('aria-labelledby', name.id)
        jump.setAttribute('aria-describedby', reason.id)
        jump.append(name, reason)
        activatePreviewButtonOnTap(jump)
        jump.addEventListener('click', () => {
          closeReport(false)
          focusField(target, false, true)
        })
        row.append(jump)
        const form = problem?.form
        const edit =
          form &&
          settingsButton(target, form, name.textContent, () => reviewing && problem?.form === form)
        if (edit) {
          row.dataset.editable = ''
          row.append(edit)
        }
      } else {
        const note = doc.createElement('span')
        note.dataset.unavailable = ''
        const availability = doc.createElement('span')
        availability.textContent = t('unavailable')
        note.append(name, reason, availability)
        row.append(note)
      }
      items.append(row)
    }
    fields.replaceChildren(items)
  }

  function resultFields(name: string) {
    return (submission?.fields.byName.get(name) ?? []).filter(
      (field) =>
        field.form === submission?.form && field.name === name && canRevealFormControl(field),
    )
  }

  function inspectResult(name: string) {
    if (!dialog.open || reviewing || !active() || !resultFields(name).length) return
    inspected = { name, scrollTop: reportBody.scrollTop, reportLimit: limit }
    limit = batchSize
    renderInspection()
    title.focus({ preventScroll: true })
    reportBody.scrollTop = 0
  }

  function renderInspection() {
    if (!inspected || !submission) return
    const { name } = inspected
    const { form } = submission
    title.textContent = t('inspectResult').replace('{name}', () => name)
    const candidates = resultFields(name)
    summary.textContent = candidates.length ? t('resultFields') : t('unavailable')
    sampleTools.hidden = true
    values.hidden = true
    omissions.hidden = true
    attachmentNotice.hidden = true
    delivery.hidden = true
    comparison.el.hidden = true
    submitterReview.hidden = true
    fields.hidden = candidates.length === 0
    back.textContent = t('backToResults')
    renderReset()
    more.hidden = limit >= candidates.length
    const items = doc.createDocumentFragment()
    for (const target of candidates.slice(0, limit)) {
      const item = doc.createElement('li')
      const label = nativeFormControlLabel(target, target.type === 'radio') || name
      const labelElement = doc.createElement('bdi')
      labelElement.textContent = label
      const jump = doc.createElement('button')
      jump.type = 'button'
      jump.append(labelElement)
      const available = () =>
        inspected?.name === name &&
        submission?.form === form &&
        target.form === form &&
        target.name === name &&
        canRevealFormControl(target)
      activatePreviewButtonOnTap(jump)
      jump.addEventListener('click', () => {
        if (!active() || !available()) return
        closeReport(false)
        focusField(target, false, true)
      })
      item.append(jump)
      const edit = settingsButton(target, form, label, available)
      if (edit) {
        item.dataset.editable = ''
        item.append(edit)
      }
      items.append(item)
    }
    fields.replaceChildren(items)
  }

  function returnToResults() {
    if (!inspected) return
    const { name, scrollTop, reportLimit } = inspected
    inspected = undefined
    limit = reportLimit
    renderReport()
    const trigger = Array.from(
      values.querySelectorAll<HTMLButtonElement>('[data-result-name]'),
    ).find((button) => button.dataset.resultName === name)
    ;(trigger ?? title).focus({ preventScroll: true })
    reportBody.scrollTop = scrollTop
  }

  function renderOmissions() {
    if (!submission) return
    const report = submission
    const entries = report.fields.omissions
    omissions.hidden = !entries.length
    omissionSummary.textContent = t('omittedFields').replace('{count}', String(entries.length))
    moreOmitted.textContent = t('moreOmitted')
    moreOmitted.hidden = omissionLimit >= entries.length
    const items = doc.createDocumentFragment()
    for (const { field, reason, radioGroup } of entries.slice(0, omissionLimit)) {
      const row = doc.createElement('li')
      const name = doc.createElement('bdi')
      name.textContent =
        nativeFormControlLabel(field, radioGroup) || field.name || t('unnamedField')
      const note = doc.createElement('span')
      note.textContent = t(reason)
      const available = () =>
        dialog.open &&
        !reviewing &&
        !inspected &&
        submission === report &&
        field.form === report.form
      if (canRevealFormControl(field)) {
        const jump = doc.createElement('button')
        jump.type = 'button'
        name.id = `sigil-omitted-field-${createId()}`
        note.id = name.id + '-reason'
        jump.setAttribute('aria-labelledby', name.id)
        jump.setAttribute('aria-describedby', note.id)
        jump.append(name, note)
        activatePreviewButtonOnTap(jump)
        jump.addEventListener('click', () => {
          if (!active() || !available() || !canRevealFormControl(field)) return
          closeReport(false)
          focusField(field, false, true)
        })
        row.append(jump)
      } else {
        const description = doc.createElement('span')
        description.dataset.unavailable = ''
        description.append(name, note)
        row.append(description)
      }
      const edit = settingsButton(field, report.form, name.textContent, available)
      if (edit) {
        row.dataset.editable = ''
        row.append(edit)
      }
      items.append(row)
    }
    omissionList.replaceChildren(items)
  }

  function renderReport() {
    title.textContent = t('title')
    sampleTools.hidden = true
    summary.textContent =
      rows.length === 0
        ? t('empty')
        : rows.length === 1
          ? t('one')
          : t('count').replace('{count}', String(rows.length))
    const items = doc.createDocumentFragment()
    const seen = new Set<string>()
    for (const row of rows.slice(0, limit)) {
      const pair = doc.createElement('div')
      const name = doc.createElement('dt')
      const value = doc.createElement('dd')
      if (row.kind !== 'masked' && !seen.has(row.name) && resultFields(row.name).length) {
        const inspect = doc.createElement('button')
        inspect.type = 'button'
        inspect.dataset.resultName = row.name
        inspect.setAttribute(
          'aria-label',
          t('inspectResult').replace('{name}', () => row.name),
        )
        inspect.textContent = row.name
        activatePreviewButtonOnTap(inspect)
        inspect.addEventListener('click', () => inspectResult(row.name))
        name.append(inspect)
      } else name.textContent = row.name
      seen.add(row.name)
      value.dataset.kind = row.kind
      if (row.kind === 'text') value.textContent = row.value
      else if (row.kind === 'file') value.textContent = t('file').replace('{name}', () => row.value)
      else value.textContent = t(row.kind)
      pair.append(name, value)
      items.append(pair)
    }
    fields.hidden = true
    values.hidden = rows.length === 0
    const issue = submission?.issue
    attachmentNotice.hidden = !issue
    attachmentMessage.textContent = issue
      ? t(issue === 'get' ? 'attachmentGet' : 'attachmentEncoding')
      : ''
    const button = editableIssueButton()
    openSubmission.textContent = t(button ? 'editSubmitButton' : 'editSubmission')
    openSubmission.hidden = !button && (!submission || !editSubmission?.available(submission.form))
    renderDelivery(!!issue && !openSubmission.hidden, !!button)
    if (submission)
      comparison.show(
        Element.prototype.getAttribute.call(submission.form, 'data-sigil-id'),
        rows,
        submission.delivery,
      )
    renderSubmitterReview()
    values.replaceChildren(items)
    renderOmissions()
    more.textContent = t('more')
    more.hidden = limit >= rows.length
    back.textContent = t('back')
    renderReset(submission?.form)
  }

  function renderReset(form?: HTMLFormElement) {
    reset.hidden = !form || !frame?.contains(form)
    reset.textContent = t('reset')
    reportNotice.hidden = true
  }

  function editableDeliveryButton() {
    const button = submission?.submitter
    if (
      submission &&
      isNativeSubmitter(button) &&
      editSubmitButton?.available(submission.form, button)
    )
      return button
  }

  function renderDelivery(warningAction: boolean, warningOpensButton: boolean) {
    delivery.hidden = !submission
    if (!submission) return
    const route = submission.delivery
    const method = route.method === 'dialog' ? t('deliveryDialog') : route.method.toUpperCase()
    deliveryHeading.textContent = t('delivery')
    deliveryMethod.textContent = method
    deliveryTable.setAttribute('aria-label', t('delivery'))
    const items = doc.createDocumentFragment()
    function row(key: keyof typeof copy, value: string, fromButton?: boolean) {
      const tr = doc.createElement('tr')
      const th = doc.createElement('th')
      th.scope = 'row'
      th.textContent = t(key)
      const td = doc.createElement('td')
      const data = doc.createElement('bdi')
      data.textContent = value
      td.append(data)
      if (fromButton !== undefined) {
        const source = doc.createElement('small')
        source.textContent = t(fromButton ? 'deliveryOverride' : 'deliveryInherited')
        td.append(source)
      }
      tr.append(th, td)
      items.append(tr)
    }
    row('deliverySubmitter', (route.buttonLabel ?? t('deliveryForm')) || t('deliveryUnnamedButton'))
    row('deliveryMethod', method, route.fromButton.method)
    if (route.method !== 'dialog')
      row('deliveryAction', route.action || t('deliveryCurrentPage'), route.fromButton.action)
    if (route.method === 'post') row('deliveryEncoding', route.encoding, route.fromButton.encoding)
    row(
      'deliveryValidation',
      t(route.skipValidation ? 'deliverySkipValidation' : 'deliveryValidate'),
      route.fromButton.validation,
    )
    deliveryRows.replaceChildren(items)
    editFormRoute.textContent = t('deliveryEditForm')
    editButtonRoute.textContent = t('deliveryEditButton')
    editFormRoute.hidden =
      !editSubmission?.available(submission.form) || (warningAction && !warningOpensButton)
    editButtonRoute.hidden = !editableDeliveryButton() || (warningAction && warningOpensButton)
    deliveryActions.hidden = editFormRoute.hidden && editButtonRoute.hidden
  }

  function editableIssueButton() {
    if (submission?.buttonIssue) return editableDeliveryButton()
  }

  function closesDialog(
    form: HTMLFormElement,
    method: ReturnType<typeof readFormDelivery>['method'],
  ) {
    return method === 'dialog' && !!Element.prototype.closest.call(form, 'dialog')
  }

  function renderSubmitterReview() {
    const result = submission
    const form = result?.form ?? (reviewing ? problem?.form : undefined)
    const source = frame
    if (
      !form ||
      !source?.defaultView?.HTMLFormElement.prototype.requestSubmit ||
      !source.contains(form)
    ) {
      submitterReview.hidden = true
      return
    }
    const alternatives = formSubmitters(source, form).flatMap((button) => {
      if (button === result?.submitter || !canRevealFormControl(button)) return []
      const route = readFormDelivery(form, button)
      return closesDialog(form, route.method) ? [] : [{ button, route }]
    })
    submitterSummary.textContent = t('compareSubmitters')
    submitterReview.hidden = alternatives.length < (result ? 1 : 2)
    if (submitterReview.hidden || !submitterReview.open) {
      submitterList.replaceChildren()
      return
    }

    const choices = result
      ? [{ button: null, route: result.delivery }, ...alternatives]
      : alternatives
    const issueCount = result ? readFormIssues(source, form).length : (problem?.issues.length ?? 0)
    const selectedFile =
      result?.selectedFile ??
      nativeFormControls(source, form).some(
        (field) =>
          field.localName === 'input' &&
          field.type === 'file' &&
          field.name &&
          !field.matches(':disabled') &&
          !field.closest('datalist') &&
          (field as HTMLInputElement).files?.length,
      )
    const validation =
      issueCount === 0
        ? t('submitterPasses')
        : issueCount === 1
          ? t('submitterBlockedOne')
          : t('submitterBlocked').replace('{count}', String(issueCount))
    const names = choices.map(
      ({ route }) => (route.buttonLabel ?? t('deliveryForm')) || t('deliveryUnnamedButton'),
    )
    const totals = new Map<string, number>()
    const seen = new Map<string, number>()
    for (const name of names) totals.set(name, (totals.get(name) ?? 0) + 1)
    const cards = choices.slice(0, submitterLimit).map(({ button, route }, index) => {
      const card = doc.createElement('li')
      const header = doc.createElement('header')
      const heading = doc.createElement('h3')
      const label = doc.createElement('bdi')
      const name = names[index]!
      const occurrence = (seen.get(name) ?? 0) + 1
      seen.set(name, occurrence)
      label.textContent = (totals.get(name) ?? 0) > 1 ? `${name} (${occurrence})` : name
      heading.append(label)
      const method = doc.createElement('small')
      method.textContent =
        route.method === 'dialog' ? t('deliveryDialog') : route.method.toUpperCase()
      header.append(heading, method)
      const facts = doc.createElement('div')
      if (route.method !== 'dialog') {
        const destination = doc.createElement('p')
        const url = doc.createElement('bdi')
        url.textContent = route.action || t('deliveryCurrentPage')
        destination.append(t('deliveryAction'), ' · ', url)
        facts.append(destination)
      }
      if (route.method === 'post') {
        const encoding = doc.createElement('p')
        encoding.textContent = route.encoding
        facts.append(encoding)
      }
      const status = doc.createElement('p')
      status.textContent = route.skipValidation ? t('deliverySkipValidation') : validation
      facts.append(status)
      if (selectedFile && route.method !== 'dialog') {
        const files = doc.createElement('p')
        files.textContent = t(
          attachmentDeliveryIssue(route.method, route.encoding, {})
            ? 'submitterOmitsFiles'
            : 'submitterIncludesFiles',
        )
        facts.append(files)
      }
      card.append(header, facts)
      if (button) {
        const test = doc.createElement('button')
        test.type = 'button'
        test.textContent = t('testSubmitter')
        test.setAttribute(
          'aria-label',
          t('testNamedSubmitter').replace('{button}', () => label.textContent!),
        )
        activatePreviewButtonOnTap(test)
        test.addEventListener('click', () => testOtherButton(form, button))
        card.append(test)
      } else {
        card.dataset.current = ''
        const current = doc.createElement('small')
        current.textContent = t('currentSubmitter')
        card.append(current)
      }
      return card
    })
    submitterList.replaceChildren(...cards)
    moreSubmitters.hidden = submitterLimit >= choices.length
    moreSubmitters.textContent = t('moreSubmitters')
  }

  submitterReview.addEventListener('toggle', () => {
    if (submitterReview.open) renderSubmitterReview()
  })
  moreSubmitters.addEventListener('click', () => {
    const next = submitterLimit
    submitterLimit += submitterPageSize
    renderSubmitterReview()
    submitterList.children[next]?.querySelector('button')?.focus()
  })

  function closeReport(restore: boolean) {
    const focus = returnTarget
    const wasReviewing = reviewing
    reviewing = false
    returnTarget = null
    if (dialog.open) dialog.close()
    rows = []
    submission = undefined
    comparison.close()
    delivery.open = false
    deliveryRows.replaceChildren()
    submitterLimit = submitterPageSize
    submitterReview.open = false
    submitterReview.hidden = true
    submitterList.replaceChildren()
    inspected = undefined
    summary.textContent = ''
    values.replaceChildren()
    omissions.hidden = true
    omissionList.replaceChildren()
    fields.replaceChildren()
    if (restore && wasReviewing && problem) review.focus({ preventScroll: true })
    else if (restore && focus) focusField(focus, true)
  }

  function focusField(target: HTMLElement, preventScroll = false, reveal = false) {
    const source = frame
    doc.defaultView?.requestAnimationFrame(() => {
      if (frame !== source || !source?.contains(target) || dialog.open || !active()) return
      const iframe = source.defaultView?.frameElement as HTMLIFrameElement | null
      if (reveal) openCanvasDisclosures(target)
      iframe?.focus({ preventScroll: true })
      target.focus({ preventScroll })
    })
  }

  function clearPending() {
    if (pending) doc.defaultView?.clearTimeout(pending.timer)
    pending = undefined
  }

  function clear() {
    if (!dialog.open && !pending && !problem && !failed) return
    closeReport(false)
    clearPending()
    if (problem || failed) {
      problem = undefined
      failed = false
      renderStatus()
    }
  }

  function onInvalid(event: Event) {
    const field = event.target as
      (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) | null
    const form = field?.form
    if (!form || !active()) return
    if (pending?.form === form) return
    clearPending()
    const timer = doc.defaultView!.setTimeout(() => {
      const openReview = pending?.openReview
      pending = undefined
      if (!frame?.contains(form) || !active()) return
      refreshProblem(form)
      if (openReview) openIssueReview()
    }, 0)
    pending = { form, timer }
  }

  firstField.addEventListener('click', () => {
    for (const issue of problem?.issues ?? []) {
      const target = formIssueTarget(issue)
      if (!target) continue
      focusField(target, false, true)
      break
    }
  })
  function openIssueReview() {
    if (!problem || dialog.open || !active()) return
    reviewing = true
    limit = batchSize
    renderIssues()
    dialog.showModal()
    reportBody.scrollTop = 0
  }
  review.addEventListener('click', openIssueReview)

  function refreshProblem(form: HTMLFormElement) {
    if (!frame) return
    const issues = readFormIssues(frame, form)
    problem = issues.length ? { form, issues } : undefined
    failed = false
    renderStatus()
    if (reviewing && problem) renderIssues()
    else if (reviewing) closeReport(false)
  }

  function onInput(event: Event) {
    const target = event.target as HTMLInputElement | null
    if (problem && target?.form === problem.form && active()) refreshProblem(problem.form)
  }

  function onReset(event: Event) {
    const form = event.target
    doc.defaultView?.setTimeout(() => {
      if (!event.defaultPrevented && (problem?.form === form || pending?.form === form)) clear()
    }, 0)
  }

  function onSubmit(event: SubmitEvent) {
    const form = event.target
    const source = frame
    const view = source?.defaultView
    if (
      !source ||
      !view ||
      !(form instanceof HTMLFormElement || form instanceof view.HTMLFormElement)
    )
      return
    const { submitter } = event
    const route = readFormDelivery(form, submitter)
    if (closesDialog(form, route.method)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (!active()) return
    clear()
    // FormData dispatches an event on the live form. Keep submission handlers out of the preview.
    const ignoreFormData = (change: Event) => {
      if (change.target === form) change.stopImmediatePropagation()
    }
    source.addEventListener('formdata', ignoreFormData, true)
    try {
      const result = readPreviewValues(source, form, submitter)
      rows = result.rows
      submission = {
        form,
        fields: indexSubmissionFields(source, form, submitter),
        issue: result.selectedFile
          ? attachmentDeliveryIssue(route.method, route.encoding, {})
          : undefined,
        submitter,
        selectedFile: result.selectedFile,
        buttonIssue:
          result.selectedFile &&
          !!attachmentDeliveryIssue('post', fileFormEncoding, route.override),
        delivery: route,
      }
    } catch {
      failed = true
      renderStatus()
      return
    } finally {
      source.removeEventListener('formdata', ignoreFormData, true)
    }
    limit = batchSize
    omissionLimit = batchSize
    omissions.open = !rows.length
    returnTarget = submitter ?? (source.activeElement as HTMLElement | null)
    renderReport()
    dialog.showModal()
    reportBody.scrollTop = 0
  }

  openSubmission.addEventListener('click', () => {
    if (!submission?.issue || inspected || !dialog.open || !active()) return
    const button = editableIssueButton()
    if (button) editSubmitButton?.open(submission.form, button)
    else if (editSubmission?.available(submission.form))
      editSubmission.open(submission.form, submission.submitter)
  })
  editFormRoute.addEventListener('click', () => {
    if (
      submission &&
      !inspected &&
      dialog.open &&
      active() &&
      editSubmission?.available(submission.form)
    ) {
      editSubmission.open(submission.form, submission.submitter)
    }
  })
  editButtonRoute.addEventListener('click', () => {
    if (!submission || inspected || !dialog.open || !active()) return
    const button = editableDeliveryButton()
    if (button) editSubmitButton?.open(submission.form, button)
  })

  function retest(
    form: HTMLFormElement,
    submitter: HTMLElement | null | undefined,
    fromReport = false,
  ) {
    const source = frame
    const requestSubmit = source?.defaultView?.HTMLFormElement.prototype.requestSubmit
    if (!requestSubmit || !active() || !source?.contains(form) || submitter === undefined)
      return false
    if (
      submitter &&
      (!isNativeSubmitter(submitter) ||
        submitter.form !== form ||
        submitter.matches(':disabled') ||
        submitter.closest('datalist'))
    )
      return false
    if (closesDialog(form, readFormDelivery(form, submitter).method)) return false
    if (fromReport) {
      closeReport(false)
      if (source !== frame || !active() || !source.contains(form)) return false
    }
    requestSubmit.call(form, submitter ?? undefined)
    if (fromReport && pending?.form === form) pending.openReview = true
    return true
  }

  function testOtherButton(form: HTMLFormElement, button: HTMLButtonElement | HTMLInputElement) {
    if (
      (submission?.form ?? (reviewing ? problem?.form : undefined)) !== form ||
      !dialog.open ||
      inspected ||
      !active()
    )
      return
    const previousLimit = submitterLimit
    if (canRevealFormControl(button) && retest(form, button, true)) {
      if (dialog.open && submission?.submitter === button) {
        submitterLimit = previousLimit
        submitterReview.open = !submitterReview.hidden
        if (submitterReview.open) {
          renderSubmitterReview()
          submitterSummary.focus()
        }
      }
      return
    }
    if (!dialog.open) {
      failed = true
      renderStatus()
      return
    }
    renderSubmitterReview()
    reportNotice.textContent = t('unavailableSubmitter')
    reportNotice.hidden = false
    ;(submitterReview.hidden ? title : submitterSummary).focus()
  }

  function focusReportItem(list: HTMLElement, index: number) {
    const next = list.children[index] as HTMLElement | undefined
    if (next) {
      const button = next.querySelector('button')
      if (button) {
        button.focus()
        return
      }
      next.tabIndex = -1
      next.focus()
    }
  }
  more.addEventListener('click', () => {
    const firstNewRow = limit
    limit += batchSize
    if (reviewing) renderIssues()
    else if (inspected) renderInspection()
    else renderReport()
    focusReportItem(reviewing || inspected ? fields : values, firstNewRow)
  })
  moreOmitted.addEventListener('click', () => {
    const firstNewRow = omissionLimit
    omissionLimit += batchSize
    renderOmissions()
    focusReportItem(omissionList, firstNewRow)
  })
  fillSamples.addEventListener('click', () => {
    const source = frame
    const form = problem?.form
    if (!source || !form || !source.contains(form) || !reviewing || !dialog.open || !active())
      return
    const example = t('sampleText')
    let first: NativeFormControl | undefined
    let count = 0
    for (const issue of readFormIssues(source, form)) {
      const sample = sampleForFormIssue(issue, example)
      if (!sample) continue
      sample.field.value = sample.value
      first ??= sample.field
      count++
    }
    refreshProblem(form)
    const message = count
      ? t('samplesFilled').replace('{count}', String(count))
      : t('samplesUnavailable')
    if (dialog.open) {
      reportNotice.textContent = message
      reportNotice.hidden = false
      reportBody.scrollTop = 0
      if (sampleTools.hidden)
        (fields.querySelector<HTMLButtonElement>('button:not([data-edit-field])') ?? back).focus()
    } else {
      status.textContent = message
      if (first) focusField(first, false, true)
    }
  })
  reset.addEventListener('click', () => {
    const source = frame
    const report = reviewing ? problem : submission
    const form = report?.form
    const resetForm = source?.defaultView?.HTMLFormElement.prototype.reset
    if (
      !source ||
      !form ||
      !resetForm ||
      !source.contains(form) ||
      inspected ||
      !dialog.open ||
      !active()
    )
      return
    let resetEvent: Event | undefined
    const captureReset = (event: Event) => {
      if (event.target === form) resetEvent = event
    }
    source.addEventListener('reset', captureReset, true)
    try {
      resetForm.call(form)
    } catch {
      resetEvent = undefined
    } finally {
      source.removeEventListener('reset', captureReset, true)
    }
    if (
      frame !== source ||
      !source.contains(form) ||
      !active() ||
      !dialog.open ||
      (reviewing ? problem : submission) !== report
    )
      return
    if (!resetEvent || resetEvent.defaultPrevented) {
      reportNotice.textContent = t('resetFailed')
      reportNotice.hidden = false
      reportBody.scrollTop = 0
      return
    }
    const first = nativeFormControls(source, form).find(
      (control) =>
        control.willValidate &&
        control.localName !== 'button' &&
        control.type !== 'submit' &&
        control.type !== 'image' &&
        canRevealFormControl(control),
    )
    const target = first ?? returnTarget
    clear()
    status.textContent = t('resetDone')
    if (target) focusField(target, false, !!first)
  })
  back.addEventListener('click', () => (inspected ? returnToResults() : closeReport(true)))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (inspected) returnToResults()
    else closeReport(true)
  })

  function bind(next: Document | null) {
    if (frame === next) return
    clear()
    comparison.clearBaselines()
    frame?.removeEventListener('submit', onSubmit, true)
    frame?.removeEventListener('invalid', onInvalid, true)
    frame?.removeEventListener('input', onInput, true)
    frame?.removeEventListener('change', onInput, true)
    frame?.removeEventListener('reset', onReset, true)
    frame = next
    frame?.addEventListener('submit', onSubmit, true)
    frame?.addEventListener('invalid', onInvalid, true)
    frame?.addEventListener('input', onInput, true)
    frame?.addEventListener('change', onInput, true)
    frame?.addEventListener('reset', onReset, true)
  }

  const stopLocale = subscribeLocale(i18n, () => {
    renderStatus()
    if (reviewing) renderIssues()
    else if (inspected) renderInspection()
    else if (dialog.open) renderReport()
  })
  return {
    bind,
    clear,
    clearBaselines: comparison.clearBaselines,
    retest,
    resume(form: HTMLFormElement, target: NativeFormControl | null) {
      if (!active() || !frame?.contains(form)) return false
      refreshProblem(form)
      if (target?.form === form && !target.disabled && target.getClientRects().length) {
        focusField(target, true)
        return true
      }
      if (!problem) return false
      review.focus({ preventScroll: true })
      return true
    },
    destroy() {
      bind(null)
      stopLocale()
      style.remove()
      notice.remove()
      dialog.remove()
    },
  }
}
