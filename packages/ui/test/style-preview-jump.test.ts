import { afterEach, expect, it, vi } from 'vitest'
import { createStylePreviewJump, jumpCaptions } from '../src/style-preview-jump.js'

let dispose: (() => void) | undefined
const mount = document.createElement('div')
afterEach(() => {
  dispose?.()
  mount.replaceChildren()
  mount.remove()
})

function open() {
  const trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  const go = vi.fn()
  const control = createStylePreviewJump(mount, trigger, (key) => jumpCaptions[key][0], go)
  const targets = Array.from({ length: 40 }, (_, index) => ({
    id: String(index),
    path: '首頁 › ' + (index < 20 ? '冬季' : '夏季') + ' › Card ' + (index + 1),
  }))
  dispose = control.destroy
  control.update(targets)
  trigger.click()
  const query = mount.querySelector<HTMLInputElement>('input[type=search]')!
  const results = mount.querySelector<HTMLElement>('.sigil-style-preview-jump-results')!
  function type(text: string) {
    query.value = text
    query.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function key(node: Element, key: string, extras: KeyboardEventInit = {}) {
    node.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extras }),
    )
  }
  return { trigger, go, control, targets, query, results, type, key }
}

it('分批列出元件，可用路徑和全形查詢直接前往原始索引', () => {
  const { trigger, go, query, results, type, key } = open()
  expect(document.activeElement).toBe(query)
  expect(results.children).toHaveLength(12)
  mount.querySelector<HTMLButtonElement>('.sigil-style-preview-jump > button')!.click()
  expect(results.children).toHaveLength(24)
  expect(document.activeElement).toBe(results.children[12])
  type('夏季 ＣＡＲＤ ３９')
  expect(results.children).toHaveLength(1)
  key(query, 'Enter', { isComposing: true })
  expect(go).not.toHaveBeenCalled()
  key(query, 'Enter')
  expect(go).toHaveBeenCalledExactlyOnceWith(38)
  expect(document.activeElement).toBe(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
})

it('鍵盤可從搜尋切到結果、返回或取消，少量目標隱藏入口', () => {
  const { trigger, go, control, targets, query, results, type, key } = open()
  type('不存在')
  expect(results.children).toHaveLength(0)
  expect(mount.querySelector<HTMLElement>('[role=status]')!.hidden).toBe(false)
  type('')
  key(query, 'ArrowDown')
  key(results.children[0]!, 'ArrowDown')
  expect(document.activeElement).toBe(results.children[1])
  control.update(targets)
  expect(document.activeElement).toBe(results.children[1])
  key(results.children[1]!, 'Escape')
  expect(document.activeElement).toBe(trigger)
  expect(go).not.toHaveBeenCalled()
  control.update(targets.slice(0, 6))
  expect(trigger.hidden).toBe(true)
})

it('點搜尋面板內的按鈕時保留結果，在外部按下才關閉', () => {
  const { query, results, trigger } = open()
  const more = mount.querySelector<HTMLButtonElement>('.sigil-style-preview-jump > button')!
  more.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  query.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: mount }))
  more.click()
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  expect(results.children).toHaveLength(24)
  mount.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
})
