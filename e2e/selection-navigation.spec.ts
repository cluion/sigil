import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const card = (id: string, title: string, detail: string): ComponentNode => ({
  id,
  type: 'section',
  tagName: 'article',
  name: title,
  attributes: { id },
  style: { background: '#fff', padding: '22px', 'border-radius': '12px' },
  children: [
    { id: id + '-title', type: 'text', tagName: 'h2', content: title },
    { id: id + '-detail', type: 'text', tagName: 'p', content: detail },
    {
      id: id + '-signup',
      type: 'text',
      tagName: 'a',
      content: '預約名額',
      attributes: { href: '#' + id },
      style: {
        display: 'inline-block',
        padding: '12px 16px',
        color: '#fff',
        background: '#285445',
      },
    },
  ],
})
const schedule: SigilDoc = {
  version: 1,
  meta: { title: '週末版畫工作室' },
  root: {
    id: 'workshop',
    type: 'section',
    name: '週末版畫工作室',
    style: { background: '#f0eee7', color: '#243831', padding: '16px' },
    children: [
      card('morning', '上午木刻場', '在木板上刻出自己的藏書票。'),
      ...['選紙', '構圖', '刻線', '調色', '試印', '修版', '套色', '晾乾', '壓平', '裝裱'].map(
        (topic, i) => ({
          id: 'lesson-' + i,
          type: 'text',
          tagName: 'h3',
          content: '工作室流程 ｜ ' + topic,
          style: { padding: '44px 20px', background: '#e5eadf' },
        }),
      ),
      card('evening', '傍晚套色場', '以雙色油墨印製手繪明信片。'),
    ],
  },
}

const node = (page: Page, id: string) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="' + id + '"]')
const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const path = (page: Page, name = '元件路徑') => page.getByRole('navigation', { name, exact: true })

async function openSchedule(page: Page) {
  const errors = await prepareDemo(page)
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    schedule,
  )
  await page.goto('/activity/')
  await expect(node(page, 'morning-title')).toHaveText('上午木刻場')
  return errors
}

async function select(page: Page, id: string, touch = false) {
  const item = node(page, id)
  let point: { x: number; y: number } | undefined
  await expect
    .poll(async () => {
      await item.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
      const box = await item.boundingBox()
      if (!box) return false
      const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      const [insideFrame, overlayHit] = await Promise.all([
        geometry(item),
        page.evaluate(
          ({ x, y }) => document.elementFromPoint(x, y)?.matches('.sigil-canvas-overlay') === true,
          center,
        ),
      ])
      if (!insideFrame.visible || !insideFrame.hit || !overlayHit) return false
      point = center
      return true
    })
    .toBe(true)
  const { x, y } = point!
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(item).toHaveAttribute('data-sigil-selected', '1')
}

function geometry(item: Locator) {
  return item.evaluate((el) => {
    const view = el.ownerDocument.defaultView!
    const { top, bottom, left, right, height, width } = el.getBoundingClientRect()
    const hit = el.ownerDocument.elementFromPoint(left + width / 2, top + height / 2)
    return {
      top,
      bottom,
      left,
      right,
      height,
      width,
      scroll: view.scrollY,
      viewportHeight: view.innerHeight,
      viewportWidth: view.innerWidth,
      visible: top >= 0 && bottom <= view.innerHeight && left >= 0 && right <= view.innerWidth,
      hit: el.contains(hit),
    }
  })
}

async function expectLocated(page: Page, id: string) {
  const item = node(page, id)
  await expect(item).toHaveAttribute('data-sigil-selected', '1')
  await expect.poll(async () => (await geometry(item)).visible).toBe(true)
  return geometry(item)
}

for (const touch of [false, true]) {
  test.describe(touch ? 'Studio 320 px 子元件多選' : 'SDK 桌面子元件多選', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 780 }, hasTouch: touch })

    test('從子元件搜尋多選同層結果，保留鎖定與巢狀範圍', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const row = (id: string, content: string, locked = false): ComponentNode => ({
        id,
        type: 'text',
        tagName: 'p',
        content,
        locked,
        style: { padding: '8px', margin: '0' },
      })
      const entries = Array.from({ length: 32 }, (_, i) => row('main-' + i, 'Showcase ' + (i + 1)))
      const root: ComponentNode = {
        id: 'showcase',
        type: 'section',
        name: 'Workshop layout',
        children: [
          ...entries,
          row('unmatched', 'Map of the venue'),
          row('separator', 'Locked notice', true),
          row('reserve-1', 'Showcase reserve A'),
          row('reserve-2', 'Showcase reserve B'),
          {
            id: 'materials',
            type: 'section',
            name: 'Materials',
            children: [row('sheet-a', 'Showcase notes A'), row('sheet-b', 'Showcase notes B')],
          },
        ],
      }
      if (touch) {
        await page.addInitScript(
          (root) =>
            localStorage.setItem(
              'sigil-demo-activity-v1',
              JSON.stringify({ version: 1, meta: { title: root.name }, root }),
            ),
          root,
        )
        await page.goto('/activity/')
        await select(page, 'main-0', true)
        await button(path(page), '元件路徑').tap()
        const route = page.getByRole('dialog', { name: '元件路徑', exact: true })
        await button(route, 'Workshop layout').tap()
        await expect(node(page, 'showcase')).toHaveAttribute('data-sigil-selected', '1')
        await button(path(page), '元件路徑').tap()
        await button(route, '瀏覽子元件').tap()
      } else {
        await page.goto('/fixtures/viewport-sdk.html?sections')
        await page.evaluate((container) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: [container] })
          engine.select(container.id)
        }, root)
        await button(path(page, 'Component path'), 'Browse child components').press('Enter')
      }
      const picker = page.getByRole('dialog', {
        name: touch ? '瀏覽子元件' : 'Browse child components',
      })
      const search = picker.getByRole('searchbox')
      const group = picker.getByRole('combobox', {
        name: touch ? '可一起選取的同層元件' : 'Selectable sibling groups',
      })
      await expect(search).toBeFocused()
      await search.fill('Showcase')
      await expect(group.locator('option')).toHaveCount(3)
      await picker
        .getByRole('checkbox', { name: touch ? '包含下層元件' : 'Include nested components' })
        .check()
      await expect(picker.getByRole('listitem')).toHaveCount(30)
      await expect(group.locator('option')).toHaveCount(4)
      await expect(
        group.getByRole('option', { name: /Materials.*Showcase notes A.*Showcase notes B/ }),
      ).toBeAttached()
      await expect(button(picker, touch ? '多選這一組' : 'Select this group')).toBeDisabled()
      await group.selectOption('main-0')
      const selectGroup = button(picker, touch ? '多選 32 個子元件' : 'Select 32 children')
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('child-layer-batch-320.png') })
      }
      if (touch) await selectGroup.tap()
      else await selectGroup.press('Enter')
      await expect(picker).toBeHidden()
      await expect(button(page, touch ? '圖層動作' : 'Layer actions')).toBeFocused()
      await expect(node(page, 'main-0')).toHaveAttribute('data-sigil-selected', '1')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-batch-selected="1"]')).toHaveCount(31)
      await expect(node(page, 'main-31')).toHaveAttribute('data-sigil-batch-selected', '1')
      for (const id of ['unmatched', 'separator', 'reserve-1', 'sheet-a']) {
        await expect(node(page, id)).not.toHaveAttribute('data-sigil-batch-selected')
      }
      if (touch) await expect(button(page, '存檔')).toBeDisabled()
      expect(errors).toEqual([])
    })
  })
}

