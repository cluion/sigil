import { expect, test, type Locator, type Page } from '@playwright/test'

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
