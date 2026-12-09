import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'
import { registrationCardPage } from './copy-destination'

const rows = [
  ['previous', '場地與交通', '前往工作坊的方式'],
  ['current', '報名時間', '報名時間與費用'],
  ['next', '取消政策', '取消與改期方式'],
  ['tall', '活動說明', '工作坊詳情與場次'],
  ['last', '聯絡資訊', '聯絡活動主辦單位'],
]

test('Studio 可在桌面工具列管理固定操作，取消固定後還原順序', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await prepareDemo(page)
  await page.goto('/activity/')
  await page.getByRole('treeitem', { name: '主視覺', exact: true }).press('Enter')
  const bar = toolbar(page)
  const manage = bar.getByRole('button', { name: '固定元件操作', exact: true })
  const action = bar.getByRole('button', { name: '調整不透明度', exact: true })
  await expect(manage).toBeVisible()
  await manage.press('Enter')
  const dialog = page.getByRole('dialog', { name: '固定元件操作', exact: true })
  const search = dialog.getByRole('searchbox')
  await expect(search).toBeFocused()
  await search.fill('不透明度')
  const option = dialog.getByRole('button', { name: '調整不透明度', exact: true })
  await option.press('Enter')
  await expect(option).toHaveAttribute('aria-pressed', 'true')
  await expect(option).toBeFocused()
  await dialog.getByRole('button', { name: '完成', exact: true }).press('Enter')
  await expect(manage).toBeFocused()
  await expect(action).toHaveAttribute('data-toolbar-pinned', '')
  await manage.press('Enter')
  await option.press('Enter')
  await expect(option).toHaveAttribute('aria-pressed', 'false')
  await dialog.getByRole('button', { name: '完成', exact: true }).press('Enter')
  await expect(action).not.toHaveAttribute('data-toolbar-pinned')
})

test.describe('320 px 固定元件操作', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('嵌入版可搜尋、排序固定動作，並在選取變更後保留偏好', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const url = '/fixtures/viewport-sdk.html?sections&panel-width-scope=toolbar-pins'
    const seed = () =>
      page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'program',
              type: 'section',
              name: 'Program',
              children: [{ id: 'intro', type: 'text', tagName: 'p', content: 'Workshop program' }],
            },
          ],
        })
        engine.select('program')
      })
    const select = (id: string) =>
      page.evaluate(
        (id) => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select(id),
        id,
      )
    const read = () =>
      page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
    await page.goto(url)
    await seed()
    const original = await read()
    const bar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
    const more = bar.getByRole('button', { name: 'More component actions', exact: true })
    const manage = bar.getByRole('button', { name: 'Pin component actions', exact: true })
    const dialog = page.getByRole('dialog', { name: 'Pin component actions', exact: true })
    const pinned = bar.locator('button[data-toolbar-pinned]:not([data-overflow-hidden])')
    const names = () =>
      pinned.evaluateAll((buttons) => buttons.map((el) => el.getAttribute('aria-label')))
    async function openPins() {
      await more.tap()
      await manage.tap()
      await expect(dialog).toBeVisible()
    }
    async function finishPins() {
      await dialog.getByRole('button', { name: 'Done', exact: true }).tap()
      await expect(manage).toBeFocused()
      await bar.getByRole('button', { name: 'Back to component actions', exact: true }).tap()
      await expect(more).toBeVisible()
    }
    await openPins()
    const search = dialog.getByRole('searchbox', { name: 'Find actions to pin' })
    await search.fill('opacity')
    const opacity = dialog.getByRole('button', { name: 'Adjust opacity', exact: true })
    await opacity.tap()
    await expect(opacity).toHaveAttribute('aria-pressed', 'true')
    await search.fill('min-height')
    const minHeight = dialog.getByRole('button', {
      name: 'Adjust section minimum height',
      exact: true,
    })
    await minHeight.tap()
    const move = dialog.getByRole('button', { name: 'Move Adjust section minimum height earlier' })
    await move.tap()
    await expect(dialog.getByRole('status')).toContainText('position 1')
    await expect(minHeight).toBeFocused()
    const size = (await minHeight.boundingBox())!
    expect(size.height).toBeGreaterThanOrEqual(44)
    expect(size.x + size.width).toBeLessThanOrEqual(320)
    if (info.project.name === 'chromium') {
      await info.attach('canvas-action-pins-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    }
    await finishPins()
    await expect.poll(names).toEqual(['Adjust section minimum height', 'Adjust opacity'])
    expect(await read()).toEqual(original)
    await bar.getByRole('button', { name: 'Adjust opacity', exact: true }).tap()
    const form = page.getByRole('group', { name: 'Adjust opacity', exact: true })
    await expect(form).toBeVisible()
    await form.getByRole('button', { name: 'Cancel', exact: true }).tap()
    await expect(form).toBeHidden()

    await select('intro')
    await expect.poll(names).toEqual(['Adjust opacity'])
    await openPins()
    await expect(minHeight).toHaveAccessibleDescription('Unavailable for this component')
    await expect(minHeight).toHaveAttribute('aria-pressed', 'true')
    await finishPins()
    await select('program')
    await expect.poll(names).toEqual(['Adjust section minimum height', 'Adjust opacity'])
    await page.reload()
    await seed()
    await expect.poll(names).toEqual(['Adjust section minimum height', 'Adjust opacity'])
    await select('intro')
    await openPins()
    await minHeight.tap()
    await expect(minHeight).toHaveCount(0)
    await expect(search).toBeFocused()
    await finishPins()
    await select('program')
    await expect.poll(names).toEqual(['Adjust opacity'])

    await page.goto('/fixtures/viewport-sdk.html?sections&panel-width-scope=other-toolbar')
    await seed()
    await expect(pinned).toHaveCount(0)
    expect(errors).toEqual([])
  })
})

