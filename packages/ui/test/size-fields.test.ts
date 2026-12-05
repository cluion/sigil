import { createEngine } from '@cluion/sigil-core'
import { describe, expect, it, vi } from 'vitest'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

describe.each(['inspector', 'props'] as const)('%s: size limits', (kind) => {
  it('uses the host validator and preserves the inherited size when clearing an override', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'item',
          type: 'section',
          style: { width: '440px' },
          responsiveStyles: { tablet: { 'max-width': '320px' } },
        },
      },
    })
    engine.select('item')
    const mount = document.createElement('div')
    document.body.append(mount)
    const acceptsStyleDeclaration = vi.fn((_property: string, value: string) => value !== '100%')
    const panel =
      kind === 'inspector'
        ? createInspector(engine, mount, { acceptsStyleDeclaration })
        : createPropsPanel(engine, mount, { acceptsStyleDeclaration })
    try {
      panel.setDevice('mobile')
      mount.querySelector<HTMLButtonElement>('[role="tab"][id$="-style"]')?.click()
      const maximum = mount.querySelector<HTMLInputElement>('[data-style-property="max-width"]')!
      mount.querySelector<HTMLDetailsElement>('.sigil-size-limits')!.open = true
      function draft(value: string) {
        maximum.value = value
        maximum.dispatchEvent(new Event('input', { bubbles: true }))
        maximum.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        )
      }

      expect(maximum.placeholder).toContain('320px')
      draft('100%')
      expect(acceptsStyleDeclaration).toHaveBeenCalledWith('max-width', '100%')
      expect(maximum.getAttribute('aria-invalid')).toBe('true')
      expect(engine.getTree().responsiveStyles?.mobile).toBeUndefined()

      draft('90%')
      expect(maximum.hasAttribute('aria-invalid')).toBe(false)
      expect(engine.getTree().responsiveStyles?.mobile).toEqual({ 'max-width': '90%' })
      mount.querySelector<HTMLButtonElement>('[data-style-reset="max-width"]')!.click()
      expect(maximum.value).toBe('')
      expect(maximum.placeholder).toContain('320px')
      expect(document.activeElement).toBe(maximum)
      expect(engine.getTree().responsiveStyles).toEqual({ tablet: { 'max-width': '320px' } })
      expect(engine.getTree().style).toEqual({ width: '440px' })
    } finally {
      panel.destroy()
      engine.destroy()
      mount.remove()
    }
  })
})
