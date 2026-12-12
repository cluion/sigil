import { createApp, type SigilApp } from '@cluion/sigil-app'
import { basicBlockDefs, blockImage, marketingBlockDefs } from '@cluion/sigil-blocks'
import type { SigilDoc } from '@cluion/sigil-core'
import { activityTemplateTitle, createActivityDocument } from './activity-template'
import { createActivityDownload } from './activity-download'
import { summarizeActivity } from './activity-workspace'
import { mountActivitySwitcher } from './activity-switcher'
import { createActivityLayerClipboard } from './activity-layer-clipboard'
import { createActivityDraftStore, type ActivityDraft } from './activity-draft'
import { ActivityCopyError, mountActivityCopy } from './activity-copy-dialog'
import { mountActivityRename } from './activity-rename-dialog'
import {
  acceptsColorValue,
  acceptsCustomGridTracks,
  acceptsDocumentStylesheets,
  acceptsGalleryCaption,
  acceptsImageAttribute,
  acceptsSpacingValue,
  acceptsStyleDeclaration,
  acceptsTypographyValue,
  validateGalleryDocument,
  validateTableOfContentsDocument,
  validateDataTableDocument,
} from './document-validation'
import { createHttpAssetStore } from './http-asset-store'
import {
  createHttpProjectStore,
  HttpError,
  renameActivity,
  type ActivityNameState,
} from './http-project-store'
import { observeWorkspaceTheme } from './workspace-theme'
import '../css/editor.css'

