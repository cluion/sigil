import { afterEach, expect, it, vi } from 'vitest'
import { needsFrameReload, transferMayReloadFrames } from '../src/reorder-frames.js'

let host: Element | undefined
afterEach(() => host?.remove())

function mount(frames: readonly number[]) {
  const parent = document.createElement('section')
  Object.defineProperty(parent, 'moveBefore', { value: undefined, configurable: true })
  const children = frames.map((count, index) => {
    const child = document.createElement('article')
    child.dataset.sigilId = 'card-' + index
    for (let i = 0; i < count; i++) {
      const nested = document.createElement('div')
      nested.dataset.sigilId = 'nested-' + index + '-' + i
      nested.append(document.createElement('iframe'))
      child.append(nested)
    }
    parent.append(child)
    return child
  })
  document.body.append(parent)
  host = parent
  return { parent, children }
}

it('detects crossing distinct mounted frame branches while ignoring movement around ordinary siblings', () => {
  const { parent } = mount([0, 2, 0, 0])
  const direct = document.createElement('iframe')
  direct.dataset.sigilId = 'external'
  parent.append(direct)
  expect(needsFrameReload(parent, ['card-1', 'card-3', 'card-2', 'card-0', 'external'])).toBe(false)
  expect(needsFrameReload(parent, ['card-3', 'external', 'card-0', 'card-1', 'card-2'])).toBe(true)
  expect(needsFrameReload(parent, ['external', 'external', 'card-3'])).toBe(false)
})

it('ignores host-owned frames outside identified direct children and frames within the same card', () => {
  const { parent } = mount([0, 2, 0])
  const decoration = document.createElement('iframe')
  const hostOwned = document.createElement('aside')
  const deeper = document.createElement('div')
  deeper.dataset.sigilId = 'third-party'
  deeper.append(decoration)
  hostOwned.append(deeper)
  parent.append(hostOwned)
  expect(needsFrameReload(parent, ['third-party', 'card-2', 'card-1', 'card-0'])).toBe(false)
})

it('uses current DOM membership without reading any embedded document', () => {
  const { parent, children } = mount([1, 0, 0])
  const desired = ['card-2', 'card-0', 'card-1']
  expect(needsFrameReload(parent, desired)).toBe(false)
  const frame = document.createElement('iframe')
  Object.defineProperties(frame, {
    contentDocument: {
      get() {
        throw Error('must not inspect')
      },
    },
    contentWindow: {
      get() {
        throw Error('must not inspect')
      },
    },
  })
  children[2]!.append(frame)
  expect(needsFrameReload(parent, desired)).toBe(true)
  children[2]!.remove()
  expect(needsFrameReload(parent, desired)).toBe(false)
})

it('does not inspect children on a disconnected canvas or a browser with atomic moves', () => {
  const { parent } = mount([1, 1])
  const query = vi.spyOn(parent, 'querySelectorAll')
  Object.defineProperty(parent, 'moveBefore', { value: () => {}, configurable: true })
  expect(needsFrameReload(parent, ['card-1', 'card-0'])).toBe(false)
  Object.defineProperty(parent, 'moveBefore', { value: undefined })
  parent.remove()
  expect(needsFrameReload(parent, ['card-1', 'card-0'])).toBe(false)
  expect(query).not.toHaveBeenCalled()
})

it('only warns for a grouped same-parent move if the requested order crosses mounted frame branches', () => {
  const { parent, children } = mount([1, 0, 1, 0])
  parent.setAttribute('data-sigil-id', 'row')
  const selected = [children[0]!.dataset.sigilId!, children[1]!.dataset.sigilId!]
  const remaining = children.slice(2).map((el) => ({ id: el.dataset.sigilId! }))
  expect(transferMayReloadFrames(document, 'row', 'row', selected, remaining, 0)).toBe(false)
  expect(transferMayReloadFrames(document, 'row', 'row', selected, remaining, 1)).toBe(true)
  children[2]!.replaceChildren()
  expect(transferMayReloadFrames(document, 'row', 'row', selected, remaining, 1)).toBe(false)
})
