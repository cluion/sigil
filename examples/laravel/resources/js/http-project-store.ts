import type { ProjectStore, SigilDoc } from '@cluion/sigil-core'
import { assertDocument, isRecord } from './document-validation'
import { normalizedWorkspaceName } from './activity-workspace'

export class HttpError extends Error {
  constructor(
    readonly status: number,
    operation: string,
    readonly code?: string,
  ) {
    super(`${operation} failed: HTTP ${status}`)
    this.name = 'HttpError'
  }
}

export interface ActivityNameState {
  workspaceName: string | null
  documentTitle: string
}

export class ActivityRenameConflict extends HttpError {
  constructor(readonly current: ActivityNameState) {
    super(409, 'Rename activity', 'rename_conflict')
  }
}

function isRevision(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === 'number' && value > 0
}

interface SessionOptions {
  csrfToken: string
  fetch?: typeof fetch
}

function putJson(
  options: SessionOptions,
  endpoint: string,
  payload: unknown,
  signal?: AbortSignal,
) {
  const request = options.fetch ?? globalThis.fetch.bind(globalThis)
  return request(endpoint, {
    method: 'PUT',
    credentials: 'same-origin',
    signal,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRF-TOKEN': options.csrfToken,
    },
    body: JSON.stringify(payload),
  })
}

export async function renameActivity(
  options: SessionOptions,
  key: string,
  baseName: string | null,
  name: string | null,
): Promise<ActivityNameState> {
  const operation = 'Rename activity'
  const response = await putJson(
    options,
    '/sigil/pages/' + encodeURIComponent(key) + '/name',
    { baseName, name },
    AbortSignal.timeout(15000),
  )
  if (response.status !== 200 && response.status !== 409)
    throw new HttpError(response.status, operation)
  const data: unknown = await response.json()
  if (!isRecord(data)) throw new Error('Invalid rename response')
  if (response.status === 409 && data.code !== 'rename_conflict')
    throw new HttpError(409, operation, typeof data.code === 'string' ? data.code : undefined)
  const { workspaceName, documentTitle } = data
  if (
    (workspaceName !== null &&
      (typeof workspaceName !== 'string' ||
        normalizedWorkspaceName(workspaceName) !== workspaceName)) ||
    typeof documentTitle !== 'string' ||
    !documentTitle.trim()
  )
    throw new Error('Invalid rename response')
  const state = { workspaceName, documentTitle }
  if (response.status === 409) throw new ActivityRenameConflict(state)
  if (workspaceName !== name) throw new Error('Unexpected workspace name')
  return state
}

async function createNamedPage(
  options: SessionOptions,
  endpoint: string,
  requestId: string,
  kind: 'copy' | 'restore',
  payload: { name: string; doc: SigilDoc },
): Promise<string> {
  const operation = kind === 'copy' ? 'Create copy' : 'Restore backup'
  const response = await putJson(options, endpoint + '/' + encodeURIComponent(requestId), payload)
  if (response.status === 409) {
    const detail: unknown = await response.json()
    throw new HttpError(
      409,
      operation,
      isRecord(detail) && typeof detail.code === 'string' ? detail.code : undefined,
    )
  }
  if (response.status !== 201 && response.status !== 200)
    throw new HttpError(response.status, operation)
  const result: unknown = await response.json()
  if (!isRecord(result) || result.key !== kind + '-' + requestId.toLowerCase())
    throw new Error(`Invalid ${kind} response`)
  return '/editor/' + encodeURIComponent(result.key)
}

export function restoreActivityBackup(
  options: SessionOptions,
  name: string,
  doc: SigilDoc,
  requestId: string,
): Promise<string> {
  return createNamedPage(options, '/sigil/restores', requestId, 'restore', { name, doc })
}

export function createHttpProjectStore(
  options: SessionOptions & { pageKey: string; maxDocumentBytes?: number },
): ProjectStore & {
  readonly workspaceName: string | undefined
  readonly revision: number | null
  saveCopy(name: string, doc: SigilDoc, requestId: string): Promise<string>
} {
  const request = options.fetch ?? globalThis.fetch.bind(globalThis)
  const endpoint = `/sigil/pages/${encodeURIComponent(options.pageKey)}`
  let revision: number | null = null
  let loadGeneration = 0
  let workspaceName: string | undefined

  return {
    get workspaceName() {
      return workspaceName
    },
    get revision() {
      return revision
    },
    async load() {
      // A failed refresh must never leave an earlier revision available for a blind write.
      const generation = ++loadGeneration
      revision = null
      const response = await request(endpoint, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      })
      if (response.status === 404) {
        if (generation !== loadGeneration) throw new Error('Page load was superseded')
        revision = 0
        workspaceName = undefined
        return null
      }
      if (response.status !== 200) throw new HttpError(response.status, 'Load page')
      const payload: unknown = await response.json()
      if (!isRecord(payload) || !isRevision(payload.revision)) {
        throw new Error('Invalid page response: expected a positive revision and document')
      }
      const name = payload.workspaceName
      if (
        name !== undefined &&
        (typeof name !== 'string' || !name.trim() || name.length > 80 || /\p{Cc}/u.test(name))
      ) {
        throw new Error('Invalid workspace name')
      }
      assertDocument(payload.doc, options.maxDocumentBytes)
      if (generation !== loadGeneration) throw new Error('Page load was superseded')
      revision = payload.revision
      workspaceName = name
      return payload.doc
    },
    async save(doc) {
      if (revision === null) throw new Error('Load the page successfully before saving')
      const generation = loadGeneration
      const response = await putJson(options, endpoint, { baseRevision: revision, doc })
      if (response.status !== 200 && response.status !== 201) {
        throw new HttpError(response.status, 'Save page')
      }
      const payload: unknown = await response.json()
      if (!isRecord(payload) || !isRevision(payload.revision)) {
        throw new Error('Invalid save response: expected a positive revision')
      }
      // A later load owns the base, even when this earlier write has now been acknowledged.
      if (generation === loadGeneration) revision = payload.revision
    },
    saveCopy(name, doc, requestId) {
      return createNamedPage(options, endpoint + '/copies', requestId, 'copy', { name, doc })
    },
  }
}
