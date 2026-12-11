import { expect, it } from 'vitest'
import { createBlockTargetSession, type SavedBlockTarget } from '../src/block-target-session.js'

const before: SavedBlockTarget = {
  id: 'heading',
  anchorParent: 'section',
  position: 'before',
  path: 'Page › Section › Heading',
}

it('isolates saved positions by workspace and document and merges actions in the same tab', () => {
  const tab = createBlockTargetSession(window, 'position-workspace')
  const otherEditor = createBlockTargetSession(window, 'position-workspace')
  const after = { ...before, position: 'after' } as const
  expect(otherEditor.list('page')).toEqual([])
  tab.toggle('page', before)
  otherEditor.toggle('page', after)
  expect(tab.list('page')).toEqual([before, after])
  expect(tab.list('another-page')).toEqual([])
  expect(createBlockTargetSession(window, 'other-workspace').list('page')).toEqual([])
  otherEditor.toggle('page', before)
  expect(tab.list('page')).toEqual([after])
  tab.toggle('page', after)
})

it('rejects invalid restored positions and keeps selections when storage is blocked', () => {
  const key = 'sigil:block-target-session:' + JSON.stringify(['position-invalid', 'page'])
  window.sessionStorage.setItem(key, JSON.stringify([before, { ...before, position: 'invalid' }]))
  expect(createBlockTargetSession(window, 'position-invalid').list('page')).toEqual([before])
  window.sessionStorage.removeItem(key)

  const blocked = createBlockTargetSession(
    {
      get sessionStorage(): Storage {
        throw new Error('Storage disabled')
      },
    },
    'position-blocked',
  )
  blocked.toggle('page', before)
  expect(blocked.list('page')).toEqual([before])
  blocked.toggle('page', before)
  expect(blocked.list('page')).toEqual([])
})