async function openSchedule(page: Page) {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const children = rows.map(([id, name, content]) => ({
    id,
    name,
    content,
    type: 'text',
    tagName: 'p',
    style: {
      margin: '0',
      padding: '0 12px',
      height: id === 'tall' ? '1400px' : '40px',
      'line-height': '40px',
      'box-sizing': 'border-box',
      background: id === 'current' ? '#edf2ff' : '#fff',
    },
  }))
  const doc = {
    version: 1,
    meta: { title: '週末版畫工作坊' },
    root: {
      id: 'schedule',
      type: 'section',
      name: '工作坊',
      style: { padding: '140px 0 120px', color: '#18294e' },
      children,
    },
  }
  await page.evaluate(
    (value) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(value)),
    doc,
  )
  await page.reload()
  await expect(
    page.frameLocator('iframe[title="編輯畫布"]').getByText('報名時間與費用'),
  ).toBeVisible()
  return errors
}

const frame = (page: Page) => page.frameLocator('iframe[title="編輯畫布"]')
const row = (page: Page, id: string) => frame(page).locator(`[data-sigil-id="${id}"]`)
const toolbar = (page: Page) => page.getByRole('toolbar', { name: '元件操作' })

async function atFrameTop(item: Locator, pixels: number) {
  await item.evaluate(
    (el, top) => el.ownerDocument.defaultView!.scrollBy(0, el.getBoundingClientRect().top - top),
    pixels,
  )
  await item.evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        const win = el.ownerDocument.defaultView!
        win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve()))
      }),
  )
}

test('桌面 Studio 可搜尋元件操作，再從結果預覽和套用樣式', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  const paragraph = row(page, 'current')
  await page.getByRole('treeitem', { name: '報名時間', exact: true }).press('Enter')
  const bar = toolbar(page)
  const find = bar.getByRole('button', { name: '搜尋元件操作', exact: true })
  const palette = page.getByRole('dialog', { name: '搜尋元件操作', exact: true })
  const search = palette.getByRole('combobox', { name: '搜尋元件操作', exact: true })
  const opacity = bar.getByRole('button', { name: '調整不透明度', exact: true })
  await find.press('Enter')
  await expect(search).toBeFocused()
  await search.fill('更換圖片')
  await expect(palette.getByText('沒有符合的元件操作。')).toBeVisible()
  await search.press('Escape')
  await expect(find).toBeFocused()

  await find.click()
  await search.fill('letter-spacing')
  await expect(palette.getByRole('option')).toHaveCount(1)
  await expect(palette.getByRole('option', { name: '調整文字間距', exact: true })).toBeVisible()
  await search.fill('不透明度')
  await expect(palette.getByRole('option')).toHaveCount(1)
  await expect(palette.getByRole('option', { name: '調整不透明度' })).toBeVisible()
  if (info.project.name === 'chromium') {
    await page.screenshot({
      path: info.outputPath('desktop-action-search.png'),
      animations: 'disabled',
    })
  }
  await search.press('Enter')
  await expect(palette).toBeHidden()
  const form = page.getByRole('group', { name: '調整不透明度', exact: true })
  const amount = form.getByRole('spinbutton')
  await expect(amount).toBeFocused()
  await amount.fill('40')
  await expect(paragraph).toHaveCSS('opacity', '0.4')
  await form.getByRole('button', { name: '套用不透明度', exact: true }).press('Enter')
  await expect(form).toBeHidden()
  await expect(opacity).toBeFocused()
  await expect(paragraph).toHaveCSS('opacity', '0.4')
  expect(errors).toEqual([])
})

