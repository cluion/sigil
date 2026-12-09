import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const draft: SigilDoc = {
  version: 1,
  meta: { title: '版畫工作室開放日' },
  root: {
    id: 'program',
    type: 'section',
    name: '版畫工作室開放日',
    style: { padding: '18px', color: '#233648', background: '#f3f1e9' },
    children: ['上午', '下午'].map((part, index) => ({
      id: 'card-' + index,
      type: 'section',
      tagName: 'article',
      name: '體驗卡',
      style: { padding: '16px', background: '#fff', 'margin-bottom': '12px' },
      children: [
        { id: 'title-' + index, type: 'text', tagName: 'h2', content: part + '場次' },
        {
          id: 'schedule-' + index,
          type: 'section',
          name: '場次列表',
          children: Array.from({ length: 36 }, (_, i) => ({
            id: 'slot-' + index + '-' + i,
            type: 'section',
            name: part + '體驗 ' + (i + 1),
            attributes: { id: 'fees-' + index + '-' + i },
            style: { display: 'flex', 'align-items': 'center', gap: '12px', padding: '4px' },
            children: [
              { id: 'step-' + index + '-' + i, type: 'text', content: part + '體驗 ' + (i + 1) },
              {
                id: 'link-' + index + '-' + i,
                type: 'text',
                tagName: 'a',
                content: '報名',
                attributes: { href: '#fees-' + index + '-' + i },
                style: { display: 'inline-block', padding: '8px', color: '#24523b' },
              },
            ],
          })),
        },
      ],
    })),
  },
}

const button = (host: Locator | Page, name: string) =>
  host.getByRole('button', { name, exact: true })
const panel = (page: Page) => page.locator('.sigil-layer-search')
const treeRow = (page: Page, id: string) =>
  page.locator('[role="treeitem"][data-layer-id="' + id + '"]')
const result = (page: Page, id: string) => panel(page).locator('[data-layer-result="' + id + '"]')
const node = (page: Page, id: string) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="' + id + '"]')

async function openActivity(page: Page, doc = draft) {
  const errors = await prepareDemo(page)
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    doc,
  )
  await page.goto('/activity/')
  await expect(node(page, 'title-0')).toBeVisible()
  return errors
}

async function pick(page: Page, id: string, action: 'click' | 'context' | 'tap' = 'click') {
  const item = node(page, id)
  await item.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
  const bounds = (await item.boundingBox())!
  const x = bounds.x + bounds.width / 2
  const y = bounds.y + bounds.height / 2
  if (action === 'tap') await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y, { button: action === 'context' ? 'right' : 'left' })
  await expect(item).toHaveAttribute('data-sigil-selected', '1')
}

function hit(locator: Locator) {
  return locator.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const x = Math.min(rect.right - 1, rect.left + rect.width / 2)
    const y = rect.top + rect.height / 2
    const target = document.elementFromPoint(x, y)
    return {
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      hit: rect.width > 0 && rect.height > 0 && el.contains(target),
      covering: target?.className,
      viewport: innerHeight,
    }
  })
}

