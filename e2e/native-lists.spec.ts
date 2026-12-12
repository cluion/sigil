import { expect, test, type Locator, type Page } from '@playwright/test'
import { openListStudio } from './inline-list-fixture'

const originals = ['項目一', '項目二', '項目三']
const additions = ['到場報到', '聆聽作品介紹'] as const
const button = (host: Locator | Page, name: string) =>
  host.getByRole('button', { name, exact: true })

function workspace(page: Page, touch: boolean) {
  const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
  const library = page.locator('.sigil-blocks-panel')
  const settings = page.locator('[data-compact-panel="settings"]')
  const panel = page.locator('.sigil-inspector')
  const selected = page.locator('.sigil-edit-selection')
  const canvas = page.frameLocator('iframe[title="編輯畫布"]')
  const tools = page.getByRole('toolbar', { name: '元件操作' })
  const format = panel.getByRole('combobox', { name: '清單格式' })
  const field = panel.getByRole('textbox', { name: '新增項目（每行一項）' })
  const search = library.getByRole('searchbox', { name: '搜尋區塊' })
  const items = panel.getByRole('group', { name: '清單項目', exact: true })
  async function openLibrary(query: string) {
    if (!(await search.isVisible())) await use(button(page, touch ? '區塊' : '新增區塊'))
    await search.fill(query)
  }
  async function showSettings() {
    if (
      !touch ||
      ((await settings.getAttribute('aria-hidden')) === 'false' && (await panel.isVisible()))
    )
      return
    const close = button(page.locator('[data-compact-panel="blocks"]'), '關閉面板')
    if (await close.isVisible()) await close.tap()
    await selected.tap()
  }
  async function hideSettings() {
    if (touch && (await settings.getAttribute('aria-hidden')) === 'false')
      await button(settings, '關閉面板').tap()
  }
  async function history(name: '復原' | '重做') {
    await hideSettings()
    const action = button(page, name)
    if (touch && !(await action.isVisible())) await button(page, '更多工具').tap()
    await use(action)
    if (touch && (await action.isVisible())) await button(page, '更多工具').tap()
  }
  return {
    use,
    library,
    settings,
    panel,
    canvas,
    tools,
    format,
    field,
    items,
    openLibrary,
    showSettings,
    hideSettings,
    history,
  }
}

async function marker(list: Locator) {
  return list.evaluate((el) => {
    const item = el.firstElementChild!
    return {
      tag: el.localName,
      itemTag: item.localName,
      display: getComputedStyle(item).display,
      style: getComputedStyle(item).listStyleType,
      content: getComputedStyle(item, '::marker').content,
    }
  })
}

async function touchSize(control: Locator) {
  await control.tap({ trial: true })
  return control.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return {
      height: r.height,
      width: r.width,
      inside: r.left >= 0 && r.right <= innerWidth,
      hit: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
    }
  })
}

