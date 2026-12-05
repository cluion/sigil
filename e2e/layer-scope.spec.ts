import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

test('the embedded editor selects matching sibling links and changes their destination', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 730 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  await expect(frame.getByRole('heading', { name: 'Morning session' })).toBeVisible()
  const before = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const link = (id: string) => ({
      id,
      type: 'text',
      tagName: 'a',
      content: id,
      attributes: { href: '#section' },
    })
    const root = engine.getTree().id
    engine.insert(root, {
      id: 'sibling-links',
      type: 'section',
      children: [
        link('Book'),
        { id: 'note', type: 'text', content: 'Printed note' },
        link('Confirm'),
        link('Observe'),
        { id: 'protected', type: 'text', content: 'Staff', locked: true },
        link('Manage'),
      ],
    })
    engine.select('Book')
    return engine.toJSON()
  })
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill('Select matching layers')
  await expect(
    page.getByRole('option', { name: 'Select matching layers', exact: true }),
  ).toBeVisible()
  await query.press('Enter')
  const group = page.getByRole('group', { name: 'Canvas selection' })
  await expect(group.getByRole('button', { name: 'Layer actions' })).toBeFocused()
  await expect(group.getByRole('status')).toContainText('3 layers selected')
  await expect(frame.locator('[data-sigil-id="Book"]')).toHaveAttribute('data-sigil-selected', '1')
  await expect(frame.locator('[data-sigil-batch-selected]')).toHaveText(['Confirm', 'Observe'])
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
    ),
  ).toEqual(before)
  const actions = group.getByRole('button', { name: 'Layer actions', exact: true })
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: 'Review selected layers', exact: true }).press('Enter')
  const review = page.getByRole('dialog', { name: 'Review selected layers', exact: true })
  await review
    .getByRole('searchbox', { name: 'Search selected layers', exact: true })
    .fill('observe')
  await review.getByRole('checkbox', { name: 'Observe', exact: true }).press('Space')
  await review.getByRole('button', { name: 'Apply selection', exact: true }).press('Enter')
  await expect(actions).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('2 layers selected')
  await expect(frame.locator('[data-sigil-batch-selected]')).toHaveText(['Confirm'])
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: 'Change link destinations', exact: true }).press('Enter')
  const retarget = page.getByRole('dialog', { name: 'Change link destinations', exact: true })
  await expect(retarget.getByRole('textbox', { name: 'Web address' })).toBeFocused()
  await retarget.getByRole('combobox', { name: 'Destination type' }).selectOption('email')
  const mailbox = retarget.getByRole('textbox', { name: 'Email', exact: true })
  await mailbox.fill('workshops@example.com')
  await expect(retarget.getByRole('status')).toContainText('mailto:workshops@example.com')
  await mailbox.press('Enter')
  await expect(retarget).toBeHidden()
  await expect(actions).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('Updated 2 link destinations')
  await expect(frame.locator('[data-sigil-id="Book"]')).toHaveAttribute(
    'href',
    'mailto:workshops@example.com',
  )
  await expect(frame.locator('[data-sigil-id="Confirm"]')).toHaveAttribute(
    'href',
    'mailto:workshops@example.com',
  )
  await expect(frame.locator('[data-sigil-id="Manage"]')).toHaveAttribute('href', '#section')
  await expect(frame.locator('[data-sigil-id="Observe"]')).toHaveAttribute('href', '#section')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(frame.locator('[data-sigil-id="Book"]')).toHaveAttribute('href', '#section')
  await expect(frame.locator('[data-sigil-id="Confirm"]')).toHaveAttribute('href', '#section')
  expect(errors).toEqual([])
})

const draft: SigilDoc = {
  version: 1,
  meta: { title: '版畫工作室開放日' },
  root: {
    id: 'program',
    type: 'section',
    name: '版畫工作室開放日',
    style: { padding: '20px', color: '#233648', background: '#f3f1e9' },
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: '版畫工作室開放日' },
      ...['上午', '下午'].map((session, index) => ({
        id: 'card-' + index,
        type: 'section',
        name: '體驗卡',
        tagName: 'article',
        style: {
          background: '#ffffff',
          padding: '20px',
          'margin-bottom': '12px',
          border: '1px solid #bbc9c2',
        },
        children: [
          { id: 'title-' + index, type: 'text', tagName: 'h2', content: session + '場次' },
          { id: 'note-' + index, type: 'text', tagName: 'p', content: '報名須知' },
          {
            id: 'link-' + index,
            type: 'text',
            tagName: 'a',
            content: '報名',
            attributes: { href: '#fees-' + index },
            style: { display: 'inline-block', padding: '6px 12px', color: '#24523b' },
          },
        ],
      })),
    ],
  },
}

