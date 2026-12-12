import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

test.use({
  viewport: { width: 1440, height: 900 },
  trace: { mode: 'retain-on-failure', snapshots: false },
})

const frame = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const item = (page: Page, id: string) => frame(page).locator('[data-sigil-id="' + id + '"]')
const row = (page: Page, id: string) =>
  page.locator('[role="treeitem"][data-layer-id="' + id + '"]')
const insert = (page: Page) => page.getByRole('button', { name: 'Insert Note', exact: true })
const label = (page: Page) => row(page, 'source').locator('.sigil-layer-label')
const source = (id: string, title: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'p',
  name: title,
  content: title,
  style: {
    margin: '0',
    padding: '20px',
    background: '#e0e7ff',
    color: '#312e81',
    'font-weight': '600',
  },
})
const section = (
  id: string,
  name: string,
  children: ComponentNode[],
  style: ComponentNode['style'] = {},
): ComponentNode => ({
  id,
  name,
  type: 'section',
  tagName: 'section',
  children,
  style,
})
const cards = Array.from({ length: 12 }, (_, i): ComponentNode => ({
  ...source('card-' + i, 'Chapter ' + (i + 1)),
  style: {
    height: '60px',
    margin: '0',
    padding: '0 18px',
    'line-height': '60px',
    flex: '0 0 144px',
    background: i % 2 ? '#f1f5f9' : '#e0f2fe',
    color: '#0c4a6e',
  },
}))
async function setup(page: Page, block: ComponentNode, studio = false) {
  const errors = await prepareDemo(page)
  await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&insert-blocks')
  await page.evaluate(
    (children) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children })
    },
    [source('source', 'Introduction'), block],
  )
  await expect(item(page, 'source')).toBeVisible()
  return errors
}
async function undo(page: Page) {
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
    ),
  ).toBe(true)
}
async function move(page: Page, locator: Locator, fx = 0.5, fy = 0.5) {
  const box = (await locator.boundingBox())!
  await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy, { steps: 5 })
}
async function start(page: Page, locator: Locator) {
  await move(page, locator)
  await page.mouse.down()
}
const scrollY = (locator: Locator) => locator.evaluate((el) => el.scrollTop)
const childrenOf = (locator: Locator) => locator.locator(':scope > [data-sigil-id]')

test('捲到卡片底部會更新游標下的插入位置，放開後可一次復原', async ({ page }, info) => {
  const errors = await setup(
    page,
    section('list', 'Table of contents', cards, {
      height: '240px',
      overflow: 'auto',
      margin: '36px 0',
    }),
  )
  await page.getByRole('combobox', { name: 'Editing zoom' }).selectOption('1.25')
  const list = item(page, 'list')
  await start(page, item(page, 'source'))
  await move(page, list, 0.5, 0.96)
  await expect.poll(() => scrollY(list)).toBeGreaterThan(40)
  const arrow = frame(page).locator('[data-sigil-drag-scroll]')
  await expect(arrow).toBeVisible()
  await expect(frame(page).locator('[data-sigil-hover]')).toHaveCount(0)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('nested-drag.png') })
  await expect
    .poll(() => list.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight))
    .toBeLessThan(1)
  await expect(page.locator('.sigil-drag-feedback span')).toHaveText('After Chapter 12')
  await expect(arrow).toHaveCount(0)
  await page.mouse.up()
  await expect(childrenOf(list).last()).toHaveText('Introduction')
  await undo(page)
  await expect(childrenOf(list)).toHaveCount(12)
  expect(errors).toEqual([])
})

