import type { AssetItem, AssetStore, I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

interface BatchOptions {
  doc: Document
  assets: AssetStore
  i18n?: I18n
  onUploaded(item: AssetItem): void
  onPreview(item: AssetItem, trigger: HTMLButtonElement): void
  onBusyChange?(busy: boolean): void
  onWaitingChange?(waiting: boolean): void
}

const captions = {
  title: ['本次上傳', 'This upload'],
  progress: ['已上傳 {done} / {total}', 'Uploaded {done} of {total}'],
  failures: ['{count} 個失敗', '{count} failed'],
  stoppedCount: ['{count} 個已停止', '{count} stopped'],
  queued: ['等候上傳', 'Waiting'],
  uploading: ['正在上傳…', 'Uploading…'],
  done: ['已上傳', 'Uploaded'],
  failed: ['上傳失敗', 'Upload failed'],
  stopped: ['已停止', 'Stopped'],
  replaced: ['素材已更新', 'Asset has been updated'],
  stop: ['停止等候中的上傳', 'Stop queued uploads'],
  closeNotice: ['關閉視窗會停止等候中的檔案。', 'Closing this dialog stops queued uploads.'],
  retry: ['重試', 'Retry'],
  retryFailed: ['重試 {count} 個失敗檔案', 'Retry {count} failed uploads'],
  preview: ['查看大圖', 'View full image'],
} as const

type UploadState = 'queued' | 'uploading' | 'done' | 'failed' | 'stopped' | 'replaced'
interface UploadRow {
  name: string
  state: UploadState
  file?: File
  error?: string
  item?: AssetItem
  el: HTMLLIElement
  status: HTMLElement
  action: HTMLButtonElement
}

export function describeUploadError(assets: AssetStore, error: unknown) {
  try {
    return assets.describeUploadError?.(error)
  } catch {
    // Fall back to the standard retry message if the host cannot describe the error.
    return undefined
  }
}

export function createMediaUploadBatch(opts: BatchOptions) {
  const { doc, assets, i18n } = opts
  const events = new AbortController()
  const rows: UploadRow[] = []
  const pending: UploadRow[] = []
  const retryable = new Set<UploadRow>()
  const uploadedById = new Map<string, UploadRow[]>()
  let next = 0
  let running = false
  let destroyed = false
  let previouslyWaiting = false
  let lastPreviewed: UploadRow | undefined
  const counts = { queued: 0, uploading: 0, done: 0, failed: 0, stopped: 0, replaced: 0 }
  function t(key: keyof typeof captions) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'media.batch.' + key, captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  const el = doc.createElement('section')
  el.className = 'sigil-media-batch'
  el.hidden = true
  const head = doc.createElement('div')
  head.className = 'sigil-media-batch-head'
  const title = doc.createElement('h4')
  const summary = doc.createElement('p')
  summary.setAttribute('role', 'status')
  summary.tabIndex = -1
  const stop = doc.createElement('button')
  stop.type = 'button'
  stop.className = 'sigil-btn'
  stop.dataset.batchAction = 'stop'
  const list = doc.createElement('ol')
  list.className = 'sigil-media-batch-list'
  const notice = doc.createElement('p')
  notice.className = 'sigil-media-batch-notice'
  const retryFailed = doc.createElement('button')
  retryFailed.type = 'button'
  retryFailed.className = 'sigil-btn sigil-media-batch-retry-failed'
  head.append(title, summary, stop)
  el.append(head, notice, retryFailed, list)

  function updateSummary() {
    const parts = [
      t('progress')
        .replace('{done}', String(counts.done + counts.replaced))
        .replace('{total}', String(rows.length)),
    ]
    if (counts.failed) parts.push(t('failures').replace('{count}', String(counts.failed)))
    if (counts.stopped) parts.push(t('stoppedCount').replace('{count}', String(counts.stopped)))
    const text = parts.join(' · ')
    if (summary.textContent !== text) summary.textContent = text
    const waiting = counts.queued > 0
    const showRetry = retryable.size > 1
    if (showRetry) {
      const label = t('retryFailed').replace('{count}', String(retryable.size))
      if (retryFailed.textContent !== label) retryFailed.textContent = label
    }
    if (
      (!waiting && doc.activeElement === stop) ||
      (!showRetry && doc.activeElement === retryFailed)
    )
      summary.focus({ preventScroll: true })
    retryFailed.hidden = !showRetry
    stop.hidden = notice.hidden = !waiting
    if (!destroyed && previouslyWaiting !== waiting) {
      previouslyWaiting = waiting
      opts.onWaitingChange?.(waiting)
    }
  }

  function updateRow(row: UploadRow) {
    row.el.dataset.uploadState = row.state
    row.status.textContent = row.error || t(row.state)
    const action = row.item ? 'preview' : row.state === 'failed' && row.file ? 'retry' : undefined
    if (action) {
      row.action.textContent = t(action)
      row.action.setAttribute('aria-label', t(action) + ' ' + row.name)
      row.action.dataset.batchAction = action
    } else {
      if (doc.activeElement === row.action) row.el.focus({ preventScroll: true })
      delete row.action.dataset.batchAction
    }
    row.action.hidden = !action
  }

  function transition(row: UploadRow, state: UploadState) {
    counts[row.state]--
    counts[state]++
    if (row.state === 'failed') retryable.delete(row)
    if (state === 'failed' && row.file) retryable.add(row)
    row.state = state
    updateRow(row)
  }

  function retryRows(failed: readonly UploadRow[]) {
    if (destroyed || !failed.length) return
    for (const row of failed) {
      row.error = undefined
      transition(row, 'queued')
      pending.push(row)
    }
    updateSummary()
    void drain()
  }

  function createRow(file: File) {
    const entry = doc.createElement('li')
    entry.className = 'sigil-media-batch-row'
    entry.tabIndex = -1
    const details = doc.createElement('span')
    details.className = 'sigil-media-batch-details'
    const name = doc.createElement('span')
    name.className = 'sigil-media-batch-name'
    name.textContent = file.name
    name.title = file.name
    const status = doc.createElement('span')
    status.className = 'sigil-media-batch-state'
    details.append(name, status)
    const action = doc.createElement('button')
    action.type = 'button'
    action.className = 'sigil-btn sigil-media-batch-action'
    const row: UploadRow = { el: entry, name: file.name, file, status, action, state: 'queued' }
    action.addEventListener(
      'click',
      () => {
        if (destroyed) return
        if (row.item) {
          lastPreviewed = row
          opts.onPreview(row.item, action)
        } else if (retryable.has(row)) retryRows([row])
      },
      { signal: events.signal },
    )
    entry.append(details, action)
    counts.queued++
    updateRow(row)
    return row
  }

  async function drain() {
    if (running || destroyed || !assets.upload) return
    running = true
    opts.onBusyChange?.(true)
    try {
      while (!destroyed && next < pending.length) {
        const row = pending[next++]!
        transition(row, 'uploading')
        updateSummary()
        if (destroyed) return
        let item: AssetItem
        try {
          item = await assets.upload(row.file!)
        } catch (error) {
          if (destroyed) return
          const reason = describeUploadError(assets, error)
          if (destroyed) return
          if (reason?.retryable === false) row.file = undefined
          row.error = reason?.message
          transition(row, 'failed')
          updateSummary()
          continue
        }
        if (destroyed) return
        row.file = undefined
        let siblings = uploadedById.get(item.id)
        if (siblings && siblings[0]?.item?.url !== item.url) {
          for (const older of siblings) {
            older.item = undefined
            transition(older, 'replaced')
          }
          siblings = undefined
        }
        row.item = item
        if (siblings) siblings.push(row)
        else uploadedById.set(item.id, [row])
        transition(row, 'done')
        updateSummary()
        if (!destroyed) opts.onUploaded(item)
      }
    } finally {
      running = false
      pending.length = next = 0
      if (!destroyed) opts.onBusyChange?.(false)
    }
  }

  retryFailed.addEventListener(
    'click',
    () => {
      if (retryable.size > 1) retryRows(rows.filter((row) => retryable.has(row)))
    },
    { signal: events.signal },
  )
  stop.addEventListener(
    'click',
    () => {
      for (let i = next; i < pending.length; i++) {
        const row = pending[i]!
        row.file = undefined
        transition(row, 'stopped')
      }
      pending.length = next = 0
      updateSummary()
    },
    { signal: events.signal },
  )

  function refreshLocale() {
    title.textContent = t('title')
    stop.textContent = t('stop')
    notice.textContent = t('closeNotice')
    updateSummary()
    for (const row of rows) updateRow(row)
  }
  refreshLocale()
  return {
    el,
    add(files: readonly File[]) {
      if (destroyed || !files.length || !assets.upload) return
      const fragment = doc.createDocumentFragment()
      for (const file of files) {
        const row = createRow(file)
        rows.push(row)
        pending.push(row)
        fragment.append(row.el)
      }
      list.append(fragment)
      el.hidden = false
      updateSummary()
      void drain()
    },
    busy: () => running && !destroyed,
    hasWaiting: () => !destroyed && counts.queued > 0,
    focusSummary: () => summary.focus(),
    previewEntries: () =>
      rows.flatMap((row) => (row.item ? [{ item: row.item, trigger: row.action }] : [])),
    focusPreview(item: AssetItem) {
      const siblings = uploadedById.get(item.id)
      const row =
        lastPreviewed?.item === item
          ? lastPreviewed
          : (siblings?.find((entry) => entry.item === item) ?? siblings?.[0])
      if (!row || row.item?.url !== item.url || row.action.closest('[hidden]')) return false
      row.action.focus()
      return doc.activeElement === row.action
    },
    refreshLocale,
    destroy() {
      destroyed = true
      events.abort()
      for (const row of rows) {
        row.file = undefined
        row.item = undefined
      }
      lastPreviewed = undefined
      rows.length = pending.length = 0
      retryable.clear()
      uploadedById.clear()
      el.remove()
      list.replaceChildren()
    },
  }
}