async function screenshot(page: Page, info: TestInfo, label: string) {
  if (info.project.name === 'chromium')
    await info.attach('selection-navigation-' + label, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

function measurements(info: TestInfo, name: string, values: object) {
  return info.attach(name, { body: JSON.stringify(values), contentType: 'application/json' })
}

test('在同名的場次連結之間往返，改完網址後從較早的選取開始新的路徑', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  const trail = path(page)
  const previous = button(trail, '上一個選取')
  const next = button(trail, '下一個選取')
  await select(page, 'morning-signup')
  await select(page, 'evening-signup')
  const distant = await expectLocated(page, 'evening-signup')
  expect((await geometry(node(page, 'morning-signup'))).bottom).toBeLessThan(0)
  await expect(next).toBeDisabled()
  await expect(previous).toHaveAccessibleDescription(/上午木刻場.*預約名額/)
  await screenshot(page, info, 'desktop-evening')
  await previous.press('Enter')
  const returned = await expectLocated(page, 'morning-signup')
  await expect(next).toBeFocused()
  await expect(trail.locator('[aria-current="location"]:visible')).toHaveAttribute(
    'data-path-id',
    'morning-signup',
  )
  expect(distant.scroll - returned.scroll).toBeGreaterThan(distant.viewportHeight)
  await expect(next).toHaveAccessibleDescription(/傍晚套色場.*預約名額/)
  await screenshot(page, info, 'desktop-morning')
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  const url = page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '連結網址', exact: true })
  await url.fill('#morning-registration')
  await url.press('Enter')
  await expect(node(page, 'morning-signup')).toHaveAttribute('href', '#morning-registration')
  await next.press('Enter')
  const again = await expectLocated(page, 'evening-signup')
  await expect(previous).toBeFocused()
  await previous.press('Space')
  await expectLocated(page, 'morning-signup')
  await expect(url).toHaveValue('#morning-registration')
  await select(page, 'morning-title')
  await expect(next).toBeDisabled()
  await previous.press('Enter')
  await expectLocated(page, 'morning-signup')
  await next.press('Enter')
  await expectLocated(page, 'morning-title')
  await button(page, '復原').click()
  await expect(node(page, 'morning-signup')).toHaveAttribute('href', '#morning')
  await expect(button(page, '復原')).toBeDisabled()
  await measurements(info, 'desktop-canvas', { distant, returned, again })
  expect(errors).toEqual([])
})

for (const studio of [true, false]) {
  test(`${studio ? 'Studio' : 'SDK'} 從元件路徑預看上層範圍，確認後才切換選取`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const errors = studio ? await openSchedule(page) : await prepareDemo(page)
    if (!studio) {
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate((children) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children })
      }, schedule.root.children)
    }
    await select(page, 'evening-signup')
    const trail = path(page, studio ? '元件路徑' : 'Component path').locator('.sigil-path-trail')
    const root = trail.locator('button').first()
    const current = trail.locator('[aria-current="location"]')
    const parent = button(trail, '傍晚套色場')
    const canvas = page.frameLocator('.sigil-canvas-iframe')
    const highlight = canvas.locator('[data-sigil-layer-highlight]')
    const leaf = node(page, 'evening-signup')
    const scrollBefore = (await geometry(leaf)).scroll
    expect(scrollBefore).toBeGreaterThan(0)
    await parent.hover()
    await expect(highlight).toHaveAttribute('data-sigil-id', 'evening')
    await expect(leaf).toHaveAttribute('data-sigil-selected', '1')
    await page.mouse.move(1, 1)
    await expect(highlight).toHaveCount(0)

    await current.press('ArrowLeft')
    await expect(parent).toBeFocused()
    await expect(highlight).toHaveAttribute('data-sigil-id', 'evening')
    if (studio && info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('breadcrumb-ancestor-highlight.png'),
        animations: 'disabled',
      })
    await page.keyboard.press('Home')
    await expect(root).toBeFocused()
    await page.keyboard.press('End')
    await expect(current).toBeFocused()
    await expect(highlight).toHaveCount(0)
    await expect(leaf).toHaveAttribute('data-sigil-selected', '1')
    expect((await geometry(leaf)).scroll).toBe(scrollBefore)
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await expect(node(page, 'evening')).toHaveAttribute('data-sigil-selected', '1')
    await expect(highlight).toHaveCount(0)
    const previous = button(
      path(page, studio ? '元件路徑' : 'Component path'),
      studio ? '上一個選取' : 'Previous selection',
    )
    await previous.press('Enter')
    await expectLocated(page, 'evening-signup')
    expect(errors).toEqual([])
  })

  test(`${studio ? 'Studio' : 'SDK'} 前後選取會恢復各自的畫布尺寸、倍率與捲動`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const errors = studio ? await openSchedule(page) : await prepareDemo(page)
    if (!studio) {
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate((children) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children })
      }, schedule.root.children)
    }
    const label = (zh: string, en: string) => (studio ? zh : en)
    const frame = page.locator('.sigil-canvas-iframe')
    const measurements = () =>
      frame.evaluate((iframe: HTMLIFrameElement) => ({
        width: iframe.contentWindow!.innerWidth,
        scroll: iframe.contentWindow!.scrollY,
      }))
    const zoom = page.getByRole('combobox', { name: label('編輯倍率', 'Editing zoom') })
    async function expectPosition(position: Awaited<ReturnType<typeof measurements>>) {
      await expect.poll(async () => (await measurements()).width).toBe(position.width)
      // A transformed iframe can round a restored scroll offset to a different subpixel.
      await expect
        .poll(async () => Math.abs((await measurements()).scroll - position.scroll))
        .toBeLessThanOrEqual(1)
    }
    async function width(value: number) {
      await page.locator('.sigil-viewport-width-trigger').press('Enter')
      const input = page
        .getByRole('dialog', { name: label('畫布寬度', 'Canvas width'), exact: true })
        .getByRole('spinbutton')
      await input.fill(String(value))
      await input.press('Enter')
      await expect.poll(async () => (await measurements()).width).toBe(value)
    }
    async function place(id: string, offset: number) {
      await node(page, id).evaluate(async (el, offset) => {
        const view = el.ownerDocument.defaultView!
        await new Promise<void>((resolve) =>
          view.requestAnimationFrame(() => view.requestAnimationFrame(() => resolve())),
        )
        view.scrollTo({
          top: view.scrollY + el.getBoundingClientRect().top - offset,
          behavior: 'instant',
        })
      }, offset)
      return measurements()
    }
    await width(1024)
    await zoom.selectOption('fit')
    await select(page, 'lesson-2')
    const desktop = await place('lesson-2', 110)
    expect(desktop.scroll).toBeGreaterThan(0)
    await page.locator('[role="treeitem"][data-layer-id="lesson-8"]').press('Enter')
    await expect(node(page, 'lesson-8')).toHaveAttribute('data-sigil-selected', '1')
    await width(430)
    await zoom.selectOption('1.25')
    const mobile = await place('lesson-8', 145)
    expect(mobile.scroll).toBeGreaterThan(desktop.scroll + 300)

    const trail = path(page, label('元件路徑', 'Component path'))
    const previous = button(trail, label('上一個選取', 'Previous selection'))
    const next = button(trail, label('下一個選取', 'Next selection'))
    await expect(previous).toHaveAccessibleDescription(/1024 px/)
    await previous.press('Enter')
    await expect(node(page, 'lesson-2')).toHaveAttribute('data-sigil-selected', '1')
    await expect(zoom).toHaveValue('fit')
    await expectPosition(desktop)
    await expect(next).toBeFocused()
    await expect(next).toHaveAccessibleDescription(/430 px/)
    await next.press('Enter')
    await expect(node(page, 'lesson-8')).toHaveAttribute('data-sigil-selected', '1')
    await expect(zoom).toHaveValue('1.25')
    await expectPosition(mobile)
    await expect(previous).toBeFocused()
    if (studio) {
      await expect(button(page, '存檔')).toBeDisabled()
      await expect(button(page, '復原')).toBeDisabled()
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('selection-viewports.png'),
          animations: 'disabled',
        })
    }
    expect(errors).toEqual([])
  })
}

