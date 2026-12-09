import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const sessions = [
  ['morning', '河岸館 · 早場紙版畫', '以厚紙與棉線製作自己的拓印版。'],
  ['midday', '山城館 · 午場藍染', '在山藍中浸染手巾，學習綁紮與折疊。'],
  ['dusk', '海港館 · 黃昏木刻', '刻出漁港街景，再以滾筒套印兩色。'],
  ['night', '森林館 · 晚場藏書票', '為喜愛的書製作一張專屬藏書票。'],
] as const
const draft: SigilDoc = {
  version: 1,
  meta: { title: '地方工藝散步' },
  root: {
    id: 'itinerary',
    type: 'section',
    name: '地方工藝散步',
    style: { color: '#243b38', background: '#f2f0e9', padding: '16px' },
    children: sessions.map(([id, title, detail]) => ({
      id,
      type: 'section',
      tagName: 'article',
      name: title,
      attributes: { id },
      style: { padding: '24px', background: '#fff', 'margin-bottom': '24px' },
      children: [
        { id: id + '-title', type: 'text', tagName: 'h2', content: title },
        { id: id + '-detail', type: 'text', tagName: 'p', content: detail },
        {
          id: id + '-signup',
          type: 'text',
          tagName: 'a',
          content: '預約體驗',
          attributes: { href: '#' + id },
          style: {
            display: 'inline-block',
            background: '#285446',
            color: '#fff',
            padding: '12px 18px',
          },
        },
        ...['報到與工具介紹', '實作與作品整理'].map((content, i) => ({
          id: id + '-stage-' + i,
          type: 'text',
          tagName: 'h3',
          content,
          style: { padding: '58px 12px', background: '#eaf0e4' },
        })),
      ],
    })),
  },
}
const node = (page: Page, id: string) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="' + id + '"]')
const button = (host: Locator | Page, name: string) =>
  host.getByRole('button', { name, exact: true })
const dialog = (page: Page, name = '最近選取') => page.getByRole('dialog', { name, exact: true })

async function visit(page: Page, id: string, touch = false) {
  const item = node(page, id)
  await item.evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        const win = el.ownerDocument.defaultView!
        win.requestAnimationFrame(() =>
          win.requestAnimationFrame(() => {
            el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
            resolve()
          }),
        )
      }),
  )
  await expect.poll(async () => (await bounds(item)).visible).toBe(true)
  const box = (await item.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(item).toHaveAttribute('data-sigil-selected', '1')
}

async function openStudio(page: Page, touch = false) {
  const errors = await prepareDemo(page)
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    draft,
  )
  await page.goto('/activity/')
  for (const [id] of sessions) await visit(page, id + '-signup', touch)
  return errors
}

function bounds(item: Locator) {
  return item.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const win = el.ownerDocument.defaultView!
    return {
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
      scroll: win.scrollY,
      viewportHeight: win.innerHeight,
      visible:
        rect.top >= 0 &&
        rect.left >= 0 &&
        rect.right <= win.innerWidth &&
        rect.bottom <= win.innerHeight,
      hit: el.contains(
        el.ownerDocument.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2),
      ),
    }
  })
}

