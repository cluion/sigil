import { afterEach, expect, it } from 'vitest'
import { createTemplateGallerySession } from '../src/template-gallery-session.js'

afterEach(() => sessionStorage.clear())

const state = {
  query: 'Workshop',
  category: 'category:Sessions',
  source: 'recent',
  order: 'pinned',
} as const

it('keeps gallery filters separate by workspace and document root', () => {
  const gallery = createTemplateGallerySession(window, 'workspace')
  gallery.write('agenda', state)
  gallery.write('cover', { ...state, query: 'Cover' })

  const reopened = createTemplateGallerySession(window, 'workspace')
  expect(reopened.read('agenda')).toMatchObject(state)
  expect(reopened.read('cover')).toMatchObject({ query: 'Cover' })
  expect(createTemplateGallerySession(window, 'another workspace').read('agenda')).toBeUndefined()

  const key = 'sigil:template-gallery-session:["workspace","agenda"]'
  sessionStorage.setItem(key, '{')
  expect(reopened.read('agenda')).toBeUndefined()
  sessionStorage.setItem(key, JSON.stringify({ ...state, version: 2 }))
  expect(reopened.read('agenda')).toBeUndefined()
  expect(reopened.read('cover')).toMatchObject({ query: 'Cover' })
})

it('continues without a saved view when session storage is blocked', () => {
  const gallery = createTemplateGallerySession(
    {
      get sessionStorage(): Storage {
        throw new DOMException('Access denied', 'SecurityError')
      },
    },
    'workspace',
  )
  expect(gallery.read('agenda')).toBeUndefined()
  expect(() => gallery.write('agenda', state)).not.toThrow()
})
