import type { SigilDoc } from '@cluion/sigil-core'
import { summarizeActivity } from '../../examples/laravel/resources/js/activity-workspace'
import { isRecord } from '../../examples/laravel/resources/js/document-validation'
import { installBackupPhotos, readBackupPhotos, type Photo } from './local-photos'
import { inspectDraftPayload, packDraft, type DraftPayload } from './photo-draft'

const format = 'sigil-workshop-backup-v1'
const maxBackupBytes = 24 * 1024 * 1024
const sizeError = '草稿備份檔最多 24 MiB。'

export class DraftBackupError extends Error {}

export interface DraftBackup {
  name: string
  draft: DraftPayload
  photos: Photo[]
}

export async function makeDraftBackup(name: string, doc: SigilDoc): Promise<Blob> {
  const { draft, photos } = await packDraft(doc, maxBackupBytes)
  const backupPhotos = photos.map(({ id, name, mimeType, url, size }) => ({
    id,
    name,
    mimeType,
    url,
    size,
  }))
  const blob = new Blob([JSON.stringify({ format, name, draft, photos: backupPhotos })], {
    type: 'application/json',
  })
  if (blob.size > maxBackupBytes) throw new DraftBackupError(sizeError)
  return blob
}

export async function readDraftBackup(file: File, signal: AbortSignal) {
  if (file.size > maxBackupBytes) throw new DraftBackupError(sizeError)
  let input: unknown
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
  } catch {
    throw new DraftBackupError('無法讀取檔案。請選擇有效的 JSON 備份。')
  }
  signal.throwIfAborted()
  let draft: DraftPayload
  let name: string | undefined
  let photos: Photo[] = []
  try {
    if (isRecord(input) && 'format' in input) {
      if (input.format !== format) throw new DraftBackupError('這份檔案的備份格式或版本無法還原。')
      if (
        !Array.isArray(input.photos) ||
        typeof input.name !== 'string' ||
        Object.keys(input).some((key) => !['format', 'name', 'draft', 'photos'].includes(key))
      )
        throw new DraftBackupError('備份缺少草稿或照片資料。')
      name = input.name
      draft = inspectDraftPayload(input.draft)
      const referenced = new Set('format' in draft ? draft.photoRefs.map(([, id]) => id) : [])
      if (input.photos.length !== referenced.size)
        throw new DraftBackupError('備份中的裝置照片與草稿參照不符。')
      for (const photo of input.photos) {
        if (!isRecord(photo) || typeof photo.id !== 'string' || !referenced.delete(photo.id))
          throw new DraftBackupError('備份中的裝置照片與草稿參照不符。')
      }
      photos = await readBackupPhotos(input.photos, signal)
    } else draft = inspectDraftPayload(input)
  } catch (error) {
    if (error instanceof DraftBackupError) throw error
    throw new DraftBackupError('備份中的文件或照片無法讀取。請選擇完整的草稿備份。')
  }
  const { title, componentCount, headings } = summarizeActivity(
    'format' in draft ? draft.doc : draft,
    '活動頁',
  )
  return { name: name || title, draft, photos, title, componentCount, headings }
}

export async function prepareBackupDraft({ draft, photos }: DraftBackup): Promise<string> {
  if (!('format' in draft)) return JSON.stringify(draft)
  const ids = await installBackupPhotos(photos)
  return JSON.stringify({
    ...draft,
    photoRefs: draft.photoRefs.map(([nodeId, photoId]) => [nodeId, ids.get(photoId)!]),
  })
}
