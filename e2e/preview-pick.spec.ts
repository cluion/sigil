import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const content = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const pick = (page: Page) => button(page, '選取元件來編輯')
const candidate = (page: Page) => content(page).locator('[data-sigil-preview-candidate]')
const selected = (page: Page) => content(page).locator('[data-sigil-selected="1"]')

test('Studio 從指令搜尋跳到章節編輯，取消時保留選取與查詢', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const doc: SigilDoc = {
    version: 1,
    root: {
      id: 'print-studio',
      type: 'section',
      children: [
        { id: 'intro', type: 'text', tagName: 'h1', content: '版畫工作坊' },
        {
          id: 'afternoon',
          type: 'section',
          name: '下午套色場',
          style: { 'margin-top': '140vh' },
          children: [{ id: 'materials', type: 'text', tagName: 'h2', content: '材料清單' }],
        },
      ],
    },
  }
  await page.addInitScript(
    (draft) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft)),
    doc,
  )
  await page.goto('/activity/')
  const intro = await visibleCenter(
    page,
    content(page).getByRole('heading', { name: '版畫工作坊' }),
  )
  await page.mouse.click(intro.x, intro.y)
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'intro')
  const commands = button(page, '搜尋指令')
  const finder = page.getByRole('dialog', { name: '尋找章節', exact: true })
  const query = finder.getByRole('searchbox', { name: '搜尋標題或區段' })
  async function openFinder() {
    await commands.press('Enter')
    const palette = page.getByRole('dialog', { name: '指令面板' })
    const search = palette.getByRole('combobox')
    await search.fill('尋找章節')
    await palette.getByRole('option', { name: '尋找章節', exact: true }).click()
    await expect(query).toBeFocused()
  }

  await openFinder()
  await query.fill('下午 材料')
  const match = finder.getByRole('button', { name: /材料清單.*下午套色場/ })
  await expect(match).toBeVisible()
  await query.evaluate((el) => {
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    )
  })
  await expect(finder).toBeVisible()
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'intro')
  await query.press('Escape')
  await expect(finder).toBeHidden()
  await expect(commands).toBeFocused()
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'intro')
  await openFinder()
  await expect(query).toHaveValue('下午 材料')
  await query.press('ArrowDown')
  await expect(match).toBeFocused()
  if (info.project.name === 'chromium')
    await info.attach('studio-find-edit-section', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await match.press('Enter')
  await expect(finder).toBeHidden()
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'materials')
  await expect(selected(page)).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('toolbar', { name: '元件操作' })).toBeFocused()
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  await button(page, '上一個選取').press('Enter')
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'intro')
  await expect(selected(page)).toBeInViewport()
  expect(errors).toEqual([])
})