test('桌面嵌入版搜尋包含主要操作，切換選取或縮窄時會關閉', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        { id: 'intro', type: 'text', tagName: 'p', content: 'Workshop program' },
        { id: 'details', type: 'section', name: 'Details' },
      ],
    })
    engine.select('intro')
  })
  const bar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
  const find = bar.getByRole('button', { name: 'Search component actions', exact: true })
  const palette = page.getByRole('dialog', { name: 'Search component actions', exact: true })
  const search = palette.getByRole('combobox', { name: 'Search component actions' })
  await find.click()
  await search.fill('edit text')
  await expect(palette.getByRole('option', { name: 'Edit text', exact: true })).toBeVisible()
  await page.evaluate(() => {
    ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('details')
  })
  await expect(palette).toBeHidden()
  await expect(find).toBeFocused()

  await find.click()
  await search.fill('edit text')
  await expect(palette.getByText('No matching actions.')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(palette).toBeHidden()
  await expect(find).toBeHidden()
  const more = bar.getByRole('button', { name: 'More component actions', exact: true })
  await expect(more).toBeFocused()
  await more.press('Enter')
  const compactSearch = bar.getByRole('searchbox', { name: 'Search component actions' })
  await expect(compactSearch).toBeFocused()
  await compactSearch.fill('adjust opacity')
  await expect(bar.getByRole('button', { name: 'Adjust opacity', exact: true })).toBeVisible()
  const radiusAction = bar.getByRole('button', { name: 'Adjust corner radius', exact: true })
  const radius = page.getByRole('group', { name: 'Adjust corner radius', exact: true })
  await compactSearch.fill('border')
  await expect(radiusAction).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Adjust border', exact: true })).toBeVisible()
  await compactSearch.press('Enter')
  await expect(compactSearch).toBeFocused()
  await expect(radius).toBeHidden()
  await compactSearch.fill('ＢＯＲＤＥＲ－ＲＡＤＩＵＳ')
  await expect(radiusAction).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Adjust border', exact: true })).toBeHidden()
  await compactSearch.press('Enter')
  const corners = radius.getByRole('textbox', { name: 'Corner radius', exact: true })
  await expect(corners).toBeFocused()
  await corners.fill('18px')
  const details = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="details"]')
  await expect(details).toHaveCSS('border-radius', '18px')
  await radius.getByRole('button', { name: 'Apply radius', exact: true }).press('Enter')
  await expect(radius).toBeHidden()
  await expect(details).toHaveCSS('border-radius', '18px')
  expect(errors).toEqual([])
})

async function selectOnCanvas(page: Page, id: string, touch: boolean) {
  const box = (await row(page, id).boundingBox())!
  const x = box.x + 30
  const y = box.y + 20
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(row(page, id)).toHaveAttribute('data-sigil-selected', '1')
}

async function measure(page: Page, id: string) {
  const target = (await row(page, id).boundingBox())!
  const frameBox = (await page.locator('iframe[title="編輯畫布"]').boundingBox())!
  const bar = await toolbar(page).boundingBox()
  const x = target.x + 30
  const y = Math.max(frameBox.y + 2, target.y) + 20
  const hit = await page.evaluate(
    ({ x, y }) => {
      const element = document.elementFromPoint(x, y)
      return {
        toolbar: !!element?.closest('[role="toolbar"]'),
        canvas: !!element?.closest('.sigil-canvas-host'),
      }
    },
    { x, y },
  )
  let overlap = 0
  if (bar) {
    const dx = Math.max(
      0,
      Math.min(target.x + target.width, bar.x + bar.width, frameBox.x + frameBox.width) -
        Math.max(target.x, bar.x, frameBox.x),
    )
    const dy = Math.max(
      0,
      Math.min(target.y + target.height, bar.y + bar.height, frameBox.y + frameBox.height) -
        Math.max(target.y, bar.y, frameBox.y),
    )
    overlap = dx * dy
  }
  return { target, frame: frameBox, bar, hit, overlap }
}