const frame = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const node = (page: Page, id: string) => frame(page).locator('[data-sigil-id="' + id + '"]')
const panel = (page: Page) => page.locator('.sigil-layer-search')
const results = (page: Page) => panel(page).locator('[data-layer-result]')
const ids = (rows: Locator) =>
  rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-layer-result')))
const button = (host: Locator | Page, name: string) =>
  host.getByRole('button', { name, exact: true })
const query = (page: Page) => panel(page).getByRole('searchbox')
const kind = (page: Page) => panel(page).getByRole('combobox')

async function pickOnCanvas(
  page: Page,
  target: Locator,
  action: 'click' | 'tap' | 'context',
  padding = false,
) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
  const box = (await target.boundingBox())!
  const x = box.x + (padding ? 7 : box.width / 2)
  const y = box.y + (padding ? 10 : box.height / 2)
  if (action === 'tap') await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y, { button: action === 'context' ? 'right' : 'left' })
}

async function expectCardNumber(page: Page, number: number) {
  const scope = panel(page).locator('.sigil-layer-search-scope-name')
  const ordinal = '(' + number + '/2)'
  await expect(scope).toContainText('體驗卡 ' + ordinal)
  await expect(query(page)).toHaveAccessibleDescription(new RegExp('體驗卡 .*' + number + '/2'))
  const visible = await scope.evaluate((el, value) => {
    const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let part = walker.nextNode(); part; part = walker.nextNode()) {
      const offset = part.textContent?.indexOf(value) ?? -1
      if (offset < 0) continue
      const range = el.ownerDocument.createRange()
      range.setStart(part, offset)
      range.setEnd(part, offset + value.length)
      const text = range.getBoundingClientRect()
      const clip = el.getBoundingClientRect()
      return text.width > 0 && text.left >= clip.left - 1 && text.right <= clip.right + 1
    }
    return false
  }, ordinal)
  expect(visible, '同名容器項次完整顯示').toBe(true)
}

