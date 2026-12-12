import { readFile } from 'node:fs/promises'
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
const bookmarkOptions = (owner: Locator) => owner.getByRole('listbox').getByRole('option')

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

test('以鍵盤編輯固定書籤，重新開啟後可依備註跳轉或清除內容', async ({ page }, info) => {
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
  const pinnedQuery = pinned.getByRole('combobox', { name: '搜尋已固定的元件' })
  const naming = dialog(page, '編輯固定書籤')
  const form = dialog(page, '編輯書籤')
  const field = form.getByRole('textbox', { name: '書籤名稱' })
  const note = form.getByRole('textbox', { name: '書籤備註' })
  const firstLine = '檢查其他場次的報名資訊。'.repeat(9)
  const keyword = '確認無障礙動線'
  await button(trail, '已固定的元件').press('Enter')
  await button(pinned, '編輯固定書籤').press('Enter')
  const query = naming.getByRole('combobox', { name: '搜尋已固定的元件' })
  await query.fill('河岸館')
  await query.press('Enter')
  await expect(field).toBeFocused()
  await field.fill('取消的名稱')
  await note.fill('取消的備註')
  await note.press('Escape')
  await expect(query).toHaveValue('河岸館')
  await query.press('Enter')
  await expect(field).toHaveValue('')
  await expect(note).toHaveValue('')
  await field.fill('早場入口')
  await note.fill(firstLine)
  await note.press('End')
  await note.press('Enter')
  await page.keyboard.insertText(keyword)
  await expect(note).toHaveValue(`${firstLine}\n${keyword}`)
  await note.press('ControlOrMeta+Enter')
  await expect(query).toBeFocused()
  await expect(query).toHaveValue('河岸館')
  const named = /^早場入口.*河岸館.*預約體驗/
  await expect(bookmarkOptions(naming)).toHaveAccessibleName(named)
  await expect(node(page, 'night-signup')).toHaveAttribute('data-sigil-selected', '1')
  await button(naming, '完成編輯').press('Enter')

  await page.reload()
  await button(trail, '已固定的元件').press('Enter')
  await pinnedQuery.fill('早場入口')
  await expect(bookmarkOptions(pinned)).toHaveAccessibleName(named)
  await pinnedQuery.fill(keyword)
  await expect(bookmarkOptions(pinned)).toHaveCount(1)
  await expect(bookmarkOptions(pinned).locator('mark')).toHaveText(keyword)
  await expect(bookmarkOptions(pinned)).toHaveAccessibleDescription(new RegExp(keyword))
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('named-pin-studio.png'), animations: 'disabled' })
  await pinnedQuery.press('Enter')
  await expectDestination(page, 'morning-signup')

  await visit(page, 'night-signup')
  await button(page, '搜尋指令').press('Enter')
  const commandPalette = dialog(page, '指令面板')
  const commandQuery = commandPalette.getByRole('combobox', { name: '搜尋指令' })
  await commandQuery.fill(keyword)
  await expect(commandPalette.getByRole('option', { name: '早場入口', exact: true })).toBeVisible()
  await commandQuery.press('Enter')
  await expectDestination(page, 'morning-signup')

  await button(page, '匯出').press('Enter')
  const exporter = dialog(page, '匯出 HTML')
  const pending = page.waitForEvent('download')
  await button(exporter, '下載 .html').press('Enter')
  const html = await readFile(await (await pending).path(), 'utf8')
  expect(html).toContain('地方工藝散步')
  expect(html).not.toContain(keyword)
  await button(exporter, '下載 .html').press('Escape')
  await expect(exporter).toBeHidden()

  await button(trail, '已固定的元件').press('Enter')
  await button(pinned, '編輯固定書籤').press('Enter')
  await query.fill('早場入口')
  await query.press('Enter')
  await field.fill('')
  await field.press('Enter')
  await expect(bookmarkOptions(naming)).toHaveCount(0)
  await query.fill(keyword)
  await query.press('Enter')
  await expect(note).toHaveValue(`${firstLine}\n${keyword}`)
  await note.fill('')
  await note.press('ControlOrMeta+Enter')
  await expect(bookmarkOptions(naming)).toHaveCount(0)
  await query.fill('預約體驗')
  await expect(bookmarkOptions(naming)).toHaveCount(2)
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

