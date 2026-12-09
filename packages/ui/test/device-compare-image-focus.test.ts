import { createEngine, getEffectiveStyle, type ComponentNode } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { createComparedImageFocusDraft } from '../src/device-compare-image-focus.js'
import { parseImageFocus } from '../src/image-crop-geometry.js'

const image: ComponentNode = {
  id: 'photo',
  type: 'image',
  style: { 'object-position': '30% 50%' },
  responsiveStyles: { mobile: { height: '140px' } },
}

function setup(accepts?: (property: string, value: string) => boolean) {
  const engine = createEngine({
    doc: { version: 1, root: { id: 'page', type: 'section', children: [image] } },
  })
  const initial = engine.getTree()
  let styles: Pick<ComponentNode, 'style' | 'responsiveStyles'> = image
  const draft = createComparedImageFocusDraft({
    engine,
    id: image.id,
    expectedRoot: initial,
    accepts,
    preview(preview) {
      styles = preview ?? image
    },
    onApplied() {},
  })
  const read = (device: 'desktop' | 'mobile') =>
    parseImageFocus(getEffectiveStyle(styles, device)['object-position'])
  return { engine, draft, initial, read }
}

describe('compared image focus draft', () => {
  it('shares inherited focus in the preview and saves distinct edits in one history entry', () => {
    const { engine, draft, initial, read } = setup()
    expect(draft.stage('desktop', { x: 30, y: 0 }, () => read('desktop'))).toBe('ok')
    expect(read('mobile')).toEqual({ x: 30, y: 0 })
    expect(draft.stage('mobile', { x: 75, y: 0 }, () => read('mobile'))).toBe('ok')
    expect(draft.stage('mobile', { x: 30, y: 0 }, () => read('mobile'))).toBe('ok')
    expect(draft.stage('mobile', { x: 60, y: 0 }, () => read('mobile'))).toBe('ok')
    expect(engine.getTree()).toBe(initial)
    expect(draft.apply()).toBe('ok')
    expect(engine.getTree().children?.[0]).toMatchObject({
      style: { 'object-position': '30% 0%' },
      responsiveStyles: { mobile: { height: '140px', 'object-position': '60% 0%' } },
    })
    expect(draft.hasChanges()).toBe(false)
    engine.undo()
    expect(engine.getTree()).toBe(initial)
  })

  it('keeps the previous preview when a value is rejected or an authored rule overrides it', () => {
    const { draft, read } = setup((_property, value) => value !== '15% 50%')
    expect(draft.stage('desktop', { x: 15, y: 50 }, () => read('desktop'))).toBe('rejected')
    expect(draft.stage('desktop', { x: 65, y: 50 }, () => ({ x: 30, y: 50 }))).toBe('overridden')
    expect(draft.hasChanges()).toBe(false)
    expect(read('desktop')).toEqual({ x: 30, y: 50 })
  })

  it('compares both versions without editing the document or losing the pending changes', () => {
    const { engine, draft, initial, read } = setup()
    expect(draft.stage('desktop', { x: 30, y: 0 }, () => read('desktop'))).toBe('ok')
    expect(draft.stage('mobile', { x: 75, y: 0 }, () => read('mobile'))).toBe('ok')
    draft.showOriginal(true)
    expect(draft.showingOriginal()).toBe(true)
    expect(read('desktop')).toEqual({ x: 30, y: 50 })
    expect(read('mobile')).toEqual({ x: 30, y: 50 })
    expect(draft.hasChanges()).toBe(true)
    expect(draft.apply()).toBe('rejected')
    expect(engine.getTree()).toBe(initial)
    draft.showOriginal(false)
    expect(read('desktop')).toEqual({ x: 30, y: 0 })
    expect(read('mobile')).toEqual({ x: 75, y: 0 })
    expect(draft.apply()).toBe('ok')
    expect(draft.stage('mobile', { x: 90, y: 0 }, () => read('mobile'))).toBe('ok')
    draft.showOriginal(true)
    expect(read('mobile')).toEqual({ x: 75, y: 0 })
    draft.reset()
    expect(draft.showingOriginal()).toBe(false)
    expect(draft.hasChanges()).toBe(false)
    expect(read('mobile')).toEqual({ x: 75, y: 0 })
    engine.undo()
    expect(engine.getTree()).toBe(initial)
  })

  it('rejects stale edits and leaves the current document intact while discarding the trial', () => {
    const { engine, draft, read } = setup()
    expect(draft.stage('desktop', { x: 80, y: 50 }, () => read('desktop'))).toBe('ok')
    engine.update(image.id, { locked: true })
    const locked = engine.getTree()
    expect(draft.apply()).toBe('stale')
    draft.reset()
    expect(engine.getTree()).toBe(locked)
    expect(draft.hasChanges()).toBe(false)
    expect(read('desktop')).toEqual({ x: 30, y: 50 })
  })
})
