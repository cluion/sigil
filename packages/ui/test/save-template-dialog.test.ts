import { createEngine, createI18n, type TemplateDef } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  openSaveTemplateDialog,
  type SaveTemplateDialogOptions,
  type TemplateSaveResult,
} from '../src/index.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
function fixture(
  opts: Partial<Omit<SaveTemplateDialogOptions, 'mount' | 'engine' | 'trigger'>> = {},
) {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'root',
        type: 'section',
        children: [
          {
            id: 'card',
            type: 'section',
            name: '週末版畫卡',
            children: [
              { id: 'title', type: 'text', content: '春日' },
              { id: 'action', type: 'button', content: '報名' },
            ],
          },
          { id: 'other', type: 'text', content: '獨立元件' },
        ],
      },
    },
  })
  engine.select('card')
  const mount = document.createElement('div'),
    trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  trigger.focus()
  const saveWithResult = vi
    .fn<(template: TemplateDef) => Promise<TemplateSaveResult>>()
    .mockResolvedValue('saved')
  const reloadSaved = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true)
  const onReveal = vi.fn()
  const handle = openSaveTemplateDialog({
    mount,
    engine,
    trigger,
    library: { saveWithResult, reloadSaved },
    onReveal,
    ...opts,
  })
  cleanups.push(() => {
    handle.close()
    mount.remove()
    engine.destroy()
  })
  const dialog = mount.querySelector('dialog')!,
    form = dialog.querySelector('form')!,
    status = dialog.querySelector('[role=status][aria-atomic=true]')!
  const [name, category] = dialog.querySelectorAll<HTMLInputElement>('input[type=text]')
  function button(label: string) {
    return [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => !b.hidden && b.textContent === label,
    )!
  }
  function submit() {
    form.requestSubmit()
  }
  return {
    handle,
    mount,
    trigger,
    engine,
    saveWithResult,
    reloadSaved,
    onReveal,
    dialog,
    form,
    status,
    name: name!,
    category: category!,
    button,
    submit,
  }
}
describe('save template dialog', () => {
  it('describes the captured subtree without writing it and returns focus on cancel', async () => {
    const h = fixture()
    expect(h.dialog.open).toBe(true)
    expect(h.dialog.querySelector('.sigil-template-source')!.textContent).toContain(
      '週末版畫卡3 個元件',
    )
    expect(h.name.value).toBe('週末版畫卡')
    expect(document.activeElement).toBe(h.name)
    expect([h.name.selectionStart, h.name.selectionEnd]).toEqual([0, 5])
    h.button('取消').click()
    await h.handle.settled
    expect(h.saveWithResult).not.toHaveBeenCalled()
    expect(h.onReveal).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(h.trigger)
  })
  it('saves a detached copy with trimmed metadata and reveals the exact template after focus returns', async () => {
    const h = fixture()
    const doc = JSON.stringify(h.engine.toJSON())
    h.onReveal.mockImplementation(() => {
      expect(h.dialog.isConnected).toBe(false)
      expect(document.activeElement).toBe(h.trigger)
    })
    h.name.value = '  <b>晚場</b> $&  '
    h.category.value = '  活動  '
    h.submit()
    await h.handle.settled
    const template = h.saveWithResult.mock.calls[0]![0]
    expect(template).toMatchObject({
      label: '<b>晚場</b> $&',
      category: '活動',
      node: h.engine.getTree().children![0],
    })
    expect(template.node).not.toBe(h.engine.getTree().children![0])
    expect(template.node.children).not.toBe(h.engine.getTree().children![0]!.children)
    expect(JSON.stringify(h.engine.toJSON())).toBe(doc)
    expect(h.engine.getHistory().entries).toHaveLength(1)
    expect(h.status.textContent).toBe('已儲存「<b>晚場</b> $&」。')
    expect(h.status.querySelector('b')).toBeNull()
    expect(h.dialog.open).toBe(true)
    h.button('在區塊庫查看').click()
    expect(h.onReveal).toHaveBeenCalledExactlyOnceWith(template.id)
  })
  it('keeps the same ID and correctable inputs after a rejected save without settling or writing twice', async () => {
    const h = fixture()
    let settled = false
    void h.handle.settled.then(() => {
      settled = true
    })
    h.name.value = '   '
    h.submit()
    expect(h.name.getAttribute('aria-invalid')).toBe('true')
    expect(h.status.textContent).toBe('請輸入範本名稱。')
    expect(h.saveWithResult).not.toHaveBeenCalled()
    h.name.value = '第一版'
    h.category.value = ' 海報 '
    const pending = deferred<TemplateSaveResult>()
    h.saveWithResult.mockReturnValueOnce(pending.promise)
    h.submit()
    h.submit()
    expect(h.saveWithResult).toHaveBeenCalledOnce()
    expect(h.name.readOnly).toBe(true)
    pending.reject(new Error('private adapter error'))
    await vi.waitFor(() => expect(h.name.readOnly).toBe(false))
    expect(h.status.textContent).toContain('範本儲存失敗')
    expect(h.status.textContent).not.toContain('private adapter')
    expect([h.name.value, h.category.value]).toEqual(['第一版', ' 海報 '])
    expect(settled).toBe(false)
    h.name.value = '修正版'
    h.category.value = '  '
    h.submit()
    await h.handle.settled
    const [a, b] = h.saveWithResult.mock.calls.map((c) => c[0])
    expect(b!.id).toBe(a!.id)
    expect(b!.label).toBe('修正版')
    expect(b).not.toHaveProperty('category')
    h.button('完成').click()
    expect(h.onReveal).not.toHaveBeenCalled()
  })
  it('distinguishes a saved template from a list failure and retries only the same ID in the library', async () => {
    const h = fixture()
    h.saveWithResult.mockResolvedValueOnce('saved-needs-reload')
    h.submit()
    await h.handle.settled
    expect(h.status.textContent).toContain('已儲存「週末版畫卡」。請重新載入區塊庫')
    expect(h.button('在區塊庫查看')).toBeUndefined()
    const pending = deferred<boolean>()
    h.reloadSaved.mockReturnValueOnce(pending.promise)
    const retry = h.button('重新載入區塊庫')
    retry.click()
    retry.click()
    expect(h.reloadSaved).toHaveBeenCalledOnce()
    pending.resolve(false)
    await vi.waitFor(() => expect(retry.disabled).toBe(false))
    retry.click()
    await vi.waitFor(() => expect(h.button('在區塊庫查看')).toBeDefined())
    const id = h.saveWithResult.mock.calls[0]![0].id
    expect(h.reloadSaved.mock.calls).toEqual([[id], [id]])
    expect(h.saveWithResult).toHaveBeenCalledOnce()
    h.button('在區塊庫查看').click()
    expect(h.onReveal).toHaveBeenCalledExactlyOnceWith(id)
  })
  it.each(['selection', 'subtree'] as const)(
    'shows a stale source and prevents unintended writes after a %s change',
    async (change) => {
      const h = fixture()
      h.engine.update('other', { content: 'unrelated' })
      expect(h.button('儲存範本').disabled).toBe(false)
      if (change === 'selection') {
        h.engine.select('other')
        h.engine.select('card')
      } else h.engine.update('title', { content: 'changed' })
      expect(h.button('儲存範本').disabled).toBe(true)
      expect(h.status.textContent).toContain('來源元件或選取已變更')
      h.submit()
      expect(h.saveWithResult).not.toHaveBeenCalled()
      h.handle.close()
      await h.handle.settled
    },
  )
  it.each(['saved', 'failed'] as const)(
    'ignores a late %s result once the host has closed the dialog',
    async (result) => {
      const h = fixture()
      const pending = deferred<TemplateSaveResult>()
      h.saveWithResult.mockReturnValue(pending.promise)
      h.submit()
      h.button('關閉').click()
      await h.handle.settled
      const outside = document.createElement('button')
      h.mount.append(outside)
      outside.focus()
      pending.resolve(result)
      await Promise.resolve()
      expect(document.activeElement).toBe(outside)
      expect(h.dialog.isConnected).toBe(false)
      expect(h.onReveal).not.toHaveBeenCalled()
    },
  )
  it('keeps typed text across locale updates and composition Enter/Escape', async () => {
    const i18n = createI18n({ zh: {}, en: { 'save_template.name': 'Name this pattern' } }, 'zh')
    const h = fixture({ i18n })
    h.name.value = '草稿'
    h.name.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    h.name.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    h.submit()
    h.dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(h.dialog.open).toBe(true)
    h.name.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
    h.submit()
    expect(h.saveWithResult).not.toHaveBeenCalled()
    i18n.setLocale('en')
    expect(h.name.labels?.[0]?.textContent).toBe('Name this pattern')
    expect(h.name.value).toBe('草稿')
    expect(h.dialog.querySelector('.sigil-template-source')!.textContent).toContain('3 components')
    await new Promise((resolve) => setTimeout(resolve, 5))
    h.submit()
    await h.handle.settled
    expect(h.status.textContent).toBe('Saved “草稿”.')
  })
  it('guards against programmatic saves on a host suspended after opening', async () => {
    const h = fixture()
    h.mount.setAttribute('inert', '')
    h.submit()
    expect(h.saveWithResult).not.toHaveBeenCalled()
    h.handle.close()
    await h.handle.settled
  })
})

