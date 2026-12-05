import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const childIds = (parent: Locator) =>
  parent
    .locator(':scope > [data-sigil-id]')
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-sigil-id')!))

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })

async function geometry(control: Locator) {
  return control.evaluate((el) => {
    const { x, y, height, width } = el.getBoundingClientRect()
    return {
      width,
      height,
      x,
      y,
      hit: el.contains(el.ownerDocument.elementFromPoint(x + width / 2, y + height / 2)),
    }
  })
}

test('依內文區分同名章節，預排後整節套用、復原與存檔', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const doc: SigilDoc = {
    version: 1,
    meta: { title: '版畫工作室開放日' },
    root: {
      id: 'program',
      type: 'section',
      name: '開放日流程',
      style: { padding: '24px' },
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: '版畫工作室開放日' },
        { id: 'intro', type: 'text', tagName: 'p', content: '場次安排' },
        { id: 'morning', type: 'text', tagName: 'h2', content: '工作坊' },
        { id: 'morning-intro', type: 'text', tagName: 'p', content: '帶上版畫工具。' },
        {
          id: 'morning-detail',
          type: 'text',
          tagName: 'h3',
          content: '版畫報到',
          attributes: { id: 'check-in' },
        },
        {
          id: 'link',
          type: 'text',
          tagName: 'a',
          content: '查看報到',
          attributes: { href: '#check-in' },
        },
        { id: 'afternoon', type: 'text', tagName: 'h2', content: '工作坊' },
        { id: 'afternoon-intro', type: 'text', tagName: 'p', content: '篆刻從練習印章開始。' },
        { id: 'more', type: 'text', tagName: 'h1', content: '其他活動' },
        { id: 'later', type: 'text', tagName: 'h2', content: '參觀工坊' },
      ],
    },
  }
  await page.addInitScript((initial) => {
    const key = 'sigil-demo-activity-v1'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(initial))
  }, doc)
  await page.goto('/activity/')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const root = frame.locator('[data-sigil-id="program"]')
  const note = frame.locator('[data-sigil-id="afternoon-intro"]')
  await expect(note).toBeVisible()
  const original = doc.root.children!.map((node) => node.id)
  const reordered = [
    'title',
    'intro',
    'afternoon',
    'afternoon-intro',
    'morning',
    'morning-intro',
    'morning-detail',
    'link',
    'more',
    'later',
  ]
  await note.scrollIntoViewIfNeeded()
  const noteBox = (await note.boundingBox())!
  await page.mouse.click(noteBox.x + 12, noteBox.y + noteBox.height / 2, { button: 'right' })
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  await page.getByRole('menuitem', { name: '排列同層章節', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '排列同層章節', exact: true })
  const list = dialog.getByRole('listbox', { name: '章節順序' })
  await expect(list).toBeFocused()
  const rows = list.getByRole('option')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('3 個內容元件 · 帶上版畫工具。')
  await expect(rows.last()).toContainText('1 個內容元件 · 篆刻從練習印章開始。')
  const search = dialog.getByRole('searchbox', { name: '搜尋章節或內文摘要' })
  await search.fill('篆刻')
  await expect(rows).toHaveCount(1)
  await search.fill('')
  await list.press('Alt+ArrowUp')
  await expect.poll(() => draftIds(list)).toEqual(['afternoon', 'morning'])
  expect(await childIds(root)).toEqual(original)
  if (info.project.name === 'chromium')
    await info.attach('section-order-studio', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  await button(dialog, '套用順序').press('Enter')
  await expect(dialog).toBeHidden()
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  expect(await childIds(root)).toEqual(reordered)
  await expect(frame.getByRole('link', { name: '查看報到' })).toHaveAttribute('href', '#check-in')
  await button(page, '復原').press('Enter')
  expect(await childIds(root)).toEqual(original)
  await expect(button(page, '復原')).toBeDisabled()
  await button(page, '重做').press('Enter')
  await button(page, '存檔').press('Enter')
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await expect(note).toBeVisible()
  expect(await childIds(root)).toEqual(reordered)
  expect(errors).toEqual([])
})

