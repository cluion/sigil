import {
  createId,
  sameTemplateSnapshot,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type TemplateDef,
  type TemplateStore,
} from '@cluion/sigil-core'
import type {
  BlockDef,
  BlockItemActions,
  BlocksInput,
  BlocksPanelHandle,
  BlocksPanelOptions,
} from './blocks-panel.js'
import { subscribeLocale, uiText } from './i18n.js'
import { openTemplateDetailsDialog } from './template-details-dialog.js'
import { openTemplateExportDialog } from './template-export-dialog.js'
import { openTemplateImportDialog, type TemplateImportFile } from './template-import-dialog.js'
import { downloadFile, downloadFilename } from './download-file.js'
import {
  readTemplateUpload,
  TEMPLATE_COLLECTION_COUNT,
  TEMPLATE_COLLECTION_LIMIT,
  writeTemplateFile,
} from './template-file.js'

export interface TemplateLibraryOptions {
  store: TemplateStore
  blocks?: BlocksInput
  panel: BlocksPanelHandle
  mapTemplate: (template: TemplateDef) => BlockDef
  i18n?: I18n
}

export interface TemplateLibraryController {
  reload: () => Promise<boolean>
  save: (template: TemplateDef) => Promise<boolean>
  /** Distinguish a failed write from a saved template that has not appeared in the library. */
  saveWithResult?: (template: TemplateDef) => Promise<TemplateSaveResult>
  /** Read detached target snapshots directly from the store for the update picker. */
  listForUpdate?: () => Promise<TemplateDef[]>
  updateWithResult?: (
    expected: TemplateDef,
    node: ComponentNode,
    canWrite?: () => boolean,
  ) => Promise<TemplateSaveResult | 'stale'>
  /** Refresh the library and confirm the saved ID is among its displayed templates. */
  reloadSaved?: (templateId: string) => Promise<boolean>
  itemActions: (block: BlockDef) => BlockItemActions | undefined
  importFile?: (
    file: File,
    context: Parameters<NonNullable<BlockItemActions['editDetails']>>[0],
  ) => Promise<void>
  importFiles?: (
    files: readonly File[],
    context: Parameters<NonNullable<BlockItemActions['editDetails']>>[0],
  ) => Promise<void>
  exportTemplates?: BlocksPanelOptions['exportTemplates']
  destroy: () => void
}

export type TemplateSaveResult = 'saved' | 'saved-needs-reload' | 'failed'

type TemplateOperation = 'list' | 'save' | 'remove'
type TemplateUpdate = { previous: TemplateDef; next: TemplateDef }
type TemplateActionContext = Parameters<NonNullable<BlockItemActions['editDetails']>>[0]

const importErrors = {
  size: {
    key: 'too_large',
    zh: '範本檔案須在 4 MB 以內。',
    en: 'Choose a template file up to 4 MB.',
  },
  version: {
    key: 'version',
    zh: '此版本的範本檔案無法開啟。',
    en: 'This template file version is unsupported.',
  },
  invalid: {
    key: 'invalid',
    zh: '無法匯入這個檔案。請選擇 Sigil 範本檔案。',
    en: 'Could not import this file. Choose a Sigil template file.',
  },
  read: {
    key: 'read_failed',
    zh: '無法讀取範本檔案。',
    en: 'Could not read the template file.',
  },
  collection_size: {
    key: 'collection_size',
    zh: '檔案須在 24 MiB 以內。',
    en: 'Choose a file up to 24 MiB.',
  },
  collection_count: {
    key: 'collection_count',
    zh: `每個範本套件最多可包含 ${TEMPLATE_COLLECTION_COUNT} 份範本。`,
    en: `A collection can contain up to ${TEMPLATE_COLLECTION_COUNT} templates.`,
  },
}

