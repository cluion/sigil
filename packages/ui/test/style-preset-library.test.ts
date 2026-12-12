import type { ResponsiveDevice, Style } from '@cluion/sigil-core'
import { afterEach, expect, it, vi } from 'vitest'
import { createStylePresetLibrary } from '../src/style-preset-library.js'
import { createStylePresets, type StylePresetResult } from '../src/style-presets.js'

const cleanup: Array<() => void> = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
})

async function fixture() {
  const container = document.createElement('section')
  document.body.append(container)
  let draft: { device: ResponsiveDevice; values: Style } | undefined
  const use = vi.fn()
  const library = createStylePresetLibrary({ getDraft: () => draft, onUse: use })
  const store = createStylePresets(window, false, library.refresh)
  await store.ready
  library.mount(container, store)
  cleanup.push(() => {
    library.destroy()
    store.destroy()
    container.remove()
  })
  const button = (name: string) =>
    [...container.querySelectorAll('button')].find(
      (el) => el.textContent === name && !el.closest('[hidden]'),
    )!
  const input = () => container.querySelector<HTMLInputElement>('.sigil-preset-editor input')!
  const status = () => container.querySelector('[role=status]')!.textContent
  const select = () => container.querySelector('select')!
  const panel = container.querySelector<HTMLElement>('.sigil-preset-panel')!
  const setDraft = (values?: Style, device: ResponsiveDevice = 'mobile') => {
    draft = values && { device, values }
    library.refresh()
  }
  function submit(name: string) {
    input().value = name
    input().dispatchEvent(new Event('input', { bubbles: true }))
    input().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    )
  }
  return { container, library, store, use, button, input, status, select, panel, setDraft, submit }
}

it('names the copied groups and loads them only on explicit request', async () => {
  const h = await fixture()
  h.button('樣式預設').click()
  expect(h.panel.getAttribute('aria-busy')).toBe('false')
  expect(h.button('儲存為預設').disabled).toBe(true)
  h.setDraft({ color: '#123', padding: '12px' })
  h.button('儲存為預設').click()
  expect(document.activeElement).toBe(h.input())
  expect(h.container.querySelector('.sigil-preset-editor')!.textContent).toContain(
    '手機 · 外觀 · 內外距',
  )
  h.submit('工作坊')
  await vi.waitFor(() => expect(h.select().selectedOptions[0]?.textContent).toBe('工作坊'))
  expect(h.status()).toContain('預設僅保留在這次編輯')
  expect(h.use).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(h.select())
  h.setDraft()
  h.button('載入預設').click()
  await vi.waitFor(() => expect(h.use).toHaveBeenCalledOnce())
  expect(h.use.mock.calls[0]![0]).toMatchObject({
    name: '工作坊',
    device: 'mobile',
    values: { color: '#123', padding: '12px' },
  })
  expect(h.panel.hidden).toBe(true)
  expect(document.activeElement).toBe(h.button('樣式預設'))
})

it('renames, cancels deletion and confirms removal by stable id', async () => {
  const h = await fixture()
  await h.store.add('海報', 'desktop', { color: 'blue' })
  const result = await h.store.add('報名卡', 'tablet', { color: 'red' })
  if (!result.ok) throw new Error('fixture could not create preset')
  h.button('樣式預設').click()
  h.select().value = result.id
  h.select().dispatchEvent(new Event('change'))
  h.button('重新命名').click()
  h.submit('海報')
  await vi.waitFor(() => expect(h.input().getAttribute('aria-invalid')).toBe('true'))
  expect(document.activeElement).toBe(h.input())
  expect(h.input().value).toBe('海報')
  h.submit('工作坊報名')
  await vi.waitFor(() => expect(h.status()).toContain('已將預設改名'))
  expect(h.select().value).toBe(result.id)
  h.button('刪除').click()
  expect(document.activeElement).toBe(h.button('取消'))
  expect(
    document.getElementById(h.button('取消').getAttribute('aria-describedby')!)?.textContent,
  ).toContain('工作坊報名')
  h.button('取消').click()
  expect(h.store.list()).toHaveLength(2)
  h.button('刪除').click()
  h.button('確認刪除').focus()
  h.button('確認刪除').click()
  await vi.waitFor(() => expect(h.status()).toContain('已刪除「工作坊報名」'))
  expect(h.store.list().map((p) => p.name)).toEqual(['海報'])
  expect(document.activeElement).toBe(h.select())
  expect(h.use).not.toHaveBeenCalled()
})

