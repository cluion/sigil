import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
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

async function focusStudioLayerBranch(page: Page) {
  await button(page, '搜尋指令').press('Enter')
  const palette = page.getByRole('dialog', { name: '指令面板' })
  await palette.getByRole('combobox').fill('只看此容器的圖層')
  await palette.getByRole('option', { name: '只看此容器的圖層', exact: true }).press('Enter')
}

test('Studio 從畫布多選比較兩個圖層，關閉後保留選取', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const pageDocument = structuredClone(draft)
  pageDocument.root.children![1]!.style!.padding = '28px'
  const errors = await openActivity(page, pageDocument)
  await button(page, '多選圖層').press('Enter')
  await treeRow(page, 'card-0').press('Space')
  await treeRow(page, 'card-1').press('Space')
  const group = page.getByRole('group', { name: '畫布多選', exact: true })
  const action = button(group, '圖層動作')
  await action.press('Enter')
  await page.getByRole('menuitem', { name: '比較圖層樣式', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '比較圖層樣式', exact: true })
  await dialog.getByRole('searchbox', { name: '搜尋樣式' }).fill('padding top')
  const row = dialog.getByRole('rowheader', { name: /^padding-top/ }).locator('..')
  await expect(row.getByRole('cell')).toHaveText(['16px', '28px'])
  const useStyles = button(dialog, '沿用「體驗卡 (1/2)」的樣式')
  await useStyles.press('Enter')
  const choose = page.getByRole('dialog', { name: '沿用圖層樣式', exact: true })
  await expect(choose).toContainText('套用至「體驗卡 (2/2)」')
  await expect(choose.getByRole('checkbox', { name: 'padding', exact: true })).toBeChecked()
  await button(choose, '取消').press('Enter')
  await expect(useStyles).toBeFocused()
  await expect(row.getByRole('cell')).toHaveText(['16px', '28px'])
  await button(dialog, '關閉').press('Enter')
  await expect(action).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('已選 2 個元件')
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('Studio 量測列用場次區分不同容器的同名報名連結', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openActivity(page)
  await pick(page, 'link-0-1', 'context')
  await page.getByRole('menuitem', { name: '量測與其他圖層的距離', exact: true }).click()
  const ruler = page.getByRole('group', { name: '圖層距離', exact: true })
  await button(ruler, '找圖層').press('Enter')
  const picker = page.getByRole('dialog', { name: '選擇量測圖層' })
  const search = picker.getByRole('combobox')
  await search.fill('下午體驗 36 報名')
  await expect(picker.getByRole('option')).toHaveCount(1)
  await search.press('Enter')
  const source = ruler.getByText('上午體驗 2 › 報名', { exact: true })
  const target = ruler.getByText('下午體驗 36 › 報名', { exact: true })
  await expect(source).toBeVisible()
  await target.click()
  await expect(node(page, 'link-1-35')).toBeInViewport()
  await expect(ruler.getByRole('status')).toContainText('垂直')
  const guide = page.locator('.sigil-selection-measurement [data-axis="y"]')
  await expect(guide).toHaveAttribute('data-clip-start', '')
  const link = (await node(page, 'link-1-35').boundingBox())!
  expect((await guide.boundingBox())!.x).toBeGreaterThan(link.x + link.width)
  await screenshot(page, info, 'measurement-by-session')
  await source.click()
  await expect(node(page, 'link-0-1')).toBeInViewport()
  await expect(guide).toHaveAttribute('data-clip-end', '')
  await source.press('Escape')
  await expect(ruler).toBeHidden()
  await expect(node(page, 'link-0-1')).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('Studio 從元件選單比較不同容器的同名連結', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const pageDocument = structuredClone(draft)
  const afternoonLink = pageDocument.root.children![1]!.children![1]!.children![35]!.children![1]!
  afternoonLink.style!.padding = '22px'
  const errors = await openActivity(page, pageDocument)
  await pick(page, 'link-0-1', 'context')
  await page.getByRole('menuitem', { name: '與其他圖層比較樣式', exact: true }).click()
  const picker = page.getByRole('dialog', { name: '選擇比較圖層' })
  const search = picker.getByRole('combobox', { name: '搜尋比較圖層' })
  await search.fill('下午體驗 36 報名')
  await expect(picker.getByRole('option')).toHaveCount(1)
  await search.press('Enter')
  const compare = page.getByRole('dialog', { name: '比較圖層樣式' })
  await compare.getByRole('searchbox', { name: '搜尋樣式' }).fill('padding top')
  const row = compare.getByRole('rowheader', { name: /^padding-top/ }).locator('..')
  await expect(row.getByRole('cell')).toHaveText(['8px', '22px'])
  await expect(compare.getByRole('columnheader').nth(2)).toContainText('下午體驗 36')
  await button(compare, '關閉').press('Enter')
  await expect(node(page, 'link-0-1')).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test('從搜尋中的另一張體驗卡定位圖層，再回到原範圍第二頁的報名連結', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openActivity(page)
  await treeRow(page, 'card-0').click()
  await button(panel(page), '搜尋此容器').click()
  const query = panel(page).getByRole('searchbox')
  const filter = panel(page).getByRole('combobox', { name: '元件類型', exact: true })
  await query.fill('報名')
  await button(panel(page), '篩選').press('Enter')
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

test('用鍵盤開合整個巢狀分支，畫布保留另一區段的選取', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openActivity(page)
  const branch = treeRow(page, 'card-0')
  const selected = node(page, 'title-1')
  await pick(page, 'title-1')
  const outsideRow = await treeRow(page, 'title-1').elementHandle()
  const before = await selected.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  await expect(branch).toHaveAttribute('aria-keyshortcuts', 'Shift+ArrowRight Shift+ArrowLeft')
  await branch.press('ArrowRight')
  await expect(treeRow(page, 'schedule-0')).toHaveAttribute('aria-expanded', 'false')
  await branch.press('Shift+ArrowRight')
  await expect(branch).toBeFocused()
  await expect(treeRow(page, 'schedule-0')).toHaveAttribute('aria-expanded', 'true')
  await expect(treeRow(page, 'slot-0-35')).toHaveAttribute('aria-expanded', 'true')
  await expect(treeRow(page, 'link-0-35')).toHaveCount(1)
  await expect(treeRow(page, 'schedule-1')).toHaveAttribute('aria-expanded', 'false')
  await screenshot(page, info, 'expanded-branch-keyboard')

  await branch.press('Shift+ArrowLeft')
  await expect(branch).toBeFocused()
  await expect(branch).toHaveAttribute('aria-expanded', 'false')
  await expect(treeRow(page, 'link-0-35')).toHaveCount(0)
  await branch.press('ArrowRight')
  await expect(treeRow(page, 'schedule-0')).toHaveAttribute('aria-expanded', 'false')
  await expect(selected).toHaveAttribute('data-sigil-selected', '1')
  expect(await selected.evaluate((el) => el.ownerDocument.defaultView!.scrollY)).toBe(before)
  expect(await outsideRow!.evaluate((el) => el.isConnected)).toBe(true)

  await branch.press('Enter')
  await button(page, '搜尋指令').press('Enter')
  const palette = page.getByRole('dialog', { name: '指令面板' })
  await palette.getByRole('combobox').fill('展開此分支全部圖層')
  await palette.getByRole('option', { name: '展開此分支全部圖層', exact: true }).press('Enter')
  await expectShown(page, 'card-0')
  await expect(treeRow(page, 'link-0-35')).toHaveCount(1)
  await branch.press('Shift+F10')
  await page.getByRole('menuitem', { name: '收合此分支全部圖層', exact: true }).click()
  await expectShown(page, 'card-0')
  await expect(treeRow(page, 'link-0-35')).toHaveCount(0)
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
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

  await focusStudioLayerBranch(page)
  const canvasScope = page.getByRole('group', { name: '畫布圖層範圍' })
  const canvasExit = button(canvasScope, '結束聚焦')
  const dim = button(canvasScope, '淡化其他區段')
  const shade = page.locator('.sigil-canvas-layer-shade')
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
  await expect(dim).toHaveAttribute('aria-pressed', 'false')
  await dim.press('Enter')
  await expect(dim).toBeFocused()
  await expect(dim).toHaveAttribute('aria-pressed', 'true')
  await expect(shade).toBeVisible()
  await button(page, '預覽').press('Enter')
  await expect(canvasScope).toBeHidden()
  await expect(shade).toBeHidden()
  await expect(branch).not.toHaveAttribute('data-sigil-layer-branch-root')
  await button(page, '編輯').press('Enter')
  await expect(canvasScope).toBeVisible()
  await expect(dim).toHaveAttribute('aria-pressed', 'true')
  await expect(shade).toBeVisible()
  await expect(branch).toHaveAttribute('data-sigil-layer-branch-root', '')
  await canvasExit.press('Enter')
  await expect(page.locator('.sigil-canvas-overlay')).toBeFocused()
  await expect(secondCard).toHaveAttribute('aria-selected', 'true')
  await expect(secondCard).toHaveAttribute('aria-level', '2')
  await expect(exit).toBeHidden()
  await expect(canvasScope).toBeHidden()
  await expect(shade).toBeHidden()
  await expect(branch).not.toHaveAttribute('data-sigil-layer-branch-root')
  await expect(firstCard).toHaveAttribute('aria-expanded', 'true')
  await expect(secondCard).toHaveAttribute('aria-expanded', 'false')
  await expect(treeRow(page, 'schedule-1')).toHaveCount(0)

  await focusStudioLayerBranch(page)
  await expect(dim).toHaveAttribute('aria-pressed', 'false')
  await page.locator('.sigil-canvas-overlay').hover()
  await page.mouse.wheel(0, -4000)
  await expect(node(page, 'title-0')).toBeInViewport({ ratio: 1 })
  await pick(page, 'title-0')
  await expect(exit).toBeHidden()
  await expect(canvasScope).toBeHidden()
  await expect(firstCard).toHaveAttribute('aria-expanded', 'true')
  await expect(treeRow(page, 'title-0')).toHaveAttribute('aria-selected', 'true')
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test('從圖層面板與畫布逐層返回先前的聚焦範圍', async ({ page }, info) => {
  const errors = await openActivity(page)
  const card = treeRow(page, 'card-1')
  await card.press('Enter')
  await focusStudioLayerBranch(page)
  const list = treeRow(page, 'schedule-1')
  await list.press('Enter')
  await focusStudioLayerBranch(page)
  await expect(list).toHaveAttribute('aria-level', '1')
  await treeRow(page, 'slot-1-1').press('ArrowRight')
  await treeRow(page, 'slot-1-0').press('Enter')
  await focusStudioLayerBranch(page)
  const current = treeRow(page, 'link-1-0')
  await current.press('Enter')

  const treeScope = page.locator('.sigil-layer-branch-scope')
  const treeBack = button(treeScope, '上一個範圍')
  const canvasScope = page.getByRole('group', { name: '畫布圖層範圍' })
  const canvasBack = button(canvasScope, '上一個範圍')
  const canvasExit = button(canvasScope, '結束聚焦')
  await expect(treeBack).toHaveAttribute('title', '場次列表')
  await treeBack.press('Enter')
  await expect(list).toHaveAttribute('aria-level', '1')
  await expect(treeRow(page, 'step-1-1')).toBeVisible()
  await expect(current).toBeFocused()
  await expect(current).toHaveAttribute('aria-selected', 'true')
  await expect(canvasBack).toHaveAttribute('title', '體驗卡')
  await screenshot(page, info, 'previous-layer-scope-desktop')
  await canvasBack.press('Enter')
  await expect(card).toHaveAttribute('aria-level', '1')
  await expect(treeRow(page, 'step-1-1')).toHaveCount(0)
  await expect(current).toHaveAttribute('aria-selected', 'true')
  await expect(canvasExit).toBeFocused()
  await expect(canvasBack).toBeHidden()
  await canvasExit.press('Enter')
  await expect(card).toHaveAttribute('aria-level', '2')
  await expect(current).toHaveAttribute('aria-selected', 'true')
  await expect(canvasScope).toBeHidden()
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 嵌入版的一般圖層樹', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('從觸控指令開合容器的全部圖層，並返回先前的搜尋', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const { children } = draft.root
    const snapshot = await page.evaluate((children) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children })
      return JSON.stringify(engine.toJSON())
    }, children)
    const card = treeRow(page, 'card-0')
    const commandButton = button(page, 'Search commands')
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    const query = panel(page).getByRole('searchbox')
    await card.locator('.sigil-layer-label').tap()
    await expect(card).toHaveAttribute('aria-selected', 'true')
    await query.fill('報名')
    await expect(page.getByRole('tree')).toBeHidden()

    for (const [action, open] of [
      ['Expand all layers in this branch', true],
      ['Collapse all layers in this branch', false],
    ] as const) {
      await commandButton.tap()
      await palette.getByRole('combobox').fill(action)
      const option = palette.getByRole('option', { name: action, exact: true })
      expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (open && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('expand-layer-branch-320.png') })
      }
      await option.tap()
      await expectShown(page, 'card-0')
      await expect(card).toHaveAttribute('aria-expanded', String(open))
      await expect(treeRow(page, 'link-0-35')).toHaveCount(open ? 1 : 0)
      await expect(treeRow(page, 'card-1')).toHaveAttribute('aria-expanded', 'false')
      if (open && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('expanded-layer-branch-320.png') })
      }
    }

    await button(page, 'Back to search results').tap()
    await expect(query).toHaveValue('報名')
    await expect(page.getByRole('tree')).toBeHidden()
    await expect(node(page, 'card-0')).toHaveAttribute('data-sigil-selected', '1')
    expect(
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        return JSON.stringify(engine.toJSON())
      }),
    ).toBe(snapshot)
    expect(errors).toEqual([])
  })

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
            {
              id: name + '-agenda',
              type: 'section',
              name: name + ' agenda',
              children: [{ id: name + '-welcome', type: 'text', content: 'Welcome' }],
            },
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
    await treeRow(page, 'Evening-agenda').tap()
    await command('Focus container layers')
    const canvasScope = page.getByRole('group', { name: 'Canvas layer scope' })
    await command('Toggle canvas focus')
    await expect(page.locator('.sigil-sdk-settings')).toBeHidden()
    await expect(canvasScope.getByText('Container · Evening agenda')).toBeVisible()
    const canvasBack = button(canvasScope, 'Previous scope')
    const dim = button(canvasScope, 'Dim outside scope')
    const canvasExit = button(canvasScope, 'Exit layer focus')
    const shade = page.locator('.sigil-canvas-layer-shade')
    const dimSize = await hit(dim)
    expect(dimSize.hit).toBe(true)
    expect(Math.min(dimSize.width, dimSize.height)).toBeGreaterThanOrEqual(44)
    await dim.tap()
    await expect(dim).toHaveAttribute('aria-pressed', 'true')
    await expect(shade).toBeVisible()
    await expect(canvasBack).toHaveAttribute('title', 'Evening workshop')
    const backSize = await hit(canvasBack)
    expect(backSize.hit).toBe(true)
    expect(backSize.height).toBeGreaterThanOrEqual(44)
    expect(Math.abs(backSize.top - dimSize.top)).toBeLessThan(1)
    expect(Math.abs((await hit(canvasExit)).top - dimSize.top)).toBeLessThan(1)
    if (info.project.name === 'chromium') {
      const image = await page.screenshot({
        path: info.outputPath('previous-layer-scope-320.png'),
        animations: 'disabled',
      })
      await info.attach('previous-layer-scope-320', { body: image, contentType: 'image/png' })
    }
    await canvasBack.tap()
    await expect(canvasScope.getByText('Container · Evening workshop')).toBeVisible()
    await expect(canvasBack).toBeHidden()
    await expect(dim).toHaveAttribute('aria-pressed', 'true')
    await dim.tap()
    await expect(shade).toBeHidden()
    await expect(node(page, 'Evening')).toHaveAttribute('data-sigil-layer-branch-root', '')
    await expect(node(page, 'Evening-agenda')).not.toHaveAttribute('data-sigil-layer-branch-root')
    const canvasExitSize = await hit(canvasExit)
    expect(canvasExitSize.hit).toBe(true)
    expect(canvasExitSize.height).toBeGreaterThanOrEqual(44)
    await screenshot(page, info, 'canvas-layer-scope-compact')
    await canvasExit.tap()
    await expect(canvasScope).toBeHidden()
    await expect(node(page, 'Evening-agenda')).toHaveAttribute('data-sigil-selected', '1')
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