test('貼上從第七項開始的清單後，可以存檔、修改編號並復原', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.goto('/activity/')
  const w = workspace(page, false)
  await w.openLibrary('')
  await w.use(button(w.library, '批次加入'))
  const picker = page.locator('dialog.sigil-block-batch-dialog')
  await w.use(button(picker, '貼上文字'))
  const items = ['確認報到資料', '領取版畫材料']
  await picker.getByRole('textbox', { name: '要加入的文字' }).fill(`7. ${items[0]}\n8. ${items[1]}`)
  await picker.getByRole('checkbox', { name: '辨識 Markdown 格式' }).check()
  const addText = button(picker, '加入這批')
  await expect(addText).toBeEnabled()
  await w.use(addText)
  if (await button(picker, '確認目前位置').isVisible()) await w.use(button(picker, '確認目前位置'))
  await w.use(button(picker, '一次加入'))

  const list = w.canvas.locator('ol[start="7"]').filter({ hasText: items[0] })
  await expect(list.getByRole('listitem')).toHaveText(items)
  const id = await list.getAttribute('data-sigil-id')
  await w.use(button(page, '存檔'))
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await expect(list).toHaveAttribute('data-sigil-id', id!)
  await expect(list).toHaveJSProperty('start', 7)
  await expect(list.getByRole('listitem')).toHaveText(items)

  await page.locator(`[role="treeitem"][data-layer-id="${id}"]`).press('Enter')
  const numbering = w.panel.getByRole('group', { name: '清單編號' })
  const start = numbering.getByRole('spinbutton', { name: '起始編號' })
  const reverse = numbering.getByRole('checkbox', { name: '倒序編號' })
  const apply = button(numbering, '套用編號')
  const liveList = w.canvas.locator(`[data-sigil-id="${id}"]`)
  const firstItem = button(w.items, items[0]!)
  const secondItem = button(w.items, items[1]!)
  await expect(firstItem).toHaveAccessibleDescription('編號 7')
  await expect(secondItem).toHaveAccessibleDescription('編號 8')
  await expect(start).toHaveValue('7')
  await start.fill('2.5')
  await expect(start).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await expect(liveList).toHaveJSProperty('start', 7)
  await start.fill('14')
  await reverse.check()
  await expect(liveList).toHaveJSProperty('start', 7)
  await expect(liveList).toHaveJSProperty('reversed', false)
  await w.use(apply)
  await expect(numbering.getByRole('status')).toHaveText('已更新清單編號。')
  await expect(start).toBeFocused()
  await expect(liveList).toHaveJSProperty('start', 14)
  await expect(liveList).toHaveJSProperty('reversed', true)
  await expect(firstItem).toHaveAccessibleDescription('編號 14')
  await expect(secondItem).toHaveAccessibleDescription('編號 13')

  await w.history('復原')
  await expect(start).toHaveValue('7')
  await expect(reverse).not.toBeChecked()
  await expect(liveList).toHaveJSProperty('start', 7)
  await expect(liveList).toHaveJSProperty('reversed', false)
  await expect(firstItem).toHaveAccessibleDescription('編號 7')
  await w.history('重做')
  await expect(start).toHaveValue('14')
  await expect(reverse).toBeChecked()
  await start.clear()
  await start.press('Enter')
  await expect(liveList).not.toHaveAttribute('start')
  await expect(liveList).toHaveJSProperty('reversed', true)
  await w.history('復原')
  await expect(start).toHaveValue('14')
  await w.format.selectOption('ul')
  await expect(numbering).toBeHidden()
  await expect(liveList).toHaveJSProperty('localName', 'ul')
  await expect(liveList).not.toHaveAttribute('start')
  await expect(liveList).not.toHaveAttribute('reversed')
  await expect(firstItem).not.toHaveAttribute('aria-describedby')
  await w.history('復原')
  await expect(liveList).toHaveJSProperty('start', 14)
  await expect(liveList).toHaveJSProperty('reversed', true)

  await w.use(button(page, '存檔'))
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await expect(liveList).toHaveJSProperty('start', 14)
  await expect(liveList).toHaveJSProperty('reversed', true)
  await expect(liveList.getByRole('listitem')).toHaveText(items)
})