for (const touch of [false, true]) {
  test.describe(touch ? '手機畫布工具列' : '桌面畫布工具列', () => {
    test.use({
      hasTouch: touch,
      viewport: touch ? { width: 375, height: 812 } : { width: 1440, height: 900 },
    })

    test('貼邊與高元件仍可點選相鄰內容，捲離後能用工具列回到選取', async ({ page }, testInfo) => {
      const errors = await openSchedule(page)
      const bar = toolbar(page)
      const locate = bar.getByRole('button', { name: '在畫布定位', exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const readings: Record<string, Awaited<ReturnType<typeof measure>>> = {}
      async function check(id: string, name: string) {
        const reading = await measure(page, id)
        expect(reading.bar).not.toBeNull()
        expect(reading.bar!.y).toBeGreaterThanOrEqual(reading.frame.y + reading.frame.height - 1)
        expect(reading.overlap).toBe(0)
        expect(reading.hit).toEqual({ toolbar: false, canvas: true })
        readings[name] = reading
      }
      await selectOnCanvas(page, 'current', touch)
      await expect(bar).toBeVisible()
      await expect(locate).toBeHidden()
      await check('previous', 'previousSibling')
      await selectOnCanvas(page, 'previous', touch)
      await selectOnCanvas(page, 'current', touch)
      await atFrameTop(row(page, 'current'), 4)
      await check('next', 'topEdgeNextSibling')
      await selectOnCanvas(page, 'next', touch)
      const selected = row(page, 'next')
      await atFrameTop(selected, -12)
      await expect(locate).toBeHidden()
      await expect(selected).toBeInViewport()
      await atFrameTop(selected, -90)
      await expect(locate).toBeVisible()
      if (touch) {
        const sizes = await bar.getByRole('button').evaluateAll((buttons) =>
          buttons.map((button) => {
            const { left, right, width, height } = button.getBoundingClientRect()
            return { name: button.getAttribute('aria-label'), left, right, width, height }
          }),
        )
        for (const size of sizes) {
          expect(Math.min(size.width, size.height), size.name ?? '').toBeGreaterThanOrEqual(44)
          expect(size.left).toBeGreaterThanOrEqual(0)
          expect(size.right).toBeLessThanOrEqual(375)
        }
        await testInfo.attach('touch-targets', {
          body: JSON.stringify(sizes),
          contentType: 'application/json',
        })
      }
      const outside = await selected.boundingBox()
      const iframe = (await page.locator('iframe[title="編輯畫布"]').boundingBox())!
      expect(outside!.y + outside!.height).toBeLessThan(iframe.y)
      if (testInfo.project.name === 'chromium') {
        await page.screenshot({
          path: testInfo.outputPath(
            touch ? 'toolbar-mobile-locate.png' : 'toolbar-desktop-locate.png',
          ),
          animations: 'disabled',
        })
      }
      await activate(locate)
      await expect(locate).toBeHidden()
      await expect(bar).toBeFocused()
      await expect(selected).toHaveAttribute('data-sigil-selected', '1')
      const returned = (await selected.boundingBox())!
      expect(returned.y).toBeGreaterThanOrEqual(iframe.y)
      expect(returned.y + returned.height).toBeLessThanOrEqual(iframe.y + iframe.height)
      await atFrameTop(row(page, 'tall'), 4)
      await selectOnCanvas(page, 'tall', touch)
      await check('tall', 'oversizedSelection')
      expect(readings.oversizedSelection!.target.height).toBeGreaterThan(iframe.height)
      await atFrameTop(row(page, 'last'), iframe.height - 46)
      await selectOnCanvas(page, 'last', touch)
      await check('last', 'bottomEdgeSelection')
      await atFrameTop(row(page, 'current'), 96)
      await selectOnCanvas(page, 'current', touch)
      if (!touch) {
        const current = row(page, 'current')
        const bounds = (await current.boundingBox())!
        await page.mouse.dblclick(bounds.x + 30, bounds.y + 20)
        await expect(current).toHaveAttribute('contenteditable', 'true')
        await expect(bar).toBeHidden()
        await current.press('Escape')
        await expect(bar).toBeVisible()
      }
      if (testInfo.project.name === 'chromium') {
        await page.screenshot({
          path: testInfo.outputPath(touch ? 'toolbar-mobile.png' : 'toolbar-desktop.png'),
          animations: 'disabled',
        })
      }
      await activate(page.getByRole('button', { name: '預覽', exact: true }))
      await expect(bar).toBeHidden()
      await activate(page.getByRole('button', { name: '編輯', exact: true }))
      await expect(bar).toBeVisible()
      await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
      expect(errors).toEqual([])
      await testInfo.attach('docked-toolbar', {
        body: JSON.stringify({ viewport: page.viewportSize(), readings, outside, returned }),
        contentType: 'application/json',
      })
    })
  })
}

test.describe('320px 圖片工具列', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, colorScheme: 'dark' })

  test('圖片工具列收合時維持兩行，展開後顯示完整操作名稱，定位時仍看得見更換圖片文字', async ({
    page,
  }, testInfo) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    const cover = row(page, 'activity-image')
    await expect(cover).toHaveAttribute('src', /.+/)
    const source = await cover.getAttribute('src')
    await page.evaluate((src) => {
      localStorage.setItem('sigil-theme', 'dark')
      localStorage.setItem(
        'sigil-demo-activity-v1',
        JSON.stringify({
          version: 1,
          root: {
            id: 'workshop',
            type: 'section',
            style: { padding: '8px', 'min-height': '1600px' },
            children: [
              {
                id: 'photo',
                type: 'image',
                name: '版畫工作坊學員作品與製作過程的照片選輯',
                attributes: { src, alt: '版畫照片' },
                style: { width: '180px', height: '112px', 'object-fit': 'cover' },
              },
            ],
          },
        }),
      )
    }, source)
    await page.reload()
    const photo = row(page, 'photo')
    await photo.evaluate((el) => (el as HTMLImageElement).decode())
    await selectOnCanvas(page, 'photo', true)

    const bar = toolbar(page)
    const badge = bar.locator('[data-sigil-type-badge]')
    const replaceCaption = bar
      .getByRole('button', { name: '更換圖片', exact: true })
      .locator('span')
    const locate = bar.getByRole('button', { name: '在畫布定位', exact: true })
    async function checkLayout(expanded = false) {
      await expect(replaceCaption).toBeVisible()
      await expect(replaceCaption).toHaveText('更換圖片')
      expect(await replaceCaption.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await expect(badge).toHaveText('版畫工作坊學員作品與製作過程的照片選輯')
      expect((await badge.boundingBox())!.width).toBeGreaterThanOrEqual(64)
      const geometry = await measure(page, 'photo')
      expect(geometry.bar!.y).toBeGreaterThanOrEqual(geometry.frame.y + geometry.frame.height)
      expect(geometry.overlap).toBe(0)
      const targets = await bar.getByRole('button').evaluateAll((buttons) =>
        buttons.map((button) => ({
          name: button.getAttribute('aria-label'),
          rect: button.getBoundingClientRect().toJSON(),
        })),
      )
      if (expanded) {
        const commands = bar.locator('.sigil-selection-commands')
        await expect(commands).toHaveCSS('display', 'grid')
        const labelsFit = await commands
          .getByRole('button')
          .evaluateAll((buttons) =>
            buttons.every((button) => button.scrollWidth <= button.clientWidth + 1),
          )
        expect(labelsFit).toBe(true)
        await expect(bar.getByRole('button', { name: '複製區段連結' })).toBeVisible()
      } else {
        expect(new Set(targets.map(({ rect }) => Math.round(rect.y))).size).toBeLessThanOrEqual(2)
      }
      for (const { name, rect } of targets) {
        expect(Math.min(rect.width, rect.height), name ?? '').toBeGreaterThanOrEqual(44)
        expect(rect.left).toBeGreaterThanOrEqual(0)
        expect(rect.right).toBeLessThanOrEqual(320)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
      return { geometry, targets }
    }
    await expect(locate).toBeHidden()
    const linkCaption = bar.getByRole('button', { name: '圖片連結', exact: true }).locator('span')
    await expect(linkCaption).toBeVisible()
    expect(await linkCaption.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const group = bar.getByRole('button', { name: '組成容器', exact: true })
    await expect(group).toBeInViewport({ ratio: 1 })
    await expect(bar.getByRole('button', { name: '以此元件刷樣式', exact: true })).toBeVisible()
    const more = bar.getByRole('button', { name: '更多元件操作', exact: true })
    const move = bar.getByRole('button', { name: '移動元件', exact: true })
    const back = bar.getByRole('button', { name: '返回元件操作', exact: true })
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    const selected = await checkLayout()
    if (testInfo.project.name === 'chromium')
      await testInfo.attach('style-brush-image-toolbar', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    expect(selected.geometry.hit).toEqual({ toolbar: false, canvas: true })
    await group.tap()
    const groupDialog = page.getByRole('dialog', { name: '組成容器', exact: true })
    await expect(groupDialog).toBeVisible()
    await groupDialog.getByRole('button', { name: '取消', exact: true }).tap()
    await expect(groupDialog).toBeHidden()
    await expect(group).toBeFocused()
    await more.tap()
    await expect(back).toHaveAttribute('aria-expanded', 'true')
    await expect(bar.getByRole('button', { name: '編輯圖片描述', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(move).toBeFocused()
    await expect(bar.getByRole('button', { name: '複製元件', exact: true })).toBeVisible()
    await expect(bar.getByRole('button', { name: '刪除元件', exact: true })).toBeVisible()
    await expect(bar.getByRole('button', { name: '調整不透明度', exact: true })).toBeVisible()
    const additional = await checkLayout(true)
    await page.keyboard.press('End')
    await expect(back).toBeFocused()
    await expect(back).toBeInViewport({ ratio: 1 })
    expect((await measure(page, 'photo')).frame).toEqual(additional.geometry.frame)
    if (testInfo.project.name === 'chromium')
      await testInfo.attach('image-toolbar-keyboard-end', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await page.keyboard.press('ArrowRight')
    await expect(bar.getByRole('button', { name: '拖曳移動元件', exact: true })).toBeFocused()
    await move.press('Enter')
    const moveDialog = page.getByRole('dialog', { name: '移動元件', exact: true })
    await expect(moveDialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(moveDialog).toBeHidden()
    await expect(move).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(more).toBeFocused()
    await expect(move).toBeHidden()

    await more.press('Enter')
    const search = bar.getByRole('searchbox', { name: '搜尋元件操作', exact: true })
    const opacity = bar.getByRole('button', { name: '調整不透明度', exact: true })
    await expect(search).toBeFocused()
    await search.fill('不存在的操作')
    await expect(bar.getByText('沒有符合的元件操作。')).toBeVisible()
    await search.press('Enter')
    await expect(search).toBeFocused()
    await expect(move).toBeHidden()
    await expect(back).toBeInViewport({ ratio: 1 })
    await search.fill('alt text')
    const description = bar.getByRole('button', { name: '編輯圖片描述', exact: true })
    await expect(description).toBeVisible()
    expect((await description.boundingBox())!.width).toBeGreaterThan(240)
    await expect(opacity).toBeHidden()
    if (testInfo.project.name === 'chromium')
      await page.screenshot({
        path: testInfo.outputPath('component-action-alt-search-320.png'),
        animations: 'disabled',
      })
    await search.fill('不透明度')
    await expect(opacity).toBeVisible()
    await expect(bar.getByText('沒有符合的元件操作。')).toBeHidden()
    await expect(move).toBeHidden()
    if (testInfo.project.name === 'chromium')
      await testInfo.attach('image-toolbar-search', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await search.press('ArrowDown')
    await expect(opacity).toBeFocused()
    await page.keyboard.press('Enter')
    const opacityControls = page.getByRole('group', { name: '調整不透明度', exact: true })
    const amount = opacityControls.getByRole('spinbutton')
    await expect(amount).toBeFocused()
    await amount.fill('40')
    await expect(photo).toHaveCSS('opacity', '0.4')
    await amount.press('Escape')
    await expect(photo).toHaveCSS('opacity', '1')
    await expect(more).toBeFocused()
    await expect(search).toBeHidden()

    await more.press('Enter')
    await expect(search).toBeFocused()
    await search.fill('不透明度')
    await page.keyboard.press('Escape')
    await expect(more).toBeFocused()
    await expect(search).toBeHidden()
    await more.tap()
    await expect(search).toHaveValue('')
    await search.tap()
    await search.fill('圖片寬度')
    await expect(bar.getByRole('button', { name: '調整圖片寬度', exact: true })).toBeVisible()
    await expect(opacity).toBeHidden()
    await back.tap()
    await expect(more).toBeFocused()

    const pathTrigger = page.getByRole('button', { name: '元件路徑', exact: true })
    await pathTrigger.tap()
    const path = page.getByRole('dialog', { name: '元件路徑', exact: true })
    const fullName = path.getByText('版畫工作坊學員作品與製作過程的照片選輯', { exact: true })
    await expect(fullName).toBeVisible()
    expect(await fullName.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await path.getByRole('button', { name: '關閉', exact: true }).tap()

    const parent = bar.locator('button[aria-label="選取父層"]')
    await page.setViewportSize({ width: 560, height: 568 })
    await expect(parent).toBeVisible()
    await expect
      .poll(() => parent.evaluate((el) => el.parentElement?.className))
      .toBe('sigil-selection-identity')
    await parent.focus()
    await page.setViewportSize({ width: 320, height: 568 })
    await expect
      .poll(() => parent.evaluate((el) => el.parentElement?.className))
      .toBe('sigil-selection-commands')
    await expect(parent).toBeFocused()

    await atFrameTop(photo, -300)
    await expect(locate).toBeVisible()
    const offscreen = await checkLayout()
    expect(errors).toEqual([])
    await testInfo.attach('image-toolbar-layout', {
      body: JSON.stringify({ selected, additional, offscreen }),
      contentType: 'application/json',
    })
  })
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  const touch = viewport.width === 375
  test.describe(`${viewport.width}px 複製到指定位置`, () => {
    test.use({ viewport, hasTouch: touch })
    test('指定同層位置建立副本，保留原件、重寫內部連結並可單步復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.addInitScript((doc) => {
        const key = 'sigil-demo-activity-v1'
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(doc))
      }, registrationCardPage)
      await page.goto('/activity/')
      const canvas = frame(page)
      const source = row(page, 'card')
      const destination = row(page, 'destination')
      const copy = destination.locator('article')
      const top = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const dialog = page.getByRole('dialog', { name: '複製到指定位置', exact: true })
      const create = dialog.getByRole('button', { name: '建立副本', exact: true })
      const more = top('更多工具')
      if (touch) {
        await source.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        const box = (await source.boundingBox())!
        await page.touchscreen.tap(box.x + 5, box.y + 5)
      } else {
        const tree = page.getByRole('tree', { name: '圖層', exact: true })
        const root = tree.getByRole('treeitem', { name: '工作坊場次', exact: true })
        if ((await root.getAttribute('aria-expanded')) === 'false') await root.press('ArrowRight')
        const layer = tree.getByRole('treeitem', { name: '報名卡', exact: true })
        await layer.press('Enter')
        await layer.press('Shift+F10')
        await page.getByRole('menuitem', { name: '複製到指定位置', exact: true }).press('Enter')
        await expect(dialog.getByRole('radio', { name: '建立副本', exact: true })).toBeChecked()
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(copy).toHaveCount(0)
      }
      await expect(source).toHaveAttribute('data-sigil-selected', '1')
      await activate(toolbar(page).getByRole('button', { name: '移動元件', exact: true }))
      const move = page.getByRole('dialog', { name: '移動元件', exact: true })
      const mode = move.getByRole('radio', { name: '建立副本', exact: true })
      if (touch) await mode.tap()
      else await mode.press('Space')
      await expect(dialog).toBeVisible()
      await dialog.getByRole('searchbox', { name: '搜尋目的地', exact: true }).fill('晚場')
      await dialog
        .getByRole('combobox', { name: '目的地', exact: true })
        .selectOption('destination')
      await dialog.getByRole('combobox', { name: '插入位置', exact: true }).selectOption('before')
      await dialog
        .getByRole('combobox', { name: '放在這個元件之前', exact: true })
        .selectOption('evening-note')
      await expect(create).toBeEnabled()
      await expect(copy).toHaveCount(0)
      const rect = await dialog.evaluate((el) => el.getBoundingClientRect().toJSON())
      expect(rect.left).toBeGreaterThanOrEqual(0)
      expect(rect.right).toBeLessThanOrEqual(viewport.width)
      const controls = await dialog
        .locator('label:has(input[type="radio"]), button, select, input[type="search"]')
        .filter({ visible: true })
        .evaluateAll((els) =>
          els.map((el) => {
            const { width, height } = el.getBoundingClientRect()
            return Math.min(width, height)
          }),
        )
      const minControlSize = Math.min(...controls)
      if (touch) expect(minControlSize).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath(`copy-to-${viewport.width}.png`),
          animations: 'disabled',
        })
      await activate(create)
      await expect(dialog).toBeHidden()
      await expect(copy).toHaveAttribute('data-sigil-selected', '1')
      const copyId = (await copy.getAttribute('data-sigil-id'))!
      expect(copyId).not.toBe('card')
      const order = () =>
        destination
          .locator(':scope > *')
          .evaluateAll((nodes) => nodes.map((el) => el.getAttribute('data-sigil-id')))
      expect(await order()).toEqual(['evening-title', copyId, 'evening-note'])
      await expect(source.locator('h2')).toHaveAttribute('id', 'terms')
      await expect(source.getByRole('link')).toHaveAttribute('href', '#terms')
      const copyAnchor = (await copy.locator('h2').getAttribute('id'))!
      expect(copyAnchor).toBeTruthy()
      expect(copyAnchor).not.toBe('terms')
      await expect(copy.getByRole('link')).toHaveAttribute('href', '#' + copyAnchor)
      if (touch) await more.tap()
      const history = top('編輯歷程')
      await activate(history)
      const log = page.getByRole('dialog', { name: '編輯歷程', exact: true })
      await expect(log.getByRole('option')).toHaveCount(2)
      const historyLabels = await log.getByRole('option').allTextContents()
      await page.keyboard.press('Escape')
      if (touch) await more.tap()
      await activate(top('復原'))
      await expect(copy).toHaveCount(0)
      await expect(canvas.locator('article')).toHaveCount(1)
      await expect(top('復原')).toBeDisabled()
      await activate(top('重做'))
      await expect(copy).toHaveAttribute('data-sigil-id', copyId)
      await expect(copy).toHaveAttribute('data-sigil-selected', '1')
      await activate(top('存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await expect(top('存檔')).toBeDisabled()
      await page.reload()
      await expect(copy).toHaveAttribute('data-sigil-id', copyId)
      await expect(copy.getByRole('link')).toHaveAttribute('href', '#' + copyAnchor)
      await expect(source.getByRole('link')).toHaveAttribute('href', '#terms')
      expect(await order()).toEqual(['evening-title', copyId, 'evening-note'])
      expect(errors).toEqual([])
      await info.attach('copy-destination', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          rect,
          minControlSize,
          copyId,
          copyAnchor,
          historyLabels,
          order: await order(),
        }),
      })
    })
  })
}

async function openStepFixture(page: Page, touch: boolean) {
  const errors = await prepareDemo(page)
  const row: ComponentNode = {
    id: 'step-row',
    type: 'section',
    name: 'Schedule',
    style: { display: 'flex', 'flex-wrap': 'wrap', gap: '12px' },
    children: ['start', 'topic', 'break', 'divider', 'following'].map((id) => ({
      id,
      type: 'text',
      tagName: 'p',
      name: id,
      content: id,
      style: { padding: '8px', margin: '0' },
      ...(id === 'divider' && { locked: true }),
    })),
  }
  if (touch) {
    await page.addInitScript((schedule) => {
      localStorage.setItem(
        'sigil-demo-activity-v1',
        JSON.stringify({
          version: 1,
          meta: { title: '議程頁' },
          root: { id: 'event', type: 'section', children: [schedule] },
        }),
      )
    }, row)
    await page.goto('/activity/')
  } else {
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate((schedule) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children: [schedule] })
    }, row)
  }
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const node = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
  const items = canvas.locator('[data-sigil-id="step-row"] > [data-sigil-id]')
  const order = () =>
    items.evaluateAll((nodes) => nodes.map((item) => item.getAttribute('data-sigil-id')))
  const select = async (id: string) => {
    const target = node(id)
    const box = (await target.boundingBox())!
    if (touch) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
    else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await expect(target).toHaveAttribute('data-sigil-selected', '1')
  }
  return { errors, node, order, select }
}

