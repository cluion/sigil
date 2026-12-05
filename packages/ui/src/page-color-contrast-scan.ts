import type { ComponentNode } from '@cluion/sigil-core'
import type { ContrastRow } from './page-color-contrast-panel.js'
import { visitStyleComponents, type StyleTreeOptions } from './style-transfer-targets.js'
import { createTextContrastReader, type TextContrastMeasurement } from './text-contrast.js'

interface ScanOptions extends Omit<StyleTreeOptions, 'root'> {
  root: ComponentNode
  frame: HTMLIFrameElement
  selected: ReadonlySet<string>
  showingAfter: boolean
  setAfter(value: boolean): void
  signal: AbortSignal
  onProgress(checked: number, total?: number): void
  locations: WeakMap<ContrastRow, Text>
}

interface Candidate {
  text: Text
  targetId: string
  path: string
  before?: TextContrastMeasurement
}

function textRegion(text: Text, paths: ReadonlyMap<string, string>, selected: ReadonlySet<string>) {
  let path: string | undefined
  for (let el = text.parentElement; el; el = el.parentElement) {
    if (
      ['style', 'script', 'noscript', 'template', 'title', 'textarea', 'option'].includes(
        el.localName,
      )
    )
      return
    const id = el.getAttribute('data-sigil-id')
    if (!id) continue
    path ??= paths.get(id)
    if (selected.has(id) && path) return { text, path, targetId: id }
  }
}

function samePaint(before: TextContrastMeasurement, after: TextContrastMeasurement) {
  if (before.kind === 'hidden' && after.kind === 'hidden') return true
  return (
    before.kind === 'measured' &&
    after.kind === 'measured' &&
    before.paintKey !== undefined &&
    before.paintKey === after.paintKey &&
    before.threshold === after.threshold
  )
}

/** Both readings use the same rendered text nodes and viewport. Only the isolated draft styles change. */
export async function scanPageColorContrast(opts: ScanOptions): Promise<ContrastRow[]> {
  const { signal, frame, onProgress } = opts
  const doc = frame.contentDocument
  if (
    !doc?.body.firstElementChild ||
    doc.body.firstElementChild.getAttribute('data-sigil-id') !== opts.root.id
  )
    throw new Error('Color preview is unavailable')
  const host = frame.ownerDocument.defaultView!
  let tasks: MessageChannel | undefined
  let deadline = 0
  async function yieldTask() {
    signal.throwIfAborted()
    await new Promise<void>((resolve) => {
      if (!tasks) host.setTimeout(resolve, 0)
      else {
        tasks.port1.onmessage = () => resolve()
        tasks.port2.postMessage(null)
      }
    })
    signal.throwIfAborted()
    deadline = performance.now() + 8
  }

  await yieldTask()
  const paths = new Map<string, string>()
  visitStyleComponents(
    opts.root,
    { i18n: opts.i18n, richText: opts.richText, registry: opts.registry },
    (node, _name, path) => paths.set(node.id, path),
  )
  const walker = doc.createTreeWalker(doc.body.firstElementChild, 4 /* SHOW_TEXT */)
  const candidates: Candidate[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.trim()) {
      const candidate = textRegion(node as Text, paths, opts.selected)
      if (candidate) candidates.push(candidate)
    }
    if (performance.now() >= deadline) await yieldTask()
  }
  const rows: ContrastRow[] = []
  if (!candidates.length) return rows
  function showState(after: boolean) {
    opts.setAfter(after)
    // Measure the settled colors of this snapshot even when authored CSS transitions are slow.
    for (const animation of doc!.getAnimations?.() ?? []) {
      if ('transitionProperty' in animation) animation.finish()
    }
  }
  let changed = false
  function restore() {
    if (!changed) return
    changed = false
    showState(opts.showingAfter)
  }
  signal.addEventListener('abort', restore, { once: true })
  try {
    // Ordinary tasks leave room for rendering without nested timer delays.
    if (typeof MessageChannel !== 'undefined') tasks = new MessageChannel()
    let checked = 0
    for (const after of [false, true]) {
      signal.throwIfAborted()
      changed = true
      showState(after)
      const reader = createTextContrastReader(doc)
      while (!reader.prepare(32)) {
        if (performance.now() >= deadline) await yieldTask()
      }
      for (const candidate of candidates) {
        const measurement = reader.measure(candidate.text)
        if (!after) candidate.before = measurement
        else if (candidate.before && !samePaint(candidate.before, measurement)) {
          const row: ContrastRow = {
            id: String(rows.length),
            targetId: candidate.targetId,
            path: candidate.path,
            excerpt: candidate.text.data.trim().replace(/\s+/gu, ' '),
            before: candidate.before,
            after: measurement,
          }
          opts.locations.set(row, candidate.text)
          rows.push(row)
        }
        checked++
        if (performance.now() >= deadline) {
          onProgress(checked, candidates.length * 2)
          await yieldTask()
        }
      }
    }
    onProgress(checked, checked)
    signal.throwIfAborted()
    return rows
  } finally {
    tasks?.port1.close()
    tasks?.port2.close()
    signal.removeEventListener('abort', restore)
    restore()
  }
}
