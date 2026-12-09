import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const button = (root: Page | Locator, name: string) =>
  root.getByRole('button', { name, exact: true })
const compare = (page: Page) => page.getByRole('dialog', { name: /^(比較裝置|Compare devices)$/ })
const viewport = (dialog: Locator, index: number) => dialog.getByRole('region').nth(index)

function guide(): SigilDoc {
  const topics = [
    '報到與領取材料',
    '觀察原版',
    '草圖與描線',
    '試色與調墨',
    '版面套印',
    '晾乾與裝裱',
    '作品交流',
    '清理工具',
  ]
  const cards: ComponentNode[] = topics.map((topic, i) => ({
    id: 'card-' + i,
    type: 'text',
    tagName: 'section',
    content: topic,
    style: {
      height: '330px',
      margin: '0',
      padding: '24px',
      'box-sizing': 'border-box',
      'font-size': '28px',
      color: '#27364a',
      background: ['#e8eff2', '#f7ebde', '#e7eeea'][i % 3]!,
    },
    responsiveStyles: { mobile: { height: '640px', 'font-size': '23px' } },
  }))
  cards.splice(4, 0, {
    id: 'mobile-map',
    type: 'text',
    tagName: 'aside',
    content: '手機專用地圖與抵達路線',
    hiddenOn: ['desktop', 'tablet'],
    style: { height: '1500px', padding: '20px', 'box-sizing': 'border-box', background: '#e0eff3' },
  })
  return { version: 1, root: { id: 'workshop', type: 'section', children: cards } }
}

async function openStudioPreview(page: Page, doc: SigilDoc) {
  await page.addInitScript(
    (data) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(data)),
    doc,
  )
  await page.goto('/activity/')
  await button(page, '預覽').click()
}

async function openStudio(page: Page, doc: SigilDoc) {
  await openStudioPreview(page, doc)
  await button(page, '比較裝置').click()
  return compare(page)
}

// Read geometry from the host, since preview frames intentionally disallow scripts.
function reading(pane: Locator, section = '') {
  return pane.evaluate((el, section) => {
    const frame = el.querySelector('iframe')!
    const doc = frame.contentDocument!,
      scale = frame.getBoundingClientRect().width / frame.offsetWidth
    const x = (el.scrollLeft + el.clientWidth / 2) / scale
    const scroller = section
      ? doc.querySelector<HTMLElement>('[data-sigil-id="' + section + '"]')!
      : undefined
    const box = scroller?.getBoundingClientRect()
    const top = Math.max(0, box?.top ?? 0),
      bottom = Math.min(frame.clientHeight, box?.bottom ?? frame.clientHeight)
    const line = top + (bottom - top) / 4
    const node = doc.elementFromPoint(x, line)?.closest('[data-sigil-id]')
    const bounds = node?.getBoundingClientRect()
    return {
      id: node?.getAttribute('data-sigil-id'),
      progress: bounds?.height ? (line - bounds.top) / bounds.height : 0,
      x: el.scrollLeft,
      y: doc.scrollingElement!.scrollTop,
      nested: scroller?.scrollTop,
    }
  }, section)
}

async function scrollToCard(page: Page, pane: Locator, id: string, progress = 0.4) {
  const distance = () =>
    pane.evaluate(
      (el, { id, progress }) => {
        const frame = el.querySelector('iframe')!,
          scale = frame.getBoundingClientRect().width / frame.offsetWidth
        const rect = frame
          .contentDocument!.querySelector('[data-sigil-id="' + id + '"]')!
          .getBoundingClientRect()
        return (rect.top + rect.height * progress - frame.clientHeight / 4) * scale
      },
      { id, progress },
    )
  await pane.hover()
  // Firefox caps one wheel gesture to the viewport. Read the remaining distance after each move.
  for (let count = 0; count < 45; count++) {
    const delta = await distance()
    if (Math.abs(delta) < 3) break
    const before = (await reading(pane)).y
    await page.mouse.wheel(0, Math.round(Math.max(-420, Math.min(420, delta))))
    await expect.poll(async () => Math.abs((await reading(pane)).y - before)).toBeGreaterThan(0)
  }
  await expect.poll(async () => (await reading(pane)).id).toBe(id)
}

