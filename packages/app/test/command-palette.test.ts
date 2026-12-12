import { afterEach, expect, it, vi } from 'vitest'
import { createApp, type AppOptions } from '../src/index.js'

const cleanup: (() => void)[] = []
afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose()
})

function studio(options: Partial<AppOptions> = {}, parent: HTMLElement = document.body) {
  const mount = document.createElement('div')
  parent.append(mount)
  const app = createApp({ mount, ...options })
  cleanup.push(() => {
    app.destroy()
    mount.remove()
  })
  const trigger = mount.querySelector<HTMLButtonElement>(
    'button[data-command-id="command-palette"]',
  )!
  return { app, mount, trigger }
}

function shortcut(target: EventTarget, options: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', {
    key: 'k',
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
    ...options,
  })
  target.dispatchEvent(event)
  return event.defaultPrevented
}

it('routes Mod+K to the focused Studio, preserves fields and restores the invoking control', () => {
  const outer = studio()
  const nested = studio({}, outer.mount)
  const origin = nested.mount.querySelector<HTMLButtonElement>('[data-command-id="help"]')!
  origin.focus()
  expect(shortcut(origin)).toBe(true)
  expect(document.querySelectorAll('dialog[open]')).toHaveLength(1)
  const query = nested.mount.querySelector<HTMLInputElement>('input[role=combobox]')!
  expect(document.activeElement).toBe(query)
  query.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
  )
  expect(document.activeElement).toBe(origin)
  const field = document.createElement('input')
  nested.mount.append(field)
  expect(shortcut(field)).toBe(false)
  expect(shortcut(origin, { isComposing: true })).toBe(false)
  expect(shortcut(document.body)).toBe(false)
  expect(document.querySelector('dialog[open]')).toBeNull()
})

it('adds a palette command only after completion and updates a palette already reopened', async () => {
  let complete: (result: boolean) => void = () => {}
  const { mount, trigger } = studio({
    commands: [
      {
        id: 'make-report',
        label: 'Build report',
        run: () =>
          new Promise<boolean>((done) => {
            complete = done
          }),
      },
    ],
  })
  const recent = () =>
    Array.from(
      mount.querySelectorAll<HTMLButtonElement>('.sigil-command-palette-scopes button'),
    ).find((button) => button.textContent === '最近使用')!
  const run = () => {
    const query = mount.querySelector<HTMLInputElement>('.sigil-command-palette input')!
    query.value = 'Build report'
    query.dispatchEvent(new Event('input', { bubbles: true }))
    mount.querySelector<HTMLElement>('[role="option"][data-command-id="make-report"]')!.click()
  }
  trigger.click()
  run()
  complete(false)
  await Promise.resolve()
  trigger.click()
  expect(recent().closest('[hidden]')).toBeTruthy()
  run()
  trigger.click()
  expect(recent().closest('[hidden]')).toBeTruthy()
  complete(true)
  await vi.waitFor(() => expect(recent().closest('[hidden]')).toBeNull())
  recent().click()
  expect(mount.querySelectorAll('[role="option"][data-command-id]')).toHaveLength(1)
  expect(mount.querySelector('[role="option"][data-command-id="make-report"]')).toBeTruthy()
})

it('keeps an available host shortcut ahead of the default pinned command shortcut', () => {
  let enabled = true
  const run = vi.fn()
  const { mount, trigger } = studio({
    commands: [{ id: 'host-command', shortcut: 'alt+ctrl+k', when: () => enabled, run }],
  })
  const palette = () => mount.querySelector<HTMLElement>('dialog.sigil-command-palette[open]')
  trigger.focus()
  trigger.click()
  palette()!.querySelector<HTMLButtonElement>('.sigil-command-palette-manage')!.click()
  const search = palette()!.querySelector<HTMLInputElement>('input[role=combobox]')!
  search.value = '尋找與取代'
  search.dispatchEvent(new Event('input', { bubbles: true }))
  const find = () => palette()?.querySelector<HTMLElement>('[data-command-id="find-replace"]')
  find()!.click()
  expect(find()?.getAttribute('aria-checked')).toBe('true')
  palette()!.querySelector<HTMLButtonElement>('header button')!.click()
  expect(document.activeElement).toBe(trigger)
  expect(shortcut(trigger, { altKey: true })).toBe(true)
  expect(run).toHaveBeenCalledOnce()
  expect(palette()).toBeNull()
  enabled = false
  expect(shortcut(trigger, { altKey: true })).toBe(true)
  expect(
    palette()?.querySelector('.sigil-command-palette-scopes [aria-pressed="true"]')?.textContent,
  ).toBe('已固定')
})

