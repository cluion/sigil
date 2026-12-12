import type { ComponentNode } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { batchLayerSizeChanges, readLayerSizeReference } from '../src/layer-size.js'

describe('layer size reference', () => {
  it('preserves supported units and reads sizes inherited by the current device', () => {
    const node: ComponentNode = {
      id: 'card',
      type: 'section',
      style: { width: '64%', 'max-width': 'none', 'min-height': '84px' },
      responsiveStyles: { tablet: { 'max-width': '18rem' }, mobile: { width: '52%' } },
    }
    expect(readLayerSizeReference(node, 'desktop')).toEqual({
      width: '64%',
      'max-width': 'none',
      'min-height': '84px',
    })
    expect(readLayerSizeReference(node, 'mobile')).toEqual({
      width: '52%',
      'max-width': '18rem',
      'min-height': '84px',
    })
  })

  it('does not copy unavailable, overridden, or unsupported values', () => {
    const node: ComponentNode = {
      id: 'card',
      type: 'section',
      style: { width: '200px', 'min-height': '100px', all: 'revert', 'max-width': 'none' },
      responsiveStyles: {
        tablet: { width: '25rem', 'min-height': 'calc(2rem + 20px)' },
        mobile: { 'inline-size': '150px !important', width: '52%' },
      },
    }
    expect(readLayerSizeReference(node, 'desktop')).toEqual({ 'max-width': 'none' })
    expect(readLayerSizeReference(node, 'tablet')).toEqual({ width: '25rem', 'max-width': 'none' })
    expect(readLayerSizeReference(node, 'mobile')).toEqual({ 'max-width': 'none' })
  })

  it('passes only selected values through the existing guard for other sizing declarations', () => {
    const reference: ComponentNode = {
      id: 'reference',
      type: 'section',
      style: { width: '63%', 'min-height': '2rem' },
    }
    const normal: ComponentNode = {
      id: 'normal',
      type: 'section',
      style: { width: '36%', 'min-height': '3rem' },
    }
    const logical: ComponentNode = {
      ...normal,
      id: 'logical',
      responsiveStyles: { mobile: { 'inline-size': '150px' } },
    }
    const { width } = readLayerSizeReference(reference, 'mobile')
    expect(batchLayerSizeChanges(normal, 'mobile', { width })).toEqual({ width: '63%' })
    expect(batchLayerSizeChanges(logical, 'mobile', { width })).toBeUndefined()
  })
})
