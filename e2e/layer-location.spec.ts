import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const marker = (page: Page) => canvas(page).locator('[data-sigil-layer-preview]')
const far = (page: Page) => canvas(page).locator('[data-sigil-id="afternoon-signup"]')
const search = (page: Page) => page.getByRole('searchbox', { name: '搜尋圖層' })
const selected = (page: Page) => canvas(page).locator('[data-sigil-selected="1"]')
const result = (page: Page, id: string) => page.locator('[data-layer-result="' + id + '"]')

async function openSchedule(page: Page) {
  const errors = await prepareDemo(page)
  const signup = (id: string) => ({
    id,
    type: 'button',
    tagName: 'button',
    content: '預約名額',
    style: { padding: '12px 20px', color: '#ffffff', background: '#264874' },
  })
  const doc: SigilDoc = {
    version: 1,
    meta: { title: '週末版畫課' },
    root: {
      id: 'workshop',
      type: 'section',
      style: { padding: '32px', color: '#1c2c47' },
      children: [
        { id: 'workshop-title', type: 'text', tagName: 'h1', content: '週末版畫課' },
        { id: 'morning', type: 'text', tagName: 'h2', content: '上午梯次' },
        signup('morning-signup'),
        ...['選紙', '構圖', '刻版', '試印', '調色', '上墨', '印製', '晾乾'].map((topic, i) => ({
          id: 'lesson-' + i,
          type: 'text',
          tagName: 'h3',
          content: '課程 ' + (i + 1) + ' ｜ ' + topic,
          style: { padding: '56px 24px', background: '#eef2f8' },
        })),
        { id: 'afternoon', type: 'text', tagName: 'h2', content: '下午梯次' },
        signup('afternoon-signup'),
        {
          id: 'private-details',
          type: 'section',
          name: '工作室草稿',
          style: { display: 'none' },
          children: [{ id: 'private-note', type: 'text', tagName: 'p', content: '未公開備註' }],
        },
        {
          id: 'draft-details',
          type: 'section',
          name: '未發佈',
          hidden: true,
          children: [{ id: 'draft-note', type: 'text', tagName: 'p', content: '備用場次說明' }],
        },
      ],
    },
  }
  await page.addInitScript((draft) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft))
  }, doc)
  await page.goto('/activity/')
  await expect(canvas(page).getByRole('heading', { name: '週末版畫課' })).toBeVisible()
  return errors
}

function position(target: Locator) {
  return target.evaluate((el) => {
    const frame = el.ownerDocument.defaultView!
    const rect = el.getBoundingClientRect()
    return {
      scrollY: frame.scrollY,
      top: rect.top,
      bottom: rect.bottom,
      height: frame.innerHeight,
      fullyVisible: rect.top >= 0 && rect.bottom <= frame.innerHeight,
    }
  })
}

async function focusAfternoon(page: Page) {
  await search(page).fill('預約名額')
  await search(page).press('ArrowDown')
  await expect(result(page, 'morning-signup')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(result(page, 'afternoon-signup')).toBeFocused()
}

test('Studio highlights hovered and keyboard-focused tree layers without moving the canvas', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  const row = (id: string) => page.locator(`[role="treeitem"][data-layer-id="${id}"]`)
  const title = row('workshop-title')
  const highlight = canvas(page).locator('[data-sigil-layer-highlight]')
  const readPosition = () => position(far(page))
  await title.press('Enter')
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'workshop-title')
  const initial = await readPosition()
  expect(initial.fullyVisible).toBe(false)

  await row('morning-signup').hover()
  await expect(highlight).toHaveAttribute('data-sigil-id', 'morning-signup')
  await expect(highlight).toHaveCSS('outline-style', 'dashed')
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'workshop-title')
  expect(await readPosition()).toEqual(initial)
  if (info.project.name === 'chromium')
    await info.attach('tree-layer-highlight', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })

  await row('afternoon-signup').hover()
  await expect(highlight).toHaveCount(0)
  expect(await readPosition()).toEqual(initial)
  await row('private-details').hover()
  await expect(highlight).toHaveCount(0)
  await title.press('ArrowDown')
  await expect(row('morning')).toBeFocused()
  await expect(highlight).toHaveAttribute('data-sigil-id', 'morning')
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'workshop-title')
  expect(await readPosition()).toEqual(initial)

  await search(page).focus()
  await expect(highlight).toHaveCount(0)
  await focusAfternoon(page)
  await expect(marker(page)).toHaveAttribute('data-sigil-id', 'afternoon-signup')
  await expect(highlight).toHaveCount(0)
  await result(page, 'afternoon-signup').press('Enter')
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'afternoon-signup')
  await expect(marker(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: '復原', exact: true })).toBeDisabled()
  expect(errors).toEqual([])
})

