import {
  sameTemplateSnapshot,
  type ComponentNode,
  type I18n,
  type TemplateDef,
  type TemplateStore,
} from '@cluion/sigil-core'
import type { BlockDef, BlockItemActions, BlocksInput, BlocksPanelHandle } from './blocks-panel.js'
import { subscribeLocale, uiText } from './i18n.js'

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
  destroy: () => void
}

export type TemplateSaveResult = 'saved' | 'saved-needs-reload' | 'failed'

type TemplateOperation = 'list' | 'save' | 'remove'
type TemplateUpdate = { previous: TemplateDef; next: TemplateDef }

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
      return { ...block, templateSource: block.templateSource ?? template.node }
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

  async function updateWithResult(
    expected: TemplateDef,
    node: ComponentNode,
    canWrite?: () => boolean,
  ): Promise<TemplateSaveResult | 'stale'> {
    const current = () => !destroyed && (canWrite?.() ?? true)
    if (!current()) return 'stale'
    const pending = awaitingUpdate.get(expected.id)
    if (isOlderCopy(expected, pending)) return 'stale'
    const original = structuredClone(expected)
    const next = { ...original, node: structuredClone(node) }
    return mutate(
      expected.id,
      'save',
      async () => {
        if (options.store.updateIfCurrent)
          return options.store.updateIfCurrent(original, next, current)
        const templates = await options.store.list()
        const stored = templates.find((item) => item.id === original.id)
        if (!stored || !sameTemplateSnapshot(stored, original) || !current()) return false
        await options.store.save({ ...stored, node: next.node })
        return true
      },
      { confirm: { previous: original, next } },
    )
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
    itemActions(block) {
      if (destroyed) return undefined
      const template = templatesByBlockId.get(block.id)
      if (!template) return undefined
      return {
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
      requestId += 1
      templatesByBlockId.clear()
      awaitingUpdate.clear()
      refreshStatus = null
      unsubLocale()
    },
  }
}