test('Studio 從任一元件跳至相鄰標題，略過隱藏標題且到末尾時停止', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const draft: SigilDoc = {
    version: 1,
    root: {
      id: 'heading-navigation',
      type: 'section',
      children: [
        { id: 'opening', type: 'text', tagName: 'h1', content: '課程總覽' },
        { id: 'description', type: 'text', tagName: 'p', content: '課程說明' },
        {
          id: 'hidden-heading',
          type: 'text',
          tagName: 'h2',
          content: '只供其他版面使用',
          style: { display: 'none' },
        },
        {
          id: 'materials',
          type: 'section',
          tagName: 'details',
          style: { 'margin-top': '115vh' },
          children: [
            { id: 'materials-summary', type: 'text', tagName: 'summary', content: '展開材料' },
            { id: 'materials-heading', type: 'text', tagName: 'h2', content: '材料清單' },
          ],
        },
      ],
    },
  }
  await page.addInitScript(
    (document) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(document)),
    draft,
  )
  await page.goto('/activity/')
  const paragraph = await visibleCenter(page, content(page).getByText('課程說明', { exact: true }))
  await page.mouse.click(paragraph.x, paragraph.y)
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'description')
  const details = content(page).locator('details')
  await expect(details).toHaveJSProperty('open', false)
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  const query = palette.getByRole('combobox')
  const previous = '上一個標題'
  const next = '下一個標題'
  async function searchCommand(name: string) {
    await button(page, '搜尋指令').press('Enter')
    await query.fill(name)
    return palette.getByRole('option', { name, exact: true })
  }
  async function step(name: string) {
    await expect(await searchCommand(name)).toBeVisible()
    await query.press('Enter')
    await expect(palette).toBeHidden()
  }
  await step(previous)
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'opening')
  await expect(await searchCommand(previous)).toHaveCount(0)
  await query.press('Escape')
  await step(next)
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'materials-heading')
  await expect(details).toHaveJSProperty('open', true)
  await expect(selected(page)).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('toolbar', { name: '元件操作' })).toBeFocused()
  await expect(await searchCommand(next)).toHaveCount(0)
  await query.press('Escape')
  await button(page, '上一個選取').press('Enter')
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'opening')
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test('Studio 尋找章節可從目前段落開在長清單中段，並保留原有搜尋', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const draft: SigilDoc = {
    version: 1,
    root: {
      id: 'session-list',
      type: 'section',
      children: Array.from({ length: 77 }, (_, index) => {
        const number = String(index + 1).padStart(2, '0')
        return {
          id: 'session-' + number,
          type: 'section',
          name: '第 ' + number + ' 場',
          children: [
            {
              id: 'heading-' + number,
              type: 'text',
              tagName: 'h2',
              content: number === '53' ? '材料清單' : '工作坊 ' + number,
            },
            { id: 'copy-' + number, type: 'text', tagName: 'p', content: '場次說明 ' + number },
          ],
        }
      }),
    },
  }
  await page.addInitScript(
    (document) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(document)),
    draft,
  )
  await page.goto('/activity/')
  const paragraph = content(page).getByText('場次說明 53', { exact: true })
  await paragraph.scrollIntoViewIfNeeded()
  const { x, y } = await visibleCenter(page, paragraph)
  await page.mouse.click(x, y)
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'copy-53')
  const finder = page.getByRole('dialog', { name: '尋找章節', exact: true })
  const query = finder.getByRole('searchbox')
  const locate = finder.getByRole('button', { name: '在清單中定位', exact: true })
  const current = finder.locator('button[aria-current="location"]')
  async function openFinder() {
    await button(page, '搜尋指令').press('Enter')
    const palette = page.getByRole('dialog', { name: '指令面板' })
    const search = palette.getByRole('combobox')
    await search.fill('尋找章節')
    await expect(palette.getByRole('option', { name: '尋找章節', exact: true })).toBeVisible()
    await search.press('Enter')
    await expect(query).toBeFocused()
  }
  await openFinder()
  await expect(locate).toHaveAccessibleDescription(/目前章節.*材料清單.*第 53 場/)
  await expect(current).toHaveAccessibleName(/材料清單.*第 53 場/)
  await expect(current).toBeInViewport({ ratio: 1 })
  await expect(finder.getByRole('listitem')).toHaveCount(24)
  await expect(finder.getByRole('button', { name: /工作坊 01/ })).toHaveCount(0)
  await finder.getByRole('button', { name: '前一批標題' }).press('Enter')
  await expect(finder.getByRole('button', { name: /工作坊 48/ })).toBeFocused()
  await expect(current).toHaveCount(0)

  await query.fill('工作坊 07')
  await expect(finder.getByRole('listitem')).toHaveCount(1)
  await expect(locate).toBeVisible()
  await query.press('Escape')
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'copy-53')
  await openFinder()
  await expect(query).toHaveValue('工作坊 07')
  await expect(finder.getByRole('listitem')).toHaveCount(1)
  await locate.press('Enter')
  await expect(query).toHaveValue('')
  await expect(current).toBeFocused()
  await expect(current).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('current-section-studio.png') })
  await current.press('ArrowDown')
  const following = finder.getByRole('button', { name: /工作坊 54/ })
  await expect(following).toBeFocused()
  await following.press('Enter')
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'heading-54')
  await expect(finder).toBeHidden()
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test('Studio 可從預覽的章節清單直接編輯指定標題，鎖定章節仍可跳轉', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const draft: SigilDoc = {
    version: 1,
    root: {
      id: 'print-workshops',
      type: 'section',
      children: [
        { id: 'intro', type: 'text', tagName: 'h1', content: '印刷工坊' },
        ...['上午場', '晚間場'].map((name, index) => ({
          id: 'session-' + index,
          type: 'section',
          name,
          ...(index === 0 && { locked: true }),
          style: { 'margin-top': '115vh' },
          children: [
            { id: 'materials-' + index, type: 'text', tagName: 'h2', content: '材料清單' },
          ],
        })),
      ],
    },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    draft,
  )
  await page.goto('/activity/')
  await button(page, '預覽').press('Enter')
  const jump = button(page, '跳至章節')
  const finder = page.getByRole('dialog', { name: '跳至章節' })
  const search = finder.getByRole('searchbox')
  await jump.press('Enter')
  await search.fill('材料')
  await expect(finder.getByRole('listitem')).toHaveCount(2)
  await expect(finder.getByRole('button', { name: /^編輯標題.*上午場/ })).toHaveCount(0)
  await search.press('Enter')
  await expect(finder).toBeHidden()
  await expect(content(page).locator('[data-sigil-id="materials-0"]')).toBeFocused()
  await expect(jump).toBeVisible()

  await jump.press('Enter')
  await expect(search).toHaveValue('材料')
  await search.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(finder.getByRole('button', { name: /^H2 材料清單 晚間場/ })).toBeFocused()
  await page.keyboard.press('Tab')
  const edit = finder.getByRole('button', { name: /^編輯標題.*晚間場/ })
  await expect(edit).toBeFocused()
  if (info.project.name === 'chromium')
    await info.attach('studio-edit-heading-from-preview', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  await page.keyboard.press('Enter')
  await expect(jump).toBeHidden()
  const title = content(page).locator('[data-sigil-id="materials-1"]')
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  await expect(title).toBeInViewport()
  const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
  await expect(toolbar).toBeFocused()
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()

  await toolbar.getByRole('button', { name: '編輯文字', exact: true }).press('Enter')
  await expect(title).toBeFocused()
  await title.fill('晚間材料清單')
  await title.press('Enter')
  await expect(title).toHaveText('晚間材料清單')
  await button(page, '復原').press('Enter')
  await expect(title).toHaveText('材料清單')
  expect(errors).toEqual([])
})