test('Studio 從鎖定篩選解鎖圖層，返回後可復原並找回原結果', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  const layer = page.getByRole('treeitem', { name: '上午梯次', exact: true })
  await layer.getByRole('button', { name: '鎖定', exact: true }).click()
  await page.getByRole('button', { name: '篩選', exact: true }).press('Enter')
  const state = page.getByRole('combobox', { name: '圖層狀態', exact: true })
  await search(page).fill('上午')
  await state.selectOption({ label: '已鎖定' })
  const match = result(page, 'morning')
  await expect(match).toContainText('已鎖定')
  await expect(page.locator('[data-layer-result]')).toHaveCount(1)
  await match.press('Enter')
  await expect(layer).toBeFocused()
  const unlock = layer.getByRole('button', { name: '解鎖', exact: true })
  await expect(unlock).toHaveAttribute('aria-pressed', 'true')
  const shackle = await unlock.evaluate((button) => getComputedStyle(button, '::after').transform)
  await unlock.press('Space')
  const lock = layer.getByRole('button', { name: '鎖定', exact: true })
  await expect(lock).toHaveAttribute('aria-pressed', 'false')
  expect(await lock.evaluate((button) => getComputedStyle(button, '::after').transform)).not.toBe(
    shackle,
  )
  await page.getByRole('button', { name: '返回搜尋結果', exact: true }).press('Enter')
  await expect(search(page)).toBeFocused()
  await expect(state).toHaveValue('locked')
  await expect(search(page)).toHaveValue('上午')
  await expect(match).toHaveCount(0)
  await page.getByRole('button', { name: '復原', exact: true }).press('Enter')
  await expect(match).toBeVisible()
  expect(errors).toEqual([])
})

test('同名預約按鈕可依章節辨認，也能以場次與按鈕文字直接選取', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  const draft = () => page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))
  const saved = await draft()
  const query = search(page)
  const rows = page.locator('[data-layer-result]')
  await query.fill('預約名額')
  await expect(rows).toHaveCount(2)
  for (const [id, section] of [
    ['morning-signup', '上午梯次'],
    ['afternoon-signup', '下午梯次'],
  ] as const) {
    const row = result(page, id)
    await expect(row.locator('.sigil-layer-search-section')).toContainText(section)
    await expect(row).toHaveAccessibleName(new RegExp(section))
    await expect(row).toHaveAccessibleName(/預約名額/)
  }
  const accessible = await page.locator('.sigil-layer-search-list').ariaSnapshot()
  if (info.project.name === 'chromium')
    await info.attach('sections-desktop', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await query.fill('下午梯次')
  await expect(rows).toHaveCount(1)
  await expect(rows).toHaveAttribute('data-layer-result', 'afternoon')
  await query.fill('下午梯次 預約名額')
  await expect(rows).toHaveCount(1)
  await expect(rows).toHaveAttribute('data-layer-result', 'afternoon-signup')
  await expect(rows.locator('.sigil-layer-search-section mark')).toHaveText('下午梯次')
  await expect(rows.locator('.sigil-layer-search-name mark')).toHaveText('預約名額')
  await page.getByRole('button', { name: '篩選', exact: true }).press('Enter')
  const filter = page.getByRole('combobox', { name: '元件類型' })
  await expect(filter.locator('option[value="button"]')).toHaveText('按鈕 (1)')
  await info.attach('section-results', {
    contentType: 'application/json',
    body: JSON.stringify({
      accessible,
      combined: await rows.ariaSnapshot(),
      filteredCount: await rows.count(),
    }),
  })
  await query.press('ArrowDown')
  await expect(rows).toBeFocused()
  await expect(marker(page)).toHaveAttribute('data-sigil-id', 'afternoon-signup')
  await expect(selected(page)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'afternoon-signup')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '復原', exact: true })).toBeDisabled()
  expect(await draft()).toBe(saved)
  expect(errors).toEqual([])
})