function textContrast(item: Locator) {
  return item.evaluate((el) => {
    function luminance(rgb: string) {
      const channels = rgb
        .match(/^rgb\((\d+), (\d+), (\d+)\)$/)
        ?.slice(1)
        .map(Number)
      if (!channels) throw new Error('Expected an opaque RGB color: ' + rgb)
      const [r, g, b] = channels.map((channel) => {
        const value = channel / 255
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    const { color, backgroundColor } = getComputedStyle(el)
    const foreground = luminance(color)
    const background = luminance(backgroundColor)
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05)
  })
}
async function expectDestination(page: Page, id: string) {
  const item = node(page, id)
  await expect(item).toHaveAttribute('data-sigil-selected', '1')
  await expect.poll(async () => (await bounds(item)).visible).toBe(true)
}
async function image(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('recent-selections-' + name, {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
}
function record(info: TestInfo, name: string, data: object) {
  return info.attach(name, { contentType: 'application/json', body: JSON.stringify(data) })
}

test('從第四個同名預約連結依館別回到第一場，空結果與中文組字不會換掉選取', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const before = await bounds(node(page, 'night-signup'))
  expect((await bounds(node(page, 'morning-signup'))).y).toBeLessThan(0)
  const trail = page.getByRole('navigation', { name: '元件路徑' })
  const trigger = button(trail, '最近選取')
  await trigger.press('Enter')
  const picker = dialog(page)
  const query = picker.getByRole('combobox', { name: '搜尋最近選取' })
  const options = picker.getByRole('option')
  await expect(query).toBeFocused()
  await expect(options).toHaveCount(3)
  await expect(options.nth(0)).toHaveAccessibleName(/海港館.*預約體驗/)
  await expect(options.nth(2)).toHaveAccessibleName(/河岸館.*預約體驗/)
  const accessible = await picker.getByRole('listbox').ariaSnapshot()
  await image(page, info, 'desktop-list')
  await query.press('ArrowDown')
  const active = picker.getByRole('option', { selected: true })
  await expect(active).toHaveAccessibleName(/山城館.*預約體驗/)
  await expect(query).toHaveAttribute('aria-activedescendant', (await active.getAttribute('id'))!)
  await expect(query).toBeFocused()
  await query.press('ArrowUp')
  await expect(active).toHaveAccessibleName(/海港館.*預約體驗/)
  await expect(node(page, 'night-signup')).toHaveAttribute('data-sigil-selected', '1')
  await query.fill('不存在的場館')
  await expect(options).toHaveCount(0)
  await expect(picker.getByText('找不到符合的元件', { exact: true })).toBeVisible()
  await image(page, info, 'desktop-empty')
  await query.press('Enter')
  await expect(picker).toBeVisible()
  await query.fill('河岸館')
  await expect(options).toHaveCount(1)
  await query.dispatchEvent('compositionstart')
  await query.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await query.dispatchEvent('keydown', { key: 'Escape', isComposing: true })
  await expect(picker).toBeVisible()
  await expect(query).toBeFocused()
  await expect(node(page, 'night-signup')).toHaveAttribute('data-sigil-selected', '1')
  await query.dispatchEvent('compositionend', { data: '館' })
  await query.press('Escape')
  await expect(picker).toBeHidden()
  await expect(trigger).toBeFocused()
  await trigger.press('Enter')
  await query.fill('河岸館')
  await query.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(picker).toBeHidden()
  await expectDestination(page, 'morning-signup')
  await expect(trigger).toBeFocused()
  const after = await bounds(node(page, 'morning-signup'))
  expect(before.scroll - after.scroll).toBeGreaterThan(before.viewportHeight)
  await expect(
    page.locator('.sigil-inspector').getByRole('textbox', { name: '連結網址', exact: true }),
  ).toHaveValue('#morning')
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  await image(page, info, 'desktop-returned')
  await button(trail, '上一個選取').press('Enter')
  await expectDestination(page, 'night-signup')
  await button(trail, '下一個選取').press('Enter')
  await expectDestination(page, 'morning-signup')
  await record(info, 'desktop-search', { before, after, accessible })
  expect(errors).toEqual([])
})

test('以鍵盤整理同名元件的固定狀態，保留查詢與畫布選取', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const trail = page.getByRole('navigation', { name: '元件路徑' })
  const launch = button(trail, '最近選取')
  await launch.press('Enter')
  const picker = dialog(page)
  const query = picker.getByRole('combobox', { name: '搜尋最近選取' })
  await query.fill('預約體驗')
  const rows = picker.getByRole('option')
  const order = await rows.evaluateAll((options) =>
    options.map((option) => option.getAttribute('data-component-id')),
  )
  expect(order).toEqual(['dusk-signup', 'midday-signup', 'morning-signup'])
  await button(picker, '管理固定').press('Enter')
  await expect(button(picker, '完成管理')).toBeVisible()
  await expect(query).toBeFocused()
  await query.press('ArrowDown')
  const active = picker.locator('[aria-selected="true"]')
  await expect(active).toHaveAttribute('data-component-id', 'midday-signup')
  await expect(active).toHaveAccessibleName(/山城館.* · 固定$/)
  await query.press('Enter')
  await expect(active).toHaveAccessibleName(/山城館.* · 取消固定$/)
  await expect(rows.nth(1)).toHaveAttribute('data-component-id', 'midday-signup')
  await expect(node(page, 'night-signup')).toHaveAttribute('data-sigil-selected', '1')
  await expect(picker.getByRole('status').filter({ hasText: /已固定.*山城館/ })).toHaveCount(1)
  await image(page, info, 'desktop-managing-pins')

  await query.press('Escape')
  await expect(picker).toBeVisible()
  await expect(button(picker, '管理固定')).toBeVisible()
  await expect(query).toHaveValue('預約體驗')
  await expect(query).toBeFocused()
  await expect(rows.first()).toHaveAccessibleName(/山城館.*已固定$/)
  await query.press('Enter')
  await expect(picker).toBeHidden()
  await expect(launch).toBeFocused()
  await expectDestination(page, 'midday-signup')
  await button(trail, '上一個選取').press('Enter')
  await expectDestination(page, 'night-signup')
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('固定元件可跨重新整理跳轉，同範本的其他草稿有各自的固定清單', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.addInitScript((doc) => {
    const json = JSON.stringify(doc)
    localStorage.setItem('sigil-demo-activity-v1', json)
    localStorage.setItem('sigil-demo-activity-page-v1:副本', json)
  }, draft)
  await page.goto('/activity/')
  async function selectSession(id: string) {
    const layers = page.getByRole('tree', { name: '圖層' })
    const row = (id: string) => layers.locator('[role=treeitem][data-layer-id="' + id + '"]')
    for (const parent of ['itinerary', id]) {
      const section = row(parent)
      if ((await section.getAttribute('aria-expanded')) === 'false')
        await section.press('ArrowRight')
    }
    await row(id + '-signup').press('Enter')
    await expect(node(page, id + '-signup')).toHaveAttribute('data-sigil-selected', '1')
  }
  await selectSession('dusk')
  await selectSession('night')
  await page.locator('.sigil-viewport-width-trigger').press('Enter')
  const width = dialog(page, '畫布寬度').getByRole('spinbutton')
  await width.fill('620')
  await width.press('Enter')
  const canvas = page.locator('.sigil-canvas-iframe')
  const readWidth = () => canvas.evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth)
  await expect.poll(readWidth).toBe(620)
  const launch = button(page.getByRole('navigation', { name: '元件路徑' }), '最近選取')
  const picker = dialog(page)
  const query = picker.getByRole('combobox', { name: '搜尋最近選取' })
  const pin = button(picker, '固定目前元件')
  const filter = button(picker, '只看已固定')
  const night = picker.getByRole('option', { name: /森林館.*已固定$/ })
  await launch.press('Enter')
  await pin.press('Enter')
  await expect(night).toBeVisible()
  await button(picker, '記住目前尺寸').press('Enter')
  await expect(night).toHaveAccessibleName(/平板 · 620 px.*已固定$/)
  await query.fill('預約體驗')
  await filter.press('Enter')
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await expect(query).toHaveValue('預約體驗')
  await expect(picker.getByRole('option')).toHaveCount(1)
  await image(page, info, 'stored-pins-studio')
  await page.reload()
  await button(page, '桌面').press('Enter')
  await launch.press('Enter')
  await expect(night).toBeVisible()
  await expect(picker.getByRole('option')).toHaveCount(1)
  await query.press('Enter')
  await expectDestination(page, 'night-signup')
  await expect.poll(readWidth).toBe(620)
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()

  await page.goto('/activity/?draft=' + encodeURIComponent('副本'))
  await selectSession('night')
  await launch.press('Enter')
  await expect(night).toHaveCount(0)
  await expect(pin).toHaveAttribute('aria-pressed', 'false')
  await button(picker, '關閉').press('Enter')
  await selectSession('morning')
  await launch.press('Enter')
  await pin.press('Enter')
  await expect(picker.getByRole('option', { name: /河岸館.*已固定$/ })).toBeVisible()
  await page.goto('/activity/')
  await launch.press('Enter')
  await expect(night).toBeVisible()
  await expect(picker.getByRole('option')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('以鍵盤排序固定元件，保留搜尋與選取並在重新整理後沿用', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const trail = page.getByRole('navigation', { name: '元件路徑' })
  const recent = dialog(page)
  for (const id of ['morning', 'midday', 'night']) {
    await visit(page, id + '-signup')
    await button(trail, '最近選取').press('Enter')
    await button(recent, '固定目前元件').press('Enter')
    await recent.getByRole('combobox').press('Escape')
  }

  const pinned = dialog(page, '已固定的元件')
  const query = pinned.getByRole('combobox', { name: '搜尋已固定的元件' })
  const list = pinned.getByRole('listbox')
  const options = list.getByRole('option')
  await button(trail, '已固定的元件').press('Enter')
  await query.fill('河岸館')
  await expect(options).toHaveCount(1)
  await button(pinned, '調整順序').press('Enter')
  await expect(list).toBeFocused()
  await expect(options).toHaveCount(3)
  await expect(list.getByRole('option', { selected: true })).toHaveAccessibleName(/河岸館/)
  await list.press('Alt+ArrowUp')
  await list.press('Alt+ArrowUp')
  await expect(options.first()).toHaveAccessibleName(/河岸館/)
  await expect(list.getByRole('option', { selected: true })).toHaveAccessibleName(/河岸館/)
  await expect(button(pinned, '上移')).toBeDisabled()
  await expect(pinned.getByRole('status').filter({ hasText: '第 1 位' })).toContainText('河岸館')
  await expect(node(page, 'night-signup')).toHaveAttribute('data-sigil-selected', '1')

  await list.press('Escape')
  await expect(query).toBeFocused()
  await expect(query).toHaveValue('河岸館')
  await expect(options).toHaveCount(1)
  await page.reload()
  await button(trail, '已固定的元件').press('Enter')
  await expect(options).toHaveCount(3)
  await expect(options.first()).toHaveAccessibleName(/河岸館/)
  await query.press('Enter')
  await expectDestination(page, 'morning-signup')
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test('以鍵盤命名固定元件，重新開啟後可搜尋或清除書籤名稱', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const trail = page.getByRole('navigation', { name: '元件路徑' })
  for (const id of ['morning', 'night']) {
    await visit(page, id + '-signup')
    await button(trail, '最近選取').press('Enter')
    await button(dialog(page), '固定目前元件').press('Enter')
    await dialog(page).getByRole('combobox').press('Escape')
  }

  const pinned = dialog(page, '已固定的元件')
  const naming = dialog(page, '命名固定元件')
  const form = dialog(page, '設定書籤名稱')
  const field = form.getByRole('textbox', { name: '書籤名稱' })
  await button(trail, '已固定的元件').press('Enter')
  await button(pinned, '命名固定元件').press('Enter')
  const query = naming.getByRole('combobox', { name: '搜尋已固定的元件' })
  await query.fill('河岸館')
  await query.press('Enter')
  await expect(field).toBeFocused()
  await field.fill('取消的名稱')
  await field.press('Escape')
  await expect(query).toHaveValue('河岸館')
  await query.press('Enter')
  await expect(field).toHaveValue('')
  await field.fill('早場入口')
  await field.press('Enter')
  await expect(query).toBeFocused()
  await expect(query).toHaveValue('河岸館')
  const named = /^早場入口.*河岸館.*預約體驗/
  await expect(naming.getByRole('option')).toHaveAccessibleName(named)
  await expect(node(page, 'night-signup')).toHaveAttribute('data-sigil-selected', '1')
  await button(naming, '完成命名').press('Enter')

  await page.reload()
  await button(trail, '已固定的元件').press('Enter')
  await pinned.getByRole('combobox').fill('早場入口')
  await expect(pinned.getByRole('option')).toHaveAccessibleName(named)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('named-pin-studio.png'), animations: 'disabled' })
  await pinned.getByRole('combobox').press('Enter')
  await expectDestination(page, 'morning-signup')

  await button(trail, '已固定的元件').press('Enter')
  await button(pinned, '命名固定元件').press('Enter')
  await query.fill('早場入口')
  await query.press('Enter')
  await field.fill('')
  await field.press('Enter')
  await expect(naming.getByRole('option')).toHaveCount(0)
  await query.fill('預約體驗')
  await expect(naming.getByRole('option')).toHaveCount(2)
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test('Studio 以圖層鍵盤選單固定，從元件路徑跳回後以畫布選單取消固定', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const trail = page.getByRole('navigation', { name: '元件路徑' })
  const shortcut = button(trail, '已固定的元件')
  await expect(shortcut).toBeHidden()
  const layers = page.getByRole('tree', { name: '圖層' })
  const row = layers.locator('[role=treeitem][data-layer-id="night-signup"]')
  const section = layers.locator('[role=treeitem][data-layer-id="night"]')
  if ((await section.getAttribute('aria-expanded')) === 'false') await section.press('ArrowRight')
  await row.press('Shift+F10')
  const menu = page.getByRole('menu')
  await menu.getByRole('menuitem', { name: '固定目前元件', exact: true }).press('Enter')
  await expect(row).toBeFocused()
  await expect(trail.locator(':scope > [aria-live="polite"]')).toHaveText('已固定「預約體驗」。')
  await visit(page, 'morning-signup')
  await shortcut.press('Enter')
  const picker = dialog(page, '已固定的元件')
  const query = picker.getByRole('combobox', { name: '搜尋已固定的元件' })
  await expect(query).toBeFocused()
  await expect(button(picker, '只看已固定')).toHaveAttribute('aria-pressed', 'true')
  await expect(picker.getByRole('option')).toHaveCount(1)
  await expect(picker.getByRole('option', { selected: true })).toHaveAccessibleName(
    /森林館.*預約體驗/,
  )
  await image(page, info, 'pin-shortcut-desktop')
  await query.press('Enter')
  await expectDestination(page, 'night-signup')
  await expect(shortcut).toBeFocused()
  await shortcut.press('Enter')
  await button(picker, '固定目前元件').press('Enter')
  await expect(picker.getByText('尚無已固定的元件')).toBeVisible()
  await query.press('Escape')
  await expect(button(trail, '最近選取')).toBeFocused()
  await expect(shortcut).toBeHidden()
  const boundsInPage = (await node(page, 'night-signup').boundingBox())!
  await page.mouse.click(
    boundsInPage.x + boundsInPage.width / 2,
    boundsInPage.y + boundsInPage.height / 2,
    { button: 'right' },
  )
  await menu.getByRole('menuitem', { name: '固定目前元件', exact: true }).click()
  await expect(shortcut).toBeVisible()
  await page.mouse.click(
    boundsInPage.x + boundsInPage.width / 2,
    boundsInPage.y + boundsInPage.height / 2,
    { button: 'right' },
  )
  await menu.getByRole('menuitem', { name: '取消固定目前元件', exact: true }).click()
  await expect(shortcut).toBeHidden()
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('以 Shift+Enter 跳到固定元件並沿用目前畫布尺寸', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&selection-pin-scope=workshop-keyboard-size')
  const trail = page.getByRole('navigation', { name: 'Component path' })
  const recent = dialog(page, 'Recent selections')
  const query = recent.getByRole('combobox', { name: 'Search recent selections' })
  const keep = recent.getByRole('checkbox', { name: 'Keep current size' })
  await page.locator('.sigil-viewport-width-trigger').click()
  const width = dialog(page, 'Canvas width').getByRole('spinbutton')
  await width.fill('420')
  await width.press('Enter')
  await visit(page, 'reserve-0')
  await button(trail, 'Recent selections').press('Enter')
  await button(recent, 'Pin current component').press('Enter')
  await button(recent, 'Remember current size').press('Enter')
  await expect(keep).toBeHidden()
  await query.press('Escape')

  const tablet = page.locator('button[data-device="tablet"]')
  await tablet.click()
  await visit(page, 'reserve-1')
  const frame = page.locator('.sigil-canvas-iframe')
  const readWidth = () => frame.evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth)
  const tabletWidth = await readWidth()
  expect(tabletWidth).not.toBe(420)
  await button(trail, 'Recent selections').press('Enter')
  await query.fill('Evening')
  await expect(keep).toBeHidden()
  await query.fill('Morning 420px')
  await expect(keep).not.toBeChecked()
  await expect(query).toHaveAttribute('aria-keyshortcuts', 'Shift+Enter')
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('keep-pin-size-desktop.png'),
      animations: 'disabled',
    })
  await query.press('Shift+Enter')
  await expectDestination(page, 'reserve-0')
  await expect(tablet).toHaveAttribute('aria-pressed', 'true')
  expect(await readWidth()).toBe(tabletWidth)
  expect(errors).toEqual([])
})

test.describe('320px 觸控', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true })

  test('觸控可命名固定元件並提示其他分頁已儲存的變更', async ({ page, context }, info) => {
    const errors = await prepareDemo(page)
    const fixture = '/fixtures/viewport-sdk.html?sections&selection-pin-scope=workshop-labels'
    const openRecent = async (host: Page) => {
      await button(host.locator('.sigil-sdk-footer'), 'Component path').tap()
      await button(dialog(host, 'Component path'), 'Recent selections').tap()
      return dialog(host, 'Recent selections')
    }
    const startNaming = async (host: Page, picker: Locator) => {
      await button(picker, 'Only pinned').tap()
      await button(picker, 'Name pinned components').tap()
      await dialog(host, 'Name pinned components')
        .getByRole('option', { name: /Morning session.*Pinned/ })
        .tap()
      return dialog(host, 'Set bookmark name')
    }
    await page.goto(fixture)
    await visit(page, 'reserve-0', true)
    const picker = await openRecent(page)
    await button(picker, 'Pin current component').tap()
    const firstForm = await startNaming(page, picker)
    await firstForm.getByRole('textbox', { name: 'Bookmark name' }).fill('River Hall CTA')
    for (const control of [button(firstForm, 'Cancel'), button(firstForm, 'Save name')]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = (await control.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    }
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('named-pin-sdk-320.png'),
        animations: 'disabled',
      })

    const other = await context.newPage()
    try {
      const otherErrors = await prepareDemo(other)
      await other.goto(fixture)
      await visit(other, 'reserve-1', true)
      const otherForm = await startNaming(other, await openRecent(other))
      const stale = otherForm.getByRole('textbox', { name: 'Bookmark name' })
      await stale.fill('Stale draft')
      await button(firstForm, 'Save name').tap()
      await button(otherForm, 'Save name').tap()
      await expect(otherForm.getByRole('alert')).toContainText('This bookmark changed.')
      await expect(stale).toHaveValue('Stale draft')
      await expect(node(other, 'reserve-1')).toHaveAttribute('data-sigil-selected', '1')
      await button(otherForm, 'Cancel').tap()
      const naming = dialog(other, 'Name pinned components')
      await expect(naming.getByRole('option')).toHaveAccessibleName(
        /River Hall CTA.*Morning session/,
      )
      await button(naming, 'Done naming pins').tap()
      await dialog(other, 'Recent selections').getByRole('option').tap()
      await expectDestination(other, 'reserve-0')
      expect(otherErrors).toEqual([])
    } finally {
      await other.close()
    }
    expect(errors).toEqual([])
  })

  test('固定元件可記住手機寬度，重新整理後仍可跳回該尺寸', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&selection-pin-scope=workshop-sizes')
    await page.locator('.sigil-viewport-width-trigger').tap()
    const width = dialog(page, 'Canvas width').getByRole('spinbutton')
    await width.fill('420')
    await width.press('Enter')
    const frame = page.locator('.sigil-canvas-iframe')
    const readWidth = () => frame.evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth)
    await expect.poll(readWidth).toBe(420)
    await visit(page, 'reserve-0', true)
    const path = dialog(page, 'Component path')
    const picker = dialog(page, 'Recent selections')
    const openRecent = async () => {
      await button(page.locator('.sigil-sdk-footer'), 'Component path').tap()
      await button(path, 'Recent selections').tap()
    }
    const query = picker.getByRole('combobox', { name: 'Search recent selections' })
    const row = picker.getByRole('option', { name: /Morning session.*Pinned/ })
    const sized = picker.getByRole('option', { name: /Morning session.*Mobile · 420 px.*Pinned/ })
    await openRecent()
    await button(picker, 'Pin current component').tap()
    await button(picker, 'Remember current size').tap()
    await expect(sized).toBeVisible()
    await query.fill('420px')
    await expect(picker.getByRole('option')).toHaveCount(1)
    await image(page, info, 'pinned-size-320')

    await page.reload()
    const tablet = page.locator('button[data-device="tablet"]')
    await tablet.tap()
    const tabletWidth = await readWidth()
    expect(tabletWidth).not.toBe(420)
    await openRecent()
    await expect(sized).toBeVisible()
    const keep = picker.getByRole('checkbox', { name: 'Keep current size' })
    const keepLabel = picker
      .locator('label')
      .filter({ has: page.getByRole('checkbox', { name: 'Keep current size' }) })
    await expect(keepLabel).toBeInViewport({ ratio: 1 })
    expect((await keepLabel.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await keepLabel.tap()
    await expect(keep).toBeChecked()
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('keep-pin-size-sdk-320.png'),
        animations: 'disabled',
      })
    await sized.tap()
    await expectDestination(page, 'reserve-0')
    await expect(tablet).toHaveAttribute('aria-pressed', 'true')
    expect(await readWidth()).toBe(tabletWidth)

    await openRecent()
    await expect(keep).not.toBeChecked()
    await sized.tap()
    await expect.poll(readWidth).toBe(420)
    await expectDestination(page, 'reserve-0')
    await openRecent()
    await button(picker, 'Clear saved size').tap()
    await expect(row).toBeVisible()
    await expect(sized).toHaveCount(0)
    await button(picker, 'Close').tap()
    await button(path, 'Close').tap()
    await tablet.tap()
    await openRecent()
    await row.tap()
    await expect(tablet).toHaveAttribute('aria-pressed', 'true')
    expect(await readWidth()).toBe(tabletWidth)
    expect(errors).toEqual([])
  })

  test('SDK 從元件路徑直接固定、開啟固定清單並跳回該元件', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await visit(page, 'reserve-0', true)
    const trigger = button(page.locator('.sigil-sdk-footer'), 'Component path')
    const path = dialog(page, 'Component path')
    const pin = button(path, 'Pin current component')
    const unpin = button(path, 'Unpin current component')
    const shortcut = button(path, 'Pinned components')
    await trigger.tap()
    await expect(shortcut).toBeHidden()
    await pin.tap()
    await expect(unpin).toBeVisible()
    await expect(shortcut).toBeVisible()
    for (const control of [unpin, shortcut]) {
      const size = await bounds(control)
      expect(size.visible && size.hit).toBe(true)
      expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
      expect(await textContrast(control)).toBeGreaterThanOrEqual(4.5)
    }
    await image(page, info, 'pin-shortcut-320')
    await button(path, 'Close').tap()
    await visit(page, 'reserve-1', true)
    await trigger.tap()
    await shortcut.tap()
    const picker = dialog(page, 'Pinned components')
    await expect(picker.getByRole('combobox', { name: 'Search pinned components' })).toBeFocused()
    await expect(picker.getByRole('option')).toHaveCount(1)
    await expect(picker).toHaveCSS('color-scheme', 'dark')
    expect(
      await textContrast(picker.getByRole('option', { selected: true })),
    ).toBeGreaterThanOrEqual(4.5)
    await button(picker, 'Close').tap()
    await expect(shortcut).toBeFocused()
    await shortcut.tap()
    await picker.getByRole('option', { name: /Morning session.*Pinned/ }).tap()
    await expectDestination(page, 'reserve-0')
    await expect(trigger).toBeFocused()
    await trigger.tap()
    await unpin.tap()
    await expect(shortcut).toBeHidden()
    await expect(pin).toBeVisible()
    await expect(node(page, 'reserve-0')).toHaveAttribute('data-sigil-selected', '1')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('從元件路徑查找早先場次，取消回到原按鈕，再選取午場', async ({ page }, info) => {
    const errors = await openStudio(page, true)
    const trigger = button(page, '元件路徑')
    await trigger.tap()
    const path = dialog(page, '元件路徑')
    const recent = button(path, '最近選取')
    await recent.tap()
    const picker = dialog(page)
    const query = picker.getByRole('combobox', { name: '搜尋最近選取' })
    await expect(query).toBeFocused()
    await expect(page.locator('dialog[open]')).toHaveCount(1)
    await query.fill('海港館')
    await button(picker, '關閉').tap()
    await expect(path).toBeVisible()
    await expect(recent).toBeFocused()
    await expect(node(page, 'night-signup')).toHaveAttribute('data-sigil-selected', '1')
    await recent.tap()
    await query.fill('山城館')
    const match = picker.getByRole('option', { name: /山城館.*預約體驗/ })
    const row = await bounds(match)
    expect(row.visible).toBe(true)
    expect(row.hit).toBe(true)
    expect(row.height).toBeGreaterThanOrEqual(44)
    expect(row.width).toBeGreaterThan(220)
    const search = await bounds(query)
    expect(search.visible).toBe(true)
    expect(search.hit).toBe(true)
    await image(page, info, 'phone-search')
    await match.tap()
    await expect(picker).toBeHidden()
    await expect(path).toBeHidden()
    await expect(trigger).toBeFocused()
    await expectDestination(page, 'midday-signup')
    await image(page, info, 'phone-returned')
    await record(info, 'phone-search', {
      row,
      search,
      target: await bounds(node(page, 'midday-signup')),
    })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('觸控取消固定早場元件後，保留晚場選取並可接續搜尋', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await visit(page, 'reserve-0', true)
    await visit(page, 'reserve-1', true)
    const trigger = button(page.locator('.sigil-sdk-footer'), 'Component path')
    await trigger.tap()
    await button(dialog(page, 'Component path'), 'Recent selections').tap()
    const picker = dialog(page, 'Recent selections')
    const query = picker.getByRole('combobox', { name: 'Search recent selections' })
    await query.fill('Morning Reserve')
    const manager = button(picker, 'Manage pins')
    const current = await bounds(button(picker, 'Pin current component'))
    const size = await bounds(manager)
    expect(current.width).toBeGreaterThanOrEqual((await bounds(query)).width)
    expect(size.hit && size.visible).toBe(true)
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
    await manager.tap()
    const pin = picker.getByRole('option', { name: /Morning session.*Reserve a place · Pin$/ })
    const unpin = picker.getByRole('option', { name: /Morning session.*Reserve a place · Unpin$/ })
    await pin.tap()
    await expect(unpin).toBeVisible()
    await expect(node(page, 'reserve-1')).toHaveAttribute('data-sigil-selected', '1')
    const row = await bounds(unpin)
    expect(row.hit && row.visible).toBe(true)
    expect(row.height).toBeGreaterThanOrEqual(44)
    await image(page, info, 'sdk-320-managing-pins')
    await unpin.tap()
    await expect(pin).toBeVisible()
    await expect(node(page, 'reserve-1')).toHaveAttribute('data-sigil-selected', '1')
    await button(picker, 'Done pinning').tap()
    await expect(query).toHaveValue('Morning Reserve')
    await expect(pin).toHaveCount(0)
    await expect(unpin).toHaveCount(0)
    await expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await picker.getByRole('option', { name: /Morning session.*Reserve a place$/ }).tap()
    await expect(trigger).toBeFocused()
    await expectDestination(page, 'reserve-0')
    expect(errors).toEqual([])
  })

  test('固定場次元件後可跨過最近清單上限跳回，再以鍵盤取消固定', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const fixture = '/fixtures/viewport-sdk.html?sections'
    await page.goto(fixture)
    await visit(page, 'reserve-0', true)
    const trigger = button(page.locator('.sigil-sdk-footer'), 'Component path')
    const path = dialog(page, 'Component path')
    const picker = dialog(page, 'Recent selections')
    const pin = button(picker, 'Pin current component')
    const query = picker.getByRole('combobox', { name: 'Search recent selections' })
    const pinned = picker.getByRole('option', { name: /Morning session.*Reserve a place.*Pinned/ })
    async function openRecent() {
      await trigger.tap()
      await button(path, 'Recent selections').tap()
      await expect(query).toBeFocused()
    }
    await openRecent()
    await expect(pin).toHaveAccessibleDescription(/Morning session.*Reserve a place/)
    await expect(pin).toHaveAttribute('aria-pressed', 'false')
    const control = await bounds(pin)
    expect(control.hit && control.visible).toBe(true)
    expect(control.height).toBeGreaterThanOrEqual(44)
    await pin.tap()
    await expect(pin).toHaveAttribute('aria-pressed', 'true')
    await expect(pinned).toBeVisible()
    await button(picker, 'Close').tap()
    await button(path, 'Close').tap()
    const untouched = await page.evaluate(
      () => !(window as unknown as { __sigil: SigilEditor }).__sigil.engine.canUndo(),
    )
    expect(untouched).toBe(true)

    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.batch(() => {
        for (let index = 0; index < 22; index++) {
          const id = 'agenda-item-' + index
          engine.insert(engine.getTree().id, { id, type: 'text', content: 'Agenda ' + index })
          engine.select(id)
        }
      })
    })
    await visit(page, 'reserve-1', true)
    await openRecent()
    await expect(pin).toHaveAccessibleDescription(/Evening session.*Reserve a place/)
    const rows = picker.getByRole('option')
    await expect(rows).toHaveCount(21)
    await expect(rows.first()).toHaveText(/Reserve a place.*Pinned/)
    await query.fill('Morning Reserve')
    await expect(rows).toHaveCount(1)
    await expect(pinned).toBeVisible()
    await image(page, info, 'sdk-320-pinned')
    await query.press('Enter')
    await expect(picker).toBeHidden()
    await expect(trigger).toBeFocused()
    await expectDestination(page, 'reserve-0')
    await openRecent()
    await expect(pin).toHaveAttribute('aria-pressed', 'true')
    await query.press('Tab')
    await expect(pin).toBeFocused()
    await pin.press('Space')
    await expect(pin).toBeFocused()
    await expect(pin).toHaveAttribute('aria-pressed', 'false')
    await expect(pinned).toHaveCount(0)
    await expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

    await pin.press('Space')
    await expect(pinned).toBeVisible()
    await page.reload()
    await visit(page, 'reserve-0', true)
    await openRecent()
    await expect(pin).toHaveAttribute('aria-pressed', 'false')
    await expect(pinned).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('不同分頁可各自固定場次，已開啟的固定篩選會同步更新', async ({ page, context }, info) => {
    const errors = await prepareDemo(page)
    const fixture = '/fixtures/viewport-sdk.html?sections&selection-pin-scope=workshop-timetable'
    const openRecent = async (host: Page) => {
      await button(host.locator('.sigil-sdk-footer'), 'Component path').tap()
      await button(dialog(host, 'Component path'), 'Recent selections').tap()
      return dialog(host, 'Recent selections')
    }
    const morning = (picker: Locator) =>
      picker.getByRole('option', { name: /Morning session.*Pinned/ })
    const evening = (picker: Locator) =>
      picker.getByRole('option', { name: /Evening session.*Pinned/ })
    await page.goto(fixture)
    await visit(page, 'reserve-0', true)
    const picker = await openRecent(page)
    await button(picker, 'Pin current component').tap()
    await button(picker, 'Only pinned').tap()
    await expect(morning(picker)).toBeVisible()

    const other = await context.newPage()
    try {
      const otherErrors = await prepareDemo(other)
      await other.goto(fixture)
      await other.locator('button[data-device="mobile"]').tap()
      await visit(other, 'reserve-1', true)
      const otherPicker = await openRecent(other)
      await expect(morning(otherPicker)).toBeVisible()
      const pin = button(otherPicker, 'Pin current component')
      await pin.tap()
      await expect(evening(picker)).toBeVisible()
      await button(otherPicker, 'Remember current size').tap()
      await expect(evening(picker)).toHaveAccessibleName(/Mobile · Default width.*Pinned$/)
      await expect(picker.getByRole('option')).toHaveCount(2)
      await expect(node(page, 'reserve-0')).toHaveAttribute('data-sigil-selected', '1')
      await button(picker, 'Arrange pins').tap()
      const order = picker.getByRole('listbox')
      await expect(order).toBeFocused()
      await morning(picker).tap()
      const up = button(picker, 'Move up')
      await expect(up).toBeEnabled()
      for (const control of [up, button(picker, 'Move down'), button(picker, 'Done arranging')]) {
        await expect(control).toBeInViewport({ ratio: 1 })
        const rect = (await control.boundingBox())!
        expect(Math.min(rect.height, rect.width)).toBeGreaterThanOrEqual(44)
      }
      await up.tap()
      await expect(order.getByRole('option').first()).toHaveAccessibleName(/Morning session/)
      await expect(otherPicker.getByRole('option').first()).toHaveAccessibleName(/Morning session/)
      await image(page, info, 'pin-order-sdk-320')
      await button(picker, 'Done arranging').tap()
      await image(page, info, 'stored-pins-sdk')
      await pin.tap()
      await expect(evening(picker)).toHaveCount(0)
      await expect(morning(picker)).toBeVisible()
      expect(otherErrors).toEqual([])
    } finally {
      await other.close()
    }
    await page.reload()
    const restored = await openRecent(page)
    await expect(morning(restored)).toBeVisible()
    await expect(restored.getByRole('option')).toHaveCount(1)
    await morning(restored).tap()
    await expectDestination(page, 'reserve-0')
    expect(errors).toEqual([])
  })
})

