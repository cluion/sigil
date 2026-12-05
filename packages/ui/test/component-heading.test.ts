import { describe, expect, it } from 'vitest'
import { createEngine } from '@cluion/sigil-core'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

describe.each([
  { name: 'Studio', mount: createInspector, suffix: '' },
  { name: 'SDK', mount: createPropsPanel, suffix: '（signup）' },
])('$name 選取名稱', ({ mount, suffix }) => {
  it('完成組字後更新連結名稱並保留游標，可清除自訂名稱再復原', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [{ id: 'signup', type: 'text', tagName: 'a', content: '前往報名' }],
        },
      },
    })
    const box = document.body.appendChild(document.createElement('div'))
    const panel = mount(engine, box)
    try {
      engine.select('signup')
      const title = box.querySelector('h3')!
      const input = box.querySelector<HTMLInputElement>('.sigil-text-content')!
      expect(title.textContent).toBe('前往報名' + suffix)
      expect(engine.canUndo()).toBe(false)
      input.focus()
      input.dispatchEvent(new CompositionEvent('compositionstart'))
      input.value = '預約工作坊'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      expect(title.textContent).toBe('前往報名' + suffix)
      input.setSelectionRange(2, 2)
      input.dispatchEvent(new CompositionEvent('compositionend'))
      expect(title.textContent).toBe('預約工作坊' + suffix)
      expect(document.activeElement).toBe(input)
      expect(input.selectionStart).toBe(2)
      expect(box.querySelector('h3')).toBe(title)
      engine.update('signup', { attributes: { 'aria-label': '工作坊報名表' } })
      expect(title.textContent).toBe('工作坊報名表' + suffix)
      engine.update('signup', { name: '主要行動' })
      expect(title.textContent).toBe('主要行動' + suffix)
      engine.update('signup', { name: '', removeAttributes: ['aria-label'] })
      expect(title.textContent).toBe('預約工作坊' + suffix)
      engine.undo()
      expect(box.querySelector('h3')?.textContent).toBe('主要行動' + suffix)
      expect(engine.getSelection()).toBe('signup')
    } finally {
      panel.destroy()
      engine.destroy()
      box.remove()
    }
  })

  it('跟隨連結內的文字與替代文字，移入及移出子元件時保持欄位可用', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            {
              id: 'signup',
              type: 'text',
              tagName: 'a',
              attributes: { href: '/register' },
              children: [{ id: 'text', type: 'text', tagName: 'span', content: '上午場' }],
            },
            {
              id: 'outside',
              type: 'section',
              children: [{ id: 'photo', type: 'image', attributes: { alt: '報名圖示' } }],
            },
          ],
        },
      },
    })
    const box = document.body.appendChild(document.createElement('div'))
    const panel = mount(engine, box)
    try {
      engine.select('signup')
      const title = box.querySelector('h3')!
      const input = box.querySelector<HTMLInputElement>('.sigil-text-content')!
      input.focus()
      expect(title.textContent).toContain('上午場')
      engine.update('text', { content: '下午場' })
      expect(title.textContent).toContain('下午場')
      engine.move('photo', 'signup')
      expect(title.textContent).toContain('報名圖示')
      engine.update('photo', { attributes: { alt: '花藝課' } })
      expect(title.textContent).toContain('花藝課')
      engine.move('photo', 'outside')
      expect(title.textContent).toBe('下午場' + suffix)
      expect(document.activeElement).toBe(input)
      expect(box.querySelector('h3')).toBe(title)
    } finally {
      panel.destroy()
      engine.destroy()
      box.remove()
    }
  })
})