test('embedded preview searches every heading and limits rendered rows', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: Array.from({ length: 32 }, (_, index) => ({
        id: 'session-' + index,
        type: 'text',
        tagName: 'h2',
        content: index < 2 ? 'Materials' : 'Session ' + (index + 1),
        style: { 'min-height': '95px' },
        ...(index === 29 && { attributes: { tabindex: '0' } }),
      })),
    })
  })
  await button(page, 'Preview').press('Enter')
  const jump = button(page, 'Jump to section')
  await expect(jump).toBeInViewport({ ratio: 1 })
  await jump.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Jump to section' })
  const search = dialog.getByRole('searchbox', { name: 'Search headings or sections' })
  await expect(dialog.getByRole('listitem')).toHaveCount(24)
  await expect(dialog.getByRole('button', { name: /^H2 Materials.*Occurrence 1/ })).toBeVisible()
  await expect(dialog.getByRole('button', { name: /^H2 Materials.*Occurrence 2/ })).toBeVisible()
  await dialog.getByRole('button', { name: 'Show more headings' }).press('Enter')
  await expect(dialog.getByRole('listitem')).toHaveCount(32)
  await expect(dialog.getByRole('button', { name: /^H2 Session 25$/ })).toBeFocused()
  await search.fill('Session 31')
  if (info.project.name === 'chromium')
    await info.attach('preview-sections-sdk', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await search.press('Enter')
  await expect(dialog).toBeHidden()
  const destination = content(page).getByRole('heading', { name: 'Session 31', exact: true })
  await expect(destination).toBeFocused()
  await expect(destination).toBeInViewport()
  await expect(destination).toHaveAttribute('tabindex', '-1')
  await destination.press('Escape')
  await expect(jump).toBeHidden()
  await expect(destination).not.toHaveAttribute('tabindex')

  await button(page, 'Preview').press('Enter')
  await jump.press('Enter')
  await search.fill('Session 30')
  await search.press('Enter')
  const authored = content(page).getByRole('heading', { name: 'Session 30', exact: true })
  await expect(authored).toBeFocused()
  await expect(authored).toHaveAttribute('tabindex', '0')
  await authored.press('Escape')
  await expect(authored).toHaveAttribute('tabindex', '0')
  expect(errors).toEqual([])
})

async function visibleCenter(page: Page, target: Locator) {
  await expect(target).toBeInViewport()
  const item = (await target.boundingBox())!
  const frame = (await page.locator('.sigil-canvas-iframe').boundingBox())!
  return {
    x: (Math.max(item.x, frame.x) + Math.min(item.x + item.width, frame.x + frame.width)) / 2,
    y: (Math.max(item.y, frame.y) + Math.min(item.y + item.height, frame.y + frame.height)) / 2,
  }
}