test('水平捲動只跟隨內層卡片，移回中央即停止，Esc 不新增區塊', async ({ page }) => {
  const errors = await setup(
    page,
    section('strip', 'Chapters', cards, {
      display: 'flex',
      overflow: 'auto',
      width: '360px',
      margin: '48px 0',
    }),
  )
  const strip = item(page, 'strip')
  const scrollX = () => strip.evaluate((el) => el.scrollLeft)
  await start(page, insert(page))
  await move(page, strip, 0.985)
  await move(page, strip)
  await page.waitForTimeout(240)
  expect(await scrollX()).toBe(0)
  await move(page, strip, 0.985)
  await expect.poll(scrollX).toBeGreaterThan(60)
  await move(page, strip)
  const stopped = await scrollX()
  await page.waitForTimeout(280)
  expect(await scrollX()).toBe(stopped)
  await move(page, strip, 0.01)
  await expect.poll(scrollX).toBeLessThan(stopped)
  await page.keyboard.press('Escape')
  const canceled = await scrollX()
  await page.mouse.up()
  await page.waitForTimeout(200)
  expect(await scrollX()).toBe(canceled)
  await expect(childrenOf(strip)).toHaveCount(12)
  expect(errors).toEqual([])
})

for (const contain of [true, false]) {
  test(
    'Studio 從被裁切的邊緣捲動內層，到底後' + (contain ? '留在原位' : '接續捲動外層'),
    async ({ page }) => {
      const list = section('list', 'Schedule', cards, {
        height: '300px',
        overflow: 'auto',
        'overscroll-behavior-y': contain ? 'contain' : 'auto',
      })
      const errors = await setup(
        page,
        section('panel', 'Programme', [list, source('end', 'Closing time')], {
          height: '180px',
          overflow: 'auto',
          margin: '24px 0',
        }),
        true,
      )
      const inner = item(page, 'list')
      const outer = item(page, 'panel')
      await start(page, item(page, 'source'))
      await move(page, outer, 0.5, 0.93)
      await expect.poll(() => scrollY(inner)).toBeGreaterThan(30)
      expect(await scrollY(outer)).toBe(0)
      const box = (await outer.boundingBox())!
      const marker = (await frame(page).locator('[data-sigil-drop-indicator]').boundingBox())!
      expect(marker.y + marker.height / 2).toBeLessThanOrEqual(box.y + box.height + 1)
      await expect
        .poll(() => inner.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight))
        .toBeLessThan(1)
      if (contain) {
        await expect(frame(page).locator('[data-sigil-drag-scroll]')).toHaveCount(0)
        expect(await scrollY(outer)).toBe(0)
      } else await expect.poll(() => scrollY(outer)).toBeGreaterThan(40)
      await page.keyboard.press('Escape')
      await page.mouse.up()
      await expect(frame(page).locator('[data-sigil-drag-scroll]')).toHaveCount(0)
      await expect(childrenOf(inner)).toHaveCount(12)
      expect(errors).toEqual([])
    },
  )
}

test.describe('320 px touch', () => {
  test.use({ viewport: { width: 320, height: 760 }, hasTouch: true })
  test('從把手拖到清單底部，手指停住時捲動，取消後停止', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Touch sequences use Chromium CDP.')
    const errors = await setup(
      page,
      section('list', 'Chapters', cards, { height: '136px', overflow: 'auto', margin: '16px 0' }),
    )
    const list = item(page, 'list')
    const box = (await item(page, 'source').boundingBox())!
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
    const handle = page.getByRole('button', { name: 'Drag to move component', exact: true })
    await expect(handle).toBeVisible()
    const start = (await handle.boundingBox())!
    const panel = (await list.boundingBox())!
    const viewport = (await page.locator('.sigil-canvas-viewport').boundingBox())!
    const bottom = Math.min(viewport.y + viewport.height, panel.y + panel.height)
    const session = await page.context().newCDPSession(page)
    try {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: start.x + start.width / 2, y: start.y + start.height / 2 }],
      })
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: panel.x + panel.width / 2, y: bottom - 12 }],
      })
      await expect.poll(() => scrollY(list)).toBeGreaterThan(40)
      await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
      await expect(frame(page).locator('[data-sigil-drag-scroll]')).toHaveCount(0)
      const y = await scrollY(list)
      await page.waitForTimeout(200)
      expect(await scrollY(list)).toBe(y)
      await expect(childrenOf(list)).toHaveCount(12)
      expect(errors).toEqual([])
    } finally {
      await session.detach()
    }
  })
})

