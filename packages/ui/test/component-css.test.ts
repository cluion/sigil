import type { ComponentNode } from '@cluion/sigil-core'
import { describe, expect, it, vi } from 'vitest'
import {
  componentCssSelector,
  writeDeviceDeclarations,
  writeResponsiveComponentCss,
} from '../src/component-css.js'

describe('component CSS export', () => {
  it('uses an existing ID or class, with escaping supplied by the browser', () => {
    const escape = vi.fn((name: string) => name.replace(':', '\\:'))
    const node: ComponentNode = {
      id: 'card',
      type: 'section',
      className: 'card wide',
      attributes: { ID: 'card:promo' },
    }
    expect(componentCssSelector(node, escape)).toBe('#card\\:promo')
    expect(componentCssSelector({ ...node, attributes: undefined }, escape)).toBe('.card')
    expect(componentCssSelector({ id: 'card', type: 'section' }, escape)).toBe('.component')
  })

  it('copies one device layer in authored order and reports malformed declarations', () => {
    const node: ComponentNode = {
      id: 'card',
      type: 'section',
      style: { color: 'red' },
      responsiveStyles: {
        mobile: {
          padding: '12px',
          'padding-bottom': '3px',
          'font-family': '"Print; Serif", serif',
          width: '10px; height: 24px',
        },
      },
    }
    expect(writeDeviceDeclarations(node, 'mobile')).toEqual({
      text: 'padding: 12px;\npadding-bottom: 3px;\nfont-family: "Print; Serif", serif;',
      skipped: ['width'],
    })
  })

  it('exports effective declarations to disjoint width ranges and keeps base-only output concise', () => {
    const node: ComponentNode = {
      id: 'card',
      type: 'section',
      style: { color: '#56218d !important', padding: '20px' },
      responsiveStyles: { tablet: { color: '#126044' }, mobile: { 'padding-bottom': '6px' } },
    }
    expect(writeResponsiveComponentCss(node, '.card')).toEqual({
      text: [
        '@media (width > 768px) {\n  .card {\n    color: #56218d !important;\n    padding: 20px;\n  }\n}',
        '@media (480px < width <= 768px) {\n  .card {\n    padding: 20px;\n    color: #126044;\n  }\n}',
        '@media (width <= 480px) {\n  .card {\n    padding: 20px;\n    color: #126044;\n    padding-bottom: 6px;\n  }\n}',
      ].join('\n\n'),
      skipped: [],
    })
    expect(
      writeResponsiveComponentCss({ ...node, responsiveStyles: undefined }, '.card').text,
    ).toBe('.card {\n  color: #56218d !important;\n  padding: 20px;\n}')
  })
})