async function settle(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        ),
      ),
  )
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('device-compare-sync-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test('從長頁預覽開啟裝置比較，直接接續兩種版面的閱讀位置', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  const errors = await prepareDemo(page)
  await openStudioPreview(page, guide())
  const canvas = page.locator('.sigil-canvas-viewport')
  await scrollToCard(page, canvas, 'card-5')
  const source = await reading(canvas)
  const trigger = button(page, '比較裝置')
  await trigger.press('Enter')
  const dialog = compare(page)
  const [desktop, mobile] = [viewport(dialog, 0), viewport(dialog, 1)]
  const both = async () => Promise.all([reading(desktop), reading(mobile)])
  await expect.poll(async () => (await both()).map((pane) => pane.id)).toEqual(['card-5', 'card-5'])
  const positions = await both()
  expect(positions[1]!.y - positions[0]!.y).toBeGreaterThan(1000)
  for (const pane of positions) expect(Math.abs(pane.progress - source.progress)).toBeLessThan(0.04)
  await expect(button(dialog, '同步捲動')).toHaveAttribute('aria-pressed', 'false')
  await screenshot(page, info, 'open-at-reading-position')

  await desktop.press('Home')
  await expect.poll(async () => (await reading(desktop)).y).toBe(0)
  expect((await reading(mobile)).y).toBe(positions[1]!.y)
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  expect(await reading(canvas)).toEqual(source)
  expect(errors).toEqual([])
})

test('兩欄在不同長度的草稿中對到同一段，保留閱讀進度、水平位置與獨立模式', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1100, height: 780 })
  const errors = await prepareDemo(page),
    dialog = await openStudio(page, guide())
  const desktop = viewport(dialog, 0),
    mobile = viewport(dialog, 1),
    sync = button(dialog, '同步捲動')
  await expect(sync).toHaveAttribute('aria-pressed', 'false')
  await button(dialog, '原尺寸').click()
  await desktop.press('ArrowRight')
  const pan = (await reading(desktop)).x
  expect(pan).toBeGreaterThan(20)
  await scrollToCard(page, mobile, 'card-5')
  expect((await reading(desktop)).y).toBe(0)
  await sync.press('Space')
  await expect(sync).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => (await reading(desktop)).id).toBe('card-5')
  const source = await reading(mobile),
    other = await reading(desktop)
  expect(Math.abs(other.progress - source.progress)).toBeLessThan(0.035)
  expect(source.y - other.y).toBeGreaterThan(1800)
  expect(other.x).toBe(pan)
  await expect(sync).toBeFocused()
  await scrollToCard(page, desktop, 'card-2', 0.65)
  await expect.poll(async () => (await reading(mobile)).id).toBe('card-2')
  expect(
    Math.abs((await reading(mobile)).progress - (await reading(desktop)).progress),
  ).toBeLessThan(0.035)
  const beforeKey = (await reading(mobile)).y
  await desktop.press('ArrowDown')
  await expect.poll(async () => (await reading(mobile)).y).toBeGreaterThan(beforeKey + 35)
  await expect(desktop).toBeFocused()

  await scrollToCard(page, mobile, 'mobile-map', 0.45)
  const status = dialog.locator('.sigil-compare-pane').first().getByRole('status')
  await expect(status).toHaveText('此處沒有可同步顯示的元件。')
  const desktopBeforeHidden = await reading(desktop)
  await scrollToCard(page, mobile, 'mobile-map', 0.58)
  await settle(page)
  const unmatched = await reading(desktop)
  expect(unmatched.y).toBe(desktopBeforeHidden.y)
  await expect(status).toBeVisible()
  await scrollToCard(page, mobile, 'card-4')
  await expect.poll(async () => (await reading(desktop)).id).toBe('card-4')
  await expect(status).toBeHidden()
  await sync.click()
  const independent = await reading(desktop)
  await scrollToCard(page, mobile, 'card-6')
  await settle(page)
  expect((await reading(desktop)).y).toBe(independent.y)
  expect((await reading(desktop)).x).toBe(pan)
  await info.attach('synchronized-cards', {
    body: JSON.stringify({
      mobile: source,
      desktop: other,
      desktopBeforeHidden,
      unmatched,
      desktopAfterDisabling: independent,
    }),
    contentType: 'application/json',
  })
  expect(errors).toEqual([])
})