async function expectShown(page: Page, id: string) {
  const row = treeRow(page, id)
  await expect(row).toBeFocused()
  await expect(row).toHaveAttribute('aria-selected', 'true')
  await expect(row).toHaveAttribute('tabindex', '0')
  await expect.poll(async () => (await hit(row.locator('.sigil-layer-label'))).hit).toBe(true)
  return row
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('reveal-layer-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test('從搜尋中的另一張體驗卡定位圖層，再回到原範圍第二頁的報名連結', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openActivity(page)
  await treeRow(page, 'card-0').click()
  await button(panel(page), '搜尋此容器').click()
  const query = panel(page).getByRole('searchbox')
  const filter = panel(page).getByRole('combobox', { name: '元件類型', exact: true })
  await query.fill('報名')
  await filter.selectOption('link')
  await expect(panel(page).locator('[data-layer-result]')).toHaveCount(30)
  await button(panel(page), '顯示更多結果').press('Enter')
  const previous = result(page, 'link-0-30')
  await expect(previous).toBeFocused()
  await previous.press('Enter')
  await expect(node(page, 'link-0-30')).toHaveAttribute('data-sigil-selected', '1')
  await expect(previous).toBeFocused()

  await pick(page, 'link-1-35', 'context')
  await expect(page.getByRole('tree')).toBeHidden()
  await page.getByRole('menuitem', { name: '在圖層中顯示', exact: true }).click()
  const located = await expectShown(page, 'link-1-35')
  await expect(treeRow(page, 'slot-1-35')).toHaveAttribute('aria-expanded', 'true')
  await expect(treeRow(page, 'card-1')).toHaveAttribute('aria-expanded', 'true')
  await screenshot(page, info, 'desktop')
  await located.press('ArrowUp')
  await expect(treeRow(page, 'step-1-35')).toBeFocused()
  await treeRow(page, 'step-1-35').press('ArrowLeft')
  await expect(treeRow(page, 'slot-1-35')).toBeFocused()
  await expect(node(page, 'link-1-35')).toHaveAttribute('data-sigil-selected', '1')
  await pick(page, 'link-1-11')
  await button(page.getByRole('toolbar', { name: '元件操作' }), '在圖層中顯示').click()
  await (await expectShown(page, 'link-1-11')).press('Escape')

  await expect(query).toHaveValue('報名')
  await expect(filter).toHaveValue('link')
  await expect(panel(page)).toContainText('體驗卡 (1/2)')
  await expect(panel(page).locator('[data-layer-result]')).toHaveCount(36)
  await expect(previous).toBeFocused()
  await expect.poll(async () => (await hit(previous)).hit).toBe(true)
  await screenshot(page, info, 'returned')
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('收合其他分支時定位到目前場次，還原展開後可沿用圖層搜尋', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openActivity(page)
  for (const id of ['card-0', 'schedule-0', 'slot-0-0']) {
    await treeRow(page, id)
      .getByRole('button', { name: /展開子圖層/ })
      .press('Enter')
  }
  await expect(treeRow(page, 'link-0-0')).toBeVisible()
  await pick(page, 'link-1-12')
  const selected = node(page, 'link-1-12')
  const y = await selected.evaluate((element) => element.ownerDocument.defaultView!.scrollY)
  await expect(treeRow(page, 'slot-1-12')).toHaveAttribute('aria-expanded', 'true')
  const query = panel(page).getByRole('searchbox')
  await query.fill('上午 報名')
  await expect(page.getByRole('tree')).toBeHidden()

  await button(page, '搜尋指令').press('Enter')
  const palette = page.getByRole('dialog', { name: '指令面板' })
  await palette.getByRole('combobox').fill('收合其他分支')
  await palette.getByRole('option', { name: '收合其他分支', exact: true }).press('Enter')
  await expectShown(page, 'link-1-12')
  await expect(treeRow(page, 'card-0')).toHaveAttribute('aria-expanded', 'false')
  await expect(treeRow(page, 'link-0-0')).toHaveCount(0)
  await expect(treeRow(page, 'card-1')).toHaveAttribute('aria-expanded', 'true')
  await expect(treeRow(page, 'slot-1-12')).toHaveAttribute('aria-expanded', 'true')
  await expect(selected).toHaveAttribute('data-sigil-selected', '1')
  expect(await selected.evaluate((element) => element.ownerDocument.defaultView!.scrollY)).toBe(y)
  await screenshot(page, info, 'collapsed-other-branches')

  const restore = button(page, '還原圖層展開')
  await expect(restore).toBeVisible()
  await button(page, '搜尋指令').press('Enter')
  await palette.getByRole('combobox').fill('還原圖層展開')
  await palette.getByRole('option', { name: '還原圖層展開', exact: true }).press('Enter')
  await expect(restore).toBeHidden()
  await expect(treeRow(page, 'card-0')).toHaveAttribute('aria-expanded', 'true')
  await expect(treeRow(page, 'slot-0-0')).toHaveAttribute('aria-expanded', 'true')
  await expect(treeRow(page, 'link-0-0')).toBeVisible()
  await expectShown(page, 'link-1-12')
  await button(page, '返回搜尋結果').press('Enter')
  await expect(query).toHaveValue('上午 報名')
  await expect(selected).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 觸控', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true })
  test('在手機找到選取的圖層、進入設定並返回先前標題大綱', async ({ page }, info) => {
    const errors = await openActivity(page)
    const drawer = page.locator('[data-compact-panel="settings"]')
    await button(page, '圖層／設定').tap()
    await button(drawer, '標題大綱').tap()
    const query = drawer.getByRole('searchbox', { name: '搜尋標題或區段' })
    await query.fill('下午')
    const heading = drawer.locator('[data-heading-id="title-1"]')
    await heading.tap()
    await expect(node(page, 'title-1')).toHaveAttribute('data-sigil-selected', '1')
    await button(drawer, '關閉面板').tap()
    await pick(page, 'link-1-35', 'tap')
    await button(page, '搜尋指令').tap()
    const palette = page.getByRole('dialog', { name: '指令面板' })
    await palette.getByRole('combobox').fill('在圖層中顯示')
    await palette.getByRole('option').tap()
    const located = await expectShown(page, 'link-1-35')
    const back = button(drawer, '返回標題大綱')
    await expect.poll(async () => (await hit(back)).hit).toBe(true)
    await info.attach('compact-controls', {
      body: JSON.stringify({ row: await hit(located), back: await hit(back) }),
      contentType: 'application/json',
    })
    await screenshot(page, info, 'compact')
    await located.tap()
    await expect(drawer.getByRole('textbox', { name: '連結網址', exact: true })).toHaveValue(
      '#fees-1-35',
    )
    await button(drawer, '圖層').tap()
    await back.tap()
    await expect(query).toHaveValue('下午')
    await expect(heading).toBeFocused()
    await expect(node(page, 'link-1-35')).toHaveAttribute('data-sigil-selected', '1')
    await expect(button(page, '存檔')).toBeDisabled()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})

test.describe('320px 英文嵌入', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('從畫布工具列找到相片圖層並可回到標題搜尋', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?image-width&sections')
    await button(page, 'Heading outline').tap()
    const query = page.getByRole('searchbox', { name: 'Search headings or sections' })
    await query.fill('Evening')
    const heading = page.locator('[data-heading-id="session-1"]')
    await heading.tap()
    await pick(page, 'cover-photo', 'tap')
    const toolbar = page.getByRole('toolbar', { name: 'Component actions' })
    const show = button(toolbar, 'Show in Layers')
    await button(toolbar, 'More component actions').tap()
    await toolbar.getByRole('searchbox', { name: 'Search component actions' }).fill('show layers')
    await show.tap()
    await expect(button(toolbar, 'Back to component actions')).toBeHidden()
    const located = await expectShown(page, 'cover-photo')
    await expect(treeRow(page, 'cover-link')).toHaveAttribute('aria-expanded', 'true')
    const back = button(page, 'Back to heading outline')
    await expect.poll(async () => (await hit(back)).hit).toBe(true)
    const rowGeometry = await hit(located)
    expect(rowGeometry.height).toBeGreaterThanOrEqual(44)
    expect(rowGeometry.width).toBeGreaterThanOrEqual(300)
    const backGeometry = await hit(back)
    expect(backGeometry.height).toBeGreaterThanOrEqual(44)
    expect(backGeometry.width).toBeGreaterThanOrEqual(300)
    const backEdges = await back.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const viewport = el.closest('.sigil-sdk-layers')
      const at = (x: number) => document.elementFromPoint(x, box.top + box.height / 2)
      const edges = [box.left + box.width * 0.1, box.left + box.width * 0.9].map((x) =>
        el.contains(at(x)),
      )
      let clickable = 0
      let scrollStrip = 0
      const obstructed = []
      for (let x = Math.ceil(box.left + 1); x < box.right - 1; x++) {
        const target = at(x)
        if (el.contains(target) && !scrollStrip) clickable++
        else if (viewport && target === viewport && viewport.scrollHeight > viewport.clientHeight)
          scrollStrip++
        else obstructed.push({ x, covering: target?.className })
      }
      return { edges, clickable, scrollStrip, obstructed }
    })
    await info.attach('back-edges', {
      body: JSON.stringify({ backGeometry, ...backEdges }),
      contentType: 'application/json',
    })
    expect(backEdges.edges).toEqual([true, true])
    expect(backEdges.clickable).toBeGreaterThanOrEqual(300)
    expect(backEdges.obstructed).toHaveLength(0)
    const nameFits = await located
      .locator('.sigil-layer-label')
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
    expect(nameFits).toBe(true)
    await info.attach('embedded-row', {
      body: JSON.stringify({ row: rowGeometry, back: backGeometry, backEdges, nameFits }),
      contentType: 'application/json',
    })
    await screenshot(page, info, 'sdk')
    await back.tap()
    await expect(query).toHaveValue('Evening')
    await expect(heading).toBeFocused()
    await expect.poll(async () => (await hit(heading)).hit).toBe(true)
    const headingGeometry = await hit(heading)
    const queryGeometry = await hit(query)
    expect(headingGeometry.height).toBeGreaterThanOrEqual(44)
    expect(queryGeometry.height).toBeGreaterThanOrEqual(44)
    expect(queryGeometry.hit).toBe(true)
    expect((await hit(page.locator('.sigil-sdk-layers'))).width).toBeGreaterThanOrEqual(300)
    const titleFits = await heading
      .locator('.sigil-heading-outline-title')
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
    expect(titleFits).toBe(true)
    await expect(page.locator('.sigil-canvas-iframe')).toBeInViewport()
    await info.attach('returned-heading', {
      body: JSON.stringify({ heading: headingGeometry, query: queryGeometry, titleFits }),
      contentType: 'application/json',
    })
    await screenshot(page, info, 'sdk-returned')
    const settings = page.getByRole('heading', { name: 'Properties', exact: true })
    await settings.scrollIntoViewIfNeeded()
    await expect(settings).toBeInViewport()
    await expect(node(page, 'cover-photo')).toHaveAttribute('data-sigil-selected', '1')
    expect(errors).toEqual([])
  })
})