test('從預覽指向活動圖片並編輯，沿用原樣式分頁且不產生歷程', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const heading = content(page).getByRole('heading', { name: '秋日設計工作坊' })
  const image = content(page).getByRole('img', {
    name: '兩位參加者在木桌上排列藍色與橙色的版畫紙樣',
  })
  const styles = page.locator('.sigil-inspector').getByRole('tab', { name: '樣式', exact: true })
  const initial = await visibleCenter(page, heading)
  await page.mouse.click(initial.x, initial.y)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await styles.click()
  await button(page, '預覽').click()
  const original = (await image.elementHandle())!
  await pick(page).click()
  const point = await visibleCenter(page, image)
  await page.mouse.move(point.x, point.y)
  await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'activity-image')
  await expect(button(page, '取消選取元件')).toHaveAttribute('aria-pressed', 'true')
  if (info.project.name === 'chromium') {
    await info.attach('activity-image-picker', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  }
  await page.mouse.click(point.x, point.y)
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'activity-image')
  await expect(candidate(page)).toHaveCount(0)
  await expect(styles).toBeFocused()
  await expect(styles).toHaveAttribute('aria-selected', 'true')
  await expect(pick(page)).toBeHidden()
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(await image.evaluate((el, previous) => el === previous, original)).toBe(true)
  await original.dispose()
  expect(errors).toEqual([])
})

