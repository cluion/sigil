import { summarizeActivity } from './activity-workspace'
import {
  assertDocument,
  DocumentSizeError,
  isDocumentByteLimit,
  isRecord,
  maxDocumentDepth,
} from './document-validation'

export class ActivityBackupError extends Error {}

function sizeError() {
  return new ActivityBackupError('這份備份超過活動頁的大小上限。請選擇較小的備份。')
}

function checkActive(signal?: AbortSignal) {
  if (signal?.aborted) throw new ActivityBackupError('已取消讀取備份。')
}

async function readBytes(file: File, limit: number, signal?: AbortSignal): Promise<Uint8Array> {
  // Pretty JSON adds at most one newline or space per separator, plus line indentation.
  const unindentedLimit = 2 * limit + 3
  const maxIndent = 2 * (2 * maxDocumentDepth + 3)
  if (file.size > limit * (maxIndent + 2) + 3) throw sizeError()
  if (file.size <= unindentedLimit) return new Uint8Array(await file.arrayBuffer())

  // Strip only line indentation. Newlines remain, including illegal ones inside strings.
  const bytes = new Uint8Array(unindentedLimit)
  let length = 0
  let lineStart = false
  const chunkSize = 65536
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    checkActive(signal)
    const chunk = await file.slice(offset, offset + chunkSize).arrayBuffer()
    checkActive(signal)
    for (const byte of new Uint8Array(chunk)) {
      if (lineStart && (byte === 32 || byte === 9)) continue
      if (length === bytes.length) throw sizeError()
      bytes[length++] = byte
      lineStart = byte === 10 || byte === 13
    }
  }
  return bytes.subarray(0, length)
}

/** Read a raw Sigil document downloaded by the activity editor. */
export async function readActivityBackup(
  file: File,
  maxDocumentBytes: number,
  signal?: AbortSignal,
) {
  checkActive(signal)
  if (!isDocumentByteLimit(maxDocumentBytes))
    throw new ActivityBackupError('無法取得活動頁的大小上限。請重新載入後再試。')
  let bytes: Uint8Array
  try {
    bytes = await readBytes(file, maxDocumentBytes, signal)
  } catch (error) {
    checkActive(signal)
    if (error instanceof ActivityBackupError) throw error
    throw new ActivityBackupError('無法讀取檔案。請重新選擇備份檔。')
  }
  checkActive(signal)
  let data: unknown
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new ActivityBackupError('檔案不是有效的 UTF-8 JSON。請重新選擇備份檔。')
  }
  if (!isRecord(data) || !('version' in data) || !('root' in data))
    throw new ActivityBackupError('請選擇從活動頁的「下載內容備份」取得的 JSON 檔。')
  if (data.version !== 1)
    throw new ActivityBackupError('不支援這份備份的版本。目前可還原版本 1 的活動頁。')
  try {
    assertDocument(data, maxDocumentBytes)
  } catch (error) {
    if (error instanceof DocumentSizeError) throw sizeError()
    throw new ActivityBackupError('備份內容不符合活動頁格式。請選擇完整且支援的活動頁備份。')
  }
  return summarizeActivity(data, '活動頁')
}