function required<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Missing editor element: ${id}`)
  return element as T
}

const mount = required('sigil-root')
observeWorkspaceTheme(mount)
const pageKey = mount.dataset.pageKey!
const csrfToken = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')!.content
const status = required('page-status')
const createPanel = required('create-panel')
const editorGuide = required('editor-guide')
const workspaceTitle = required('workspace-title')
const pageOptions = required<HTMLDetailsElement>('page-options')
const createTitle = required<HTMLInputElement>('activity-name')
createTitle.defaultValue = activityTemplateTitle
const createButton = required<HTMLButtonElement>('create-page')
const reloadButton = required<HTMLButtonElement>('reload-page')
const backupButton = required<HTMLButtonElement>('backup-page')
const copyButton = required<HTMLButtonElement>('copy-activity')
const renameButton = required<HTMLButtonElement>('rename-activity')
const renameNotice = required('rename-notice')
const conflictCopyButton = required<HTMLButtonElement>('copy-conflict')
const signIn = required('sign-in-again')
const draftDialog = required<HTMLDialogElement>('activity-draft-dialog')
const draftDescription = required('activity-draft-description')
const draftName = required('activity-draft-name')
const draftTime = required<HTMLTimeElement>('activity-draft-time')
const draftMessage = required('activity-draft-message')
const draftStorageNotice = required('draft-storage-notice')
const draftDownload = required<HTMLButtonElement>('activity-draft-download')
const draftDiscard = required<HTMLButtonElement>('activity-draft-discard')
const draftResume = required<HTMLButtonElement>('activity-draft-resume')
const draftLauncher = required<HTMLButtonElement>('show-draft-recovery')
const maxDocumentBytes = Number(mount.dataset.maxBytes)
const store = createHttpProjectStore({
  pageKey,
  csrfToken,
  maxDocumentBytes,
})
const assets = createHttpAssetStore({ csrfToken })
const draftStore = createActivityDraftStore({
  getStorage: () => window.sessionStorage,
  session: mount.dataset.layerClipboardScope ?? '',
  pageKey,
  maxDocumentBytes,
})
let app: SigilApp | undefined
let mountedRevision: number | null = null
let stopTrackingDraft: (() => void) | undefined
let draftTimer: ReturnType<typeof setTimeout> | undefined
let recovery:
  { draft: ActivityDraft; savedDocument: SigilDoc | null; canResume: boolean } | undefined
let busy = false
let reloadRequired = false
let names: ActivityNameState
const layerClipboard = createActivityLayerClipboard(
  () => window.sessionStorage,
  mount.dataset.layerClipboardScope!,
  maxDocumentBytes,
  () => names.documentTitle,
)
let namesAtRename: ActivityNameState
let refreshNavigation: (() => void) | undefined

function applyNames(current: ActivityNameState) {
  names = current
  showTitle(names.workspaceName ?? names.documentTitle)
  refreshNavigation?.()
}

function acceptRename(current: ActivityNameState) {
  // A content save can confirm a newer heading while the rename response is in flight.
  applyNames(names === namesAtRename ? current : { ...current, documentTitle: names.documentTitle })
}

const renameDialog = mountActivityRename({
  onSubmit(key, base, name) {
    namesAtRename = names
    return renameActivity({ csrfToken }, key, base, name)
  },
  onConflict: (_key, current) => acceptRename(current),
  onUpdated(_key, current) {
    acceptRename(current)
    renameNotice.textContent = current.workspaceName ? '已儲存工作區名稱。' : '已沿用頁面標題。'
    renameNotice.hidden = false
  },
})
renameButton.addEventListener('click', () => {
  if (!app || busy || reloadRequired) return
  renameNotice.hidden = true
  renameDialog.open(renameButton, pageKey, names.workspaceName, names.documentTitle)
})

// Reloading the page document replaces the editor inside this host.
const copyDialog = mountActivityCopy({
  trigger: copyButton,
  recoveryTrigger: conflictCopyButton,
  sourceName: () => workspaceTitle.textContent ?? '',
  capture() {
    if (!app || busy) throw new ActivityCopyError('請等待活動頁開啟後再另存副本。')
    return app.captureForSave()
  },
  async saveCopy(name, doc, requestId) {
    try {
      return await store.saveCopy(name, doc, requestId)
    } catch (error) {
      if (error instanceof HttpError) {
        if (error.code === 'copy_name_taken')
          throw new ActivityCopyError('已有同名副本。請輸入其他名稱。', 'name')
        if (error.status === 401 || error.status === 419)
          throw new ActivityCopyError('登入已失效。請先備份目前內容，再重新登入。')
        if (error.status === 404)
          throw new ActivityCopyError('找不到來源活動頁。請先下載目前內容備份。')
        if (error.status === 409)
          throw new ActivityCopyError('此次另存與既有副本衝突。請更改副本名稱後再試。', 'name')
        if (error.status === 413 || error.status === 422)
          throw new ActivityCopyError('副本超出允許的格式或大小。請檢查內容後再試。')
      }
      throw new ActivityCopyError('尚未確認副本已儲存。請檢查連線後重試。')
    }
  },
})

function report(message: string, error = false, quiet = false): void {
  status.textContent = message
  status.dataset.error = String(error)
  status.dataset.quiet = String(quiet)
}

function reportError(error: unknown, operation: 'load' | 'create' | 'save'): void {
  signIn.hidden = true
  conflictCopyButton.hidden = true
  if (operation !== 'create' || (error instanceof HttpError && error.status === 409)) {
    pageOptions.open = true
  }
  if (error instanceof HttpError) {
    if (error.status === 409 && operation !== 'load') {
      report(
        operation === 'create'
          ? '此頁已在另一個視窗建立。請按「重新載入」開啟已儲存的活動頁。'
          : '另一個視窗已更新此頁。可按「另存目前修改」建立副本，或下載內容備份後重新載入。',
        true,
      )
      conflictCopyButton.hidden = operation !== 'save' || !app
      return
    }
    if (error.status === 401 || error.status === 419) {
      report(app ? '登入已失效。請先下載內容備份，再重新登入。' : '請重新登入後再繼續。', true)
      signIn.hidden = false
      return
    }
    if (error.status === 422 || error.status === 413) {
      report(
        app
          ? '內容超出允許的格式或大小，尚未儲存。請下載備份並檢查內容，或請管理員協助。'
          : '無法建立這個範本，請聯絡管理員。',
        true,
      )
      return
    }
  }
  if (operation === 'load' || reloadRequired) {
    report(
      app
        ? '無法讀取頁面，現有內容仍保留。請先下載備份，再按「重新載入」取回最新版本。'
        : '無法讀取頁面。請檢查連線，再按「重新載入」。',
      true,
    )
    return
  }
  report(
    operation === 'create'
      ? '尚未確認活動頁已建立。請檢查連線，再按「建立活動頁」。'
      : '儲存失敗，修改仍保留。請檢查連線後再按「存檔」。',
    true,
  )
}

function setBusy(value: boolean): void {
  busy = value
  createTitle.disabled = value
  createButton.disabled = value
  reloadButton.disabled = value
  backupButton.disabled = !app
  backupButton.hidden = !app
  copyButton.disabled = value || !app
  conflictCopyButton.disabled = value || !app
  if (value || !app) conflictCopyButton.hidden = true
  copyButton.hidden = !app
  renameButton.hidden = !app
  renameButton.disabled = value || !app || reloadRequired
  editorGuide.hidden = !app
}

function activityTitle(doc: SigilDoc): string {
  return summarizeActivity(doc, pageKey).title
}

function showDraftStorageProblem(visible: boolean): void {
  draftStorageNotice.hidden = !visible
  draftStorageNotice.textContent = visible
    ? '此分頁暫時無法保存目前草稿。可在「頁面選項」下載內容備份。'
    : ''
}

function flushDraft(commitInline = false): void {
  clearTimeout(draftTimer)
  if (busy || recovery || !app || !mountedRevision) return
  if (!app.isDirty()) {
    draftStore.clear()
    showDraftStorageProblem(false)
    return
  }
  let snapshot: SigilDoc
  try {
    snapshot = commitInline ? app.captureForSave() : app.engine.toJSON()
  } catch {
    showDraftStorageProblem(true)
    return
  }
  if (!app.isDirty()) {
    draftStore.clear()
    showDraftStorageProblem(false)
  } else {
    showDraftStorageProblem(!draftStore.write(mountedRevision, snapshot))
  }
}

function openDraftDialog(): void {
  if (!recovery) return
  draftLauncher.hidden = true
  draftDialog.showModal()
  const firstAction = recovery.canResume ? draftResume : draftDownload
  firstAction.focus()
}

function offerDraft(savedDocument: SigilDoc | null, verified = true): void {
  const draft = draftStore.read()
  if (!draft) return
  if (savedDocument && JSON.stringify(draft.doc) === JSON.stringify(savedDocument)) {
    draftStore.clear()
    return
  }
  const canResume = verified && !!savedDocument && draft.baseRevision === store.revision
  recovery = { draft, savedDocument, canResume }
  if (canResume)
    draftDescription.textContent = '這份草稿保存在目前分頁。可接著編輯、下載備份，或捨棄暫存內容。'
  else if (verified)
    draftDescription.textContent =
      '伺服器上的活動版本已變更。可先下載草稿，再到「我的活動頁」從備份建立新活動。'
  else draftDescription.textContent = '目前無法確認伺服器版本。可先下載草稿，或關閉視窗後重新載入。'
  draftName.textContent = activityTitle(draft.doc)
  const date = new Date(draft.capturedAt)
  draftTime.dateTime = date.toISOString()
  draftTime.textContent = new Intl.DateTimeFormat('zh-TW', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
  draftMessage.textContent = ''
  draftResume.hidden = !canResume
  draftDownload.classList.toggle('host-copy-primary', !canResume)
  openDraftDialog()
}

function showTitle(title: string): void {
  workspaceTitle.textContent = title
  workspaceTitle.title = title
  document.title = `${title} — Sigil`
  app?.setDocumentTitle(title)
}

function mountDocument(doc: SigilDoc, savedDocument = doc): void {
  clearTimeout(draftTimer)
  stopTrackingDraft?.()
  mountedRevision = store.revision
  names = {
    workspaceName: store.workspaceName ?? null,
    documentTitle: activityTitle(savedDocument),
  }
  renameNotice.hidden = true
  const placeholderBlock = () => blockImage(new URL('/placeholder.svg', location.origin).href)
  app?.destroy()
  app = createApp({
    mount,
    doc,
    initiallyDirty: doc !== savedDocument,
    initialSavedDocument: doc === savedDocument ? undefined : savedDocument,
    store,
    assets,
    blockPinStorageKey: mount.dataset.blockPinScope ?? false,
    selectionPinStorageKey: mount.dataset.blockPinScope
      ? JSON.stringify([mount.dataset.blockPinScope, pageKey])
      : false,
    layerClipboard,
    acceptsCustomGridTracks,
    acceptsGalleryCaption,
    validateGalleryDocument: (candidate, operation) =>
      validateGalleryDocument(candidate, maxDocumentBytes, operation),
    validateDataTableDocument: (candidate) =>
      validateDataTableDocument(candidate, maxDocumentBytes),
    validateTableOfContentsDocument: (candidate) =>
      validateTableOfContentsDocument(candidate, maxDocumentBytes),
    acceptsImageAttribute,
    acceptsColorValue,
    acceptsSpacingValue,
    acceptsStyleDeclaration,
    acceptsDocumentStylesheets,
    acceptsTypographyValue,
    locale: 'zh',
    renderPageNavigation() {
      const template = required<HTMLTemplateElement>('activity-switcher')
      const element = template.content.firstElementChild!.cloneNode(true) as HTMLDetailsElement
      refreshNavigation = mountActivitySwitcher(element, pageKey, guardNavigation)
      return element
    },
    messages: {
      zh: {
        'app.saved_msg': '',
        'app.export_hint':
          '下載的 HTML 會內嵌工作坊封面和媒體庫圖片，可離線開啟。其他圖片與複製的 HTML 片段保留原網址。',
        'app.export_fail':
          '圖片未能嵌入。請確認圖片可開啟，每張最多 4 MiB、整頁合計最多 16 MiB，再重試或依原網址下載。',
        'app.download_original_started':
          '已開始依原網址下載。使用相對網址的圖片須將 HTML 放回原網站的對應位置才能顯示。',
        'media.empty':
          '還沒有圖片。請上傳可公開的 PNG、JPEG 或 WebP，每張最多 4 MiB、長寬各最多 4096 px。',
        'media.upload_failed':
          '圖片未上傳。可重新選擇符合格式與尺寸的圖片，或確認連線後重試。支援 PNG、JPEG、WebP，每張最多 4 MiB、長寬各最多 4096 px。',
      },
      en: {
        'app.export_hint':
          'Downloaded HTML embeds the workshop cover and media library images for offline use. Other images and copied HTML fragments keep their original URLs.',
        'app.export_fail':
          'Images could not be embedded. Check that they are available and fit the limits of 4 MiB per image and 16 MiB per page. Retry, or download using the original URLs.',
        'app.download_original_started':
          'Download started with original URLs. Images with relative URLs need the HTML at the corresponding location on the original website.',
      },
    },
    getExportTitle: activityTitle,
    prepareDownload: createActivityDownload({
      origin: location.origin,
      coverUrl: '/workshop-printmaking.webp',
      laravelMedia: true,
    }),
    blocks: [
      ...basicBlockDefs.map((block) =>
        block.id === 'image'
          ? {
              ...block,
              create: placeholderBlock,
              preview: placeholderBlock,
            }
          : block,
      ),
      ...marketingBlockDefs,
    ],
    hooks: {
      afterSave: (saved) => {
        mountedRevision = store.revision
        flushDraft()
        conflictCopyButton.hidden = true
        const title = activityTitle(saved)
        if (title !== names.documentTitle) applyNames({ ...names, documentTitle: title })
        if (app?.isDirty()) report('已儲存送出的內容；仍有新的修改待儲存。')
        else report('頁面已儲存。', false, true)
      },
      onSaveError: (error) => reportError(error, 'save'),
    },
  })
  stopTrackingDraft = app.engine.subscribe(({ type }) => {
    if (type !== 'patch' && type !== 'tree' && type !== 'metadata') return
    clearTimeout(draftTimer)
    draftTimer = setTimeout(() => flushDraft(), 500)
  })
  showTitle(names.workspaceName ?? names.documentTitle)
  pageOptions.open = false
  createPanel.hidden = true
  backupButton.disabled = false
}

async function loadPage(): Promise<void> {
  if (busy || draftDialog.open || renameDialog.isSaving()) return
  if (app?.isSaving()) {
    report('正在儲存，請完成後再重新載入。')
    return
  }
  const discarding = !!app?.isDirty()
  if (discarding && !confirm('重新載入會放棄目前尚未儲存的修改。確定已備份並繼續？')) return
  const hadRecovery = !!recovery
  recovery = undefined
  draftLauncher.hidden = true
  setBusy(true)
  signIn.hidden = true
  createPanel.hidden = true
  report('正在讀取頁面…')
  // Keep the current instance available for backup if the request fails.
  mount.inert = true
  try {
    const doc = await store.load()
    reloadRequired = false
    if (discarding) draftStore.clear()
    if (doc) {
      // The new toolbar reads its host's availability when it mounts.
      mount.inert = false
      mountDocument(doc)
      report('已載入儲存的頁面。', false, true)
    } else {
      clearTimeout(draftTimer)
      stopTrackingDraft?.()
      mountedRevision = null
      app?.destroy()
      app = undefined
      createPanel.hidden = false
      pageOptions.open = false
      showTitle('新增活動頁')
      report('此頁尚未建立。', false, true)
    }
    if (!discarding) offerDraft(doc)
    showDraftStorageProblem(false)
  } catch (error) {
    reloadRequired = true
    reportError(error, 'load')
    if ((!app || hadRecovery) && !(error instanceof HttpError && [401, 419].includes(error.status)))
      offerDraft(null, false)
  } finally {
    mount.inert = false
    setBusy(false)
  }
}

required<HTMLFormElement>('create-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  if (busy) return
  const title = createTitle.value.trim()
  if (!title) {
    createTitle.value = ''
    createTitle.reportValidity()
    return
  }
  setBusy(true)
  report('正在建立活動頁…')
  try {
    const doc = createActivityDocument(title)
    // Only show a clean editor after the server acknowledges the initial document.
    await store.save(doc)
    mountDocument(doc)
    report('活動頁已建立並儲存，可以開始編輯。', false, true)
  } catch (error) {
    reportError(error, 'create')
  } finally {
    setBusy(false)
  }
})

function downloadBackup(snapshot: SigilDoc): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = `${pageKey}-backup.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

