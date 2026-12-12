import type { SigilApp } from '@cluion/sigil-app'
import { isRecord } from '../../examples/laravel/resources/js/document-validation'
import { encodeDraft, encodePlainDraft } from './photo-draft'

export function createLocalDraftRecovery(draftKey: string) {
  const key = 'sigil-demo-activity-recovery-v1:' + draftKey
  let lastRecord: string | null = null
  function checkRecord() {
    if (sessionStorage.getItem(key) !== lastRecord)
      throw new Error('Activity recovery record changed')
  }
  return {
    read() {
      const raw = sessionStorage.getItem(key)
      lastRecord = raw
      if (raw === null) return
      const record: unknown = JSON.parse(raw)
      if (
        !isRecord(record) ||
        (record.base !== null && typeof record.base !== 'string') ||
        typeof record.working !== 'string'
      )
        throw new Error('Invalid activity recovery record')
      return { base: record.base, working: record.working }
    },
    write(base: string | null, working: string) {
      checkRecord()
      const next = JSON.stringify({ base, working })
      sessionStorage.setItem(key, next)
      lastRecord = next
    },
    clear() {
      checkRecord()
      sessionStorage.removeItem(key)
      lastRecord = null
    },
  }
}

export function trackLocalDraftRecovery(
  app: SigilApp,
  recovery: ReturnType<typeof createLocalDraftRecovery>,
  getBase: () => string | null,
  report: (status: 'empty' | 'pending' | 'saved' | 'failed') => void,
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let generation = 0

  async function flush({ commit = false, leaving = false } = {}) {
    let revision = generation
    try {
      const doc = app.isDirty() ? (commit ? app.captureForSave() : app.toJSON()) : undefined
      clearTimeout(timer)
      revision = ++generation
      if (!doc || !app.isDirty()) {
        recovery.clear()
        report('empty')
        return
      }
      if (!leaving) report('pending')
      const base = getBase()
      // Keep the last checkpoint if pagehide would need an IndexedDB photo lookup.
      const working = leaving ? encodePlainDraft(doc) : await encodeDraft(doc)
      if (working === undefined || revision !== generation || base !== getBase()) return
      if (working === base) {
        recovery.clear()
        report('empty')
      } else {
        recovery.write(base, working)
        report('saved')
      }
    } catch {
      if (revision === generation) report('failed')
    }
  }

  app.engine.subscribe(({ type }) => {
    if (type !== 'patch' && type !== 'tree' && type !== 'metadata' && type !== 'stylesheets') return
    generation++
    clearTimeout(timer)
    report('pending')
    timer = setTimeout(() => void flush(), 400)
  })
  window.addEventListener('pagehide', () => void flush({ commit: true, leaving: true }))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush()
  })

  return { flush }
}