async function openActivity(page: Page, doc = draft) {
  const errors = await prepareDemo(page)
  await page.addInitScript((doc) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
  }, doc)
  await page.goto('/activity/')
  await expect(node(page, 'title')).toHaveText('版畫工作室開放日')
  return errors
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('layer-scope-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test('從大綱選取整節內容，搬到另一個容器並一次復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const doc: SigilDoc = {
    ...draft,
    root: {
      ...draft.root,
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: '版畫工作室開放日' },
        { id: 'morning', type: 'text', tagName: 'h2', content: '上午工作坊' },
        { id: 'intro', type: 'text', tagName: 'p', content: '帶上圍裙和畫具。' },
        {
          id: 'check-in',
          type: 'text',
          tagName: 'h3',
          content: '報到須知',
          attributes: { id: 'check-in-info' },
        },
        {
          id: 'link',
          type: 'text',
          tagName: 'a',
          content: '查看報到',
          attributes: { href: '#check-in-info' },
        },
        { id: 'afternoon', type: 'text', tagName: 'h2', content: '下午工作坊' },
        { id: 'afternoon-info', type: 'text', tagName: 'p', content: '下午兩點開放。' },
        { id: 'destination', type: 'section', tagName: 'section', name: '會後資料' },
      ],
    },
  }
  const errors = await openActivity(page, doc)
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('標題大綱').click()
  await button('H2 上午工作坊').press('Enter')
  await expect(node(page, 'morning')).toHaveAttribute('data-sigil-selected', '1')
  await button('搜尋指令').press('Enter')
  const query = page.getByRole('dialog', { name: '指令面板' }).getByRole('combobox')
  await query.fill('選取目前章節內容')
  await query.press('Enter')
  const group = page.getByRole('group', { name: '畫布多選' })
  const actions = group.getByRole('button', { name: '圖層動作' })
  await expect(actions).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('已選 4 個元件')
  await expect(frame.locator('[data-sigil-batch-selected]')).toHaveText([
    '帶上圍裙和畫具。',
    '報到須知',
    '查看報到',
  ])
  await expect(button('復原')).toBeDisabled()
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: '移動所選', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '移動元件' })
  await dialog.getByRole('searchbox', { name: '搜尋目的地' }).fill('會後資料')
  await expect(dialog.getByRole('combobox', { name: '目的地', exact: true })).toHaveValue(
    'destination',
  )
  await screenshot(page, info, 'move-section-studio')
  await dialog.getByRole('button', { name: '移動', exact: true }).press('Enter')
  await expect(dialog).toBeHidden()

  const moved = node(page, 'destination').locator(':scope > [data-sigil-id]')
  await expect(moved).toHaveText(['上午工作坊', '帶上圍裙和畫具。', '報到須知', '查看報到'])
  await expect(node(page, 'afternoon').locator('+ [data-sigil-id]')).toHaveText('下午兩點開放。')
  await expect(node(page, 'link')).toHaveAttribute('href', '#check-in-info')
  await button('復原').press('Enter')
  await expect(moved).toHaveCount(0)
  await expect(node(page, 'title').locator('+ [data-sigil-id]')).toHaveText('上午工作坊')
  await expect(node(page, 'link').locator('+ [data-sigil-id]')).toHaveText('下午工作坊')
  await expect(button('復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 章節多選', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('從段落觸控選取目前章節，保護鎖定範圍並建立完整副本', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'workshop',
            type: 'text',
            tagName: 'h2',
            content: 'Morning workshop',
            attributes: { id: 'morning-workshop' },
          },
          { id: 'intro', type: 'text', tagName: 'p', content: 'Workshop instructions' },
          {
            id: 'link',
            type: 'text',
            tagName: 'a',
            content: 'Review workshop',
            attributes: { href: '#morning-workshop' },
            locked: true,
          },
          { id: 'afternoon', type: 'text', tagName: 'h2', content: 'Afternoon workshop' },
        ],
      })
    })
    const intro = node(page, 'intro')
    await intro.scrollIntoViewIfNeeded()
    const box = (await intro.boundingBox())!
    await page.touchscreen.tap(box.x + 14, box.y + box.height / 2)
    await expect(intro).toHaveAttribute('data-sigil-selected', '1')
    const group = page.getByRole('group', { name: 'Canvas selection' })
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(
          'select-section-content',
        ),
      ),
    ).toBe(false)
    await expect(group).toBeHidden()
    await expect(intro).toHaveAttribute('data-sigil-selected', '1')

    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('link', {
        locked: false,
      }),
    )
    await page.getByRole('button', { name: 'Search commands', exact: true }).tap()
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    await palette.getByRole('combobox').fill('Select current section content')
    await palette.getByRole('option', { name: 'Select current section content', exact: true }).tap()
    const actions = group.getByRole('button', { name: 'Layer actions', exact: true })
    await expect(actions).toBeFocused()
    await expect(group.getByRole('status')).toHaveText('3 layers selected')
    await expect(node(page, 'workshop')).toHaveAttribute('data-sigil-selected', '1')
    await expect(node(page, 'intro')).toHaveAttribute('data-sigil-batch-selected', '1')
    await expect(node(page, 'link')).toHaveAttribute('data-sigil-batch-selected', '1')
    await expect(node(page, 'afternoon')).not.toHaveAttribute('data-sigil-batch-selected', '1')
    await screenshot(page, info, 'select-section-sdk')
    await actions.tap()
    await page.getByRole('menuitem', { name: 'Duplicate selected layers', exact: true }).tap()
    const frame = page.frameLocator('.sigil-canvas-iframe')
    const copy = frame.locator('#morning-workshop-copy')
    await expect(copy).toHaveText('Morning workshop')
    await expect(copy.locator('+ p')).toHaveText('Workshop instructions')
    await expect(copy.locator('+ p + a')).toHaveAttribute('href', '#morning-workshop-copy')
    await expect(node(page, 'link')).toHaveAttribute('href', '#morning-workshop')
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      ),
    ).toBe(true)
    await expect(copy).toHaveCount(0)
    await expect(node(page, 'link').locator('+ [data-sigil-id]')).toHaveText('Afternoon workshop')
    expect(errors).toEqual([])
  })
})