test('Studio 可聚焦容器的巢狀圖層並回到原本的展開狀態', async ({ page }, info) => {
  const errors = await openActivity(page)
  const firstCard = treeRow(page, 'card-0')
  const secondCard = treeRow(page, 'card-1')
  await firstCard.getByRole('button', { name: /展開/ }).press('Enter')
  await secondCard.press('Enter')
  await expect(secondCard).toHaveAttribute('aria-expanded', 'false')

  async function focusContainer() {
    await button(page, '搜尋指令').press('Enter')
    const palette = page.getByRole('dialog', { name: '指令面板' })
    await palette.getByRole('combobox').fill('只看此容器的圖層')
    await palette.getByRole('option', { name: '只看此容器的圖層', exact: true }).press('Enter')
  }

  await focusContainer()
  const canvasScope = page.getByRole('group', { name: '畫布圖層範圍' })
  const canvasExit = button(canvasScope, '結束聚焦')
  const branch = node(page, 'card-1')
  await expect(canvasScope.getByText('容器 · 體驗卡', { exact: true })).toBeVisible()
  await expect(branch).toHaveAttribute('data-sigil-layer-branch-root', '')
  await expect(branch).toHaveCSS('outline-style', 'dashed')
  await expectShown(page, 'card-1')
  await expect(secondCard).toHaveAttribute('aria-level', '1')
  await expect(firstCard).toHaveCount(0)
  const list = treeRow(page, 'schedule-1')
  await expect(list).toHaveAttribute('aria-level', '2')
  await list.press('ArrowRight')
  await expect(treeRow(page, 'slot-1-0')).toHaveAttribute('aria-level', '3')
  await expect(node(page, 'title-0')).toBeVisible()
  const exit = button(page, '查看全部圖層')
  await expect(exit).toBeVisible()
  await screenshot(page, info, 'container-only')
  await button(page, '預覽').press('Enter')
  await expect(canvasScope).toBeHidden()
  await expect(branch).not.toHaveAttribute('data-sigil-layer-branch-root')
  await button(page, '編輯').press('Enter')
  await expect(canvasScope).toBeVisible()
  await expect(branch).toHaveAttribute('data-sigil-layer-branch-root', '')
  await canvasExit.press('Enter')
  await expect(page.locator('.sigil-canvas-overlay')).toBeFocused()
  await expect(secondCard).toHaveAttribute('aria-selected', 'true')
  await expect(secondCard).toHaveAttribute('aria-level', '2')
  await expect(exit).toBeHidden()
  await expect(canvasScope).toBeHidden()
  await expect(branch).not.toHaveAttribute('data-sigil-layer-branch-root')
  await expect(firstCard).toHaveAttribute('aria-expanded', 'true')
  await expect(secondCard).toHaveAttribute('aria-expanded', 'false')
  await expect(treeRow(page, 'schedule-1')).toHaveCount(0)

  await focusContainer()
  await pick(page, 'title-0')
  await expect(exit).toBeHidden()
  await expect(canvasScope).toBeHidden()
  await expect(firstCard).toHaveAttribute('aria-expanded', 'true')
  await expect(treeRow(page, 'title-0')).toHaveAttribute('aria-selected', 'true')
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 嵌入版的一般圖層樹', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('在英文 SDK 收合其他區段後可用觸控還原展開', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const snapshot = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: ['Morning', 'Evening'].map((name) => ({
          id: name,
          type: 'section',
          name: name + ' workshop',
          children: [
            { id: name + '-title', type: 'text', tagName: 'h2', content: name + ' sessions' },
            { id: name + '-signup', type: 'button', content: 'Reserve a place' },
          ],
        })),
      })
      return JSON.stringify(engine.toJSON())
    })
    await treeRow(page, 'Morning')
      .getByRole('button', { name: /Expand children/ })
      .tap()
    await pick(page, 'Evening-signup', 'tap')
    await expect(treeRow(page, 'Morning')).toHaveAttribute('aria-expanded', 'true')
    await expect(treeRow(page, 'Evening')).toHaveAttribute('aria-expanded', 'true')
    await button(page, 'Search commands').tap()
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    await palette.getByRole('combobox').fill('Collapse other branches')
    await palette.getByRole('option', { name: 'Collapse other branches', exact: true }).tap()
    const located = await expectShown(page, 'Evening-signup')
    const restore = button(page, 'Restore layer expansion')
    await expect(treeRow(page, 'Morning')).toHaveAttribute('aria-expanded', 'false')
    await expect(treeRow(page, 'Morning-signup')).toHaveCount(0)
    await expect(located).toBeInViewport()
    await screenshot(page, info, 'sdk-focused-branch')
    await restore.scrollIntoViewIfNeeded()
    const size = await hit(restore)
    expect(size.hit).toBe(true)
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
    await screenshot(page, info, 'sdk-collapsed-other-branches')
    await restore.tap()
    await expect(restore).toBeHidden()
    await expect(treeRow(page, 'Morning-signup')).toBeVisible()
    await expectShown(page, 'Evening-signup')
    await expect(node(page, 'Evening-signup')).toHaveAttribute('data-sigil-selected', '1')
    async function command(name: string) {
      await button(page, 'Search commands').tap()
      await palette.getByRole('combobox').fill(name)
      await palette.getByRole('option', { name, exact: true }).tap()
    }
    await treeRow(page, 'Evening').press('Enter')
    await command('Focus container layers')
    const exit = button(page, 'Show all layers')
    await expect(treeRow(page, 'Evening')).toHaveAttribute('aria-level', '1')
    await expect(treeRow(page, 'Morning')).toHaveCount(0)
    await exit.scrollIntoViewIfNeeded()
    const exitSize = await hit(exit)
    expect(exitSize.hit).toBe(true)
    expect(exitSize.height).toBeGreaterThanOrEqual(44)
    await screenshot(page, info, 'compact-container-only')
    await exit.press('Escape')
    await expect(exit).toBeHidden()
    await expect(treeRow(page, 'Morning-signup')).toBeVisible()

    await command('Focus container layers')
    const canvasScope = page.getByRole('group', { name: 'Canvas layer scope' })
    await command('Toggle canvas focus')
    await expect(page.locator('.sigil-sdk-settings')).toBeHidden()
    await expect(canvasScope.getByText('Container · Evening workshop')).toBeVisible()
    const canvasExit = button(canvasScope, 'Exit layer focus')
    const canvasExitSize = await hit(canvasExit)
    expect(canvasExitSize.hit).toBe(true)
    expect(canvasExitSize.height).toBeGreaterThanOrEqual(44)
    await screenshot(page, info, 'canvas-layer-scope-compact')
    await canvasExit.tap()
    await expect(canvasScope).toBeHidden()
    await expect(node(page, 'Evening')).toHaveAttribute('data-sigil-selected', '1')
    await expect(node(page, 'Evening')).not.toHaveAttribute('data-sigil-layer-branch-root')
    await button(page, 'Show editing panels').tap()
    await expect(treeRow(page, 'Morning-signup')).toBeVisible()
    await expect(treeRow(page, 'Evening')).not.toHaveAttribute('aria-level', '1')
    expect(
      await page.evaluate(() =>
        JSON.stringify((window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON()),
      ),
    ).toBe(snapshot)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('首次從畫布定位時，圖層仍有完整觸控寬度且元件設定可到達', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?image-width')
    await pick(page, 'cover-photo', 'tap')
    const toolbar = page.getByRole('toolbar', { name: 'Component actions' })
    const show = button(toolbar, 'Show in Layers')
    if (!(await show.isVisible())) await button(toolbar, 'More component actions').tap()
    await show.tap()
    const located = await expectShown(page, 'cover-photo')
    const row = await hit(located)
    expect(row.width).toBeGreaterThanOrEqual(300)
    expect(row.height).toBeGreaterThanOrEqual(44)
    await info.attach('plain-embedded-row', {
      body: JSON.stringify(row),
      contentType: 'application/json',
    })
    await expect(button(page, 'Back to search results')).toBeHidden()
    await expect(button(page, 'Back to heading outline')).toBeHidden()
    const settings = page.getByRole('heading', { name: 'Properties', exact: true })
    await settings.scrollIntoViewIfNeeded()
    await expect(settings).toBeInViewport()
    expect(errors).toEqual([])
  })
})