test('從裝置比較回到高畫布，拖曳至視窗下緣可看到原本畫面外的元件', async ({ page }) => {
  const errors = await setup(
    page,
    section('list', 'Chapters', [
      section('space', 'Spacer', [], { height: '910px' }),
      source('title', 'Workshop checklist'),
    ]),
  )
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Preview').click()
  await button('Compare devices').click()
  const compare = page.getByRole('dialog', { name: 'Compare devices' })
  await compare.getByRole('button', { name: /^First preview size/ }).click()
  const form = page.getByRole('dialog', { name: 'First preview size', exact: true })
  await form.getByRole('spinbutton', { name: 'Width (px)' }).fill('640')
  await form.getByRole('spinbutton', { name: 'Height (px)' }).fill('1200')
  await form.getByRole('button', { name: 'Apply', exact: true }).click()
  await button('Select component to edit').click()
  await button('Find a component').click()
  const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
  const query = finder.getByRole('combobox')
  await query.fill('640px Introduction')
  await expect(finder.getByRole('option')).toHaveCount(1)
  await query.press('Enter')
  await expect(compare).toBeHidden()
  await page.getByRole('combobox', { name: 'Editing zoom' }).selectOption('1')
  const viewport = page.locator('.sigil-canvas-viewport')
  await expect(viewport).toHaveCSS('overflow-y', 'auto')
  const target = item(page, 'title')
  await expect(target).not.toBeInViewport()
  await start(page, item(page, 'source'))
  await move(page, viewport, 0.5, 0.98)
  await expect.poll(() => scrollY(viewport)).toBeGreaterThan(130)
  await expect
    .poll(() => viewport.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop))
    .toBeLessThan(1)
  await expect(target).toBeInViewport({ ratio: 1 })
  await move(page, target, 0.5, 0.82)
  await expect(page.locator('.sigil-drag-feedback span')).toHaveText('After Workshop checklist')
  await page.mouse.up()
  await expect(childrenOf(item(page, 'list')).last()).toHaveText('Introduction')
  await undo(page)
  await expect(childrenOf(item(page, 'list')).last()).toHaveText('Workshop checklist')
  expect(errors).toEqual([])
})

async function collapsed(page: Page) {
  const errors = await setup(
    page,
    section('group', 'Programme', [
      section('part', 'Morning', [source('intro', 'Registration'), source('break', 'Tea break')]),
      { ...section('locked', 'Staff only', [source('private', 'Keys')]), locked: true },
    ]),
  )
  const collapse = async (id: string) => {
    const target = row(page, id)
    if ((await target.getAttribute('aria-expanded')) === 'true')
      await target.locator('[data-layer-action="toggle"]').click()
    await expect(target).toHaveAttribute('aria-expanded', 'false')
  }
  if ((await row(page, 'group').getAttribute('aria-expanded')) === 'false')
    await row(page, 'group').locator('[data-layer-action="toggle"]').click()
  await collapse('part')
  await collapse('locked')
  await collapse('group')
  return errors
}

test('離開中央和移到鎖定列會取消展開，原本展開的分支保持開啟', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = await collapsed(page)
  const group = row(page, 'group')
  const part = row(page, 'part')
  await group.locator('[data-layer-action="toggle"]').click()
  await start(page, item(page, 'source'))
  await move(page, part)
  await expect(part).toHaveAttribute('data-layer-expanding', '')
  expect(await part.evaluate((el) => getComputedStyle(el, '::after').animationName)).toBe('none')
  await move(page, part, 0.5, 0.85)
  await expect(part).toHaveAttribute('data-layer-drop', 'after')
  await expect(page.locator('[data-layer-expanding]')).toHaveCount(0)
  await move(page, row(page, 'locked'))
  await expect(page.locator('.sigil-drag-feedback')).toHaveAttribute('data-placement', 'invalid')
  await page.waitForTimeout(750)
  await expect(row(page, 'locked')).toHaveAttribute('aria-expanded', 'false')
  await expect(part).toHaveAttribute('aria-expanded', 'false')
  await move(page, part)
  await expect(row(page, 'intro')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  await expect(part).toHaveAttribute('aria-expanded', 'false')
  expect(errors).toEqual([])
})

