import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const content = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const widthControl = (page: Page) => page.locator('.sigil-viewport-width-trigger')
const widthDialog = (page: Page) => page.getByRole('dialog', { name: /^(畫布寬度|Canvas width)$/ })

async function canvasWidth(page: Page) {
  return content(page)
    .locator('html')
    .evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
}

async function selectOnCanvas(page: Page, item: Locator) {
  const box = (await item.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(item).toHaveAttribute('data-sigil-selected', '1')
}

async function pageScroll(page: Page) {
  return content(page)
    .locator('html')
    .evaluate((element) => {
      const root = element.ownerDocument.scrollingElement!
      return { offset: root.scrollTop, distance: root.scrollHeight - root.clientHeight }
    })
}

test('preview bookmarks reopen two distinct spots in the same long paragraph', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 780 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&selection-pin-scope=long-reading')
  const report = Array.from({ length: 120 }, (_, index) => {
    const number = String(index).padStart(3, '0')
    return `Workshop note ${number}. Read the sample instructions for station ${number} before moving on.`
  }).join('\n')
  const paragraph = content(page).locator('[data-sigil-id=long-report]')
  async function loadReading(copy: string) {
    await page.waitForFunction(() => !!(window as unknown as { __sigil?: SigilEditor }).__sigil)
    await page.evaluate((content) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'long-report',
            type: 'text',
            tagName: 'p',
            content,
            style: { 'white-space': 'pre-wrap', 'font-family': 'monospace', 'line-height': '28px' },
          },
        ],
      })
    }, copy)
    await button(page, 'Preview').press('Enter')
    await expect(paragraph).toBeVisible()
  }
  const dialog = page.getByRole('dialog', { name: 'Reading bookmarks', exact: true })
  const mark = dialog.getByRole('button', { name: 'Bookmark current position' })
  const links = dialog.locator('[data-bookmark-action=jump]')
  const open = () => button(page, 'Reading bookmarks').press('Enter')
  const readingLine = (number: string, scroll = false) =>
    paragraph.evaluate(
      (element, { number, scroll }) => {
        const doc = element.ownerDocument
        const view = doc.defaultView!
        const text = element.firstChild as Text
        const start = text.data.indexOf('station ' + number)
        const range = doc.createRange()
        range.setStart(text, start)
        range.setEnd(text, start + 1)
        if (scroll)
          view.scrollBy({
            top: range.getBoundingClientRect().top - Math.round(view.innerHeight * 0.35),
            behavior: 'instant',
          })
        const box = range.getBoundingClientRect()
        return box.top >= 0 && box.bottom <= view.innerHeight
      },
      { number, scroll },
    )

  await loadReading(report)
  for (const [index, number] of ['032', '084'].entries()) {
    expect(await readingLine(number, true)).toBe(true)
    await open()
    await expect(mark).toHaveAttribute('aria-pressed', 'false')
    await mark.press('Enter')
    await expect(mark).toHaveAttribute('aria-pressed', 'true')
    await expect(links).toHaveCount(index + 1)
    await expect(links.filter({ hasText: number })).toBeVisible()
    await dialog.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  }

  await page.reload()
  await loadReading('A new introduction was added above the workshop notes.\n'.repeat(24) + report)
  await button(page, 'Mobile').press('Enter')
  await expect.poll(() => canvasWidth(page)).toBe(375)
  await open()
  await expect(links).toHaveCount(2)
  const search = dialog.getByRole('searchbox', { name: 'Search reading bookmarks' })
  await search.fill('084')
  await expect(links).toHaveCount(1)
  await links.first().press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => readingLine('084')).toBe(true)
  await expect(paragraph).toBeFocused()
  await open()
  await links.filter({ hasText: '032' }).press('Enter')
  await expect.poll(() => readingLine('032')).toBe(true)
  await button(page, 'Back to previous position').press('Enter')
  await expect.poll(() => readingLine('084')).toBe(true)
  await button(page, 'Jump to section').press('Enter')
  const sections = page.getByRole('dialog', { name: 'Jump to section', exact: true })
  await sections.getByText(/^Reading bookmarks · /).press('Enter')
  await sections.getByRole('button', { name: /^Edit bookmarked component .*032/ }).press('Enter')
  await expect(sections).toBeHidden()
  await expect(paragraph).toHaveAttribute('data-sigil-selected', '1')
  const editor = page.getByRole('textbox', { name: 'Content:', exact: true })
  const revised = 'Updated introduction.\n'.repeat(40) + (await editor.inputValue())
  await editor.fill(revised)
  await button(page, 'Desktop').press('Enter')
  await expect.poll(() => canvasWidth(page)).not.toBe(375)
  await button(page, 'Resume preview').press('Enter')
  await expect.poll(() => canvasWidth(page)).toBe(375)
  await expect(paragraph).toContainText('Updated introduction.')
  await expect(paragraph).toBeFocused()
  await expect.poll(() => readingLine('032')).toBe(true)
  await expect(button(page, 'Back to previous position')).toBeEnabled()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const paragraph = engine.getTree().children![0]!
    const lines = paragraph.content!.split('\n')
    engine.update(paragraph.id, {
      content: lines.filter((line) => !line.includes('note 084')).join('\n'),
    })
  })
  await open()
  const outdated = links.filter({ hasText: '084' })
  await expect(outdated).toContainText('Go to the original paragraph')
  await outdated.press('Enter')
  await expect.poll(async () => (await pageScroll(page)).offset).toBeLessThan(100)
  expect(errors).toEqual([])
})