test('未進入搜尋時直接在樹中導覽，使用鍵盤確認後再編輯相鄰元件', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openActivity(page)
  await button(page, '新增區塊').click()
  await pick(page, 'link-0-32')
  const toolbar = page.getByRole('toolbar', { name: '元件操作' })
  await button(toolbar, '在圖層中顯示').click()
  const located = await expectShown(page, 'link-0-32')
  await expect(button(page, '返回搜尋結果')).toBeHidden()
  await expect(button(page, '返回標題大綱')).toBeHidden()
  await located.press('ArrowUp')
  await treeRow(page, 'step-0-32').press('Enter')
  await expect(node(page, 'step-0-32')).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('從長頁段落顯示目前章節，再返回原本的大綱搜尋', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const doc: SigilDoc = {
    ...draft,
    root: {
      ...draft.root,
      children: Array.from({ length: 54 }, (_, i) => [
        { id: 'title-' + i, type: 'text', tagName: 'h2', content: '工作坊 ' + (i + 1) },
        { id: 'body-' + i, type: 'text', tagName: 'p', content: '活動說明 ' + (i + 1) },
      ]).flat(),
    },
  }
  const errors = await openActivity(page, doc)
  await button(page, '標題大綱').click()
  const query = page.getByRole('searchbox', { name: '搜尋標題或區段' })
  await query.fill('工作坊 1')
  const initial = page.locator('[data-heading-id="title-0"]')
  await initial.click()

  await pick(page, 'body-45', 'context')
  await page.getByRole('menuitem', { name: '在大綱中顯示目前章節', exact: true }).click()
  const current = page.locator('[data-heading-id="title-45"]')
  const outline = page.locator('.sigil-heading-outline')
  await expect(current).toBeFocused()
  await expect(current).toHaveAttribute('aria-current', 'location')
  await expect(outline.getByRole('status')).toHaveText('目前章節與附近標題')
  await expect(outline.locator('[data-heading-id]')).toHaveCount(11)
  await expect.poll(async () => (await hit(current)).hit).toBe(true)
  await expect(node(page, 'body-45')).toHaveAttribute('data-sigil-selected', '1')
  await screenshot(page, info, 'outline-section-desktop')
  await current.press('Escape')
  await expect(query).toHaveValue('工作坊 1')
  await expect(initial).toBeFocused()
  await expect(node(page, 'body-45')).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('從鍵盤收合子標題，搜尋與定位仍可到達收合的章節', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const doc: SigilDoc = {
    ...draft,
    root: {
      ...draft.root,
      children: [
        { id: 'title-0', type: 'text', tagName: 'h2', content: '上午工作坊' },
        { id: 'demo-heading', type: 'text', tagName: 'h3', content: '器材示範' },
        { id: 'intro-heading', type: 'text', tagName: 'h4', content: '入場說明' },
        { id: 'intro-body', type: 'text', tagName: 'p', content: '請在開始前十分鐘報到。' },
        { id: 'afternoon', type: 'text', tagName: 'h2', content: '下午工作坊' },
        { id: 'timeline', type: 'text', tagName: 'h3', content: '課程流程' },
      ],
    },
  }
  const errors = await openActivity(page, doc)
  const outline = page.locator('.sigil-heading-outline')
  await button(page, '標題大綱').click()
  const morning = button(outline, 'H2 上午工作坊')
  const intro = button(outline, 'H4 入場說明')
  const query = outline.getByRole('searchbox')
  await morning.press('ArrowLeft')
  await expect(button(outline, '展開「上午工作坊」的子標題')).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await expect(intro).toHaveCount(0)
  await expect(outline.getByRole('status')).toHaveText('顯示 3／5 個標題')
  await expect(morning).toBeFocused()
  await screenshot(page, info, 'collapsed-outline-studio')

  await query.fill('入場說明')
  await expect(intro).toBeVisible()
  await query.press('Escape')
  await expect(intro).toHaveCount(0)

  await pick(page, 'intro-body', 'context')
  await page.getByRole('menuitem', { name: '在大綱中顯示目前章節', exact: true }).click()
  await expect(intro).toBeFocused()
  await expect(intro).toHaveAttribute('aria-current', 'location')
  await intro.press('Escape')
  await expect(intro).toHaveCount(0)
  await expect(node(page, 'intro-body')).toHaveAttribute('data-sigil-selected', '1')

  await morning.press('ArrowRight')
  await expect(intro).toBeVisible()
  await morning.press('ArrowDown')
  await expect(button(outline, 'H3 器材示範')).toBeFocused()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('同名標題可依所在章節搜尋並按順序選取', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const doc: SigilDoc = {
    ...draft,
    root: {
      ...draft.root,
      children: [
        { id: 'title-0', type: 'text', tagName: 'h2', content: '上午場' },
        { id: 'morning-signup', type: 'text', tagName: 'h3', content: '報名' },
        { id: 'afternoon', type: 'text', tagName: 'h2', content: '下午場' },
        { id: 'waitlist', type: 'text', tagName: 'h3', content: '報名' },
        { id: 'afternoon-signup', type: 'text', tagName: 'h3', content: '報名' },
      ],
    },
  }
  const errors = await openActivity(page, doc)
  await button(page, '標題大綱').click()
  const outline = page.locator('.sigil-heading-outline')
  const query = outline.getByRole('searchbox', { name: '搜尋標題或區段' })
  const morning = button(outline, 'H3 報名 · 上午場')
  const last = button(outline, 'H3 報名 · 下午場 · 第 2 處')
  await expect(morning).toBeVisible()
  await query.fill('下午場 報名')
  await expect(morning).toHaveCount(0)
  await expect(outline.getByRole('status')).toHaveText('共 2 個標題')
  const afternoonFirst = button(outline, 'H3 報名 · 下午場 · 第 1 處')
  await query.press('ArrowDown')
  await expect(afternoonFirst).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(last).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(node(page, 'afternoon-signup')).toHaveAttribute('data-sigil-selected', '1')
  await expect(last).toHaveAttribute('aria-current', 'true')
  await screenshot(page, info, 'outline-context-studio')
  expect(errors).toEqual([])
})

test('切換大綱裝置會保留查詢，選取標題才切換畫布並定位', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const doc: SigilDoc = {
    ...draft,
    root: {
      ...draft.root,
      children: [
        { id: 'title-0', type: 'text', tagName: 'h1', content: '工藝教室' },
        { id: 'space', type: 'section', style: { 'min-height': '1000px' } },
        {
          id: 'desktop-signup',
          type: 'text',
          tagName: 'h2',
          content: '工作坊報名表',
          hiddenOn: ['tablet', 'mobile'],
        },
        {
          id: 'mobile-section',
          type: 'section',
          hiddenOn: ['desktop', 'tablet'],
          children: [
            { id: 'mobile-signup', type: 'text', tagName: 'h2', content: '工作坊快速報名' },
            { id: 'mobile-note-heading', type: 'text', tagName: 'h3', content: '報名注意事項' },
            { id: 'mobile-detail', type: 'text', tagName: 'p', content: '請保留預約通知。' },
          ],
        },
      ],
    },
  }
  const errors = await openActivity(page, doc)
  const canvas = page.locator('.sigil-canvas-wrap')
  await button(page, '標題大綱').click()
  const outline = page.locator('.sigil-heading-outline')
  const scope = outline.getByRole('combobox', { name: '大綱裝置' })
  const levels = outline.getByRole('combobox', { name: '顯示層級' })
  const query = outline.getByRole('searchbox')
  await query.fill('報名')
  await expect(button(outline, 'H2 工作坊報名表 · 顯示於桌面')).toBeVisible()
  await expect(button(outline, 'H2 工作坊快速報名 · 顯示於手機')).toBeVisible()
  await expect(button(outline, 'H3 報名注意事項 · 顯示於手機')).toBeVisible()
  await levels.selectOption('2')
  await expect(query).toHaveValue('報名')
  await expect(outline.locator('[data-level="3"]')).toHaveCount(0)

  await scope.selectOption('mobile')
  await expect(query).toHaveValue('報名')
  await expect(canvas).toHaveAttribute('data-device', 'desktop')
  await expect(outline.getByRole('status')).toHaveText('共 1 個標題')
  const mobile = button(outline, 'H2 工作坊快速報名')
  await query.press('ArrowDown')
  await expect(mobile).toBeFocused()
  await mobile.press('Enter')
  await expect(canvas).toHaveAttribute('data-device', 'mobile')
  await expect(node(page, 'mobile-signup')).toHaveAttribute('data-sigil-selected', '1')
  await expect
    .poll(async () => (await node(page, 'mobile-signup').boundingBox())?.y ?? -1)
    .toBeGreaterThan(0)
  await expect
    .poll(async () => (await node(page, 'mobile-signup').boundingBox())?.y ?? 9999)
    .toBeLessThan(900)
  await page.locator('.sigil-viewport-width-trigger').click()
  const width = page.getByRole('dialog', { name: '畫布寬度' }).getByRole('spinbutton')
  await width.fill('400')
  await width.press('Enter')
  await mobile.press('Enter')
  await expect
    .poll(() =>
      node(page, 'mobile-signup').evaluate((el) => el.ownerDocument.defaultView!.innerWidth),
    )
    .toBe(400)
  await screenshot(page, info, 'outline-device-studio')

  await scope.selectOption('desktop')
  await pick(page, 'mobile-detail', 'context')
  await page.getByRole('menuitem', { name: '在大綱中顯示目前章節', exact: true }).click()
  const details = button(outline, 'H3 報名注意事項')
  await expect(details).toHaveAttribute('aria-current', 'location')
  await expect(levels).toBeHidden()
  await details.press('Escape')
  await expect(scope).toHaveValue('desktop')
  await expect(levels).toHaveValue('2')
  await expect(query).toHaveValue('報名')
  await expect(button(outline, 'H2 工作坊報名表')).toBeVisible()
  await expect(canvas).toHaveAttribute('data-device', 'mobile')
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 標題大綱', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })

  test('以觸控查看指定裝置的標題並定位到畫布', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'title-desktop',
            type: 'text',
            tagName: 'h2',
            content: 'Full schedule',
            hiddenOn: ['tablet', 'mobile'],
          },
          {
            id: 'title-tablet',
            type: 'text',
            tagName: 'h2',
            content: 'Tablet schedule',
            hiddenOn: ['desktop', 'mobile'],
          },
          {
            id: 'note-tablet',
            type: 'text',
            tagName: 'h3',
            content: 'Tablet schedule notes',
            hiddenOn: ['desktop', 'mobile'],
          },
        ],
      })
    })
    await button(page, 'Heading outline').tap()
    const outline = page.locator('.sigil-heading-outline')
    const scope = outline.getByRole('combobox', { name: 'Outline device' })
    const levels = outline.getByRole('combobox', { name: 'Heading levels' })
    expect((await hit(scope)).height).toBeGreaterThanOrEqual(44)
    expect((await hit(levels)).height).toBeGreaterThanOrEqual(44)
    expect((await hit(levels)).hit).toBe(true)
    await scope.selectOption('mobile')
    await expect(outline.getByRole('status')).toHaveText('No visible headings on this device')
    await scope.selectOption('tablet')
    await expect(outline.locator('[data-heading-id]')).toHaveCount(2)
    await levels.selectOption('2')
    await expect(outline.locator('[data-heading-id]')).toHaveCount(1)
    await expect(outline.getByRole('status')).toHaveText('Showing 1 of 2 headings')
    const tablet = button(outline, 'H2 Tablet schedule')
    await expect(tablet).toBeVisible()
    expect((await hit(tablet)).hit).toBe(true)
    await screenshot(page, info, 'outline-device-sdk-320')
    await tablet.tap()
    await expect(node(page, 'title-tablet')).toHaveAttribute('data-sigil-selected', '1')
    await expect(node(page, 'title-tablet')).not.toHaveAttribute('data-sigil-hidden', '1')
    await expect(page.locator('.sigil-canvas-chrome button[data-device="tablet"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
  test('觸控依容器名稱找到正確的同名標題', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: ['East Hall', 'West Hall Workshop and Registration Desk'].map((name, i) => ({
          id: 'hall-' + i,
          type: 'section',
          name,
          children: [{ id: 'signup-' + i, type: 'text', tagName: 'h2', content: 'Sign up' }],
        })),
      })
    })
    await button(page, 'Heading outline').tap()
    const outline = page.locator('.sigil-heading-outline')
    const query = outline.getByRole('searchbox', { name: 'Search headings or sections' })
    await query.fill('west hall sign up')
    const match = button(outline, 'H2 Sign up · West Hall Workshop and Registration Desk')
    await expect(outline.locator('[data-heading-id]')).toHaveCount(1)
    await match.scrollIntoViewIfNeeded()
    const label = match.locator('.sigil-heading-outline-context')
    const geometry = await hit(label)
    expect(geometry.hit).toBe(true)
    expect(geometry.left + geometry.width).toBeLessThanOrEqual(320)
    expect((await hit(match)).height).toBeGreaterThanOrEqual(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await screenshot(page, info, 'outline-context-sdk')
    await match.tap()
    await expect(node(page, 'signup-1')).toHaveAttribute('data-sigil-selected', '1')
    expect(errors).toEqual([])
  })

  test('貼入含錨點的網址能找到並定位同名標題', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: ['east-registration', '西翼-報名'].map((anchor, i) => ({
          id: 'signup-' + i,
          type: 'text',
          tagName: 'h2',
          content: 'Sign up',
          attributes: { id: anchor },
        })),
      })
    })
    await button(page, 'Heading outline').tap()
    const outline = page.locator('.sigil-heading-outline')
    const query = outline.getByRole('searchbox', { name: 'Search headings or sections' })
    await expect(query).toHaveAttribute('placeholder', 'Heading, section or #anchor')
    await expect(query).toHaveAccessibleDescription(
      'You can also paste a page URL with a fragment.',
    )
    await query.fill('#')
    await expect(outline.locator('[data-heading-id]')).toHaveCount(2)
    await query.fill('https://example.test/schedule#' + encodeURIComponent('西翼-報名'))
    const match = outline.getByRole('button', { name: /H2 Sign up.*#西翼-報名/ })
    await expect(outline.locator('[data-heading-id]')).toHaveCount(1)
    await expect(match).toHaveAttribute('data-heading-id', 'signup-1')
    const anchor = match.locator('.sigil-heading-outline-anchor')
    await expect(anchor).toHaveText('#西翼-報名')
    await match.scrollIntoViewIfNeeded()
    expect((await hit(anchor)).hit).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('outline-anchor-sdk-320.png') })
    await match.tap()
    await expect(node(page, 'signup-1')).toHaveAttribute('data-sigil-selected', '1')
    await expect(page).toHaveURL(/\/fixtures\/viewport-sdk\.html\?sections$/)
    expect(errors).toEqual([])
  })

  test('用觸控收合巢狀標題，搜尋與展開沿用各章節狀態', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          { id: 'workshops', type: 'text', tagName: 'h2', content: 'Morning workshops' },
          { id: 'demo', type: 'text', tagName: 'h3', content: 'Demonstration' },
          { id: 'safety', type: 'text', tagName: 'h4', content: 'Safety notes' },
          { id: 'afternoon', type: 'text', tagName: 'h2', content: 'Afternoon workshops' },
        ],
      })
    })
    await button(page, 'Heading outline').tap()
    const outline = page.locator('.sigil-heading-outline')
    const closeDemo = button(outline, 'Collapse subheadings of Demonstration')
    const closeMorning = button(outline, 'Collapse subheadings of Morning workshops')
    const openMorning = button(outline, 'Expand subheadings of Morning workshops')
    const safety = button(outline, 'H4 Safety notes')
    const query = outline.getByRole('searchbox')

    await closeDemo.tap()
    await closeMorning.tap()
    const control = await hit(openMorning)
    expect(control.hit).toBe(true)
    expect(control.width).toBeGreaterThanOrEqual(44)
    expect(control.height).toBeGreaterThanOrEqual(44)
    await expect(outline.getByRole('status')).toHaveText('Showing 2 of 4 headings')
    await screenshot(page, info, 'collapsed-outline-sdk')
    await query.fill('Safety')
    await expect(safety).toBeVisible()
    await query.fill('')
    await expect(openMorning).toHaveAttribute('aria-expanded', 'false')
    await openMorning.tap()
    const openDemo = button(outline, 'Expand subheadings of Demonstration')
    await expect(openDemo).toHaveAttribute('aria-expanded', 'false')
    await openDemo.tap()
    await safety.tap()
    await expect(node(page, 'safety')).toHaveAttribute('data-sigil-selected', '1')
    expect(errors).toEqual([])
  })

  test('在嵌入版觸控開啟目前章節、返回後沿用搜尋並可選取標題', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          { id: 'first', type: 'text', tagName: 'h2', content: 'Morning workshops' },
          ...Array.from({ length: 6 }, (_, i) => ({
            id: 'demo-' + i,
            type: 'text',
            tagName: 'h2',
            content: 'Demonstration ' + (i + 1),
          })),
          { id: 'second', type: 'text', tagName: 'h2', content: 'Afternoon workshops' },
          {
            id: 'hidden-heading',
            type: 'text',
            tagName: 'h2',
            content: 'Hidden heading',
            hidden: true,
          },
          { id: 'description', type: 'text', tagName: 'p', content: 'Workshop details' },
          ...Array.from({ length: 6 }, (_, i) => ({
            id: 'followup-' + i,
            type: 'text',
            tagName: 'h2',
            content: 'Follow-up ' + (i + 1),
          })),
        ],
      })
    })
    await button(page, 'Heading outline').tap()
    const query = page.getByRole('searchbox', { name: 'Search headings or sections' })
    await query.fill('Morning')
    await pick(page, 'description', 'tap')
    await button(page, 'Search commands').tap()
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    await palette.getByRole('combobox').fill('Show Current Section in Outline')
    await palette
      .getByRole('option', { name: 'Show Current Section in Outline', exact: true })
      .tap()

    const heading = page.locator('[data-heading-id="second"]')
    const back = button(page, 'Back to headings')
    await expect(heading).toBeFocused()
    await expect(heading).toHaveAttribute('aria-current', 'location')
    await expect(heading).toHaveCSS('font-weight', '600')
    await expect(button(page, 'Review heading levels')).toBeHidden()
    await expect(node(page, 'description')).toHaveAttribute('data-sigil-selected', '1')
    await expect.poll(async () => (await hit(heading)).hit).toBe(true)
    await expect.poll(async () => (await hit(back)).hit).toBe(true)
    expect((await hit(back)).height).toBeGreaterThanOrEqual(44)
    await screenshot(page, info, 'outline-section-sdk')

    await back.tap()
    await expect(query).toHaveValue('Morning')
    await expect(query).toBeFocused()
    await expect(button(page, 'Review heading levels')).toBeVisible()
    await page.locator('[data-heading-id="first"]').tap()
    await expect(node(page, 'first')).toHaveAttribute('data-sigil-selected', '1')
    expect(errors).toEqual([])
  })
})

