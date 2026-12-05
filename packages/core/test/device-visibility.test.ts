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