test('英文 SDK 以場次分辨扁平文件中的同名預約按鈕，定位後仍可返回原連結', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&named-link')
  await visit(page, 'session-0')
  await visit(page, 'reserve-0')
  await visit(page, 'reserve-1')
  await visit(page, 'back')
  const command = button(page, 'Search commands')
  await command.press('Enter')
  const palette = dialog(page, 'Command palette')
  await palette.getByRole('combobox').fill('Recent selections')
  const action = palette.getByRole('option', { name: /Recent selections/i })
  await expect(action).toHaveCount(1)
  await palette.getByRole('combobox').press('Enter')
  const picker = dialog(page, 'Recent selections')
  const query = picker.getByRole('combobox', { name: 'Search recent selections' })
  await expect(query).toBeFocused()
  await query.fill('Reserve a place')
  const rows = picker.getByRole('option')
  await expect(rows).toHaveCount(2)
  const morning = picker.getByRole('option', {
    name: /(?=.*Morning session)(?=.*Reserve a place)/i,
  })
  const evening = picker.getByRole('option', {
    name: /(?=.*Evening session)(?=.*Reserve a place)/i,
  })
  await expect(morning).toHaveCount(1)
  await expect(evening).toHaveCount(1)
  await expect(morning).toContainText('Morning session')
  await expect(evening).toContainText('Evening session')
  const names = await rows.allTextContents()
  await image(page, info, 'sdk-command')
  await query.fill('Morning Reserve')
  await expect(rows).toHaveCount(1)
  await expect(morning).toBeVisible()
  await query.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(picker).toBeHidden()
  await expectDestination(page, 'reserve-0')
  await expect(command).toBeFocused()
  const destination = await bounds(node(page, 'reserve-0'))
  await button(
    page.getByRole('navigation', { name: 'Component path' }),
    'Previous selection',
  ).press('Enter')
  await expectDestination(page, 'back')
  await record(info, 'sdk-choices', {
    names,
    destination,
    returned: await bounds(node(page, 'back')),
  })
  expect(errors).toEqual([])
})

