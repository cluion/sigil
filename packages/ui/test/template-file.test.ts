import { describe, expect, it } from 'vitest'
import type { ComponentNode } from '@cluion/sigil-core'
import {
  prepareTemplateCollectionEntry,
  readTemplateFile,
  readTemplateUpload,
  TEMPLATE_COLLECTION_COUNT,
  TEMPLATE_COLLECTION_LIMIT,
  templateCollectionBytes,
  writeTemplateCollection,
  writeTemplateFile,
} from '../src/template-file.js'

const node: ComponentNode = {
  id: 'portable',
  type: 'section',
  tagName: 'article',
  style: { background: 'linear-gradient(45deg, #fff, #ccc)', padding: '24px' },
  responsiveStyles: { mobile: { padding: '8px' } },
  children: [
    { id: 'link', type: 'text', tagName: 'a', attributes: { href: '#notes' }, content: 'Notes' },
    { id: 'time', type: 'text', tagName: 'mark', content: '10:30' },
    { id: 'duration', type: 'text', tagName: 'u', content: '90 minutes' },
    { id: 'old-time', type: 'text', tagName: 's', content: '10:00' },
    { id: 'unit-exponent', type: 'text', tagName: 'sup', content: '2' },
    { id: 'formula-index', type: 'text', tagName: 'sub', content: '2' },
  ],
}
const template = { label: 'Activity card', category: 'Agenda', node }
const rawFile = (component: unknown, version = 1) =>
  JSON.stringify({ format: 'sigil-template', version, label: template.label, node: component })

describe('Sigil template files', () => {
  it('round trips the native subtree and responsive styles without carrying over a store ID', () => {
    const stored = { ...template, id: 'other-library' }
    const encoded = writeTemplateFile(stored)!
    expect(JSON.parse(encoded)).not.toHaveProperty('id')
    expect(readTemplateFile(encoded)).toEqual({ ok: true, template })
  })

  it.each([
    { ...node, tagName: 'script' },
    { ...node, attributes: { onclick: 'unexpected' } },
    { ...node, attributes: { 'data-sigil-id': 'another-layer' } },
    { ...node, type: 'shortcode', shortcode: { name: 'host-action', props: {} } },
    { ...node, style: { background: 'url(https://example.test/photo)' } },
    { ...node, responsiveStyles: { mobile: { cssText: 'color:red' } } },
    { ...node, attributes: { href: '#not-an-anchor' } },
    { ...node, children: [{ ...node, children: [] }] },
    { ...node, hiddenOn: ['unknown'] },
  ])('rejects an unsupported or malformed component', (component) => {
    expect(readTemplateFile(rawFile(component))).toEqual({ ok: false, reason: 'invalid' })
  })

  it('reports unsupported versions separately', () => {
    expect(readTemplateFile(rawFile(node, 2))).toEqual({ ok: false, reason: 'version' })
  })

  it.each([280, 281])('checks usage note length on portable files (%i)', (length) => {
    const usageNote = '甲'.repeat(length)
    const encoded = writeTemplateFile({ ...template, usageNote })
    if (length === 280) {
      expect(readTemplateFile(encoded!)).toEqual({ ok: true, template: { ...template, usageNote } })
    } else expect(encoded).toBeUndefined()
  })
})

describe('Sigil template collections', () => {
  const first = { ...template, label: '展覽封面', id: 'other-library', usageNote: '印刷展覽用' }
  const second = { ...template, label: '展覽資訊' }
  const entries = [prepareTemplateCollectionEntry(first)!, prepareTemplateCollectionEntry(second)!]
  const collection = writeTemplateCollection(entries)!

  it('round trips distinct templates and counts multibyte data for the download limit', () => {
    expect(new TextEncoder().encode(collection).byteLength).toBe(templateCollectionBytes(entries))
    const expected = { ...template, label: first.label, usageNote: first.usageNote }
    expect(readTemplateUpload(collection)).toEqual({
      kind: 'collection',
      templates: [
        { ok: true, template: expected },
        { ok: true, template: second },
      ],
    })
    expect(JSON.parse(collection).templates[0]).not.toHaveProperty('id')
  })

  it('keeps valid siblings and rejects an unsupported entry', () => {
    const decoded = JSON.parse(collection)
    decoded.templates[0].node.tagName = 'script'
    expect(readTemplateUpload(JSON.stringify(decoded))).toEqual({
      kind: 'collection',
      templates: [
        { ok: false, reason: 'invalid' },
        { ok: true, template: second },
      ],
    })
  })

  it('rejects oversized collections and unknown versions', () => {
    const decoded = JSON.parse(collection)
    expect(readTemplateUpload(JSON.stringify({ ...decoded, version: 2 }))).toEqual({
      kind: 'collection-error',
      reason: 'version',
    })
    expect(readTemplateUpload(' '.repeat(TEMPLATE_COLLECTION_LIMIT + 1))).toEqual({
      kind: 'collection-error',
      reason: 'collection_size',
    })
    const tooMany = Array(TEMPLATE_COLLECTION_COUNT + 1).fill(decoded.templates[0])
    expect(readTemplateUpload(JSON.stringify({ ...decoded, templates: tooMany }))).toEqual({
      kind: 'collection-error',
      reason: 'collection_count',
    })
    expect(
      writeTemplateCollection(Array(TEMPLATE_COLLECTION_COUNT + 1).fill(entries[0])),
    ).toBeUndefined()
  })
})
