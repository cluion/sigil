import {
  blockEventAgenda,
  blockEventAgendaItem,
  type EventAgendaItemOptions,
} from '@cluion/sigil-blocks'
import { createEngine, createI18n, findNode } from '@cluion/sigil-core'
import { afterEach, describe, expect, it } from 'vitest'
import type { CreateEventAgendaItem } from '../src/event-agenda-fields.js'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()!()
})

describe.each([createInspector, createPropsPanel])('%p', (mount) => {
  function setup({
    legacy = false,
    changeDuringAdd = false,
    items = [],
  }: {
    legacy?: boolean
    changeDuringAdd?: boolean
    items?: readonly EventAgendaItemOptions[]
  } = {}) {
    const block = blockEventAgenda({ items })
    const sessions = block.children!.at(-1)!
    if (legacy) {
      delete block.attributes
      sessions.attributes = { role: 'list' }
    }
    const engine = createEngine({
      doc: { version: 1, root: { id: 'root', type: 'section', children: [block] } },
    })
    const container = document.createElement('div')
    document.body.append(container)
    const i18n = createI18n({ zh: {}, en: {} })
    const createEventAgendaItem: CreateEventAgendaItem = (draft) => {
      if (changeDuringAdd) {
        changeDuringAdd = false
        engine.update(sessions.id, { locked: true })
      }
      return blockEventAgendaItem(draft)
    }
    const panel = mount(engine, container, { i18n, createEventAgendaItem })
    engine.select(block.id)
    const form = container.querySelector<HTMLElement>('.sigil-event-agenda-fields')!
    const [time, title, description] = form.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement
    >('input,textarea')
    const add = form.querySelector<HTMLButtonElement>('button')!
    const status = () => form.querySelector('[role=status]')!.textContent
    function fill(control: HTMLInputElement | HTMLTextAreaElement, value: string) {
      control.value = value
      control.dispatchEvent(new Event('input', { bubbles: true }))
    }
    cleanups.push(() => {
      panel.destroy()
      engine.destroy()
      container.remove()
    })
    return {
      engine,
      i18n,
      block,
      container,
      sessions,
      add,
      form,
      fill,
      status,
      time: time!,
      title: title!,
      description: description!,
      current: () => findNode(engine.getTree(), sessions.id)!,
    }
  }
  function editFirst(ui: ReturnType<typeof setup>) {
    ui.container.querySelector<HTMLButtonElement>('button[data-list-item]')!.click()
    const editor = ui.container.querySelector<HTMLElement>('.sigil-event-agenda-fields')!
    const [time, title, description] = editor.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement
    >('input,textarea')
    const [apply, reload, back] = editor.querySelectorAll<HTMLButtonElement>('button')
    const status = () => editor.querySelector('[role=status]')?.textContent
    return {
      time: time!,
      title: title!,
      description: description!,
      apply: apply!,
      reload: reload!,
      back: back!,
      status,
    }
  }

  it('opens on an earlier agenda block, preserves drafts between its list and section, and adds a native entry in one undo step', () => {
    const ui = setup({ legacy: true })
    expect(ui.add.disabled).toBe(true)
    ui.fill(ui.time, '  13:00  ')
    ui.fill(ui.title, '   ')
    expect(ui.add.disabled).toBe(true)
    ui.fill(ui.title, '答疑')
    ui.fill(ui.description, '請帶作品。\n現場可提問。')
    ui.engine.select(ui.sessions.id)
    ui.i18n.setLocale('en')
    expect(ui.add.textContent).toBe('Add session')
    expect(ui.title.value).toBe('答疑')
    ui.add.click()
    expect(ui.current().children?.[0]).toMatchObject({
      tagName: 'li',
      children: [
        { content: '13:00' },
        { children: [{ tagName: 'h3', content: '答疑' }, { content: '請帶作品。\n現場可提問。' }] },
      ],
    })
    expect(ui.status()).toBe('Added session “答疑”.')
    expect(document.activeElement).toBe(ui.time)
    expect(ui.title.value).toBe('')
    ui.engine.undo()
    expect(ui.current().children).toEqual([])
    expect(ui.engine.canUndo()).toBe(false)
  })

  it('retains the form when a host locks the list while building a session, then retries once it is editable', () => {
    const ui = setup({ changeDuringAdd: true })
    ui.fill(ui.time, '下午')
    ui.fill(ui.title, '自由交流')
    ui.title.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    expect(ui.add.disabled).toBe(true)
    ui.title.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
    ui.add.click()
    expect(ui.current().children).toEqual([])
    expect(ui.form.closest('[hidden]')).not.toBeNull()
    expect(ui.title.value).toBe('自由交流')
    ui.engine.update(ui.sessions.id, { locked: false })
    ui.add.click()
    expect(ui.current().children).toHaveLength(1)
    expect(ui.engine.getSelection()).toBe(ui.block.id)
  })

  it('keeps a pasted batch whole when a host locks the list while constructing its rows', () => {
    const ui = setup({ changeDuringAdd: true })
    const paste = Array.from(ui.form.querySelectorAll('button')).find(
      (button) => button.textContent === '批次貼上場次',
    )!
    paste.click()
    const dialog = document.querySelector<HTMLDialogElement>('.sigil-agenda-import')!
    const input = dialog.querySelector<HTMLTextAreaElement>('textarea')!
    const apply = dialog.querySelector<HTMLButtonElement>('.sigil-agenda-import-confirm')!
    const source = '13:00\t開場\n14:00\t結束'
    ui.fill(input, source)
    apply.click()
    expect(ui.current().children).toEqual([])
    expect(input.value).toBe(source)
    expect(apply.disabled).toBe(true)
    ui.engine.update(ui.sessions.id, { locked: false })
    expect(apply.disabled).toBe(false)
    apply.click()
    expect(dialog.isConnected).toBe(false)
    expect(ui.current().children?.map((item) => item.children?.[0]?.content)).toEqual([
      '13:00',
      '14:00',
    ])
    ui.engine.undo()
    expect(ui.current().children).toEqual([])
    expect(document.activeElement).toBe(paste)
  })

  it('opens a read-only export for a locked agenda and refreshes the preview after host edits', () => {
    const ui = setup({ items: [{ time: '13:00', title: '技法示範' }] })
    ui.engine.update(ui.sessions.id, { locked: true })
    expect(ui.form.hidden).toBe(true)
    const trigger = Array.from(ui.container.querySelectorAll('button')).find(
      (button) => button.textContent === '複製或下載場次',
    )!
    expect(trigger.disabled).toBe(false)
    trigger.click()
    const dialog = document.querySelector<HTMLDialogElement>('.sigil-agenda-export')!
    expect(dialog.querySelector('li')?.textContent).toBe('13:00 · 技法示範')
    const title = ui.current().children![0]!.children![1]!.children![0]!
    ui.engine.update(title.id, { content: '宿主更新的場次' })
    expect(dialog.querySelector('li')?.textContent).toBe('13:00 · 宿主更新的場次')
    Array.from(dialog.querySelectorAll('button'))
      .find((button) => button.textContent === '關閉')!
      .click()
    expect(document.activeElement).toBe(trigger)
  })

  it('applies three fields together, retaining styled nodes and undoing the session in one step', () => {
    const ui = setup({ legacy: true, items: [{ time: '13:00', title: '技法示範' }] })
    const entry = ui.current().children![0]!
    const heading = entry.children![1]!.children![0]!
    const edit = editFirst(ui)
    expect(document.activeElement).toBe(edit.time)
    expect(edit.apply.disabled).toBe(true)
    ui.fill(edit.time, '14:00')
    ui.fill(edit.title, '印製示範')
    ui.fill(edit.description, '請自備圍裙。')
    ui.engine.update(heading.id, { style: { color: '#14532d' } })
    const before = ui.current()
    expect(edit.apply.disabled).toBe(false)
    edit.apply.click()
    expect(ui.current().children?.[0]).toMatchObject({
      id: entry.id,
      children: [
        { id: entry.children![0]!.id, content: '14:00' },
        {
          children: [
            { id: heading.id, content: '印製示範', style: { color: '#14532d' } },
            { content: '請自備圍裙。' },
          ],
        },
      ],
    })
    expect(edit.status()).toBe('已更新場次「印製示範」。')
    ui.engine.undo()
    expect(ui.current()).toEqual(before)
    expect(edit.time.value).toBe('13:00')
    edit.back.click()
    expect(document.activeElement?.textContent).toBe('13:00 · 技法示範')
  })

  it('keeps a draft when the host changes session text and reloads the newer value on request', () => {
    const ui = setup({ items: [{ time: '13:00', title: '複習', description: '準備紙張。' }] })
    const edit = editFirst(ui)
    const [heading, paragraph] = ui.current().children![0]!.children![1]!.children!
    ui.fill(edit.title, '未套用的場次')
    ui.engine.update(heading!.id, { content: '宿主更新的場次' })
    expect(edit.title.value).toBe('未套用的場次')
    expect(edit.apply.disabled).toBe(true)
    expect(edit.status()).toContain('場次內容已更新')
    edit.reload.click()
    expect(edit.title.value).toBe('宿主更新的場次')
    ui.fill(edit.description, '')
    edit.apply.click()
    expect(findNode(ui.current(), paragraph!.id)?.content).toBe('')
    expect(findNode(ui.current(), heading!.id)?.content).toBe('宿主更新的場次')
  })

  it('retains a draft when the host changes the structure of the selected session', () => {
    const ui = setup({ items: [{ time: '13:00', title: '複習' }] })
    const row = ui.current().children![0]!
    const edit = editFirst(ui)
    ui.fill(edit.title, '保留草稿')
    ui.engine.update(row.id, {
      children: [...row.children!, { id: 'extra-action', type: 'button', content: '檢閱作品' }],
    })
    expect(ui.container.contains(edit.title)).toBe(true)
    expect(edit.title.value).toBe('保留草稿')
    expect(edit.apply.disabled).toBe(true)
    expect(findNode(ui.current(), 'extra-action')?.content).toBe('檢閱作品')
  })
})
