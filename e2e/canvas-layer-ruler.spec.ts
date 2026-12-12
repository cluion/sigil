import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const layout: ComponentNode = {
  id: 'schedule',
  type: 'section',
  name: 'Schedule',
  style: { display: 'flex', gap: '24px', padding: '0', margin: '0' },
  responsiveStyles: { mobile: { 'flex-direction': 'column', gap: '18px' } },
  children: ['Early', 'Late', 'Final'].map((name, index) => ({
    id: 'card-' + index,
    type: 'section',
    name: name + ' session',
    style: { display: 'flex', padding: '0', margin: '0', width: '60px' },
    children: [
      {
        id: 'action-' + index,
        type: 'button',
        content: name,
        attributes: { id: 'signup-' + index },
        style: {
          width: '60px',
          height: '40px',
          margin: '0',
          'box-sizing': 'border-box',
          background: '#174341',
          color: '#ffffff',
          border: '0',
          'border-radius': '6px',
        },
      },
    ],
  })),
}

async function start(page: Page, studio: boolean) {
  const errors = await prepareDemo(page)
  await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  await expect(canvas.locator('[data-sigil-id]').first()).toBeVisible()
  await page.evaluate((node) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: [node] })
    engine.select('action-0')
  }, layout)
  const read = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
  const before = await read()
  const t = (zh: string, en: string) => (studio ? zh : en)
  const button = (owner: Page | Locator, zh: string, en: string) =>
    owner.getByRole('button', { name: t(zh, en), exact: true })
  const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
  const command = t('量測與其他圖層的距離', 'Measure distance to another layer')
  const ruler = page.getByRole('group', { name: t('圖層距離', 'Layer distance'), exact: true })
  const status = ruler.getByRole('status')
  const find = button(ruler, '找圖層', 'Find layer')
  const picker = page.getByRole('dialog', { name: t('選擇量測圖層', 'Choose a layer to measure') })
  const search = picker.getByRole('combobox')
  const bounds = canvas.locator('[data-sigil-measured-bounds]')
  const drawing = page.locator('.sigil-selection-measurement')
  const selected = canvas.locator('[data-sigil-selected],[data-sigil-batch-selected]')
  const action = (index: number) => canvas.locator('[data-sigil-id="action-' + index + '"]')
  async function open() {
    await use(button(page, '搜尋指令', 'Search commands'))
    const palette = page.getByRole('dialog', { name: t('指令面板', 'Command palette') })
    await palette.getByRole('combobox').fill(command)
    await use(palette.getByRole('option', { name: command, exact: true }))
    await expect(find).toBeFocused()
  }
  async function center(index: number) {
    const box = (await action(index).boundingBox())!
    return [box.x + box.width / 2, box.y + box.height / 2] as const
  }
  return {
    errors,
    read,
    before,
    t,
    button,
    use,
    command,
    ruler,
    status,
    find,
    search,
    picker,
    bounds,
    drawing,
    selected,
    action,
    open,
    center,
  }
}

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio layer ruler' : '320 px SDK layer ruler', () => {
    test.use({
      viewport: { width: studio ? 1360 : 320, height: studio ? 860 : 740 },
      hasTouch: !studio,
    })
    test('previews the facing margin against a pinned layer and returns after apply or cancel', async ({
      page,
    }, info) => {
      const {
        errors,
        read,
        before,
        t,
        button,
        use,
        ruler,
        status,
        find,
        search,
        picker,
        bounds,
        drawing,
        open,
      } = await start(page, studio)
      await use(button(page, '桌面', 'Desktop'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('card-0'),
      )
      await open()
      const adjust = button(
        ruler,
        '調整「Early session」的外距',
        'Adjust margin for “Early session”',
      )
      await expect(adjust).toBeHidden()
      await use(find)
      await search.fill('#signup-1')
      await use(studio ? search : picker.getByRole('option'))
      await expect(status).toContainText(t('水平 24 px', 'Horizontal 24 px'))
      await expect(adjust).toBeVisible()
      const group = page.getByRole('group', { name: t('調整外距', 'Adjust margin'), exact: true })
      const input = group.getByRole('spinbutton', { name: t('外距（px）', 'Margin (px)') })
      const side = group.getByRole('combobox', { name: t('方向', 'Side'), exact: true })
      const origin = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="card-0"]')
      await use(adjust)
      await expect(side).toBeFocused()
      await expect(side).toHaveValue('right')
      await expect(find).toBeHidden()
      await input.fill('12')
      await expect(origin).toHaveCSS('margin-right', '12px')
      await expect(status).toContainText(t('原本 · 水平 24 px', 'Before · Horizontal 24 px'))
      await expect(status).toContainText(t('試排 · 水平 36 px', 'Preview · Horizontal 36 px'))
      await expect(drawing.locator('[data-axis=x]')).toHaveCSS('width', '36px')
      await expect(bounds).toHaveText(['Early', 'Late'])
      if (!studio) {
        const frame = (await page.locator('.sigil-canvas-iframe').boundingBox())!
        expect(frame.height).toBeGreaterThan(300)
        const cancel = button(group, '取消', 'Cancel')
        const apply = button(group, '套用外距', 'Apply margin')
        expect((await cancel.boundingBox())!.y).toBe((await apply.boundingBox())!.y)
        await expect(page.locator('.sigil-sdk-settings')).toBeHidden()
      }
      expect(await read()).toEqual(before)
      if (info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('ruler-margin.png'), animations: 'disabled' })
      if (studio) await input.press('Escape')
      else await use(button(group, '取消', 'Cancel'))
      await expect(adjust).toBeFocused()
      if (!studio) await expect(page.locator('.sigil-sdk-settings')).toBeVisible()
      await expect(status).toContainText(t('水平 24 px', 'Horizontal 24 px'))
      await expect(status).not.toContainText(t('原本', 'Before'))
      await expect(origin).toHaveCSS('margin-right', '0px')
      expect(await read()).toEqual(before)
      await use(button(page, '手機', 'Mobile'))
      await expect(status).toContainText(t('垂直 18 px', 'Vertical 18 px'))
      await use(adjust)
      await expect(side).toHaveValue('bottom')
      await input.fill('-26')
      await expect(status).toContainText(t('外框重疊 60 × 8 px', 'Bounds overlap 60 × 8 px'))
      await input.fill('14')
      await expect(status).toContainText(t('試排 · 垂直 32 px', 'Preview · Vertical 32 px'))
      await use(button(group, '套用外距', 'Apply margin'))
      await expect(group).toBeHidden()
      await expect(adjust).toBeFocused()
      await expect(status).toContainText(t('垂直 32 px', 'Vertical 32 px'))
      await expect(bounds).toHaveText(['Early', 'Late'])
      const expected = structuredClone(before)
      expected.root.children![0]!.children![0]!.responsiveStyles = {
        mobile: { 'margin-bottom': '14px' },
      }
      expect(await read()).toEqual(expected)
      await use(adjust)
      await use(button(group, '預覽沿用上層', 'Preview inheritance'))
      await expect(status).toContainText(t('試排 · 垂直 18 px', 'Preview · Vertical 18 px'))
      await use(button(group, '取消', 'Cancel'))
      await expect(status).toContainText(t('垂直 32 px', 'Vertical 32 px'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(status).toContainText(t('垂直 18 px', 'Vertical 18 px'))
      await expect(origin).toHaveAttribute('data-sigil-selected', '1')
      await expect(bounds).toHaveText(['Early', 'Late'])
      expect(await read()).toEqual(before)
      expect(errors).toEqual([])
    })

    test('pins across containers, searches and remeasures without changing the document', async ({
      page,
    }, info) => {
      const {
        errors,
        read,
        before,
        t,
        button,
        use,
        ruler,
        status,
        find,
        search,
        picker,
        bounds,
        drawing,
        selected,
        open,
        center,
      } = await start(page, studio)
      await use(button(page, '桌面', 'Desktop'))
      await open()
      const gap = t('水平 24 px', 'Horizontal 24 px')
      const horizontal = drawing.locator('[data-axis="x"]')
      if (studio) {
        await page.mouse.move(...(await center(1)))
        await expect(status).toContainText(gap)
        await expect(status).toContainText('點選固定')
        await page.mouse.move(1, 1)
        await expect(bounds).toHaveCount(0)
        await page.mouse.click(...(await center(1)))
      } else await page.touchscreen.tap(...(await center(1)))
      await expect(status).toContainText(t('已固定', 'Pinned'))
      await page.mouse.move(...(await center(2)))
      await expect(status).toContainText(gap)
      await expect(bounds).toHaveText(['Early', 'Late'])
      await expect(selected).toHaveText(['Early'])
      await expect(horizontal).toHaveCSS('width', '24px')
      const zoom = page.getByRole('combobox', { name: t('編輯倍率', 'Editing zoom'), exact: true })
      await zoom.selectOption('1.5')
      await expect(horizontal).toHaveCSS('width', '36px')
      await expect(horizontal).toHaveAttribute('data-distance', '24 px')
      await expect(status).toContainText(gap)
      await zoom.selectOption('1')
      await use(find)
      await search.fill('#signup-0')
      await expect(picker.getByRole('option')).toHaveCount(0)
      await search.fill('Final session #signup-2')
      const match = picker.getByRole('option')
      await expect(match).toHaveCount(1)
      await use(studio ? search : match)
      await expect(find).toBeFocused()
      await expect(bounds).toHaveText(['Early', 'Final'])
      await expect(status).toContainText(t('水平 108 px', 'Horizontal 108 px'))
      await use(find)
      await expect(search).toHaveValue('Final session #signup-2')
      await search.press('Escape')
      await expect(find).toBeFocused()
      await expect(bounds).toHaveText(['Early', 'Final'])
      await use(button(page, '手機', 'Mobile'))
      await expect(status).toContainText(t('垂直 76 px', 'Vertical 76 px'))
      await expect(horizontal).toBeHidden()
      const vertical = drawing.locator('[data-axis="y"]')
      await expect(vertical).toBeVisible()
      await expect(vertical).toHaveAttribute('data-distance', '76 px')
      const middle = await center(1)
      const line = (await vertical.boundingBox())!
      expect(line.x).toBeGreaterThan(middle[0] + 30)
      await expect(selected).toHaveText(['Early'])
      expect(await ruler.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('layer-distance.png'),
          animations: 'disabled',
        })
      if (studio) await find.press('Escape')
      else await use(button(ruler, '結束量測', 'End measurement'))
      await expect(ruler).toBeHidden()
      await expect(bounds).toHaveCount(0)
      await expect(drawing).toBeHidden()
      await expect(selected).toHaveText(['Early'])
      await expect(page.locator('.sigil-canvas-overlay')).toBeFocused()
      expect(await read()).toEqual(before)
      expect(errors).toEqual([])
    })
  })
}