test('編輯章節標題後，已開啟的搜尋結果立即更新並可復原', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  const query = search(page)
  await query.fill('下午梯次')
  await query.press('Enter')
  const field = page.getByRole('textbox', { name: '內容', exact: true })
  await expect(field).toHaveValue('下午梯次')
  await query.fill('預約名額')
  const section = result(page, 'afternoon-signup').locator('.sigil-layer-search-section')
  await expect(section).toContainText('下午梯次')
  await field.fill('夜間加場')
  await expect(section).toContainText('夜間加場')
  await query.fill('夜間加場 預約名額')
  await expect(result(page, 'afternoon-signup')).toBeVisible()
  await page.getByRole('button', { name: '復原', exact: true }).click()
  await expect(page.locator('[data-layer-result]')).toHaveCount(0)
  await query.fill('下午梯次 預約名額')
  await expect(result(page, 'afternoon-signup')).toHaveAccessibleName(/下午梯次/)
  expect(errors).toEqual([])
})

test('英文暗色 SDK 可依章節從同名按鈕選取晚間場次', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const query = page.getByRole('searchbox', { name: 'Search layers' })
  await expect(query).toBeVisible()
  const layerPanel = page.locator('.sigil-sdk-layers')
  const height = () => layerPanel.evaluate((el) => el.getBoundingClientRect().height)
  const treeHeight = await height()
  const firstHeading = layerPanel.locator('[role="treeitem"][data-layer-id="heading"]')
  const highlight = canvas(page).locator('[data-sigil-layer-highlight]')
  await firstHeading.hover()
  await expect(highlight).toHaveAttribute('data-sigil-id', 'heading')
  await query.hover()
  await expect(highlight).toHaveCount(0)
  await firstHeading.press('/')
  await expect(query).toBeFocused()
  await query.fill('reserve')
  await query.press('Escape')
  await expect(firstHeading).toBeFocused()
  await query.fill('reserve')
  const rows = page.locator('[data-layer-result]')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toHaveAccessibleName(/Morning session/)
  await expect(rows.last()).toHaveAccessibleName(/Evening session/)
  await expect(rows.last().locator('.sigil-layer-search-section-label')).toHaveText('Section')
  await expect(rows.last().locator('.sigil-layer-search-section')).toContainText('Evening session')
  const groups = layerPanel.getByRole('button', { name: 'Sibling groups', exact: true })
  await expect(groups).toHaveAttribute('aria-expanded', 'false')
  await expect(rows.first()).toBeInViewport({ ratio: 1 })
  await expect(rows.last()).toBeInViewport({ ratio: 1 })
  const collapsedHeight = await height()
  await groups.press('Enter')
  await expect(groups).toHaveAttribute('aria-expanded', 'true')
  await expect.poll(height).toBeGreaterThan(treeHeight)
  await expect(rows.first()).toBeInViewport({ ratio: 1 })
  await expect(rows.last()).toBeInViewport({ ratio: 1 })
  const searchHeight = await height()
  expect(searchHeight).toBeGreaterThan(collapsedHeight)
  await groups.press('Escape')
  await expect(groups).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(height).toBe(collapsedHeight)
  if (info.project.name === 'chromium')
    await info.attach('sections-sdk-dark', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await layerPanel.getByRole('button', { name: 'Clear search text', exact: true }).click()
  await expect(query).toHaveValue('')
  await expect(query).toBeFocused()
  await expect(rows).toHaveCount(0)
  await expect.poll(height).toBe(treeHeight)
  await query.fill('evening reserve')
  await expect(rows).toHaveCount(1)
  await expect(rows.locator('.sigil-layer-search-section mark')).toHaveText('Evening')
  await query.press('Enter')
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'reserve-1')
  await expect.poll(height).toBe(treeHeight)
  await info.attach('sdk-section-layout', {
    contentType: 'application/json',
    body: JSON.stringify({
      treeHeight,
      collapsedHeight,
      searchHeight,
      restoredHeight: await height(),
    }),
  })
  expect(errors).toEqual([])
})