test('Studio 閱讀書籤可命名搜尋，並跨裝置定位及保存', async ({ page, context }, info) => {
  await page.setViewportSize({ width: 1360, height: 820 })
  const errors = await prepareDemo(page)
  const draft: SigilDoc = {
    version: 1,
    root: {
      id: 'bookmark-workshop',
      type: 'section',
      children: [
        { id: 'intro', type: 'text', tagName: 'h1', content: '工作坊介紹' },
        { id: 'before', type: 'section', style: { 'min-height': '1100px' } },
        {
          id: 'registration',
          type: 'text',
          tagName: 'h2',
          content: '工作坊報名',
          hiddenOn: ['tablet'],
          style: { 'min-height': '1000px' },
        },
        { id: 'after', type: 'section', style: { 'min-height': '620px' } },
      ],
    },
  }
  await page.addInitScript((doc) => {
    if (!localStorage.getItem('sigil-demo-activity-v1'))
      localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
  }, draft)
  await page.goto('/activity/')
  await button(page, '預覽').press('Enter')
  const heading = content(page).getByRole('heading', { name: '工作坊報名' })
  await heading.evaluate((element) => {
    const view = element.ownerDocument.defaultView!
    view.scrollTo({
      top: element.getBoundingClientRect().top + view.scrollY - 30,
      behavior: 'instant',
    })
  })
  const original = await pageScroll(page)
  const percent = Math.round((original.offset / original.distance) * 100)
  const finder = page.getByRole('dialog', { name: '跳至章節', exact: true })
  const openBookmarks = async () => {
    await button(page, '跳至章節').press('Enter')
    await finder.getByText(/^閱讀書籤 · /).press('Enter')
  }
  const mark = finder.getByRole('button', { name: '標記目前位置' })
  const panel = finder.locator('.sigil-preview-sections-bookmarks')
  const destination = panel.getByRole('button', { name: /^下午場核對/ })
  const originalDestination = panel.getByRole('button', { name: /^工作坊報名/ })
  const search = panel.getByRole('searchbox', { name: '搜尋閱讀書籤' })
  const name = panel.getByRole('textbox', { name: '書籤名稱' })
  const renameOriginal = panel.getByRole('button', { name: '重新命名書籤「工作坊報名」' })
  await openBookmarks()
  await mark.press('Enter')
  await expect(mark).toHaveAttribute('aria-pressed', 'true')
  await expect(originalDestination).toBeVisible()
  await renameOriginal.press('Enter')
  await expect(name).toBeFocused()
  await name.fill('不儲存的名稱')
  await name.press('Escape')
  await expect(renameOriginal).toBeFocused()
  await expect(originalDestination).toBeVisible()
  await renameOriginal.press('Enter')
  await name.fill('下午場核對')
  await panel.getByRole('button', { name: '儲存名稱' }).press('Enter')
  await expect(destination).toContainText('工作坊報名')
  await expect(panel.getByRole('button', { name: '重新命名書籤「下午場核對」' })).toBeFocused()
  await search.fill('報名')
  await expect(destination).toBeVisible()
  await search.fill('找不到的章節')
  await expect(panel.getByText('找不到符合的書籤。')).toBeVisible()
  await search.fill('下午場')
  await expect(destination).toBeVisible()
  if (info.project.name === 'chromium')
    await info.attach('studio-named-reading-bookmark', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await page.keyboard.press('Escape')
  await button(page, '手機').press('Enter')
  await content(page)
    .locator('html')
    .evaluate((element) => {
      element.ownerDocument.defaultView!.scrollTo({ top: 0, behavior: 'instant' })
    })
  await openBookmarks()
  await destination.press('Enter')
  await expect(finder).toHaveCount(0)
  await expect(heading).toBeInViewport()
  await expect.poll(async () => (await pageScroll(page)).offset).toBeGreaterThan(700)

  await button(page, '平板').press('Enter')
  await expect(heading).toBeHidden()
  await openBookmarks()
  await expect(destination).toContainText(`在此尺寸約 ${percent}%`)
  await expect(panel.getByRole('button', { name: /^編輯書籤元件/ })).toHaveCount(0)
  const hiddenDistance = (await pageScroll(page)).distance
  await destination.press('Enter')
  await expect
    .poll(async () => (await pageScroll(page)).offset)
    .toBe(Math.round((hiddenDistance * percent) / 100))

  await page.reload()
  await expect(page.locator('.sigil-app')).toHaveAttribute('data-mode', 'preview')
  await expect(button(page, '平板')).toHaveAttribute('aria-pressed', 'true')
  await openBookmarks()
  await expect(destination).toBeVisible()
  const other = await context.newPage()
  const otherErrors = await prepareDemo(other)
  try {
    await other.goto('/activity/')
    if ((await other.locator('.sigil-app').getAttribute('data-mode')) !== 'preview')
      await button(other, '預覽').press('Enter')
    await button(other, '跳至章節').press('Enter')
    const bookmarks = other.locator('.sigil-preview-sections-bookmarks')
    await bookmarks.getByText('閱讀書籤 · 1', { exact: true }).press('Enter')
    await bookmarks.getByRole('button', { name: '重新命名書籤「下午場核對」' }).press('Enter')
    await bookmarks.getByRole('textbox', { name: '書籤名稱' }).fill('跨分頁核對')
    await bookmarks.getByRole('button', { name: '儲存名稱' }).press('Enter')
    await expect(panel.getByRole('button', { name: /^跨分頁核對/ })).toBeVisible()
    expect(otherErrors).toEqual([])
  } finally {
    await other.close()
  }
  await page.keyboard.press('Escape')
  const directShortcut = button(page, '閱讀書籤')
  await directShortcut.press('Enter')
  const direct = page.getByRole('dialog', { name: '閱讀書籤', exact: true })
  const directRename = direct.getByRole('button', { name: '重新命名書籤「跨分頁核對」' })
  await expect(direct.getByRole('button', { name: /^跨分頁核對/ })).toBeFocused()
  await directRename.press('Enter')
  const directName = direct.getByRole('textbox', { name: '書籤名稱' })
  await directName.fill('這個名稱會取消')
  await directName.press('Escape')
  await expect(directRename).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(direct).toBeHidden()
  await expect(directShortcut).toBeFocused()
  await openBookmarks()
  await panel.getByRole('button', { name: '重新命名書籤「跨分頁核對」' }).press('Enter')
  await expect(name).toHaveValue('跨分頁核對')
  await name.fill('')
  await panel.getByRole('button', { name: '儲存名稱' }).press('Enter')
  await expect(originalDestination).toBeVisible()
  await finder.getByRole('button', { name: '移除書籤「工作坊報名」' }).press('Enter')
  await expect(originalDestination).toHaveCount(0)
  await expect(finder.getByText('還沒有閱讀書籤。')).toBeVisible()
  await expect(mark).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 閱讀書籤', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('embedded preview can name and find page progress without visible headings', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          { id: 'start', type: 'text', tagName: 'h1', content: 'Start' },
          {
            id: 'finish',
            type: 'text',
            tagName: 'h2',
            content: 'Finish',
            style: { 'margin-top': '3600px' },
          },
        ],
      })
    })
    const toolbarBookmarks = button(page, 'Reading bookmarks')
    await expect(toolbarBookmarks).toBeHidden()
    await button(page, 'Preview').tap()
    const original = Math.round((await pageScroll(page)).distance * 0.4)
    await content(page)
      .locator('html')
      .evaluate((element, top) => {
        element.ownerDocument.defaultView!.scrollTo({ top, behavior: 'instant' })
      }, original)
    const finder = page.getByRole('dialog', { name: 'Reading bookmarks', exact: true })
    const open = () => toolbarBookmarks.tap()
    await expect(toolbarBookmarks).toBeInViewport({ ratio: 1 })
    await open()
    const mark = finder.getByRole('button', { name: 'Bookmark current position' })
    await expect(mark).toBeFocused()
    await expect(finder.getByText('No reading bookmarks yet.')).toBeVisible()
    await expect(
      finder.getByRole('searchbox', { name: 'Search headings or sections' }),
    ).toHaveCount(0)
    await mark.tap()
    await expect(mark).toHaveAttribute('aria-pressed', 'true')
    await expect(mark).toHaveCSS('background-color', 'rgb(51, 65, 85)')
    await expect(
      finder.getByRole('button', { name: 'Page progress 40%', exact: true }),
    ).toBeVisible()
    await expect(finder.getByRole('button', { name: /^Edit bookmarked component/ })).toHaveCount(0)
    const rename = finder.getByRole('button', { name: 'Rename bookmark “Page progress 40%”' })
    await expect(rename).toHaveCSS('min-height', '44px')
    expect((await rename.boundingBox())!.height + 0.001).toBeGreaterThanOrEqual(44)
    await rename.tap()
    const name = finder.getByRole('textbox', { name: 'Bookmark name' })
    await expect(name).toBeFocused()
    await name.fill('Workshop notes')
    await finder.getByRole('button', { name: 'Save name' }).tap()
    const saved = finder.getByRole('button', { name: /^Workshop notes/ })
    await expect(saved).toContainText('Page progress 40%')
    const shortcut = (await saved.boundingBox())!
    const edit = (await finder
      .getByRole('button', { name: 'Rename bookmark “Workshop notes”' })
      .boundingBox())!
    expect(shortcut.width).toBeGreaterThan(edit.width)
    expect(shortcut.y + shortcut.height).toBeLessThanOrEqual(edit.y)
    if (info.project.name === 'chromium')
      await info.attach('sdk-direct-reading-bookmarks', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await finder.getByRole('button', { name: 'Close' }).tap()
    await expect(toolbarBookmarks).toBeFocused()
    await content(page)
      .locator('html')
      .evaluate((element) => {
        element.ownerDocument.defaultView!.scrollTo({ top: 0, behavior: 'instant' })
      })
    await open()
    await expect(saved).toBeFocused()
    await finder.getByRole('searchbox', { name: 'Search reading bookmarks' }).fill('40%')
    await saved.tap()
    await expect.poll(async () => (await pageScroll(page)).offset).toBe(original)
    await button(page, 'Back to previous position').tap()
    await expect.poll(async () => (await pageScroll(page)).offset).toBe(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('Studio 預覽工具列在窄版能直接開啟書籤且保留觸控空間', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    await button(page, '預覽').tap()
    const shortcut = button(page, '閱讀書籤')
    const footer = page.locator('.sigil-preview-navigation')
    for (const control of await footer.getByRole('button').all()) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const bounds = (await control.boundingBox())!
      expect(Math.min(bounds.height, bounds.width) + 0.001).toBeGreaterThanOrEqual(44)
    }
    await shortcut.tap()
    const dialog = page.getByRole('dialog', { name: '閱讀書籤', exact: true })
    await expect(dialog.getByText('還沒有閱讀書籤。')).toBeVisible()
    const mark = dialog.getByRole('button', { name: '標記目前位置' })
    await mark.tap()
    await expect(mark).toHaveAttribute('aria-pressed', 'true')
    if (info.project.name === 'chromium')
      await info.attach('studio-direct-reading-bookmarks', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await dialog.getByRole('button', { name: '關閉', exact: true }).tap()
    await expect(shortcut).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('從書籤編輯標題後可返回同一位置核對', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const draft: SigilDoc = {
      version: 1,
      root: {
        id: 'bookmark-review',
        type: 'section',
        children: [
          { id: 'welcome', type: 'text', tagName: 'h1', content: '工作坊' },
          { id: 'top-space', type: 'section', style: { height: '1200px' } },
          {
            id: 'check-in',
            type: 'text',
            tagName: 'h2',
            content: '報到須知',
            style: { height: '160px', margin: '0' },
          },
          { id: 'bottom-space', type: 'section', style: { height: '1200px' } },
        ],
      },
    }
    await page.addInitScript((doc) => {
      localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
    }, draft)
    await page.goto('/activity/')
    await button(page, '預覽').tap()
    const heading = content(page).locator('[data-sigil-id="check-in"]')
    await heading.evaluate((element) => {
      const view = element.ownerDocument.defaultView!
      view.scrollBy({
        top: element.getBoundingClientRect().top - view.innerHeight * 0.24,
        behavior: 'instant',
      })
    })
    const dialog = page.getByRole('dialog', { name: '閱讀書籤', exact: true })
    const mark = dialog.getByRole('button', { name: '標記目前位置', exact: true })
    await button(page, '閱讀書籤').tap()
    await mark.tap()
    const edit = dialog.getByRole('button', { name: /編輯書籤元件.*報到須知/ })
    await expect(edit).toBeInViewport({ ratio: 1 })
    const bounds = (await edit.boundingBox())!
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('bookmark-edit-320.png'),
        animations: 'disabled',
      })
    await dialog.getByRole('button', { name: '關閉', exact: true }).tap()
    await heading.evaluate((element) => {
      element.ownerDocument.defaultView!.scrollTo({ top: 0, behavior: 'instant' })
    })
    await expect(heading).not.toBeInViewport()
    await button(page, '閱讀書籤').tap()
    await edit.tap()
    await expect(dialog).toBeHidden()
    const editor = page.getByRole('textbox', { name: '內容', exact: true })
    await expect(editor).toHaveValue('報到須知')
    await editor.fill('報到與入場須知')
    await button(page, '返回剛才的預覽').tap()
    await expect(heading).toHaveText('報到與入場須知')
    await expect(heading).toBeInViewport()
    await expect(heading).toBeFocused()
    await button(page, '返回預覽上一處').tap()
    await expect.poll(async () => (await pageScroll(page)).offset).toBe(0)
    expect(errors).toEqual([])
  })
})

