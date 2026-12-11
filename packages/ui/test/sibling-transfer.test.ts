import { describe, expect, it } from 'vitest'
import { createEngine, findNode, type ComponentNode } from '@cluion/sigil-core'
import { setImageLink } from '../src/image-link.js'
import { setMobileImageSource } from '../src/mobile-image-source.js'
import {
  applySiblingTransfer,
  canPlaceSiblingTransfer,
  duplicateSiblingBatch,
  groupMatchingLayers,
  MAX_SIBLING_COPIES,
  moveSiblingBatch,
  prepareDragCopy,
  resolveSiblingBatchDrop,
  sectionSiblingBatch,
  transferCandidates,
  transferSourceLocation,
} from '../src/sibling-transfer.js'

const section = (id: string, children: ComponentNode[] = []): ComponentNode => ({
  id,
  type: 'section',
  children,
})
function setup() {
  const root = section('page', [
    section('source', [
      { id: 'photo', type: 'image', attributes: { src: '/poster.jpg', alt: 'Poster' } },
      { id: 'note', type: 'text', attributes: { id: 'details' } },
      { id: 'title', type: 'text', attributes: { id: 'signup', 'aria-describedby': 'details' } },
      { ...section('barrier'), locked: true },
      section('after'),
    ]),
    section('destination'),
  ])
  const engine = createEngine({ doc: { version: 1, root } })
  setImageLink(engine, 'photo', '#signup')
  setMobileImageSource(engine, 'photo', '/mobile.jpg')
  engine.select('photo')
  const location = transferSourceLocation(engine.getTree(), 'photo')!
  const ids = [location.node.id, 'title']
  return {
    engine,
    location,
    args: {
      engine,
      id: 'photo',
      sourceParentId: 'source',
      ids,
      targetId: 'destination',
      index: 0,
      mode: 'copy' as const,
    },
  }
}

