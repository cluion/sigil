import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const doc: SigilDoc = {
  version: 1,
  meta: { title: '社區教室場次' },
  root: {
    id: 'page',
    type: 'section',
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: '社區教室場次' },
      {
        id: 'sessions',
        type: 'section',
        name: '場次選單',
        attributes: { id: 'sessions' },
        style: {
          display: 'flex',
          'flex-flow': 'row nowrap',
          'max-width': '260px',
          'min-height': '180px',
          gap: '8px',
          'background-color': '#ecfeff',
        },
        children: ['上午場', '下午場', '晚間場'].map((name, index) => ({
          id: 'slot-' + index,
          type: 'text',
          tagName: 'p',
          content: name,
          style: {
            width: '96px',
            'min-width': '96px',
            height: '40px',
            margin: '0px',
            'background-color': '#e0e7ff',
          },
        })),
      },
    ],
  },
}

function arrangement(root: Locator) {
  return root.evaluate((container) => {
    const [first, second, third] = Array.from(container.children, (node) =>
      node.getBoundingClientRect(),
    )
    return {
      wrapped: third!.top > first!.top,
      reversed: second!.left < first!.left,
      twoOnFirstRow: Math.abs(first!.top - second!.top) < 0.1,
    }
  })
}

const baseline = { wrapped: false, reversed: false, twoOnFirstRow: true }
const previewed = { wrapped: true, reversed: true, twoOnFirstRow: true }

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控 Flex 排列' : '桌面鍵盤 Flex 排列', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 800 }, hasTouch: touch })

    test('從畫布預覽四項排列，取消或一次套用後可復原並存檔', async ({ page, browser }, info) => {
      const key = 'canvas-flex-' + (touch ? 'mobile' : 'desktop')
      await seedEditorPage(page, key, doc)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      async function tool(name: string) {
        if (!(await button(name).isVisible())) await activate(button('更多工具'))
        await activate(button(name))
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const sessions = frame.locator('#sessions')
      const first = frame.getByText('上午場', { exact: true })
      const panel = page.getByRole('group', { name: '版面輔助線', exact: true })
      const trigger = panel.getByRole('button', { name: '調整 Flex 排列', exact: true })
      const form = panel.getByRole('form', { name: '調整 Flex 排列', exact: true })
      const direction = form.getByLabel('排列方向', { exact: true })
      const wrap = form.getByLabel('項目換行', { exact: true })
      const main = form.getByLabel('主軸對齊', { exact: true })
      const cross = form.getByLabel('交叉軸對齊', { exact: true })
      const apply = form.getByRole('button', { name: '套用排列', exact: true })
      await tool('手機')
      await first.scrollIntoViewIfNeeded()
      const { x, y, width, height } = (await first.boundingBox())!
      if (touch) await page.touchscreen.tap(x + width / 2, y + height / 2)
      else await page.mouse.click(x + width / 2, y + height / 2)
      await expect(first).toHaveAttribute('data-sigil-selected', '1')
      await tool('搜尋指令')
      const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
      const query = palette.getByRole('combobox')
      await query.fill('版面輔助線')
      if (touch) await palette.getByRole('option', { name: '版面輔助線', exact: true }).tap()
      else await query.press('Enter')
      await expect(sessions).toHaveAttribute('data-sigil-layout-guides', '')
      await expect.poll(() => arrangement(sessions)).toEqual(baseline)
      await activate(trigger)
      await expect(direction).toBeFocused()
      await expect(direction).toHaveValue('row')
      await expect(wrap).toHaveValue('nowrap')
      await direction.selectOption('column')
      await cross.selectOption('center')
      await expect(sessions).toHaveCSS('flex-direction', 'column')
      await expect(sessions).toHaveCSS('align-items', 'center')
      await expect(first).toBeInViewport()
      await expect(button('存檔')).toBeDisabled()
      if (touch) await activate(form.getByRole('button', { name: '取消', exact: true }))
      else await direction.press('Escape')
      await expect(trigger).toBeFocused()
      await expect.poll(() => arrangement(sessions)).toEqual(baseline)

      await activate(trigger)
      await direction.selectOption('row-reverse')
      await wrap.selectOption('wrap')
      await main.selectOption('center')
      await cross.selectOption('flex-end')
      await expect(sessions).toHaveCSS('justify-content', 'center')
      await expect(sessions).toHaveCSS('align-items', 'flex-end')
      await expect.poll(() => arrangement(sessions)).toEqual(previewed)
      await expect(apply).toBeInViewport()
      if (touch) {
        expect((await direction.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBe(320)
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'flex-preview-mobile' : 'flex-preview-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await activate(apply)
      await expect(form).toBeHidden()
      await expect(trigger).toBeFocused()
      await tool('復原')
      await expect.poll(() => arrangement(sessions)).toEqual(baseline)
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expect.poll(() => arrangement(sessions)).toEqual(previewed)
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saved).status()).toBe(200)
      const stored = (await page.request.get('/sigil/pages/' + key).then((r) => r.json())) as {
        doc: SigilDoc
      }
      const model = findNode(stored.doc.root, 'sessions')
      expect(model?.style?.['flex-flow']).toBe('row nowrap')
      expect(model?.responsiveStyles).toEqual({
        mobile: {
          'flex-direction': 'row-reverse',
          'flex-wrap': 'wrap',
          'justify-content': 'center',
          'align-items': 'flex-end',
        },
      })
      await page.reload()
      await tool('手機')
      await expect.poll(() => arrangement(sessions)).toEqual(previewed)
      await expect(sessions).toHaveCSS('gap', '8px')
      await tool('匯出')
      const download = page.waitForEvent('download')
      await activate(
        page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }),
      )
      const file = info.outputPath('canvas-flex.html')
      await (await download).saveAs(file)
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: 480, height: 740 },
      })
      const requests: string[] = []
      try {
        await offline.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(file).href)
        await offline.setOffline(true)
        const layout = reader.locator('#sessions')
        await expect.poll(() => arrangement(layout)).toEqual(previewed)
        await reader.setViewportSize({ width: 481, height: 740 })
        await expect.poll(() => arrangement(layout)).toEqual(baseline)
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }
    })

    test('預覽沿用平板排列，可返回草稿，套用時保留手機間距', async ({ page }, info) => {
      const key = touch ? 'canvas-flex-inherit-touch' : 'canvas-flex-inherit-keys'
      const initial = structuredClone(doc)
      const model = findNode(initial.root, 'sessions')!
      model.responsiveStyles = {
        tablet: {
          'flex-flow': 'row wrap',
          'justify-content': 'center',
          'align-items': 'flex-start',
        },
        mobile: {
          'flex-flow': 'column nowrap',
          'justify-content': 'flex-start',
          'align-items': 'center',
          'row-gap': '16px',
        },
      }
      await seedEditorPage(page, key, initial)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      async function tool(name: string) {
        const more = button('更多工具')
        if (!(await button(name).isVisible())) await activate(more)
        await activate(button(name))
        if (touch && (await more.getAttribute('aria-expanded')) === 'true') await activate(more)
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const sessions = frame.locator('#sessions')
      const panel = page.getByRole('group', { name: '版面輔助線', exact: true })
      const trigger = page
        .getByRole('toolbar', { name: '元件操作', exact: true })
        .getByRole('button', { name: '調整 Flex 排列', exact: true })
      const form = panel.getByRole('form', { name: '調整 Flex 排列', exact: true })
      const direction = form.getByLabel('排列方向', { exact: true })
      const cross = form.getByLabel('交叉軸對齊', { exact: true })
      const inherit = form.getByRole('button', { name: '預覽沿用上層', exact: true })
      const back = form.getByRole('button', { name: '返回排列編輯', exact: true })
      const gaps = panel.getByRole('form', { name: '調整間距', exact: true })
      const toGaps = panel.getByRole('button', { name: '調整間距', exact: true })
      const original = panel.getByRole('button', { name: '查看原版面', exact: true })
      const preview = panel.getByRole('button', { name: '回到試排', exact: true })
      const prompt = panel.getByRole('group', { name: '切換版面工具', exact: true })
      const keep = prompt.getByRole('button', { name: '繼續編輯', exact: true })
      const applyAndSwitch = prompt.getByRole('button', { name: '套用並切換', exact: true })
      const inheritedLayout = { wrapped: true, reversed: false, twoOnFirstRow: true }
      await tool('手機')
      await sessions.scrollIntoViewIfNeeded()
      const { x, y } = (await sessions.boundingBox())!
      if (touch) await page.touchscreen.tap(x + 4, y + 6)
      else await page.mouse.click(x + 4, y + 6)
      await expect(sessions).toHaveAttribute('data-sigil-selected', '1')
      await expect(trigger).toBeInViewport({ ratio: 1 })
      await expect(trigger.locator('span')).toBeVisible()
      await expect(trigger.locator('span')).toHaveText('調整 Flex 排列')
      await expect(panel).toBeHidden()
      await expect(sessions).toHaveCSS('flex-direction', 'column')
      if (info.project.name === 'chromium') {
        await info.attach(
          touch ? 'flex-container-shortcut-touch' : 'flex-container-shortcut-desktop',
          {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          },
        )
      }

      await activate(trigger)
      await direction.selectOption('row-reverse')
      await cross.selectOption('flex-end')
      await activate(inherit)
      await expect(back).toBeFocused()
      await expect(direction).toBeHidden()
      await expect(form.getByRole('note')).toBeVisible()
      await expect(sessions).toHaveCSS('align-items', 'flex-start')
      await expect(sessions).toHaveCSS('justify-content', 'center')
      await expect(sessions).toHaveCSS('row-gap', '16px')
      await expect.poll(() => arrangement(sessions)).toEqual(inheritedLayout)
      await expect(button('存檔')).toBeDisabled()
      await activate(original)
      await expect(toGaps).toBeDisabled()
      await expect(sessions).toHaveCSS('flex-direction', 'column')
      await expect(sessions).toHaveCSS('align-items', 'center')
      await expect(sessions).toHaveCSS('row-gap', '16px')
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'flex-compare-original-touch' : 'flex-compare-original-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await activate(preview)
      await expect(form.getByRole('note')).toBeVisible()
      await expect.poll(() => arrangement(sessions)).toEqual(inheritedLayout)
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'flex-inherit-touch' : 'flex-inherit-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await activate(back)
      await expect(direction).toHaveValue('row-reverse')
      await expect(sessions).toHaveCSS('flex-direction', 'row-reverse')
      await expect(sessions).toHaveCSS('align-items', 'flex-end')
      await activate(inherit)
      if (touch) await activate(form.getByRole('button', { name: '取消', exact: true }))
      else await back.press('Escape')
      await expect(panel).toBeHidden()
      await expect(trigger).toBeFocused()
      await expect(sessions).toHaveCSS('flex-direction', 'column')
      await expect(button('存檔')).toBeDisabled()

      await activate(trigger)
      await activate(inherit)
      await activate(toGaps)
      await expect(keep).toBeFocused()
      await expect(form).toBeHidden()
      await expect(button('存檔')).toBeDisabled()
      await expect(applyAndSwitch).toBeInViewport({ ratio: 1 })
      if (touch) {
        expect((await applyAndSwitch.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
      }
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'flex-gap-switch-touch' : 'flex-gap-switch-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await activate(applyAndSwitch)
      const row = gaps.getByRole('textbox', { name: '列間距', exact: true })
      await expect(
        touch ? gaps.getByRole('button', { name: '0 px', exact: true }) : row,
      ).toBeFocused()
      await expect(row).toHaveValue('16px')
      await expect.poll(() => arrangement(sessions)).toEqual(inheritedLayout)
      await activate(gaps.getByRole('button', { name: '取消', exact: true }))
      await expect(panel).toBeHidden()
      await expect(trigger).toBeFocused()
      await expect.poll(() => arrangement(sessions)).toEqual(inheritedLayout)
      await tool('復原')
      await expect(sessions).toHaveCSS('flex-direction', 'column')
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expect(sessions).toHaveCSS('flex-direction', 'row')
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saved).status()).toBe(200)
      model.responsiveStyles.mobile = { 'row-gap': '16px' }
      expect((await (await page.request.get('/sigil/pages/' + key)).json()).doc).toEqual(initial)
      await page.reload()
      await tool('手機')
      await expect.poll(() => arrangement(sessions)).toEqual(inheritedLayout)
      await expect(sessions).toHaveCSS('row-gap', '16px')
    })
  })
}

