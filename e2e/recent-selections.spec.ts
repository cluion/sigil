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
  await item.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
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

test.describe('320px 觸控', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true })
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