for (const touch of [false, true]) {
  test.describe(touch ? '320px 書籤校稿' : '鍵盤書籤校稿', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 640 : 900 },
      hasTouch: touch,
    })

    test('指令面板可搜尋及預覽書籤位置並選擇畫布尺寸', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        '/fixtures/viewport-sdk.html?sections&selection-pin-scope=command-bookmarks',
        {
          waitUntil: 'domcontentloaded',
        },
      )
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const path = dialog(page, 'Component path')
      const desktopPath = page.getByRole('navigation', { name: 'Component path' })
      const recent = dialog(page, 'Recent selections')
      const pinned = dialog(page, 'Pinned components')
      const editing = dialog(page, 'Edit pinned bookmarks')
      const form = dialog(page, 'Edit bookmark')
      const palette = dialog(page, 'Command palette')
      await use(page.locator('.sigil-viewport-width-trigger'))
      const width = dialog(page, 'Canvas width').getByRole('spinbutton')
      await width.fill('420')
      await width.press('Enter')
      await visit(page, 'reserve-0', touch)
      if (touch) {
        await use(button(page.locator('.sigil-sdk-footer'), 'Component path'))
        await use(button(path, 'Pin current component'))
        await use(button(path, 'Pinned components'))
      } else {
        await use(button(desktopPath, 'Recent selections'))
        await use(button(recent, 'Pin current component'))
        await use(button(recent, 'Close'))
        await use(button(desktopPath, 'Pinned components'))
      }
      await use(button(pinned, 'Remember current size'))
      await use(button(pinned, 'Edit pinned bookmarks'))
      if (touch) await bookmarkOptions(editing).tap()
      else await editing.getByRole('combobox', { name: 'Search pinned components' }).press('Enter')
      await form.getByRole('textbox', { name: 'Bookmark name' }).fill('Morning sign-up bookmark')
      await form
        .getByRole('textbox', { name: 'Bookmark tags' })
        .fill('Registration workflow, Mobile')
      await form.getByRole('textbox', { name: 'Bookmark note' }).fill('Verify the north entrance.')
      await use(button(form, 'Save bookmark'))
      await use(button(editing, 'Done editing bookmarks'))
      await use(button(pinned, 'Close'))
      if (touch && (await path.isVisible())) await use(button(path, 'Close'))

      await use(button(page, 'Tablet'))
      await visit(page, 'reserve-1', touch)
      const frame = page.locator('.sigil-canvas-iframe')
      const readWidth = () =>
        frame.evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth)
      const readScroll = () => frame.evaluate((el: HTMLIFrameElement) => el.contentWindow!.scrollY)
      const currentWidth = await readWidth()
      const initialScroll = await readScroll()
      expect(currentWidth).not.toBe(420)
      await use(button(page, 'Search commands'))
      const global = palette.getByRole('combobox', { name: 'Search commands', exact: true })
      const hit = palette.getByRole('option', { name: 'Morning sign-up bookmark', exact: true })
      await expect(hit).toHaveCount(0)
      await global.fill('registration north')
      await expect(hit).toBeVisible()
      await expect(hit).toHaveAccessibleDescription(/Bookmark.*420 px.*Morning session/)
      await use(button(palette, 'Component bookmarks'))
      const query = palette.getByRole('combobox', { name: 'Search component bookmarks' })
      await expect(query).toHaveValue('registration north')
      await query.fill('420px')
      await expect(hit).toBeVisible()
      await query.fill('')
      await expect(palette.getByRole('listbox').getByRole('option')).toHaveCount(1)
      await query.fill('registration')
      const target = node(page, 'reserve-0')
      const preview = dialog(page, 'Morning sign-up bookmark')
      if (touch) {
        await use(button(palette, 'Preview location'))
        await hit.tap()
      } else await query.press('Alt+Enter')
      await expect(preview.getByText('Previewing at the current canvas size.')).toBeVisible()
      await expect(preview.getByText('Verify the north entrance.')).toBeVisible()
      await expect(target).toHaveAttribute('data-sigil-layer-preview', '')
      await expect(node(page, 'reserve-1')).toHaveAttribute('data-sigil-selected', '1')
      expect(await readWidth()).toBe(currentWidth)
      if (info.project.name === 'chromium' && touch)
        await page.screenshot({
          path: info.outputPath('palette-bookmark-preview.png'),
          animations: 'disabled',
        })
      if (touch) await use(button(preview, 'Back to results'))
      else await page.keyboard.press('Escape')
      await expect(query).toBeFocused()
      await expect(query).toHaveValue('registration')
      await expect(target).not.toHaveAttribute('data-sigil-layer-preview')
      await expect.poll(readScroll).toBe(initialScroll)
      if (touch) {
        await hit.tap()
        await use(button(preview, 'Keep current size'))
      } else await query.press('Shift+Enter')
      await expect(palette).toBeHidden()
      await expectDestination(page, 'reserve-0')
      await expect.poll(readWidth).toBe(currentWidth)

      await visit(page, 'reserve-1', touch)
      await use(button(page, 'Search commands'))
      await global.fill('Morning sign-up bookmark')
      if (touch) {
        await use(button(palette, 'Preview location'))
        await hit.tap()
      } else await global.press('Alt+Enter')
      await use(button(preview, 'Use bookmark size'))
      await expect(palette).toBeHidden()
      await expectDestination(page, 'reserve-0')
      await expect.poll(readWidth).toBe(420)

      await use(button(page, 'Search commands'))
      await global.fill('registration north')
      await use(button(palette, 'Component bookmarks'))
      const reviewFilter = palette.getByRole('combobox', { name: 'Review status' })
      await reviewFilter.selectOption('pending')
      await expect(hit).toHaveAccessibleDescription(/Pending review/)
      if (info.project.name === 'chromium' && touch)
        await page.screenshot({ path: info.outputPath('palette-review-filter.png') })
      await use(button(palette, 'Start canvas review'))
      await expect(palette).toBeHidden()
      const bar = page.getByRole('region', { name: 'Bookmark review' })
      await expect(bar).toContainText('Verify the north entrance.')
      const complete = button(bar, 'Complete this review')
      await expect(complete).toBeFocused()
      await use(complete)
      await expect(bar).toContainText('1 of 1 complete')
      await use(button(bar, 'Back to review list'))
      await expect(query).toHaveValue('registration north')
      await expect(reviewFilter).toHaveValue('pending')
      await expect(hit).toHaveCount(0)
      await expect(button(palette, 'Start canvas review')).toBeDisabled()
      await query.fill('')
      await expect(palette.getByRole('status')).toHaveText('No matching component bookmarks.')
      await reviewFilter.selectOption('completed')
      await expect(hit).toHaveAccessibleDescription(/Completed/)
      expect(errors).toEqual([])
    })

    test('畫布校稿沿用標籤篩選並逐項完成書籤', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&selection-pin-scope=canvas-review', {
        waitUntil: 'domcontentloaded',
      })
      const use = async (control: Locator) => {
        await expect(control).toBeEnabled()
        return touch ? control.tap() : control.press('Enter')
      }
      const path = dialog(page, 'Component path')
      const desktopPath = page.getByRole('navigation', { name: 'Component path' })
      const picker = dialog(page, 'Pinned components')
      const editing = dialog(page, 'Edit pinned bookmarks')
      const form = dialog(page, 'Edit bookmark')
      const bar = page.getByRole('region', { name: 'Bookmark review' })
      const query = picker.getByRole('combobox', { name: 'Search pinned components' })
      const status = picker.getByRole('combobox', { name: 'Review status' })
      const tag = picker.getByRole('combobox', { name: 'Bookmark tag', exact: true })
      const openPath = () => use(button(page.locator('.sigil-sdk-footer'), 'Component path'))
      async function openPinned() {
        if (touch) await openPath()
        await use(button(touch ? path : desktopPath, 'Pinned components'))
      }
      const select = (id: string) =>
        page.evaluate((id) => {
          ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.select(id)
        }, id)
      const readDocument = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const before = await readDocument()
      const bookmarks = [
        {
          id: 'reserve-0',
          name: 'Morning access',
          note: 'Confirm the north entrance.',
          tags: 'Accessibility，Mobile',
        },
        {
          id: 'reserve-1',
          name: 'Evening access',
          note: 'Confirm the south entrance.',
          tags: 'accessibility',
        },
        {
          id: 'session-1',
          name: 'Heading wording',
          note: 'Check the session title and access.',
          tags: 'Content',
        },
      ]
      for (const { id } of bookmarks) {
        await select(id)
        if (touch) {
          await openPath()
          await use(button(path, 'Pin current component'))
          await use(button(path, 'Close'))
        } else {
          await use(button(desktopPath, 'Recent selections'))
          const recent = dialog(page, 'Recent selections')
          await use(button(recent, 'Pin current component'))
          await use(button(recent, 'Close'))
        }
      }
      await openPinned()
      await use(button(picker, 'Edit pinned bookmarks'))
      for (const { id, name, note, tags } of bookmarks) {
        const option = editing.locator(`[data-component-id="${id}"]`)
        if (touch) await option.tap()
        else await option.click()
        await form.getByRole('textbox', { name: 'Bookmark name' }).fill(name)
        await form.getByRole('textbox', { name: 'Bookmark note' }).fill(note)
        const tagField = form.getByRole('textbox', { name: 'Bookmark tags' })
        if (id === 'reserve-0') {
          await tagField.fill('x'.repeat(33))
          await use(button(form, 'Save bookmark'))
          await expect(tagField).toHaveAttribute('aria-invalid', 'true')
        }
        await tagField.fill(tags)
        await use(button(form, 'Save bookmark'))
      }
      await use(button(editing, 'Done editing bookmarks'))
      await status.selectOption('pending')
      await query.fill('access')
      await expect(bookmarkOptions(picker)).toHaveCount(3)
      await expect(tag.locator('option[value="accessibility"]')).toHaveText(/accessibility \(2\)/i)
      await tag.selectOption('accessibility')
      await expect(bookmarkOptions(picker)).toHaveCount(2)
      await expect(bookmarkOptions(picker).last()).toHaveAccessibleDescription(/Mobile/)
      if (info.project.name === 'chromium' && touch)
        await page.screenshot({
          path: info.outputPath('bookmark-tag-filter.png'),
          animations: 'disabled',
        })
      const first = bookmarks[1]!
      const second = bookmarks[0]!
      const earlier = button(bar, 'Previous review bookmark')
      const later = button(bar, 'Next review bookmark')
      const completeNext = button(bar, 'Complete and go to next')
      await use(button(picker, 'Start canvas review'))
      await expect(picker).toBeHidden()
      await expect(bar).toContainText('0 of 2 complete')
      await expect(bar).toContainText(first.note)
      await expect(completeNext).toBeFocused()
      await expectDestination(page, first.id)
      expect(await bar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      if (touch) expect((await completeNext.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('canvas-bookmark-review.png'),
          animations: 'disabled',
        })

      await use(later)
      await expect(bar).toContainText(second.note)
      await use(earlier)
      await expect(bar).toContainText(first.note)
      await select('session-1')
      await expect(completeNext).toBeHidden()
      await use(button(bar, 'Return to this bookmark'))
      await expectDestination(page, first.id)
      await use(completeNext)
      await expect(bar).toContainText('1 of 2 complete')
      await expect(bar).toContainText(second.note)
      await expectDestination(page, second.id)
      await use(button(bar, 'Back to review list'))
      await expect(query).toHaveValue('access')
      await expect(status).toHaveValue('pending')
      await expect(tag).toHaveValue('accessibility')
      await expect(bookmarkOptions(picker)).toHaveCount(1)
      await use(button(picker, 'Close'))
      await use(button(bar, 'Complete this review'))
      await expect(bar).toContainText('2 of 2 complete')
      await expect(button(bar, 'Review complete')).toBeDisabled()
      await use(earlier)
      await expect(bar).toContainText(first.note)
      await use(button(bar, 'End review'))
      await expect(bar).toBeHidden()
      expect(await readDocument()).toEqual(before)

      await page.reload({ waitUntil: 'domcontentloaded' })
      await openPinned()
      await status.selectOption('completed')
      await expect(bookmarkOptions(picker)).toHaveCount(2)
      await query.fill('Mobile')
      await expect(bookmarkOptions(picker)).toHaveCount(1)
      await expect(bookmarkOptions(picker).first()).toHaveAccessibleName(/Morning access/)
      await query.fill('')
      await status.selectOption('pending')
      await expect(bookmarkOptions(picker)).toHaveCount(1)
      await expect(bookmarkOptions(picker).first()).toHaveAccessibleName(/Heading wording/)
      expect(errors).toEqual([])
    })

    test('校稿清單可接續搜尋、完成目前項目並重新開啟', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&selection-pin-scope=workshop-review')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const path = dialog(page, 'Component path')
      const picker = dialog(page, 'Pinned components')
      const editing = dialog(page, 'Edit pinned bookmarks')
      const form = dialog(page, 'Edit bookmark')
      const desktopPath = page.getByRole('navigation', { name: 'Component path' })
      const openPath = () => use(button(page.locator('.sigil-sdk-footer'), 'Component path'))
      async function openPinned() {
        if (touch) await openPath()
        await use(button(touch ? path : desktopPath, 'Pinned components'))
      }
      const search = (owner: Locator) =>
        owner.getByRole('combobox', { name: 'Search pinned components' })
      const status = (owner: Locator) => owner.getByRole('combobox', { name: 'Review status' })
      const option = (owner: Locator, name: RegExp) => owner.getByRole('option', { name })

      for (const id of ['reserve-0', 'reserve-1']) {
        await visit(page, id, touch)
        if (touch) {
          await openPath()
          await use(button(path, 'Pin current component'))
          await use(button(path, 'Close'))
        } else {
          await use(button(desktopPath, 'Recent selections'))
          const recent = dialog(page, 'Recent selections')
          await use(button(recent, 'Pin current component'))
          await use(button(recent, 'Close'))
        }
      }

      await openPinned()
      await expect(status(picker)).toBeHidden()
      await use(button(picker, 'Edit pinned bookmarks'))
      for (const [session, note] of [
        ['Morning session', 'Check access at the north entrance'],
        ['Evening session', 'Check access at the south entrance'],
      ] as const) {
        await search(editing).fill(session)
        if (touch) await option(editing, new RegExp(session)).tap()
        else await search(editing).press('Enter')
        await form.getByRole('textbox', { name: 'Bookmark note' }).fill(note)
        await use(button(form, 'Save bookmark'))
      }
      await use(button(editing, 'Done editing bookmarks'))
      await status(picker).selectOption('pending')
      await search(picker).fill('access north')
      await expect(option(picker, /Morning session.*Pending review/)).toHaveCount(1)
      await expect(
        status(picker).getByRole('option', { name: 'Pending review (1)' }),
      ).toBeAttached()
      if (touch) await option(picker, /Morning session.*Pending review/).tap()
      else await search(picker).press('Enter')
      await expectDestination(page, 'reserve-0')

      await openPinned()
      await expect(search(picker)).toHaveValue('access north')
      await expect(status(picker)).toHaveValue('pending')
      await use(button(picker, 'Complete current review'))
      await expect(picker.getByRole('listbox').getByRole('option')).toHaveCount(0)
      await expect(picker.getByText('No pending reviews match.', { exact: true })).toBeVisible()
      await expect(search(picker)).toHaveValue('access north')
      await status(picker).selectOption('completed')
      await expect(option(picker, /Morning session.*Completed/)).toBeInViewport({ ratio: 1 })
      expect(await picker.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('completed-bookmark-review-320.png'),
          animations: 'disabled',
        })

      await page.reload()
      await visit(page, 'reserve-0', touch)
      await openPinned()
      await status(picker).selectOption('completed')
      await expect(option(picker, /Morning session.*Completed/)).toHaveAccessibleDescription(
        /north entrance/,
      )
      await use(button(picker, 'Reopen current review'))
      await expect(picker.getByText('No completed reviews match.', { exact: true })).toBeVisible()
      await status(picker).selectOption('pending')
      await expect(picker.getByRole('listbox').getByRole('option')).toHaveCount(2)
      await use(button(picker, 'Edit pinned bookmarks'))
      await search(editing).fill('Evening session')
      if (touch) await option(editing, /Evening session.*Pending review/).tap()
      else await search(editing).press('Enter')
      await form.getByRole('checkbox', { name: 'Mark review complete' }).check()
      await use(button(form, 'Save bookmark'))
      await status(editing).selectOption('completed')
      await expect(option(editing, /Evening session.*Completed/)).toHaveCount(1)
      await expect(node(page, 'reserve-0')).toHaveAttribute('data-sigil-selected', '1')
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.canUndo(),
        ),
      ).toBe(false)
      expect(errors).toEqual([])
    })
  })
}