test('長清單搜尋及換頁保留目前畫布的編號', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.addInitScript(() => {
    const key = 'sigil-demo-activity-v1'
    if (localStorage.getItem(key) !== null) return
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        root: {
          id: 'activity',
          type: 'section',
          children: [
            {
              id: 'checklist',
              type: 'section',
              tagName: 'ol',
              name: '核對清單',
              attributes: { reversed: '' },
              children: Array.from({ length: 45 }, (_, index) => ({
                id: `step-${index + 1}`,
                type: 'text',
                tagName: 'li',
                content: index === 44 ? '最終核對' : `檢查步驟 ${index + 1}`,
                ...(index === 20 && { attributes: { value: '100' } }),
                ...(index === 42 && { hiddenOn: ['mobile'] }),
              })),
            },
          ],
        },
      }),
    )
  })
  await page.goto('/activity/')
  const w = workspace(page, false)
  await page.getByRole('treeitem', { name: '核對清單', exact: true }).press('Enter')
  const first = button(w.items, '檢查步驟 1')
  const last = button(w.items, '最終核對')
  const hiddenOnMobile = button(w.items, '檢查步驟 43')
  await expect(first).toHaveAccessibleDescription('編號 45')
  await w.use(button(w.items, '下一頁'))
  await expect(hiddenOnMobile).toHaveAccessibleDescription('編號 78')
  await expect(last).toHaveAccessibleDescription('編號 76')

  await w.use(button(page, '手機'))
  await expect(hiddenOnMobile).toHaveAccessibleDescription('此項目在目前畫布未顯示。')
  await expect(hiddenOnMobile.locator('.sigil-list-marker')).toHaveText('—')
  await expect(last).toHaveAccessibleDescription('編號 77')

  const search = w.items.getByRole('searchbox', { name: '尋找清單項目' })
  await search.fill('最終核對')
  await expect(w.items.locator('button[data-list-item]')).toHaveCount(1)
  await expect(last.locator('.sigil-list-marker')).toHaveText('77.')
  await expect(last).toHaveAccessibleDescription('編號 77')
  await expect(search).toBeFocused()
  await search.clear()
  await expect(first).toHaveAccessibleDescription('編號 44')
  await w.use(button(page, '桌面'))
  await expect(first).toHaveAccessibleDescription('編號 45')

  const content = w.panel.getByRole('textbox', { name: '內容', exact: true })
  await w.use(button(w.items, '檢查步驟 40'))
  await expect(content).toBeFocused()
  await w.use(button(w.panel, '下一項'))
  await expect(content).toBeFocused()
  await expect(content).toHaveValue('檢查步驟 41')
  await w.use(button(w.panel, '返回清單'))
  const returned = button(w.items, '檢查步驟 41')
  await expect(returned).toBeFocused()
  await expect(returned).toHaveAccessibleDescription('編號 80')
})

test('單一清單項目可指定及清除編號，存檔後保留倒序的接續號碼', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.addInitScript(() => {
    const key = 'sigil-demo-activity-v1'
    if (localStorage.getItem(key) !== null) return
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        root: {
          id: 'activity',
          type: 'section',
          children: [
            {
              id: 'check-in-steps',
              type: 'section',
              tagName: 'ol',
              name: '報到流程',
              attributes: { start: '7', reversed: '' },
              children: ['報到', '領取識別證', '進場'].map((content, index) => ({
                id: `check-in-${index}`,
                type: 'text',
                tagName: 'li',
                content,
              })),
            },
          ],
        },
      }),
    )
  })
  await page.goto('/activity/')
  const w = workspace(page, false)
  const listRow = page.getByRole('treeitem', { name: '報到流程', exact: true })
  const second = w.canvas.locator('[data-sigil-id="check-in-1"]')
  await listRow.press('Enter')
  await w.use(button(w.items, '領取識別證'))
  const numbering = w.panel.getByRole('group', { name: '項目編號' })
  const number = numbering.getByRole('spinbutton', { name: '指定編號' })
  const apply = button(numbering, '套用編號')
  await expect(number).toHaveValue('')
  await number.fill('2.5')
  await expect(number).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await number.fill('0')
  await expect(second).not.toHaveAttribute('value')
  await w.use(apply)
  await expect(numbering.getByRole('status')).toHaveText('已更新項目編號。')
  await expect(number).toBeFocused()
  await expect(second).toHaveAttribute('value', '0')

  await number.clear()
  await number.press('Enter')
  await expect(second).not.toHaveAttribute('value')
  await w.history('復原')
  await expect(number).toHaveValue('0')
  await expect(second).toHaveAttribute('value', '0')
  await w.use(button(page, '存檔'))
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await expect(second).toHaveAttribute('value', '0')

  await listRow.press('Enter')
  await w.use(button(page, '搜尋指令'))
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  const query = palette.getByRole('combobox')
  await query.fill('匯出元件 HTML')
  await query.press('Enter')
  const exported = page.getByRole('dialog', { name: '匯出元件', exact: true })
  await w.use(button(exported, '純文字'))
  await expect(exported.getByRole('textbox', { name: '純文字' })).toHaveValue(
    '7. 報到\n0. 領取識別證\n-1. 進場',
  )
})

