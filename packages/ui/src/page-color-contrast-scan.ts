import type { ComponentNode } from '@cluion/sigil-core'
import type { ContrastRow } from './page-color-contrast-panel.js'
import { visitStyleComponents, type StyleTreeOptions } from './style-transfer-targets.js'
import {
  createTextContrastReader,
  isolatedTextContrast,
  type TextContrastMeasurement,
} from './text-contrast.js'

interface ScanOptions extends Omit<StyleTreeOptions, 'root'> {
  root: ComponentNode
  frame: HTMLIFrameElement
  signal: AbortSignal
  onProgress(checked: number, total?: number): void
}

interface ColorChangeScanOptions extends ScanOptions {
  isolated?: boolean
  selected: ReadonlySet<string>
  showingAfter: boolean
  setAfter(value: boolean): void
  locations: WeakMap<ContrastRow, Text>
}

interface Candidate {
  text: Text
  targetId: string
  path: string
  before?: TextContrastMeasurement
}

function textRegion(
  text: Text,
  paths: ReadonlyMap<string, string>,
  selected?: ReadonlySet<string>,
) {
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
    if (path && (selected ? selected.has(id) : paths.has(id))) return { text, path, targetId: id }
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
export function scanPageColorContrast(opts: ColorChangeScanOptions): Promise<ContrastRow[]> {
  return scanTextContrast(opts, opts, opts.isolated)
}

export function scanPageTextContrast(
  opts: ScanOptions & { isolated?: boolean },
): Promise<ContrastRow[]> {
  return scanTextContrast(opts, undefined, opts.isolated)
}

async function scanTextContrast(
  opts: ScanOptions,
  comparison?: ColorChangeScanOptions,
  isolated = false,
): Promise<ContrastRow[]> {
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
      const candidate = textRegion(node as Text, paths, comparison?.selected)
      if (candidate) candidates.push(candidate)
    }
    if (performance.now() >= deadline) await yieldTask()
  }
  const rows: ContrastRow[] = []
  if (!candidates.length) return rows
  function settleTransitions() {
    // Measure the settled colors of the preview even when authored CSS transitions are slow.
    for (const animation of doc!.getAnimations?.() ?? []) {
      if ('transitionProperty' in animation) animation.finish()
    }
  }
  function showState(after: boolean) {
    comparison?.setAfter(after)
    settleTransitions()
  }
  let changed = false
  function restore() {
    if (!changed) return
    changed = false
    if (comparison) showState(comparison.showingAfter)
  }
  signal.addEventListener('abort', restore, { once: true })
  try {
    // Ordinary tasks leave room for rendering without nested timer delays.
    if (typeof MessageChannel !== 'undefined') tasks = new MessageChannel()
    let checked = 0
    const readings = comparison ? [false, true] : [true]
    for (const after of readings) {
      signal.throwIfAborted()
      changed = !!comparison
      if (comparison) showState(after)
      else if (isolated) settleTransitions()
      const reader = createTextContrastReader(doc)
      while (!reader.prepare(32)) {
        if (performance.now() >= deadline) await yieldTask()
      }
      for (const candidate of candidates) {
        let measurement = reader.measure(candidate.text)
        if (isolated) measurement = isolatedTextContrast(candidate.text, measurement)
        if (!after) candidate.before = measurement
        else if (
          comparison
            ? candidate.before && !samePaint(candidate.before, measurement)
            : measurement.kind !== 'hidden'
        ) {
          const row: ContrastRow = {
            id: String(rows.length),
            targetId: candidate.targetId,
            path: candidate.path,
            excerpt: candidate.text.data.trim().replace(/\s+/gu, ' '),
            ...(candidate.before && { before: candidate.before }),
            after: measurement,
          }
          comparison?.locations.set(row, candidate.text)
          rows.push(row)
        }
        checked++
        if (performance.now() >= deadline) {
          onProgress(checked, candidates.length * readings.length)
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