test('preview jumps by page position and remembers the return point on a page without headings', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'long-notes',
          type: 'text',
          tagName: 'p',
          content: 'Workshop notes',
          style: { height: '2400px' },
        },
      ],
    })
  })
  await button(page, 'Preview').press('Enter')
  await content(page)
    .locator('html')
    .evaluate((element) => {
      element.ownerDocument.defaultView!.scrollTo({ top: 360, behavior: 'instant' })
    })
  const original = await pageScroll(page)
  expect(original.offset).toBe(360)
  const finder = page.getByRole('dialog', { name: 'Jump to section', exact: true })
  const range = finder.getByRole('slider', { name: 'Jump to percentage' })
  const open = () => button(page, 'Jump to section').press('Enter')
  await open()
  await expect(range).toBeVisible()
  await expect(range).toHaveValue(String(Math.round((360 / original.distance) * 100)))
  await range.fill('65')
  await expect(button(page, 'Go to 65%')).toBeInViewport({ ratio: 1 })
  await range.press('Enter')
  const destination = Math.round(original.distance * 0.65)
  await expect.poll(async () => (await pageScroll(page)).offset).toBe(destination)
  await expect(finder).toHaveCount(0)
  await button(page, 'Back to previous position').press('Enter')
  await expect.poll(async () => (await pageScroll(page)).offset).toBe(original.offset)
  await button(page, 'Forward to next position').press('Enter')
  await expect.poll(async () => (await pageScroll(page)).offset).toBe(destination)

  await open()
  await button(page, 'Bottom').press('Enter')
  await expect.poll(async () => (await pageScroll(page)).offset).toBe(original.distance)
  await open()
  await button(page, 'Bottom').press('Enter')
  await button(page, 'Back to previous position').press('Enter')
  await expect.poll(async () => (await pageScroll(page)).offset).toBe(destination)
  await open()
  await button(page, 'Top').press('Enter')
  await expect.poll(async () => (await pageScroll(page)).offset).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