test.describe('320 px Flex 項目', () => {
  test.use({ viewport: { width: 320, height: 760 }, hasTouch: true })

  test('在手機試排整列等寬，儲存及匯出後保留桌面排列', async ({ page, browser }, info) => {
    const key = 'canvas-flex-equal-width'
    const initial = structuredClone(doc)
    const sessions = initial.root.children![1]!
    for (const [index, child] of sessions.children!.entries()) {
      child.style = {
        ...child.style,
        width: `${50 + index * 24}px`,
        'min-width': '0',
        flex: '0 0 auto',
        padding: index === 0 ? '4px' : '8px',
      }
    }
    sessions.children![0]!.responsiveStyles = {
      tablet: { width: '60px' },
      mobile: { color: 'navy' },
    }
    sessions.children!.push({
      id: 'hidden-session',
      type: 'text',
      tagName: 'p',
      content: '候補場',
      hiddenOn: ['mobile'],
      style: { width: '72px' },
    })
    const original = structuredClone(initial)
    await seedEditorPage(page, key, initial)
    const button = (name: string, host: Page | Locator = page) =>
      host.getByRole('button', { name, exact: true })
    async function tool(name: string) {
      const more = button('更多工具')
      if (!(await button(name).isVisible())) await more.tap()
      await button(name).tap()
      if ((await more.getAttribute('aria-expanded')) === 'true') await more.tap()
    }
    const frame = page.frameLocator('iframe[title="編輯畫布"]')
    const row = frame.locator('#sessions')
    const cards = row.locator(':scope > [data-sigil-id^="slot-"]')
    const first = cards.first()
    const hidden = row.locator('[data-sigil-id="hidden-session"]')
    const panel = page.getByRole('group', { name: '版面輔助線', exact: true })
    const form = panel.getByRole('form', { name: '同列等寬', exact: true })
    const apply = button('套用等寬', form)
    const inherit = button('預覽沿用上層', form)
    const applyInherited = button('套用上層寬度', form)
    const widths = (list = cards) =>
      list.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().width))
    const spread = async (list = cards) => {
      const sizes = await widths(list)
      return Math.max(...sizes) - Math.min(...sizes)
    }
    async function openEqualWidths() {
      await first.scrollIntoViewIfNeeded()
      const bounds = (await first.boundingBox())!
      await page.touchscreen.tap(bounds.x + 8, bounds.y + 10)
      await expect(first).toHaveAttribute('data-sigil-selected', '1')
      const search = button('搜尋指令')
      if (!(await search.isVisible())) await button('更多工具').tap()
      await search.tap()
      const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
      await palette.getByRole('combobox').fill('同列等寬')
      await palette.getByRole('option', { name: '同列等寬', exact: true }).tap()
      await expect(first).toHaveAttribute('data-sigil-selected', '1')
    }
    const savedPage = () =>
      page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
    await tool('手機')
    await expect(first).toHaveCSS('width', '60px')
    const before = await widths()
    expect(await spread()).toBeGreaterThan(20)
    await openEqualWidths()
    await expect(inherit).toBeHidden()
    await expect(form.getByText('3 個項目平分此列的空間。')).toBeVisible()
    await expect(page.locator('[data-canvas-insert]')).toBeHidden()
    await expect(hidden).toBeHidden()
    await expect.poll(() => spread()).toBeLessThanOrEqual(1)
    await expect(button('存檔')).toBeDisabled()
    await button('查看原版面', panel).tap()
    await expect(hidden).toBeVisible()
    await expect.poll(() => widths()).toEqual(before)
    await button('回到試排', panel).tap()
    await expect.poll(() => spread()).toBeLessThanOrEqual(1)
    if (info.project.name === 'chromium')
      await info.attach('flex-equal-width-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await apply.tap()
    await expect(panel).toBeHidden()
    await expect(first).toHaveAttribute('data-sigil-selected', '1')
    await tool('復原')
    await expect.poll(() => widths()).toEqual(before)
    await tool('重做')
    await expect.poll(() => spread()).toBeLessThanOrEqual(1)
    const saving = savedPage()
    await tool('存檔')
    expect((await saving).status()).toBe(200)
    for (const child of sessions.children!.slice(0, 3)) {
      child.responsiveStyles = {
        ...child.responsiveStyles,
        mobile: {
          ...child.responsiveStyles?.mobile,
          'flex-grow': '1',
          'flex-shrink': '1',
          'flex-basis': '16px',
          'min-width': '0px',
          'box-sizing': 'border-box',
        },
      }
    }
    expect((await (await page.request.get('/sigil/pages/' + key)).json()).doc).toEqual(initial)
    await page.reload()
    await tool('手機')
    await expect.poll(() => spread()).toBeLessThanOrEqual(1)
    if (!(await button('匯出').isVisible())) await button('更多工具').tap()
    await button('匯出').tap()
    const exportDialog = page.getByRole('dialog')
    const download = page.waitForEvent('download')
    await button('下載 .html', exportDialog).tap()
    const file = info.outputPath('equal-width.html')
    await (await download).saveAs(file)
    await exportDialog.getByRole('button', { name: '關閉', exact: true }).last().tap()
    const offline = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 680 },
    })
    try {
      await offline.route(/^https?:/, (route) => route.abort())
      const reader = await offline.newPage()
      await reader.goto(pathToFileURL(file).href)
      await offline.setOffline(true)
      const exported = reader
        .locator('#sessions > p')
        .filter({ hasText: /^(上午場|下午場|晚間場)$/ })
      await expect(exported).toHaveCount(3)
      await expect.poll(() => spread(exported)).toBeLessThanOrEqual(1)
      await reader.setViewportSize({ width: 860, height: 680 })
      await expect.poll(() => spread(exported)).toBeGreaterThan(20)
      await expect(reader.getByText('候補場', { exact: true })).toBeVisible()
    } finally {
      await offline.close()
    }
    await openEqualWidths()
    await expect(inherit).toBeVisible()
    await inherit.tap()
    await expect(button('返回等寬試排', form)).toBeFocused()
    await expect(panel.getByRole('status')).toHaveText('手機 · 上層寬度')
    await expect.poll(() => widths()).toEqual(before)
    await expect(first).toHaveCSS('color', 'rgb(0, 0, 128)')
    await expect(row).toHaveCSS('gap', '8px')
    await expect(hidden).toBeHidden()
    await expect(button('存檔')).toBeDisabled()
    await button('查看原版面', panel).tap()
    await expect.poll(() => spread()).toBeLessThanOrEqual(1)
    await button('回到試排', panel).tap()
    await expect.poll(() => widths()).toEqual(before)
    if (info.project.name === 'chromium')
      await info.attach('flex-inherited-widths-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await button('返回等寬試排', form).tap()
    await expect.poll(() => spread()).toBeLessThanOrEqual(1)
    await inherit.tap()
    await applyInherited.tap()
    await expect(panel).toBeHidden()
    await expect.poll(() => widths()).toEqual(before)
    await tool('復原')
    await expect.poll(() => spread()).toBeLessThanOrEqual(1)
    await tool('重做')
    await expect.poll(() => widths()).toEqual(before)
    const resetting = savedPage()
    await tool('存檔')
    expect((await resetting).status()).toBe(200)
    expect((await (await page.request.get('/sigil/pages/' + key)).json()).doc).toEqual(original)
    await page.reload()
    await tool('手機')
    await expect.poll(() => widths()).toEqual(before)
    await expect(first).toHaveCSS('color', 'rgb(0, 0, 128)')
  })

  test('試排單張卡片的對齊、尺寸與空間分配，存檔後可預覽移除覆寫', async ({
    page,
    browser,
  }, info) => {
    const key = 'canvas-flex-item'
    const initial = structuredClone(doc)
    const container = initial.root.children![1]!
    container.style!['align-items'] = 'flex-start'
    for (const child of container.children!) {
      child.style = { ...child.style, width: '48px', 'min-width': 'auto', flex: '0 0 48px' }
    }
    const card = container.children![0]!
    card.responsiveStyles = { mobile: { 'align-self': 'center', color: 'navy' } }
    initial.root.children!.push({
      id: 'after-sessions',
      type: 'section',
      style: { 'min-height': '500px' },
    })
    await seedEditorPage(page, key, initial)

    const button = (name: string, host: Page | Locator = page) =>
      host.getByRole('button', { name, exact: true })
    const frame = page.frameLocator('iframe[title="編輯畫布"]')
    const sessions = frame.locator('#sessions')
    const first = frame.locator('[data-sigil-id="slot-0"]')
    const second = frame.locator('[data-sigil-id="slot-1"]')
    const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
    const panel = page.getByRole('group', { name: '版面輔助線', exact: true })
    const form = panel.getByRole('form', { name: '調整 Flex 項目', exact: true })
    const align = form.getByRole('combobox', { name: '個別對齊', exact: true })
    const grow = form.getByRole('combobox', { name: '填補空間', exact: true })
    const basis = form.getByRole('textbox', { name: '起始尺寸', exact: true })
    const shrink = form.getByRole('combobox', { name: '空間不足時', exact: true })
    const apply = button('套用項目', form)
    async function tool(name: string) {
      const more = button('更多工具')
      if (!(await button(name).isVisible())) await more.tap()
      await button(name).tap()
      if ((await more.getAttribute('aria-expanded')) === 'true') await more.tap()
    }
    async function open() {
      await first.scrollIntoViewIfNeeded()
      const bounds = (await first.boundingBox())!
      await page.touchscreen.tap(bounds.x + 8, bounds.y + 10)
      await expect(first).toHaveAttribute('data-sigil-selected', '1')
      await button('調整 Flex 項目', toolbar).tap()
      await expect(align).toBeFocused()
    }
    function size(card: Locator) {
      return card.evaluate((element) => {
        const bounds = element.getBoundingClientRect()
        return {
          width: bounds.width,
          top: bounds.top - element.parentElement!.getBoundingClientRect().top,
        }
      })
    }
    function fitsVertically(target: Locator) {
      return target.evaluate((element) => {
        const { top, bottom } = element.getBoundingClientRect()
        const height = element.ownerDocument.documentElement.clientHeight
        return top >= -1 && bottom <= height + 1
      })
    }
    await tool('手機')
    const original = await size(first)
    const sibling = await size(second)
    await sessions.evaluate((element) => {
      const view = element.ownerDocument.defaultView!
      view.scrollBy({ top: element.getBoundingClientRect().top + 24, behavior: 'instant' })
    })
    expect(await fitsVertically(sessions)).toBe(false)
    await open()
    await expect.poll(() => fitsVertically(sessions)).toBe(true)
    await expect(panel.getByRole('status')).toHaveText('手機 · 項目試排')
    await expect(align).toHaveValue('center')
    await align.selectOption('flex-end')
    await grow.selectOption('1')
    await expect.poll(async () => (await size(first)).width).toBeGreaterThan(original.width)
    await expect.poll(async () => (await size(first)).top).toBeGreaterThan(original.top)
    await expect(basis).toHaveValue('48px')
    await expect(shrink).toHaveValue('0')
    await basis.fill('50%')
    await expect(first).toHaveCSS('flex-basis', '50%')
    await basis.fill('160')
    await expect(first).toHaveCSS('flex-basis', '160px')
    await expect.poll(async () => (await size(first)).width).toBe(160)
    await shrink.selectOption('1')
    await expect.poll(async () => (await size(first)).width).toBeLessThan(160)
    await basis.fill('-20px')
    await expect(basis).toHaveAttribute('aria-invalid', 'true')
    await expect(form.getByRole('alert')).toHaveText(
      '請輸入 auto、尺寸或百分比，例如 160px 或 50%。',
    )
    await expect(apply).toBeDisabled()
    await expect(first).toHaveCSS('flex-basis', '160px')
    await expect.poll(() => size(second)).toEqual(sibling)
    await expect(button('存檔')).toBeDisabled()
    await button('查看原版面', panel).tap()
    await expect.poll(() => size(first)).toEqual(original)
    await button('回到試排', panel).tap()
    await expect(align).toHaveValue('flex-end')
    await expect(grow).toHaveValue('1')
    await expect(basis).toHaveValue('-20px')
    await expect(apply).toBeDisabled()
    await basis.fill('160px')
    await basis.press('Tab')
    await expect(form.getByRole('alert')).toBeHidden()
    await expect.poll(() => fitsVertically(sessions)).toBe(true)
    if (info.project.name === 'chromium')
      await info.attach('flex-preview-fit-mobile', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await page.setViewportSize({ width: 320, height: 680 })
    await expect.poll(() => fitsVertically(sessions)).toBe(false)
    await expect.poll(() => fitsVertically(first)).toBe(true)
    const canvasBox = (await page.locator('iframe[title="編輯畫布"]').boundingBox())!
    await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2)
    await page.mouse.wheel(0, 245)
    await expect.poll(() => fitsVertically(first)).toBe(false)
    await expect(basis).toHaveValue('160px')
    await button('查看原版面', panel).tap()
    await expect.poll(() => fitsVertically(first)).toBe(true)
    await button('回到試排', panel).tap()
    await expect.poll(() => fitsVertically(first)).toBe(true)
    await page.setViewportSize({ width: 320, height: 760 })
    await expect.poll(() => fitsVertically(sessions)).toBe(true)
    await apply.tap()
    await expect(form).toBeHidden()
    await tool('復原')
    await expect.poll(() => size(first)).toEqual(original)
    await tool('重做')
    await expect(first).toHaveCSS('flex-grow', '1')
    await expect(first).toHaveCSS('flex-basis', '160px')
    await expect(first).toHaveCSS('flex-shrink', '1')
    const saving = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
    )
    await tool('存檔')
    expect((await saving).status()).toBe(200)
    card.responsiveStyles.mobile = {
      'align-self': 'flex-end',
      color: 'navy',
      'flex-grow': '1',
      'flex-basis': '160px',
      'flex-shrink': '1',
    }
    expect((await (await page.request.get('/sigil/pages/' + key)).json()).doc).toEqual(initial)

    await page.reload()
    await tool('手機')
    await open()
    await expect(align).toHaveValue('flex-end')
    await expect(grow).toHaveValue('1')
    await expect(basis).toHaveValue('160px')
    await expect(shrink).toHaveValue('1')
    await button('預覽移除個別覆寫', form).tap()
    await expect.poll(() => size(first)).toEqual(sibling)
    await expect(first).toHaveCSS('color', 'rgb(0, 0, 128)')
    await apply.tap()
    await expect(form).toBeHidden()
    await expect(first).toHaveCSS('flex-grow', '0')
    await expect(first).toHaveCSS('flex-basis', '48px')
    await expect(first).toHaveCSS('flex-shrink', '0')
    await tool('復原')
    await expect(first).toHaveCSS('flex-grow', '1')
    await expect(first).toHaveCSS('align-self', 'flex-end')

    if (!(await button('匯出').isVisible())) await button('更多工具').tap()
    await button('匯出').tap()
    const download = page.waitForEvent('download')
    await button('下載 .html', page.getByRole('dialog')).tap()
    const file = info.outputPath('flex-item.html')
    await (await download).saveAs(file)
    const offline = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 680 },
    })
    try {
      await offline.route(/^https?:/, (route) => route.abort())
      const reader = await offline.newPage()
      await reader.goto(pathToFileURL(file).href)
      await offline.setOffline(true)
      const exported = reader.getByText('上午場', { exact: true })
      await expect(exported).toHaveCSS('flex-grow', '1')
      await expect(exported).toHaveCSS('align-self', 'flex-end')
      await expect(exported).toHaveCSS('flex-basis', '160px')
      await expect(exported).toHaveCSS('flex-shrink', '1')
      await reader.setViewportSize({ width: 481, height: 680 })
      await expect(exported).toHaveCSS('flex-grow', '0')
      await expect(exported).toHaveCSS('flex-basis', '48px')
      await expect(exported).toHaveCSS('flex-shrink', '0')
    } finally {
      await offline.close()
    }
  })

  test('忽略主軸尺寸下限時卡片才可縮小，且可還原裝置覆寫', async ({ page }, info) => {
    const key = 'canvas-flex-minimum'
    const initial = structuredClone(doc)
    const container = initial.root.children![1]!
    for (const child of container.children!) {
      child.style = { ...child.style, width: '48px', 'min-width': '48px', flex: '0 0 48px' }
    }
    const card = container.children![0]!
    card.style = { ...card.style, width: '160px', 'min-width': '160px', flex: '0 0 160px' }
    card.responsiveStyles = { mobile: { 'min-height': '32px' } }
    await seedEditorPage(page, key, initial)

    const button = (name: string, host: Page | Locator = page) =>
      host.getByRole('button', { name, exact: true })
    const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
    const panel = page.getByRole('group', { name: '版面輔助線', exact: true })
    const form = panel.getByRole('form', { name: '調整 Flex 項目', exact: true })
    const cardElement = page
      .frameLocator('iframe[title="編輯畫布"]')
      .locator('[data-sigil-id="slot-0"]')
    const shrink = form.getByRole('combobox', { name: '空間不足時', exact: true })
    const apply = button('套用項目', form)
    const width = () => cardElement.evaluate((element) => element.getBoundingClientRect().width)
    async function tool(name: string) {
      const more = button('更多工具')
      if (!(await button(name).isVisible())) await more.tap()
      await button(name).tap()
      if ((await more.getAttribute('aria-expanded')) === 'true') await more.tap()
    }
    async function open() {
      await cardElement.scrollIntoViewIfNeeded()
      const bounds = (await cardElement.boundingBox())!
      await page.touchscreen.tap(bounds.x + 8, bounds.y + 10)
      await expect(cardElement).toHaveAttribute('data-sigil-selected', '1')
      await button('調整 Flex 項目', toolbar).tap()
    }

    await tool('手機')
    await open()
    await shrink.selectOption('1')
    await expect(cardElement).toHaveCSS('flex-shrink', '1')
    await expect(cardElement).toHaveCSS('min-width', '160px')
    await expect.poll(width).toBe(160)
    await shrink.selectOption('below-minimum')
    await expect(cardElement).toHaveCSS('min-width', '0px')
    await expect.poll(width).toBeLessThan(160)
    await button('查看原版面', panel).tap()
    await expect.poll(width).toBe(160)
    await button('回到試排', panel).tap()
    await expect(shrink).toHaveValue('below-minimum')
    await expect.poll(width).toBeLessThan(160)
    if (info.project.name === 'chromium')
      await info.attach('flex-shrink-minimum-mobile', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await apply.tap()
    await tool('復原')
    await expect(cardElement).toHaveCSS('min-width', '160px')
    await expect(cardElement).toHaveCSS('flex-shrink', '0')
    await tool('重做')
    await expect(cardElement).toHaveCSS('min-width', '0px')
    const saving = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
    )
    await tool('存檔')
    expect((await saving).status()).toBe(200)
    card.responsiveStyles.mobile = { 'min-height': '32px', 'flex-shrink': '1', 'min-width': '0px' }
    expect((await (await page.request.get('/sigil/pages/' + key)).json()).doc).toEqual(initial)
    await page.reload()
    await tool('手機')
    await open()
    await expect(shrink).toHaveValue('below-minimum')
    await shrink.selectOption('1')
    await expect(cardElement).toHaveCSS('min-width', 'auto')
    await expect(apply).toBeEnabled()
    await button('預覽移除個別覆寫', form).tap()
    await expect(cardElement).toHaveCSS('min-width', '160px')
    await expect(cardElement).toHaveCSS('min-height', '32px')
    await apply.tap()
    await expect(cardElement).toHaveCSS('flex-shrink', '0')
    await expect(cardElement).toHaveCSS('min-height', '32px')
  })
})