async function readImportFile(
  file: File,
): Promise<{ files: TemplateImportFile[]; collection: boolean }> {
  const filename = file.name
  function failed(reason: keyof typeof importErrors) {
    return { files: [{ filename, error: importErrors[reason] }], collection: false }
  }
  if (file.size > TEMPLATE_COLLECTION_LIMIT) return failed('collection_size')
  try {
    const result = readTemplateUpload(await file.text())
    if (result.kind === 'collection-error') return failed(result.reason)
    const collection = result.kind === 'collection'
    return {
      files: (collection ? result.templates : [result.file]).map((entry, index) => {
        const source = collection ? filename + ' · ' + (index + 1) : filename
        return entry.ok
          ? { filename: source, template: { ...entry.template, id: createId() } }
          : { filename: source, error: importErrors[entry.reason] }
      }),
      collection,
    }
  } catch {
    return failed('read')
  }
}

function isOlderCopy(
  stored: TemplateDef,
  update: TemplateUpdate | undefined,
): update is TemplateUpdate {
  return (
    !!update &&
    sameTemplateSnapshot(stored, update.previous) &&
    !sameTemplateSnapshot(stored, update.next)
  )
}

function mergeBlocks(base: BlocksInput | undefined, templates: BlockDef[]): BlocksInput {
  if (!base) return templates
  if (Array.isArray(base)) return [...base, ...templates]
  return [
    ...Object.entries(base).map(([label, create]) => ({ id: label, label, create })),
    ...templates,
  ]
}

function pendingText(i18n: I18n | undefined, operation: TemplateOperation): string {
  const values: Record<TemplateOperation, [string, string]> = {
    list: ['blocks.templates_loading', '正在載入範本…'],
    save: ['blocks.template_saving', '正在儲存範本…'],
    remove: ['blocks.template_removing', '正在刪除範本…'],
  }
  const [key, fallback] = values[operation]
  return uiText(i18n, key, fallback)
}

function errorText(i18n: I18n | undefined, operation: TemplateOperation): string {
  const values: Record<TemplateOperation, [string, string]> = {
    list: ['blocks.templates_load_failed', '範本載入失敗'],
    save: ['blocks.template_save_failed', '範本儲存失敗'],
    remove: ['blocks.template_remove_failed', '範本刪除失敗'],
  }
  const [key, fallback] = values[operation]
  return uiText(i18n, key, fallback)
}

/**
 * 將 TemplateStore 的非同步操作、面板 reload 與錯誤重試收斂成單一路徑
 */