test('Studio layer ruler responds to layout changes, removal and switching tools', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 860 })
  const { command, center, ruler, status, selected, bounds, drawing, find, picker, errors } =
    await start(page, true)
  await page.mouse.click(...(await center(0)), { button: 'right' })
  await page.getByRole('menuitem', { name: command, exact: true }).click()
  await expect(find).toBeFocused()
  await page.mouse.click(...(await center(1)))
  await expect(status).toContainText('已固定')
  const shift = (offset: number) =>
    page.evaluate((offset) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('card-1', { style: { 'margin-left': offset + 'px' } })
    }, offset)
  await shift(-24)
  await expect(status).toContainText('外框相接 · 0 px')
  await shift(-36)
  await expect(status).toContainText('外框重疊 12 × 40 px')
  await expect(drawing.locator('[data-overlap]')).toBeVisible()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.remove('card-1'),
  )
  await expect(bounds).toHaveCount(0)
  await expect(status).toHaveText('點選另一個元件固定距離')
  await expect(drawing).toBeHidden()
  await expect(selected).toHaveText(['Early'])
  await page.mouse.click(...(await center(2)))
  await expect(bounds).toHaveText(['Early', 'Final'])
  await find.click()
  await expect(picker).toBeVisible()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('action-2'),
  )
  await expect(picker).toBeHidden()
  await expect(ruler).toBeHidden()
  await expect(bounds).toHaveCount(0)
  await expect(selected).toHaveText(['Final'])
  expect(errors).toEqual([])
})