test('鍵盤瀏覽元件可取消後試用頁內連結，再次挑選能直接編輯另一個元件', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const heading = content(page).getByRole('heading', { name: '秋日設計工作坊' })
  const description = content(page).getByText('用紙張、色塊與油墨，親手完成一張屬於你的海報。', {
    exact: true,
  })
  const link = content(page).getByRole('link', { name: '查看活動資訊' })
  const point = await visibleCenter(page, heading)
  await page.mouse.click(point.x, point.y)
  await button(page, '預覽').press('Enter')
  await pick(page).press('Enter')
  await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'activity-title')
  // A page widget may request focus after the author has engaged the keyboard picker.
  await link.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }))
  await expect(page.getByRole('application', { name: '選取元件來編輯' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(candidate(page)).toHaveText(await description.innerText())
  await page.keyboard.press('Escape')
  await expect(candidate(page)).toHaveCount(0)
  await expect(pick(page)).toBeFocused()
  await expect(pick(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.sigil-inspector')).toBeHidden()
  await link.press('Enter')
  await expect(content(page).locator('#event-info')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '預覽')).toBeFocused()
  await button(page, '預覽').press('Enter')
  await pick(page).press('Enter')
  await page.keyboard.press('ArrowDown')
  await expect(candidate(page)).toHaveText(await description.innerText())
  await page.keyboard.press('Enter')
  await expect(description).toHaveAttribute('data-sigil-selected', '1')
  const inspector = page.locator('.sigil-inspector')
  await expect(inspector.getByRole('tab', { name: '內容', exact: true })).toBeFocused()
  await expect(inspector.getByRole('textbox', { name: '內容', exact: true })).toHaveValue(
    await description.innerText(),
  )
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 手機', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('SDK 預覽從實際閱讀位置顯示目前章節，觸控可接著跳轉', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 568 })
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: Array.from({ length: 74 }, (_, index) => ({
          id: 'section-' + (index + 1),
          type: 'section',
          name: 'Workshop ' + (index + 1),
          style: { 'min-height': '130px' },
          children: [
            {
              id: 'title-' + (index + 1),
              type: 'text',
              tagName: 'h2',
              content: 'Session ' + (index + 1),
            },
            ...(index === 57
              ? [
                  {
                    id: 'resources-disclosure',
                    type: 'section' as const,
                    tagName: 'details',
                    children: [
                      {
                        id: 'resources-summary',
                        type: 'text' as const,
                        tagName: 'summary',
                        content: 'Resources',
                      },
                      {
                        id: 'resources-title',
                        type: 'text' as const,
                        tagName: 'h3',
                        content: 'Hidden resources',
                      },
                    ],
                  },
                ]
              : []),
            {
              id: 'description-' + (index + 1),
              type: 'text',
              tagName: 'p',
              content: 'Workshop notes',
            },
          ],
        })),
      })
      engine.select('title-1')
    })
    await button(page, 'Preview').tap()
    const notes = content(page).locator('[data-sigil-id="description-58"]')
    await notes.evaluate((element) => {
      const frame = element.ownerDocument.defaultView!
      const height = element.ownerDocument.documentElement.clientHeight
      frame.scrollTo(0, frame.scrollY + element.getBoundingClientRect().top - height * 0.35 + 4)
    })
    await expect(notes).toBeInViewport()
    await expect(content(page).locator('details')).toHaveJSProperty('open', false)
    await button(page, 'Jump to section').tap()
    const finder = page.getByRole('dialog', { name: 'Jump to section', exact: true })
    const locate = finder.getByRole('button', { name: 'Show in list', exact: true })
    await expect(locate).toHaveAccessibleDescription(/Current section.*Session 58.*Workshop 58/)
    await expect(finder.getByRole('listitem')).toHaveCount(24)
    const current = finder.locator('button[aria-current="location"]')
    await expect(current).toBeInViewport({ ratio: 1 })
    await expect(current).toHaveAccessibleName(/Session 58.*Workshop 58/)
    await expect(finder.getByRole('button', { name: /^H3 Hidden resources/ })).toHaveCount(1)
    await expect(finder.getByRole('button', { name: /Session 1 Workshop 1/ })).toHaveCount(0)
    await expect(
      finder.getByRole('button', { name: 'Previous headings', exact: true }),
    ).toBeInViewport({
      ratio: 1,
    })
    await expect(
      finder.getByRole('button', { name: 'Show more headings', exact: true }),
    ).toBeInViewport({
      ratio: 1,
    })
    expect((await locate.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await locate.tap()
    await expect(current).toBeFocused()
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('current-section-sdk-320.png') })
    await finder.getByRole('button', { name: /^H2 Session 59.*Workshop 59/ }).tap()
    await expect(finder).toBeHidden()
    const destination = content(page).getByRole('heading', { name: 'Session 59', exact: true })
    await expect(destination).toBeInViewport()
    await expect(destination).toBeFocused()
    await expect(destination).not.toHaveAttribute('data-sigil-selected')
    const width = page.locator('.sigil-viewport-width-trigger')
    const before = await width.innerText()
    // Firefox touch emulation can omit click when moving from iframe focus to the host toolbar.
    const jump = button(page, 'Jump to section')
    if (info.project.name === 'firefox') await jump.press('Enter')
    else await jump.tap()
    await finder.getByRole('searchbox').fill('Hidden resources')
    const edit = finder.getByRole('button', { name: /^Edit heading .*Hidden resources/ })
    await expect(edit).toBeInViewport({ ratio: 1 })
    const rect = (await edit.boundingBox())!
    expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44)
    if (info.project.name === 'chromium')
      await info.attach('sdk-edit-heading-from-preview', {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
    await edit.tap()
    await expect(finder).toBeHidden()
    await expect(jump).toBeHidden()
    await expect(content(page).locator('details')).toHaveJSProperty('open', true)
    await expect(selected(page)).toHaveAttribute('data-sigil-id', 'resources-title')
    await expect(page.getByRole('toolbar', { name: 'Component actions' })).toBeFocused()
    await expect(width).toHaveText(before)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('SDK 在元件路徑持續跳至相鄰標題，顯示同名標題所屬區段', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const baseline = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'river',
            type: 'section',
            name: 'River Studio',
            children: [
              { id: 'river-heading', type: 'text', tagName: 'h2', content: 'Materials' },
              {
                id: 'desktop-heading',
                type: 'text',
                tagName: 'h3',
                content: 'Desktop supply list',
                hiddenOn: ['mobile'],
              },
            ],
          },
          {
            id: 'forest',
            type: 'section',
            name: 'Forest Studio',
            style: { 'margin-top': '110vh' },
            children: [
              {
                id: 'closed-details',
                type: 'section',
                tagName: 'details',
                children: [
                  {
                    id: 'disclosure-label',
                    type: 'text',
                    tagName: 'summary',
                    content: 'Equipment',
                  },
                  { id: 'forest-heading', type: 'text', tagName: 'h2', content: 'Materials' },
                ],
              },
              { id: 'finishing-heading', type: 'text', tagName: 'h2', content: 'Finishing' },
            ],
          },
        ],
      })
      engine.select('river-heading')
      return engine.toJSON()
    })
    await button(page, 'Mobile').tap()
    const details = content(page).locator('details')
    await expect(details).toHaveJSProperty('open', false)
    await button(page, 'Component path').tap()
    const dialog = page.getByRole('dialog', { name: 'Component path', exact: true })
    const headings = dialog.getByRole('group', { name: 'Adjacent headings', exact: true })
    const previous = headings.getByRole('button', { name: 'Previous heading', exact: true })
    const next = headings.getByRole('button', { name: 'Next heading', exact: true })
    await expect(previous).toBeDisabled()
    await expect(next).toHaveAccessibleDescription('Materials · Forest Studio')
    expect((await next.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await next.tap()
    await expect(selected(page)).toHaveAttribute('data-sigil-id', 'forest-heading')
    await expect(details).toHaveJSProperty('open', true)
    await expect(next).toBeFocused()
    await expect(previous).toHaveAccessibleDescription('Materials · River Studio')
    await expect(next).toHaveAccessibleDescription('Finishing · Forest Studio')
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('adjacent-headings-320.png') })
    await next.tap()
    await expect(selected(page)).toHaveAttribute('data-sigil-id', 'finishing-heading')
    await expect(next).toBeDisabled()
    await expect(previous).toBeFocused()
    await previous.tap()
    await expect(selected(page)).toHaveAttribute('data-sigil-id', 'forest-heading')
    await dialog.getByRole('button', { name: 'Close', exact: true }).tap()
    await expect(dialog).toBeHidden()
    await expect(selected(page)).toBeInViewport()
    const after = await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON(),
    )
    expect(after).toEqual(baseline)
    expect(errors).toEqual([])
  })

  test('英文 SDK 依區段選取同名標題，展開收合內容並遵循裝置篩選', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const baseline = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'river',
            type: 'section',
            name: 'River Studio',
            children: [
              { id: 'river-heading', type: 'text', tagName: 'h2', content: 'Materials' },
              {
                id: 'desktop-heading',
                type: 'text',
                tagName: 'h3',
                content: 'Desktop supply list',
                hiddenOn: ['mobile'],
              },
            ],
          },
          {
            id: 'forest',
            type: 'section',
            name: 'Forest Studio',
            style: { 'margin-top': '100vh' },
            children: [
              {
                id: 'disclosure',
                type: 'section',
                tagName: 'details',
                children: [
                  { id: 'summary', type: 'text', tagName: 'summary', content: 'Evening session' },
                  { id: 'forest-heading', type: 'text', tagName: 'h2', content: 'Materials' },
                ],
              },
            ],
          },
        ],
      })
      engine.select('river-heading')
      return JSON.stringify(engine.toJSON())
    })
    await button(page, 'Mobile').tap()
    const details = content(page).locator('details')
    await expect(details).toHaveJSProperty('open', false)
    await button(page, 'Search commands').tap()
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    await palette.getByRole('combobox').fill('Find section')
    await palette.getByRole('option', { name: 'Find section', exact: true }).tap()
    const finder = page.getByRole('dialog', { name: 'Find section', exact: true })
    const query = finder.getByRole('searchbox', { name: 'Search headings or sections' })
    await expect(finder.getByRole('button', { name: /Desktop supply list/ })).toHaveCount(0)
    await query.fill('Materials')
    await expect(finder.getByRole('listitem')).toHaveCount(2)
    await query.fill('Forest Materials')
    await expect(finder.getByRole('status')).toHaveText('1 heading')
    const match = finder.getByRole('button', { name: /Materials.*Forest Studio/ })
    const rect = (await match.boundingBox())!
    expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44)
    expect(rect.x + rect.width).toBeLessThanOrEqual(320)
    if (info.project.name === 'chromium')
      await info.attach('sdk-find-edit-section', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await match.tap()
    await expect(finder).toBeHidden()
    await expect(details).toHaveJSProperty('open', true)
    await expect(selected(page)).toHaveAttribute('data-sigil-id', 'forest-heading')
    await expect
      .poll(() =>
        selected(page).evaluate((heading) => {
          const doc = heading.ownerDocument
          const frame = doc.defaultView!.frameElement as HTMLIFrameElement
          const hostBox = frame.parentElement!.getBoundingClientRect()
          const frameBox = frame.getBoundingClientRect()
          const range = doc.createRange()
          range.selectNodeContents(heading)
          const box = range.getBoundingClientRect()
          const x = frameBox.left + frame.clientLeft
          const y = frameBox.top + frame.clientTop
          return (
            box.width > 0 &&
            box.left >= 0 &&
            box.top >= 0 &&
            box.right <= frame.clientWidth &&
            box.bottom <= frame.clientHeight &&
            x + box.left >= hostBox.left &&
            x + box.right <= hostBox.right &&
            y + box.top >= hostBox.top &&
            y + box.bottom <= hostBox.bottom
          )
        }),
      )
      .toBe(true)
    await expect(page.getByRole('toolbar', { name: 'Component actions' })).toBeFocused()
    expect(
      await page.evaluate(() =>
        JSON.stringify((window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON()),
      ),
    ).toBe(baseline)
    expect(errors).toEqual([])
  })

  test('預覽可展開問答，點選編輯連結時開啟元件設定與正確網址', async ({ page, context }, info) => {
    const errors = await prepareDemo(page)
    const formPath = '/preview-pick-registration'
    const attempts: string[] = []
    await context.route('**' + formPath, async (route) => {
      attempts.push(route.request().url())
      await route.fulfill({ status: 200, contentType: 'text/plain', body: 'registration' })
    })
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'workshop',
        type: 'section',
        children: [
          { id: 'heading', type: 'text', tagName: 'h1', content: '城市版畫課' },
          {
            id: 'faq',
            type: 'section',
            tagName: 'details',
            children: [
              { id: 'question', type: 'text', tagName: 'summary', content: '需要準備材料嗎？' },
              { id: 'answer', type: 'text', content: '現場提供用具。' },
            ],
          },
          {
            id: 'signup',
            type: 'text',
            tagName: 'a',
            content: '前往報名',
            style: { display: 'block', 'margin-top': '600px', padding: '12px' },
            attributes: { href: formPath, target: '_blank' },
          },
        ],
      },
    }
    await page.addInitScript((draft) => {
      localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft))
    }, doc)
    await page.goto('/activity/')
    await button(page, '預覽').tap()
    const details = content(page).locator('details')
    await expect(details).toHaveJSProperty('open', false)
    await content(page).getByText('需要準備材料嗎？', { exact: true }).tap()
    await expect(details).toHaveJSProperty('open', true)
    const trigger = pick(page)
    await expect(trigger).toBeInViewport({ ratio: 1 })
    const box = (await trigger.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    await trigger.tap()
    const link = content(page).getByRole('link', { name: '前往報名' })
    await expect(link).not.toBeInViewport()
    const beforeScroll = await link.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
    const frame = (await page.locator('.sigil-canvas-iframe').boundingBox())!
    const x = frame.x + frame.width / 2
    const y = frame.y + frame.height * 0.8
    if (info.project.name === 'chromium') {
      const session = await context.newCDPSession(page)
      try {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x, y }],
        })
        for (let i = 1; i <= 6; i++) {
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x, y: y - (frame.height * i) / 10 }],
          })
        }
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } finally {
        await session.detach()
      }
    } else {
      await page.mouse.move(x, y)
      await page.mouse.wheel(0, 800)
    }
    await expect(link).toBeInViewport({ ratio: 1 })
    await expect(button(page, '取消選取元件')).toHaveAttribute('aria-pressed', 'true')
    const afterScroll = await link.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
    expect(afterScroll).toBeGreaterThan(beforeScroll)
    const point = await visibleCenter(page, link)
    await page.touchscreen.tap(point.x, point.y)
    const drawer = page.locator('[data-compact-panel="settings"]')
    const inspector = drawer.locator('.sigil-inspector')
    await expect(drawer).toBeVisible()
    await expect(drawer).toHaveCSS('opacity', '1')
    await expect(inspector.getByRole('tab', { name: '內容', exact: true })).toBeFocused()
    const address = inspector.getByRole('textbox', { name: '連結網址', exact: true })
    await expect(address).toHaveValue(formPath)
    await expect(link).toHaveAttribute('data-sigil-selected', '1')
    expect(attempts).toEqual([])
    expect(context.pages()).toHaveLength(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    if (info.project.name === 'chromium') {
      await info.attach('compact-link-settings', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    }
    await info.attach('compact-picker-gesture', {
      body: JSON.stringify({
        beforeScroll,
        afterScroll,
        trigger: { width: box.width, height: box.height },
        gesture: info.project.name === 'chromium' ? 'single-finger swipe' : 'wheel',
        navigationRequests: attempts.length,
        pages: context.pages().length,
      }),
      contentType: 'application/json',
    })
    await address.tap()
    await expect(address).toBeFocused()
    await drawer.getByRole('button', { name: '關閉面板' }).tap()
    await expect(button(page, '存檔')).toBeDisabled()
    expect(errors).toEqual([])
  })
})