for (const width of [1440, 375]) {
  const touch = width === 375
  test.describe(width + 'px 活動步驟清單', () => {
    test.use({ viewport: { width, height: touch ? 812 : 900 }, hasTouch: touch })
    test('預覽清單、一次加入兩步，修改文字並排序，再存檔重開', async ({ page }, info) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/activity/')
      const w = workspace(page, touch)
      await w.openLibrary('清單')
      await w.use(button(w.library, '預覽 清單'))
      const preview = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      const sample = preview.frameLocator('iframe').locator('ul')
      await expect(sample.getByRole('listitem')).toHaveText(originals)
      await w.use(button(preview, '插入區塊'))
      const list = w.canvas.locator('[data-sigil-id="activity-root"] > :is(ul,ol)')
      await expect(list).toHaveAttribute('data-sigil-selected', '1')
      const listId = await list.getAttribute('data-sigil-id')
      const rows = list.getByRole('listitem')
      await expect(rows).toHaveText(originals)
      const originalIds = await rows.evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute('data-sigil-id')),
      )
      const bulleted = await marker(list)
      expect(bulleted).toMatchObject({
        tag: 'ul',
        itemTag: 'li',
        display: 'list-item',
        style: 'disc',
      })
      await w.showSettings()
      await expect(w.format).toHaveValue('ul')
      await w.field.fill(additions[0] + '\n\n' + additions[1])
      const add = button(w.panel, '加入清單')
      const targets = touch
        ? [await touchSize(w.format), await touchSize(w.field), await touchSize(add)]
        : []
      for (const box of targets) {
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(box.inside).toBe(true)
        expect(box.hit).toBe(true)
      }
      await w.use(add)
      await expect(rows).toHaveText([...originals, ...additions])
      await w.history('復原')
      await expect(rows).toHaveText(originals)
      await w.history('重做')
      await expect(rows).toHaveText([...originals, ...additions])
      await w.showSettings()
      await w.format.selectOption('ol')
      const numbered = await marker(list)
      expect(numbered).toMatchObject({
        tag: 'ol',
        itemTag: 'li',
        display: 'list-item',
        style: 'decimal',
      })
      if (touch) {
        const numbering = w.panel.getByRole('group', { name: '清單編號' })
        const start = numbering.getByRole('spinbutton', { name: '起始編號' })
        const apply = button(numbering, '套用編號')
        await start.fill('8')
        expect((await touchSize(apply)).height).toBeGreaterThanOrEqual(44)
        if (info.project.name === 'chromium')
          await page.screenshot({
            path: info.outputPath('list-numbering-375.png'),
            animations: 'disabled',
          })
        await apply.tap()
        await expect(list).toHaveJSProperty('start', 8)
      }
      expect(await list.getAttribute('data-sigil-id')).toBe(listId)
      expect(
        await rows.evaluateAll((nodes) =>
          nodes.slice(0, 3).map((n) => n.getAttribute('data-sigil-id')),
        ),
      ).toEqual(originalIds)
      const steps = ['核對場次', '領取材料包', '印製作品']
      const content = w.panel.getByRole('textbox', { name: '內容', exact: true })
      const name = '向報到桌領取名牌'
      const heading = w.canvas.getByRole('heading', { level: 1 })
      for (const [from, to] of [
        ...originals.map((old, index) => [old, steps[index]!] as const),
        [additions[0], name] as const,
      ]) {
        const checkReveal = !touch && from === originals[0]
        if (checkReveal) {
          await heading.evaluate((el) => el.scrollIntoView({ block: 'start' }))
          await expect(list).not.toBeInViewport()
        }
        await w.use(button(w.items, from))
        await expect(content).toHaveValue(from)
        if (checkReveal) {
          await expect(rows.first()).toBeInViewport({ ratio: 1 })
          await expect(content).toBeFocused()
        }
        await content.fill(to)
        if (touch && from === originals[0]) {
          const numbering = w.panel.getByRole('group', { name: '項目編號' })
          const field = numbering.getByRole('spinbutton', { name: '指定編號' })
          await field.fill('12')
          await w.use(button(w.panel, '下一項'))
          await expect(numbering.getByRole('status')).toHaveText(
            '請先套用或取消編號變更，再離開這個項目。',
          )
          await expect(field).toBeFocused()
          await expect(rows.first()).not.toHaveAttribute('value')
          await w.use(button(numbering, '取消編號變更'))
          await expect(field).toHaveValue('')
          await field.fill('12')
          const apply = button(numbering, '套用編號')
          expect((await touchSize(apply)).height).toBeGreaterThanOrEqual(44)
          if (info.project.name === 'chromium')
            await page.screenshot({
              path: info.outputPath('list-item-numbering-375.png'),
              animations: 'disabled',
            })
          await apply.tap()
          await expect(rows.first()).toHaveAttribute('value', '12')
          await w.use(button(w.panel, '下一項'))
          await expect(content).toHaveValue(originals[1]!)
          await w.use(button(w.panel, '上一項'))
          await expect(content).toHaveValue(to)
        }
        if (checkReveal) {
          await heading.evaluate((el) => el.scrollIntoView({ block: 'start' }))
          await expect(list).not.toBeInViewport()
        }
        await w.use(button(w.panel, '返回清單'))
        await expect(button(w.items, to)).toBeVisible()
        if (checkReveal) {
          await expect(list).toBeInViewport({ ratio: 1 })
          await expect(button(w.items, to)).toBeFocused()
        }
      }
      if (info.project.name === 'chromium')
        await info.attach('list-settings-' + width, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await w.hideSettings()
      await w.use(button(w.tools, '排列子元件'))
      const dialog = page.getByRole('dialog', { name: '排列子元件', exact: true })
      if (touch) await dialog.getByRole('option', { name, exact: true }).tap()
      else {
        const order = dialog.getByRole('listbox', { name: '子元件順序' })
        await order.press('Home')
        for (let i = 0; i < 3; i++) await order.press('ArrowDown')
        await expect(dialog.getByRole('option', { selected: true })).toHaveAccessibleName(name)
      }
      await w.use(button(dialog, '移到開頭'))
      const target = [name, ...steps, additions[1]]
      await w.use(button(dialog, '套用順序'))
      await expect(rows).toHaveText(target)
      await w.history('復原')
      await expect(rows).toHaveText([...steps, name, additions[1]])
      await w.history('重做')
      await expect(rows).toHaveText(target)
      await w.use(button(page, '存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(rows).toHaveText(target)
      await list.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      if (info.project.name === 'chromium') {
        await info.attach('numbered-result-' + width, {
          contentType: 'image/png',
          body: await list.screenshot({ animations: 'disabled' }),
        })
      }
      expect(await marker(list)).toEqual(numbered)
      if (touch) {
        await expect(list).toHaveJSProperty('start', 8)
        await expect(w.canvas.locator(`[data-sigil-id="${originalIds[0]}"]`)).toHaveAttribute(
          'value',
          '12',
        )
      }
      expect(await list.getAttribute('data-sigil-id')).toBe(listId)
      expect(errors).toEqual([])
      await info.attach('list-workflow', {
        contentType: 'application/json',
        body: JSON.stringify({
          browserVersion: page.context().browser()?.version(),
          width,
          listId,
          originalIds,
          bulleted,
          numbered,
          target,
          targets,
        }),
      })
    })
  })
}