test('Studio 可從指令面板開始校稿並在預覽後接續', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    draft,
  )
  await page.goto('/activity/', { waitUntil: 'domcontentloaded' })
  await visit(page, 'morning-signup')
  const trail = page.getByRole('navigation', { name: '元件路徑' })
  const pinned = dialog(page, '已固定的元件')
  const naming = dialog(page, '編輯固定書籤')
  const bar = page.getByRole('region', { name: '書籤校稿' })
  await button(trail, '最近選取').press('Enter')
  await button(dialog(page), '固定目前元件').press('Enter')
  await dialog(page).getByRole('combobox').press('Escape')
  await button(trail, '已固定的元件').press('Enter')
  await button(pinned, '編輯固定書籤').press('Enter')
  await naming.getByRole('combobox', { name: '搜尋已固定的元件' }).press('Enter')
  const note = dialog(page, '編輯書籤').getByRole('textbox', { name: '書籤備註' })
  await note.fill('確認無障礙動線')
  await note.press('ControlOrMeta+Enter')
  await button(naming, '完成編輯').press('Enter')
  await pinned.getByRole('combobox', { name: '搜尋已固定的元件' }).press('Escape')
  await button(page, '搜尋指令').press('Enter')
  const palette = dialog(page, '指令面板')
  await button(palette, '元件書籤').press('Enter')
  const query = palette.getByRole('combobox', { name: '搜尋元件書籤' })
  await query.fill('無障礙')
  const status = palette.getByRole('combobox', { name: '校稿狀態' })
  await status.selectOption('pending')
  await button(palette, '開始畫布校稿').press('Enter')
  await expect(bar).toContainText('確認無障礙動線')
  await button(page, '預覽').press('Enter')
  await expect(bar).toBeHidden()
  await button(page, '編輯').press('Enter')
  await expect(bar).toContainText('確認無障礙動線')
  await button(bar, '完成此項').press('Enter')
  await expect(bar).toContainText('已完成 1 / 1')
  await expect(button(bar, '此項已完成')).toBeDisabled()
  await button(bar, '返回校稿清單').press('Enter')
  await expect(query).toHaveValue('無障礙')
  await expect(status).toHaveValue('pending')
  await expect(palette.getByRole('listbox').getByRole('option')).toHaveCount(0)
  await query.press('Escape')
  await button(bar, '結束校稿').press('Enter')
  await expect(bar).toBeHidden()
  expect(errors).toEqual([])
})