test.describe('320px SDK 章節順序', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('觸控重排整節內容，固定鎖定章節並拒絕過期預覽', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections=1')
    const original = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          ...['Setup', 'Welcome', 'Staff', 'Workshop', 'Review'].flatMap((name, index) => [
            { id: 'part-' + index, type: 'text', tagName: 'h2', content: name },
            {
              id: 'detail-' + index,
              type: 'text',
              tagName: 'p',
              content: name + ' instructions',
              locked: index === 2,
            },
          ]),
          {
            id: 'tail',
            type: 'section',
            children: [{ id: 'tail-heading', type: 'text', tagName: 'h1', content: 'Appendix' }],
          },
        ],
      })
      return engine.getTree().children!.map((node) => node.id)
    })
    const frame = page.frameLocator('.sigil-canvas-iframe')
    const root = frame.locator('[data-sigil-id="agenda"]')
    const note = root.locator('[data-sigil-id="detail-4"]')
    await note.scrollIntoViewIfNeeded()
    const box = (await note.boundingBox())!
    await page.touchscreen.tap(box.x + 12, box.y + box.height / 2)
    await expect(note).toHaveAttribute('data-sigil-selected', '1')
    const dialog = page.getByRole('dialog', { name: 'Reorder sibling sections', exact: true })
    const list = dialog.getByRole('listbox', { name: 'Section order' })
    const apply = button(dialog, 'Apply order')
    async function openAndMove() {
      await button(page, 'Search commands').tap()
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      await palette.getByRole('combobox').fill('Reorder sibling sections')
      await palette.getByRole('option', { name: 'Reorder sibling sections', exact: true }).tap()
      await expect(list).toBeFocused()
      await expect(list.getByRole('option')).toHaveCount(5)
      await expect(list.getByRole('option', { name: /Staff/ })).toContainText('Locked')
      await button(dialog, 'Move to start').tap()
      await expect
        .poll(() => draftIds(list))
        .toEqual(['part-0', 'part-1', 'part-2', 'part-4', 'part-3'])
      await expect(button(dialog, 'Move earlier')).toBeDisabled()
      await expect(apply).toBeEnabled()
      expect((await geometry(apply)).height).toBeGreaterThanOrEqual(44)
      expect((await geometry(apply)).hit).toBe(true)
      expect(await childIds(root)).toEqual(original)
    }
    await openAndMove()
    if (info.project.name === 'chromium')
      await info.attach('section-order-sdk', {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
    async function retagBoundary(tagName: string) {
      await page.evaluate((tag) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('tail-heading', { tagName: tag })
      }, tagName)
    }
    await retagBoundary('h3')
    await expect(dialog.getByRole('alert')).toHaveText(
      'The section content or editing state changed. Close and review the latest order.',
    )
    await expect(apply).toBeDisabled()
    expect(await childIds(root)).toEqual(original)
    await button(dialog, 'Cancel').tap()
    await retagBoundary('h1')
    await openAndMove()
    await apply.tap()
    await expect(dialog).toBeHidden()
    expect(await childIds(root)).toEqual([
      ...original.slice(0, 6),
      'part-4',
      'detail-4',
      'part-3',
      'detail-3',
      'tail',
    ])
    await expect(note).toHaveAttribute('data-sigil-selected', '1')
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      ),
    ).toBe(true)
    expect(await childIds(root)).toEqual(original)
    expect(errors).toEqual([])
  })
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  const touch = viewport.width === 375
  test.describe(viewport.width + 'px 排列子元件', () => {
    test.use({ viewport, hasTouch: touch })
    test('先預排活動資訊，取消保留原稿，再一次套用、復原並存檔重開', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const section = canvas.locator('#event-info')
      const root = canvas.locator('[data-sigil-id="activity-root"]')
      const heading = section.getByRole('heading', { name: '活動資訊' })
      await expect(heading).toBeAttached()
      const original = await childIds(section)
      const pageOrder = await childIds(root)
      expect(original).toHaveLength(4)
      const [title, time, place, audience] = original as [string, string, string, string]
      expect(await heading.getAttribute('data-sigil-id')).toBe(title)
      const target = [title, audience, place, time]
      const trigger = button(page.getByRole('toolbar', { name: '元件操作' }), '排列子元件')
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const rootRow = tree.getByRole('treeitem', { name: '活動頁', exact: true })
      const sectionRow = tree.getByRole('treeitem', { name: '活動資訊', exact: true })
      const editor = page.getByRole('dialog', { name: '排列子元件', exact: true })
      const list = editor.getByRole('listbox', { name: '子元件順序', exact: true })
      const items = list.getByRole('option')
      const row = (id: string) => list.locator('[data-child-id="' + id + '"]')
      const draft = () =>
        items.evaluateAll((options) =>
          options.map((option) => option.getAttribute('data-child-id')),
        )
      const earlier = button(editor, '往前移')
      const apply = button(editor, '套用順序')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const more = button(page, '更多工具')
      async function openLayerTree() {
        if (touch) {
          const drawer = button(page, '圖層／設定')
          if ((await drawer.getAttribute('aria-expanded')) !== 'true') await drawer.tap()
          if (!(await tree.isVisible()))
            await button(page.locator('[data-compact-panel="settings"]'), '圖層').tap()
        }
        if ((await rootRow.getAttribute('aria-expanded')) === 'false') {
          if (touch) await button(tree, '展開子圖層 · 活動頁').tap()
          else await rootRow.press('ArrowRight')
        }
      }
      if (touch) {
        await section.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        const box = (await section.boundingBox())!
        await page.touchscreen.tap(box.x + 8, box.y + 8)
        await expect(section).toHaveAttribute('data-sigil-selected', '1')
        await trigger.tap()
      } else {
        await openLayerTree()
        await sectionRow.press('Shift+F10')
        await page.getByRole('menuitem', { name: '排列子元件', exact: true }).press('Enter')
      }
      await expect(list).toBeFocused()
      expect(await draft()).toEqual(original)
      await expect(apply).toBeDisabled()
      if (touch) {
        await row(audience).tap()
        await earlier.tap()
        await button(editor, '取消').tap()
      } else {
        await list.press('End')
        await list.press('Alt+ArrowUp')
        await expect(row(audience)).toHaveAttribute('aria-selected', 'true')
        await list.press('Escape')
      }
      await expect(editor).toBeHidden()
      if (touch) await expect(trigger).toBeFocused()
      expect(await childIds(section)).toEqual(original)
      await expect(button(page, '存檔')).toBeDisabled()
      if (touch) {
        await trigger.tap()
      } else {
        await page.keyboard.press('Control+k')
        const query = page.getByRole('combobox', { name: '搜尋指令', exact: true })
        await query.fill('排列子元件')
        await expect(page.getByRole('option', { name: '排列子元件', exact: true })).toBeVisible()
        await query.press('Enter')
      }
      await expect(list).toBeFocused()
      expect(await draft()).toEqual(original)
      await expect(row(time)).toContainText('活動時間')
      await expect(row(place)).toContainText('活動地點')
      await expect(row(audience)).toContainText('參加對象')
      if (touch) {
        await row(audience).tap()
        await earlier.tap()
        await earlier.tap()
        await row(place).tap()
        await earlier.tap()
      } else {
        await list.press('End')
        await list.press('Alt+ArrowUp')
        await list.press('Alt+ArrowUp')
        await expect(row(audience)).toHaveAttribute('aria-selected', 'true')
        await list.press('End')
        await list.press('Alt+ArrowUp')
        await expect(list).toBeFocused()
      }
      await expect(row(place)).toHaveAttribute('aria-selected', 'true')
      await expect(row(place)).toHaveAttribute('aria-posinset', '3')
      expect(await draft()).toEqual(target)
      expect(await childIds(section)).toEqual(original)
      await expect(apply).toBeEnabled()
      const controls = []
      for (const control of [
        row(place),
        earlier,
        button(editor, '往後移'),
        button(editor, '移到開頭'),
        button(editor, '移到結尾'),
        button(editor, '取消'),
        apply,
      ]) {
        const box = await geometry(control)
        if (touch) {
          expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
          expect(box.x).toBeGreaterThanOrEqual(0)
          expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
          expect(box.hit).toBe(true)
        }
        controls.push(box)
      }
      if (info.project.name === 'chromium') {
        // Let the browser's touch highlight fade before capturing the order.
        if (touch) await page.waitForTimeout(350)
        await info.attach('draft-' + viewport.width, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await use(apply)
      await expect(editor).toBeHidden()
      expect(await childIds(section)).toEqual(target)
      expect(await childIds(root)).toEqual(pageOrder)
      await expect(section).toHaveAttribute('data-sigil-selected', '1')
      if (info.project.name === 'chromium') {
        await section.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await info.attach('applied-' + viewport.width, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      if (touch) await more.tap()
      await use(button(page, '編輯歷程'))
      const log = page.getByRole('dialog', { name: '編輯歷程', exact: true })
      await expect(log.getByRole('option')).toHaveCount(2)
      const history = await log.getByRole('option').allTextContents()
      await page.keyboard.press('Escape')
      const undo = button(page, '復原')
      if (touch && !(await undo.isVisible())) await more.tap()
      await use(undo)
      expect(await childIds(section)).toEqual(original)
      await expect(undo).toBeDisabled()
      await use(button(page, '重做'))
      expect(await childIds(section)).toEqual(target)
      if (touch && (await undo.isVisible())) await more.tap()
      await use(button(page, '存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(heading).toHaveAttribute('data-sigil-id', title)
      expect(await childIds(section)).toEqual(target)
      expect(await childIds(root)).toEqual(pageOrder)
      await expect(canvas.getByRole('link', { name: '查看活動資訊' })).toHaveAttribute(
        'href',
        '#event-info',
      )
      await openLayerTree()
      if ((await sectionRow.getAttribute('aria-expanded')) === 'false') {
        if (touch) await button(tree, '展開子圖層 · 活動資訊').tap()
        else await sectionRow.press('ArrowRight')
      }
      const children = sectionRow.locator('+ [role="group"]').getByRole('treeitem')
      await expect(children).toHaveCount(4)
      const layerOrder = await children.evaluateAll((rows) =>
        rows.map((el) => el.getAttribute('data-layer-id')),
      )
      expect(layerOrder).toEqual(target)
      expect(errors).toEqual([])
      await info.attach('reordered', {
        contentType: 'application/json',
        body: JSON.stringify({ viewport, original, target, layerOrder, history, controls }),
      })
    })
  })
}

test.describe('320px 長清單與鎖定分界', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('尋找後移到所在區域開頭，以觸控完成並保留分界前後的元件', async ({ page }, info) => {
    const entries = Array.from({ length: 65 }, (_, index) => {
      const number = String(index + 1).padStart(2, '0')
      return {
        id: 'poster-' + number,
        name: '海報 ' + number,
        type: 'text',
        tagName: 'p',
        content: '展件 ' + number,
        ...(number === '20' ? { locked: true } : {}),
      }
    })
    await page.addInitScript((children) => {
      localStorage.setItem(
        'sigil-demo-activity-v1',
        JSON.stringify({
          version: 1,
          root: { id: 'posters', name: '海報目錄', type: 'section', children },
        }),
      )
    }, entries)
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    const root = page.frameLocator('iframe[title="編輯畫布"]').locator('[data-sigil-id="posters"]')
    const original = entries.map((item) => item.id)
    expect(await childIds(root)).toEqual(original)
    const drawer = page.locator('[data-compact-panel="settings"]')
    await button(page, '圖層／設定').tap()
    const tree = page.getByRole('tree', { name: '圖層', exact: true })
    if (!(await tree.isVisible())) await button(drawer, '圖層').tap()
    await tree.getByRole('treeitem', { name: '海報目錄', exact: true }).tap()
    if ((await button(page, '圖層／設定').getAttribute('aria-expanded')) === 'true')
      await button(drawer, '關閉面板').tap()
    const direct = button(page.getByRole('toolbar', { name: '元件操作' }), '排列子元件')
    await expect(direct).toBeVisible()
    await direct.tap()
    await button(page.getByRole('dialog', { name: '排列子元件', exact: true }), '取消').tap()
    await expect(direct).toBeFocused()
    await button(page, '搜尋指令').tap()
    const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
    await palette.getByRole('combobox', { name: '搜尋指令' }).fill('排列子元件')
    await palette.getByRole('option', { name: '排列子元件', exact: true }).tap()
    const editor = page.getByRole('dialog', { name: '排列子元件', exact: true })
    const list = editor.getByRole('listbox', { name: '子元件順序', exact: true })
    const options = list.getByRole('option')
    const search = editor.getByRole('searchbox', { name: '尋找子元件' })
    const first = button(editor, '移到開頭')
    await expect(options).toHaveCount(40)
    await button(editor, '下一頁').tap()
    await expect(options).toHaveCount(25)
    await expect(options.first()).toHaveAttribute('aria-posinset', '41')
    await search.fill('海報 20')
    await expect(options).toHaveCount(1)
    await expect(options.first()).toContainText('已鎖定')
    await expect(first).toBeDisabled()
    await expect(button(editor, '往後移')).toBeDisabled()
    await search.fill('海報 55')
    await expect(options).toHaveCount(1)
    await options.first().tap()
    await first.tap()
    await expect(search).toHaveValue('')
    const selected = list.getByRole('option', { selected: true })
    await expect(selected).toHaveAttribute('aria-posinset', '21')
    await expect(selected).toContainText('海報 55')
    await expect(first).toBeDisabled()
    await expect(button(editor, '往前移')).toBeDisabled()
    await expect(editor.getByRole('status')).toContainText('第 21 項')
    const position = editor.getByRole('spinbutton', { name: '移至第幾項' })
    const moveHere = button(editor, '移到此處')
    await expect(position).toHaveAccessibleDescription('請輸入 21 到 65 之間的整數。')
    await position.fill('20')
    await expect(position).toHaveAttribute('aria-invalid', 'true')
    await expect(moveHere).toBeDisabled()
    await position.fill('39')
    await moveHere.tap()
    await expect(selected).toHaveAttribute('aria-posinset', '39')
    await position.fill('21')
    await moveHere.tap()
    await expect(selected).toHaveAttribute('aria-posinset', '21')
    const apply = button(editor, '套用順序')
    const selectedBounds = await geometry(selected)
    expect(selectedBounds.hit).toBe(true)
    const moveBounds = []
    for (const name of ['往前移', '往後移', '移到開頭', '移到結尾']) {
      const bounds = await geometry(button(editor, name))
      expect(bounds.hit, name).toBe(true)
      expect(bounds.height, name).toBeGreaterThanOrEqual(44)
      moveBounds.push(bounds)
    }
    const rect = await geometry(apply)
    expect(rect.hit).toBe(true)
    expect(rect.height).toBeGreaterThanOrEqual(44)
    expect(await editor.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    expect(await childIds(root)).toEqual(original)
    if (info.project.name === 'chromium') {
      await page.waitForTimeout(350)
      await info.attach('locked-320', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    }
    await apply.tap()
    const target = Array.from(original)
    target.splice(54, 1)
    target.splice(20, 0, 'poster-55')
    expect(await childIds(root)).toEqual(target)
    await button(page, '更多工具').tap()
    await button(page, '復原').tap()
    expect(await childIds(root)).toEqual(original)
    expect(errors).toEqual([])
    await info.attach('locked-region', {
      contentType: 'application/json',
      body: JSON.stringify({
        length: target.length,
        locked: target[19],
        firstInRegion: target[20],
        directPositions: [39, 21],
        apply: rect,
        selectedBounds,
        moveBounds,
      }),
    })
  })
})

function draftIds(list: Locator, selected = false) {
  return list
    .getByRole('option', selected ? { selected: true } : {})
    .evaluateAll((rows) => rows.map((el) => el.getAttribute('data-child-id')))
}

async function checkCompactRows(dialog: Locator, list: Locator) {
  const visibleRows = await list.evaluate((el) => {
    const port = el.getBoundingClientRect()
    return [...el.querySelectorAll('[role=option]')].filter((row) => {
      const box = row.getBoundingClientRect()
      return (
        box.top >= port.top &&
        box.bottom <= port.bottom &&
        row.contains(el.ownerDocument.elementFromPoint(box.x + box.width / 2, box.y + 2)) &&
        row.contains(el.ownerDocument.elementFromPoint(box.x + box.width / 2, box.bottom - 2))
      )
    }).length
  })
  expect(visibleRows).toBeGreaterThanOrEqual(3)
  for (const label of ['取消', '套用順序']) {
    const control = button(dialog, label)
    await expect(control).toBeInViewport({ ratio: 0.99 })
    expect((await geometry(control)).hit).toBe(true)
  }
  return visibleRows
}

async function openSchedule(
  page: Page,
  children: { id: string; name: string; locked?: boolean }[],
  touch = false,
) {
  const errors = await prepareDemo(page)
  await page.addInitScript((entries) => {
    localStorage.setItem(
      'sigil-demo-activity-v1',
      JSON.stringify({
        version: 1,
        root: {
          id: 'schedule',
          type: 'section',
          name: '工作坊議程',
          children: entries.map((entry) => ({
            ...entry,
            type: 'text',
            tagName: 'p',
            content: entry.name,
          })),
        },
      }),
    )
  }, children)
  await page.goto('/activity/')
  const root = page.frameLocator('iframe[title="編輯畫布"]').locator('[data-sigil-id="schedule"]')
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const parent = tree.getByRole('treeitem', { name: '工作坊議程', exact: true })
  if (touch) {
    await button(page, '圖層／設定').tap()
    const drawer = page.locator('[data-compact-panel="settings"]')
    if (!(await tree.isVisible())) await button(drawer, '圖層').tap()
    await parent.tap()
    if ((await button(page, '圖層／設定').getAttribute('aria-expanded')) === 'true')
      await button(drawer, '關閉面板').tap()
  } else await parent.click()
  const trigger = button(page.getByRole('toolbar', { name: '元件操作' }), '排列子元件')
  if (touch) await trigger.tap()
  else await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: '排列子元件', exact: true })
  const list = dialog.getByRole('listbox', { name: '子元件順序' })
  await expect(list).toBeFocused()
  return {
    root,
    trigger,
    dialog,
    list,
    errors,
    row: (id: string) => list.locator('[data-child-id="' + id + '"]'),
  }
}

test('桌面多選可伸縮範圍、將不連續的議程合併移動並一次復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const entries = 'ABCDEFG'
    .split('')
    .map((letter) => ({ id: letter, name: '工作坊 ' + letter, locked: letter === 'E' }))
  const original = entries.map((entry) => entry.id)
  const { root, dialog, list, errors, row } = await openSchedule(page, entries)
  const multi = button(dialog, '多選移動')
  await row('B').click()
  await multi.press('Enter')
  await expect(multi).toHaveAttribute('aria-pressed', 'true')
  await expect(list).toHaveAttribute('aria-multiselectable', 'true')
  expect(await draftIds(list, true)).toEqual(['B'])
  await list.press('Shift+ArrowDown')
  await list.press('Shift+ArrowDown')
  expect(await draftIds(list, true)).toEqual(['B', 'C', 'D'])
  await list.press('Shift+ArrowUp')
  expect(await draftIds(list, true)).toEqual(['B', 'C'])
  await list.press('Space')
  expect(await draftIds(list, true)).toEqual(['B'])
  await list.press('ArrowDown')
  expect(await draftIds(list, true)).toEqual(['B'])
  await list.press('Space')
  expect(await draftIds(list, true)).toEqual(['B', 'D'])
  await expect(row('E')).toHaveAttribute('aria-disabled', 'true')
  await expect(row('F')).toHaveAttribute('aria-disabled', 'true')
  await list.press('Alt+ArrowUp')
  expect(await draftIds(list)).toEqual(['B', 'A', 'D', 'C', 'E', 'F', 'G'])
  await button(dialog, '移到開頭').click()
  const desired = ['B', 'D', 'A', 'C', 'E', 'F', 'G']
  expect(await draftIds(list)).toEqual(desired)
  expect(await childIds(root)).toEqual(original)
  if (info.project.name === 'chromium')
    await info.attach('reorder-multiple-desktop', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await button(dialog, '套用順序').click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('toolbar', { name: '元件操作' })).toBeFocused()
  expect(await childIds(root)).toEqual(desired)
  await button(page, '復原').press('Enter')
  expect(await childIds(root)).toEqual(original)
  await expect(button(page, '復原')).toBeDisabled()
  await button(page, '重做').press('Enter')
  expect(await childIds(root)).toEqual(desired)
  expect(errors).toEqual([])
})

test.describe('320px 多選排列', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('觸控跨搜尋與分頁勾選，同時移動同一鎖區的四場活動', async ({ page }, info) => {
    const special = new Set([1, 3, 21, 43, 53])
    const entries = Array.from({ length: 65 }, (_, i) => {
      const num = String(i + 1).padStart(2, '0')
      return {
        id: 'slot-' + num,
        name: (special.has(i + 1) ? '專場 ' : '海報 ') + num,
        locked: i === 19,
      }
    })
    const original = entries.map((entry) => entry.id)
    const { root, dialog, list, errors, row } = await openSchedule(page, entries, true)
    const search = dialog.getByRole('searchbox', { name: '尋找子元件' })
    await button(dialog, '多選移動').tap()
    const visibleRows = await checkCompactRows(dialog, list)
    await info.attach('initial-visible-rows', {
      contentType: 'application/json',
      body: JSON.stringify({ visibleRows }),
    })
    if (info.project.name === 'chromium')
      await info.attach('reorder-multiple-list-320', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await search.fill('專場')
    const pick = button(dialog, '選取相符項目')
    await pick.tap()
    expect(await draftIds(list, true)).toEqual(['slot-01', 'slot-03'])
    await expect(row('slot-21')).toHaveAttribute('aria-disabled', 'true')
    await button(dialog, '清除選取').tap()
    await row('slot-43').tap()
    await pick.tap()
    expect(await draftIds(list, true)).toEqual(['slot-21', 'slot-43', 'slot-53'])
    await expect(row('slot-03')).toHaveAttribute('aria-disabled', 'true')
    await search.fill('海報 59')
    await row('slot-59').tap()
    await expect(dialog.getByText('已選 4 項', { exact: true })).toBeVisible()
    await search.fill('')
    if (!(await row('slot-43').count())) await button(dialog, '下一頁').tap()
    expect(await draftIds(list, true)).toEqual(['slot-43', 'slot-53', 'slot-59'])
    await button(dialog, '上一頁').tap()
    expect(await draftIds(list, true)).toEqual(['slot-21'])
    await expect(row('slot-20')).toHaveAttribute('aria-disabled', 'true')
    const position = dialog.getByRole('spinbutton', { name: '首項移至第幾項' })
    await expect(position).toHaveAttribute('min', '21')
    await expect(position).toHaveAttribute('max', '62')
    await position.fill('20')
    const go = button(dialog, '移到此處')
    await expect(go).toBeDisabled()
    await position.fill('22')
    await go.tap()
    expect(await draftIds(list, true)).toEqual(['slot-21', 'slot-43', 'slot-53', 'slot-59'])
    await expect(row('slot-21')).toHaveAttribute('aria-posinset', '22')
    await expect(row('slot-59')).toHaveAttribute('aria-posinset', '25')
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    const apply = button(dialog, '套用順序')
    await expect(apply).toBeInViewport({ ratio: 0.99 })
    if (info.project.name === 'chromium')
      await info.attach('reorder-multiple-compact', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    expect(await childIds(root)).toEqual(original)
    await apply.tap()
    const selected = ['slot-21', 'slot-43', 'slot-53', 'slot-59']
    const desired = original.filter((id) => !selected.includes(id))
    desired.splice(21, 0, ...selected)
    expect(await childIds(root)).toEqual(desired)
    await button(page, '更多工具').tap()
    await button(page, '復原').tap()
    expect(await childIds(root)).toEqual(original)
    await expect(button(page, '復原')).toBeDisabled()
    expect(errors).toEqual([])
  })
})

test('英文 SDK 可用 Shift 點選連續範圍，取消多筆排列保留原文件', async ({ page }, info) => {
  await page.setViewportSize({ width: 1240, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1')
  const root = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="agenda"]')
  const original = await childIds(root)
  const parent = page.getByRole('treeitem', { name: 'Page', exact: true })
  await parent.press('Enter')
  const trigger = button(page, 'Reorder children')
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Reorder children', exact: true })
  const list = dialog.getByRole('listbox', { name: 'Child order' })
  const row = (id: string) => list.locator('[data-child-id="' + id + '"]')
  await row('session-0').click()
  const multi = button(dialog, 'Select multiple')
  await multi.click()
  await row('session-1').click({ modifiers: ['Shift'] })
  expect(await draftIds(list, true)).toEqual(['session-0', 'reserve-0', 'session-1'])
  await button(dialog, 'Move to end').click()
  expect(await draftIds(list)).toEqual([
    'heading',
    'reserve-1',
    'session-0',
    'reserve-0',
    'session-1',
  ])
  await expect(dialog.getByText('3 selected', { exact: true })).toBeVisible()
  if (info.project.name === 'chromium')
    await info.attach('reorder-multiple-sdk', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await dialog.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
  expect(await childIds(root)).toEqual(original)
  await button(page, 'Search commands').press('Enter')
  const query = page.getByRole('combobox', { name: 'Search commands' })
  await query.fill('Edit history')
  await query.press('Enter')
  await expect(
    page.getByRole('dialog', { name: 'Edit history', exact: true }).getByRole('option'),
  ).toHaveCount(1)
  expect(errors).toEqual([])
})

test('搜尋中的 Shift 範圍只勾選命中，宿主鎖定子項後不能套用舊草稿', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/')
  const ids = Array.from({ length: 46 }, (_, n) => 'item-' + (n + 1))
  const special = new Set([1, 4, 27, 38, 42])
  const doc = {
    version: 1,
    root: {
      id: 'schedule',
      name: '課程議程',
      type: 'section',
      children: ids.map((id, i) => ({
        id,
        type: 'text',
        tagName: 'p',
        name: (special.has(i + 1) ? '專場 ' : '活動 ') + (i + 1),
        content: '內容 ' + (i + 1),
        locked: i === 35,
      })),
    },
  }
  await page.evaluate((data) => localStorage.setItem('sigil-demo', JSON.stringify(data)), doc)
  await button(page, '讀 localStorage').click()
  await page.getByRole('treeitem', { name: '課程議程', exact: true }).click()
  await button(page.getByRole('toolbar', { name: '元件操作' }), '排列子元件').click()
  const dialog = page.getByRole('dialog', { name: '排列子元件', exact: true })
  const list = dialog.getByRole('listbox')
  await button(dialog, '多選移動').click()
  await dialog.getByRole('searchbox').fill('專場')
  await list.locator('[data-child-id="item-27"]').click({ modifiers: ['Shift'] })
  expect(await draftIds(list, true)).toEqual(['item-1', 'item-4', 'item-27'])
  await button(dialog, '移到結尾').click()
  await expect(button(dialog, '套用順序')).toBeEnabled()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilApp }).__sigil.engine.update('item-4', { locked: true }),
  )
  await expect(button(dialog, '套用順序')).toBeDisabled()
  await expect(button(dialog, '取消')).toBeFocused()
  await button(dialog, '取消').press('Enter')
  const actual = await page.evaluate(() =>
    (window as unknown as { __sigil: SigilApp }).__sigil.engine
      .getTree()
      .children!.map((c) => ({ id: c.id, locked: !!c.locked })),
  )
  expect(actual.map((c) => c.id)).toEqual(ids)
  expect(actual.filter((c) => c.locked).map((c) => c.id)).toEqual(['item-4', 'item-36'])
  expect(errors).toEqual([])
})

test.describe('320px 觸控連選', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('指定起點後跨頁點選終點，取消連選保留勾選並可改到鎖區另一側', async ({ page }, info) => {
    const entries = Array.from({ length: 65 }, (_, i) => ({
      id: 'session-' + (i + 1),
      name: '場次 ' + (i + 1),
      locked: i === 49,
    }))
    const { root, trigger, dialog, list, row, errors } = await openSchedule(page, entries, true)
    await row('session-37').tap()
    await button(dialog, '多選移動').tap()
    const start = button(dialog, '從此項連選')
    const cancelRange = button(dialog, '取消連選')
    await start.tap()
    await expect(row('session-37')).toHaveAttribute('data-range-start', '')
    await expect(cancelRange).toBeVisible()
    await button(dialog, '下一頁').tap()
    await expect(dialog.getByText(/從「場次 37」開始/)).toBeVisible()
    const visibleRows = await checkCompactRows(dialog, list)
    await info.attach('range-page-visible-rows', {
      contentType: 'application/json',
      body: JSON.stringify({ visibleRows }),
    })
    await row('session-44').tap()
    await expect(start).toBeVisible()
    await expect(dialog.getByText('已選 8 項', { exact: true })).toBeVisible()
    expect(await draftIds(list, true)).toEqual([
      'session-41',
      'session-42',
      'session-43',
      'session-44',
    ])
    await button(dialog, '上一頁').tap()
    expect(await draftIds(list, true)).toEqual([
      'session-37',
      'session-38',
      'session-39',
      'session-40',
    ])
    await button(dialog, '下一頁').tap()
    await start.tap()
    const other = row('session-51')
    await expect(other).toHaveAttribute('aria-disabled', 'true')
    await other.scrollIntoViewIfNeeded()
    const hit = await geometry(other)
    expect(hit.hit).toBe(true)
    await page.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height / 2)
    await expect(cancelRange).toBeVisible()
    await expect(dialog.getByText('已選 8 項', { exact: true })).toBeVisible()
    await cancelRange.tap()
    await expect(start).toBeVisible()
    await expect(dialog.getByText('已選 8 項', { exact: true })).toBeVisible()
    await button(dialog, '清除選取').tap()
    await other.tap()
    await expect(other).toHaveAttribute('aria-selected', 'true')
    await expect(row('session-49')).toHaveAttribute('aria-disabled', 'true')
    await start.tap()
    await expect(cancelRange).toBeVisible()
    if (info.project.name === 'chromium')
      await info.attach('reorder-multiple-range', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await cancelRange.tap()
    await button(dialog, '移到結尾').tap()
    await button(dialog, '取消').tap()
    await expect(trigger).toBeFocused()
    expect(await childIds(root)).toEqual(entries.map((entry) => entry.id))
    expect(errors).toEqual([])
  })
})