test('Studio layer ruler measures nested edges in either direction and clears in preview', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const {
    command,
    action,
    open,
    status,
    drawing,
    bounds,
    find,
    picker,
    search,
    selected,
    ruler,
    errors,
  } = await start(page, true)
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('card-0', { style: { padding: '12px 26px 18px 34px' } })
    engine.update('schedule', { style: { 'align-items': 'flex-start' } })
  })
  await page.getByRole('button', { name: '搜尋元件操作', exact: true }).press('Enter')
  const actions = page.getByRole('dialog', { name: '搜尋元件操作' })
  await actions.getByRole('combobox').fill('尺規')
  await expect(actions.getByRole('option', { name: command, exact: true })).toBeVisible()
  await actions.getByRole('combobox').press('Enter')
  await find.press('Enter')
  await search.fill('Early session')
  await picker.getByRole('option', { name: 'Early session', exact: true }).click()
  const insets = '上 12 · 右 26 · 下 18 · 左 34 px'
  await expect(status).toContainText(insets)
  await expect(drawing.locator('[data-edge="top"]')).toHaveCSS('height', '12px')
  await expect(drawing.locator('[data-edge="right"]')).toHaveCSS('width', '26px')
  await expect(drawing.locator('[data-edge="bottom"]')).toHaveCSS('height', '18px')
  await expect(drawing.locator('[data-edge="left"]')).toHaveCSS('width', '34px')
  await expect(drawing.locator('[data-overlap]')).toBeHidden()
  await expect(selected).toHaveText(['Early'])
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('layer-insets.png'), animations: 'disabled' })
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('card-0'),
  )
  await expect(ruler).toBeHidden()
  await open()
  const box = (await action(0).boundingBox())!
  await page.mouse.click(box.x + 10, box.y + 10)
  await expect(status).toContainText(insets)
  const adjust = ruler.getByRole('button', { name: '調整「Early session」的內距' })
  await adjust.press('Enter')
  const group = page.getByRole('group', { name: '調整內距', exact: true })
  const side = group.getByRole('combobox', { name: '方向', exact: true })
  await side.selectOption('left')
  const value = group.getByRole('spinbutton')
  await expect(value).toHaveValue('34')
  const handle = page.locator('[data-padding-handle="left"]')
  const grip = (await handle.boundingBox())!
  const x = grip.x + grip.width / 2
  const y = grip.y + grip.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 12, y, { steps: 4 })
  await page.mouse.up()
  await expect(value).toHaveValue('46')
  await expect(status).toContainText('原本 · ' + insets)
  await expect(status).toContainText('試排 · 上 12 · 右 26 · 下 18 · 左 46 px')
  await expect(drawing.locator('[data-edge="left"]')).toHaveCSS('width', '46px')
  await group.getByRole('button', { name: '套用內距' }).click()
  await expect(adjust).toBeFocused()
  await expect(status).toContainText('左 46 px')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(status).toContainText(insets)
  await adjust.click()
  await value.fill('58')
  await expect(status).toContainText('上 58')
  await page.getByRole('button', { name: '預覽', exact: true }).click()
  await expect(group).toBeHidden()
  await expect(page.frameLocator('iframe').locator('[data-sigil-id="card-0"]')).toHaveCSS(
    'padding-top',
    '12px',
  )
  await expect(ruler).toBeHidden()
  await expect(drawing).toBeHidden()
  await expect(bounds).toHaveCount(0)
  expect(errors).toEqual([])
})

