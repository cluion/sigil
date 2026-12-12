import { afterEach, expect, it } from 'vitest'
import {
  createViewportSizeShortcuts,
  MAX_VIEWPORT_SIZE_SHORTCUTS,
} from '../src/viewport-size-shortcuts.js'

const scope = 'viewport-size-test'
const prefix = `sigil:viewport-size:${JSON.stringify(scope)}:`
const short = { width: 390, height: 667 }
const tall = { width: 390, height: 844 }

afterEach(() => {
  for (const id of ['390x667', '390x844', '0390x844', '390x7681'])
    window.localStorage.removeItem(prefix + id)
})

it('keeps sizes with the same width independent and checks stale renames and removals', () => {
  const first = createViewportSizeShortcuts(window, scope)
  const other = createViewportSizeShortcuts(window, scope)
  window.localStorage.setItem(prefix + '0390x844', 'Malformed width')
  window.localStorage.setItem(prefix + '390x7681', 'Malformed height')
  expect(first.add(short, ' Short phone ')).toEqual({ status: 'saved', persisted: true })
  expect(other.add(tall, '')).toEqual({ status: 'saved', persisted: true })
  expect(first.add(tall, 'Duplicate')).toEqual({ status: 'duplicate' })
  expect(first.list()).toEqual([
    { ...short, name: 'Short phone' },
    { ...tall, name: '' },
  ])
  const [prior] = other.list()
  expect(first.rename(prior!, 'Compact screen')).toEqual({ status: 'saved', persisted: true })
  expect(other.rename(prior!, 'Stale name')).toEqual({ status: 'changed' })
  expect(other.remove(prior!)).toEqual({ status: 'changed' })
  expect(other.remove({ ...short, name: 'Compact screen' })).toEqual({
    status: 'saved',
    persisted: true,
  })
  expect(first.list()).toEqual([{ ...tall, name: '' }])
  expect(createViewportSizeShortcuts(window, 'another-workspace').list()).toEqual([])
})

it('keeps blocked changes local and validates the dimensions, names and size limit', () => {
  const storage: Storage = {
    length: 0,
    key: () => null,
    getItem: () => null,
    setItem() {
      throw new DOMException('Storage blocked', 'QuotaExceededError')
    },
    removeItem() {
      throw new DOMException('Storage blocked', 'QuotaExceededError')
    },
    clear() {},
  }
  const store = createViewportSizeShortcuts({ localStorage: storage }, scope)
  expect(store.add({ width: 390, height: 0 }, '')).toEqual({ status: 'invalid' })
  expect(store.add(short, 'a\nb')).toEqual({ status: 'invalid' })
  for (let height = 1; height <= MAX_VIEWPORT_SIZE_SHORTCUTS; height++)
    expect(store.add({ width: 390, height }, '')).toEqual({ status: 'saved', persisted: false })
  expect(store.add(tall, '')).toEqual({ status: 'limit' })
  expect(store.remove({ width: 390, height: 1, name: '' })).toEqual({
    status: 'saved',
    persisted: false,
  })
  expect(store.add(tall, 'Tall phone')).toEqual({ status: 'saved', persisted: false })
  expect(store.list()).toHaveLength(MAX_VIEWPORT_SIZE_SHORTCUTS)
  expect(createViewportSizeShortcuts(window, scope).list()).toEqual([])
})
