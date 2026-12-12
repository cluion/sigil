import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

test.use({
  viewport: { width: 1440, height: 900 },
  trace: { mode: 'retain-on-failure', snapshots: false },
})
const frame = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const el = (page: Page, id: string) => frame(page).locator('[data-sigil-id="' + id + '"]')
const indicator = (page: Page) => frame(page).locator('[data-sigil-drop-indicator]')
const ghost = (page: Page) => page.locator('.sigil-drag-feedback')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const card = (id: string, text: string, color: string): ComponentNode => ({
  id,
  name: text,
  type: 'text',
  tagName: 'p',
  content: text,
  style: {
    margin: '0',
    padding: '20px 8px',
    background: color,
    'text-align': 'center',
    'border-radius': '10px',
    'font-weight': '600',
    color: '#172554',
    flex: '1 1 0',
  },
})
const steps = [
  card('one', 'Inking', '#ccfbf1'),
  card('two', 'Printing', '#dbeafe'),
  card('three', 'Drying', '#ffedd5'),
]
const from = card('label', 'Mixing', '#ede9fe')

async function setup(page: Page, style: ComponentNode['style'], items = steps, sources = [from]) {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks&canvas-upload')
  const children: ComponentNode[] = [
    ...sources,
    {
      id: 'row',
      name: 'Workshop',
      type: 'section',
      tagName: 'section',
      style: {
        padding: '22px',
        margin: '20px 0',
        gap: '24px',
        background: '#f1f5f9',
        'border-radius': '14px',
        ...style,
      },
      children: items,
    },
  ]
  await page.evaluate((nodes) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: nodes })
  }, children)
  await expect(el(page, 'row')).toBeVisible()
  return errors
}
async function order(page: Page) {
  return el(page, 'row').locator(':scope > [data-sigil-id]').allTextContents()
}
async function undo(page: Page) {
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
    ),
  ).toBe(true)
}
async function start(page: Page, source: Locator) {
  const box = (await source.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
}
async function gap(page: Page, a = 'one', b = 'two', horizontal = true) {
  const prev = (await el(page, a).boundingBox())!
  const next = (await el(page, b).boundingBox())!
  return horizontal
    ? {
        x: (prev.x + next.x + (prev.x < next.x ? prev.width : next.width)) / 2,
        y: next.y + next.height / 2,
      }
    : {
        x: next.x + next.width / 2,
        y: (prev.y + next.y + (prev.y < next.y ? prev.height : next.height)) / 2,
      }
}
async function expectMarker(page: Page, center: number, horizontal = true) {
  const line = indicator(page)
  await expect(line).toBeVisible()
  const box = (await line.boundingBox())!
  const mid = horizontal ? box.x + box.width / 2 : box.y + box.height / 2
  expect(Math.abs(mid - center)).toBeLessThan(1.6)
  expect(horizontal ? box.width : box.height).toBeLessThan(7)
  expect(horizontal ? box.height : box.width).toBeGreaterThan(35)
}

test('拖到橫排卡片間隙，顯示正確位置，放開後可復原', async ({ page }, info) => {
  const errors = await setup(page, { display: 'flex' })
  const point = await gap(page)
  await start(page, el(page, 'label'))
  await page.mouse.move(point.x, point.y, { steps: 8 })
  await expect(ghost(page).locator('span')).toHaveText('Before Printing')
  await expectMarker(page, point.x)
  expect(await order(page)).toEqual(['Inking', 'Printing', 'Drying'])
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('canvas-gap.png') })
  await page.mouse.up()
  await expect.poll(() => order(page)).toEqual(['Inking', 'Mixing', 'Printing', 'Drying'])
  await expect(indicator(page)).toHaveCount(0)
  await expect(el(page, 'label')).toHaveAttribute('data-sigil-selected', '1')
  await undo(page)
  expect(await order(page)).toEqual(['Inking', 'Printing', 'Drying'])
  expect(errors).toEqual([])
})

