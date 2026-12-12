import { createApp } from '@cluion/sigil-app'
import {
  basicBlockDefs,
  blockImage,
  marketingBlockDefs,
  navigationBlockDef,
} from '@cluion/sigil-blocks'
import { findNode, type ProjectStore, type SigilDoc } from '@cluion/sigil-core'
import {
  activityTemplateTitle,
  createActivityDocument,
} from '../../examples/laravel/resources/js/activity-template'
import { addPhoto, listPhotos, localPhotoSize, PhotoError } from './local-photos'
import { createLocalTemplates } from './local-templates'
import { decodeDraft, encodeDraft } from './photo-draft'
import { createDraftLayerClipboard } from './draft-layer-clipboard'
import {
  currentDraftName,
  draftKey,
  draftUrl,
  listDraftLinkPages,
  mountDraftNavigation,
} from './local-pages'
import { createLocalDraftRecovery, trackLocalDraftRecovery } from './local-draft-recovery'
import { DraftLockError, withDraftWriteLock } from './draft-write-lock'
import {
  acceptsColorValue,
  acceptsImageAttribute,
  acceptsSpacingValue,
  acceptsStyleDeclaration,
  acceptsTypographyValue,
} from '../../examples/laravel/resources/js/document-validation'
import { createActivityDownload } from '../../examples/laravel/resources/js/activity-download'
import { observeWorkspaceTheme } from '../../examples/laravel/resources/js/workspace-theme'
import '../../examples/laravel/resources/css/editor.css'
import './local-pages.css'

observeWorkspaceTheme(document.getElementById('sigil-root')!)
const coverUrl = new URL('../../examples/laravel/public/workshop-printmaking.webp', import.meta.url)
  .href
const feedback = document.getElementById('draft-feedback')!
const conflictAction = document.getElementById('copy-conflict')!
const templateStatus = document.getElementById('template-status')!
const clipboardStatus = document.getElementById('layer-clipboard-status')!
const status = document.getElementById('page-status')!
const workspaceTitle = document.getElementById('workspace-title')!
const checkpointButton = document.querySelector<HTMLButtonElement>('#checkpoint-draft')!
const checkpointStatus = document.getElementById('draft-checkpoint-status')!
const recoveryFeedback = document.getElementById('draft-recovery-feedback')!
const recoveryMessage = document.getElementById('draft-recovery-message')!
const recoverySaved = document.querySelector<HTMLAnchorElement>('#draft-recovery-saved')!
let savedJSON: string | null = null
let storageWarning = ''
let pageName: string | null

class DraftError extends Error {}
class DraftConflictError extends DraftError {
  constructor(readonly hasSavedVersion: boolean) {
    super('本機草稿已變更。可另存目前修改，或開啟儲存版本核對。')
  }
}

const store = {
  async load() {
    try {
      savedJSON = localStorage.getItem(draftKey(pageName))
    } catch {
      storageWarning = '此瀏覽器無法讀取本機草稿。仍可試作及匯出 HTML，本次修改無法存檔。'
      return null
    }
    if (savedJSON === null) return null
    try {
      return await decodeDraft(savedJSON)
    } catch (error) {
      storageWarning =
        error instanceof PhotoError
          ? `${error.message} 已開啟範例，原草稿會保留，本次修改無法存檔。`
          : '原草稿格式無法開啟，已保留原資料。你可以編輯範例並匯出 HTML，本次修改無法存檔。'
      return null
    }
  },
  async save(doc) {
    const key = draftKey(pageName)
    if (storageWarning) throw new DraftError(storageWarning)
    let next: string
    try {
      next = await encodeDraft(doc)
    } catch (error) {
      if (error instanceof PhotoError) throw error
      throw new DraftError(
        '這份草稿的格式或大小超出活動頁範例可儲存的範圍。請調整內容或匯出 HTML。',
      )
    }
    function commit(): void {
      const latest = localStorage.getItem(key)
      if (latest !== savedJSON) {
        throw new DraftConflictError(latest !== null || pageName === null)
      }
      localStorage.setItem(key, next)
      savedJSON = next
    }
    await withDraftWriteLock(key, commit)
  },
} satisfies ProjectStore

function activityTitle(doc: SigilDoc): string {
  return (
    findNode(doc.root, 'activity-title')?.content?.trim() ||
    doc.meta?.title ||
    activityTemplateTitle
  )
}

function reportError(message: string, conflict = false, canOpenSaved = false): void {
  status.textContent = message
  conflictAction.hidden = !conflict
  recoverySaved.hidden = !canOpenSaved
  if (canOpenSaved) recoverySaved.href = draftUrl(pageName)
  feedback.hidden = false
}