it('replaces the stored declarations and source device only after confirming the comparison', async () => {
  const h = await fixture()
  const added = await h.store.add('報名卡', 'tablet', { color: 'navy', padding: '12px' })
  if (!added.ok) throw new Error('missing fixture')
  await h.store.setPinned(added.id, true)
  h.setDraft({ color: 'teal' })
  h.button('樣式預設').click()
  h.button('更新預設').click()
  const mode = h.container.querySelector<HTMLSelectElement>('.sigil-preset-update select')!
  expect(document.activeElement).toBe(mode)
  mode.value = 'replace'
  mode.dispatchEvent(new Event('change'))
  expect(h.store.list()[0]).toMatchObject({
    device: 'tablet',
    values: { color: 'navy', padding: '12px' },
  })
  expect(h.container.querySelector('.sigil-preset-update [role=status]')?.textContent).toContain(
    '移除 1 項',
  )
  h.button('儲存更新').click()
  await vi.waitFor(() => expect(h.status()).toContain('已更新「報名卡」'))
  expect(h.store.list()).toEqual([
    { id: added.id, name: '報名卡', device: 'mobile', values: { color: 'teal' }, pinned: true },
  ])
  expect(h.use).not.toHaveBeenCalled()
})

it('keeps the name and caret during panel refresh and handles removal from another view', async () => {
  const h = await fixture()
  const added = await h.store.add('原名稱', 'desktop', { padding: '4px' })
  if (!added.ok) throw new Error('missing fixture')
  h.button('樣式預設').click()
  h.button('重新命名').click()
  h.input().value = '新草稿名稱'
  h.input().setSelectionRange(1, 3)
  h.library.detach()
  h.library.mount(h.container, h.store)
  expect(document.activeElement).toBe(h.input())
  expect([h.input().value, h.input().selectionStart, h.input().selectionEnd]).toEqual([
    '新草稿名稱',
    1,
    3,
  ])
  await h.store.remove(added.id)
  expect(h.status()).toContain('已被移除')
  expect(h.container.querySelector('.sigil-preset-editor')?.hasAttribute('hidden')).toBe(true)
  expect(document.activeElement).toBe(h.button('樣式預設'))
})

it('loads a pinned shortcut by ID without changing the dropdown selection until the load succeeds', async () => {
  const h = await fixture()
  const first = await h.store.add('午後配色', 'mobile', { color: 'navy' })
  const second = await h.store.add('告示欄', 'desktop', { padding: '8px' })
  if (!first.ok || !second.ok) throw new Error('missing fixtures')
  h.button('樣式預設').click()
  h.select().value = first.id
  h.select().dispatchEvent(new Event('change'))
  h.button('釘選預設').focus()
  h.button('釘選預設').click()
  await vi.waitFor(() => expect(h.status()).toContain('已釘選「午後配色」'))
  expect(document.activeElement).toBe(h.button('取消釘選'))
  expect(h.use).not.toHaveBeenCalled()
  h.select().value = second.id
  h.select().dispatchEvent(new Event('change'))
  h.button('午後配色').focus()
  h.button('午後配色').click()
  await vi.waitFor(() => expect(h.use).toHaveBeenCalledOnce())
  expect(h.use.mock.calls[0]?.[0].id).toBe(first.id)
  expect(h.panel.hidden).toBe(true)
  h.button('樣式預設').click()
  expect(h.select().value).toBe(first.id)
  h.button('取消釘選').click()
  await vi.waitFor(() => expect(h.status()).toContain('已取消釘選「午後配色」'))
  expect(h.button('午後配色')).toBeUndefined()
  expect(h.select().options).toHaveLength(2)
})

it('blocks duplicate submits and preserves the name when storage rejects a write', async () => {
  const h = await fixture()
  let finish!: (value: StylePresetResult) => void
  const write = vi.spyOn(h.store, 'add').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  h.setDraft({ color: 'maroon' })
  h.button('樣式預設').click()
  h.button('儲存為預設').click()
  h.submit('秋季活動')
  h.submit('秋季活動')
  expect(write).toHaveBeenCalledTimes(1)
  expect(h.button('儲存預設').disabled).toBe(true)
  finish({ ok: false, reason: 'storage' })
  await vi.waitFor(() => expect(h.status()).toContain('瀏覽器儲存空間'))
  expect(h.button('儲存預設').disabled).toBe(false)
  expect(h.input().value).toBe('秋季活動')
})

it('drops a late load when the user has left this panel', async () => {
  const h = await fixture()
  await h.store.add('待載入', 'mobile', { color: 'navy' })
  const [preset] = h.store.list()
  let finish!: (value: typeof preset) => void
  vi.spyOn(h.store, 'get').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  h.button('樣式預設').click()
  h.button('載入預設').click()
  h.button('樣式預設').click()
  h.button('樣式預設').click()
  finish(preset)
  await Promise.resolve()
  expect(h.use).not.toHaveBeenCalled()
  expect(h.panel.hidden).toBe(false)
  expect(h.button('載入預設').disabled).toBe(false)
})