async function selectCanvasListItem(page: Page, row: Locator, touch = false) {
  await row.evaluate((el) => el.scrollIntoView({ block: 'nearest' }))
  const box = (await row.boundingBox())!
  // The editor overlay handles canvas hit testing in the parent document.
  if (touch) await page.touchscreen.tap(box.x + 8, box.y + 6)
  else await page.mouse.click(box.x + 8, box.y + 6)
  await expect(row).toHaveAttribute('data-sigil-selected', '1')
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 清單層級' : '桌面清單層級', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 800 }, hasTouch: touch })

    test('可將項目移入子清單，再升回上層，保留選取、編號與錨點', async ({ page }, info) => {
      const { errors } = await openListStudio(page, [
        '現場報到',
        {
          id: 'badge',
          type: 'text',
          tagName: 'li',
          content: '領取識別證',
          attributes: { id: 'pick-up-badge', value: '7' },
        },
        '核對姓名',
        '進入會場',
      ])
      const w = workspace(page, touch)
      const list = w.canvas.locator('ol[data-sigil-id="steps"]')
      const first = list.locator(':scope > li[data-sigil-id="step-0"]')
      const badge = w.canvas.locator('li#pick-up-badge')
      const inner = first.locator(':scope > ol')
      const depth = w.panel.getByRole('group', { name: '清單層級' })
      const indent = button(depth, '降一層')
      const outdent = button(depth, '升一層')
      const select = async (row: Locator) => {
        await w.hideSettings()
        await selectCanvasListItem(page, row, touch)
        await w.showSettings()
      }

      await select(badge)
      await expect(indent).toHaveAccessibleDescription('移到「現場報到」下方，作為子項。')
      await expect(outdent).toBeDisabled()
      if (touch) expect((await touchSize(indent)).height).toBeGreaterThanOrEqual(44)
      const itemNumber = w.panel.getByRole('spinbutton', { name: '指定編號' })
      await itemNumber.fill('9')
      await w.use(indent)
      await expect(itemNumber).toBeFocused()
      await expect(inner).toHaveCount(0)
      await w.use(button(w.panel, '取消編號變更'))
      await w.use(indent)
      await expect(outdent).toBeFocused()
      await expect(depth.getByRole('status')).toHaveText('已移到「現場報到」的子清單。')
      await expect(inner.locator(':scope > li')).toHaveText(['領取識別證'])
      await expect(badge).toHaveAttribute('value', '7')
      await expect(badge).toHaveAttribute('data-sigil-selected', '1')
      if (touch && info.project.name === 'chromium') {
        await depth.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('nested-list-320.png'),
          animations: 'disabled',
        })
      }

      await w.history('復原')
      await expect(list.locator(':scope > li')).toHaveCount(4)
      await expect(inner).toHaveCount(0)
      await w.history('重做')
      await expect(inner.locator(':scope > li')).toHaveText(['領取識別證'])

      await select(list.locator(':scope > li[data-sigil-id="step-2"]'))
      await w.use(indent)
      await expect(inner.locator(':scope > li')).toHaveText(['領取識別證', '核對姓名'])
      await expect(first.locator(':scope > ol')).toHaveCount(1)

      await w.use(button(w.panel, '上一項'))
      await w.use(outdent)
      await expect(indent).toBeFocused()
      await expect(depth.getByRole('status')).toHaveText('已移到上層清單。')
      await expect(first.locator(':scope > ol > li')).toHaveText(['核對姓名'])
      await expect(list.locator(':scope > li:nth-child(2)')).toHaveAttribute('id', 'pick-up-badge')
      await expect(badge).toHaveAttribute('data-sigil-selected', '1')
      await expect(badge).toHaveAttribute('value', '7')

      await w.hideSettings()
      await w.use(button(page, '存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(first.locator(':scope > ol > li')).toHaveText(['核對姓名'])
      await expect(list.locator(':scope > li:nth-child(2)')).toHaveAttribute('value', '7')
      expect(errors).toEqual([])

      if (!touch) {
        await page.locator('[role="treeitem"][data-layer-id="steps"]').press('Enter')
        await w.use(button(page, '搜尋指令'))
        const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
        const query = palette.getByRole('combobox')
        await query.fill('匯出元件 HTML')
        await query.press('Enter')
        const exportDialog = page.getByRole('dialog', { name: '匯出元件', exact: true })
        const source = exportDialog.getByRole('textbox', { name: 'HTML 片段', exact: true })
        await expect(source).toHaveValue(/<ol[^>]*>\s*<li[^>]*>現場報到\s*<ol[^>]*>/)
        await expect(source).toHaveValue(/<li(?=[^>]* id="pick-up-badge")(?=[^>]* value="7")[^>]*>/)
        await w.use(button(exportDialog, '版面預覽'))
        const preview = exportDialog.locator('iframe')
        await expect(preview).toHaveAttribute('sandbox', 'allow-same-origin')
        const fragment = preview.contentFrame()
        await expect(fragment.locator('ol > li > ol > li')).toHaveText('核對姓名')
        await expect(fragment.locator('ol > li#pick-up-badge')).toHaveAttribute('value', '7')
        const sandboxDenial =
          "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
        expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
      }
    })
  })
}