test('Studio 尋找章節可捲到頁尾並保留原本選取的元件', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 760 })
  const errors = await prepareDemo(page)
  const draft: SigilDoc = {
    version: 1,
    root: {
      id: 'long-page',
      type: 'section',
      children: [
        { id: 'intro', type: 'text', tagName: 'h1', content: '工作坊介紹' },
        { id: 'spacer', type: 'section', style: { 'min-height': '2000px' } },
        { id: 'closing', type: 'text', tagName: 'h2', content: '工作坊結語' },
      ],
    },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    draft,
  )
  await page.goto('/activity/')
  const intro = content(page).getByRole('heading', { name: '工作坊介紹' })
  await expect(intro).toBeVisible()
  await selectOnCanvas(page, intro)
  await button(page, '搜尋指令').press('Enter')
  const palette = page.getByRole('dialog', { name: '指令面板' })
  await palette.getByRole('combobox').fill('尋找章節')
  await palette.getByRole('option', { name: '尋找章節', exact: true }).press('Enter')
  const finder = page.getByRole('dialog', { name: '尋找章節', exact: true })
  await expect(finder.getByRole('searchbox')).toBeFocused()
  await finder.getByText('頁面位置 · 0%', { exact: true }).press('Enter')
  await button(page, '頁尾').press('Enter')
  await expect(finder).toHaveCount(0)
  await expect(content(page).getByRole('heading', { name: '工作坊結語' })).toBeInViewport()
  await expect(intro).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test('embedded preview can return from a page-top link and clears the previous position after a width change', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = content(page)
  await expect(frame.getByRole('heading', { name: 'Morning session' })).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const root = engine.getTree().id
    engine.insert(root, {
      id: 'preview-spacer',
      type: 'section',
      style: { 'min-height': '1200px' },
    })
    engine.insert(root, {
      id: 'missing-jump',
      type: 'text',
      tagName: 'a',
      content: 'Missing destination',
      attributes: { href: '#missing' },
    })
    engine.insert(root, {
      id: 'top-jump',
      type: 'text',
      tagName: 'a',
      content: 'Back to top',
      attributes: { href: '#top' },
    })
    engine.insert(root, {
      id: 'group-jump',
      type: 'text',
      tagName: 'a',
      content: 'See registration information',
      attributes: { href: '#registration-note' },
    })
    for (const [id, title] of [
      ['times-panel', 'Opening times'],
      ['registration-panel', 'Registration'],
    ] as const) {
      engine.insert(root, {
        id,
        type: 'section',
        tagName: 'details',
        attributes: { id, name: 'workshop-faq', ...(id === 'times-panel' && { open: '' }) },
        children: [
          { id: `${id}-summary`, type: 'text', tagName: 'summary', content: title },
          {
            id: `${id}-notes`,
            type: 'text',
            tagName: 'p',
            content: 'Workshop information',
            attributes: { id: id === 'times-panel' ? 'times-note' : 'registration-note' },
          },
        ],
      })
    }
  })
  await button(page, 'Preview').press('Enter')
  const previous = button(page, 'Back to previous position')
  const scrollY = () =>
    frame.locator('html').evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  const source = frame.getByRole('link', { name: 'Back to top' })
  const unresolved = frame.getByRole('link', { name: 'Missing destination' })
  await unresolved.press('Enter')
  const issue = page.getByRole('group', { name: 'Preview link issue', exact: true })
  await expect(issue).toContainText('Destination not found')
  await expect(issue).toContainText('#missing')
  await expect(previous).toBeDisabled()
  await source.scrollIntoViewIfNeeded()
  await source.focus()
  const readingPosition = await scrollY()
  expect(readingPosition).toBeGreaterThan(500)
  await source.press('Enter')
  await expect(issue).toBeHidden()
  await expect.poll(scrollY).toBe(0)
  await expect(frame.locator('html')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(
    frame.getByRole('button', { name: 'Reserve a place', exact: true }).first(),
  ).toBeFocused()
  await expect(frame.locator('html')).not.toHaveAttribute('tabindex')
  await expect(previous).toBeInViewport({ ratio: 1 })
  await previous.press('Enter')
  await expect.poll(scrollY).toBe(readingPosition)
  await expect(source).toBeFocused()
  await expect(previous).toBeDisabled()
  const guide = frame.getByRole('link', { name: 'See registration information' })
  const times = frame.locator('#times-panel')
  const registration = frame.locator('#registration-panel')
  await expect(times).toHaveAttribute('open')
  await guide.press('Enter')
  await expect(registration).toHaveAttribute('open')
  await expect(times).not.toHaveAttribute('open')
  await previous.press('Enter')
  await expect(registration).not.toHaveAttribute('open')
  await expect(times).toHaveAttribute('open')
  await expect(guide).toBeFocused()
  await source.press('Enter')
  await expect(previous).toBeEnabled()
  await widthControl(page).press('Enter')
  const field = widthDialog(page).getByRole('spinbutton')
  await field.fill('500')
  await field.press('Enter')
  await expect(previous).toBeDisabled()
  await expect(previous).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

test('SDK fixes a missing preview destination and returns to the source at the same width', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const link = (id: string, title: string, href: string, locked = false) => ({
      id,
      type: 'text',
      tagName: 'a',
      content: title,
      attributes: { href },
      locked,
    })
    engine.update(engine.getTree().id, {
      children: [
        link('check-links-jump', 'Jump to navigation', '#navigation'),
        { id: 'before-navigation', type: 'section', style: { height: '640px' } },
        {
          id: 'navigation-heading',
          type: 'text',
          tagName: 'h2',
          content: 'Navigation',
          attributes: { id: 'navigation' },
        },
        link('missing-jump', 'See schedule', '#missing'),
        link('hidden-jump', 'See desktop directions', '#directions', true),
        { id: 'link-spacer', type: 'section', style: { height: '1400px' } },
        {
          id: 'agenda-heading',
          type: 'text',
          tagName: 'h2',
          content: 'Workshop schedule',
          attributes: { id: 'workshop' },
        },
        {
          id: 'desktop-directions',
          type: 'text',
          tagName: 'h2',
          content: 'Directions',
          attributes: { id: 'directions' },
          hiddenOn: ['mobile'],
        },
      ],
    })
  })
  await widthControl(page).press('Enter')
  const width = widthDialog(page).getByRole('spinbutton')
  await width.fill('375')
  await width.press('Enter')
  await button(page, 'Preview').press('Enter')
  const frame = content(page)
  const missing = frame.getByRole('link', { name: 'See schedule', exact: true })
  const unavailable = frame.getByRole('link', { name: 'See desktop directions', exact: true })
  const issue = page.getByRole('group', { name: 'Preview link issue', exact: true })
  const back = button(page, 'Back to previous position')
  const jump = frame.getByRole('link', { name: 'Jump to navigation', exact: true })
  await jump.press('Enter')
  await expect(frame.getByRole('heading', { name: 'Navigation', exact: true })).toBeFocused()
  await expect(back).toBeEnabled()
  await unavailable.press('Enter')
  await expect(issue).toContainText('Destination is unavailable in this preview')
  await expect(button(page, 'Edit link')).toBeHidden()
  const originalPosition = (await pageScroll(page)).offset
  expect(originalPosition).toBeGreaterThan(500)
  const alternate = button(page, 'View destination on Tablet')
  const beforeInspection = await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
  )
  await alternate.press('Enter')
  await expect(widthControl(page)).toHaveText('768 px')
  await expect(frame.getByRole('heading', { name: 'Directions', exact: true })).toBeFocused()
  await expect(
    page.getByRole('group', { name: 'Preview link destination', exact: true }),
  ).toContainText('Viewing the destination on Tablet')
  if (info.project.name === 'chromium')
    await info.attach('preview-link-alternate-device', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await button(page, 'Return to the original preview').press('Enter')
  await expect(widthControl(page)).toHaveText('375 px')
  await expect(unavailable).toBeFocused()
  await expect.poll(async () => (await pageScroll(page)).offset).toBe(originalPosition)
  await expect(issue).toContainText('Destination is unavailable in this preview')
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
    ),
  ).toEqual(beforeInspection)
  await button(page, 'Dismiss notice').press('Enter')
  await expect(issue).toBeHidden()
  await expect(unavailable).toBeFocused()
  await expect(back).toBeEnabled()
  await back.press('Enter')
  await expect(jump).toBeFocused()
  await missing.press('Enter')
  await expect(missing).toBeFocused()
  await expect(issue).toContainText('Destination not found')
  await expect(issue).toContainText('See schedule')
  await expect(issue).toContainText('#missing')
  await expect(back).toBeDisabled()
  if (info.project.name === 'chromium')
    await info.attach('preview-link-issue-sdk-320', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await missing.press('F2')
  await expect(issue).toBeHidden()
  const address = page.getByRole('textbox', { name: 'Link address', exact: true })
  await expect(address).toBeFocused()
  await address.fill('#workshop')
  await address.press('Enter')
  await button(page, 'Resume preview').press('Enter')
  await expect(missing).toBeFocused()
  await expect(missing).toHaveAttribute('href', '#workshop')
  await expect(widthControl(page)).toHaveText('375 px')
  await missing.press('Enter')
  await expect(frame.getByRole('heading', { name: 'Workshop schedule', exact: true })).toBeFocused()
  await expect(issue).toBeHidden()
  await back.press('Enter')
  await expect(missing).toBeFocused()
  expect(errors).toEqual([])
})

