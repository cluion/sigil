import { describe, it, expect } from 'vitest'
import type { ProjectStore, SigilDoc } from '@cluion/sigil-core'
import { JsonProjectStore } from '../src/index.js'

const sample: SigilDoc = {
  version: 1,
  root: { id: 'r', type: 'section', children: [{ id: 't', type: 'text', content: 'hi' }] },
}

describe('JsonProjectStore', () => {
  it('implements ProjectStore load/save', () => {
    const store: ProjectStore = new JsonProjectStore()
    expect(store.load()).toBeNull()
    store.save(sample)
    expect(store.load()).toEqual(sample)
  })

  it('exportJSON / importJSON 往返', () => {
    const store = new JsonProjectStore()
    const json = store.exportJSON(sample)
    const doc = store.importJSON(json)
    expect(doc.version).toBe(1)
    expect(doc.root.children?.[0]?.content).toBe('hi')
  })

  it('importJSON 壞資料拋錯', () => {
    const store = new JsonProjectStore()
    expect(() => store.importJSON('{}')).toThrow()
  })

  it('preserves nested device settings and rejects invalid imports or saves before replacing the page', () => {
    const store = new JsonProjectStore()
    const root = (hiddenOn: unknown) => ({
      ...sample.root,
      children: [{ id: 'child', type: 'text', hiddenOn }],
    })
    for (const hiddenOn of [[], ['mobile'], ['tablet', 'desktop', 'mobile']]) {
      const doc = { version: 1 as const, root: root(hiddenOn) }
      const parsed = store.importJSON(JSON.stringify(doc))
      expect(parsed).toEqual(doc)
      store.save(parsed)
      expect(store.load()).toBe(parsed)
    }
    const previous = store.load()
    for (const hiddenOn of [
      null,
      'tablet',
      false,
      {},
      ['mobile', 'mobile'],
      ['watch'],
      [1],
      ['tablet', 'desktop', 'mobile', 'mobile'],
    ]) {
      const input = { version: 1, root: root(hiddenOn) }
      expect(() => store.importJSON(JSON.stringify(input))).toThrow(/hiddenOn/)
      expect(() => store.save(input as SigilDoc)).toThrow(/hiddenOn/)
      expect(store.load()).toBe(previous)
    }
  })
})