test('活動頁從單欄照片對到桌面雙欄，切換縮放與平板仍保留同張照片的閱讀點', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1260, height: 690 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await button(page, '預覽').click()
  await button(page, '比較裝置').click()
  const dialog = compare(page),
    desktop = viewport(dialog, 0),
    mobile = viewport(dialog, 1)
  await scrollToCard(page, mobile, 'activity-image', 0.55)
  await button(dialog, '同步捲動').click()
  async function photoProgress(pane: Locator) {
    return pane.evaluate((el) => {
      const frame = el.querySelector('iframe')!
      const rect = frame
        .contentDocument!.querySelector('[data-sigil-id="activity-image"]')!
        .getBoundingClientRect()
      return (frame.clientHeight / 4 - rect.top) / rect.height
    })
  }
  const original = await photoProgress(mobile)
  expect(original).toBeGreaterThan(0.35)
  expect(original).toBeLessThan(0.7)
  await expect
    .poll(async () => Math.abs((await photoProgress(desktop)) - original))
    .toBeLessThan(0.04)
  await screenshot(page, info, 'studio')
  await button(dialog, '原尺寸').click()
  await expect
    .poll(async () => Math.abs((await photoProgress(mobile)) - original))
    .toBeLessThan(0.04)
  await expect
    .poll(async () => Math.abs((await photoProgress(desktop)) - original))
    .toBeLessThan(0.04)
  await dialog.getByRole('combobox', { name: '第一個預覽裝置' }).selectOption('tablet')
  await expect
    .poll(async () => Math.abs((await photoProgress(mobile)) - original))
    .toBeLessThan(0.04)
  await expect
    .poll(async () => Math.abs((await photoProgress(desktop)) - original))
    .toBeLessThan(0.04)
  await expect(button(dialog, '同步捲動')).toHaveAttribute('aria-pressed', 'true')
  expect(errors).toEqual([])
})