test('Studio layer ruler discards unfinished edits on device changes or lost references and respects locks', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { before, read, open, center, status, ruler, bounds, errors } = await start(page, true)
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('card-2'),
  )
  await open()
  await page.mouse.click(...(await center(1)))
  const adjust = ruler.getByRole('button', { name: '調整「Final session」的外距' })
  await adjust.click()
  const group = page.getByRole('group', { name: '調整外距', exact: true })
  const side = group.getByRole('combobox', { name: '方向', exact: true })
  const value = group.getByRole('spinbutton')
  await expect(side).toHaveValue('left')
  await value.fill('15')
  await expect(status).toContainText('水平 39 px')
  await page.getByRole('button', { name: '手機', exact: true }).click()
  await expect(group).toBeHidden()
  await expect(status).toContainText('垂直 18 px')
  await expect(bounds).toHaveText(['Late', 'Final'])
  expect(await read()).toEqual(before)
  await adjust.click()
  await expect(side).toHaveValue('top')
  await value.fill('10')
  await expect(status).toContainText('垂直 28 px')
  await page.locator('.sigil-canvas-overlay').press('Escape')
  await expect(adjust).toBeFocused()
  await expect(status).toContainText('垂直 18 px')
  await adjust.click()
  await value.fill('20')
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.remove('card-1'),
  )
  await expect(group).toBeHidden()
  await expect(bounds).toHaveCount(0)
  await expect(adjust).toBeHidden()
  await expect(status).toHaveText('點選另一個元件固定距離')
  const card = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="card-2"]')
  await expect(card).toHaveCSS('margin-top', '0px')
  await page.mouse.click(...(await center(0)))
  await expect(adjust).toBeVisible()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('card-2', {
      locked: true,
    }),
  )
  await expect(adjust).toBeHidden()
  await expect(bounds).toHaveText(['Early', 'Final'])
  expect(errors).toEqual([])
})

test('Studio layer ruler locates distant endpoints without moving the selection', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 800 })
  const { errors, action, open, ruler, search, find, status, selected, bounds } = await start(
    page,
    true,
  )
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('schedule', { style: { 'flex-direction': 'column', gap: '660px' } })
  })
  await open()
  await find.click()
  await search.fill('#signup-2')
  await search.press('Enter')
  await expect(status).toContainText('垂直 1360 px')
  const locate = (name: string) =>
    ruler.getByRole('button', { name: new RegExp('在畫布顯示「' + name + '」') })
  await locate('Final').click()
  await expect(action(2)).toBeInViewport()
  await expect(action(0)).not.toBeInViewport()
  await locate('Early').click()
  await expect(action(0)).toBeInViewport()
  await expect(action(2)).not.toBeInViewport()
  await expect(selected).toHaveText(['Early'])
  await expect(bounds).toHaveText(['Early', 'Final'])
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('action-2', {
      style: { visibility: 'hidden' },
    }),
  )
  await expect(status).toContainText('目前無法量測兩個元件的外框')
  await expect(page.locator('.sigil-selection-measurement')).toBeHidden()
  expect(errors).toEqual([])
})