test('清單層級保留鎖定項目和帶有錨點的子清單', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 800 })
  await openListStudio(page, [
    { id: 'locked', type: 'text', tagName: 'li', content: '現場報到', locked: true },
    { id: 'check', type: 'text', tagName: 'li', content: '核對資料' },
    {
      id: 'entry',
      type: 'text',
      tagName: 'li',
      content: '進場',
      children: [
        {
          id: 'materials',
          type: 'section',
          tagName: 'ul',
          attributes: { id: 'materials-list' },
          children: [{ id: 'paper', type: 'text', tagName: 'li', content: '領取講義' }],
        },
      ],
    },
  ])
  const w = workspace(page, false)
  const depth = w.panel.getByRole('group', { name: '清單層級' })
  const locked = w.canvas.locator('[data-sigil-id="locked"]')
  const check = w.canvas.locator('[data-sigil-id="check"]')
  const paper = w.canvas.locator('[data-sigil-id="paper"]')
  const list = w.canvas.locator('[data-sigil-id="steps"]')
  const materials = w.canvas.locator('ul#materials-list')

  await selectCanvasListItem(page, check)
  await expect(depth).toBeHidden()
  await selectCanvasListItem(page, paper)
  await w.use(button(depth, '升一層'))
  await expect(list.locator(':scope > li:last-child')).toHaveText('領取講義')
  await expect(materials).toHaveCount(1)
  await expect(materials.locator('li')).toHaveCount(0)
  await expect(locked).toHaveText('現場報到')
  await w.use(button(depth, '降一層'))
  await expect(materials.locator(':scope > li')).toHaveText('領取講義')
})