describe('sibling transfers', () => {
  it('can limit matched sibling groups to direct children of the scope', () => {
    const root = section('page', [
      section('card-a'),
      section('card-b'),
      section('nested', [section('note-a'), section('note-b')]),
    ])
    const matches = ['card-a', 'card-b', 'note-a', 'note-b']
    const groups = (scope: 'children' | 'subtree') =>
      groupMatchingLayers(root, matches, false, undefined, scope).map(({ members }) =>
        members.map(({ id }) => id),
      )
    expect(groups('children')).toEqual([['card-a', 'card-b']])
    expect(groups('subtree')).toEqual([
      ['card-a', 'card-b'],
      ['note-a', 'note-b'],
    ])
  })

  it('drops a responsive linked image as one copy and rejects a changed drag snapshot', () => {
    const { engine, location } = setup()
    engine.select('note')
    const target = { parentId: 'destination', index: 0 }
    const stale = prepareDragCopy(engine, 'photo')!
    expect(stale.canPlace(target)).toBe(true)
    engine.update('destination', { name: 'Updated destination' })
    expect(stale.apply(target)).toBeNull()
    const reviewed = prepareDragCopy(engine, 'photo')!
    const copy = reviewed.apply(target)!
    const picture = findNode(engine.getTree(), copy.placedIds[0]!)!
    expect(copy.placedIds).toHaveLength(1)
    expect(picture).toMatchObject({ tagName: 'a', attributes: { href: '#signup' } })
    expect(findNode(picture, copy.selectedId)).toMatchObject({
      attributes: { src: '/poster.jpg', alt: 'Poster' },
    })
    expect(engine.getSelection()).toBe('note')
    expect(findNode(engine.getTree(), location.node.id)).toBe(location.node)
    expect(reviewed.apply(target)).toBeNull()
  })

  it('keeps deeper headings in the section and stops before a sibling containing the next section', () => {
    const root = section('page', [
      { id: 'title', type: 'text', tagName: 'h2' },
      { id: 'intro', type: 'text', tagName: 'p' },
      section('workshop', [{ id: 'workshop-title', type: 'text', tagName: 'h3' }]),
      section('after', [
        {
          id: 'after-title',
          type: 'text',
          tagName: 'div',
          attributes: { role: 'heading', 'aria-level': '2' },
          hiddenOn: ['desktop'],
        },
      ]),
      { id: 'unrelated', type: 'text', tagName: 'p' },
    ])
    const source = transferSourceLocation(root, 'title')!
    expect(sectionSiblingBatch(source)).toEqual({
      anchorId: 'title',
      parentId: 'page',
      ids: ['title', 'intro', 'workshop'],
    })
  })

  it('requires the entire section to fit and respects a locked next heading as a boundary', () => {
    const root = section('page', [
      { id: 'title', type: 'text', tagName: 'h2' },
      { id: 'intro', type: 'text', tagName: 'p' },
      { id: 'staff', type: 'text', tagName: 'p', locked: true },
      { id: 'after', type: 'text', tagName: 'h2', locked: true },
    ])
    const engine = createEngine({ doc: { version: 1, root } })
    const batch = () => sectionSiblingBatch(transferSourceLocation(engine.getTree(), 'title')!)
    expect(batch()).toBeUndefined()
    engine.update('staff', { locked: false })
    expect(batch()?.ids).toEqual(['title', 'intro', 'staff'])
  })

  it('duplicates after the last selected sibling, keeps both sets of links local, and undoes a copy as one edit', () => {
    const { engine, args } = setup()
    const original = engine.getTree()
    const batch = { anchorId: args.id, parentId: args.sourceParentId, ids: args.ids }
    const first = duplicateSiblingBatch(engine, batch)!
    const children = findNode(engine.getTree(), 'source')!.children!
    const [link, heading] = children.slice(3, 5)
    expect(children.map((node) => node.id)).toEqual([
      ...original.children![0]!.children!.slice(0, 3).map((node) => node.id),
      ...first.placedIds,
      'barrier',
      'after',
    ])
    expect(link!.attributes?.href).toBe('#signup-copy')
    expect(heading!.attributes).toEqual({ id: 'signup-copy', 'aria-describedby': 'details' })
    expect(findNode(link!, first.selectedId)?.type).toBe('image')
    expect(children[0]!.attributes?.href).toBe('#signup')
    const afterFirstCopy = engine.getTree()
    engine.select(first.selectedId)
    const second = duplicateSiblingBatch(engine, {
      ...batch,
      anchorId: first.selectedId,
      ids: first.placedIds,
    })!
    expect(findNode(engine.getTree(), second.placedIds[0]!)?.attributes?.href).toBe(
      '#signup-copy-2',
    )
    expect(findNode(engine.getTree(), second.placedIds[1]!)?.attributes?.id).toBe('signup-copy-2')
    engine.undo()
    expect(engine.getTree()).toBe(afterFirstCopy)
    engine.undo()
    expect(engine.getTree()).toBe(original)
  })

  it('resolves a drag index after removing a non-contiguous selection and keeps the locked boundary', () => {
    const { engine, args, location } = setup()
    const [owner, title] = args.ids as [string, string]
    const batch = { anchorId: args.id, parentId: args.sourceParentId, ids: args.ids }
    const original = engine.getTree()
    expect(
      resolveSiblingBatchDrop(location, batch, { parentId: 'source', index: 5 }, 'after'),
    ).toBeUndefined()
    expect(
      resolveSiblingBatchDrop(location, batch, { parentId: 'source', index: 3 }, title),
    ).toBeUndefined()
    const target = { parentId: 'source', index: 2 }
    const index = resolveSiblingBatchDrop(location, batch, target, 'note')!
    expect(index).toBe(1)
    expect(moveSiblingBatch(engine, batch, { ...target, index })).toBe(true)
    expect(findNode(engine.getTree(), 'source')!.children!.map((node) => node.id)).toEqual([
      'note',
      owner,
      title,
      'barrier',
      'after',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(original)
  })

  it('keeps the copied responsive image selected and remaps references within the group only', () => {
    const { engine, args } = setup()
    const before = engine.getTree()
    const placed = applySiblingTransfer(args)!
    const [link, title] = findNode(engine.getTree(), 'destination')!.children!
    expect(link!.attributes?.href).toBe('#signup-copy')
    expect(title!.attributes).toEqual({ id: 'signup-copy', 'aria-describedby': 'details' })
    const [mobile, image] = link!.children![0]!.children!
    expect(mobile!.attributes?.srcset).toBe('/mobile.jpg')
    expect(image!.id).toBe(placed.selectedId)
    expect(placed.selectedId).not.toBe('photo')
    expect(findNode(engine.getTree(), 'source')).toBe(findNode(before, 'source'))
    engine.undo()
    expect(engine.getTree()).toBe(before)
    engine.redo()
    expect(findNode(engine.getTree(), placed.selectedId)).toBe(image)
  })

  it('reserves each repeated group’s anchors and inserts all the groups as one edit', () => {
    const { engine, args } = setup()
    engine.update('destination', {
      children: [{ id: 'existing', type: 'text', attributes: { id: 'signup-copy' } }],
    })
    const before = engine.getTree()
    for (const copyCount of [0, 1.5, MAX_SIBLING_COPIES + 1]) {
      expect(applySiblingTransfer({ ...args, copyCount })).toBeNull()
      expect(engine.getTree()).toBe(before)
    }

    const result = applySiblingTransfer({ ...args, copyCount: 3 })!
    const children = findNode(engine.getTree(), 'destination')!.children!
    expect(children.map(({ id }) => id)).toEqual([...result.placedIds, 'existing'])
    for (let index = 0; index < 3; index++) {
      const link = children[2 * index]!
      const title = children[2 * index + 1]!
      const anchor = 'signup-copy-' + (index + 2)
      expect(link.attributes?.href).toBe('#' + anchor)
      expect(title.attributes).toEqual({ id: anchor, 'aria-describedby': 'details' })
    }
    expect(findNode(children[0]!, result.selectedId)?.type).toBe('image')
    const after = engine.getTree()
    engine.undo()
    expect(engine.getTree()).toBe(before)
    engine.redo()
    expect(engine.getTree()).toBe(after)
  })

  it('checks current membership, document order, and protected boundaries before applying', () => {
    const { engine, location, args } = setup()
    const [owner, title] = args.ids as [string, string]
    expect(transferCandidates(location).map((n) => n.id)).toEqual([owner, 'note', title])
    expect(canPlaceSiblingTransfer(location, [owner, 'after'], 'destination', 0, 'move')).toBe(
      false,
    )
    expect(canPlaceSiblingTransfer(location, [owner, 'note'], 'source', 0, 'move')).toBe(false)
    expect(canPlaceSiblingTransfer(location, args.ids, owner, 0, 'copy')).toBe(false)
    const before = engine.getTree()
    expect(applySiblingTransfer({ ...args, ids: [title, owner] })).toBeNull()
    expect(applySiblingTransfer({ ...args, sourceParentId: 'other' })).toBeNull()
    expect(engine.getTree()).toBe(before)
    engine.update('title', { locked: true })
    expect(applySiblingTransfer(args)).toBeNull()
  })

  it.each(['undo', 'select'] as const)(
    'does not request a stale selection after a host %s',
    (action) => {
      const { engine, args } = setup()
      const unsubscribe = engine.subscribe((event) => {
        if (event.type !== 'tree') return
        unsubscribe()
        if (action === 'undo') engine.undo()
        else engine.select('note')
      })
      expect(applySiblingTransfer(args)).toBeNull()
      expect(engine.getSelection()).toBe(action === 'select' ? 'note' : 'photo')
    },
  )
})