async function openActivity(): Promise<void> {
  const name = currentDraftName()
  if (name === undefined) {
    reportError('草稿網址中的名稱無效。請返回預設草稿，從「本機草稿」選擇活動頁。')
    document.getElementById('default-draft-link')!.hidden = false
    return
  }
  pageName = name
  const stored = await store.load()
  const recovery = createLocalDraftRecovery(draftKey(pageName))
  let recovered: { base: string | null; doc: SigilDoc } | undefined
  let recoveryReadable = true
  try {
    const record = recovery.read()
    if (record?.working === savedJSON && !storageWarning) recovery.clear()
    else if (record) recovered = { base: record.base, doc: await decodeDraft(record.working) }
  } catch {
    recoveryReadable = false
    checkpointStatus.textContent = '無法讀取此分頁的暫存。可用存檔或下載備份保留修改。'
  }
  if (pageName !== null && !stored && !storageWarning && !recovered) {
    reportError('此瀏覽器找不到這份草稿。可返回預設草稿，從「本機草稿」開啟或建立活動頁。')
    document.getElementById('default-draft-link')!.hidden = false
    return
  }
  const baseline = stored ?? createActivityDocument(pageName ?? activityTemplateTitle, coverUrl)
  const doc = recovered?.doc ?? baseline
  const recoveredConflict = !!recovered && recovered.base !== savedJSON
  if (recovered) savedJSON = recovered.base
  let savedTitle = pageName ?? activityTitle(baseline)
  let workspaceLabel = ''
  if (storageWarning) {
    reportError(storageWarning)
    document.getElementById('storage-guide')!.hidden = true
  }
  const coverBlock = () => blockImage(coverUrl)
  const layerClipboard = createDraftLayerClipboard(
    () => window.sessionStorage,
    () => workspaceLabel || savedTitle,
    (message) => {
      clipboardStatus.textContent = message
      clipboardStatus.hidden = !message
    },
  )
  await layerClipboard.restore()
  let checkpoint: ReturnType<typeof trackLocalDraftRecovery> | undefined
  const app = createApp({
    mount: '#sigil-root',
    doc,
    ...(recovered && {
      initiallyDirty: true,
      initialSavedDocument: stored ?? (pageName === null && !storageWarning ? baseline : undefined),
    }),
    selectionPinStorageKey: draftKey(pageName),
    colorPinStorageKey: 'activity-demo',
    workspaceSessionStorageKey: draftKey(pageName),
    layerClipboard: layerClipboard.clipboard,
    store,
    commands: [
      {
        id: 'switch-local-draft',
        label: '快速切換草稿',
        paletteCategory: 'workspace',
        shortcut: 'mod+alt+o',
        run: () => drafts.openSwitcher(),
      },
      {
        id: 'draft-incoming-links',
        label: '檢查連入連結',
        paletteCategory: 'workspace',
        run: () => drafts.openIncomingLinks(),
      },
    ],
    linkPages: {
      list: (signal) =>
        listDraftLinkPages(pageName, signal, (...args) => drafts.openLinkedDraft(...args)),
    },
    templates: createLocalTemplates((missing) => {
      const [first] = missing
      const affected =
        missing.length === 1
          ? '範本「' + first + '」'
          : '「' + first + '」等 ' + missing.length + ' 個範本'
      templateStatus.textContent = first
        ? affected + '缺少本機照片，暫時無法插入。範本資料已保留。'
        : ''
      templateStatus.hidden = !first
    }),
    acceptsColorValue,
    acceptsImageAttribute(name, value) {
      return (
        (name === 'src' && localPhotoSize(value) !== undefined) ||
        acceptsImageAttribute(name, value)
      )
    },
    acceptsSpacingValue,
    acceptsStyleDeclaration,
    acceptsTypographyValue,
    assets: {
      pinStorageKey: 'activity-photo-library',
      recentStorageKey: 'activity-photo-library',
      async list() {
        const cover = {
          id: 'workshop-cover',
          url: coverUrl,
          name: '工作坊版畫照片',
          width: 1200,
          height: 800,
        }
        try {
          return [cover, ...(await listPhotos())]
        } catch {
          reportError(storageWarning || '本機照片庫無法讀取，目前可選用範例照片。')
          return [cover]
        }
      },
      upload: addPhoto,
      uploadAccept: 'image/png,image/jpeg,image/webp',
      describeUploadError(error) {
        return error instanceof PhotoError
          ? { message: error.message, retryable: error.retryable }
          : { message: '未能把照片加入此瀏覽器。請確認本機儲存空間可用後再試。', retryable: true }
      },
    },
    blocks: [
      ...basicBlockDefs.map((block) =>
        block.id === 'image' ? { ...block, create: coverBlock, preview: coverBlock } : block,
      ),
      ...marketingBlockDefs,
      navigationBlockDef,
    ],
    messages: {
      zh: {
        'app.saved_msg': '活動頁已儲存到此瀏覽器。',
        'app.export_hint':
          '下載的 HTML 會內嵌工作坊封面與自選照片，可離線開啟。其他圖片保留原網址。',
        'app.export_fail':
          '封面未能嵌入。請確認可連到此網站，且要嵌入的圖片每張最多 4 MiB、全頁合計最多 16 MiB，再重試或依原網址下載。',
        'app.download_original_started':
          '已開始依原網址下載。使用相對網址的圖片須將 HTML 放回原網站的對應位置才能顯示。',
        'media.upload': '加入裝置照片',
        'media.uploading': '正在加入照片…',
        'media.retry_upload': '再試一次',
      },
      en: {
        'app.export_hint':
          'Downloaded HTML embeds the workshop cover and your device photos for offline use. Other images keep their original URLs.',
        'app.export_fail':
          'The workshop cover could not be embedded. Check your connection and retry, or download using its original URL. Embedding supports up to 4 MiB per image and 16 MiB per page.',
        'app.download_original_started':
          'Download started with original URLs. Images with relative URLs need the HTML at the corresponding location on the original website.',
      },
    },
    getExportTitle: activityTitle,
    prepareDownload: createActivityDownload({ origin: location.origin, coverUrl }),
    hooks: {
      afterSave(saved) {
        feedback.hidden = true
        conflictAction.hidden = true
        recoveryFeedback.hidden = true
        void checkpoint?.flush()
        savedTitle = pageName ?? activityTitle(saved)
        showTitle()
      },
      onSaveError(error) {
        reportError(
          error instanceof DraftError ||
            error instanceof PhotoError ||
            error instanceof DraftLockError
            ? error.message
            : '未能儲存草稿。請確認瀏覽器允許網站儲存資料，並有足夠空間。',
          error instanceof DraftConflictError,
          error instanceof DraftConflictError && error.hasSavedVersion,
        )
      },
    },
  })

  function showTitle(): void {
    const title = workspaceLabel || savedTitle
    workspaceTitle.textContent = title
    workspaceTitle.title = title
    document.title = `${title} — Sigil`
    app.setDocumentTitle(title)
  }

  showTitle()
  const initialUrl = new URL(location.href)
  const component = initialUrl.searchParams.get('component')
  const device = initialUrl.searchParams.get('component-device')
  if (component !== null) {
    initialUrl.searchParams.delete('component')
    initialUrl.searchParams.delete('component-device')
    history.replaceState(history.state, '', initialUrl)
    app.revealComponent(
      component,
      device === 'desktop' || device === 'tablet' || device === 'mobile' ? device : undefined,
    )
  }
  const drafts = mountDraftNavigation(
    app,
    pageName,
    (name) => JSON.stringify(createActivityDocument(name ?? activityTemplateTitle, coverUrl)),
    (label) => {
      workspaceLabel = label
      showTitle()
    },
    layerClipboard.finishPending,
  )
  if (recoveryReadable) {
    checkpoint = trackLocalDraftRecovery(
      app,
      recovery,
      () => savedJSON,
      (state) => {
        const message = {
          empty: '目前沒有可暫存的修改。',
          pending: '正在暫存修改…',
          saved: '已暫存於此分頁。',
          failed: '無法暫存目前修改。請存檔或下載備份。',
        }[state]
        if (checkpointStatus.textContent !== message) checkpointStatus.textContent = message
      },
    )
    const tracker = checkpoint
    checkpointButton.hidden = false
    checkpointButton.addEventListener('click', async () => {
      checkpointButton.disabled = true
      try {
        await tracker.flush({ commit: true })
      } finally {
        checkpointButton.disabled = false
      }
    })
  }
  if (recovered) {
    recoveryMessage.textContent = '已接續此分頁的未儲存修改。'
    recoveryFeedback.hidden = false
    if (recoveredConflict) {
      reportError(
        '已儲存版本已變更。可另存目前修改，再與原稿核對。',
        true,
        !storageWarning && (!!stored || pageName === null),
      )
    }
  }
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) void layerClipboard.restore()
  })
}

document.getElementById('reload-page')!.addEventListener('click', () => location.reload())
void openActivity().catch(() => {
  reportError('無法開啟活動頁。請重新載入後再試。')
  document.getElementById('default-draft-link')!.hidden = false
})
