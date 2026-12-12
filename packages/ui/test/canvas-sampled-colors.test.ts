import { afterEach, describe, expect, it } from 'vitest'
import { canvasSampledColors } from '../src/canvas-sampled-colors.js'

describe('canvas CSS color sampling', () => {
  const host = document.createElement('div')
  afterEach(() => {
    host.replaceChildren()
    host.remove()
  })
  function layer() {
    const card = document.createElement('div')
    const layer = document.createElement('p')
    card.style.backgroundColor = '#e8ffe4'
    card.append(layer)
    host.append(card)
    document.body.append(host)
    return layer
  }
  it('labels the nearest parent fill behind transparent content and keeps solid red', () => {
    const target = layer()
    target.style.color = 'rgb(255, 0, 0)'
    target.style.backgroundColor = 'rgba(200, 99, 23, 0)'
    expect(canvasSampledColors(target)).toEqual([
      { kind: 'text', value: 'rgb(255, 0, 0)' },
      { kind: 'ancestor', value: '#e8ffe4' },
    ])
  })
  it('preserves partial transparency and deduplicates identical borders and text', () => {
    const target = layer()
    target.style.color = '#452508'
    target.style.backgroundColor = 'rgba(100, 20, 0, 0.4)'
    target.style.border = '2px solid #452508'
    target.style.borderBottomColor = '#4533bb'
    expect(canvasSampledColors(target)).toEqual([
      { kind: 'text', value: '#452508' },
      { kind: 'fill', value: 'rgba(100, 20, 0, 0.4)' },
      { kind: 'border', value: '#4533bb' },
    ])
  })
  it('keeps source indices when gradient stops or shadow layers share a color', () => {
    const target = layer()
    target.style.color = '#623948'
    target.style.backgroundImage = 'linear-gradient(90deg, #623948 0%, #019273 100%)'
    target.style.boxShadow = '0 2px #623948, 1px 4px #ffccd9'
    expect(canvasSampledColors(target)).toEqual([
      { kind: 'text', value: '#623948' },
      { kind: 'ancestor', value: '#e8ffe4' },
      { kind: 'stop', value: '#019273', index: 2 },
      { kind: 'shadow', value: '#ffccd9', index: 2 },
    ])
    target.remove()
    expect(canvasSampledColors(target)).toEqual([])
  })
})