test('淡化範圍會跟隨巢狀捲動和畫布倍率，也可直接選取相鄰區段', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const before = await page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    const { engine } = editor
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'shade-scrollport',
          type: 'section',
          style: { width: '400px', height: '180px', overflow: 'auto', 'margin-left': '32px' },
          children: [
            {
              id: 'before-shade',
              type: 'section',
              content: 'Morning notes',
              style: { height: '72px' },
            },
            {
              id: 'shade-target',
              type: 'section',
              name: 'Printmaking workshop',
              style: {
                width: '240px',
                'min-height': '160px',
                background: '#eef5e7',
                padding: '12px',
              },
              children: [
                { id: 'shade-child', type: 'text', tagName: 'h2', content: 'Ink and paper' },
              ],
            },
          ],
        },
        {
          id: 'after-shade',
          type: 'section',
          content: 'Evening sessions',
          style: { height: '56px' },
        },
      ],
    })
    engine.select('shade-target')
    return editor.toHTML()
  })
  await button(page, 'Search commands').press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await palette.getByRole('combobox').fill('Focus container layers')
  await palette.getByRole('option', { name: 'Focus container layers', exact: true }).press('Enter')
  const shade = page.locator('.sigil-canvas-layer-shade')
  await button(page, 'Dim outside scope').press('Enter')
  await expect(shade).toBeVisible()
  await expect(shade).toHaveCSS('pointer-events', 'none')

  const scrollport = node(page, 'shade-scrollport')
  async function geometry() {
    return shade.evaluate((el) => {
      const iframe = el.parentElement!.parentElement!.querySelector('iframe')!
      const parent = iframe.contentDocument!.querySelector('[data-sigil-id="shade-scrollport"]')!
      const branch = iframe.contentDocument!.querySelector('[data-sigil-id="shade-target"]')!
      const viewportScale = iframe.getBoundingClientRect().height / iframe.offsetHeight
      const frameTop = iframe.getBoundingClientRect().top + iframe.clientTop * viewportScale
      const origin = el.getBoundingClientRect().top
      const yValues = (el as HTMLElement).style.clipPath
        .split(',')
        .slice(6)
        .map((point) => Number.parseFloat(point.trim().split(/\s+/)[1] ?? ''))
      return {
        top: origin + yValues[0]!,
        expectedTop:
          frameTop +
          Math.max(parent.getBoundingClientRect().top, branch.getBoundingClientRect().top) *
            viewportScale,
        bottom: origin + yValues[2]!,
        expectedBottom:
          frameTop +
          Math.min(parent.getBoundingClientRect().bottom, branch.getBoundingClientRect().bottom) *
            viewportScale,
      }
    })
  }
  await expect
    .poll(async () => {
      const bounds = await geometry()
      return (
        Math.abs(bounds.top - bounds.expectedTop) < 2 &&
        Math.abs(bounds.bottom - bounds.expectedBottom) < 2
      )
    })
    .toBe(true)
  const beforeScroll = (await geometry()).top
  await scrollport.evaluate((el) => (el.scrollTop = 48))
  await expect
    .poll(async () => Math.abs((await geometry()).top - (beforeScroll - 48)))
    .toBeLessThan(2)
  await page.getByRole('combobox', { name: 'Editing zoom' }).selectOption('1.25')
  await expect
    .poll(async () => {
      const bounds = await geometry()
      return (
        Math.abs(bounds.top - bounds.expectedTop) < 2 &&
        Math.abs(bounds.bottom - bounds.expectedBottom) < 2
      )
    })
    .toBe(true)
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('dim-outside-scope.png'),
      animations: 'disabled',
    })

  await pick(page, 'shade-child')
  await expect(shade).toBeVisible()
  expect(
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML()),
  ).toBe(before)
  await pick(page, 'after-shade')
  await expect(shade).toBeHidden()
  await expect(page.getByRole('group', { name: 'Canvas layer scope' })).toBeHidden()
  expect(errors).toEqual([])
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