test.describe('Studio touch link repair', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('Studio 可從預覽提示修正連結並回原處試跳', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const draft: SigilDoc = {
      version: 1,
      root: {
        id: 'broken-link-workshop',
        type: 'section',
        children: [
          {
            id: 'schedule-link',
            type: 'text',
            tagName: 'a',
            content: '查看場次',
            attributes: { href: '#舊場次與報名說明' },
          },
          {
            id: 'venue-link',
            type: 'text',
            tagName: 'a',
            content: '查看場地',
            attributes: { href: '#venue' },
          },
          { id: 'before-schedule', type: 'section', style: { height: '900px' } },
          {
            id: 'schedule-title',
            type: 'text',
            tagName: 'h2',
            content: '活動場次',
            attributes: { id: 'schedule' },
          },
          {
            id: 'venue-title',
            type: 'text',
            tagName: 'h2',
            content: '桌面場地資訊',
            attributes: { id: 'venue' },
            hiddenOn: ['mobile', 'tablet'],
          },
        ],
      },
    }
    await page.addInitScript(
      (data) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(data)),
      draft,
    )
    await page.goto('/activity/')
    const frame = content(page)
    const source = frame.getByRole('link', { name: '查看場次', exact: true })
    await widthControl(page).tap()
    const width = widthDialog(page).getByRole('spinbutton')
    await width.fill('350')
    await width.press('Enter')
    await button(page, '預覽').tap()
    const venue = frame.getByRole('link', { name: '查看場地', exact: true })
    await venue.tap()
    await button(page, '在桌面查看目的地').tap()
    await expect(widthControl(page)).toHaveText('1024 px')
    await expect(frame.getByRole('heading', { name: '桌面場地資訊' })).toBeFocused()
    await button(page, '返回原本的預覽').tap()
    await expect(widthControl(page)).toHaveText('350 px')
    await expect(venue).toBeFocused()
    await source.tap()
    const issue = page.getByRole('group', { name: '預覽連結問題', exact: true })
    await expect(issue).toContainText('找不到頁內目標')
    await expect(issue).toContainText('#舊場次與報名說明')
    const edit = button(page, '編輯連結')
    const box = (await edit.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    if (info.project.name === 'chromium')
      await info.attach('preview-link-issue-studio-320', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await edit.tap()
    const address = page.getByRole('textbox', { name: '連結網址', exact: true })
    await expect(address).toBeFocused()
    await address.fill('#schedule')
    await address.press('Enter')
    await button(page, '返回剛才的預覽').tap()
    await expect(source).toBeFocused()
    await source.tap()
    await expect(frame.getByRole('heading', { name: '活動場次', exact: true })).toBeFocused()
    await expect(issue).toBeHidden()
    expect(errors).toEqual([])
  })
})