test('定位期間宿主移除先前的搜尋結果，返回後可繼續選取有效的元件', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/')
  await page.evaluate((doc) => localStorage.setItem('sigil-demo', JSON.stringify(doc)), draft)
  await button(page, '讀 localStorage').click()
  await treeRow(page, 'card-0').click()
  await button(panel(page), '搜尋此容器').click()
  const query = panel(page).getByRole('searchbox')
  const filter = panel(page).getByRole('combobox', { name: '元件類型', exact: true })
  await query.fill('報名')
  await filter.selectOption('link')
  await button(panel(page), '顯示更多結果').press('Enter')
  await result(page, 'link-0-30').press('Enter')
  await pick(page, 'link-1-2')
  await button(page.getByRole('toolbar', { name: '元件操作' }), '在圖層中顯示').click()
  await expectShown(page, 'link-1-2')
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilApp }).__sigil.engine.remove('link-0-30'),
  )
  await button(page, '返回搜尋結果').click()
  await expect(query).toHaveValue('報名')
  await expect(filter).toHaveValue('link')
  await expect(panel(page).locator('[data-layer-result]')).toHaveCount(35)
  await expect(result(page, 'link-0-30')).toHaveCount(0)
  await expect
    .poll(() => panel(page).evaluate((el) => el.contains(document.activeElement)))
    .toBe(true)
  await expect(node(page, 'link-1-2')).toHaveAttribute('data-sigil-selected', '1')
  await result(page, 'link-0-31').press('Enter')
  await expect(node(page, 'link-0-31')).toHaveAttribute('data-sigil-selected', '1')
  expect(errors).toEqual([])
})
