import { describe, expect, it } from 'vitest'
import {
  canUnwrapContainer,
  cloneWithNewIds,
  createEngine,
  createRenderer,
  isHiddenOnDevice,
  sameTemplateSnapshot,
  toHTML,
  type ComponentNode,
  type Patch,
  type ResponsiveDevice,
} from '../src/index.js'

const section: ComponentNode = {
  id: 'section',
  type: 'section',
  style: { display: 'grid !important' },
  responsiveStyles: { tablet: { display: 'flex !important' }, mobile: { display: 'contents' } },
  children: [{ id: 'body', type: 'text', content: 'Body' }],
}

describe('device visibility', () => {
  it('updates matching ancestors and descendants across branches in one reversible edit', () => {
    const child: ComponentNode = { id: 'inner', type: 'text', hiddenOn: ['mobile', 'tablet'] }
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [
        { id: 'outer', type: 'section', hiddenOn: ['mobile'], children: [child] },
        { id: 'other', type: 'section', children: [{ id: 'peer', type: 'text', hidden: true }] },
        {
          id: 'locked',
          type: 'section',
          locked: true,
          children: [{ id: 'locked-child', type: 'text' }],
        },
      ],
    }
    const engine = createEngine({ doc: { version: 1, root } })
    const ids = ['inner', 'peer', 'outer']
    const apply = engine.updateLayersVisibility!
    for (const invalid of ['locked-child', 'missing', 'page', 'inner']) {
      expect(apply(root, [...ids, invalid], { devices: { mobile: true } })).toBe(0)
      expect(engine.getTree()).toBe(root)
    }
    const patches: string[][] = []
    engine.subscribe((event) => {
      if (event.type === 'tree' && event.visibilityChanges)
        patches.push(event.visibilityChanges.patches.map(({ id }) => id))
    })
    engine.select('inner')
    expect(apply(root, ids, { devices: { mobile: true } })).toBe(3)
    const changed = engine.getTree()
    expect(changed.children?.[0]?.hiddenOn).toBeUndefined()
    expect(changed.children?.[0]?.children?.[0]?.hiddenOn).toEqual(['tablet'])
    expect(changed.children?.[1]?.children?.[0]?.hiddenOn).toEqual(['desktop', 'tablet'])
    expect(changed.children?.[2]).toBe(root.children?.[2])
    expect(engine.getSelection()).toBe('inner')
    expect(engine.getHistory().entries).toHaveLength(2)
    expect(apply(root, ids, { hidden: true })).toBe(0)
    engine.undo()
    expect(engine.getTree()).toBe(root)
    engine.redo()
    expect(engine.getTree()).toBe(changed)
    expect(patches).toEqual(Array.from({ length: 3 }, () => ['outer', 'inner', 'peer']))
    engine.destroy()
  })

  it('preserves individual device settings while setting and clearing the overall override', () => {
    const tabletHidden: ComponentNode = { id: 'tablet', type: 'text', hiddenOn: ['tablet'] }
    const mobileHidden: ComponentNode = { id: 'mobile', type: 'text', hiddenOn: ['mobile'] }
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [tabletHidden, mobileHidden, { ...section, locked: true }],
    }
    const engine = createEngine({ doc: { version: 1, root } })
    const apply = engine.updateLayerVisibility!
    const ids = [tabletHidden.id, mobileHidden.id]
    expect(apply(root, 'page', [...ids, section.id], { hidden: true })).toBe(0)
    expect(engine.getTree()).toBe(root)
    expect(apply(root, 'page', ids, { hidden: true })).toBe(2)
    const hidden = engine.getTree()
    expect(hidden.children?.slice(0, 2)).toEqual([
      { ...tabletHidden, hidden: true },
      { ...mobileHidden, hidden: true },
    ])
    expect(apply(hidden, 'page', ids, { hidden: true })).toBe(0)
    expect(apply(root, 'page', ids, { hidden: false })).toBe(0)
    expect(apply(hidden, 'page', ids, { hidden: false, devices: { desktop: false } })).toBe(2)
    const restored = engine.getTree()
    expect(restored.children?.slice(0, 2)).toEqual([
      { ...tabletHidden, hiddenOn: ['desktop', 'tablet'] },
      { ...mobileHidden, hiddenOn: ['desktop', 'mobile'] },
    ])
    expect(restored.children?.[2]).toBe(root.children?.[2])
    expect(engine.getHistory().entries.map((entry) => entry.kind)).toEqual([
      'initial',
      'visibility',
      'visibility',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(hidden)
    engine.undo()
    expect(engine.getTree()).toBe(root)
    engine.redo()
    engine.redo()
    expect(engine.getTree()).toBe(restored)
    engine.destroy()
  })

  it('applies independent device choices to siblings and updates mounted elements through undo and redo', () => {
    const hidden: ComponentNode = { id: 'link', type: 'text', hidden: true }
    const note: ComponentNode = { id: 'note', type: 'text' }
    const root: ComponentNode = { id: 'page', type: 'section', children: [section, note, hidden] }
    const engine = createEngine({ doc: { version: 1, root } })
    const container = document.createElement('div')
    const renderer = createRenderer({ device: 'desktop' })
    renderer.mount(root, container)
    const box = container.querySelector<HTMLElement>('[data-sigil-id="section"]')!
    const link = container.querySelector<HTMLElement>('[data-sigil-id="link"]')!
    let displayed = root
    const stop = engine.subscribe((event) => {
      if (event.type !== 'tree' || !event.visibilityChanges) return
      expect(event.visibilityChanges.from).toBe(displayed)
      expect(event.visibilityChanges.patches.map((patch) => patch.id)).toEqual(['section', 'link'])
      event.visibilityChanges.patches.forEach(renderer.applyPatch)
      displayed = event.tree
    })
    try {
      expect(link.dataset.sigilHidden).toBe('1')
      const ids = ['link', 'section']
      const choices = { desktop: true, mobile: false }
      expect(engine.updateDeviceVisibility!(root, 'page', ids, choices)).toBe(2)
      const updated = engine.getTree()
      expect(updated.children?.[0]?.hiddenOn).toEqual(['mobile'])
      expect(updated.children?.[1]).toBe(note)
      expect(updated.children?.[2]?.hiddenOn).toEqual(['tablet', 'mobile'])
      expect(updated.children?.[2]).not.toHaveProperty('hidden')
      expect(link.dataset.sigilHidden).toBeUndefined()
      expect(box.style.display).toBe('grid')
      renderer.setDevice('tablet')
      expect(box.dataset.sigilHidden).toBeUndefined()
      expect(link.dataset.sigilHidden).toBe('1')
      renderer.setDevice('mobile')
      expect(box.dataset.sigilHidden).toBe('1')
      expect(link.dataset.sigilHidden).toBe('1')
      expect(engine.getHistory().entries).toHaveLength(2)
      expect(engine.getHistory().entries[1]?.kind).toBe('visibility')
      expect(engine.updateDeviceVisibility!(updated, 'page', ids, choices)).toBe(0)
      engine.undo()
      expect(engine.getTree()).toBe(root)
      expect(box.dataset.sigilHidden).toBeUndefined()
      expect(link.dataset.sigilHidden).toBe('1')
      engine.redo()
      expect(engine.getTree()).toBe(updated)
      expect(box.dataset.sigilHidden).toBe('1')
      expect(container.querySelector('[data-sigil-id="section"]')).toBe(box)
      expect(container.querySelector('[data-sigil-id="link"]')).toBe(link)
    } finally {
      stop()
      renderer.destroy()
      engine.destroy()
    }
  })

  it('rejects a locked sibling, locked ancestor, unknown device, and stale root without editing', () => {
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [
        section,
        { id: 'locked', type: 'section', locked: true, children: [{ id: 'inner', type: 'text' }] },
      ],
    }
    const engine = createEngine({ doc: { version: 1, root } })
    const apply = engine.updateDeviceVisibility!
    expect(apply(root, 'page', ['section', 'locked'], { mobile: false })).toBe(0)
    expect(apply(root, 'locked', ['inner'], { mobile: false })).toBe(0)
    const invalidDevices = { watch: true, mobile: false }
    expect(apply(root, 'page', ['section'], invalidDevices)).toBe(0)
    expect(apply(root, 'page', ['section', 'unknown'], { mobile: false })).toBe(0)
    expect(apply({ ...root }, 'page', ['section'], { desktop: false })).toBe(0)
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
  })

  it('preserves independent device choices, factory copies, templates and undo history', () => {
    const engine = createEngine({ doc: { version: 1, root: section } })
    const patches: Patch[] = []
    engine.subscribe((event) => {
      if (event.type === 'patch') patches.push(event.patch)
    })
    const input: ResponsiveDevice[] = ['mobile', 'desktop', 'desktop']
    engine.update(section.id, { hiddenOn: input })
    input.length = 0
    const changed = engine.getTree()
    expect(changed.hiddenOn).toEqual(['desktop', 'mobile'])
    expect(changed.style).toBe(section.style)
    expect(changed.responsiveStyles).toBe(section.responsiveStyles)
    expect(isHiddenOnDevice(changed, 'tablet')).toBe(false)
    expect(isHiddenOnDevice(changed, 'desktop')).toBe(true)
    expect(isHiddenOnDevice({ ...changed, hidden: true }, 'tablet')).toBe(true)
    expect(patches).toEqual([{ type: 'update', id: section.id, hiddenOn: ['desktop', 'mobile'] }])
    engine.update(section.id, { hiddenOn: ['mobile', 'desktop'] })
    expect(engine.getTree()).toBe(changed)
    expect(patches).toHaveLength(1)
    expect(canUnwrapContainer(changed)).toBe(false)
    expect(canUnwrapContainer(section)).toBe(true)
    const copy = cloneWithNewIds(changed)
    expect(copy.id).not.toBe(changed.id)
    expect(copy.hiddenOn).toEqual(changed.hiddenOn)
    expect(copy.hiddenOn).not.toBe(changed.hiddenOn)
    const template = { id: 'tpl', label: 'Section', node: changed }
    expect(sameTemplateSnapshot(template, { ...template, node: section })).toBe(false)
    expect(
      sameTemplateSnapshot(template, {
        ...template,
        node: { ...changed, hiddenOn: ['mobile', 'desktop'] },
      }),
    ).toBe(true)
    engine.update(section.id, { hiddenOn: [] })
    expect(engine.getTree()).not.toHaveProperty('hiddenOn')
    expect(patches.at(-1)).toEqual({ type: 'update', id: section.id, hiddenOn: [] })
    engine.undo()
    expect(engine.getTree()).toBe(changed)
    engine.undo()
    expect(engine.getTree()).toBe(section)
    engine.redo()
    expect(engine.getTree()).toBe(changed)
  })

  it('refuses changes to a locked node and rejects invalid updates without adding history', () => {
    const engine = createEngine({ doc: { version: 1, root: { ...section, locked: true } } })
    engine.update(section.id, { hiddenOn: ['mobile'] })
    expect(engine.canUndo()).toBe(false)
    const unlocked = createEngine({ doc: { version: 1, root: section } })
    expect(() => unlocked.update(section.id, { hiddenOn: ['watch' as ResponsiveDevice] })).toThrow(
      TypeError,
    )
    expect(unlocked.canUndo()).toBe(false)
  })

  it('keeps the same edit/preview host and restores style priority across device switches and patches', () => {
    const container = document.createElement('div')
    const renderer = createRenderer()
    renderer.mount({ ...section, hiddenOn: ['tablet'] }, container)
    const host = container.firstElementChild as HTMLElement
    expect(host.style.display).toBe('grid')
    expect(host.style.getPropertyPriority('display')).toBe('important')
    renderer.setDevice('tablet')
    expect(host.dataset.sigilHidden).toBe('1')
    expect(host.style.display).toMatch(/var\(--sigil-visibility-display,\s*flex\s*\)/)
    expect(host.style.getPropertyPriority('display')).toBe('important')
    renderer.setDevice('mobile')
    expect(host.dataset.sigilHidden).toBeUndefined()
    expect(host.style.display).toBe('contents')
    renderer.setDevice('tablet')
    renderer.applyPatch({ type: 'update', id: section.id, hiddenOn: [] })
    expect(host.dataset.sigilHidden).toBeUndefined()
    expect(host.style.getPropertyPriority('display')).toBe('important')
    expect(container.firstElementChild).toBe(host)
  })

  it('preserves raw inline opacity and display values on device changes and attribute updates', () => {
    const renderer = createRenderer({ device: 'mobile' })
    const container = document.createElement('div')
    const node = {
      id: 'raw',
      type: 'text',
      attributes: { STYLE: 'display:inline-flex!important;opacity:.8' },
    }
    renderer.mount({ ...node, hiddenOn: ['mobile'] }, container)
    const host = container.firstElementChild as HTMLElement
    expect(host.style.display).toMatch(/var\(--sigil-visibility-display,\s*inline-flex\s*\)/)
    renderer.setDevice('desktop')
    expect(host.style.display).toBe('inline-flex')
    expect(host.style.getPropertyPriority('display')).toBe('important')
    expect(Number(host.style.opacity)).toBe(0.8)
    renderer.setDevice('mobile')
    renderer.applyPatch({
      type: 'update',
      id: 'raw',
      attrs: { style: 'display:grid!important;opacity:.7' },
    })
    expect(host.style.display).toMatch(/var\(--sigil-visibility-display,\s*grid\s*\)/)
    renderer.applyPatch({ type: 'update', id: 'raw', hiddenOn: [] })
    expect(host.style.display).toBe('grid')
    expect(host.style.getPropertyPriority('display')).toBe('important')
    expect(Number(host.style.opacity)).toBe(0.7)
  })

  it('preserves inline layout precedence and removes device-only export metadata when cleared', () => {
    const root: ComponentNode = {
      id: 'box',
      type: 'section',
      className: 'layout',
      style: { display: 'inline-grid !important', gap: '8px' },
    }
    const plain = toHTML({ version: 1, root })
    expect(toHTML({ version: 1, root: { ...root, hiddenOn: [] } })).toBe(plain)
    const html = toHTML({ version: 1, root: { ...root, hiddenOn: ['mobile'] } })
    expect(html).toContain('@layer sigil-device-visibility{')
    expect(html).not.toContain('data-sigil-r="')
    expect(html).toContain(
      'class="layout" style="display:var(--sigil-visibility-display,inline-grid)!important;gap:8px"',
    )
  })

  it.each(['static', 'hydrated'] as const)(
    'exports separate device ranges and retains the shortcode host in %s HTML',
    (mode) => {
      const raw = 'content:";display:red!important";display:inline-grid!important'
      const root: ComponentNode = {
        id: 'root',
        type: 'section',
        children: [
          { ...section, hiddenOn: ['desktop', 'tablet'] },
          {
            id: 'widget',
            type: 'shortcode',
            shortcode: { name: 'card', props: {} },
            hiddenOn: ['mobile'],
            attributes: { STYLE: raw },
          },
        ],
      }
      const html = toHTML(
        { version: 1, root },
        { mode, shortcodeResolver: { resolve: () => null, renderStatic: () => '<em>Card</em>' } },
      )
      expect(html).toMatch(/<section data-sigil-r="[^"]+" data-sigil-hide="desktop tablet">/)
      expect(html).toMatch(/<div[^>]+data-sigil-hide="mobile"/)
      expect(html).toContain(
        '@media (width > 768px){[data-sigil-hide~="desktop"]{display:none!important',
      )
      expect(html).toContain(
        '@media (480px < width <= 768px){[data-sigil-hide~="tablet"]{display:none!important',
      )
      expect(html).toContain(
        '@media (width <= 480px){[data-sigil-hide~="mobile"]{display:none!important',
      )
      expect(html).toContain('display:flex !important')
      expect(html).toContain('display:contents')
      expect(html).toContain(
        'content:&quot;;display:red!important&quot;;display:var(--sigil-visibility-display,inline-grid)!important',
      )
      expect(html).toContain('><em>Card</em></div>')
      expect(html.includes('data-shortcode="card"')).toBe(mode === 'hydrated')
    },
  )
})
