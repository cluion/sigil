import { createEngine, getEffectiveStyle, type ComponentNode } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { createComparedStyleDeclarationsTrial } from '../src/device-compare-style-trial.js'

const card: ComponentNode = {
  id: 'card',
  type: 'section',
  style: { width: '200px', height: '120px' },
  responsiveStyles: { mobile: { width: '80%', padding: '12px' } },
}

function setup(accepts?: (property: string, value: string) => boolean) {
  const engine = createEngine({
    doc: { version: 1, root: { id: 'root', type: 'section', children: [card] } },
  })
  const initial = engine.getTree()
  let preview: Pick<ComponentNode, 'style' | 'responsiveStyles'> = card
  const trial = createComparedStyleDeclarationsTrial({
    engine,
    id: 'card',
    expectedRoot: initial,
    accepts,
    supports: () => true,
    preview(styles) {
      preview = styles ?? card
    },
    onApplied() {},
  })
  return { engine, initial, trial, preview: () => preview }
}

describe('compared style declarations trial', () => {
  it('previews several device declarations and saves them in one undo entry', () => {
    const { engine, initial, trial, preview } = setup()
    expect(trial.stage('desktop', 'width', '300px')).toBe('ok')
    expect(trial.stage('mobile', 'height', '90px')).toBe('ok')
    expect(trial.stage('mobile', 'width', '50%')).toBe('ok')
    expect(getEffectiveStyle(preview(), 'tablet')).toEqual({ width: '300px', height: '120px' })
    expect(getEffectiveStyle(preview(), 'mobile')).toEqual({
      width: '50%',
      height: '90px',
      padding: '12px',
    })
    expect(engine.getTree()).toBe(initial)
    trial.showOriginal(true)
    expect(trial.valueFor('mobile', 'width')).toBe('80%')
    expect(trial.apply()).toBe('rejected')
    trial.showOriginal(false)
    expect(trial.apply()).toBe('ok')
    expect(engine.getTree().children?.[0]).toMatchObject({
      style: { width: '300px', height: '120px' },
      responsiveStyles: { mobile: { width: '50%', height: '90px', padding: '12px' } },
    })
    engine.undo()
    expect(engine.getTree()).toBe(initial)
    expect(engine.canUndo()).toBe(false)
  })

  it('reverts a single trial value and rejects a stale or disallowed apply without losing other drafts', () => {
    let accept = true
    const { engine, initial, trial } = setup((property) => property !== 'height' || accept)
    expect(trial.stage('mobile', 'width', '70%')).toBe('ok')
    expect(trial.stage('mobile', 'height', '80px')).toBe('ok')
    expect(trial.stage('mobile', 'width', '80%')).toBe('ok')
    expect(trial.valueFor('mobile', 'height')).toBe('80px')
    accept = false
    expect(trial.apply()).toBe('rejected')
    expect(engine.getTree()).toBe(initial)
    expect(trial.hasChanges()).toBe(true)
    engine.update('card', { locked: true })
    const latest = engine.getTree()
    expect(trial.apply()).toBe('stale')
    trial.reset()
    expect(engine.getTree()).toBe(latest)
  })

  it('restores the entire previous preview when any copied declaration fails to take effect', () => {
    const width = '50%'
    const { engine, initial, trial, preview } = setup()
    trial.stage('mobile', 'width', width)
    const before = preview()
    const copied = { 'background-color': '#ffffff', 'border-radius': '6px', opacity: '0.8' }
    expect(
      trial.stageDeclarations('mobile', copied, () => {
        expect(getEffectiveStyle(preview(), 'mobile')).toMatchObject({ ...copied, width })
        return false
      }),
    ).toBe('overridden')
    expect(preview()).toEqual(before)
    expect(engine.getTree()).toBe(initial)
    expect(trial.apply()).toBe('ok')
    expect(engine.getTree().children?.[0]?.responsiveStyles?.mobile).toEqual({
      width,
      padding: '12px',
    })
  })

  it('appends transferred spacing after shorthand in both the preview and the saved layer', () => {
    const node = {
      ...card,
      responsiveStyles: {
        mobile: { 'padding-left': '4px', padding: '12px', margin: '-4px' },
      },
    }
    const engine = createEngine({
      doc: { version: 1, root: { id: 'root', type: 'section', children: [node] } },
    })
    const initial = engine.getTree()
    let preview: Pick<ComponentNode, 'style' | 'responsiveStyles'> | undefined
    const trial = createComparedStyleDeclarationsTrial({
      engine,
      id: node.id,
      expectedRoot: initial,
      appendDeclarations: true,
      supports: () => true,
      preview: (styles) => (preview = styles),
      onApplied() {},
    })
    expect(
      trial.stageDeclarations(
        'mobile',
        { 'padding-left': '20px' },
        () => Object.keys(preview?.responsiveStyles?.mobile ?? {}).at(-1) === 'padding-left',
      ),
    ).toBe('ok')
    expect(engine.getTree()).toBe(initial)
    expect(trial.apply()).toBe('ok')
    const saved = engine.getTree().children?.[0]?.responsiveStyles?.mobile
    expect(Object.entries(saved ?? {})).toEqual([
      ['padding', '12px'],
      ['margin', '-4px'],
      ['padding-left', '20px'],
    ])
    engine.undo()
    expect(engine.getTree()).toBe(initial)
  })
})