test('Studio 可在主視覺和活動資訊間直接新增區塊，取消後再用鍵盤回到原位', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const infoCard = el(page, 'activity-info')
  await expect(el(page, 'activity-image')).toHaveJSProperty('naturalWidth', 1200)
  await infoCard.evaluate(async (node) => {
    node.scrollIntoView({ block: 'center' })
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    )
  })
  const pos = await gap(page, 'activity-hero', 'activity-info', false)
  await page.mouse.move(pos.x, pos.y)
  const add = button(page, '在「活動資訊」之前新增區塊')
  await expect(add).toBeVisible()
  const line = (await page.locator('.sigil-insert-line').boundingBox())!
  expect(Math.abs(line.y - pos.y)).toBeLessThan(1.6)
  const hit = (await add.boundingBox())!
  await page.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2, { steps: 6 })
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('studio-insert-gap.png') })
  await add.click()
  const panel = page.locator('.sigil-blocks-panel')
  await expect(panel.getByRole('combobox', { name: '插入位置' })).toHaveValue('before')
  await panel.getByRole('button', { name: '取消', exact: true }).click()
  await expect(add).toBeFocused()
  await expect(button(page, '存檔')).toBeDisabled()
  await add.press('Enter')
  await expect(
    panel.getByRole('status').filter({ hasText: '插入於「活動資訊」之前' }),
  ).toBeVisible()
  await panel.getByRole('button', { name: '取消', exact: true }).click()
  expect(errors).toEqual([])
})

test('縮放格線換列處，加號和區塊庫拖放都插在下一列第一張之前', async ({ page }) => {
  const errors = await setup(page, { display: 'grid', 'grid-template-columns': '1fr 1fr' }, [
    ...steps,
    card('four', 'Packing', '#fef3c7'),
  ])
  await page.getByRole('combobox', { name: 'Editing zoom' }).selectOption('1.25')
  const pos = await gap(page, 'two', 'four', false)
  await page.mouse.move(pos.x, pos.y)
  const add = page.locator('[data-canvas-insert]')
  await expect(add).toHaveAttribute('data-anchor-id', 'three')
  await expect(add).toHaveAttribute('data-position', 'before')
  const line = (await page.locator('.sigil-insert-line').boundingBox())!
  expect(Math.abs(line.y - pos.y)).toBeLessThan(1.6)
  await add.click()
  const position = page.getByRole('combobox', { name: 'Insertion position' })
  await expect(position).toHaveValue('before')
  await button(page, 'Insert Note').click()
  const expected = ['Inking', 'Printing', 'Bring a notebook', 'Drying', 'Packing']
  await expect.poll(() => order(page)).toEqual(expected)
  await undo(page)
  await expect(position).toBeHidden()
  await start(page, button(page, 'Insert Note'))
  const drop = await gap(page, 'one', 'three', false)
  await page.mouse.move(drop.x, drop.y, { steps: 8 })
  await expect(ghost(page).locator('span')).toHaveText('Before Drying')
  await expect(ghost(page).locator('small')).toHaveText('24 px apart')
  await expectMarker(page, drop.y, false)
  await page.mouse.up()
  await expect.poll(() => order(page)).toEqual(expected)
  expect(errors).toEqual([])
})

for (const [direction, axis] of [
  ['row-reverse', 'ltr'],
  ['row', 'rtl'],
  ['column-reverse', 'ltr'],
] as const) {
  test('Flex 反向插入與複製 ' + direction + ' ' + axis, async ({ page }) => {
    const errors = await setup(page, {
      display: 'flex',
      'flex-direction': direction,
      direction: axis,
    })
    const horizontal = direction.startsWith('row')
    const box = (await el(page, 'two').boundingBox())!
    const point = await gap(page, 'one', 'two', horizontal)
    await page.keyboard.down('Alt')
    await start(page, el(page, 'label'))
    await page.mouse.move(
      box.x + box.width * (horizontal ? 0.75 : 0.05),
      box.y + box.height * (horizontal ? 0.05 : 0.75),
      { steps: 8 },
    )
    await expect(ghost(page).locator('span')).toHaveText('Before Printing')
    await expectMarker(page, horizontal ? box.x + box.width : box.y + box.height, horizontal)
    await page.mouse.move(point.x, point.y)
    await expectMarker(page, horizontal ? point.x : point.y, horizontal)
    await expect(ghost(page).locator('strong')).toHaveText('Copy Mixing')
    await page.mouse.up()
    await page.keyboard.up('Alt')
    await expect.poll(() => order(page)).toEqual(['Inking', 'Mixing', 'Printing', 'Drying'])
    await expect(el(page, 'label')).toBeVisible()
    await expect(el(page, 'row').locator('[data-sigil-id="label"]')).toHaveCount(0)
    await undo(page)
    expect(await order(page)).toEqual(['Inking', 'Printing', 'Drying'])
    expect(errors).toEqual([])
  })
}

