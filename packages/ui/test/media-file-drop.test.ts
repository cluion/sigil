import { afterEach, expect, it, vi } from 'vitest'
import { bindFileDrop } from '../src/file-drop.js'

const unmount: Array<() => void> = []
afterEach(() => {
  for (const close of unmount.splice(0)) close()
})

function setup() {
  const target = document.createElement('section')
  const child = target.appendChild(document.createElement('button'))
  document.body.append(target)
  const controller = new AbortController()
  const enabled = vi.fn(() => true)
  const busy = vi.fn(() => false)
  const onFiles = vi.fn()
  bindFileDrop(target, {
    enabled,
    busy,
    onFiles,
    signal: controller.signal,
    dragAttribute: 'data-media-file-drag',
  })
  unmount.push(() => {
    controller.abort()
    target.remove()
  })
  return { target, child, enabled, busy, onFiles, controller }
}

function drag(
  element: Element,
  kind: string,
  types = ['Files'],
  files: File[] = [],
  relatedTarget?: Element,
) {
  const event = new Event(kind, { bubbles: true, cancelable: true })
  Object.defineProperties(event, {
    dataTransfer: { value: { types, files, dropEffect: 'none' } },
    relatedTarget: { value: relatedTarget ?? null },
  })
  element.dispatchEvent(event)
  return event
}

it('dragging over nested elements keeps the drop target visible and delivers files in order', () => {
  const { target, child, onFiles } = setup()
  expect(drag(target, 'dragenter').defaultPrevented).toBe(true)
  drag(child, 'dragenter')
  drag(target, 'dragleave', [], [], child)
  expect(target.hasAttribute('data-media-file-drag')).toBe(true)
  expect(drag(child, 'dragover').defaultPrevented).toBe(true)
  const files = [new File(['a'], 'proof.jpg'), new File(['b'], 'proof.jpg')]
  expect(drag(child, 'drop', ['Files'], files).defaultPrevented).toBe(true)
  expect(onFiles).toHaveBeenCalledExactlyOnceWith(files)
  expect(target.hasAttribute('data-media-file-drag')).toBe(false)
  drag(child, 'dragenter')
  drag(child, 'dragleave', [], [], document.body)
  expect(target.hasAttribute('data-media-file-drag')).toBe(false)
})

it('leaves text, links and in-document drags alone, and stops accepting files when unavailable', () => {
  const { target, child, enabled, onFiles, controller } = setup()
  const file = new File(['photo'], 'workshop.jpg')
  expect(drag(child, 'dragover', ['text/uri-list']).defaultPrevented).toBe(false)
  expect(drag(child, 'drop', ['text/plain']).defaultPrevented).toBe(false)
  drag(document.body, 'dragstart')
  expect(drag(target, 'drop', ['Files'], [file]).defaultPrevented).toBe(false)
  drag(document.body, 'dragend')
  drag(target, 'dragenter')
  enabled.mockReturnValue(false)
  drag(target, 'drop', ['Files'], [file])
  expect(target.hasAttribute('data-media-file-drag')).toBe(false)
  enabled.mockReturnValue(true)
  target.hidden = true
  drag(target, 'drop', ['Files'], [file])
  target.hidden = false
  drag(target, 'dragover')
  expect(target.hasAttribute('data-media-file-drag')).toBe(true)
  controller.abort()
  expect(target.hasAttribute('data-media-file-drag')).toBe(false)
  drag(target, 'drop', ['Files'], [file])
  expect(onFiles).not.toHaveBeenCalled()
})

it('blocks browser file navigation while a single upload is busy without adding new files', () => {
  const { target, busy, onFiles } = setup()
  busy.mockReturnValue(true)
  const file = new File(['photo'], 'proof.jpg')
  const over = drag(target, 'dragover') as DragEvent
  expect(over.defaultPrevented).toBe(true)
  expect(over.dataTransfer?.dropEffect).toBe('none')
  expect(target.hasAttribute('data-media-file-drag')).toBe(false)
  expect(drag(target, 'drop', ['Files'], [file]).defaultPrevented).toBe(true)
  expect(onFiles).not.toHaveBeenCalled()
  busy.mockReturnValue(false)
  drag(target, 'drop', ['Files'], [file])
  expect(onFiles).toHaveBeenCalledExactlyOnceWith([file])
})