test('types layer prefixes, searches a collapsed branch, and returns to the original row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const doc: SigilDoc = {
    ...draft,
    root: {
      ...draft.root,
      children: [
        { id: 'title-0', type: 'text', tagName: 'h1', content: 'Overview' },
        { id: 'outline', type: 'text', name: 'À la carte', content: 'Programme' },
        { id: 'cafe', type: 'text', name: 'Café menu', content: 'Café' },
        { id: 'carving', type: 'text', name: 'Carving tools', content: 'Carving' },
        { id: 'canvas-notes', type: 'text', name: 'Canvas notes', content: 'Canvas' },
        {
          id: 'evening',
          type: 'section',
          name: '晚間場次',
          children: [{ id: 'demonstration', type: 'text', content: '晚間示範' }],
        },
      ],
    },
  }
  const errors = await openActivity(page, doc)
  await button(treeRow(page, 'evening'), '收合子圖層 · 晚間場次').click()
  await expect(treeRow(page, 'demonstration')).toHaveCount(0)
  await treeRow(page, 'title-0').press('Enter')
  await page.keyboard.press('a')
  await expect(treeRow(page, 'outline')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('c')
  await expect(treeRow(page, 'cafe')).toBeFocused()
  await page.keyboard.press('c')
  await expect(treeRow(page, 'carving')).toBeFocused()
  await page.keyboard.press('a')
  await expect(treeRow(page, 'carving')).toBeFocused()
  await page.keyboard.press('n')
  const origin = treeRow(page, 'canvas-notes')
  await expect(origin).toBeFocused()
  await expect(node(page, 'canvas-notes')).toHaveAttribute('data-sigil-layer-highlight', '')
  await expect(node(page, 'title-0')).toHaveAttribute('data-sigil-selected', '1')

  const search = page.getByRole('searchbox', { name: '搜尋圖層' })
  await page.keyboard.press('/')
  await expect(search).toBeFocused()
  await search.fill('晚間示範')
  await search.press('ArrowDown')
  const match = result(page, 'demonstration')
  await expect(match).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(search).toHaveValue('')
  await expect(origin).toBeFocused()
  await expect(treeRow(page, 'demonstration')).toHaveCount(0)
  await expect(node(page, 'title-0')).toHaveAttribute('data-sigil-selected', '1')

  await page.keyboard.press('/')
  await search.fill('晚間示範')
  await search.press('Enter')
  await expect(node(page, 'demonstration')).toHaveAttribute('data-sigil-selected', '1')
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

for (const [studio, touch] of [
  [false, false],
  [false, true],
  [true, true],
] as const) {
  test.describe(
    studio ? 'Studio 手機大綱' : touch ? '320 px SDK outline' : 'Desktop SDK outline',
    () => {
      test.use({
        viewport: { width: touch ? 320 : 1440, height: touch ? 760 : 900 },
        hasTouch: touch,
      })

      test('reorders sections directly from the outline without leaving its search context', async ({
        page,
      }, info) => {
        const errors = await prepareDemo(page)
        await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
        const chapters: ComponentNode = {
          id: 'outline-chapters',
          type: 'section',
          name: 'Workshop program',
          children: [
            { id: 'intro-heading', type: 'heading', tagName: 'h1', content: 'Program overview' },
            {
              id: 'alpha-heading',
              type: 'heading',
              tagName: 'h2',
              content: 'Alpha session',
              attributes: { id: 'alpha' },
              hiddenOn: ['desktop'],
            },
            { id: 'alpha-body', type: 'text', content: 'Bring paper and ink.' },
            { id: 'alpha-subheading', type: 'heading', tagName: 'h3', content: 'Demo materials' },
            { id: 'alpha-detail', type: 'text', content: 'Tools are ready at the station.' },
            { id: 'beta-heading', type: 'heading', tagName: 'h2', content: 'Beta session' },
            { id: 'beta-body', type: 'text', content: 'Join the registration line.' },
          ],
        }
        const selection = () =>
          page.evaluate(() =>
            (
              window as unknown as { __sigil: SigilApp | SigilEditor }
            ).__sigil.engine.getSelection(),
          )
        const childOrder = () =>
          page.evaluate(() =>
            (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil.engine
              .getTree()
              .children?.[0]?.children?.map((child) => child.id),
          )
        await page.evaluate((chapters) => {
          const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: [chapters] })
          engine.select('intro-heading')
        }, chapters)
        const t = (zh: string, en: string) => (studio ? zh : en)
        const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
        if (studio) await use(button(page, '圖層／設定'))
        await use(button(page, t('標題大綱', 'Heading outline')))
        const outline = page.locator('.sigil-heading-outline')
        const arrange = button(outline, t('排列章節', 'Reorder sections'))
        const query = outline.getByRole('searchbox', {
          name: t('搜尋標題或區段', 'Search headings or sections'),
        })
        const device = outline.getByRole('combobox', { name: t('大綱裝置', 'Outline device') })
        const alpha = outline.locator('[data-heading-id="alpha-heading"]')
        const intro = outline.locator('[data-heading-id="intro-heading"]')
        const order = page.getByRole('dialog', {
          name: t('排列同層章節', 'Reorder sibling sections'),
        })
        const preview = page.getByRole('dialog', {
          name: t('比較排列前後', 'Compare before and after'),
        })
        const original = chapters.children!.map((child) => child.id)
        await use(arrange)
        await expect(arrange).toHaveAttribute('aria-pressed', 'true')
        if (touch) expect((await arrange.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await use(intro)
        await expect(order).toHaveCount(0)
        await expect(intro).toBeFocused()
        await expect(outline.getByRole('status')).toContainText(
          t('目前無法排列', 'cannot be reordered here'),
        )
        await expect.poll(selection).toBe('intro-heading')
        await device.selectOption('mobile')
        await query.fill('Alpha')
        await expect(alpha).toHaveAttribute('aria-haspopup', 'dialog')
        if (info.project.name === 'chromium')
          await page.screenshot({
            path: info.outputPath('reorder-sections-in-outline.png'),
            animations: 'disabled',
          })
        if (touch) await use(alpha)
        else {
          await query.press('ArrowDown')
          await expect(alpha).toBeFocused()
          await alpha.press('Enter')
        }
        await expect(order).toBeVisible()
        await use(button(order, t('取消', 'Cancel')))
        await expect(alpha).toBeFocused()
        await expect(query).toHaveValue('Alpha')
        await expect(device).toHaveValue('mobile')
        await expect.poll(selection).toBe('intro-heading')

        await use(alpha)
        await use(button(order, t('往後移', 'Move later')))
        await use(button(order, t('比較排列前後', 'Compare before and after')))
        await expect(button(preview, t('手機', 'Mobile'))).toHaveAttribute('aria-pressed', 'true')
        const region = (name: string) =>
          preview
            .getByRole('region', { name })
            .frameLocator('iframe')
            .locator('[data-sigil-id="outline-chapters"] > [data-sigil-id]')
        const expected = ['intro-heading', 'beta-heading', 'beta-body', ...original.slice(1, 5)]
        await expect
          .poll(() =>
            region(t('排列草稿', 'Draft order')).evaluateAll((nodes) =>
              nodes.map((el) => el.getAttribute('data-sigil-id')),
            ),
          )
          .toEqual(expected)
        await expect.poll(childOrder).toEqual(original)
        if (info.project.name === 'chromium')
          await page.screenshot({
            path: info.outputPath('outline-section-order-comparison.png'),
            animations: 'disabled',
          })
        await use(button(preview, t('套用順序', 'Apply order')))
        await expect(order).toBeHidden()
        await expect(alpha).toBeFocused()
        await expect(query).toHaveValue('Alpha')
        await expect(device).toHaveValue('mobile')
        await expect.poll(selection).toBe('intro-heading')
        await expect.poll(childOrder).toEqual(expected)
        await expect(node(page, 'alpha-heading')).toHaveAttribute('id', 'alpha')
        await alpha.press('Escape')
        await expect(arrange).toHaveAttribute('aria-pressed', 'false')
        await expect(arrange).toBeFocused()
        await expect(query).toHaveValue('Alpha')
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil.runCommand('undo'),
        )
        await expect.poll(childOrder).toEqual(original)
        const sandboxDenial =
          "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
        expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
      })
    },
  )
}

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
  await button(outline, '收起篩選').press('Enter')
  await expect(query).toHaveValue('報名')
  await expect(outline.getByRole('status')).toHaveText('手機 · H1–H2 · 共 1 個標題')
  await button(outline, '顯示篩選').press('ArrowDown')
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

  await button(outline, '顯示篩選').press('Enter')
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
    const hideFilters = button(outline, 'Hide filters')
    const showFilters = button(outline, 'Show filters')
    expect((await hit(hideFilters)).height).toBeGreaterThanOrEqual(44)
    await hideFilters.tap()
    await expect(showFilters).toHaveAttribute('aria-expanded', 'false')
    await expect(scope).toBeHidden()
    await expect(levels).toBeHidden()
    await expect(outline.getByRole('status')).toHaveText('Tablet · H1–H2 · Showing 1 of 2 headings')
    await showFilters.tap()
    await expect(hideFilters).toHaveAttribute('aria-expanded', 'true')
    await expect(scope).toHaveValue('tablet')
    await expect(levels).toHaveValue('2')
    await hideFilters.tap()
    const tablet = button(outline, 'H2 Tablet schedule')
    await expect(tablet).toBeInViewport({ ratio: 1 })
    expect((await hit(tablet)).hit).toBe(true)
    if (info.project.name === 'chromium') {
      const image = await page.screenshot({
        path: info.outputPath('heading-outline-filters-320.png'),
        animations: 'disabled',
      })
      await info.attach('heading-outline-filters-320', { body: image, contentType: 'image/png' })
    }
    await showFilters.press('ArrowDown')
    await expect(tablet).toBeFocused()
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
    await expect(query).toHaveAttribute('placeholder', 'Heading or #anchor')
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
  await button(panel(page), '篩選').press('Enter')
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