test('Studio 可從指令和右鍵選單切換同層元件，並沿選取歷程返回', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  await select(page, 'morning-detail')
  const commands = button(page, '搜尋指令')
  const palette = page.getByRole('dialog', { name: '指令面板' })
  const search = palette.getByRole('combobox')
  const next = palette.getByRole('option', { name: '下一個同層元件', exact: true })
  await commands.press('Enter')
  await search.fill('下一個同層元件')
  await expect(next).toBeVisible()
  await screenshot(page, info, 'desktop-sibling-command')
  await search.press('Enter')
  await expect(palette).toBeHidden()
  await expect(commands).toBeFocused()
  await expectLocated(page, 'morning-signup')
  await expect(
    page.locator('.sigil-inspector').getByRole('textbox', { name: '連結網址', exact: true }),
  ).toHaveValue('#morning')
  await commands.press('Enter')
  await search.fill('下一個同層元件')
  await expect(next).toHaveCount(0)
  await search.press('Escape')

  const link = (await node(page, 'morning-signup').boundingBox())!
  await page.mouse.click(link.x + link.width / 2, link.y + link.height / 2, { button: 'right' })
  await page.getByRole('menuitem', { name: '上一個同層元件', exact: true }).click()
  await expectLocated(page, 'morning-detail')
  await button(path(page), '上一個選取').press('Enter')
  await expectLocated(page, 'morning-signup')
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('從路徑搜尋長容器的子元件，以鍵盤定位並沿選取歷程返回', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const doc = structuredClone(schedule)
  doc.root.children!.splice(
    -1,
    0,
    ...Array.from({ length: 26 }, (_, i) => ({
      id: 'extra-' + i,
      type: 'text',
      tagName: 'p',
      content: '延伸練習 ' + (i + 1),
    })),
  )
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    doc,
  )
  await page.goto('/activity/')
  await select(page, 'morning-title')
  const trail = path(page)
  await button(trail, '週末版畫工作室').press('Enter')
  const opener = button(trail, '瀏覽子元件')
  await opener.press('Enter')
  const picker = page.getByRole('dialog', { name: '瀏覽子元件' })
  const search = picker.getByRole('searchbox', { name: '搜尋子元件' })
  await expect(search).toBeFocused()
  await expect(picker.getByRole('listitem')).toHaveCount(30)
  await button(picker, '顯示更多').press('Enter')
  await expect(picker.getByRole('listitem')).toHaveCount(38)
  await expect(picker.getByRole('listitem').nth(30).getByRole('button')).toBeFocused()
  const browseEvening = button(picker, '瀏覽 傍晚套色場 的子元件')
  const results = picker.locator('.sigil-children-results')
  await browseEvening.focus()
  const listScroll = await results.evaluate((el) => el.scrollTop)
  expect(listScroll).toBeGreaterThan(0)
  await page.keyboard.press('Enter')
  await expect(picker).toHaveAccessibleDescription('週末版畫工作室 › 傍晚套色場')
  await expect(search).toBeFocused()
  await expect(picker.getByRole('listitem')).toHaveCount(3)
  await expect(node(page, 'workshop')).toHaveAttribute('data-sigil-selected', '1')
  await page.keyboard.press('Escape')
  await expect(browseEvening).toBeFocused()
  await expect(picker.getByRole('listitem')).toHaveCount(38)
  expect(await results.evaluate((el) => el.scrollTop)).toBe(listScroll)
  await search.fill('雙色油墨')
  await expect(picker.getByRole('listitem')).toHaveCount(1)
  const evening = picker.getByRole('button', { name: /傍晚套色場.*雙色油墨/ })
  await search.press('ArrowDown')
  await expect(evening).toBeFocused()
  await screenshot(page, info, 'desktop-children-filter')
  await evening.press('Enter')
  await expect(picker).toBeHidden()
  await expectLocated(page, 'evening')
  await expect(opener).toBeFocused()
  await opener.press('Enter')
  await search.fill('預約')
  await search.press('Enter')
  await expectLocated(page, 'evening-signup')
  await expect(trail.locator('.sigil-path-trail [aria-current]')).toBeFocused()
  await button(trail, '上一個選取').press('Enter')
  await expectLocated(page, 'evening')
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('Studio 從父容器搜尋深層同名元件，依路徑選取並返回', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  await select(page, 'morning-title')
  const trail = path(page)
  await button(trail, '週末版畫工作室').press('Enter')
  await button(trail, '瀏覽子元件').press('Enter')
  const picker = page.getByRole('dialog', { name: '瀏覽子元件' })
  const search = picker.getByRole('searchbox', { name: '搜尋子元件' })
  const nested = picker.getByRole('checkbox', { name: '包含下層元件' })
  await expect(nested).not.toBeChecked()
  await search.fill('evening-signup')
  await expect(picker.getByRole('listitem')).toHaveCount(0)
  await nested.press('Space')
  await expect(search).toHaveValue('evening-signup')
  await expect(picker.getByRole('listitem')).toHaveCount(1)
  await search.fill('預約名額')
  const matches = picker.getByRole('listitem')
  await expect(matches).toHaveCount(2)
  await expect(matches.first()).toHaveText(/預約名額.*上午木刻場/)
  await expect(matches.last()).toHaveText(/預約名額.*傍晚套色場/)
  await screenshot(page, info, 'desktop-nested-children')
  await search.fill('傍晚套色場 預約名額')
  await expect(matches).toHaveCount(1)
  await search.press('ArrowDown')
  const evening = picker.getByRole('button', { name: /預約名額.*傍晚套色場/ })
  await expect(evening).toBeFocused()
  await evening.press('Enter')
  await expect(picker).toBeHidden()
  await expectLocated(page, 'evening-signup')
  await button(trail, '上一個選取').press('Enter')
  await expect(node(page, 'workshop')).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

async function openOverlapFixture(
  page: Page,
  url: string,
  options: { partial?: boolean; extraCovers?: number } = {},
) {
  await page.goto(url)
  await page.waitForFunction(() => !!(window as unknown as { __sigil?: SigilEditor }).__sigil)
  return page.evaluate((options) => {
    const { partial = false, extraCovers = 0 } = options
    const { engine } = (window as unknown as { __sigil: SigilEditor | SigilApp }).__sigil
    const position = { position: 'absolute', inset: '0', margin: '0', padding: '8px' }
    engine.update(engine.getTree().id, {
      children: [
        { id: 'plain-heading', type: 'text', tagName: 'h2', content: 'Workshop' },
        {
          id: 'overlap-frame',
          type: 'section',
          name: 'Workshop card',
          style: { position: 'relative', width: '200px', height: '64px', padding: '0' },
          children: [
            {
              id: 'link-slot',
              type: 'section',
              name: 'Registration',
              style: partial ? { ...position, inset: '0 0 0 120px' } : position,
              children: [
                {
                  id: 'covered-link',
                  type: 'text',
                  tagName: 'a',
                  name: 'Reserve',
                  content: 'Reserve now',
                  attributes: { href: '#registration' },
                  style: { ...position, display: 'block', background: '#fef3c7' },
                },
              ],
            },
            ...Array.from({ length: extraCovers }, (_, index): ComponentNode => ({
              id: 'extra-cover-' + index,
              type: 'text',
              tagName: 'p',
              name: 'Banner ' + (index + 1),
              content: 'Workshop banner',
              style: { ...position, 'z-index': '1', background: '#eee' },
            })),
            {
              id: 'decoration-slot',
              type: 'section',
              name: 'Decoration',
              style: { ...position, 'z-index': '2', background: '#dbeafe' },
              children: [
                {
                  id: 'cover',
                  type: 'text',
                  tagName: 'p',
                  name: 'Reserve',
                  content: 'Workshop offer',
                  style: { ...position, background: '#dbeafe' },
                },
              ],
            },
          ],
        },
      ],
    })
    return engine.toJSON()
  }, options)
}

for (const fixture of [
  { name: 'Studio', url: '/', actions: '節點操作', overlap: '選取重疊元件' },
  {
    name: 'SDK',
    url: '/fixtures/viewport-sdk.html?sections',
    actions: 'Node actions',
    overlap: 'Select overlapping layer',
  },
]) {
  test(`${fixture.name} 可先看見被遮住的連結，再確認選取`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const errors = await prepareDemo(page)
    const saved = await openOverlapFixture(page, fixture.url)
    async function rightClick(id: string) {
      const item = node(page, id)
      await expect(item).toBeVisible()
      const box = (await item.boundingBox())!
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
    }

    const actions = page.getByRole('menu', { name: fixture.actions, exact: true })
    const show = actions.getByRole('menuitem', { name: fixture.overlap, exact: true })
    await rightClick('plain-heading')
    await expect(actions).toBeVisible()
    await expect(show).toHaveCount(0)
    await actions.getByRole('menuitem').first().press('Escape')
    await expect(actions).toBeHidden()

    await rightClick('cover')
    await expect(node(page, 'cover')).toHaveAttribute('data-sigil-selected', '1')
    await expect(show).toBeFocused()
    await expect(show).toHaveAttribute('aria-haspopup', 'menu')
    await show.press('ArrowRight')
    const overlap = page.getByRole('menu', { name: fixture.overlap, exact: true })
    const front = overlap.getByRole('menuitem', { name: /Decoration › Reserve$/ })
    const back = overlap.getByRole('menuitem', { name: /Registration › Reserve$/ })
    const cover = node(page, 'cover')
    const coverBranch = node(page, 'decoration-slot')
    const coveredLink = node(page, 'covered-link')
    await expect(overlap.getByRole('menuitem')).toHaveCount(2)
    await expect(front).toBeFocused()
    await expect(front).toHaveAttribute('aria-current', 'true')
    await expect(front).toHaveCSS('outline-style', 'solid')
    const frontBox = (await front.boundingBox())!
    const backBox = (await back.boundingBox())!
    expect(backBox.y).toBeGreaterThan(frontBox.y)
    await page.mouse.move(backBox.x + backBox.width / 2, backBox.y + backBox.height / 2)
    await expect(coverBranch).toHaveCSS('opacity', '0.15')
    await expect(coveredLink).toHaveCSS('outline-style', 'dashed')
    await expect(cover).toHaveAttribute('data-sigil-selected', '1')
    await expect(front).toBeFocused()
    await page.mouse.move(frontBox.x + frontBox.width / 2, frontBox.y + frontBox.height / 2)
    await expect(coverBranch).toHaveCSS('opacity', '1')
    await front.press('ArrowDown')
    await expect(back).toBeFocused()
    await expect(coverBranch).toHaveCSS('opacity', '0.15')
    await screenshot(page, info, fixture.name.toLowerCase() + '-overlapping-layer-preview')
    await back.press('Escape')
    await expect(show).toBeFocused()
    await expect(coverBranch).toHaveCSS('opacity', '1')
    await expect(coveredLink).not.toHaveAttribute('data-sigil-overlap-target', '')
    await expect(cover).toHaveAttribute('data-sigil-selected', '1')
    await show.press('Escape')
    await expect(actions).toBeHidden()

    await select(page, 'cover')
    await page.keyboard.press('Shift+F10')
    await expect(show).toBeFocused()
    await show.press('ArrowRight')
    await front.press('ArrowDown')
    await expect(back).toBeFocused()
    await expect(coverBranch).toHaveCSS('opacity', '0.15')
    await back.press('Enter')
    await expect(overlap).toBeHidden()
    await expect(coveredLink).toHaveAttribute('data-sigil-selected', '1')
    await expect(cover).not.toHaveAttribute('data-sigil-selected', '1')
    await expect(coverBranch).toHaveCSS('opacity', '1')

    await page.locator('.sigil-canvas-overlay').focus()
    await page.keyboard.press('Shift+F10')
    await show.press('Enter')
    await expect(back).toHaveAttribute('aria-current', 'true')
    await expect(back).toBeFocused()
    await expect(coverBranch).toHaveCSS('opacity', '0.15')
    await page.keyboard.press('ArrowUp')
    await expect(front).toBeFocused()
    await expect(coverBranch).toHaveCSS('opacity', '1')
    await page.keyboard.press('ArrowDown')
    await expect(back).toBeFocused()
    await expect(coverBranch).toHaveCSS('opacity', '0.15')
    await back.press('Tab')
    await expect(overlap).toBeHidden()
    await expect(coverBranch).toHaveCSS('opacity', '1')
    await expect(coveredLink).toHaveAttribute('data-sigil-selected', '1')
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
      ),
    ).toEqual(saved)
    expect(errors).toEqual([])
  })

  test.describe(`${fixture.name} 320px 觸控重疊圖層`, () => {
    test.use({ viewport: { width: 320, height: 720 }, hasTouch: true })

    test('點到重疊處才出現入口，核對下層後可取消或確認', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const saved = await openOverlapFixture(page, fixture.url, { partial: true })
      const cover = node(page, 'cover')
      const coverBranch = node(page, 'decoration-slot')
      const coveredLink = node(page, 'covered-link')
      const show = button(page, fixture.overlap)
      const panel = page.getByRole('group', { name: fixture.overlap, exact: true })
      const confirm = button(panel, fixture.name === 'Studio' ? '選取此元件' : 'Select this layer')
      const cancel = button(panel, fixture.name === 'Studio' ? '取消' : 'Cancel')
      const sdkSettings = page.locator('.sigil-sdk-settings')
      const front = panel.getByRole('radio', { name: /Decoration › Reserve$/ })
      const back = panel.getByRole('radio', { name: /Registration › Reserve$/ })

      async function tapCover(x: number) {
        await expect(cover).toBeVisible()
        const box = (await cover.boundingBox())!
        await page.touchscreen.tap(box.x + box.width * x, box.y + box.height / 2)
        await expect(cover).toHaveAttribute('data-sigil-selected', '1')
      }

      await tapCover(0.35)
      await expect(show).toHaveCount(0)
      await tapCover(0.82)
      await expect(show).toBeVisible()
      expect(
        await show.evaluate((button) => parseFloat(getComputedStyle(button).height)),
      ).toBeGreaterThanOrEqual(44)
      if (fixture.name === 'SDK') await expect(sdkSettings).toBeVisible()
      await show.tap()
      if (fixture.name === 'SDK') {
        await expect(sdkSettings).toBeHidden()
        await expect(panel).toHaveCSS('color-scheme', 'dark')
      }
      await expect(front).toBeChecked()
      await expect(confirm).toBeDisabled()
      await panel.getByText(/Registration › Reserve$/).tap()
      await expect(back).toBeChecked()
      await expect(coverBranch).toHaveCSS('opacity', '0.15')
      await expect(coveredLink).toHaveCSS('outline-style', 'dashed')
      await expect(cover).toHaveAttribute('data-sigil-selected', '1')
      await screenshot(page, info, fixture.name.toLowerCase() + '-overlapping-layers-touch')
      await cancel.tap()
      await expect(panel).toBeHidden()
      if (fixture.name === 'SDK') await expect(sdkSettings).toBeVisible()
      await expect(show).toBeFocused()
      await expect(coverBranch).toHaveCSS('opacity', '1')
      await expect(cover).toHaveAttribute('data-sigil-selected', '1')

      await show.tap()
      await panel.getByText(/Registration › Reserve$/).tap()
      await confirm.tap()
      await expect(panel).toBeHidden()
      await expect(coverBranch).toHaveCSS('opacity', '1')
      await expect(coveredLink).toHaveAttribute('data-sigil-selected', '1')
      await expect(show).toBeVisible()
      await show.tap()
      await expect(back).toBeChecked()
      await expect(confirm).toBeDisabled()
      await panel.getByText(/Decoration › Reserve$/).tap()
      await expect(front).toBeChecked()
      await expect(coveredLink).toHaveAttribute('data-sigil-selected', '1')
      await confirm.tap()
      await expect(panel).toBeHidden()
      await expect(cover).toHaveAttribute('data-sigil-selected', '1')
      // The cover's centre is outside the overlap. The keyboard uses its remembered point.
      await page.locator('.sigil-canvas-overlay').focus()
      await page.keyboard.press('Shift+F10')
      const actions = page.getByRole('menu', { name: fixture.actions, exact: true })
      const overlapping = actions.getByRole('menuitem', { name: fixture.overlap, exact: true })
      await expect(overlapping).toBeVisible()
      await overlapping.press('Escape')
      await expect(actions).toBeHidden()
      await expect(show).toBeVisible()
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
        ),
      ).toEqual(saved)
      await tapCover(0.35)
      await expect(show).toHaveCount(0)
      expect(errors).toEqual([])
    })

    test('重新開啟長清單時看得見目前選取的底層元件', async ({ page }) => {
      const errors = await prepareDemo(page)
      await openOverlapFixture(page, fixture.url, { extraCovers: 3 })
      const cover = node(page, 'cover')
      await expect(cover).toBeVisible()
      const box = (await cover.boundingBox())!
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)

      const show = button(page, fixture.overlap)
      const panel = page.getByRole('group', { name: fixture.overlap, exact: true })
      const list = panel.getByRole('radiogroup')
      const top = list.getByRole('radio', { name: /Decoration › Reserve$/ })
      const bottom = list.getByRole('radio', { name: /Registration › Reserve$/ })
      const bottomRow = bottom.locator('..')
      const confirm = button(panel, fixture.name === 'Studio' ? '選取此元件' : 'Select this layer')

      await show.tap()
      await expect(list.getByRole('radio')).toHaveCount(5)
      await expect(top).toBeChecked()
      await expect(bottomRow).not.toBeInViewport()
      await bottomRow.tap()
      await confirm.tap()
      const covered = node(page, 'covered-link')
      await expect(covered).toHaveAttribute('data-sigil-selected', '1')

      await show.tap()
      await expect(bottom).toBeChecked()
      await expect(bottom).toBeFocused()
      await expect(bottomRow).toBeInViewport({ ratio: 0.98 })
      await expect(confirm).toBeDisabled()
      await page.keyboard.press('ArrowUp')
      const adjacent = list.getByRole('radio', { name: 'Banner 1', exact: true })
      await expect(adjacent).toBeFocused()
      await expect(adjacent.locator('..')).toBeInViewport({ ratio: 0.98 })
      await expect(covered).toHaveAttribute('data-sigil-selected', '1')
      await page.keyboard.press('Escape')
      await expect(show).toBeFocused()
      expect(errors).toEqual([])
    })
  })
}