test('英文嵌入版保留同步設定並返回剛編輯的欄位，新開比較仍可獨立捲動', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?named-link=1')
  await button(page, 'Preview').press('Enter')
  await button(page, 'Compare devices').press('Enter')
  const dialog = compare(page),
    sync = button(dialog, 'Sync scrolling')
  await expect(sync).toHaveAttribute('aria-pressed', 'false')
  await sync.press('Space')
  await expect(sync).toHaveAttribute('aria-pressed', 'true')
  await button(dialog, 'Select component to edit').click()
  const mobile = viewport(dialog, 1)
  await mobile.focus()
  await mobile.press('End')
  const point = await mobile.evaluate((el) => {
    const frame = el.querySelector('iframe')!,
      target = frame.contentDocument!.querySelector('#fees')!.getBoundingClientRect()
    const outer = frame.getBoundingClientRect(),
      region = el.getBoundingClientRect(),
      scale = outer.width / frame.offsetWidth
    const left = Math.max(region.left, outer.left + target.left * scale),
      right = Math.min(region.right, outer.left + target.right * scale)
    const top = Math.max(region.top, outer.top + target.top * scale),
      bottom = Math.min(region.bottom, outer.top + target.bottom * scale)
    if (right <= left || bottom <= top) throw new Error('The end link should be visible')
    return {
      x: (left + right) / 2,
      y: (top + bottom) / 2,
      relativeTop: target.top / frame.clientHeight,
    }
  })
  expect(point.relativeTop).toBeGreaterThan(0.65)
  await page.mouse.click(point.x, point.y)
  await expect(dialog).toHaveCount(0)
  await expect(page.frameLocator('.sigil-canvas-iframe').locator('#fees')).toHaveAttribute(
    'data-sigil-selected',
    '1',
  )
  const margin = page.locator('.sigil-sdk-settings input[data-style-property="margin"]')
  await margin.fill('2200px 0 0')
  await margin.press('Enter')
  await expect(page.frameLocator('.sigil-canvas-iframe').locator('#fees')).toHaveCSS(
    'margin-top',
    '2200px',
  )
  const back = button(page, 'Return to device comparison')
  await back.press('Enter')
  await expect(sync).toHaveAttribute('aria-pressed', 'true')
  await expect(mobile).toBeFocused()
  const link = (pane: Locator) =>
    pane.evaluate((el) => {
      const frame = el.querySelector('iframe')!,
        node = frame.contentDocument!.querySelector<HTMLElement>('#fees')!,
        box = node.getBoundingClientRect()
      return {
        visiblePx: Math.min(frame.clientHeight, box.bottom) - Math.max(0, box.top),
        y: frame.contentWindow!.scrollY,
        margin: frame.contentWindow!.getComputedStyle(node).marginTop,
      }
    })
  const desktop = viewport(dialog, 0)
  await expect.poll(async () => (await link(desktop)).visiblePx).toBeGreaterThan(12)
  await expect.poll(async () => (await link(mobile)).visiblePx).toBeGreaterThan(12)
  const desktopLink = await link(desktop),
    mobileLink = await link(mobile)
  expect(mobileLink.margin).toBe('2200px')
  expect(mobileLink.y - desktopLink.y).toBeGreaterThan(700)
  await info.attach('return-to-picked-link', {
    body: JSON.stringify({
      beforeTopFraction: point.relativeTop,
      desktop: desktopLink,
      mobile: mobileLink,
    }),
    contentType: 'application/json',
  })
  await page.keyboard.press('Escape')
  await expect(back).toBeFocused()
  await button(page, 'Preview').press('Enter')
  await button(page, 'Compare devices').press('Enter')
  await expect(sync).toHaveAttribute('aria-pressed', 'false')
  expect(errors).toEqual([])
})

function nestedGuide(): SigilDoc {
  return {
    version: 1,
    root: {
      id: 'main',
      type: 'section',
      children: [
        {
          id: 'heading',
          type: 'text',
          tagName: 'h1',
          content: '工作坊場次',
          style: { margin: '0', height: '40px', 'font-size': '22px' },
        },
        {
          id: 'schedule',
          type: 'section',
          style: { height: '154px', overflow: 'auto' },
          children: Array.from({ length: 15 }, (_, i) => ({
            id: 'slot-' + i,
            type: 'text',
            tagName: 'p',
            content: '第 ' + (i + 1) + ' 場｜版畫工作坊',
            style: { height: '64px', margin: '0', background: i % 2 ? '#e6edea' : '#f6ecdf' },
            responsiveStyles: { mobile: { height: '96px' } },
          })),
        },
        { id: 'footer', type: 'text', content: '入場與材料須知', style: { height: '110vh' } },
      ],
    },
  }
}