test('嵌入版預覽跳到巢狀區段時沿用捲動留白，返回還原兩層閱讀位置', async ({ page }, info) => {
  await page.setViewportSize({ width: 680, height: 680 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = content(page)
  await expect(frame.getByRole('heading', { name: 'Workshop agenda' })).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const root = engine.getTree().id
    engine.insert(root, { id: 'before-slot', type: 'section', style: { height: '550px' } })
    engine.insert(root, {
      id: 'notice-board',
      type: 'section',
      style: { height: '180px', 'overflow-y': 'auto', 'scroll-padding-top': '16px' },
      children: [
        {
          id: 'jump-to-room',
          type: 'text',
          tagName: 'a',
          content: 'See room details',
          attributes: { href: '#room-details' },
        },
        { id: 'before-room', type: 'section', style: { height: '260px' } },
        {
          id: 'room-details',
          type: 'text',
          tagName: 'h2',
          content: 'Room details',
          attributes: { id: 'room-details' },
          style: { 'scroll-margin-top': '8px' },
        },
        { id: 'reserve-room', type: 'button', content: 'Reserve this room' },
        { id: 'after-room', type: 'section', style: { height: '360px' } },
      ],
    })
    engine.insert(root, { id: 'after-slot', type: 'section', style: { height: '800px' } })
    const mount = document.querySelector('main')!
    const guard = document.createElement('div')
    guard.style.height = '160px'
    mount.before(guard)
    mount.after(guard.cloneNode())
    window.scrollTo(0, 160)
  })
  await button(page, 'Preview').press('Enter')
  const previous = button(page, 'Back to previous position')
  const source = frame.getByRole('link', { name: 'See room details', exact: true })
  const target = frame.getByRole('heading', { name: 'Room details', exact: true })
  const position = () =>
    target.evaluate((el) => {
      const port = el.parentElement!
      const win = el.ownerDocument.defaultView!
      const outside = port.getBoundingClientRect()
      const top = el.getBoundingClientRect().top
      return {
        frame: win.scrollY,
        nested: port.scrollTop,
        host: win.parent.scrollY,
        titleTop: top,
        innerInset: top - outside.top - port.clientTop,
      }
    })
  await source.scrollIntoViewIfNeeded()
  await source.focus()
  const before = await position()
  expect(before.frame).toBeGreaterThan(0)
  expect(before.nested).toBe(0)
  const url = page.url()
  await source.press('Enter')
  await expect(target).toBeInViewport({ ratio: 1 })
  await expect(target).toBeFocused()
  await expect(target).toHaveAttribute('tabindex', '-1')
  const after = await position()
  expect(after.frame).toBeGreaterThan(before.frame)
  expect(after.nested).toBeGreaterThan(0)
  expect(after.host).toBe(before.host)
  // Each scrolling surface can round its own scroll offset to a whole pixel.
  expect(Math.abs(after.titleTop - 8)).toBeLessThanOrEqual(2)
  expect(Math.abs(after.innerInset - 24)).toBeLessThanOrEqual(1)
  expect(page.url()).toBe(url)
  if (info.project.name === 'chromium')
    await info.attach('preview-fragment-keyboard-focus', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await page.keyboard.press('Tab')
  await expect(frame.getByRole('button', { name: 'Reserve this room', exact: true })).toBeFocused()
  await expect(target).not.toHaveAttribute('tabindex')
  await target.evaluate((el) => el.parentElement!.scrollBy({ top: 35, behavior: 'instant' }))
  const afterReading = await position()
  expect(afterReading.nested).toBeGreaterThan(after.nested)
  await previous.press('Enter')
  await expect(source).toBeFocused()
  await expect.poll(position).toEqual(before)
  await expect(previous).toBeDisabled()

  const next = button(page, 'Forward to next position')
  await expect(next).toBeEnabled()
  await next.press('Enter')
  await expect(target).toBeFocused()
  await expect.poll(position).toEqual(afterReading)
  await expect(next).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Preview')).toBeFocused()
  await expect(target).not.toHaveAttribute('tabindex')
  expect(errors).toEqual([])
})

test('Studio 可沿預覽歷程返回與前進，新跳轉會取代原有的前進路徑', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const doc: SigilDoc = {
    version: 1,
    root: {
      id: 'program',
      type: 'section',
      style: { padding: '20px' },
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: '工作坊' },
        {
          id: 'start',
          type: 'text',
          tagName: 'a',
          content: '查看場地',
          attributes: { href: '#setup' },
        },
        { id: 'gap-a', type: 'section', style: { height: '720px' } },
        {
          id: 'setup',
          type: 'text',
          tagName: 'h2',
          content: '場地準備',
          attributes: { id: 'setup' },
        },
        {
          id: 'missing',
          type: 'text',
          tagName: 'a',
          content: '連結不存在',
          attributes: { href: '#missing' },
        },
        {
          id: 'handout-link',
          type: 'text',
          tagName: 'a',
          content: '下載位置',
          attributes: { href: '#handout' },
        },
        { id: 'gap-b', type: 'section', style: { height: '720px' } },
        { id: 'check-in', type: 'text', tagName: 'h2', content: '簽到資訊' },
        { id: 'gap-c', type: 'section', style: { height: '720px' } },
        {
          id: 'handout',
          type: 'text',
          tagName: 'h2',
          content: '列印講義',
          attributes: { id: 'handout' },
        },
        { id: 'tail', type: 'section', style: { height: '100vh' } },
      ],
    },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    doc,
  )
  await page.goto('/activity/')
  const frame = content(page)
  await expect(frame.getByRole('heading', { name: '工作坊', exact: true })).toBeVisible()
  await button(page, '預覽').press('Enter')
  const back = button(page, '返回預覽上一處')
  const forward = button(page, '前往預覽下一處')
  const start = frame.getByRole('link', { name: '查看場地', exact: true })
  const setup = frame.getByRole('heading', { name: '場地準備', exact: true })
  const checkIn = frame.getByRole('heading', { name: '簽到資訊', exact: true })
  const scrollY = () =>
    frame.locator('html').evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  await expect(back).toBeDisabled()
  await expect(forward).toBeDisabled()

  await start.press('Enter')
  await expect(setup).toBeFocused()
  const atSetup = await scrollY()
  await button(page, '跳至章節').press('Enter')
  const chooser = page.getByRole('dialog', { name: '跳至章節' })
  await chooser.getByRole('searchbox').fill('簽到')
  await chooser.getByRole('button', { name: /^H2 簽到資訊/ }).press('Enter')
  await expect(checkIn).toBeFocused()
  const atCheckIn = await scrollY()
  const checkInTop = () => checkIn.evaluate((element) => element.getBoundingClientRect().top)
  const checkInReadingLine = await checkInTop()
  expect(atCheckIn).toBeGreaterThan(atSetup)

  await back.press('Enter')
  await expect.poll(scrollY).toBe(atSetup)
  await back.press('Enter')
  await expect(start).toBeFocused()
  await expect(back).toBeDisabled()
  await forward.press('Enter')
  await expect.poll(scrollY).toBe(atSetup)
  await forward.press('Enter')
  await expect(checkIn).toBeFocused()
  await expect.poll(scrollY).toBe(atCheckIn)
  await expect(forward).toBeDisabled()

  await back.press('Enter')
  await expect(forward).toBeEnabled()
  const setupText = frame.locator('[data-sigil-id="setup"]')
  await button(page, '選取元件來編輯').press('Enter')
  const setupBounds = (await setupText.boundingBox())!
  await page.mouse.click(setupBounds.x + 20, setupBounds.y + setupBounds.height / 2)
  await expect(setupText).toHaveAttribute('data-sigil-selected', '1')
  const revised = '場地準備。工作坊開始前請先確認器材與安全動線。'.repeat(48)
  await page.getByRole('textbox', { name: '內容', exact: true }).fill(revised)
  await button(page, '返回剛才的預覽').press('Enter')
  await expect(setupText).toBeFocused()
  await expect(back).toBeEnabled()
  await expect(forward).toBeEnabled()
  await forward.press('Enter')
  await expect(checkIn).toBeFocused()
  await expect.poll(scrollY).toBeGreaterThan(atCheckIn + 50)
  await expect.poll(async () => Math.abs((await checkInTop()) - checkInReadingLine)).toBeLessThan(2)
  await back.press('Enter')
  await expect(forward).toBeEnabled()
  if (info.project.name === 'chromium')
    await info.attach('preview-forward-studio', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  await frame.getByRole('link', { name: '連結不存在', exact: true }).press('Enter')
  await expect(forward).toBeEnabled()
  await frame.getByRole('link', { name: '下載位置', exact: true }).press('Enter')
  await expect(frame.getByRole('heading', { name: '列印講義' })).toBeFocused()
  await expect(forward).toBeDisabled()
  await expect(back).toBeEnabled()
  expect(errors).toEqual([])
})

test.describe('320px 預覽前進', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('窄版返回再前進可恢復最後閱讀的摺疊區，切換寬度會清除歷程', async ({
    page,
    browserName,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const panels = (
        [
          ['times', 'Opening times'],
          ['registration', 'Registration'],
          ['contacts', 'Contact details'],
        ] as const
      ).map(([id, title]) => ({
        id,
        type: 'section',
        tagName: 'details',
        attributes: { id, name: 'workshop', ...(id === 'times' && { open: '' }) },
        children: [
          { id: id + '-summary', type: 'text', tagName: 'summary', content: title },
          {
            id: id + '-note',
            type: 'text',
            tagName: 'p',
            content: title + ' information',
            attributes: { id: id + '-note' },
          },
        ],
      }))
      engine.update(engine.getTree().id, {
        children: [
          { id: 'title', type: 'text', tagName: 'h1', content: 'Workshop agenda' },
          {
            id: 'guide',
            type: 'text',
            tagName: 'a',
            content: 'View registration',
            attributes: { href: '#registration-note' },
          },
          { id: 'gap', type: 'section', style: { height: '600px' } },
          ...panels,
          { id: 'tail', type: 'section', style: { height: '450px' } },
        ],
      })
    })
    await button(page, 'Preview').tap()
    const back = button(page, 'Back to previous position')
    const forward = button(page, 'Forward to next position')
    const frame = content(page)
    const guide = frame.getByRole('link', { name: 'View registration' })
    const times = frame.locator('#times')
    const registration = frame.locator('#registration')
    const contacts = frame.locator('#contacts')
    // Firefox touch emulation sends touchend without click on the toolbar after an iframe tap.
    const activateToolbar = (control: typeof back) =>
      browserName === 'firefox' ? control.press('Enter') : control.tap()
    const scrollY = () =>
      frame.locator('html').evaluate((el) => el.ownerDocument.defaultView!.scrollY)
    await guide.tap()
    await expect(registration).toHaveAttribute('open')
    await frame.getByText('Contact details', { exact: true }).tap()
    await expect(contacts).toHaveAttribute('open')
    await expect(registration).not.toHaveAttribute('open')
    const reading = await scrollY()
    expect(reading).toBeGreaterThan(300)
    await activateToolbar(back)
    await expect(guide).toBeFocused()
    await expect(times).toHaveAttribute('open')
    await expect(contacts).not.toHaveAttribute('open')
    await expect(forward).toBeEnabled()
    for (const control of [back, forward]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const size = (await control.boundingBox())!
      expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
    }
    if (info.project.name === 'chromium')
      await info.attach('preview-forward-sdk', {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
    await activateToolbar(forward)
    await expect(times).not.toHaveAttribute('open')
    await expect(contacts).toHaveAttribute('open')
    await expect.poll(scrollY).toBe(reading)
    await expect(forward).toBeDisabled()
    await activateToolbar(back)
    await expect(forward).toBeEnabled()
    const pick = button(page, 'Pick a component to edit')
    await pick.press('Enter')
    const guideBounds = (await guide.boundingBox())!
    const x = guideBounds.x + guideBounds.width / 2
    const y = guideBounds.y + guideBounds.height / 2
    if (browserName === 'firefox') {
      const picker = page.getByRole('application', { name: 'Pick a component to edit' })
      await picker.press('ArrowDown')
      await expect(guide).toHaveAttribute('data-sigil-preview-candidate')
      await picker.press('Enter')
    } else await page.touchscreen.tap(x, y)
    await expect(guide).toHaveAttribute('data-sigil-selected', '1')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.batch(() => {
        engine.update('times', { attributes: { id: 'times', name: 'workshop' } })
        engine.update('registration', {
          attributes: { id: 'registration', name: 'workshop', open: '' },
        })
      })
    })
    await button(page, 'Resume preview').press('Enter')
    await expect(forward).toBeEnabled()
    await activateToolbar(forward)
    await expect(registration).toHaveAttribute('open')
    await expect(contacts).not.toHaveAttribute('open')
    await expect(times).not.toHaveAttribute('open')
    await activateToolbar(back)
    await expect(forward).toBeEnabled()
    await activateToolbar(widthControl(page))
    const field = widthDialog(page).getByRole('spinbutton')
    await field.fill('500')
    await field.press('Enter')
    await expect(back).toBeDisabled()
    await expect(forward).toBeDisabled()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})