test('同層移動依移除後的索引排序，放開前鎖定容器會取消', async ({ page }) => {
  const errors = await setup(page, { display: 'flex', 'flex-direction': 'column' })
  const point = await gap(page, 'two', 'three', false)
  const drag = async () => {
    await start(page, el(page, 'one'))
    await page.mouse.move(point.x, point.y, { steps: 6 })
    await expect(ghost(page).locator('span')).toHaveText('Before Drying')
    await expectMarker(page, point.y, false)
  }
  await drag()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await order(page)).toEqual(['Inking', 'Printing', 'Drying'])
  await drag()
  await page.mouse.up()
  await expect.poll(() => order(page)).toEqual(['Printing', 'Inking', 'Drying'])
  await undo(page)
  await drag()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('row', { locked: true }),
  )
  await page.mouse.up()
  await expect(ghost(page)).toHaveCount(0)
  expect(await order(page)).toEqual(['Inking', 'Printing', 'Drying'])
  expect(errors).toEqual([])
})

test('圖層拖曳多選到間隙，保留原始排列並一次復原', async ({ page }) => {
  const errors = await setup(page, { display: 'flex' }, steps, [
    from,
    card('extra', 'Washing', '#fce7f3'),
  ])
  const row = (id: string) => page.locator('[role="treeitem"][data-layer-id="' + id + '"]')
  await button(page, 'Select multiple layers').click()
  await row('extra').press('Space')
  await row('label').press('Space')
  const point = await gap(page)
  await start(page, row('extra').locator('.sigil-layer-label'))
  await page.mouse.move(point.x, point.y, { steps: 8 })
  await expect(ghost(page).locator('strong')).toHaveText('2 components')
  await expectMarker(page, point.x)
  await page.mouse.up()
  await expect
    .poll(() => order(page))
    .toEqual(['Inking', 'Mixing', 'Washing', 'Printing', 'Drying'])
  await undo(page)
  expect(await order(page)).toEqual(['Inking', 'Printing', 'Drying'])
  expect(errors).toEqual([])
})

test('拖入圖片時沿用卡片間隙，先預覽再選擇並可復原', async ({ page }) => {
  const errors = await setup(page, { display: 'flex' })
  const pos = await gap(page)
  const transfer = await page.evaluateHandle(() => {
    const file = new DataTransfer()
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 28
    const data = Uint8Array.from(atob(canvas.toDataURL().split(',')[1]!), (char) =>
      char.charCodeAt(0),
    )
    file.items.add(new File([data], 'print.png', { type: 'image/png' }))
    return file
  })
  const overlay = page.locator('.sigil-canvas-overlay')
  const emit = (type: string) =>
    overlay.dispatchEvent(type, { clientX: pos.x, clientY: pos.y, dataTransfer: transfer })
  await emit('dragenter')
  await emit('dragover')
  await expect(page.locator('.sigil-image-drop-label')).toHaveText('Insert before “Printing”')
  const marker = (await page.locator('.sigil-image-drop-line').boundingBox())!
  expect(Math.abs(marker.x - pos.x)).toBeLessThan(1.6)
  await emit('drop')
  await transfer.dispose()
  const review = page.getByRole('dialog', { name: 'Insert image here' })
  await expect(review.getByRole('combobox', { name: 'Insertion position' })).toHaveValue('before')
  await expect(el(page, 'row').locator('img')).toHaveCount(0)
  await review.getByRole('button', { name: /Upload listed images/ }).click()
  await review
    .locator('.sigil-media-batch-row')
    .getByRole('button', { name: 'View full image print.png', exact: true })
    .click()
  await review.getByRole('button', { name: 'Use image', exact: true }).click()
  await expect(el(page, 'one').locator('+ img + [data-sigil-id="two"]')).toBeVisible()
  await undo(page)
  expect(await order(page)).toEqual(['Inking', 'Printing', 'Drying'])
  expect(errors).toEqual([])
})

