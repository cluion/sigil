import type { SigilDoc } from './types.js'
import { DEVICES } from './device-visibility.js'
import { assertContentsSource } from './contents-source.js'

export const SCHEMA_VERSION = 1

// 每次 migration 升一版
const migrations: Record<number, (doc: Record<string, unknown>) => Record<string, unknown>> = {}

function checkNodeOptions(root: unknown): void {
  const pending: unknown[] = [root]
  const seen = new WeakSet<object>()
  while (pending.length) {
    const node = pending.pop()
    if (!node || typeof node !== 'object' || seen.has(node)) continue
    seen.add(node)
    if ('contentsSource' in node) {
      if (
        !('tagName' in node) ||
        typeof node.tagName !== 'string' ||
        node.tagName.toLowerCase() !== 'a'
      )
        throw new TypeError('contentsSource requires an anchor element')
      assertContentsSource(node.contentsSource)
    }
    if ('hiddenOn' in node) {
      const devices = node.hiddenOn
      if (
        !Array.isArray(devices) ||
        devices.length > DEVICES.length ||
        DEVICES.filter((device) => devices.includes(device)).length !== devices.length
      )
        throw new TypeError('hiddenOn must contain distinct desktop, tablet or mobile devices')
    }
    if ('children' in node && Array.isArray(node.children))
      for (const child of node.children) pending.push(child)
  }
}

/**
 * 把任意版本 doc 遷移到最新版
 *
 * 版號過新則丟錯，不靜默誤解
 */
export function migrate(doc: unknown): SigilDoc {
  const d = doc as { version?: number }
  if (typeof d.version !== 'number') {
    throw new Error('SigilDoc 缺 version 欄位')
  }
  if (d.version > SCHEMA_VERSION) {
    throw new Error(`不支援的 schema version ${d.version}（最大 ${SCHEMA_VERSION}）`)
  }
  let cur: Record<string, unknown> = d as Record<string, unknown>
  while ((cur.version as number) < SCHEMA_VERSION) {
    const step = migrations[cur.version as number]
    if (!step) throw new Error(`缺少從 version ${String(cur.version)} 的 migration`)
    cur = step(cur)
  }
  checkNodeOptions(cur.root)
  return cur as unknown as SigilDoc
}
