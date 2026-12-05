import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EditorHooks, ProjectStore, SigilDoc } from '@cluion/sigil-core'
import { createApp, type AppOptions } from '../src/index.js'

function documentWith(content = 'initial'): SigilDoc {
  return {
    version: 1,
    root: {
      id: 'root',
      type: 'section',
      children: [{ id: 'text', type: 'text', content }],
    },
  }
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
  vi.restoreAllMocks()
})

function setup(
  save: ProjectStore['save'] = vi.fn(),
  hooks?: EditorHooks,
  commands?: AppOptions['commands'],
) {
  const mount = document.createElement('div')
  document.body.append(mount)
  const subject = createApp({
    mount,
    doc: documentWith(),
    store: { load: () => null, save },
    hooks,
    commands,
  })
  let disposed = false
  function destroy() {
    if (disposed) return
    disposed = true
    subject.destroy()
    mount.remove()
  }
  cleanups.push(destroy)
  return { subject, mount, destroy }
}

async function editText(mount: HTMLElement): Promise<HTMLElement> {
  const iframe = mount.querySelector('iframe')!
  await vi.waitFor(() =>
    expect(iframe.contentDocument?.querySelector('[data-sigil-id="text"]')).toBeTruthy(),
  )
  const frame = iframe.contentDocument!
  const text = frame.querySelector<HTMLElement>('[data-sigil-id="text"]')!
  vi.spyOn(frame, 'elementFromPoint').mockReturnValue(text)
  mount
    .querySelector('.sigil-canvas-overlay')!
    .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  expect(text.getAttribute('contenteditable')).toBe('true')
  return text
}

function typeText(text: HTMLElement, value: string): void {
  text.textContent = value
  text.dispatchEvent(new Event('input', { bubbles: true }))
}

function press(text: HTMLElement, options: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { ...options, bubbles: true, cancelable: true })
  text.dispatchEvent(event)
  return event
}

