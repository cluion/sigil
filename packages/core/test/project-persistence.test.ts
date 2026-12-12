import { describe, expect, it, vi } from 'vitest'
import { createEngine, createProjectPersistence, type SigilDoc } from '../src/index.js'

describe('project persistence data boundaries', () => {
  it('saves stylesheet-only edits and keeps history tied to the captured document', async () => {
    const engine = createEngine()
    const save = vi.fn<(doc: SigilDoc) => Promise<void>>().mockResolvedValue(undefined)
    const persistence = createProjectPersistence({ engine, store: { load: () => null, save } })
    const initial = engine.toJSON()
    const initialId = engine.getHistory().currentId
    const stylesheets = [{ id: 'one', rules: 'p { color: red }' }]
    expect(engine.updateStylesheets!(initial.stylesheets, stylesheets)).toBe(true)
    stylesheets[0]!.rules = 'p { color: blue }'
    expect(engine.getTree()).toBe(initial.root)
    expect(persistence.isDirty()).toBe(true)
    expect(engine.updateStylesheets!(initial.stylesheets, stylesheets)).toBe(false)
    const submitted = engine.toJSON()
    const pending = persistence.save()
    expect(engine.updateStylesheets!(submitted.stylesheets, stylesheets)).toBe(true)
    await pending
    expect(save.mock.calls[0]?.[0].stylesheets).toEqual([{ id: 'one', rules: 'p { color: red }' }])
    expect(persistence.isDirty()).toBe(true)
    engine.undo()
    expect(engine.toJSON().stylesheets).toEqual(submitted.stylesheets)
    expect(persistence.isDirty()).toBe(false)
    expect(engine.getHistoryDocument!(initialId)).toEqual(initial)
    engine.redo()
    expect(persistence.isDirty()).toBe(true)
    const latest = engine.toJSON().stylesheets
    expect(engine.updateStylesheets!(latest, [...stylesheets, ...stylesheets])).toBe(false)
    expect(engine.toJSON().stylesheets).toBe(latest)
    persistence.destroy()
  })

  it('keeps the confirmed comparison snapshot detached from the draft, rejected writes and the caller', async () => {
    const saved: SigilDoc = {
      version: 1,
      root: { id: 'r', type: 'text', content: 'Current server version' },
    }
    const engine = createEngine({
      doc: { ...saved, root: { ...saved.root, content: 'Recovered' } },
    })
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined)
    const persistence = createProjectPersistence({
      engine,
      store: { load: () => null, save },
      initiallyDirty: true,
      initialSavedDocument: saved,
      hooks: {
        beforeSave(doc) {
          doc.root.content += ' confirmed'
        },
      },
    })
    expect(persistence.getSavedDocument()?.root.content).toBe('Current server version')
    saved.root.content = 'Unrelated host mutation'
    await expect(persistence.save()).rejects.toThrow('offline')
    expect(persistence.getSavedDocument()?.root.content).toBe('Current server version')
    expect(persistence.getSavedDocumentVersion()).toBe(0)
    const response = await persistence.save()
    response.root.content = 'Caller modified its copy'
    persistence.getSavedDocument()!.root.content = 'Reviewer modified its copy'
    expect(persistence.getSavedDocument()?.root.content).toBe('Recovered confirmed')
    expect(persistence.getSavedDocumentVersion()).toBe(1)
    expect(engine.getTree().content).toBe('Recovered')
    persistence.destroy()
  })

  it('starts locally recovered work dirty until an acknowledged write', async () => {
    const engine = createEngine()
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined)
    const persistence = createProjectPersistence({
      engine,
      store: { load: () => null, save },
      initiallyDirty: true,
    })
    expect(persistence.isDirty()).toBe(true)
    await expect(persistence.save()).rejects.toThrow('offline')
    expect(persistence.isDirty()).toBe(true)
    await persistence.save()
    expect(persistence.isDirty()).toBe(false)
    persistence.destroy()
  })

  it('does not mark a completed history step when a save captured the middle of a batch', async () => {
    const engine = createEngine({
      doc: { version: 1, root: { id: 'title', type: 'text', content: 'First' } },
    })
    const persistence = createProjectPersistence({ engine, store: { load: () => null, save() {} } })
    engine.update('title', { content: 'Confirmed' })
    await persistence.save()
    expect(persistence.getSavedHistoryId()).toBe(engine.getHistory().currentId)
    let write!: Promise<SigilDoc>
    engine.batch(() => {
      engine.update('title', { content: 'Submitted' })
      write = persistence.save()
      engine.update('title', { content: 'Still editing' })
    })
    expect((await write).root.content).toBe('Submitted')
    expect(persistence.isDirty()).toBe(true)
    expect(persistence.getSavedHistoryId()).toBeUndefined()
    persistence.destroy()
  })

  it('isolates state observers from both acknowledged writes and adapter failures', async () => {
    const engine = createEngine()
    const failure = new Error('adapter failure')
    const save = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(failure)
    const persistence = createProjectPersistence({
      engine,
      store: { load: () => null, save },
      onStateChange: () => {
        throw new Error('observer failure')
      },
    })
    expect(() => engine.update(engine.getTree().id, { name: 'changed' })).not.toThrow()
    await expect(persistence.save()).resolves.toMatchObject({ root: { name: 'changed' } })
    expect(persistence.isSaving()).toBe(false)
    expect(persistence.isDirty()).toBe(false)
    await expect(persistence.save()).rejects.toBe(failure)
    expect(persistence.isSaving()).toBe(false)
    persistence.destroy()
  })

  it('preserves document metadata and stylesheets through editing and persistence', async () => {
    const doc: SigilDoc = {
      version: 1,
      root: { id: 'r', type: 'section', children: [{ id: 't', type: 'text', content: 'before' }] },
      meta: { title: 'Campaign', device: 'mobile' },
      stylesheets: [{ id: 'brand', rules: '.brand { color: red; }' }],
    }
    const engine = createEngine({ doc })
    const save = vi.fn()
    const persistence = createProjectPersistence({ engine, store: { load: () => null, save } })
    engine.update('t', { content: 'after' })
    const saved = await persistence.save()
    expect(saved.meta).toEqual(doc.meta)
    expect(saved.stylesheets).toEqual(doc.stylesheets)
    expect(saved.root.children?.[0]?.content).toBe('after')
    engine.undo()
    expect(engine.toJSON()).toEqual(doc)
    persistence.destroy()
  })

  it('isolates mutations by beforeSave, adapter, afterSave and caller from the live tree', async () => {
    const engine = createEngine({
      doc: { version: 1, root: { id: 'r', type: 'text', content: 'live' } },
    })
    const persistence = createProjectPersistence({
      engine,
      store: {
        load: () => null,
        save: (doc) => {
          doc.root.content = 'adapter mutation'
        },
      },
      hooks: {
        beforeSave: (doc) => {
          doc.root.content = 'transformed'
        },
        afterSave: (doc) => {
          doc.root.content = 'notification mutation'
        },
      },
    })
    const saved = await persistence.save()
    expect(saved.root.content).toBe('transformed')
    saved.root.content = 'caller mutation'
    expect(engine.getTree().content).toBe('live')
    persistence.destroy()
  })

  it('uses metadata in dirty detection and checkpoints the submitted metadata before hooks', async () => {
    const engine = createEngine()
    const persistence = createProjectPersistence({
      engine,
      store: { load: () => null, save: () => {} },
      hooks: {
        beforeSave: (doc) => {
          doc.meta!.seoTitle += ' exported'
        },
      },
    })
    expect(persistence.isDirty()).toBe(false)
    engine.updatePageMetadata!(undefined, { seoTitle: 'Submitted' })
    expect(persistence.isDirty()).toBe(true)
    const saving = persistence.save()
    engine.updatePageMetadata!(engine.toJSON().meta, { seoTitle: 'Later' })
    expect((await saving).meta?.seoTitle).toBe('Submitted exported')
    expect(persistence.isDirty()).toBe(true)
    engine.undo()
    expect(engine.toJSON().meta?.seoTitle).toBe('Submitted')
    expect(persistence.isDirty()).toBe(false)
    engine.undo()
    expect(persistence.isDirty()).toBe(true)
    persistence.destroy()
  })

  it('tracks and persists publication metadata without changing the content tree', async () => {
    const engine = createEngine()
    const tree = engine.getTree()
    const persistence = createProjectPersistence({
      engine,
      store: { load: () => null, save: () => {} },
    })
    const canonicalUrl = 'https://example.com/workshop'
    engine.updatePageMetadata!(engine.toJSON().meta, { canonicalUrl })
    expect(engine.getTree()).toBe(tree)
    expect(persistence.isDirty()).toBe(true)
    expect((await persistence.save()).meta?.canonicalUrl).toBe(canonicalUrl)
    expect(persistence.isDirty()).toBe(false)
    engine.undo()
    expect(persistence.isDirty()).toBe(true)
    persistence.destroy()
  })

  it('validates and tracks the embedded page icon independently of the tree', async () => {
    const icon =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAANklEQVR42mMwM95DU8QwasGoBUPYgv8kgpFsAc3jYNSCgbdgNB+MpqLRZEo7C0br5FELBo8FAPt0shSRP96JAAAAAElFTkSuQmCC'
    const engine = createEngine()
    const store = { load: () => null, save: vi.fn() }
    const persistence = createProjectPersistence({ engine, store })
    expect(engine.updatePageMetadata!(undefined, { icon: icon.slice(0, -8) })).toBe(false)
    expect(engine.canUndo()).toBe(false)
    expect(engine.updatePageMetadata!(undefined, { icon })).toBe(true)
    expect(persistence.isDirty()).toBe(true)
    await persistence.save()
    expect(store.save).toHaveBeenCalledWith(expect.objectContaining({ meta: { icon } }))
    expect(engine.updatePageMetadata!(engine.toJSON().meta, { icon: undefined })).toBe(true)
    expect(persistence.isDirty()).toBe(true)
    engine.undo()
    expect(engine.toJSON().meta?.icon).toBe(icon)
    expect(persistence.isDirty()).toBe(false)
    persistence.destroy()
  })
})