for (const touch of [false, true]) {
  test.describe(touch ? 'Studio 320 px' : '嵌入版桌面', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 780 }, hasTouch: touch })

    test('在畫布調整同層位置並保留選取，遇到鎖定圖層停止', async ({ page }, info) => {
      const { errors, node, order, select } = await openStepFixture(page, touch)
      const target = node('topic')
      const first = ['topic', 'start', 'break', 'divider', 'following']
      const original = ['start', 'topic', 'break', 'divider', 'following']
      const last = ['start', 'break', 'topic', 'divider', 'following']
      await select('topic')

      const toolbar = page.getByRole('toolbar', {
        name: touch ? '元件操作' : 'Component actions',
        exact: true,
      })
      const earlier = toolbar.getByRole('button', {
        name: touch ? '同層往前移' : 'Move earlier among siblings',
        exact: true,
      })
      const later = toolbar.getByRole('button', {
        name: touch ? '同層往後移' : 'Move later among siblings',
        exact: true,
      })
      const more = toolbar.getByRole('button', {
        name: touch ? '更多元件操作' : 'More component actions',
        exact: true,
      })
      const overlay = page.locator('.sigil-canvas-overlay')
      if (touch) {
        if (!(await earlier.isVisible())) await more.tap()
        await expect(earlier).toBeEnabled()
        if (info.project.name === 'chromium')
          await info.attach('quick-order-320', {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
        await earlier.tap()
      } else {
        await page.getByRole('button', { name: 'Preview', exact: true }).press('Alt+ArrowUp')
        expect(await order()).toEqual(original)
        await overlay.press('Alt+ArrowUp')
      }
      await expect.poll(order).toEqual(first)
      await expect(target).toHaveAttribute('data-sigil-selected', '1')
      if (touch) {
        for (let i = 0; i < 2; i++) {
          if (!(await later.isVisible())) await more.tap()
          await later.tap()
        }
        await expect(later).toBeDisabled()
      } else {
        if (!(await later.isVisible())) await more.press('Enter')
        await expect(later).toHaveAttribute('aria-keyshortcuts', 'Alt+ArrowDown')
        await later.press('Alt+ArrowDown')
        await overlay.press('Alt+ArrowDown')
        await overlay.press('Alt+ArrowDown')
      }
      await expect.poll(order).toEqual(last)
      await expect(target).toHaveAttribute('data-sigil-selected', '1')
      if (touch) {
        const undo = page.getByRole('button', { name: '復原', exact: true })
        if (!(await undo.isVisible()))
          await page.getByRole('button', { name: '更多工具', exact: true }).tap()
        await undo.tap()
      } else await overlay.press('ControlOrMeta+z')
      await expect.poll(order).toEqual(original)
      await expect(target).toHaveAttribute('data-sigil-selected', '1')
      if (!touch) {
        await target.evaluate((node) => {
          Object.defineProperty(node.parentElement, 'moveBefore', { value: undefined })
          const embedded = node.ownerDocument.createElement('iframe')
          embedded.title = 'Embedded form'
          node.append(embedded)
        })
        await overlay.press('Alt+ArrowUp')
        expect(await order()).toEqual(original)
        await expect(target.locator('iframe[title="Embedded form"]')).toHaveCount(1)
      }
      expect(errors).toEqual([])
    })

    test('在圖層樹移動焦點所在圖層並保留畫布選取', async ({ page }, info) => {
      const { errors, node, order, select } = await openStepFixture(page, touch)
      const original = ['start', 'topic', 'break', 'divider', 'following']
      await select('break')
      if (touch) {
        await page.getByRole('button', { name: '圖層／設定', exact: true }).tap()
        const drawer = page.locator('[data-compact-panel="settings"]')
        await drawer.getByRole('button', { name: '圖層', exact: true }).tap()
      }
      const tree = page.getByRole('tree', { name: touch ? '圖層' : 'Layers', exact: true })
      const row = (id: string) => tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)
      const group = row('step-row')
      if ((await group.getAttribute('aria-expanded')) === 'false') await group.press('ArrowRight')
      const start = row('start')
      const topic = row('topic')
      const divider = row('divider')
      await start.press('ArrowDown')
      await expect(topic).toBeFocused()
      await expect(topic).toHaveAttribute('aria-selected', 'false')
      await topic.press('Alt+ArrowUp')
      await expect.poll(order).toEqual(['topic', 'start', 'break', 'divider', 'following'])
      await expect(topic).toBeFocused()
      await expect(row('break')).toHaveAttribute('aria-selected', 'true')
      await topic.press('Alt+ArrowDown')
      await expect.poll(order).toEqual(original)
      await topic.press('Alt+ArrowDown')
      const final = ['start', 'break', 'topic', 'divider', 'following']
      await expect.poll(order).toEqual(final)
      await topic.press('Alt+ArrowDown')
      expect(await order()).toEqual(final)
      await expect(topic).toBeFocused()
      await divider.press('Alt+ArrowUp')
      expect(await order()).toEqual(final)
      await expect(divider).toBeFocused()
      await page.keyboard.press('ArrowUp')
      await expect(topic).toBeFocused()
      if (touch) {
        if (info.project.name === 'chromium')
          await page.screenshot({
            path: info.outputPath('layer-order-320.png'),
            animations: 'disabled',
          })
        await page.getByRole('button', { name: '關閉面板', exact: true }).tap()
        const undo = page.getByRole('button', { name: '復原', exact: true })
        if (!(await undo.isVisible()))
          await page.getByRole('button', { name: '更多工具', exact: true }).tap()
        await undo.tap()
      } else {
        await topic.press('ControlOrMeta+z')
        await expect(topic).toBeFocused()
      }
      await expect.poll(order).toEqual(original)
      await expect(node('break')).toHaveAttribute('data-sigil-selected', '1')
      expect(errors).toEqual([])
    })
  })
}