export function createTemplateLibraryController(
  options: TemplateLibraryOptions,
): TemplateLibraryController &
  Required<
    Pick<
      TemplateLibraryController,
      'saveWithResult' | 'reloadSaved' | 'listForUpdate' | 'updateWithResult'
    >
  > {
  let destroyed = false
  let requestId = 0
  let templatesByBlockId = new Map<string, TemplateDef>()
  const writing = new Set<string>()
  const awaitingUpdate = new Map<string, TemplateUpdate>()
  let detailsDialog: { close(): void } | undefined
  let fileRead = 0
  let refreshStatus: (() => void) | null = null
  let pendingSavedReload:
    { templateId: string; request: number; result: Promise<boolean> } | undefined

  function isActive(id: number): boolean {
    return !destroyed && id === requestId
  }

  function showPending(operation: TemplateOperation): void {
    refreshStatus = () => {
      options.panel.setStatus({ kind: 'loading', message: pendingText(options.i18n, operation) })
    }
    refreshStatus()
  }

  function showError(operation: TemplateOperation, retry: () => Promise<boolean>): void {
    const failedRequest = requestId
    refreshStatus = () => {
      options.panel.setStatus({
        kind: 'error',
        message: errorText(options.i18n, operation),
        retryLabel: uiText(options.i18n, 'blocks.retry', '重試'),
        retry: () => {
          if (isActive(failedRequest)) void retry()
        },
      })
    }
    refreshStatus()
  }

  function applyTemplates(templates: TemplateDef[]): void {
    const nextByBlockId = new Map<string, TemplateDef>()
    const templateBlocks = templates.map((template) => {
      const block = options.mapTemplate(template)
      nextByBlockId.set(block.id, template)
      return {
        ...block,
        usageNote: template.usageNote,
        templateSource: block.templateSource ?? template.node,
      }
    })
    templatesByBlockId = nextByBlockId
    options.panel.reload(mergeBlocks(options.blocks, templateBlocks))
  }

  async function loadTemplates(id: number, expectedId?: string): Promise<boolean> {
    const retry = expectedId === undefined ? reload : () => reloadSaved(expectedId)
    try {
      const templates = await Promise.resolve(options.store.list())
      if (!isActive(id)) return false
      applyTemplates(
        templates.map((template) => {
          const update = awaitingUpdate.get(template.id)
          if (isOlderCopy(template, update)) return update.next
          // A fresh list may already include a subsequent edit by another author.
          awaitingUpdate.delete(template.id)
          return template
        }),
      )
      if (
        expectedId !== undefined &&
        (awaitingUpdate.has(expectedId) ||
          !templates.some((template) => template.id === expectedId))
      ) {
        if (isActive(id)) showError('list', retry)
        return false
      }
      refreshStatus = null
      options.panel.setStatus(null)
      return isActive(id)
    } catch {
      if (isActive(id)) showError('list', retry)
      return false
    }
  }

  function reloadSaved(templateId: string): Promise<boolean> {
    if (destroyed) return Promise.resolve(false)
    if (pendingSavedReload?.templateId === templateId && isActive(pendingSavedReload.request)) {
      return pendingSavedReload.result
    }
    const request = ++requestId
    showPending('list')
    const result = loadTemplates(request, templateId).finally(() => {
      if (pendingSavedReload?.request === request) pendingSavedReload = undefined
    })
    pendingSavedReload = { templateId, request, result }
    return result
  }

  async function reload(): Promise<boolean> {
    if (destroyed) return false
    const id = ++requestId
    showPending('list')
    return loadTemplates(id)
  }

  function publishUpdate(update: TemplateUpdate): void {
    awaitingUpdate.set(update.next.id, update)
    // Inserts must use the acknowledged contents even if the following read fails.
    const shown = [...templatesByBlockId.values()]
    const index = shown.findIndex((item) => item.id === update.next.id)
    if (index >= 0 && isOlderCopy(shown[index]!, update)) {
      shown[index] = update.next
      applyTemplates(shown)
    }
  }

  async function mutate(
    templateId: string,
    operation: 'save' | 'remove',
    run: () => void | boolean | Promise<void | boolean>,
    { retry, confirm }: { retry?: () => Promise<boolean>; confirm?: 'present' | TemplateUpdate },
  ): Promise<TemplateSaveResult | 'stale'> {
    if (destroyed || writing.has(templateId)) return 'failed'
    writing.add(templateId)
    const id = ++requestId
    const expectedId = confirm ? templateId : undefined
    showPending(operation)
    let committed = false
    try {
      const written = await run()
      if (written === false) {
        if (isActive(id)) {
          if (retry) showError('list', reload)
          else {
            refreshStatus = null
            options.panel.setStatus(null)
          }
        }
        return 'stale'
      }
      committed = true
      if (!destroyed && typeof confirm === 'object') publishUpdate(confirm)
      else awaitingUpdate.delete(templateId)
      return isActive(id) && (await loadTemplates(id, expectedId)) ? 'saved' : 'saved-needs-reload'
    } catch {
      if (isActive(id)) {
        if (committed) showError('list', expectedId ? () => reloadSaved(expectedId) : reload)
        else if (retry) showError(operation, retry)
        else {
          // The dialog owns write retries and can validate the source and revised fields again.
          refreshStatus = null
          options.panel.setStatus(null)
        }
      }
      return committed ? 'saved-needs-reload' : 'failed'
    } finally {
      writing.delete(templateId)
    }
  }

  async function save(template: TemplateDef): Promise<boolean> {
    const result = await mutate(template.id, 'save', () => options.store.save(template), {
      retry: () => save(template),
    })
    return result === 'saved'
  }

  async function saveWithResult(template: TemplateDef): Promise<TemplateSaveResult> {
    const result = await mutate(template.id, 'save', () => options.store.save(template), {
      confirm: 'present',
    })
    return result === 'stale' ? 'failed' : result
  }

  async function listForUpdate(): Promise<TemplateDef[]> {
    if (destroyed) throw new Error('The template library is closed')
    const templates = await options.store.list()
    if (destroyed) throw new Error('The template library is closed')
    return structuredClone(
      templates.map((item) => {
        const update = awaitingUpdate.get(item.id)
        return isOlderCopy(item, update) ? update.next : item
      }),
    )
  }

  async function replaceWithResult(
    expected: TemplateDef,
    update: (stored: TemplateDef) => TemplateDef,
    canWrite?: () => boolean,
  ): Promise<TemplateSaveResult | 'stale'> {
    const current = () => !destroyed && (canWrite?.() ?? true)
    if (!current()) return 'stale'
    const pending = awaitingUpdate.get(expected.id)
    if (isOlderCopy(expected, pending)) return 'stale'
    const original = structuredClone(expected)
    const next = update(original)
    return mutate(
      expected.id,
      'save',
      async () => {
        if (options.store.updateIfCurrent)
          return options.store.updateIfCurrent(original, next, current)
        const templates = await options.store.list()
        const stored = templates.find((item) => item.id === original.id)
        if (!stored || !sameTemplateSnapshot(stored, original) || !current()) return false
        await options.store.save(update(stored))
        return true
      },
      { confirm: { previous: original, next } },
    )
  }

  function updateWithResult(expected: TemplateDef, node: ComponentNode, canWrite?: () => boolean) {
    const replacement = structuredClone(node)
    return replaceWithResult(expected, (stored) => ({ ...stored, node: replacement }), canWrite)
  }

  function closeTemplateDialog(context: TemplateActionContext, reveal?: string) {
    detailsDialog = undefined
    if (destroyed) return
    if (reveal) {
      const item = [...templatesByBlockId].find(([, candidate]) => candidate.id === reveal)
      if (item && options.panel.revealBlock?.(item[0])) return
    }
    context.restoreFocus()
  }

  function openDetails(
    template: TemplateDef,
    copy: boolean,
    context: Parameters<NonNullable<BlockItemActions['editDetails']>>[0],
    imported = false,
  ) {
    if (
      destroyed ||
      detailsDialog ||
      !context.trigger.isConnected ||
      context.surface.closest('[hidden],[inert]')
    )
      return
    let open = true
    const dialog = openTemplateDetailsDialog({
      ...context,
      template,
      copy,
      imported,
      i18n: options.i18n,
      save(expected, next, canWrite) {
        if (!canWrite() || destroyed) return Promise.resolve('stale')
        if (copy) return saveWithResult(next)
        return replaceWithResult(
          expected,
          (stored) => {
            const changed = { ...stored, label: next.label }
            if (next.category) changed.category = next.category
            else delete changed.category
            if (next.usageNote) changed.usageNote = next.usageNote
            else delete changed.usageNote
            return changed
          },
          canWrite,
        )
      },
      async read(id) {
        return (await listForUpdate()).find((item) => item.id === id)
      },
      reload: reloadSaved,
      onClose(reveal) {
        open = false
        closeTemplateDialog(context, reveal)
      },
    })
    if (open) detailsDialog = dialog
  }

  function fileError(
    key: string,
    context: Parameters<NonNullable<BlockItemActions['editDetails']>>[0],
    zh: string,
    en: string,
  ) {
    refreshStatus = () => {
      const locale =
        (options.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
        context.mount.ownerDocument.documentElement.lang
      options.panel.setStatus({
        kind: 'error',
        message: uiText(
          options.i18n,
          'blocks.template_file_' + key,
          /^en(?:-|$)/i.test(locale) ? en : zh,
        ),
      })
    }
    refreshStatus()
  }

  function startFileRead(context: TemplateActionContext) {
    const request = ++fileRead
    return () =>
      !destroyed &&
      request === fileRead &&
      !detailsDialog &&
      context.trigger.isConnected &&
      !context.surface.closest('[hidden],[inert]')
  }

  function importFile(file: File, context: TemplateActionContext) {
    return importFiles([file], context)
  }

  async function importFiles(files: readonly File[], context: TemplateActionContext) {
    if (destroyed || detailsDialog || !files.length) return
    const live = startFileRead(context)
    const results: TemplateImportFile[] = []
    let review = files.length > 1
    for (const file of files) {
      if (!live()) return
      const loaded = await readImportFile(file)
      results.push(...loaded.files)
      review ||= loaded.collection
    }
    if (!live()) return
    if (!review && results[0]?.error) {
      const { key, zh, en } = results[0].error
      fileError(key, context, zh, en)
      return
    }
    refreshStatus = null
    options.panel.setStatus(null)
    if (!review && results[0]?.template) {
      openDetails(results[0].template, true, context, true)
      return
    }
    let open = true
    const dialog = openTemplateImportDialog({
      ...context,
      files: results,
      i18n: options.i18n,
      save: (template) => options.store.save(template),
      async refresh(ids) {
        if (!(await reload())) return false
        const shown = new Set([...templatesByBlockId.values()].map((template) => template.id))
        return ids.every((id) => shown.has(id))
      },
      onClose(reveal) {
        open = false
        closeTemplateDialog(context, reveal)
      },
    })
    if (open) detailsDialog = dialog
  }

  const exportTemplates: NonNullable<BlocksPanelOptions['exportTemplates']> = (
    entries,
    context,
  ) => {
    if (
      destroyed ||
      detailsDialog ||
      !context.trigger.isConnected ||
      context.surface.closest('[hidden],[inert]')
    )
      return
    const templates = entries.flatMap(({ id, description }) => {
      const template = templatesByBlockId.get(id)
      return template ? [{ template, description }] : []
    })
    if (!templates.length) return
    let open = true
    const dialog = openTemplateExportDialog({
      ...context,
      i18n: options.i18n,
      templates,
      onClose() {
        open = false
        closeTemplateDialog(context)
      },
    })
    if (open) detailsDialog = dialog
  }

  async function rename(id: string, label: string): Promise<boolean> {
    const result = await mutate(
      id,
      'save',
      async () => {
        const stored = (await options.store.list()).find((item) => item.id === id)
        const pending = awaitingUpdate.get(id)
        if (destroyed || !stored || isOlderCopy(stored, pending)) return false
        const next = { ...stored, label }
        if (options.store.updateIfCurrent)
          return options.store.updateIfCurrent(stored, next, () => !destroyed)
        await options.store.save(next)
        return true
      },
      { retry: () => rename(id, label) },
    )
    return result === 'saved'
  }

  async function remove(template: TemplateDef): Promise<boolean> {
    if (!options.store.remove) return false
    const result = await mutate(template.id, 'remove', () => options.store.remove!(template.id), {
      retry: () => remove(template),
    })
    return result === 'saved'
  }

  const unsubLocale = subscribeLocale(options.i18n, () => {
    refreshStatus?.()
  })

  return {
    reload,
    save,
    saveWithResult,
    listForUpdate,
    updateWithResult,
    reloadSaved,
    importFile,
    importFiles,
    exportTemplates,
    itemActions(block) {
      if (destroyed) return undefined
      const template = templatesByBlockId.get(block.id)
      if (!template) return undefined
      return {
        editDetails: (context) => openDetails(template, false, context),
        duplicate: (context) => openDetails(template, true, context),
        exportFile(context) {
          let text: string | undefined
          try {
            text = writeTemplateFile(template)
          } catch {
            // A store may contain template data that cannot be serialized as JSON.
          }
          if (!text) {
            fileError(
              'unsupported',
              context,
              '此範本包含檔案格式不支援的內容。',
              'This template contains content that the file format does not support.',
            )
            return
          }
          if (
            !downloadFile(
              context.mount,
              new Blob([text], { type: 'application/json' }),
              downloadFilename(template.label, 'template', 'sigil-template.json'),
            )
          )
            fileError(
              'download_failed',
              context,
              '無法下載範本檔案。',
              'Could not download the template file.',
            )
        },
        rename: async (label) => {
          await rename(template.id, label)
        },
        ...(options.store.remove
          ? {
              remove: async () => {
                await remove(template)
              },
            }
          : {}),
      }
    },
    destroy() {
      destroyed = true
      detailsDialog?.close()
      requestId += 1
      templatesByBlockId.clear()
      awaitingUpdate.clear()
      refreshStatus = null
      unsubLocale()
    },
  }
}