const savedCard: TemplateDef = {
  id: 'card-template',
  label: '活動卡',
  category: '週末',
  icon: 'card',
  node: { id: 'old', type: 'text', content: '舊場次' },
}

function updateFixture() {
  const listForUpdate = vi.fn<() => Promise<TemplateDef[]>>().mockResolvedValue([savedCard])
  const updateWithResult = vi
    .fn<NonNullable<SaveTemplateDialogOptions['library']['updateWithResult']>>()
    .mockResolvedValue('saved')
  const saveWithResult = vi.fn<() => Promise<TemplateSaveResult>>().mockResolvedValue('saved')
  const reloadSaved = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)
  const h = fixture({ library: { listForUpdate, updateWithResult, saveWithResult, reloadSaved } })
  const update = h.dialog.querySelector<HTMLInputElement>('input[value=update]')!
  const create = h.dialog.querySelector<HTMLInputElement>('input[value=new]')!
  const select = h.dialog.querySelector('select')!
  const filter = h.dialog.querySelector<HTMLInputElement>('input[type=search]')!
  function choose(id = savedCard.id) {
    select.value = id
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }
  return {
    ...h,
    update,
    create,
    select,
    filter,
    choose,
    listForUpdate,
    updateWithResult,
    saveWithResult,
    reloadSaved,
  }
}
describe('update a saved template', () => {
  it('requires an explicit destination, passes its snapshot and a detached subtree, and reveals the same ID', async () => {
    const h = updateFixture()
    expect(h.create.checked).toBe(true)
    expect(h.listForUpdate).not.toHaveBeenCalled()
    h.name.value = '新增草稿'
    h.update.click()
    await vi.waitFor(() => expect(h.select.disabled).toBe(false))
    expect(h.select.options[1]!.textContent).toBe('活動卡 · 週末')
    expect(h.select.value).toBe('')
    h.submit()
    expect(h.updateWithResult).not.toHaveBeenCalled()
    h.choose()
    const subtree = h.engine.getTree().children![0]!
    h.submit()
    h.submit()
    await h.handle.settled
    expect(h.updateWithResult).toHaveBeenCalledOnce()
    const [expected, candidate, preflight] = h.updateWithResult.mock.calls[0]!
    expect(expected).toEqual(savedCard)
    expect(candidate).toEqual(subtree)
    expect(candidate.children).not.toBe(subtree.children)
    expect(preflight).toBeTypeOf('function')
    expect(h.status.textContent).toBe('已更新「活動卡」。')
    h.button('在區塊庫查看').click()
    expect(h.onReveal).toHaveBeenCalledExactlyOnceWith('card-template')
    expect(h.saveWithResult).not.toHaveBeenCalled()
    expect(h.engine.canUndo()).toBe(false)
  })
  it('retains a new-template draft through empty and failed list loads and ignores an old list response', async () => {
    const h = updateFixture()
    const oldList = deferred<TemplateDef[]>()
    h.listForUpdate
      .mockReturnValueOnce(oldList.promise)
      .mockRejectedValueOnce(Error('private detail'))
      .mockResolvedValueOnce([])
    h.name.value = '草稿'
    h.category.value = '活動'
    h.update.click()
    expect(h.status.textContent).toBe('正在載入可更新的範本…')
    h.create.click()
    expect([h.name.value, h.category.value]).toEqual(['草稿', '活動'])
    h.update.click()
    await vi.waitFor(() => expect(h.status.textContent).toBe('無法載入已儲存的範本。'))
    h.button('重新載入範本').click()
    await vi.waitFor(() => expect(h.status.textContent).toContain('目前沒有已儲存的範本'))
    oldList.resolve([savedCard])
    await Promise.resolve()
    expect(h.select.disabled).toBe(true)
    h.submit()
    expect(h.updateWithResult).not.toHaveBeenCalled()
    h.create.click()
    expect(h.name.value).toBe('草稿')
  })
  it('clears a changed destination and reloads it for a fresh choice before updating again', async () => {
    const h = updateFixture()
    h.updateWithResult.mockResolvedValueOnce('stale').mockResolvedValueOnce('saved-needs-reload')
    h.listForUpdate
      .mockResolvedValueOnce([savedCard])
      .mockResolvedValueOnce([{ ...savedCard, label: '新版活動卡' }])
    h.update.click()
    await vi.waitFor(() => expect(h.select.disabled).toBe(false))
    h.choose()
    h.submit()
    await vi.waitFor(() => expect(h.status.textContent).toContain('所選範本已變更或移除'))
    h.submit()
    expect(h.updateWithResult).toHaveBeenCalledTimes(1)
    h.button('重新載入範本').click()
    await vi.waitFor(() => expect(h.select.disabled).toBe(false))
    expect(h.select.value).toBe('')
    h.choose()
    h.submit()
    await h.handle.settled
    expect(h.status.textContent).toContain('已更新「新版活動卡」。請重新載入區塊庫')
    h.button('重新載入區塊庫').click()
    await vi.waitFor(() => expect(h.status.textContent).toBe('已更新「新版活動卡」。'))
    expect(h.reloadSaved).toHaveBeenCalledExactlyOnceWith(savedCard.id)
    expect(h.updateWithResult).toHaveBeenCalledTimes(2)
  })
  it('distinguishes same-name and same-category targets while retaining their actual IDs', async () => {
    const h = updateFixture()
    h.listForUpdate.mockResolvedValueOnce([
      savedCard,
      { ...savedCard, id: 'evening', node: { ...savedCard.node, content: '夜間' } },
      { ...savedCard, id: 'another-old' },
    ])
    h.update.click()
    await vi.waitFor(() => expect(h.select.disabled).toBe(false))
    expect([...h.select.options].slice(1).map((option) => option.textContent)).toEqual([
      '活動卡 · 週末 · 舊場次 · card-template',
      '活動卡 · 週末 · 夜間',
      '活動卡 · 週末 · 舊場次 · another-old',
    ])
    h.choose('another-old')
    h.submit()
    await h.handle.settled
    expect(h.updateWithResult.mock.calls[0]![0].id).toBe('another-old')
  })
  it('refuses the pending write if the source selection changed and came back', async () => {
    const h = updateFixture()
    const pending = deferred<'stale'>()
    h.updateWithResult.mockReturnValueOnce(pending.promise)
    h.update.click()
    await vi.waitFor(() => expect(h.select.disabled).toBe(false))
    h.choose()
    h.submit()
    const canWrite = h.updateWithResult.mock.calls[0]![2]!
    expect(canWrite()).toBe(true)
    h.engine.select('other')
    h.engine.select('card')
    expect(canWrite()).toBe(false)
    pending.resolve('stale')
    await vi.waitFor(() => expect(h.status.textContent).toContain('來源元件或選取已變更'))
    expect(h.button('更新範本').disabled).toBe(true)
  })
  it('searches a longer list by category, clears a filtered-out target and keeps Enter from writing', async () => {
    const h = updateFixture()
    h.listForUpdate.mockResolvedValueOnce(
      Array.from({ length: 14 }, (_, i) => ({
        ...savedCard,
        id: 'template-' + i,
        category: 'Cat-' + i,
      })),
    )
    h.update.click()
    await vi.waitFor(() => expect(h.select.disabled).toBe(false))
    h.choose('template-7')
    h.filter.value = 'cat-13'
    h.filter.dispatchEvent(new Event('input', { bubbles: true }))
    expect(h.select.options).toHaveLength(2)
    expect(h.button('更新範本').disabled).toBe(true)
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    h.filter.dispatchEvent(enter)
    expect(enter.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(h.select)
    expect(h.updateWithResult).not.toHaveBeenCalled()
    h.choose('template-13')
    h.updateWithResult.mockResolvedValueOnce('failed')
    h.submit()
    await vi.waitFor(() => expect(h.status.textContent).toContain('範本更新失敗'))
    expect(h.select.value).toBe('template-13')
    expect(h.filter.value).toBe('cat-13')
  })
})