test.describe('320px 觸控', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true })

  test('觸控可編輯書籤備註並保留其他分頁更新時的備註草稿', async ({ page, context }, info) => {
    const errors = await prepareDemo(page)
    const fixture = '/fixtures/viewport-sdk.html?sections&selection-pin-scope=workshop-labels'
    const openRecent = async (host: Page) => {
      await button(host.locator('.sigil-sdk-footer'), 'Component path').tap()
      await button(dialog(host, 'Component path'), 'Recent selections').tap()
      return dialog(host, 'Recent selections')
    }
    const startEditing = async (host: Page, picker: Locator) => {
      await button(picker, 'Only pinned').tap()
      await button(picker, 'Edit pinned bookmarks').tap()
      await dialog(host, 'Edit pinned bookmarks')
        .getByRole('option', { name: /Morning session.*Pinned/ })
        .tap()
      return dialog(host, 'Edit bookmark')
    }
    await page.goto(fixture)
    await visit(page, 'reserve-0', true)
    const picker = await openRecent(page)
    await button(picker, 'Pin current component').tap()
    const firstForm = await startEditing(page, picker)
    await firstForm.getByRole('textbox', { name: 'Bookmark name' }).fill('River Hall CTA')
    await firstForm
      .getByRole('textbox', { name: 'Bookmark note' })
      .fill('Check wheelchair access\nConfirm the reservation date')
    await firstForm.getByRole('textbox', { name: 'Bookmark tags' }).fill('Accessibility, Venue')
    for (const control of [button(firstForm, 'Cancel'), button(firstForm, 'Save bookmark')]) {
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
      const otherForm = await startEditing(other, await openRecent(other))
      const stale = otherForm.getByRole('textbox', { name: 'Bookmark note' })
      await stale.fill('Stale draft')
      await button(firstForm, 'Save bookmark').tap()
      await button(otherForm, 'Save bookmark').tap()
      await expect(otherForm.getByRole('alert')).toContainText('This bookmark changed.')
      await expect(stale).toHaveValue('Stale draft')
      await expect(node(other, 'reserve-1')).toHaveAttribute('data-sigil-selected', '1')
      await button(otherForm, 'Cancel').tap()
      const naming = dialog(other, 'Edit pinned bookmarks')
      await expect(bookmarkOptions(naming)).toHaveAccessibleName(/River Hall CTA.*Morning session/)
      await expect(bookmarkOptions(naming)).toHaveAccessibleDescription(/Accessibility.*Venue/)
      await button(naming, 'Done editing bookmarks').tap()
      const recent = dialog(other, 'Recent selections')
      const otherSearch = recent.getByRole('combobox', { name: 'Search recent selections' })
      await otherSearch.fill('reservation date')
      await expect(bookmarkOptions(recent).locator('mark')).toHaveText(['reservation', 'date'])

      const otherStatus = recent.getByRole('combobox', { name: 'Review status' })
      const otherTag = recent.getByRole('combobox', { name: 'Bookmark tag', exact: true })
      await otherTag.selectOption('venue')
      await otherStatus.selectOption('pending')
      await expect(bookmarkOptions(recent)).toHaveAccessibleName(/Pending review/)
      await button(dialog(page, 'Edit pinned bookmarks'), 'Done editing bookmarks').tap()
      const firstRecent = dialog(page, 'Recent selections')
      await firstRecent.getByRole('combobox', { name: 'Review status' }).selectOption('pending')
      await button(firstRecent, 'Complete current review').tap()
      await expect(bookmarkOptions(recent)).toHaveCount(0)
      await expect(otherSearch).toHaveValue('reservation date')
      await expect(otherTag).toHaveValue('venue')
      await otherStatus.selectOption('completed')
      await expect(bookmarkOptions(recent)).toHaveAccessibleName(/River Hall CTA.*Completed/)
      await bookmarkOptions(recent).tap()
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