test.describe('320 px 觸控裝置', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })
  test('從窄版預覽開啟比較時，兩欄都顯示內層清單正在閱讀的場次', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await openStudioPreview(page, nestedGuide())
    const live = page.locator('.sigil-canvas-iframe')
    const source = await live.evaluate((el: HTMLIFrameElement) => {
      const doc = el.contentDocument!
      const schedule = doc.querySelector<HTMLElement>('[data-sigil-id="schedule"]')!
      schedule.scrollTop = 410
      const rect = schedule.getBoundingClientRect()
      const x = Math.min(el.clientWidth, rect.right) / 2
      const y = el.clientHeight * 0.25
      const hit = doc.elementFromPoint(x, y)?.closest('[data-sigil-id]')
      return { id: hit?.getAttribute('data-sigil-id'), page: doc.scrollingElement!.scrollTop }
    })
    expect(source.page).toBe(0)
    expect(source.id).toMatch(/^slot-(?:[4-9]|1[0-4])$/)
    await button(page, '比較裝置').tap()
    const dialog = compare(page)
    const visible = (pane: Locator) =>
      pane.evaluate((el, id) => {
        const frame = el.querySelector('iframe')!
        const doc = frame.contentDocument!
        const node = doc.querySelector<HTMLElement>('[data-sigil-id="' + id + '"]')!
        const list = node.parentElement!
        const rect = node.getBoundingClientRect()
        const clip = list.getBoundingClientRect()
        const visibleHeight =
          Math.min(rect.bottom, clip.bottom, frame.clientHeight) - Math.max(0, rect.top, clip.top)
        return list.scrollTop > 0 && visibleHeight > 8
      }, source.id)
    await expect
      .poll(() => Promise.all([visible(viewport(dialog, 0)), visible(viewport(dialog, 1))]))
      .toEqual([true, true])
    await screenshot(page, info, 'open-at-nested-session-320')
    await button(dialog, '關閉').tap()
    await expect(dialog).toBeHidden()
    expect(
      await live.evaluate(
        (el: HTMLIFrameElement) =>
          el.contentDocument!.querySelector('[data-sigil-id="schedule"]')!.scrollTop,
      ),
    ).toBe(410)
    expect(errors).toEqual([])
  })

  test('上下欄內層場次清單可雙向對齊，關閉後回到獨立閱讀', async ({ page, browserName }, info) => {
    const errors = await prepareDemo(page)
    const dialog = await openStudio(page, nestedGuide()),
      sync = button(dialog, '同步捲動')
    await button(dialog, '原尺寸').tap()
    await sync.tap()
    const top = viewport(dialog, 0),
      bottom = viewport(dialog, 1)
    const wheel = async (pane: Locator, dy: number) => {
      const p = await nestedPoint(pane)
      await page.mouse.move(p.x, p.y)
      await page.mouse.wheel(0, dy)
    }
    async function nestedPoint(pane: Locator) {
      return pane.evaluate((el) => {
        const frame = el.querySelector('iframe')!,
          rect = frame.getBoundingClientRect(),
          region = el.getBoundingClientRect(),
          scale = rect.width / frame.offsetWidth
        const list = frame
          .contentDocument!.querySelector('[data-sigil-id="schedule"]')!
          .getBoundingClientRect()
        return {
          x: region.left + region.width / 2,
          y: rect.top + (list.top + list.height * 0.7) * scale,
        }
      })
    }
    if (browserName === 'chromium') {
      const cdp = await page.context().newCDPSession(page),
        origin = await nestedPoint(bottom)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [origin] })
      for (let i = 1; i <= 8; i++)
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: origin.x, y: origin.y - i * 10 }],
        })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await cdp.detach()
      await expect.poll(async () => (await reading(bottom, 'schedule')).nested).toBeGreaterThan(35)
    }
    await wheel(bottom, 360)
    await expect.poll(async () => (await reading(bottom, 'schedule')).nested).toBeGreaterThan(300)
    await expect
      .poll(async () => (await reading(top, 'schedule')).id)
      .toBe((await reading(bottom, 'schedule')).id)
    const a = await reading(top, 'schedule'),
      b = await reading(bottom, 'schedule')
    expect(a.nested).toBeGreaterThan(180)
    expect(Math.abs(a.nested! - b.nested!)).toBeGreaterThan(80)
    expect(Math.abs(a.progress - b.progress)).toBeLessThan(0.06)
    await screenshot(page, info, 'compact')
    await wheel(top, 190)
    await expect
      .poll(async () => (await reading(top, 'schedule')).nested)
      .toBeGreaterThan(a.nested! + 100)
    await expect
      .poll(async () => (await reading(bottom, 'schedule')).id)
      .toBe((await reading(top, 'schedule')).id)
    await sync.tap()
    const untouched = await reading(top, 'schedule')
    await wheel(bottom, 190)
    await settle(page)
    expect((await reading(top, 'schedule')).nested).toBe(untouched.nested)
    expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBe(320)
    await info.attach('nested-lists', {
      body: JSON.stringify({ desktop: a, mobile: b, trustedSwipe: browserName === 'chromium' }),
      contentType: 'application/json',
    })
    expect(errors).toEqual([])
  })
})