backupButton.addEventListener('click', () => {
  if (!app) return
  let snapshot: SigilDoc
  try {
    snapshot = app.captureForSave()
  } catch {
    report('未能擷取目前內容。請完成文字編輯後再下載備份。', true)
    return
  }
  downloadBackup(snapshot)
  if (conflictCopyButton.hidden) report('已開始下載備份。可到「我的活動頁」從備份建立新活動。')
  else report('已開始下載備份。另一個視窗已更新此頁，可另存目前修改或重新載入。', true)
})

draftDialog.addEventListener('cancel', (event) => {
  event.preventDefault()
  if (!recovery) return
  draftDialog.close()
  mount.inert = true
  draftLauncher.hidden = false
  report('此分頁有暫存草稿。')
  draftLauncher.focus()
})
draftLauncher.addEventListener('click', openDraftDialog)
draftDownload.addEventListener('click', () => {
  if (!recovery) return
  downloadBackup(recovery.draft.doc)
  draftMessage.textContent = '已開始下載。'
})
draftDiscard.addEventListener('click', () => {
  if (!recovery) return
  const hasSavedDocument = !!recovery.savedDocument
  if (!draftStore.clear()) {
    draftMessage.textContent = '無法清除分頁暫存。請先下載草稿備份。'
    return
  }
  recovery = undefined
  draftDialog.close()
  mount.inert = false
  if (hasSavedDocument) {
    report('已開啟伺服器版本。')
    mount.focus({ preventScroll: true })
  } else if (!createPanel.hidden) createTitle.focus()
  else reloadButton.focus()
})
draftResume.addEventListener('click', () => {
  if (!recovery?.canResume || !recovery.savedDocument) return
  const { draft, savedDocument } = recovery
  recovery = undefined
  draftDialog.close()
  mount.inert = false
  mountDocument(draft.doc, savedDocument)
  report('已還原分頁草稿。可繼續編輯，確認後按「存檔」。')
  mount.querySelector<HTMLElement>('[data-command-id="save"]')?.focus()
})

window.addEventListener('pagehide', () => flushDraft(true))
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushDraft()
})

reloadButton.addEventListener('click', () => void loadPage())
function preventPendingExit(event: Event): boolean {
  if (!busy && !app?.isSaving() && !renameDialog.isSaving()) return false
  event.preventDefault()
  report('操作尚未完成，請稍後再離開此頁。')
  return true
}

function guardNavigation(event: MouseEvent): void {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return
  preventPendingExit(event)
}
required<HTMLAnchorElement>('activity-directory').addEventListener('click', guardNavigation)

required<HTMLFormElement>('logout-form').addEventListener('submit', (event) => {
  if (preventPendingExit(event)) return
  if (
    (app?.isDirty() || draftStore.hasSessionDrafts()) &&
    !confirm('登出會清除這個分頁的暫存草稿。確定已備份並登出？')
  ) {
    event.preventDefault()
    return
  }
  copyDialog.destroy()
  layerClipboard.clear()
  clearTimeout(draftTimer)
  stopTrackingDraft?.()
  draftStore.clearSession()
  app?.destroy()
  app = undefined
})

void loadPage()