describe('App persistence contract', () => {
  it.each(['API', 'button', 'shortcut'])(
    '%s saves visible text as one undoable change before blur',
    async (source) => {
      const save = vi.fn()
      const { subject, mount } = setup(save)
      const text = await editText(mount)
      const button = mount.querySelector<HTMLButtonElement>('[data-command-id="save"]')!
      typeText(text, '春')
      typeText(text, '春季工作坊')
      expect(subject.toJSON()).toEqual(documentWith())
      expect(subject.engine.canUndo()).toBe(false)
      expect(subject.isDirty()).toBe(true)
      expect(button.disabled).toBe(false)
      expect(mount.querySelector('.sigil-status-dirty')?.textContent).toBe('未儲存')
      if (source === 'API') await subject.save()
      else if (source === 'button') button.click()
      else expect(press(text, { key: 's', metaKey: true }).defaultPrevented).toBe(true)
      await vi.waitFor(() => expect(subject.isDirty()).toBe(false))
      expect(save).toHaveBeenCalledExactlyOnceWith(documentWith('春季工作坊'))
      expect(button.disabled).toBe(true)
      subject.engine.undo()
      expect(subject.toJSON()).toEqual(documentWith())
      expect(subject.engine.canUndo()).toBe(false)
    },
  )

  it('clears draft status on text reversal or Escape without a write or history entry', async () => {
    const save = vi.fn()
    const { subject, mount } = setup(save)
    const text = await editText(mount)
    typeText(text, 'later')
    typeText(text, 'initial')
    expect(subject.isDirty()).toBe(false)
    typeText(text, 'different')
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
    press(text, { key: 'Escape' })
    expect(subject.isDirty()).toBe(false)
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
    expect(subject.engine.canUndo()).toBe(false)
    expect(save).not.toHaveBeenCalled()
  })

  it('can undo two consecutive inline sessions separately back to the saved checkpoint', async () => {
    const { subject, mount } = setup()
    vi.spyOn(Date, 'now').mockReturnValue(1000)
    typeText(await editText(mount), '已儲存標題')
    await subject.save()
    const next = await editText(mount)
    typeText(next, '第二次標題')
    press(next, { key: 'Enter' })
    expect(subject.toJSON()).toEqual(documentWith('第二次標題'))
    subject.engine.undo()
    expect(subject.toJSON()).toEqual(documentWith('已儲存標題'))
    expect(subject.isDirty()).toBe(false)
    subject.engine.undo()
    expect(subject.toJSON()).toEqual(documentWith())
    expect(subject.engine.canUndo()).toBe(false)
  })

  it('only forwards the enabled host save binding and gives it the committed snapshot', async () => {
    let enabled = false
    const save = vi.fn()
    const { subject, mount } = setup(undefined, undefined, [
      {
        id: 'save',
        shortcut: ['mod+shift+s', 's'],
        when: () => enabled,
        run: (ctx) => save(ctx.getDoc()),
      },
    ])
    const text = await editText(mount)
    typeText(text, '自訂儲存')
    const binding = { key: 's', ctrlKey: true, shiftKey: true }
    expect(press(text, binding).defaultPrevented).toBe(false)
    enabled = true
    expect(press(text, { key: 's' }).defaultPrevented).toBe(false)
    for (const key of ['s', 'z', 'c', 'v', 'Backspace']) {
      expect(press(text, { key, ctrlKey: key !== 'Backspace' }).defaultPrevented).toBe(false)
    }
    mount.setAttribute('inert', '')
    expect(press(text, binding).defaultPrevented).toBe(false)
    mount.removeAttribute('inert')
    expect(save).not.toHaveBeenCalled()
    expect(subject.engine.canUndo()).toBe(false)
    expect(press(text, binding).defaultPrevented).toBe(true)
    expect(save).toHaveBeenCalledExactlyOnceWith(documentWith('自訂儲存'))
  })

  it('routes only the configured save from its editable Inspector, preserving native and host fields', async () => {
    const write = vi.fn()
    const { subject, mount } = setup(write, undefined, [
      {
        id: 'save',
        shortcut: ['mod+shift+s', 's'],
        run: (ctx) => ctx.save?.(),
      },
    ])
    subject.engine.select('text')
    const field = mount.querySelector<HTMLInputElement>('.sigil-inspector input')!
    field.focus()
    field.value = '右欄即時標題'
    field.dispatchEvent(new Event('input', { bubbles: true }))
    const binding = { key: 's', metaKey: true, shiftKey: true }
    expect(press(field, { key: 's' }).defaultPrevented).toBe(false)
    expect(press(field, { key: 's', metaKey: true }).defaultPrevented).toBe(false)
    expect(press(field, { key: 'z', metaKey: true }).defaultPrevented).toBe(false)
    field.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    expect(press(field, binding).defaultPrevented).toBe(false)
    field.dispatchEvent(new Event('compositionend', { bubbles: true }))
    expect(press(field, { ...binding, isComposing: true }).defaultPrevented).toBe(false)
    field.readOnly = true
    expect(press(field, binding).defaultPrevented).toBe(false)
    field.readOnly = false
    field.addEventListener('keydown', (event) => event.preventDefault(), { once: true })
    press(field, binding)
    const hostInput = document.createElement('input')
    mount.append(hostInput)
    expect(press(hostInput, binding).defaultPrevented).toBe(false)
    await Promise.resolve()
    expect(write).not.toHaveBeenCalled()
    expect(press(field, binding).defaultPrevented).toBe(true)
    await vi.waitFor(() =>
      expect(write).toHaveBeenCalledExactlyOnceWith(documentWith('右欄即時標題')),
    )
    expect(subject.isDirty()).toBe(false)
    expect(document.activeElement).toBe(field)
  })

  it('captures current canvas text for a copy and keeps the source save checkpoint', async () => {
    const save = vi.fn()
    const hooks = { beforeSave: vi.fn(), afterSave: vi.fn() }
    const { subject, mount } = setup(save, hooks)
    const text = await editText(mount)
    text.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    typeText(text, 'ㄒ')
    expect(() => subject.captureForSave()).toThrow('Inline editing is still in progress')
    expect(text.getAttribute('contenteditable')).toBe('true')
    expect(subject.engine.canUndo()).toBe(false)
    typeText(text, '新版活動')
    text.dispatchEvent(new Event('compositionend', { bubbles: true }))
    expect(subject.toJSON()).toEqual(documentWith())

    const snapshot = subject.captureForSave()
    expect(snapshot).toEqual(documentWith('新版活動'))
    snapshot.root.children![0]!.content = '副本名稱'
    expect(subject.toJSON()).toEqual(documentWith('新版活動'))
    const history = subject.engine.getHistory()
    subject.captureForSave()
    expect(subject.engine.getHistory()).toEqual(history)
    expect(subject.isDirty()).toBe(true)
    expect(save).not.toHaveBeenCalled()
    expect(hooks.beforeSave).not.toHaveBeenCalled()
    expect(hooks.afterSave).not.toHaveBeenCalled()
    subject.engine.undo()
    expect(subject.toJSON()).toEqual(documentWith())
    expect(subject.isDirty()).toBe(false)
  })

  it('retains unfinished composition for IME confirmation and allows a later explicit save', async () => {
    const save = vi.fn()
    const { subject, mount } = setup(save)
    const text = await editText(mount)
    text.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    typeText(text, 'ㄓ')
    expect(press(text, { key: 's', ctrlKey: true }).defaultPrevented).toBe(false)
    await expect(subject.save()).rejects.toThrow()
    expect(save).not.toHaveBeenCalled()
    expect(subject.engine.canUndo()).toBe(false)
    expect(text.getAttribute('contenteditable')).toBe('true')
    typeText(text, '中文')
    text.dispatchEvent(new Event('compositionend', { bubbles: true }))
    expect(press(text, { key: 's', ctrlKey: true, keyCode: 229 }).defaultPrevented).toBe(false)
    await expect(subject.save()).resolves.toEqual(documentWith('中文'))
    expect(save).toHaveBeenCalledExactlyOnceWith(documentWith('中文'))
  })

  it('suspends document shortcuts while its host is inert during a reload', async () => {
    const save = vi.fn()
    const { subject, mount } = setup(save)
    subject.engine.update('text', { content: 'pending' })
    mount.setAttribute('inert', '')

    for (const key of ['z', 's']) {
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true }),
      )
    }
    await Promise.resolve()
    expect(subject.toJSON()).toEqual(documentWith('pending'))
    expect(save).not.toHaveBeenCalled()

    mount.removeAttribute('inert')
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }),
    )
    expect(subject.toJSON()).toEqual(documentWith())
  })

  it('toJSON returns a synchronous snapshot without writing or invoking save hooks', async () => {
    const save = vi.fn()
    const beforeSave = vi.fn()
    const afterSave = vi.fn()
    const { subject } = setup(save, { beforeSave, afterSave })
    subject.engine.update('text', { content: 'changed' })

    const snapshot = subject.toJSON()
    expect(snapshot).toEqual(documentWith('changed'))
    subject.engine.update('text', { content: 'later' })
    await Promise.resolve()

    expect(snapshot).toEqual(documentWith('changed'))
    expect(save).not.toHaveBeenCalled()
    expect(beforeSave).not.toHaveBeenCalled()
    expect(afterSave).not.toHaveBeenCalled()
    expect(subject.isDirty()).toBe(true)
  })

  it('mutating a returned snapshot cannot change the document or its saved state', () => {
    const save = vi.fn()
    const { subject } = setup(save)
    const snapshot = subject.toJSON()
    snapshot.root.children![0]!.content = 'external mutation'
    snapshot.root.children!.push({ id: 'external', type: 'text', content: 'external' })

    expect(subject.toJSON()).toEqual(documentWith())
    expect(subject.isDirty()).toBe(false)
    expect(save).not.toHaveBeenCalled()
  })

  it('Undo and Redo restore dirty state relative to the acknowledged save checkpoint', async () => {
    const save = vi.fn()
    const { subject } = setup(save)
    subject.engine.update('text', { content: 'saved' })
    await subject.save()
    subject.engine.update('text', { style: { color: 'red' } })
    expect(subject.isDirty()).toBe(true)

    await subject.runCommand('undo')
    expect(subject.toJSON()).toEqual(documentWith('saved'))
    expect(subject.isDirty()).toBe(false)
    await subject.runCommand('redo')
    expect(subject.toJSON().root.children?.[0]?.style).toEqual({ color: 'red' })
    expect(subject.isDirty()).toBe(true)
    expect(save).toHaveBeenCalledOnce()
  })

  it('a throwing onSaveError callback cannot replace the original persistence failure', async () => {
    const error = new Error('storage unavailable')
    const save = vi.fn<ProjectStore['save']>().mockRejectedValueOnce(error)
    const onSaveError = vi.fn(() => {
      throw new Error('notification failed')
    })
    const { subject } = setup(save, { onSaveError })
    subject.engine.update('text', { content: 'changed' })

    await expect(subject.save()).rejects.toBe(error)
    expect(onSaveError).toHaveBeenCalledExactlyOnceWith(error, {
      engine: subject.engine,
      doc: documentWith('changed'),
    })
    expect(subject.isDirty()).toBe(true)
    expect(subject.isSaving()).toBe(false)
  })

  it('a toolbar predicate throwing after afterSave cannot reject an acknowledged write', async () => {
    const renderError = new Error('host toolbar failed')
    let failToolbar = false
    const when = vi.fn(() => {
      if (failToolbar) throw renderError
      return true
    })
    const save = vi.fn()
    const onSaveError = vi.fn()
    const mount = document.createElement('div')
    document.body.append(mount)
    const subject = createApp({
      mount,
      doc: documentWith(),
      store: { load: () => null, save },
      commands: [{ id: 'host-action', toolbar: true, when, run: () => {} }],
      hooks: {
        afterSave: () => {
          failToolbar = true
        },
        onSaveError,
      },
    })
    cleanups.push(() => {
      subject.destroy()
      mount.remove()
    })
    subject.engine.update('text', { content: 'changed' })

    await expect(subject.save()).resolves.toEqual(documentWith('changed'))
    expect(save).toHaveBeenCalledExactlyOnceWith(documentWith('changed'))
    expect(
      when.mock.results.some(({ type, value }) => type === 'throw' && value === renderError),
    ).toBe(true)
    expect(onSaveError).not.toHaveBeenCalled()
    expect(subject.isDirty()).toBe(false)
    expect(subject.isSaving()).toBe(false)
  })

  it('a toolbar predicate throwing during failure rendering cannot replace the adapter error', async () => {
    const adapterError = new Error('storage unavailable')
    const renderError = new Error('host toolbar failed')
    let failToolbar = false
    const when = vi.fn(() => {
      if (failToolbar) throw renderError
      return true
    })
    const save = vi.fn(() => {
      failToolbar = true
      throw adapterError
    })
    const onSaveError = vi.fn()
    const mount = document.createElement('div')
    document.body.append(mount)
    const subject = createApp({
      mount,
      doc: documentWith(),
      store: { load: () => null, save },
      commands: [{ id: 'host-action', toolbar: true, when, run: () => {} }],
      hooks: { onSaveError },
    })
    cleanups.push(() => {
      subject.destroy()
      mount.remove()
    })
    subject.engine.update('text', { content: 'changed' })

    await expect(subject.save()).rejects.toBe(adapterError)
    expect(save).toHaveBeenCalledExactlyOnceWith(documentWith('changed'))
    expect(
      when.mock.results.some(({ type, value }) => type === 'throw' && value === renderError),
    ).toBe(true)
    expect(onSaveError).toHaveBeenCalledExactlyOnceWith(adapterError, {
      engine: subject.engine,
      doc: documentWith('changed'),
    })
    expect(subject.isDirty()).toBe(true)
    expect(subject.isSaving()).toBe(false)
  })

  it('save resolves with the persisted document only after the adapter finishes', async () => {
    const gate = deferred<void>()
    const save = vi.fn(() => gate.promise)
    const { subject } = setup(save)
    expect(subject.isDirty()).toBe(false)
    expect(subject.isSaving()).toBe(false)
    subject.engine.update('text', { content: 'changed' })

    let settled = false
    const result = subject.save().then((doc) => {
      settled = true
      return doc
    })
    expect(subject.isSaving()).toBe(true)
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
    expect(settled).toBe(false)
    expect(subject.isDirty()).toBe(true)

    gate.resolve()
    await expect(result).resolves.toEqual(documentWith('changed'))
    expect(subject.isDirty()).toBe(false)
    expect(subject.isSaving()).toBe(false)
  })

  it('serializes writes and captures each requested document before waiting in the queue', async () => {
    const firstGate = deferred<void>()
    const secondGate = deferred<void>()
    const save = vi
      .fn<ProjectStore['save']>()
      .mockImplementationOnce(() => firstGate.promise)
      .mockImplementationOnce(() => secondGate.promise)
    const { subject } = setup(save)
    subject.engine.update('text', { content: 'first' })
    const first = subject.save()
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))

    subject.engine.update('text', { content: 'second' })
    const second = subject.save()
    subject.engine.update('text', { content: 'third' })
    await Promise.resolve()
    expect(save).toHaveBeenCalledTimes(1)

    firstGate.resolve()
    await expect(first).resolves.toEqual(documentWith('first'))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    expect(save.mock.calls.map(([doc]) => doc)).toEqual([
      documentWith('first'),
      documentWith('second'),
    ])
    expect(subject.isDirty()).toBe(true)
    expect(subject.isSaving()).toBe(true)

    secondGate.resolve()
    await expect(second).resolves.toEqual(documentWith('second'))
    expect(subject.isDirty()).toBe(true)
    expect(subject.isSaving()).toBe(false)
    await expect(subject.save()).resolves.toEqual(documentWith('third'))
    expect(subject.isDirty()).toBe(false)
    expect(save).toHaveBeenLastCalledWith(documentWith('third'))
  })

  it.each(['throw', 'reject'] as const)(
    'propagates a store %s, preserves dirty state, and permits a retry',
    async (failure) => {
      const error = new Error('storage unavailable')
      const save = vi.fn<ProjectStore['save']>().mockImplementationOnce(() => {
        if (failure === 'throw') throw error
        return Promise.reject(error)
      })
      const { subject } = setup(save)
      subject.engine.update('text', { content: 'changed' })

      await expect(subject.save()).rejects.toBe(error)
      expect(subject.isDirty()).toBe(true)
      expect(subject.isSaving()).toBe(false)
      await expect(subject.save()).resolves.toEqual(documentWith('changed'))
      expect(save).toHaveBeenCalledTimes(2)
      expect(subject.isDirty()).toBe(false)
    },
  )

  it('continues queued saves after an earlier write rejects', async () => {
    const gate = deferred<void>()
    const error = new Error('first write failed')
    const save = vi.fn<ProjectStore['save']>().mockImplementationOnce(() => gate.promise)
    const { subject } = setup(save)
    subject.engine.update('text', { content: 'first' })
    const first = subject.save()
    const rejected = expect(first).rejects.toBe(error)
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
    subject.engine.update('text', { content: 'second' })
    const second = subject.save()

    gate.reject(error)
    await rejected
    await expect(second).resolves.toEqual(documentWith('second'))
    expect(save.mock.calls.map(([doc]) => doc)).toEqual([
      documentWith('first'),
      documentWith('second'),
    ])
    expect(subject.isDirty()).toBe(false)
    expect(subject.isSaving()).toBe(false)
  })

  it.each(['throw', 'reject'] as const)(
    'a beforeSave %s blocks persistence and leaves the document dirty',
    async (failure) => {
      const error = new Error('validation failed')
      const beforeSave = vi
        .fn<NonNullable<EditorHooks['beforeSave']>>()
        .mockImplementationOnce(() => {
          if (failure === 'throw') throw error
          return Promise.reject(error)
        })
      const save = vi.fn()
      const afterSave = vi.fn()
      const { subject } = setup(save, { beforeSave, afterSave })
      subject.engine.update('text', { content: 'changed' })

      await expect(subject.save()).rejects.toBe(error)
      expect(save).not.toHaveBeenCalled()
      expect(afterSave).not.toHaveBeenCalled()
      expect(subject.isDirty()).toBe(true)
      expect(subject.isSaving()).toBe(false)
      await subject.save()
      expect(save).toHaveBeenCalledOnce()
      expect(subject.isDirty()).toBe(false)
    },
  )

  it('persists and returns the beforeSave transformation without replacing the editing document', async () => {
    const transformed = documentWith('transformed')
    const beforeSave = vi.fn(async () => transformed)
    const afterSave = vi.fn()
    const save = vi.fn()
    const { subject } = setup(save, { beforeSave, afterSave })
    subject.engine.update('text', { content: 'changed' })

    await expect(subject.save()).resolves.toEqual(transformed)
    expect(beforeSave).toHaveBeenCalledWith(documentWith('changed'), { engine: subject.engine })
    expect(save).toHaveBeenCalledWith(transformed)
    expect(afterSave).toHaveBeenCalledWith(transformed, { engine: subject.engine })
    expect(subject.engine.toJSON()).toEqual(documentWith('changed'))
    expect(subject.isDirty()).toBe(false)
  })

  it.each(['throw', 'reject'] as const)(
    'an afterSave %s does not turn a successful write into a failed save',
    async (failure) => {
      const error = new Error('notification failed')
      const afterSave = vi.fn(() => {
        if (failure === 'throw') throw error
        return Promise.reject(error)
      })
      const save = vi.fn()
      const { subject } = setup(save, { afterSave })
      subject.engine.update('text', { content: 'changed' })

      await expect(subject.save()).resolves.toEqual(documentWith('changed'))
      expect(save).toHaveBeenCalledOnce()
      expect(afterSave).toHaveBeenCalledOnce()
      expect(subject.isDirty()).toBe(false)
      expect(subject.isSaving()).toBe(false)
    },
  )

  it('keeps edits made while afterSave is pending dirty', async () => {
    const gate = deferred<void>()
    const afterSave = vi.fn(() => gate.promise)
    const { subject } = setup(vi.fn(), { afterSave })
    subject.engine.update('text', { content: 'saved' })
    const pending = subject.save()
    await vi.waitFor(() => expect(afterSave).toHaveBeenCalledOnce())
    subject.engine.update('text', { content: 'unsaved' })

    gate.resolve()
    await pending
    expect(subject.isDirty()).toBe(true)
    expect(subject.isSaving()).toBe(false)
  })

  it('runCommand(save) waits for persistence and propagates adapter failures', async () => {
    const gate = deferred<void>()
    const error = new Error('storage unavailable')
    const save = vi.fn<ProjectStore['save']>().mockImplementationOnce(() => gate.promise)
    const { subject } = setup(save)
    expect(subject.isSaving()).toBe(false)
    subject.engine.update('text', { content: 'changed' })
    let settled = false
    const command = subject.runCommand('save').finally(() => {
      settled = true
    })
    const rejected = expect(command).rejects.toBe(error)
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
    expect(settled).toBe(false)
    expect(subject.isSaving()).toBe(true)

    gate.reject(error)
    await rejected
    expect(subject.isDirty()).toBe(true)
    await expect(subject.runCommand('save')).resolves.toBe(true)
    expect(subject.isDirty()).toBe(false)
  })

  it('destroy rejects new and queued saves but allows an already submitted write to settle', async () => {
    const gate = deferred<void>()
    const afterSave = vi.fn()
    const save = vi.fn(() => gate.promise)
    const { subject, destroy } = setup(save, { afterSave })
    subject.engine.update('text', { content: 'first' })
    const first = subject.save()
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
    subject.engine.update('text', { content: 'second' })
    const queued = subject.save()
    const rejected = expect(queued).rejects.toThrow()

    destroy()
    await expect(subject.save()).rejects.toThrow()
    gate.resolve()
    await expect(first).resolves.toEqual(documentWith('first'))
    await rejected
    expect(save).toHaveBeenCalledOnce()
    expect(afterSave).not.toHaveBeenCalled()
    expect(subject.isSaving()).toBe(false)
  })

  it('destroy while beforeSave is pending prevents its write and afterSave callback', async () => {
    const gate = deferred<void>()
    const beforeSave = vi.fn(() => gate.promise)
    const afterSave = vi.fn()
    const save = vi.fn()
    const { subject, destroy } = setup(save, { beforeSave, afterSave })
    subject.engine.update('text', { content: 'changed' })
    const pending = subject.save()
    const rejected = expect(pending).rejects.toThrow()
    await vi.waitFor(() => expect(beforeSave).toHaveBeenCalledOnce())

    destroy()
    gate.resolve()
    await rejected
    expect(save).not.toHaveBeenCalled()
    expect(afterSave).not.toHaveBeenCalled()
    expect(subject.isSaving()).toBe(false)
  })

  it('keyboard save consumes persistence rejection and permits a later retry', async () => {
    const error = new Error('storage unavailable')
    const save = vi.fn<ProjectStore['save']>().mockRejectedValueOnce(error)
    const onSaveError = vi.fn(async () => {
      throw new Error('host error notification failed')
    })
    const { subject, mount } = setup(save, { onSaveError })
    expect(subject.isSaving()).toBe(false)
    subject.engine.update('text', { content: 'changed' })
    mount.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }))

    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
    await vi.waitFor(() => expect(subject.isSaving()).toBe(false))
    expect(onSaveError).toHaveBeenCalledExactlyOnceWith(error, {
      engine: subject.engine,
      doc: documentWith('changed'),
    })
    expect(subject.isDirty()).toBe(true)
    await subject.save()
    expect(subject.isDirty()).toBe(false)
  })

  it('the Save button handles a failed write, keeps the retry enabled, and only then reports success', async () => {
    const error = new Error('storage unavailable')
    const save = vi.fn<ProjectStore['save']>().mockRejectedValueOnce(error)
    const { subject, mount } = setup(save)
    expect(subject.isSaving()).toBe(false)
    subject.engine.update('text', { content: 'changed' })
    const button = mount.querySelector<HTMLButtonElement>('button[data-command-id="save"]')!
    button.click()

    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
    await vi.waitFor(() => expect(subject.isSaving()).toBe(false))
    expect(subject.isDirty()).toBe(true)
    expect(button.disabled).toBe(false)
    expect(mount.querySelector('.sigil-status')?.textContent).toContain('存檔失敗')

    button.click()
    await vi.waitFor(() => expect(subject.isDirty()).toBe(false))
    expect(save).toHaveBeenCalledTimes(2)
    expect(button.disabled).toBe(true)
    expect(mount.querySelector('.sigil-status')?.textContent).toContain('已寫入 ProjectStore')
  })
})