test('宿主改名與刪除場次時，已開啟的查詢會更新並保留現在的場次', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/')
  await page.evaluate((doc) => localStorage.setItem('sigil-demo', JSON.stringify(doc)), draft)
  await button(page, '讀 localStorage').click()
  for (const [id] of sessions) await visit(page, id + '-signup')
  await button(page.getByRole('navigation', { name: '元件路徑' }), '最近選取').click()
  const picker = dialog(page)
  const query = picker.getByRole('combobox', { name: '搜尋最近選取' })
  const options = picker.getByRole('option')
  await query.fill('山城館')
  await expect(options).toHaveCount(1)
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilApp }).__sigil.engine.update('midday', {
      name: '小島館 · 午場藍染',
    }),
  )
  await expect(options).toHaveAccessibleName(/小島館.*山城館.*預約體驗/)
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilApp }).__sigil.engine.update('midday-title', {
      content: '小島館 · 午場藍染',
    }),
  )
  await expect(options).toHaveCount(0)
  await expect(picker.getByText('找不到符合的元件', { exact: true })).toBeVisible()
  await query.fill('小島館')
  await expect(options).toHaveAccessibleName(/小島館.*預約體驗/)
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilApp }).__sigil.engine.remove('midday'),
  )
  await expect(options).toHaveCount(0)
  await expect(query).toBeFocused()
  await expect(node(page, 'night-signup')).toHaveAttribute('data-sigil-selected', '1')
  await query.fill('河岸館')
  await options.click()
  await expectDestination(page, 'morning-signup')
  expect(errors).toEqual([])
})