test.describe('320px 既有方案功能清單', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('觸控編輯既有功能，保留作者勾號與清單樣式', async ({ page }, info) => {
    await page.goto('/activity/')
    const w = workspace(page, true)
    await w.openLibrary('Pricing')
    await button(w.library, '插入 Pricing 方案價格').tap()
    const libraryClose = button(page.locator('[data-compact-panel="blocks"]'), '關閉面板')
    if (await libraryClose.isVisible()) await libraryClose.tap()
    const row = w.canvas.locator('ul[data-sigil-id] > li').first()
    const featureList = row.locator('..')
    await row.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    const box = (await row.boundingBox())!
    await page.touchscreen.tap(box.x + 3, box.y + 7)
    await button(w.tools, '選取父層').tap()
    await expect(featureList).toHaveAttribute('data-sigil-selected', '1')
    const original = await featureList.locator(':scope > li').allTextContents()
    expect(original).toHaveLength(3)
    expect(original.every((value) => value.startsWith('✓ '))).toBe(true)
    expect((await marker(featureList)).style).toBe('none')
    const id = (await featureList.getAttribute('data-sigil-id'))!
    const list = w.canvas.locator('[data-sigil-id="' + id + '"]')
    await w.showSettings()
    await expect(w.format).toHaveValue('ul')
    await expect(button(w.items, original[0]!)).toBeVisible()
    await w.format.selectOption('ol')
    await expect(list).toHaveJSProperty('localName', 'ol')
    expect((await marker(list)).style).toBe('none')
    const before = await list.getAttribute('style')
    await button(w.items, original[0]!).tap()
    const item = w.panel.getByRole('textbox', { name: '內容', exact: true })
    await expect(item).toHaveValue(original[0]!)
    const replacement = '✓ 兩次實體導覽'
    await item.fill(replacement)
    await button(w.panel, '返回清單').tap()
    await expect(button(w.items, replacement)).toBeVisible()
    await expect(list.locator(':scope > li')).toHaveText([replacement, ...original.slice(1)])
    expect(await list.getAttribute('style')).toEqual(before)
    if (info.project.name === 'chromium') {
      await info.attach('pricing-list-320', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
      await button(w.items, original[2]!).scrollIntoViewIfNeeded()
      await info.attach('pricing-items-320', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    }
    await info.attach('existing-list', {
      contentType: 'application/json',
      body: JSON.stringify({
        id,
        original,
        replacement,
        listStyle: await list.evaluate((el) => getComputedStyle(el).listStyleType),
      }),
    })
  })
})

test('畫布拖放保護清單子項格式，也能用滑鼠重排三個項目', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => {
    localStorage.setItem(
      'sigil-demo-activity-v1',
      JSON.stringify({
        version: 1,
        root: {
          id: 'program',
          type: 'section',
          children: [
            {
              id: 'steps',
              type: 'section',
              tagName: 'ul',
              children: ['報到', '領取材料', '開始印製'].map((content, i) => ({
                id: 'step-' + i,
                type: 'text',
                tagName: 'li',
                content,
              })),
            },
            { id: 'contact', type: 'text', tagName: 'p', content: '聯絡主辦單位' },
          ],
        },
      }),
    )
  })
  await page.goto('/activity/')
  const w = workspace(page, false)
  const root = w.canvas.locator('[data-sigil-id="program"]')
  const list = root.locator(':scope > ul')
  const rows = list.locator(':scope > li')
  await w.openLibrary('標題')
  async function drag(from: Locator, to: Locator) {
    const a = (await from.boundingBox())!,
      b = (await to.boundingBox())!
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.8, { steps: 17 })
    await page.mouse.up()
  }
  await drag(button(w.library, '插入 標題'), rows.nth(1))
  await expect(list.locator(':scope > :not(li)')).toHaveCount(0)
  await expect(root.getByRole('heading')).toHaveCount(0)
  await expect(button(page, '存檔')).toBeDisabled()
  await drag(rows.first(), root.locator('p'))
  await expect(root.locator(':scope > li')).toHaveCount(0)
  await expect(rows).toHaveText(['報到', '領取材料', '開始印製'])
  await expect(button(page, '存檔')).toBeDisabled()
  await drag(rows.first(), rows.last())
  await expect(rows).toHaveText(['領取材料', '開始印製', '報到'])
  await w.history('復原')
  await expect(rows).toHaveText(['報到', '領取材料', '開始印製'])
  await expect(button(page, '復原')).toBeDisabled()
  await info.attach('safe-list-drag', {
    contentType: 'application/json',
    body: JSON.stringify({
      headingsInList: await list.locator(':scope > h2').count(),
      itemsOutsideList: await root.locator(':scope > li').count(),
      reordered: ['領取材料', '開始印製', '報到'],
      restored: await rows.allTextContents(),
    }),
  })
})