test('在同名搜尋結果間移動可暫看遠處畫布，Esc 回到原位置、Enter 編輯目前結果', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  await page.getByRole('treeitem', { name: '週末版畫課', exact: true }).click()
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'workshop-title')
  await far(page).evaluate((el) => el.ownerDocument.defaultView!.scrollTo(0, 140))
  const before = await position(far(page))
  expect(before.scrollY).toBe(140)
  expect(before.fullyVisible).toBe(false)
  const hostY = await page.evaluate(() => scrollY)
  await focusAfternoon(page)
  const record = () =>
    page.evaluate(() => {
      const frame = document.querySelector<HTMLIFrameElement>('.sigil-canvas-iframe')!
      return {
        hostScrollY: scrollY,
        focus: document.activeElement?.getAttribute('data-layer-result'),
        marker:
          frame.contentDocument
            ?.querySelector('[data-sigil-layer-preview]')
            ?.getAttribute('data-sigil-id') ?? null,
        selected: frame.contentDocument
          ?.querySelector('[data-sigil-selected="1"]')
          ?.getAttribute('data-sigil-id'),
      }
    })
  await info.attach('candidate-position', {
    contentType: 'application/json',
    body: JSON.stringify({ before, after: await position(far(page)), ...(await record()) }),
  })
  await expect(marker(page)).toHaveAttribute('data-sigil-id', 'afternoon-signup')
  await expect.poll(() => position(far(page)).then((p) => p.fullyVisible)).toBe(true)
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'workshop-title')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  expect(await page.evaluate(() => scrollY)).toBe(hostY)
  if (info.project.name === 'chromium')
    await info.attach('studio-layer-location', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await page.keyboard.press('Escape')
  await expect(marker(page)).toHaveCount(0)
  await expect(search(page)).toBeFocused()
  await expect.poll(() => position(far(page)).then((p) => p.scrollY)).toBe(before.scrollY)
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'workshop-title')
  await focusAfternoon(page)
  await page.keyboard.press('Enter')
  await expect(marker(page)).toHaveCount(0)
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'afternoon-signup')
  await expect.poll(() => position(far(page)).then((p) => p.fullyVisible)).toBe(true)
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '復原', exact: true })).toBeDisabled()
  expect(errors).toEqual([])
})

test('畫布邊緣只露出一個像素的按鈕可以完整定位，離開後回到邊緣', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  await far(page).evaluate((el) => {
    const win = el.ownerDocument.defaultView!
    win.scrollTo(0, win.scrollY + el.getBoundingClientRect().top - win.innerHeight + 1)
  })
  const initial = await position(far(page))
  expect(initial.height - initial.top).toBeGreaterThan(0)
  expect(initial.height - initial.top).toBeLessThan(2)
  await search(page).fill('afternoon-signup')
  await search(page).press('ArrowDown')
  await expect(marker(page)).toHaveAttribute('data-sigil-id', 'afternoon-signup')
  await expect.poll(() => position(far(page)).then((p) => p.fullyVisible)).toBe(true)
  await page.keyboard.press('Escape')
  await expect.poll(() => position(far(page)).then((p) => p.scrollY)).toBe(initial.scrollY)
  expect(errors).toEqual([])
})

test('從遠處結果手動捲動畫布後，離開搜尋保留讀者最後停留的位置', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  await focusAfternoon(page)
  await expect(marker(page)).toHaveAttribute('data-sigil-id', 'afternoon-signup')
  await expect.poll(() => position(far(page)).then((p) => p.fullyVisible)).toBe(true)
  const previewY = (await position(far(page))).scrollY
  const box = (await page.locator('.sigil-canvas-iframe').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -225)
  await expect.poll(() => position(far(page)).then((p) => p.scrollY)).toBeLessThan(previewY - 50)
  const manualY = (await position(far(page))).scrollY
  expect(manualY).toBeGreaterThan(100)
  await expect(result(page, 'afternoon-signup')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(marker(page)).toHaveCount(0)
  await expect(search(page)).toBeFocused()
  await expect.poll(() => position(far(page)).then((p) => p.scrollY)).toBe(manualY)
  expect(errors).toEqual([])
})