it('indexes localized and host commands and checks availability immediately before activation', async () => {
  let enabled = true
  const run = vi.fn()
  const { app, mount, trigger } = studio({
    commands: [
      { id: 'copy', label: 'Copy layout token', shortcut: 'mod+shift+j', when: () => enabled, run },
      {
        id: 'needs-host-state',
        when() {
          throw new Error('state unavailable')
        },
        run,
      },
    ],
  })
  trigger.click()
  const query = mount.querySelector<HTMLInputElement>('input[role=combobox]')!
  function search(text: string) {
    query.value = text
    query.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const option = (id: string) =>
    mount.querySelector<HTMLElement>(`[role="option"][data-command-id="${id}"]`)
  expect(option('command-palette')).toBeNull()
  expect(option('needs-host-state')).toBeNull()
  expect(option('save')).toBeNull()
  search('History')
  expect(option('edit-history')?.textContent).toContain('編輯歷程')
  search('Copy layout token')
  expect(option('copy')?.getAttribute('aria-label')).toBe('Copy layout token')
  enabled = false
  option('copy')!.click()
  expect(run).not.toHaveBeenCalled()
  expect(option('copy')).toBeNull()
  expect(document.activeElement).toBe(query)
  app.setLocale('en')
  search('歷程')
  expect(option('edit-history')?.getAttribute('aria-label')).toBe('Edit history')
  option('edit-history')!.click()
  expect(mount.querySelector('dialog.sigil-history-dialog[open]')).toBeTruthy()
  expect(await app.runCommand('command-palette')).toBe(false)
})

it('only accepts the canvas frame shortcut in the editing surface outside text inputs', async () => {
  const { app, mount } = studio()
  const frame = mount.querySelector<HTMLIFrameElement>('iframe')!
  await vi.waitFor(() =>
    expect(frame.contentDocument?.querySelector('[data-sigil-id]')).toBeTruthy(),
  )
  const surface = frame.contentDocument!.body
  const field = surface.ownerDocument.createElement('textarea')
  surface.append(field)
  expect(shortcut(field)).toBe(false)
  expect(shortcut(surface, { isComposing: true })).toBe(false)
  expect(shortcut(surface)).toBe(true)
  expect(mount.querySelector('dialog[open] [role=combobox]')).toBeTruthy()
  app.destroy()
  expect(shortcut(surface)).toBe(false)
})

it('opens inside a host dialog and restores focus there without closing the host', () => {
  const host = document.createElement('dialog')
  document.body.append(host)
  cleanup.push(() => host.remove())
  host.showModal()
  const { mount, trigger } = studio({}, host)
  trigger.focus()
  expect(shortcut(trigger)).toBe(true)
  const input = mount.querySelector<HTMLInputElement>('[role=combobox]')!
  expect(document.activeElement).toBe(input)
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
  )
  expect(host.open).toBe(true)
  expect(document.activeElement).toBe(trigger)
})

it('色票入口遵循宿主的全頁換色命令與可用條件', async () => {
  let enabled = false
  const run = vi.fn()
  const { app, mount } = studio({
    doc: {
      version: 1,
      root: { id: 'page', type: 'section', style: { color: '#243e83' } },
    },
    commands: [{ id: 'page-color-replace', when: () => enabled, run }],
  })
  app.engine.select('page')
  mount.querySelector<HTMLButtonElement>('[role="tab"][id$="-style"]')!.click()
  const field = mount.querySelector<HTMLElement>('[data-color-property="color"]')!
  const toggle = field.querySelector<HTMLButtonElement>('.sigil-color-palette-toggle')!
  toggle.click()
  const entry = field.querySelector<HTMLButtonElement>('.sigil-color-replace')!
  expect(entry.disabled).toBe(true)
  expect(await app.runCommand('page-color-replace')).toBe(false)
  enabled = true
  toggle.click()
  toggle.click()
  expect(entry.disabled).toBe(false)
  entry.click()
  expect(run).toHaveBeenCalledTimes(1)
  expect(run.mock.calls[0]?.[0].engine).toBe(app.engine)
  expect(mount.querySelector('dialog[open]')).toBeNull()
})