test('桌面預覽騰出側欄空間，從活動連結按 Esc 回到原選取與樣式分頁', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const app = page.locator('.sigil-app')
  const heading = content(page).getByRole('heading', { level: 1, name: '秋日設計工作坊' })
  await expect(heading).toBeVisible()
  const original = await heading.elementHandle()
  const inspector = app.locator('.sigil-inspector-wrap')
  const sidebar = app.locator('.sigil-sidebar')
  await expect(sidebar).toBeVisible()
  await expect(inspector).toBeVisible()
  await selectOnCanvas(page, heading)
  const styles = inspector.getByRole('tab', { name: '樣式', exact: true })
  await styles.click()
  const editWidth = await canvasWidth(page)
  await expect(widthControl(page)).toHaveText(`${editWidth} px`)
  await button(page, '預覽').click()
  await expect(sidebar).toBeHidden()
  await expect(inspector).toBeHidden()
  await expect(app.locator('.sigil-workspace-rail')).toBeHidden()
  await expect.poll(() => canvasWidth(page)).toBeGreaterThan(editWidth + 400)
  const previewWidth = await canvasWidth(page)
  await expect(widthControl(page)).toHaveText(`${previewWidth} px`)
  expect(previewWidth).toBeGreaterThan(1440 * 0.95)
  expect(await heading.evaluate((node, initial) => node === initial, original)).toBe(true)
  if (info.project.name === 'chromium') {
    await content(page)
      .locator('img')
      .first()
      .evaluate((image: HTMLImageElement) => image.decode())
    await page.mouse.move(1, 1)
    await info.attach('activity-focus-preview', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  }
  const link = content(page).getByRole('link', { name: '查看活動資訊' })
  await link.press('Enter')
  await expect(content(page).locator('#event-info')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(inspector).toBeVisible()
  await expect(sidebar).toBeVisible()
  await expect(button(page, '預覽')).toBeFocused()
  await expect(styles).toHaveAttribute('aria-selected', 'true')
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(heading).toBeInViewport()
  await expect.poll(() => canvasWidth(page)).toBe(editWidth)
  await expect(widthControl(page)).toHaveText(`${editWidth} px`)
  await expect(button(page, '存檔')).toBeDisabled()
  expect(await heading.evaluate((node, initial) => node === initial, original)).toBe(true)
  if (info.project.name === 'chromium') {
    await info.attach('activity-edit-return', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
    await info.attach('activity-widths', {
      body: JSON.stringify({ editWidth, previewWidth, returnedWidth: await canvasWidth(page) }),
      contentType: 'application/json',
    })
  }
  await original?.dispose()
  expect(errors).toEqual([])
})

test('手機專注預覽可直接指定寬度，關閉數值視窗與離開頁面預覽各用一次 Esc', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  const errors = await prepareDemo(page)
  const faq: SigilDoc = {
    version: 1,
    root: {
      id: 'workshop',
      type: 'section',
      children: [
        { id: 'heading', type: 'text', tagName: 'h1', content: '工作坊' },
        {
          id: 'jump',
          type: 'text',
          tagName: 'a',
          content: '查看報名辦法',
          attributes: { href: '#registration' },
        },
        {
          id: 'faq',
          type: 'section',
          tagName: 'details',
          style: { 'margin-top': '1400px' },
          children: [
            { id: 'summary', type: 'text', tagName: 'summary', content: '如何報名？' },
            {
              id: 'answer',
              type: 'text',
              tagName: 'a',
              content: '報名連結',
              attributes: { id: 'registration', href: '/register' },
            },
          ],
        },
      ],
    },
  }
  await page.addInitScript((doc) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
  }, faq)
  await page.goto('/activity/')
  const heading = content(page).getByRole('heading', { name: '工作坊' })
  await expect(heading).toBeVisible()
  await selectOnCanvas(page, heading)
  await button(page, '預覽').click()
  const width = widthControl(page)
  await expect(width).toBeInViewport({ ratio: 1 })
  await width.click()
  const field = widthDialog(page).getByRole('spinbutton')
  await field.fill('481')
  await field.press('Enter')
  await expect.poll(() => canvasWidth(page)).toBe(481)
  await width.click()
  await field.fill('900')
  await field.press('Escape')
  await expect(widthDialog(page)).toBeHidden()
  await expect(width).toBeFocused()
  await expect(button(page, '編輯')).toBeVisible()
  expect(await canvasWidth(page)).toBe(481)
  const details = content(page).locator('details')
  await content(page).getByRole('link', { name: '查看報名辦法' }).press('Enter')
  await expect(details).toHaveJSProperty('open', true)
  await expect(content(page).getByRole('link', { name: '報名連結' })).toBeFocused()
  await expect
    .poll(() => details.evaluate((el) => el.ownerDocument.defaultView!.scrollY))
    .toBeGreaterThan(600)
  await page.keyboard.press('Escape')
  await expect(button(page, '預覽')).toBeFocused()
  await expect(heading).toBeInViewport()
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  expect(await canvasWidth(page)).toBe(481)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

test('有區塊庫的嵌入版在預覽與調整宿主大小期間沿用同一畫布，離開後恢復窄版側欄', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?insert-blocks=1')
  const sdk = page.locator('.sigil-sdk')
  const heading = content(page).getByRole('heading', { name: 'Workshop agenda' })
  await expect(heading).toBeVisible()
  const settings = sdk.locator('.sigil-sdk-settings')
  const blocks = sdk.locator('.sigil-sdk-blocks')
  await expect(settings).toBeVisible()
  await expect(blocks).toBeVisible()
  await selectOnCanvas(page, heading)
  const original = await heading.elementHandle()
  const editWidth = await canvasWidth(page)
  const toggle = sdk.locator('.sigil-canvas-mode-btn')
  await expect(toggle).toHaveAccessibleName('Preview')
  await toggle.click()
  await expect(toggle).toHaveAccessibleName('Back to editing')
  await expect(settings).toBeHidden()
  await expect(blocks).toBeHidden()
  await expect.poll(() => canvasWidth(page)).toBeGreaterThan(editWidth + 350)
  await widthControl(page).click()
  const field = widthDialog(page).getByRole('spinbutton')
  await field.fill('600')
  await field.press('Enter')
  await expect.poll(() => canvasWidth(page)).toBe(600)
  await page.setViewportSize({ width: 320, height: 700 })
  await expect(sdk.locator('.sigil-sdk-panels')).toHaveAttribute('data-compact', '')
  await expect(settings).toBeHidden()
  await expect(blocks).toBeHidden()
  await expect(toggle).toBeInViewport({ ratio: 1 })
  await expect(widthControl(page)).toBeInViewport({ ratio: 1 })
  await expect(sdk.locator('.sigil-canvas-iframe')).toBeInViewport()
  const previewHeight = await content(page)
    .locator('html')
    .evaluate((el) => el.ownerDocument.defaultView!.innerHeight)
  if (info.project.name === 'chromium') {
    await info.attach('sdk-320-preview', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  }
  const frame = (await sdk.locator('.sigil-canvas-iframe').boundingBox())!
  await page.mouse.click(frame.x + 100, frame.y + 190)
  await page.keyboard.press('Escape')
  await expect(settings).toBeVisible()
  await expect(blocks).toBeVisible()
  await expect(toggle).toBeFocused()
  await expect(toggle).toHaveAccessibleName('Preview')
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  expect(await heading.evaluate((node, initial) => node === initial, original)).toBe(true)
  expect(await canvasWidth(page)).toBe(600)
  const editHeight = await content(page)
    .locator('html')
    .evaluate((el) => el.ownerDocument.defaultView!.innerHeight)
  expect(previewHeight).toBeGreaterThan(editHeight + 100)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await original?.dispose()
  expect(errors).toEqual([])
})

test('桌面區塊庫搜尋在預覽縮放時保留，手機「更多」先收起再離開預覽', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await button(page, '新增區塊').click()
  const search = page.getByRole('searchbox', { name: '搜尋區塊' })
  await search.fill('FAQ')
  await expect(button(page, '插入 折疊式 FAQ')).toBeVisible()
  await button(page, '預覽').click()
  await expect(search).toBeHidden()
  await page.setViewportSize({ width: 390, height: 844 })
  const more = button(page, '更多工具')
  await more.click()
  await expect(button(page, '匯出')).toBeVisible()
  await more.press('Escape')
  await expect(more).toBeFocused()
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  await expect(button(page, '編輯')).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(more).toBeHidden()
  await expect(widthControl(page)).toBeVisible()
  await widthControl(page).press('Escape')
  await expect(button(page, '預覽')).toBeFocused()
  await expect(search).toBeVisible()
  await expect(search).toHaveValue('FAQ')
  await expect(button(page, '插入 折疊式 FAQ')).toBeVisible()
  expect(errors).toEqual([])
})

test('格線重排後仍可閱讀剛選取的場次，主動捲回頁首也能從頁首開始預覽', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 760 })
  const errors = await prepareDemo(page)
  const agenda: SigilDoc = {
    version: 1,
    root: {
      id: 'agenda',
      type: 'section',
      style: { display: 'grid', 'grid-template-columns': 'repeat(auto-fit, minmax(270px, 1fr))' },
      children: Array.from({ length: 96 }, (_, i) => ({
        id: 'session-' + i,
        type: 'text',
        content: '工作坊場次 ' + (i + 1),
        style: { 'min-height': '110px' },
      })),
    },
  }
  await page.addInitScript((doc) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
  }, agenda)
  await page.goto('/activity/')
  const selected = content(page).getByText('工作坊場次 61', { exact: true })
  const absoluteTop = () =>
    selected.evaluate(
      (el) => el.getBoundingClientRect().top + el.ownerDocument.defaultView!.scrollY,
    )
  await selected.scrollIntoViewIfNeeded()
  await selectOnCanvas(page, selected)
  const editTop = await absoluteTop()
  const viewportTop = () => selected.evaluate((el) => el.getBoundingClientRect().top)
  const editViewportTop = await viewportTop()
  const layers = page.getByRole('tree', { name: '圖層', exact: true })
  const lowerRow = layers.locator('[role="treeitem"][data-layer-id="session-80"]')
  await lowerRow.scrollIntoViewIfNeeded()
  const layerScroll = await layers.evaluate((el) => el.scrollTop)
  expect(layerScroll).toBeGreaterThan(400)
  const treeBox = (await layers.boundingBox())!
  const oldTreePoint = { x: treeBox.x + treeBox.width / 2, y: treeBox.y + treeBox.height / 2 }
  const layerElement = (await lowerRow.elementHandle())!
  await button(page, '預覽').click()
  await expect.poll(async () => editTop - (await absoluteTop())).toBeGreaterThan(600)
  await expect(selected).toBeInViewport({ ratio: 0.1 })
  await expect
    .poll(async () => Math.abs((await viewportTop()) - editViewportTop))
    .toBeLessThanOrEqual(3)
  await expect(layers).toHaveCount(0)
  const edit = button(page, '編輯')
  await expect(edit).toBeFocused()
  await layerElement.evaluate((el: HTMLElement) => el.focus())
  await expect(edit).toBeFocused()
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y) === document.querySelector('.sigil-canvas-iframe'),
      oldTreePoint,
    ),
  ).toBe(true)
  const previewTop = await absoluteTop()
  const selectedViewportTop = await viewportTop()
  await edit.click()
  await expect(selected).toBeInViewport()
  await expect(layers).toBeVisible()
  await expect(layers).toHaveJSProperty('scrollTop', layerScroll)
  await expect(lowerRow).toBeInViewport()
  await layerElement.dispose()

  const viewport = (await page.locator('.sigil-canvas-iframe').boundingBox())!
  await page.mouse.move(viewport.x + viewport.width / 2, viewport.y + viewport.height / 2)
  await page.mouse.wheel(0, -5000)
  const first = content(page).getByText('工作坊場次 1', { exact: true })
  await expect(first).toBeInViewport()
  await expect(selected).not.toBeInViewport()
  await button(page, '預覽').click()
  await first.evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        const win = el.ownerDocument.defaultView!
        win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve()))
      }),
  )
  await expect(first).toBeInViewport()
  await expect(selected).not.toBeInViewport()
  await info.attach('grid-preview-position', {
    body: JSON.stringify({
      editTop,
      editViewportTop,
      previewTop,
      selectedViewportTop,
      layerScroll,
      manuallyScrolledPreviewY: await first.evaluate((el) => el.ownerDocument.defaultView!.scrollY),
    }),
    contentType: 'application/json',
  })
  expect(errors).toEqual([])
})