test('半透明的草稿圖層仍可定位，沒有畫面位置的結果則提示並允許編輯', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  await search(page).fill('備用場次說明')
  await search(page).press('ArrowDown')
  await expect(result(page, 'draft-note')).toBeFocused()
  await expect(result(page, 'draft-note')).toHaveAccessibleDescription('')
  await expect(canvas(page).locator('[data-sigil-id="draft-details"]')).toHaveCSS('opacity', '0.4')
  await expect(marker(page)).toHaveAttribute('data-sigil-id', 'draft-note')
  await page.keyboard.press('Escape')
  await search(page).fill('未公開備註')
  await search(page).press('ArrowDown')
  const note = result(page, 'private-note')
  await expect(note).toBeFocused()
  const message = page.getByText('此元件目前無法在畫布上顯示。按 Enter 可選取圖層。', {
    exact: true,
  })
  await expect(message).toBeVisible()
  await expect(note).toHaveAccessibleDescription(
    '此元件目前無法在畫布上顯示。按 Enter 可選取圖層。',
  )
  await expect(marker(page)).toHaveCount(0)
  await expect(selected(page)).toHaveCount(0)
  if (info.project.name === 'chromium')
    await info.attach('unavailable-layer', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await note.press('Enter')
  await expect(message).toBeHidden()
  await expect(page.locator('.sigil-inspector-head')).toHaveText('未公開備註')
  await expect(canvas(page).getByText('未公開備註', { exact: true })).toBeHidden()
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  expect(errors).toEqual([])
})

test('英文 SDK 在可捲動的宿主頁面只定位嵌入的畫布，移回搜尋欄後清除', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  const title = canvas(page).getByRole('heading', { name: 'Workshop agenda' })
  await expect(title).toBeVisible()
  // Model a host page with content before and after the embedded editor and a tall canvas header.
  await page.evaluate(() => {
    document.body.style.paddingBlock = '160px'
    window.scrollTo(0, 160)
  })
  await title.evaluate((el) => {
    el.ownerDocument.body.style.paddingBlockStart = '1500px'
  })
  const box = page.getByRole('searchbox', { name: 'Search layers' })
  await box.fill('Workshop agenda')
  const hostY = await page.evaluate(() => scrollY)
  expect(hostY).toBeGreaterThan(0)
  const frame = await position(title)
  expect(frame.fullyVisible).toBe(false)
  await box.press('ArrowDown')
  const row = result(page, 'heading')
  await expect(row).toBeFocused()
  await expect(marker(page)).toHaveAccessibleName('Workshop agenda')
  await expect.poll(() => position(title).then((p) => p.fullyVisible)).toBe(true)
  await expect(selected(page)).toHaveCount(0)
  expect(await page.evaluate(() => scrollY)).toBe(hostY)
  if (info.project.name === 'chromium')
    await info.attach('sdk-layer-location', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await row.press('ArrowUp')
  await expect(box).toBeFocused()
  await expect(marker(page)).toHaveCount(0)
  await expect.poll(() => position(title).then((p) => p.scrollY)).toBe(frame.scrollY)
  expect(await page.evaluate(() => scrollY)).toBe(hostY)
  expect(errors).toEqual([])
})

test.describe('320 px 觸控', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('一次點選遠處結果即開啟設定，返回再關閉面板後定位已選元件', async ({ page }, info) => {
    const errors = await openSchedule(page)
    await page.getByRole('button', { name: '圖層／設定', exact: true }).tap()
    await search(page).fill('預約名額')
    const row = result(page, 'afternoon-signup')
    const section = row.locator('.sigil-layer-search-section')
    await expect(section).toContainText('下午梯次')
    await expect(section).toBeInViewport({ ratio: 1 })
    await expect(row).toHaveAccessibleName(/下午梯次/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    if (info.project.name === 'chromium')
      await info.attach('sections-compact', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await search(page).press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(row).toBeFocused()
    await expect(row).toHaveAccessibleDescription('包含在目前範圍')
    await expect(marker(page)).toHaveCount(0)
    await expect(canvas(page).locator('[data-sigil-layer-highlight]')).toHaveCount(0)
    expect((await position(far(page))).fullyVisible).toBe(false)
    await row.tap()
    const drawer = page.locator('[data-compact-panel="settings"]')
    await expect(drawer.getByRole('tab', { name: '內容', exact: true })).toBeFocused()
    await expect(selected(page)).toHaveAttribute('data-sigil-id', 'afternoon-signup')
    await expect(marker(page)).toHaveCount(0)
    await drawer.getByRole('button', { name: '圖層', exact: true }).tap()
    await expect(row).toBeFocused()
    await expect(search(page)).toHaveValue('預約名額')
    await drawer.getByRole('button', { name: '關閉面板' }).tap()
    await expect(marker(page)).toHaveCount(0)
    await expect(selected(page)).toHaveAttribute('data-sigil-id', 'afternoon-signup')
    await expect.poll(() => position(far(page)).then((p) => p.fullyVisible)).toBe(true)
    await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
    expect(errors).toEqual([])
  })
})
