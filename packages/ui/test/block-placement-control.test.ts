import { createI18n } from '@cluion/sigil-core'
import { describe, expect, it, vi } from 'vitest'
import { createBlockPlacementControl } from '../src/block-placement-control.js'

describe('block placement control', () => {
  it('keeps the native focused select and its options through locale refresh; only user changes notify the panel', () => {
    const i18n = createI18n({ zh: {}, en: { 'blocks.position': 'Place the block' } }, 'zh')
    const onChange = vi.fn()
    const control = createBlockPlacementControl({ document, i18n, onChange })
    document.body.append(control.el)
    try {
      const positions = ['before', 'after', 'first', 'last'] as const
      control.refresh(positions, 'after')
      const select = control.el.querySelector('select')!
      const options = Array.from(select.options)
      expect(select.labels?.[0]?.htmlFor).toBe(select.id)
      expect(control.el.querySelector('span')!.textContent).toBe('插入位置')
      expect(options.map((x) => x.textContent)).toEqual([
        '同層之前',
        '同層之後',
        '容器內開頭',
        '容器內結尾',
      ])
      expect(select.value).toBe('after')
      select.focus()
      i18n.setLocale('en')
      control.refresh(positions, 'after')
      expect(control.el.querySelector('span')!.textContent).toBe('Place the block')
      expect(select.options[0]).toBe(options[0])
      expect(select.options[3]?.textContent).toBe('Last in container')
      expect(document.activeElement).toBe(select)
      expect(onChange).not.toHaveBeenCalled()
      select.value = 'first'
      select.dispatchEvent(new Event('change', { bubbles: true }))
      expect(onChange).toHaveBeenCalledExactlyOnceWith('first')
      control.refresh(['first', 'last'], 'first')
      expect(document.activeElement).toBe(select)
      expect(select.value).toBe('first')
    } finally {
      control.el.remove()
    }
  })
  it('leaves an invalid previous position unselected and rejects unavailable, detached or inert changes', () => {
    const onChange = vi.fn()
    const control = createBlockPlacementControl({ document, onChange })
    document.body.append(control.el)
    const select = control.el.querySelector('select')!
    try {
      control.refresh(['before', 'after'], 'first')
      expect(select.selectedIndex).toBe(-1)
      const injected = document.createElement('option')
      injected.value = 'last'
      select.append(injected)
      select.value = 'last'
      select.dispatchEvent(new Event('change'))
      expect(onChange).not.toHaveBeenCalled()
      control.refresh([], 'last')
      expect(select.disabled).toBe(true)
      control.refresh(['before', 'after'], 'after')
      control.el.setAttribute('inert', '')
      select.value = 'before'
      select.dispatchEvent(new Event('change'))
      control.el.removeAttribute('inert')
      control.el.remove()
      select.dispatchEvent(new Event('change'))
      expect(onChange).not.toHaveBeenCalled()
    } finally {
      control.el.remove()
    }
  })
})