test.describe('320px 觸控', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true })

  test('英文 SDK 可從元件路徑觸控逐層瀏覽，返回時保留查詢', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const saved = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'schedule',
            name: 'Workshop sessions',
            type: 'section',
            children: ['Woodcut cards', 'Colour printing'].map((content, index) => ({
              id: 'slot-' + index,
              name: 'Session',
              type: 'section',
              children: [
                { id: 'title-' + index, type: 'text', tagName: 'h2', content },
                {
                  id: 'prep-' + index,
                  name: 'Preparation',
                  type: 'section',
                  children: [
                    { id: 'note-' + index, type: 'text', tagName: 'p', content: 'Bring an apron' },
                  ],
                },
              ],
            })),
          },
        ],
      })
      engine.select('schedule')
      return engine.toJSON()
    })
    const route = button(page.locator('.sigil-sdk-footer'), 'Component path')
    const routeDialog = page.getByRole('dialog', { name: 'Component path' })
    const open = button(routeDialog, 'Browse child components')
    await route.tap()
    await open.tap()
    const picker = page.getByRole('dialog', { name: 'Browse child components' })
    await expect(routeDialog).toBeHidden()
    await expect(picker).toHaveAccessibleDescription('Workshop sessions')
    await button(picker, 'Back to component path').tap()
    await expect(open).toBeFocused()
    await expect(node(page, 'schedule')).toHaveAttribute('data-sigil-selected', '1')
    await open.tap()
    const search = picker.getByRole('searchbox', { name: 'Search child components' })
    const checkbox = picker.getByRole('checkbox', { name: 'Include nested components' })
    await expect(checkbox).not.toBeChecked()
    await checkbox.check()
    await search.fill('slot-1')
    const browse = button(picker, 'Browse children of Session')
    const area = await geometry(browse)
    expect(area.hit && area.visible).toBe(true)
    expect(Math.min(area.width, area.height)).toBeGreaterThanOrEqual(44)
    await browse.tap()
    await expect(picker).toHaveAccessibleDescription('Workshop sessions › Session')
    await expect(search).toHaveValue('')
    await expect(checkbox).not.toBeChecked()
    await expect(node(page, 'schedule')).toHaveAttribute('data-sigil-selected', '1')
    await button(picker, 'Back one level').tap()
    await expect(browse).toBeFocused()
    await expect(search).toHaveValue('slot-1')
    await expect(checkbox).toBeChecked()
    await browse.tap()
    await screenshot(page, info, 'sdk-320-children')
    const prep = button(picker, 'Browse children of Preparation')
    await prep.tap()
    await expect(picker).toHaveAccessibleDescription('Workshop sessions › Session › Preparation')
    await expect(picker.getByRole('button', { name: /Bring an apron/ })).toBeVisible()
    await button(picker, 'Back one level').tap()
    await expect(prep).toBeFocused()
    await expect(node(page, 'schedule')).toHaveAttribute('data-sigil-selected', '1')
    const heading = picker.getByRole('button', { name: /Colour printing/ })
    const hit = await geometry(heading)
    expect(hit.hit && hit.visible).toBe(true)
    expect(Math.min(hit.width, hit.height)).toBeGreaterThanOrEqual(44)
    await heading.tap()
    await expect(picker).toBeHidden()
    await expect(routeDialog).toBeHidden()
    await expect(route).toBeFocused()
    await expectLocated(page, 'title-1')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
      ),
    ).toEqual(saved)
    expect(errors).toEqual([])
  })

  test('英文 SDK 在元件路徑切換同層同名元件，於邊界保留反向操作', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const initialDocument = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'afternoon',
            type: 'section',
            name: 'Afternoon sessions',
            children: Array.from({ length: 3 }, (_, index) => ({
              id: 'slot-' + index,
              type: 'button',
              content: 'Reserve a place',
              style: { display: 'block', padding: '10px' },
            })),
          },
          { id: 'evening', type: 'text', tagName: 'h2', content: 'Evening sessions' },
        ],
      })
      return JSON.stringify(engine.toJSON())
    })
    await select(page, 'slot-1', true)
    const route = button(page.locator('.sigil-sdk-footer'), 'Component path')
    await route.tap()
    const dialog = page.getByRole('dialog', { name: 'Component path' })
    const parentCrumb = button(dialog, 'Afternoon sessions')
    const currentCrumb = dialog.locator('[aria-current="location"]')
    await expect(parentCrumb).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(currentCrumb).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(parentCrumb).toBeFocused()
    await expect(node(page, 'slot-1')).toHaveAttribute('data-sigil-selected', '1')
    const adjacent = dialog.getByRole('group', { name: 'Adjacent components' })
    const previous = button(adjacent, 'Previous sibling')
    const next = button(adjacent, 'Next sibling')
    await expect(previous).toHaveAccessibleDescription('1. Reserve a place')
    await expect(next).toHaveAccessibleDescription('3. Reserve a place')
    for (const area of await Promise.all([previous, next].map(geometry))) {
      expect(area.hit && area.visible).toBe(true)
      expect(Math.min(area.width, area.height)).toBeGreaterThanOrEqual(44)
    }
    await screenshot(page, info, 'sdk-sibling-controls')
    await next.tap()
    await expectLocated(page, 'slot-2')
    await expect(dialog.locator('[aria-current="location"]')).toHaveAttribute(
      'data-path-id',
      'slot-2',
    )
    await expect(next).toBeDisabled()
    await expect(previous).toBeFocused()
    await expect(previous).toHaveAccessibleDescription('2. Reserve a place')
    await previous.tap()
    await expectLocated(page, 'slot-1')
    await previous.tap()
    await expectLocated(page, 'slot-0')
    await expect(previous).toBeDisabled()
    await expect(next).toBeFocused()
    await button(dialog, 'Close').tap()
    await expect(route).toBeFocused()
    await expectLocated(page, 'slot-0')
    expect(
      await page.evaluate(() =>
        JSON.stringify((window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON()),
      ),
    ).toBe(initialDocument)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('窄版 SDK 底部完整顯示元件路徑與指令，切換模式保留選取和焦點', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections=1')
    await select(page, 'session-0', true)
    await select(page, 'reserve-1', true)
    const footer = page.locator('.sigil-sdk-footer')
    const route = button(footer, 'Component path')
    const actions = footer.getByRole('group', { name: 'Workspace actions', exact: true })
    const commands = button(actions, 'Search commands')
    const history = button(actions, 'Edit history')
    const multi = button(actions, 'Select layers on canvas')
    const boxes = await Promise.all([route, commands, history, multi].map(geometry))
    for (const [index, box] of boxes.entries()) {
      expect(box.hit).toBe(true)
      expect(box.visible).toBe(true)
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      expect(Math.abs(box.top - boxes[0]!.top)).toBeLessThan(1)
      if (index > 0) expect(boxes[index - 1]!.right).toBeLessThanOrEqual(box.left)
    }
    await expect(route).toHaveText('Component path', { useInnerText: true })
    await expect(commands).toHaveText('Commands', { useInnerText: true })
    await expect(history).toHaveText('History', { useInnerText: true })
    await screenshot(page, info, 'sdk-320-footer')

    const routeDialog = page.getByRole('dialog', { name: 'Component path', exact: true })
    await route.tap()
    await button(routeDialog, 'Previous selection').tap()
    await expectLocated(page, 'session-0')
    await button(routeDialog, 'Next selection').tap()
    await expectLocated(page, 'reserve-1')
    await button(routeDialog, 'Close').tap()
    await expect(route).toBeFocused()

    await commands.tap()
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    const search = palette.getByRole('combobox', { name: 'Search commands' })
    await expect(search).toBeFocused()
    await search.press('Escape')
    await expect(commands).toBeFocused()
    await history.tap()
    const historyDialog = page.getByRole('dialog', { name: 'Edit history' })
    await expect(historyDialog).toBeVisible()
    await button(historyDialog, 'Close').tap()
    await expect(history).toBeFocused()

    await multi.tap()
    await expect(multi).toHaveAttribute('aria-pressed', 'true')
    await multi.tap()
    await expect(multi).toHaveAttribute('aria-pressed', 'false')

    await button(page, 'Preview').tap()
    await expect(route).toBeHidden()
    await expect(commands).toBeHidden()
    await expect(multi).toBeHidden()
    await expect(history).toHaveText('Edit history', { useInnerText: true })
    await button(page, 'Back to editing').tap()
    await expect(button(page, 'Preview')).toBeFocused()
    await expectLocated(page, 'reserve-1')
    await expect(commands).toHaveText('Commands', { useInnerText: true })

    await route.focus()
    await page.setViewportSize({ width: 580, height: 640 })
    const trail = path(page, 'Component path').locator('.sigil-path-trail [aria-current]')
    await expect(trail).toBeFocused()
    await expect(commands).toHaveText('Search commands', { useInnerText: true })
    await page.setViewportSize({ width: 320, height: 640 })
    await expect(route).toBeFocused()
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.setLocale('zh'),
    )
    await expect(button(footer, '元件路徑')).toBeFocused()
    await expect(button(footer, '搜尋指令')).toHaveText('指令', { useInnerText: true })
    await expect(button(footer, '編輯歷程')).toHaveText('歷程', { useInnerText: true })
    await screenshot(page, info, 'sdk-320-footer-zh')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('從元件路徑返回前後場次，邊界可立即反向，關閉後畫布仍在選取位置', async ({ page }, info) => {
    const errors = await openSchedule(page)
    await select(page, 'morning-signup', true)
    await select(page, 'evening-signup', true)
    const distant = await expectLocated(page, 'evening-signup')
    await screenshot(page, info, 'phone-evening')
    const trigger = button(page, '元件路徑')
    await trigger.tap()
    const dialog = page.getByRole('dialog', { name: '元件路徑' })
    const previous = button(dialog, '上一個選取')
    const next = button(dialog, '下一個選取')
    await expect(previous).toHaveAccessibleDescription(/上午木刻場.*預約名額/)
    const backControl = await geometry(previous)
    expect(backControl.width).toBeGreaterThanOrEqual(44)
    expect(backControl.height).toBeGreaterThanOrEqual(44)
    expect(backControl.hit).toBe(true)
    await previous.tap()
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('[aria-current="location"]')).toHaveAttribute(
      'data-path-id',
      'morning-signup',
    )
    await expect(next).toBeFocused()
    const returned = await expectLocated(page, 'morning-signup')
    expect(distant.scroll - returned.scroll).toBeGreaterThan(distant.viewportHeight)
    await expect(next).toHaveAccessibleDescription(/傍晚套色場.*預約名額/)
    const forwardControl = await geometry(next)
    expect(forwardControl.hit).toBe(true)
    expect(forwardControl.width).toBeGreaterThanOrEqual(44)
    expect(forwardControl.height).toBeGreaterThanOrEqual(44)
    await screenshot(page, info, 'phone-path')
    await next.tap()
    await expectLocated(page, 'evening-signup')
    await expect(previous).toBeFocused()
    await previous.tap()
    await button(dialog, '關閉').tap()
    await expect(trigger).toBeFocused()
    await expect(node(page, 'morning-signup')).toBeInViewport()
    await screenshot(page, info, 'phone-morning')
    const blank = await page
      .locator('.sigil-canvas-iframe')
      .evaluate((frame: HTMLIFrameElement) => {
        const bounds = frame.getBoundingClientRect()
        const y = Math.round(frame.clientHeight / 2)
        const element = frame.contentDocument!.elementFromPoint(4, y)
        return {
          x: bounds.left + frame.clientLeft + 4,
          y: bounds.top + frame.clientTop + y,
          empty: !!element && !element.closest('[data-sigil-id]'),
        }
      })
    expect(blank.empty).toBe(true)
    await page.touchscreen.tap(blank.x, blank.y)
    await expect(node(page, 'morning-signup')).not.toHaveAttribute('data-sigil-selected', '1')
    const footer = page.locator('.sigil-status')
    const empty = footer.getByText('未選取', { exact: true })
    const saved = footer.getByText('已儲存', { exact: true })
    await expect(empty).toBeVisible()
    await expect(saved).toBeVisible()
    const [openPath, noSelection, saveState] = await Promise.all([
      geometry(trigger),
      geometry(empty),
      geometry(saved),
    ])
    for (const part of [openPath, noSelection, saveState]) {
      expect(part.visible).toBe(true)
      expect(part.hit).toBe(true)
    }
    expect(openPath.right).toBeLessThanOrEqual(noSelection.left)
    expect(noSelection.right).toBeLessThanOrEqual(saveState.left)
    await measurements(info, 'unselected-status', { openPath, noSelection, saveState })
    await screenshot(page, info, 'phone-unselected')
    await trigger.tap()
    await expect(previous).toHaveAccessibleDescription(/上午木刻場.*預約名額/)
    await previous.tap()
    await expectLocated(page, 'morning-signup')
    await button(dialog, '關閉').tap()
    await expect(trigger).toBeFocused()
    await measurements(info, 'phone-navigation', { distant, returned, backControl, forwardControl })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await expect(button(page, '存檔')).toBeDisabled()
    expect(errors).toEqual([])
  })
})