test('從畫布指定同名卡片，檢查容器的搜尋、篩選與方向鍵預覽，再切回全頁比較', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openActivity(page)
  const search = query(page)
  await search.fill('報名')
  await kind(page).selectOption('link')
  await expect.poll(() => ids(results(page))).toEqual(['link-0', 'link-1'])
  await screenshot(page, info, 'entire-page')
  const card = node(page, 'card-1')
  await pickOnCanvas(page, card, 'context', true)
  await page.getByRole('menuitem', { name: '搜尋此容器', exact: true }).click()
  await expect(search).toBeFocused()
  await expectCardNumber(page, 2)
  await expect(search).toHaveValue('報名')
  await expect(kind(page)).toHaveValue('link')
  await expect.poll(() => ids(results(page))).toEqual(['link-1'])
  await expect(kind(page).locator('option[value="all"]')).toContainText('(2)')
  await search.press('ArrowDown')
  await expect(results(page)).toBeFocused()
  await expect(frame(page).locator('[data-sigil-layer-preview]')).toHaveAttribute(
    'data-sigil-id',
    'link-1',
  )
  await expect(card).toHaveAttribute('data-sigil-selected', '1')
  await screenshot(page, info, 'desktop')
  await results(page).press('ArrowUp')
  await expect(search).toBeFocused()
  await expect(frame(page).locator('[data-sigil-layer-preview]')).toHaveCount(0)
  await button(panel(page), '搜尋整頁').click()
  await expect(search).toHaveValue('報名')
  await expect(kind(page)).toHaveValue('link')
  await expect.poll(() => ids(results(page))).toEqual(['link-0', 'link-1'])
  await button(panel(page), '搜尋此容器').click()
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await expect(kind(page)).toHaveValue('all')
  await expect.poll(() => ids(results(page))).toEqual(['title-1', 'note-1', 'link-1'])
  await search.press('Escape')
  await expect(page.getByRole('tree', { name: '圖層', exact: true })).toBeVisible()
  await expect(button(panel(page), '搜尋整頁')).toBeHidden()
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 觸控', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true })
  test('從卡片內的連結開啟容器範圍，點選結果後回到原本的搜尋', async ({ page }, info) => {
    const errors = await openActivity(page)
    const link = node(page, 'link-0')
    await pickOnCanvas(page, link, 'tap')
    await expect(link).toHaveAttribute('data-sigil-selected', '1')
    await button(page, '搜尋指令').tap()
    const palette = page.getByRole('dialog', { name: '指令面板' })
    await palette.getByRole('combobox').fill('搜尋此容器')
    await palette.getByRole('option').tap()
    const search = query(page)
    await expect(search).toBeFocused()
    await expectCardNumber(page, 1)
    await expect.poll(() => ids(results(page))).toEqual(['title-0', 'note-0', 'link-0'])
    await search.fill('報名')
    await expect.poll(() => ids(results(page))).toEqual(['note-0', 'link-0'])
    const entire = button(panel(page), '搜尋整頁')
    const position = () =>
      entire.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return {
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          width: r.width,
          height: r.height,
          hit: el.contains(hit),
          covering: hit?.className,
        }
      })
    await screenshot(page, info, 'compact')
    await info.attach('compact-scope-geometry', {
      body: JSON.stringify(await position()),
      contentType: 'application/json',
    })
    expect((await position()).height).toBeGreaterThanOrEqual(44)
    await expect.poll(async () => (await position()).hit).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await panel(page).locator('[data-layer-result="note-0"]').tap()
    const drawer = page.locator('[data-compact-panel="settings"]')
    await expect(drawer.getByRole('textbox', { name: '內容', exact: true })).toHaveValue('報名須知')
    await button(drawer, '圖層').tap()
    await expect(search).toHaveValue('報名')
    await expect.poll(() => ids(results(page))).toEqual(['note-0', 'link-0'])
    await entire.tap()
    await expect.poll(() => ids(results(page))).toEqual(['note-0', 'link-0', 'note-1', 'link-1'])
    await button(drawer, '關閉面板').tap()
    await button(page, '更多工具').tap()
    await expect(button(page, '復原')).toBeDisabled()
    expect(errors).toEqual([])
  })
})

test('英文嵌入版可從相片縮小搜尋範圍，接著用鍵盤選取結果', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?image-width&sections')
  const photo = node(page, 'cover-photo')
  await pickOnCanvas(page, photo, 'click')
  const gallery = page.getByRole('tree').locator('[role=treeitem][data-layer-id="gallery"]')
  await gallery.press('Enter')
  await expect(node(page, 'gallery')).toHaveAttribute('data-sigil-selected', '1')
  const local = button(panel(page), 'Search within container')
  await expect(local).toBeEnabled()
  await local.click()
  await expect(query(page)).toBeFocused()
  await expect.poll(() => ids(results(page))).toEqual(['cover-link', 'cover-photo'])
  await kind(page).selectOption('image')
  await expect.poll(() => ids(results(page))).toEqual(['cover-photo'])
  await expect(button(panel(page), 'Search entire page')).toBeVisible()
  await screenshot(page, info, 'sdk')
  await query(page).press('ArrowDown')
  await expect(results(page)).toBeFocused()
  await results(page).press('Enter')
  await expect(photo).toHaveAttribute('data-sigil-selected', '1')
  await expect(page.locator('.sigil-sdk')).toHaveClass(/sigil-theme-dark/)
  expect(errors).toEqual([])
})

