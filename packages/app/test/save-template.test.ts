import { afterEach, expect, it, vi } from 'vitest'
import type { ComponentNode, TemplateDef, TemplateStore } from '@cluion/sigil-core'
import { createApp } from '../src/index.js'

const cleanup: (() => void)[] = []
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()))

function studio(templates?: TemplateStore) {
  const mount = document.createElement('div')
  document.body.append(mount)
  const app = createApp({
    mount,
    templates,
    messages: { en: { 'app.template_name': 'Library entry name' } },
    locale: 'en',
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          {
            id: 'card',
            type: 'section',
            name: 'Workshop card',
            children: [{ id: 'caption', type: 'text', content: 'Details' }],
          },
        ],
      },
    },
  })
  cleanup.push(() => {
    app.destroy()
    mount.remove()
  })
  return { app, mount }
}

it('只在有範本庫且選取元件時提供儲存入口', async () => {
  const without = studio()
  without.app.engine.select('card')
  expect(await without.app.runCommand('save-as-template')).toBe(false)
  expect(without.mount.querySelector('[data-command-id="save-as-template"]')).toBeNull()
  const { app, mount } = studio({ list: () => [], save: vi.fn() })
  app.engine.select('page')
  expect(await app.runCommand('save-as-template')).toBe(false)
  app.engine.select('removed-card')
  expect(await app.runCommand('save-as-template')).toBe(false)
  expect(mount.querySelector('dialog[open]')).toBeNull()
  app.engine.select('card')
  const launcher = mount.querySelector<HTMLButtonElement>('[data-command-id="save-as-template"]')!
  launcher.click()
  const dialog = mount.querySelector<HTMLDialogElement>('dialog[open]')!
  expect(dialog.getAttribute('aria-labelledby')).toBeTruthy()
  expect(dialog.querySelector<HTMLInputElement>('input[required]')?.labels?.[0]?.textContent).toBe(
    'Library entry name',
  )
  dialog.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
  )
  expect(document.activeElement).toBe(launcher)
})

it('等到範本已寫入與重新列出才結束命令，查看後可插入正確的獨立副本', async () => {
  let committed: TemplateDef[] = []
  let confirmWrite!: () => void
  const save = vi.fn(
    (template: TemplateDef) =>
      new Promise<void>((resolve) => {
        confirmWrite = () => {
          committed = [template]
          resolve()
        }
      }),
  )
  const { app, mount } = studio({ list: () => committed, save })
  app.engine.select('card')
  const initial = app.toJSON()
  const history = app.engine.getHistory().currentId
  const completed = vi.fn()
  const pending = app.runCommand('save-as-template').then(completed)
  const duplicate = app.runCommand('save-as-template')
  expect(mount.querySelectorAll('dialog[open]')).toHaveLength(1)
  const dialog = mount.querySelector<HTMLDialogElement>('dialog[open]')!
  const [name, group] = dialog.querySelectorAll<HTMLInputElement>('input[type="text"]')
  name!.value = 'Speakers'
  group!.value = 'Workshops'
  dialog.querySelector<HTMLButtonElement>('[type=submit]')!.click()
  expect(save).toHaveBeenCalledTimes(1)
  expect(completed).not.toHaveBeenCalled()
  confirmWrite()
  await Promise.all([pending, duplicate])
  expect(completed).toHaveBeenCalledWith(true)
  expect(app.isDirty()).toBe(false)
  expect(app.engine.getHistory().currentId).toBe(history)
  expect(app.toJSON()).toEqual(initial)
  const reveal = [...dialog.querySelectorAll('button')].find(
    (button) => button.textContent === 'Show in block library',
  )!
  reveal.click()
  const block = document.activeElement as HTMLButtonElement
  expect(block.dataset.blockId).toBe('template:' + committed[0]!.id)
  block.click()
  const copy = app.engine.getTree().children!.at(-1)!
  expect(copy.id).not.toBe('card')
  expect(copy.children?.[0]?.id).not.toBe('caption')
  expect(copy.children?.[0]?.content).toBe('Details')
  app.engine.undo()
  expect(app.toJSON()).toEqual(initial)
})

it('captures the complete linked picture and detects changes outside the selected image', async () => {
  const save = vi.fn()
  const { app, mount } = studio({ list: () => [], save })
  const source: ComponentNode = {
    id: 'mobile',
    type: 'section',
    tagName: 'source',
    attributes: { 'data-mobile-image': 'v1', srcset: '/mobile.webp', media: '(max-width: 480px)' },
  }
  const image: ComponentNode = {
    id: 'photo',
    type: 'image',
    name: 'Workshop cover',
    attributes: { src: '/desktop.webp' },
  }
  const link: ComponentNode = {
    id: 'registration',
    type: 'section',
    tagName: 'a',
    attributes: { href: '/register' },
    children: [
      {
        id: 'picture',
        type: 'section',
        tagName: 'picture',
        style: { display: 'contents' },
        attributes: { 'data-mobile-picture': 'v1' },
        children: [source, image],
      },
    ],
  }
  app.engine.insert('card', link)
  app.engine.select(source.id)
  expect(await app.runCommand('save-as-template')).toBe(false)
  app.engine.select(image.id)
  const pending = app.runCommand('save-as-template')
  const dialog = mount.querySelector('dialog[open]')!
  expect(dialog.querySelector<HTMLInputElement>('input[required]')?.value).toBe('Workshop cover')
  expect(dialog.querySelector('.sigil-template-source')?.textContent).toContain('4 components')
  const submit = dialog.querySelector<HTMLButtonElement>('button[type=submit]')!
  app.engine.update('caption', { content: 'An unrelated change' })
  expect(submit.disabled).toBe(false)
  app.engine.update('registration', { attributes: { href: '/other' } })
  expect(submit.disabled).toBe(true)
  submit.click()
  expect(save).not.toHaveBeenCalled()
  dialog.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
  )
  await pending
})