test('英文 SDK 在頁尾選取遠距連結後保留位置，也能用鍵盤往返', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&named-link')
  await select(page, 'reserve-0')
  const overlay = (await page.locator('.sigil-canvas-overlay').boundingBox())!
  await page.mouse.move(overlay.x + overlay.width / 2, overlay.y + overlay.height / 2)
  await page.mouse.wheel(0, 3000)
  const locate = button(page, 'Locate on canvas')
  await expect(locate).toBeVisible()
  const end = node(page, 'back')
  const before = await geometry(end)
  expect(before.visible && before.hit).toBe(true)
  const box = (await end.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(locate).toBeHidden()
  const trail = path(page, 'Component path')
  const previous = button(trail, 'Previous selection')
  const next = button(trail, 'Next selection')
  const distant = await expectLocated(page, 'back')
  expect(distant.scroll).toBe(before.scroll)
  expect(distant.hit).toBe(true)
  expect((await geometry(node(page, 'reserve-0'))).bottom).toBeLessThan(0)
  await screenshot(page, info, 'sdk-distant')
  await previous.press('Space')
  await expect(next).toBeFocused()
  await expect(trail.locator('[aria-current="location"]:visible')).toHaveText('Reserve a place')
  const returned = await expectLocated(page, 'reserve-0')
  await screenshot(page, info, 'sdk-returned')
  await page.keyboard.press('Enter')
  await expectLocated(page, 'back')
  await expect(previous).toBeFocused()
  await measurements(info, 'sdk-canvas', { before, distant, returned })
  expect(errors).toEqual([])
})