it('requires a new selection when a preset disappears instead of loading its neighbour', async () => {
  const h = await fixture()
  const first = await h.store.add('A', 'desktop', { color: 'navy' })
  const second = await h.store.add('B', 'mobile', { color: 'teal' })
  if (!first.ok || !second.ok) throw new Error('missing fixtures')
  h.button('樣式預設').click()
  expect(h.select().value).toBe('')
  h.select().value = second.id
  h.select().dispatchEvent(new Event('change'))
  h.button('載入預設').focus()
  await h.store.remove(second.id)
  expect(h.select().value).toBe('')
  expect(h.select().selectedOptions[0]!.textContent).toBe('選擇預設')
  expect(document.activeElement).toBe(h.select())
  expect(h.status()).toContain('已被移除')
  for (const name of ['載入預設', '刪除', '重新命名']) expect(h.button(name).disabled).toBe(true)
  h.button('載入預設').click()
  expect(h.use).not.toHaveBeenCalled()
  h.select().value = first.id
  h.select().dispatchEvent(new Event('change'))
  h.button('載入預設').click()
  await vi.waitFor(() => expect(h.use).toHaveBeenCalledOnce())
  expect(h.use.mock.calls[0]?.[0].id).toBe(first.id)
})

it('filters presets across names, devices, groups and declarations while keeping explicit selection', async () => {
  const h = await fixture()
  const desktop = await h.store.add('Morning card', 'desktop', { 'font-size': '18px' })
  const mobile = await h.store.add('Morning card narrow', 'mobile', { 'border-radius': '12px' })
  if (!desktop.ok || !mobile.ok) throw new Error('missing fixtures')
  h.button('樣式預設').click()
  h.select().value = desktop.id
  h.select().dispatchEvent(new Event('change'))
  const query = h.container.querySelector<HTMLInputElement>('input[type=search]')!
  const status = h.container.querySelector('.sigil-preset-search-status')!
  const search = (text: string) => {
    query.value = text
    query.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const key = (key: string) =>
    query.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  query.focus()
  query.dispatchEvent(new Event('compositionstart'))
  search('ＭＯＲＮＩＮＧ 手機 外觀 radius')
  expect(h.select().value).toBe(desktop.id)
  query.dispatchEvent(new Event('compositionend'))
  expect([...h.select().options].map((option) => option.value)).toEqual(['', mobile.id])
  expect(status.textContent).toBe('找到 1 個預設')
  expect(h.button('載入預設').disabled).toBe(true)
  key('ArrowDown')
  expect(document.activeElement).toBe(h.select())
  expect(h.use).not.toHaveBeenCalled()

  query.focus()
  search('找不到')
  expect(h.select().closest('[hidden]')).not.toBeNull()
  expect(status.textContent).toContain('找不到符合的預設')
  key('Escape')
  expect(query.value).toBe('')
  expect(h.select().value).toBe(desktop.id)
  expect(document.activeElement).toBe(query)

  search('narrow')
  h.select().value = mobile.id
  h.select().dispatchEvent(new Event('change'))
  h.button('重新命名').click()
  h.submit('入場卡')
  await vi.waitFor(() => expect(h.status()).toContain('已將預設改名'))
  expect(query.value).toBe('')
  expect(h.select().value).toBe(mobile.id)
  expect(document.activeElement).toBe(h.select())
  expect(h.use).not.toHaveBeenCalled()
})

it('saves the device and exact declaration values captured when the naming form opened', async () => {
  const h = await fixture()
  const copied = { color: 'teal', padding: '5px' }
  h.setDraft(copied)
  h.button('樣式預設').click()
  h.button('儲存為預設').click()
  copied.color = 'red'
  h.setDraft({ color: 'maroon' }, 'desktop')
  expect(h.container.querySelector('.sigil-preset-editor')!.textContent).toContain(
    '手機 · 外觀 · 內外距',
  )
  h.submit('原來的手機外觀')
  await vi.waitFor(() => expect(h.status()).toContain('已儲存'))
  expect(h.store.list()[0]).toMatchObject({
    device: 'mobile',
    values: { color: 'teal', padding: '5px' },
  })
  expect(document.activeElement).toBe(h.select())
  h.button('儲存為預設').click()
  expect(h.container.querySelector('.sigil-preset-editor')!.textContent).toContain('桌面 · 外觀')
  h.submit('最新桌面色')
  await vi.waitFor(() => expect(h.store.list()).toHaveLength(2))
  expect(h.store.list().find((item) => item.name === '最新桌面色')).toMatchObject({
    device: 'desktop',
    values: { color: 'maroon' },
  })
})

it('retains a typed new name if another view has just renamed the same preset', async () => {
  const h = await fixture()
  const result = await h.store.add('Original', 'desktop', { color: 'navy' })
  if (!result.ok) throw new Error('missing fixture')
  h.button('樣式預設').click()
  h.button('重新命名').click()
  h.input().value = '我的名稱'
  await h.store.rename(result.id, '其他視窗的新名稱')
  expect(h.status()).toContain('其他視窗的新名稱')
  expect(h.input().value).toBe('我的名稱')
  expect(document.activeElement).toBe(h.input())
  h.submit('我的名稱')
  await vi.waitFor(() => expect(h.store.list()[0]?.name).toBe('我的名稱'))
})