test('停在收合圖層可逐層展開，切換 Alt 保留位置，取消時還原', async ({ page }, info) => {
  const errors = await collapsed(page)
  await start(page, label(page))
  await move(page, row(page, 'group'))
  await expect(row(page, 'group')).toHaveAttribute('data-layer-drop', 'inside')
  await expect(row(page, 'part')).toBeVisible({ timeout: 2500 })
  await move(page, row(page, 'part'))
  await expect(row(page, 'part')).toHaveAttribute('data-layer-expanding', '')
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('layer-hover.png') })
  await expect(row(page, 'intro')).toBeVisible()
  const hint = (await page.locator('.sigil-drag-feedback').boundingBox())!
  const child = (await row(page, 'intro').boundingBox())!
  expect(hint.x + hint.width).toBeLessThan(child.x)
  await move(page, row(page, 'break'), 0.5, 0.15)
  await page.keyboard.down('Alt')
  await expect(row(page, 'break')).toHaveAttribute('data-layer-drop', 'before')
  await page.keyboard.up('Alt')
  await expect(row(page, 'break')).toHaveAttribute('data-layer-drop', 'before')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(row(page, 'group')).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('[data-layer-expanding],[data-layer-drop]')).toHaveCount(0)
  await expect(childrenOf(item(page, 'part'))).toHaveText(['Registration', 'Tea break'])
  expect(errors).toEqual([])
})

test('區塊庫拖入原本隱藏的子圖層，放開後保留路徑', async ({ page }) => {
  const errors = await collapsed(page)
  await start(page, insert(page))
  await move(page, row(page, 'group'))
  await expect(row(page, 'part')).toBeVisible({ timeout: 2500 })
  await move(page, row(page, 'part'))
  await expect(row(page, 'intro')).toBeVisible()
  await move(page, row(page, 'break'), 0.5, 0.16)
  await expect(row(page, 'break')).toHaveAttribute('data-layer-drop', 'before')
  await page.mouse.up()
  await expect(childrenOf(item(page, 'part'))).toHaveText([
    'Registration',
    'Bring a notebook',
    'Tea break',
  ])
  await expect(row(page, 'break')).toBeVisible()
  await undo(page)
  await expect(childrenOf(item(page, 'part'))).toHaveText(['Registration', 'Tea break'])
  expect(errors).toEqual([])
})

test('Alt 複製只保留目的地的展開路徑，略過的分支會自動收回', async ({ page }) => {
  const errors = await collapsed(page)
  await start(page, item(page, 'source'))
  await move(page, row(page, 'group'))
  await expect(row(page, 'part')).toBeVisible()
  await move(page, row(page, 'part'))
  await expect(row(page, 'intro')).toBeVisible()
  await page.keyboard.down('Alt')
  await move(page, row(page, 'part'), 0.5, 0.84)
  await expect(row(page, 'part')).toHaveAttribute('data-layer-drop', 'after')
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(row(page, 'group')).toHaveAttribute('aria-expanded', 'true')
  await expect(row(page, 'part')).toHaveAttribute('aria-expanded', 'false')
  await expect(childrenOf(item(page, 'group')).nth(1)).toHaveText('Introduction')
  await expect(item(page, 'source')).toBeVisible()
  await undo(page)
  await expect(childrenOf(item(page, 'group'))).toHaveCount(2)
  expect(errors).toEqual([])
})