test('預覽中以方向鍵瀏覽並取消，不改變編輯時的前後選取', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openSchedule(page)
  await select(page, 'morning-title')
  await select(page, 'morning-detail')
  const trail = path(page)
  await button(trail, '上一個選取').press('Enter')
  await button(page, '預覽').press('Enter')
  await expect(trail).toBeHidden()
  await button(page, '選取元件來編輯').press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  const candidate = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('[data-sigil-preview-candidate]')
  await expect(candidate).toHaveAttribute('data-sigil-id', 'morning-signup')
  await page.keyboard.press('Escape')
  await expect(candidate).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expectLocated(page, 'morning-title')
  await expect(button(trail, '上一個選取')).toBeDisabled()
  await button(trail, '下一個選取').press('Enter')
  await expectLocated(page, 'morning-detail')
  await expect(button(trail, '下一個選取')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

// Firefox's keyboard.insertText commits the IME session before the next browser action.
function compose(field: Locator, text: string) {
  return field.evaluate((el, value) => {
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    el.dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: value }))
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) el.value = value
    else el.textContent = value
    el.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        inputType: 'insertCompositionText',
        data: value,
        isComposing: true,
      }),
    )
  }, text)
}

test('畫布及屬性欄位仍在中文組字時，宿主命令保留輸入與焦點，確認後可返回', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/')
  await page.evaluate((doc) => localStorage.setItem('sigil-demo', JSON.stringify(doc)), schedule)
  await button(page, '讀 localStorage').click()
  await select(page, 'morning-signup')
  await select(page, 'morning-title')
  const field = node(page, 'morning-title')
  await button(page.getByRole('toolbar', { name: '元件操作' }), '編輯文字').press('Enter')
  await expect(field).toHaveAttribute('contenteditable', 'true')
  await expect(field).toBeFocused()
  await compose(field, '上午木刻加場')
  const back = () =>
    page.evaluate(() =>
      (window as unknown as { __sigil: SigilApp }).__sigil.runCommand('selection-back'),
    )
  expect(await back()).toBe(false)
  await expect(node(page, 'morning-title')).toHaveAttribute('data-sigil-selected', '1')
  await expect(field).toBeFocused()
  await expect(field).toHaveText('上午木刻加場')
  await field.dispatchEvent('compositionend', { data: '加場' })
  expect(await back()).toBe(true)
  await expectLocated(page, 'morning-signup')
  await expect(field).toHaveText('上午木刻加場')
  await select(page, 'morning-title')
  const inspector = page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
  await inspector.focus()
  await compose(inspector, '上午木刻候補')
  expect(await back()).toBe(false)
  await expect(field).toHaveAttribute('data-sigil-selected', '1')
  await expect(inspector).toBeFocused()
  await expect(inspector).toHaveValue('上午木刻候補')
  await inspector.dispatchEvent('compositionend', { data: '候補' })
  expect(await back()).toBe(true)
  await expectLocated(page, 'morning-signup')
  expect(errors).toEqual([])
})

test('宿主刪除中間場次後跳過該項，重新載入文件後從該文件的第一次選取開始', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/')
  await page.evaluate((doc) => localStorage.setItem('sigil-demo', JSON.stringify(doc)), schedule)
  const load = button(page, '讀 localStorage')
  await load.click()
  await select(page, 'morning-signup')
  await select(page, 'morning-title')
  await select(page, 'evening-signup')
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilApp }).__sigil.engine.remove('morning-title'),
  )
  await expect(node(page, 'morning-title')).toHaveCount(0)
  const trail = path(page)
  const previous = button(trail, '上一個選取')
  const next = button(trail, '下一個選取')
  await previous.press('Enter')
  await expectLocated(page, 'morning-signup')
  await expect(previous).toBeDisabled()
  await next.press('Enter')
  await expectLocated(page, 'evening-signup')
  await load.click()
  await expect(node(page, 'morning-title')).toHaveText('上午木刻場')
  await select(page, 'evening-signup')
  await expect(previous).toBeHidden()
  await expect(next).toBeHidden()
  expect(errors).toEqual([])
})
