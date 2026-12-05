import { describe, expect, it } from 'vitest'
import {
  cloneWithNewIds,
  createEngine,
  migrate,
  resolveHtmlIdConflicts,
  sameTemplateSnapshot,
  toHTML,
  type ComponentNode,
} from '../src/index.js'

const link: ComponentNode = {
  id: 'index-link',
  type: 'text',
  tagName: 'a',
  content: 'Tools',
  attributes: { href: '#supplies' },
  contentsSource: {
    headingId: 'chapter',
    labels: { desktop: 'Tools', mobile: 'Tools' },
    custom: true,
    fragment: '#supplies',
  },
}
const heading: ComponentNode = {
  id: 'chapter',
  type: 'text',
  tagName: 'h2',
  content: 'Materials',
  attributes: { id: 'supplies' },
}
const root: ComponentNode = { id: 'paper', type: 'section', children: [link, heading] }

describe('stored table of contents link sources', () => {
  it('stores authoring state, keeps it out of exported HTML and records changes to it', () => {
    const doc = { version: 1 as const, root }
    expect(migrate(JSON.parse(JSON.stringify(doc)))).toEqual(doc)
    expect(toHTML(doc)).toContain('<a href="#supplies">Tools</a>')
    expect(toHTML(doc)).not.toMatch(/contentsSource|chapter|desktop|custom/)
    const engine = createEngine({ doc })
    const next = { ...link.contentsSource!, custom: false }
    engine.update(link.id, { contentsSource: next })
    expect(engine.toJSON().root.children?.[0]?.contentsSource).toEqual(next)
    const template = { id: 'sample', label: 'Index', node: root }
    expect(sameTemplateSnapshot(template, { ...template, node: engine.getTree() })).toBe(false)
    engine.undo()
    expect(engine.getTree().children?.[0]?.contentsSource?.custom).toBe(true)
    engine.update(link.id, { tagName: 'span' })
    expect(engine.getTree().children?.[0]?.contentsSource).toBeUndefined()
    engine.destroy()
  })
  it('remaps copied heading identities and fragments together, and retains references outside a copy', () => {
    const copy = resolveHtmlIdConflicts(cloneWithNewIds(root), root)
    const [jump, target] = copy.children!
    expect(jump!.contentsSource?.headingId).toBe(target!.id)
    expect(jump!.contentsSource?.fragment).toBe('#supplies-copy')
    expect(jump!.attributes?.href).toBe('#supplies-copy')
    expect(cloneWithNewIds(link).contentsSource?.headingId).toBe(heading.id)
    expect(link.contentsSource?.fragment).toBe('#supplies')
    expect(jump!.contentsSource?.labels).not.toBe(link.contentsSource?.labels)
  })
  it.each([
    null,
    { headingId: 'a', labels: [] },
    { headingId: 'a', labels: { watch: 'Tools' } },
    { headingId: 'a', labels: { desktop: 4 } },
    { headingId: 'a', labels: { mobile: 'X' }, custom: 'yes' },
    { headingId: 'a', labels: { mobile: 'X' }, fragment: 'https://example.test' },
  ])('rejects invalid saved source data', (source) => {
    expect(() => migrate({ version: 1, root: { ...link, contentsSource: source } })).toThrow(
      /contentsSource/,
    )
  })
})