test('窄版英文 SDK 可從子元件用鍵盤挑選父層，焦點移入屬性面板', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1&insert-blocks=1')
  const heading = content(page).getByRole('heading', { name: 'Workshop agenda' })
  const point = await visibleCenter(page, heading)
  await page.mouse.click(point.x, point.y)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  const settings = page.locator('.sigil-sdk-settings')
  const layerSearch = settings.getByRole('searchbox', { name: 'Search layers' })
  await layerSearch.fill('Morning')
  await expect(settings.locator('.sigil-layer-search-results')).toBeVisible()
  await button(page, 'Preview').press('Enter')
  const trigger = button(page, 'Pick a component to edit')
  await expect(trigger).toBeInViewport({ ratio: 1 })
  await trigger.press('Enter')
  await expect(button(page, 'Cancel picking')).toHaveAttribute('aria-keyshortcuts', 'Escape')
  await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'heading')
  await page.keyboard.press('ArrowLeft')
  await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'agenda')
  await page.keyboard.press('ArrowRight')
  await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'heading')
  await page.keyboard.press('ArrowLeft')
  if (info.project.name === 'chromium') {
    await info.attach('sdk-dark-keyboard-picker', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  }
  await page.keyboard.press('Space')
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'agenda')
  const properties = settings.getByRole('heading', { name: 'Properties', exact: true })
  await expect(properties).toBeFocused()
  await expect(properties).toBeInViewport({ ratio: 1 })
  await expect.poll(async () => (await settings.boundingBox())?.width).toBe(320)
  await page.keyboard.press('Tab')
  const back = settings.getByRole('button', { name: 'Back to layers', exact: true })
  await expect(back).toBeFocused()
  await back.press('Enter')
  await expect(layerSearch).toHaveValue('Morning')
  await expect(settings.locator('.sigil-layer-search-results')).toBeVisible()
  await button(page, 'Edit history').click()
  const history = page.getByRole('dialog', { name: 'Edit history' })
  await expect(history.getByRole('option')).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