for (const hidden of [false, true]) {
  test(
    '圖層面板' + (hidden ? '關閉' : '開啟') + '時，宿主移除並重用容器 ID，搜尋保留原邊界與查詢',
    async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const errors = await prepareDemo(page)
      await page.goto('/')
      await page.evaluate((doc) => localStorage.setItem('sigil-demo', JSON.stringify(doc)), draft)
      await button(page, '讀 localStorage').click()
      await pickOnCanvas(page, node(page, 'card-1'), 'click', true)
      await button(panel(page), '搜尋此容器').click()
      const search = query(page)
      await search.fill('報名')
      await kind(page).selectOption('link')
      await expect.poll(() => ids(results(page))).toEqual(['link-1'])
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilApp }).__sigil.engine.update('card-1', {
          name: '晚間加場',
        }),
      )
      await expect(panel(page)).toContainText('晚間加場')
      await expect.poll(() => ids(results(page))).toEqual(['link-1'])
      const toggle = button(page, '頁面結構')
      if (hidden) {
        await toggle.click()
        await expect(search).toBeHidden()
      }
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilApp }).__sigil.engine.remove('card-1'),
      )
      const removed = panel(page).getByRole('status')
      if (!hidden) {
        await expect(removed).toContainText('搜尋的容器已不存在')
        await expect(results(page)).toHaveCount(0)
      }
      const replacement = draft.root.children![2]!
      await page.evaluate(
        (node) =>
          (window as unknown as { __sigil: SigilApp }).__sigil.engine.insert('program', node),
        replacement,
      )
      if (hidden) await toggle.click()
      await expect(removed).toContainText('搜尋的容器已不存在')
      await expect(results(page)).toHaveCount(0)
      await button(panel(page), '搜尋整頁').click()
      await expect(search).toHaveValue('報名')
      await expect(kind(page)).toHaveValue('link')
      await expect.poll(() => ids(results(page))).toEqual(['link-0', 'link-1'])
      await expect(button(panel(page), '搜尋整頁')).toBeHidden()
      expect(errors).toEqual([])
    },
  )
}

test('宿主開啟另一份含相同卡片 ID 的文件，回到新文件的圖層樹', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const load = async (doc: SigilDoc) => {
    await page.evaluate((value) => localStorage.setItem('sigil-demo', JSON.stringify(value)), doc)
    await button(page, '讀 localStorage').click()
  }
  await load(draft)
  await pickOnCanvas(page, node(page, 'card-1'), 'click', true)
  await button(panel(page), '搜尋此容器').click()
  await query(page).fill('報名')
  await expect.poll(() => ids(results(page))).toEqual(['note-1', 'link-1'])
  const next = structuredClone(draft)
  next.root.id = 'autumn'
  next.root.name = '秋季版畫工作室'
  await load(next)
  await expect(node(page, 'autumn')).toBeAttached()
  await expect(page.getByRole('treeitem', { name: '秋季版畫工作室', exact: true })).toBeVisible()
  await expect(button(panel(page), '搜尋整頁')).toBeHidden()
  await query(page).fill('報名')
  await kind(page).selectOption('link')
  await expect.poll(() => ids(results(page))).toEqual(['link-0', 'link-1'])
  expect(errors).toEqual([])
})

test.describe('320px 英文嵌入', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('從畫布工具列進入指定範圍後，搜尋欄會出現在實際可點位置', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?image-width')
    const photo = node(page, 'cover-photo')
    await pickOnCanvas(page, photo, 'tap')
    const toolbar = page.getByRole('toolbar', { name: 'Component actions' })
    const within = button(toolbar, 'Search within container')
    if (!(await within.isVisible())) await button(toolbar, 'More component actions').tap()
    await within.tap()
    const search = query(page)
    await expect(search).toBeFocused()
    const point = () =>
      search.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
        return {
          top: rect.top,
          bottom: rect.bottom,
          x: rect.x,
          width: rect.width,
          viewportHeight: innerHeight,
          hit: el.contains(hit),
        }
      })
    await info.attach('embedded-search-geometry', {
      body: JSON.stringify(await point()),
      contentType: 'application/json',
    })
    await screenshot(page, info, 'sdk-compact')
    await expect.poll(async () => (await point()).hit).toBe(true)
    await expect(search).toBeInViewport({ ratio: 1 })
    await expect.poll(() => ids(results(page))).toEqual(['cover-photo'])
    await search.fill('Workshop cover')
    await expect(results(page)).toHaveCount(1)
    expect(errors).toEqual([])
  })
})