test.describe('320 px 觸控間隙拖放', () => {
  test.use({ viewport: { width: 320, height: 780 }, hasTouch: true })
  test('從元件把手拖到直排間隙，位置提示避開手指', async ({ page, browserName }, info) => {
    test.skip(browserName !== 'chromium', 'Touch movement uses the Chromium input driver.')
    const errors = await setup(page, { display: 'flex', 'flex-direction': 'column' })
    const source = (await el(page, 'label').boundingBox())!
    await page.touchscreen.tap(source.x + source.width / 2, source.y + source.height / 2)
    const handle = button(page, 'Drag to move component')
    await expect(handle).toBeVisible()
    const drag = (await handle.boundingBox())!
    const pos = await gap(page, 'one', 'two', false)
    const session = await page.context().newCDPSession(page)
    try {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: drag.x + drag.width / 2, y: drag.y + drag.height / 2 }],
      })
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pos] })
      await expect(ghost(page).locator('span')).toHaveText('Before Printing')
      await expect(ghost(page).locator('small')).toHaveText('24 px apart')
      await expect(page.locator('[data-canvas-insert]')).toBeHidden()
      const box = (await ghost(page).boundingBox())!
      expect(box.y + box.height).toBeLessThan(pos.y)
      expect(box.x + box.width).toBeLessThanOrEqual(320)
      await expectMarker(page, pos.y, false)
      await page.screenshot({ path: info.outputPath('touch-gap.png') })
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect.poll(() => order(page)).toEqual(['Inking', 'Mixing', 'Printing', 'Drying'])
      expect(errors).toEqual([])
    } finally {
      await session.detach()
    }
  })
})

test('拖曳中卡片高度改變時，不會放到錯誤位置', async ({ page }) => {
  const errors = await setup(page, { display: 'flex', 'flex-direction': 'column' })
  const point = await gap(page, 'one', 'two', false)
  for (const source of [el(page, 'label'), button(page, 'Insert Note')]) {
    await start(page, source)
    await page.mouse.move(point.x, point.y, { steps: 7 })
    await expect(ghost(page).locator('small')).toHaveText('24 px apart')
    // Simulate reflow without moving the pointer.
    await el(page, 'one').evaluate((el) => {
      ;(el as HTMLElement).style.paddingBottom = '100px'
    })
    await page.mouse.up()
    await expect(ghost(page)).toHaveCount(0)
    expect(await order(page)).toEqual(['Inking', 'Printing', 'Drying'])
    await el(page, 'one').evaluate((el) => {
      ;(el as HTMLElement).style.paddingBottom = '20px'
    })
  }
  expect(errors).toEqual([])
})

test('Studio 跨容器拖放活動連結，保留網址並復原至主視覺', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await expect(el(page, 'activity-image')).toHaveJSProperty('naturalWidth', 1200)
  const hero = el(page, 'activity-hero')
  const link = hero.getByRole('link', { name: '查看活動資訊' })
  const point = await gap(page, 'activity-hero', 'activity-info', false)
  await start(page, link)
  await page.mouse.move(point.x - 60, point.y, { steps: 9 })
  await expect(ghost(page).locator('span')).toHaveText('放在「活動資訊」之前')
  const distance = await hero.evaluate(
    (node) =>
      node.nextElementSibling!.getBoundingClientRect().top - node.getBoundingClientRect().bottom,
  )
  await expect(ghost(page).locator('small')).toHaveText('相隔 ' + Math.round(distance) + ' px')
  await expectMarker(page, point.y, false)
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('studio-gap-placement.png'),
      animations: 'disabled',
    })
  await page.mouse.up()
  const inserted = hero.locator('+ a')
  await expect(inserted).toHaveAttribute('href', '#event-info')
  await expect(inserted.locator('+ #event-info')).toHaveCount(1)
  await expect(button(page, '存檔')).toBeEnabled()
  await button(page, '復原').click()
  await expect(link).toHaveAttribute('href', '#event-info')
  await expect(hero.locator('+ #event-info')).toHaveCount(1)
  expect(errors).toEqual([])
})