test('在有獨立捲軸的場次清單內挑選，游標停在原處也會跟著更新候選元件', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 760 })
  const errors = await prepareDemo(page)
  const doc: SigilDoc = {
    version: 1,
    root: {
      id: 'workshop',
      type: 'section',
      children: [
        { id: 'heading', type: 'text', tagName: 'h1', content: '課程場次' },
        {
          id: 'sessions',
          type: 'section',
          style: { height: '240px', 'overflow-y': 'auto' },
          children: Array.from({ length: 12 }, (_, i) => ({
            id: 'session-' + (i + 1),
            type: 'text',
            tagName: 'p',
            content: '場次 ' + (i + 1),
            style: { height: '80px', margin: '0' },
          })),
        },
        { id: 'notes', type: 'text', content: '活動須知', style: { 'min-height': '900px' } },
      ],
    },
  }
  await page.addInitScript((draft) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft))
  }, doc)
  await page.goto('/activity/')
  await button(page, '預覽').click()
  await pick(page).click()
  const list = content(page).locator('[data-sigil-id="sessions"]')
  const first = list.getByText('場次 1', { exact: true })
  const fourth = list.getByText('場次 4', { exact: true })
  await expect(fourth).not.toBeInViewport()
  const point = await visibleCenter(page, first)
  await page.mouse.move(point.x, point.y)
  await expect(candidate(page)).toHaveText('場次 1')
  await page.mouse.wheel(0, 240)
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBe(240)
  expect(await list.evaluate((el) => el.ownerDocument.defaultView!.scrollY)).toBe(0)
  await expect(fourth).toBeInViewport()
  await expect(candidate(page)).toHaveText('場次 4')
  await page.mouse.click(point.x, point.y)
  await expect(fourth).toHaveAttribute('data-sigil-selected', '1')
  await expect(
    page.locator('.sigil-inspector').getByRole('tab', { name: '內容', exact: true }),
  ).toBeFocused()
  expect(errors).toEqual([])
})
