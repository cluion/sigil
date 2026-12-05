import { expect, it, vi } from 'vitest'
import { createStylePreviewMarker } from '../src/style-preview-marker.js'

it('依詞語跨行的實際片段繪製，縮放與裁切後可回到元件標框', () => {
  const stage = document.createElement('div')
  const frame = document.createElement('iframe')
  document.body.append(stage, frame)
  const marker = createStylePreviewMarker(stage, () => 0.5)
  try {
    const doc = frame.contentDocument!
    const port = doc.createElement('div')
    port.style.overflowY = 'hidden'
    const target = doc.createElement('span')
    target.textContent = '末行與下一行'
    port.append(target)
    doc.body.append(port)
    Object.defineProperty(port, 'clientHeight', { value: 40 })
    vi.spyOn(port, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 10, 100, 40))
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 12, 100, 28))
    const range = doc.createRange()
    range.selectNodeContents(target.firstChild!)
    Object.defineProperty(range, 'getClientRects', {
      value: () => [
        new DOMRect(60, 5, 20, 15),
        new DOMRect(0, 30, 30, 10),
        new DOMRect(0, 60, 40, 10),
      ],
    })
    marker.show(target, { range, highlightMatch: true })
    const parts = [...stage.querySelectorAll<HTMLElement>('[data-sigil-style-preview-fragment]')]
    expect(parts.map((part) => [part.style.left, part.style.width])).toEqual([
      ['27px', '16px'],
      ['-3px', '21px'],
    ])
    expect(parts[0]!.style.clipPath).toBe('inset(5.5px 0px 0px 0px)')
    marker.show(target)
    expect(stage.querySelectorAll('[data-sigil-style-preview-fragment]')).toHaveLength(0)
    expect(stage.children).toHaveLength(1)
    expect(target).toBe(doc.querySelector('[data-sigil-style-preview-target]'))
    marker.show()
    expect(stage.children).toHaveLength(0)
    expect(target.hasAttribute('data-sigil-style-preview-target')).toBe(false)
  } finally {
    marker.destroy()
    stage.remove()
    frame.remove()
  }
})
