import { describe, expect, it, vi, type Mock } from 'vitest'
import { createI18n, type TemplateDef, type TemplateStore } from '@cluion/sigil-core'
import {
  createTemplateLibraryController,
  type BlockDef,
  type BlocksPanelHandle,
  type BlocksPanelStatus,
} from '../src/index.js'

function template(id: string, label: string): TemplateDef {
  return { id, label, node: { id: `node-${id}`, type: 'section', children: [] } }
}

function mapTemplate(value: TemplateDef): BlockDef {
  return {
    id: `template:${value.id}`,
    label: value.label,
    create: () => value.node,
  }
}

function panelStub(): BlocksPanelHandle & {
  reload: Mock<BlocksPanelHandle['reload']>
  setStatus: Mock<BlocksPanelHandle['setStatus']>
} {
  return {
    destroy: vi.fn(),
    reload: vi.fn<BlocksPanelHandle['reload']>(),
    setStatus: vi.fn<BlocksPanelHandle['setStatus']>(),
  }
}

function lastStatus(panel: ReturnType<typeof panelStub>): BlocksPanelStatus | null {
  return panel.setStatus.mock.calls.at(-1)?.[0] as BlocksPanelStatus | null
}

describe('createTemplateLibraryController', () => {
  it('runtime locale 切換更新進行中與失敗狀態，destroy 後停止更新', async () => {
    let rejectList!: (reason?: unknown) => void
    const request = new Promise<TemplateDef[]>((_resolve, reject) => {
      rejectList = reject
    })
    const i18n = createI18n({
      zh: {},
      en: {
        'blocks.templates_loading': 'Loading templates…',
        'blocks.templates_load_failed': 'Failed to load templates',
        'blocks.retry': 'Retry',
      },
    })
    const panel = panelStub()
    const controller = createTemplateLibraryController({
      store: { list: () => request, save: vi.fn() },
      panel,
      mapTemplate,
      i18n,
    })

    const loading = controller.reload()
    expect(lastStatus(panel)?.message).toBe('正在載入範本…')

    i18n.setLocale('en')
    expect(lastStatus(panel)?.message).toBe('Loading templates…')

    rejectList(new Error('failed'))
    expect(await loading).toBe(false)
    expect(lastStatus(panel)).toMatchObject({
      message: 'Failed to load templates',
      retryLabel: 'Retry',
    })

    controller.destroy()
    i18n.setLocale('zh')
    expect(lastStatus(panel)?.message).toBe('Failed to load templates')
  })

  it('載入範本並與 Record blocks 正確合併', async () => {
    let resolveList!: (templates: TemplateDef[]) => void
    const store: TemplateStore = {
      list: () =>
        new Promise((resolve) => {
          resolveList = resolve
        }),
      save: vi.fn(),
    }
    const panel = panelStub()
    const controller = createTemplateLibraryController({
      store,
      blocks: { Text: () => ({ id: 'text', type: 'text' }) },
      panel,
      mapTemplate,
    })

    const loading = controller.reload()
    expect(lastStatus(panel)).toEqual({ kind: 'loading', message: '正在載入範本…' })
    resolveList([template('hero', 'Hero')])
    expect(await loading).toBe(true)

    const merged = panel.reload.mock.calls[0]![0] as BlockDef[]
    expect(merged.map(({ id }) => id)).toEqual(['Text', 'template:hero'])
    expect(lastStatus(panel)).toBeNull()
  })

  it('rename 以相同 id save，remove capability 存在時刪除並 reload', async () => {
    let templates = [template('hero', 'Hero')]
    const save = vi.fn((next: TemplateDef) => {
      templates = templates.map((value) => (value.id === next.id ? next : value))
    })
    const remove = vi.fn((id: string) => {
      templates = templates.filter((value) => value.id !== id)
    })
    const panel = panelStub()
    const controller = createTemplateLibraryController({
      store: { list: () => templates, save, remove },
      panel,
      mapTemplate,
    })
    await controller.reload()

    const actions = controller.itemActions(mapTemplate(templates[0]!))!
    await actions.rename?.('新名稱')
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: 'hero', label: '新名稱' }))
    expect((panel.reload.mock.calls.at(-1)?.[0] as BlockDef[]).map(({ label }) => label)).toEqual([
      '新名稱',
    ])

    await actions.remove?.()
    expect(remove).toHaveBeenCalledWith('hero')
    expect(panel.reload.mock.calls.at(-1)?.[0]).toEqual([])
  })

  it('沒有 remove capability 時不提供刪除動作', async () => {
    const value = template('hero', 'Hero')
    const controller = createTemplateLibraryController({
      store: { list: () => [value], save: vi.fn() },
      panel: panelStub(),
      mapTemplate,
    })
    await controller.reload()

    const actions = controller.itemActions(mapTemplate(value))!
    expect(actions.rename).toBeTypeOf('function')
    expect(actions.remove).toBeUndefined()
  })

  it('list 失敗顯示 retry，重試成功後清除狀態', async () => {
    let attempts = 0
    const panel = panelStub()
    const controller = createTemplateLibraryController({
      store: {
        list: async () => {
          attempts += 1
          if (attempts === 1) throw new Error('list failed')
          return [template('hero', 'Hero')]
        },
        save: vi.fn(),
      },
      panel,
      mapTemplate,
    })

    expect(await controller.reload()).toBe(false)
    const failed = lastStatus(panel)!
    expect(failed).toMatchObject({ kind: 'error', message: '範本載入失敗' })
    failed.retry?.()

    await vi.waitFor(() => expect(panel.reload).toHaveBeenCalledOnce())
    expect(attempts).toBe(2)
    expect(lastStatus(panel)).toBeNull()
  })

  it('save 與 remove 失敗保留重試上下文', async () => {
    let templates = [template('hero', 'Hero')]
    let saveAttempts = 0
    let removeAttempts = 0
    const save = vi.fn((next: TemplateDef) => {
      saveAttempts += 1
      if (saveAttempts === 1) throw new Error('save failed')
      templates = [next]
    })
    const remove = vi.fn(() => {
      removeAttempts += 1
      if (removeAttempts === 1) throw new Error('remove failed')
      templates = []
    })
    const panel = panelStub()
    const controller = createTemplateLibraryController({
      store: { list: () => templates, save, remove },
      panel,
      mapTemplate,
    })
    await controller.reload()

    const actions = controller.itemActions(mapTemplate(templates[0]!))!
    await actions.rename?.('重試名稱')
    expect(lastStatus(panel)).toMatchObject({ kind: 'error', message: '範本儲存失敗' })
    lastStatus(panel)?.retry?.()
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    expect(save.mock.calls[1]?.[0]).toEqual(expect.objectContaining({ label: '重試名稱' }))

    const refreshedActions = controller.itemActions(mapTemplate(templates[0]!))!
    await refreshedActions.remove?.()
    expect(lastStatus(panel)).toMatchObject({ kind: 'error', message: '範本刪除失敗' })
    lastStatus(panel)?.retry?.()
    await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(2))
    expect(templates).toEqual([])
    await vi.waitFor(() => expect(lastStatus(panel)).toBeNull())
  })

  it('表單寫入後清單失敗或尚未含新 id，區塊庫與表單都只重讀同一次清單', async () => {
    const saved = template('new', '新範本')
    const save = vi.fn()
    let listResult: () => Promise<TemplateDef[]> = async () => {
      throw Error('offline')
    }
    const list = vi.fn(() => listResult())
    const panel = panelStub()
    const controller = createTemplateLibraryController({
      store: { save, list },
      panel,
      mapTemplate,
    })
    expect(await controller.saveWithResult(saved)).toBe('saved-needs-reload')
    const staleRetry = lastStatus(panel)!.retry!
    listResult = async () => [template('same-label', '新範本')]
    expect(await controller.reloadSaved(saved.id)).toBe(false)
    expect(panel.reload).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'template:same-label' }),
    ])
    staleRetry()
    expect(list).toHaveBeenCalledTimes(2)
    let resolve!: (items: TemplateDef[]) => void
    listResult = () =>
      new Promise((done) => {
        resolve = done
      })
    lastStatus(panel)!.retry!()
    const second = controller.reloadSaved(saved.id)
    expect(list).toHaveBeenCalledTimes(3)
    resolve([saved])
    expect(await second).toBe(true)
    expect(save).toHaveBeenCalledOnce()
    expect(lastStatus(panel)).toBeNull()
    controller.destroy()
    expect(await controller.reloadSaved(saved.id)).toBe(false)
  })

  it('表單寫失敗只允許作者在表單重試；舊 save 仍以清單重整完成回報 boolean', async () => {
    const item = template('one', '範本')
    const save = vi.fn().mockRejectedValueOnce(Error('failed')).mockResolvedValue(undefined)
    const list = vi.fn<() => TemplateDef[]>().mockReturnValue([item])
    const panel = panelStub()
    const controller = createTemplateLibraryController({
      store: { list, save },
      panel,
      mapTemplate,
    })
    expect(await controller.saveWithResult(item)).toBe('failed')
    expect(list).not.toHaveBeenCalled()
    expect(lastStatus(panel)?.retry).toBeUndefined()
    expect(await controller.saveWithResult(item)).toBe('saved')
    list.mockImplementationOnce(() => {
      throw Error('offline')
    })
    expect(await controller.save(item)).toBe(false)
    lastStatus(panel)!.retry!()
    await vi.waitFor(() => expect(lastStatus(panel)).toBeNull())
    expect(save).toHaveBeenCalledTimes(3)
    expect(list).toHaveBeenCalledTimes(3)
  })

  it('新版清單已取代或元件已卸載時，晚完成的成功寫入仍正確回報已儲存，不覆蓋清單', async () => {
    for (const destroy of [false, true]) {
      let release!: () => void
      const panel = panelStub()
      const list = vi.fn(() => [template('other', '其他')])
      const controller = createTemplateLibraryController({
        store: {
          list,
          save: () =>
            new Promise<void>((done) => {
              release = done
            }),
        },
        panel,
        mapTemplate,
      })
      const request = controller.saveWithResult(template('late', '較晚完成'))
      if (destroy) controller.destroy()
      else await controller.reload()
      release()
      expect(await request).toBe('saved-needs-reload')
      expect(list).toHaveBeenCalledTimes(destroy ? 0 : 1)
      expect(panel.reload).toHaveBeenCalledTimes(destroy ? 0 : 1)
    }
  })

  it('更新同名範本時保留指定 id 的分類與圖示，舊的改名操作也保留新版內容', async () => {
    const original = { ...template('a', '卡片'), category: '報名', icon: 'calendar' }
    const other = template('b', '卡片')
    let items: TemplateDef[] = [original, other]
    const store: TemplateStore = {
      list: () => structuredClone(items),
      save: (value) => {
        items = items.map((item) => (item.id === value.id ? value : item))
      },
    }
    const panel = panelStub()
    const library = createTemplateLibraryController({ store, panel, mapTemplate })
    await library.reload()
    const rename = library.itemActions(mapTemplate(original))!.rename!
    const [target] = await library.listForUpdate()
    const source = {
      id: 'new',
      type: 'section',
      children: [{ id: 'p', type: 'text', content: '週六' }],
    }
    expect(await library.updateWithResult(target!, source)).toBe('saved')
    expect(items).toEqual([{ ...original, node: source }, other])
    expect((panel.reload.mock.calls.at(-1)![0] as BlockDef[])[0]!.create()).toEqual(source)
    source.children[0]!.content = '工作區繼續改'
    await rename('新版卡片')
    expect(items[0]).toMatchObject({ label: '新版卡片', node: { children: [{ content: '週六' }] } })
  })

  it('讀取單獨快照，拒絕已刪除、被原地修改或來源失效的範本', async () => {
    const original = template('a', '原稿')
    const save = vi.fn()
    let items = [original]
    const library = createTemplateLibraryController({
      store: { list: () => items, save },
      panel: panelStub(),
      mapTemplate,
    })
    const [target] = await library.listForUpdate()
    original.node.content = '他處的變更'
    expect(target!.node.content).toBeUndefined()
    expect(await library.updateWithResult(target!, template('new', '').node)).toBe('stale')
    items = []
    expect(await library.updateWithResult(target!, template('new', '').node)).toBe('stale')
    items = [original]
    const [updatedTarget] = await library.listForUpdate()
    let live = true
    const updating = library.updateWithResult(updatedTarget!, template('new', '').node, () => live)
    live = false
    expect(await updating).toBe('stale')
    expect(save).not.toHaveBeenCalled()
  })

  it('同 id 仍是舊內容時，重新載入只重讀清單，不重複寫入', async () => {
    const old = template('stay', '每日時段')
    const source = { id: 'new', type: 'text', content: '下午' }
    let item: TemplateDef = old
    const save = vi.fn()
    const panel = panelStub()
    const library = createTemplateLibraryController({
      store: { list: () => [item], save },
      panel,
      mapTemplate,
    })
    const inserted = () => (panel.reload.mock.calls.at(-1)![0] as BlockDef[])[0]!.create()
    await library.reload()
    expect(inserted()).toEqual(old.node)
    expect(await library.updateWithResult(old, source)).toBe('saved-needs-reload')
    expect(inserted()).toEqual(source)
    expect((await library.listForUpdate())[0]!.node).toEqual(source)
    expect(await library.reloadSaved(old.id)).toBe(false)
    expect(await library.updateWithResult(old, source)).toBe('stale')
    item = structuredClone({ ...old, node: source })
    expect(await library.reloadSaved(old.id)).toBe(true)
    expect(save).toHaveBeenCalledOnce()
  })

  it('刷新錯誤後插入新版，更晚的外部修改出現後顯示該版本', async () => {
    const old = template('stay', '每日時段')
    let read: () => TemplateDef[] = () => [old]
    const panel = panelStub()
    const library = createTemplateLibraryController({
      store: {
        list: () => read(),
        save: () => {
          read = () => {
            throw new Error('offline')
          }
        },
      },
      panel,
      mapTemplate,
    })
    await library.reload()
    const source = { id: 'new', type: 'text', content: '下午' }
    expect(await library.updateWithResult(old, source)).toBe('saved-needs-reload')
    const inserted = () => (panel.reload.mock.calls.at(-1)![0] as BlockDef[])[0]!.create()
    expect(inserted()).toEqual(source)
    const later = { ...old, label: '更新後改名', node: { ...source, content: '晚上' } }
    read = () => [later]
    expect(await library.reloadSaved(old.id)).toBe(true)
    expect(inserted()).toEqual(later.node)
    expect(await library.listForUpdate()).toEqual([later])
  })

  it('同一 id 寫入期間不再傳送更新，條件式寫入可拒絕較晚的變更', async () => {
    const old = template('stay', '每日時段')
    const source = { id: 'new', type: 'text', content: '下午' }
    let finish!: (written: boolean) => void
    const save = vi.fn()
    const updateIfCurrent = vi.fn(
      () =>
        new Promise<boolean>((done) => {
          finish = done
        }),
    )
    const library = createTemplateLibraryController({
      store: { list: () => [old], save, updateIfCurrent },
      panel: panelStub(),
      mapTemplate,
    })
    const pending = library.updateWithResult(old, source)
    expect(await library.updateWithResult(old, source)).toBe('failed')
    expect(updateIfCurrent).toHaveBeenCalledOnce()
    finish(false)
    expect(await pending).toBe('stale')
    expect(save).not.toHaveBeenCalled()
  })
})
