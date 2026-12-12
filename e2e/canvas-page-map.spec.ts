import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const spacer = (id: string): ComponentNode => ({
  id,
  type: 'section',
  style: { 'min-height': '140vh' },
})
const heading = (id: string, content: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'h2',
  content,
})
const chapters: ComponentNode[] = [
  { ...heading('start', 'Workshop'), tagName: 'h1' },
  spacer('before-disclosure'),
  {
    id: 'details',
    type: 'section',
    tagName: 'details',
    children: [
      { id: 'summary', type: 'text', tagName: 'summary', content: 'Supplies' },
      heading('packing', 'Packing list'),
    ],
  },
  spacer('before-arrival'),
  heading('arrival', 'Arrival'),
  { ...heading('desktop', 'Desktop directions'), hiddenOn: ['mobile'] },
  spacer('after-arrival'),
]

const button = (owner: Page | Locator, name: string) =>
  owner.getByRole('button', { name, exact: true })
const canvas = (page: Page) => page.locator('.sigil-canvas-iframe')
const position = (page: Page) =>
  canvas(page).evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.scrollY)

async function seed(page: Page, children: ComponentNode[]) {
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children })
  }, children)
}

function editorState(page: Page) {
  return page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    return { tree: engine.getTree(), selected: engine.getSelection() }
  })
}

for (const compact of [false, true]) {
  test.describe(compact ? 'SDK 320 px 地圖書籤' : 'Studio 鍵盤地圖書籤', () => {
    test.use({ hasTouch: compact, viewport: { width: compact ? 320 : 1360, height: 800 } })

    test('從章節搜尋定位非標題錨點，並可返回跳轉前的位置', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const t = (zh: string, en: string) => (compact ? en : zh)
      const use = (control: Locator) => (compact ? control.tap() : control.press('Enter'))
      await page.goto(compact ? '/fixtures/viewport-sdk.html?sections&theme=dark' : '/')
      await seed(page, [
        { ...heading('intro', 'Overview'), tagName: 'h1', attributes: { id: 'overview' } },
        spacer('before-materials'),
        {
          id: 'materials',
          type: 'text',
          tagName: 'p',
          content: 'Materials desk',
          attributes: { id: 'materials-desk' },
        },
        spacer('before-arrival'),
        {
          id: 'details',
          type: 'section',
          tagName: 'details',
          name: 'Afternoon session',
          children: [
            { id: 'summary', type: 'text', tagName: 'summary', content: 'Check in' },
            {
              id: 'arrival-desk',
              type: 'text',
              tagName: 'p',
              content: 'Arrival desk',
              attributes: { id: '報到資訊' },
            },
          ],
        },
        {
          id: 'desktop-sign',
          type: 'text',
          tagName: 'p',
          content: 'Desktop information',
          attributes: { id: 'desktop-information' },
          hiddenOn: ['mobile'],
        },
        spacer('end'),
      ])
      const baseline = await editorState(page)
      await use(button(page, t('手機', 'Mobile')))
      const frame = canvas(page).contentFrame()
      const disclosure = frame.locator('details')
      const arrival = frame.locator('[data-sigil-id="arrival-desk"]')
      await expect(disclosure).toHaveJSProperty('open', false)

      await use(button(page, t('搜尋指令', 'Search commands')))
      const palette = page.getByRole('dialog', { name: t('指令面板', 'Command palette') })
      const command = t('尋找章節', 'Find section')
      await palette.getByRole('combobox').fill(command)
      await use(palette.getByRole('option', { name: command, exact: true }))
      const finder = page.getByRole('dialog', { name: command, exact: true })
      const query = finder.getByRole('searchbox')
      await query.fill('#')
      const picks = finder.getByRole('list', { name: t('頁內錨點', 'Page anchors'), exact: true })
      await expect(picks.getByRole('button')).toHaveCount(3)
      await expect(picks.getByRole('button', { name: /Desktop information/ })).toHaveCount(0)
      await query.fill('#desktop-information')
      await expect(picks.getByRole('button')).toHaveCount(0)
      const url = page.url()
      await query.fill('https://example.test/workshop#' + encodeURIComponent('報到資訊'))
      const result = picks.getByRole('button', {
        name: /Arrival desk.*#報到資訊.*Afternoon session/,
      })
      await expect(result).toBeVisible()
      if (compact && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('anchor-finder-320.png'),
          animations: 'disabled',
        })
      if (compact) await result.tap()
      else await query.press('Enter')
      await expect(disclosure).toHaveJSProperty('open', true)
      await expect(arrival).toHaveAttribute('data-sigil-selected', '1')
      await expect(arrival).toBeInViewport()
      expect(page.url()).toBe(url)

      const opener = compact
        ? button(page.locator('.sigil-sdk-layer-head'), 'Page map')
        : button(page.getByRole('navigation', { name: '面板', exact: true }), '頁面地圖')
      await use(opener)
      const map = page.getByRole('region', { name: t('頁面地圖', 'Page map'), exact: true })
      await use(button(map, t('搜尋地圖章節', 'Search map sections')))
      await query.fill('#materials')
      await use(picks.getByRole('button', { name: /Materials desk.*#materials-desk/ }))
      await expect(frame.locator('#materials-desk')).toHaveAttribute('data-sigil-selected', '1')
      await use(button(map, t('返回跳轉前的位置', 'Return to position before jump')))
      await expect(arrival).toHaveAttribute('data-sigil-selected', '1')
      await use(button(map, t('關閉頁面地圖', 'Close page map')))

      await use(button(page, t('預覽', 'Preview')))
      const previewJump = button(page, t('跳至章節', 'Jump to section'))
      const jump = page.getByRole('dialog', { name: t('跳至章節', 'Jump to section'), exact: true })
      const previewQuery = jump.getByRole('searchbox')
      await use(previewJump)
      await previewQuery.fill('#報到資訊')
      await use(jump.getByRole('button', { name: /Arrival desk.*#報到資訊/ }))
      await expect(disclosure).toHaveJSProperty('open', true)
      await expect(arrival).toBeInViewport()
      const previewPosition = await position(page)
      // Firefox can omit a synthetic touch click while transferring focus out of the canvas.
      if (compact && info.project.name === 'firefox') await previewJump.press('Enter')
      else await use(previewJump)
      await previewQuery.fill('#materials')
      await use(jump.getByRole('button', { name: /Materials desk.*#materials-desk/ }))
      const materials = frame.locator('#materials-desk')
      await expect(materials).toBeInViewport()
      await expect(materials).toBeFocused()
      await use(button(page, t('返回預覽上一處', 'Back to previous position')))
      await expect.poll(() => position(page)).toBe(previewPosition)
      await expect(arrival).toBeInViewport()
      expect((await editorState(page)).tree).toEqual(baseline.tree)
      expect(errors).toEqual([])
    })

    test('可暫覽地圖章節與錨點，再確認跳轉或返回原位置', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const t = (zh: string, en: string) => (compact ? en : zh)
      const use = (control: Locator) => (compact ? control.tap() : control.press('Enter'))
      await page.goto(compact ? '/fixtures/viewport-sdk.html?sections&theme=dark' : '/')
      await seed(page, [
        { ...heading('overview', 'Workshop overview'), tagName: 'h1' },
        spacer('before-materials'),
        { ...heading('materials', 'Materials desk'), attributes: { id: 'materials-desk' } },
        spacer('before-disclosure'),
        {
          id: 'details',
          type: 'section',
          tagName: 'details',
          name: 'Arrival',
          children: [
            { id: 'doors', type: 'text', tagName: 'summary', content: 'Check in' },
            {
              id: 'arrival',
              type: 'text',
              tagName: 'p',
              content: 'Arrival desk',
              attributes: { id: 'arrival-desk' },
            },
          ],
        },
        spacer('end'),
      ])
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.select('overview')
      })
      await canvas(page).evaluate((element: HTMLIFrameElement) =>
        element.contentWindow!.scrollTo(0, 110),
      )
      await expect.poll(() => position(page)).toBe(110)
      const baseline = await editorState(page)
      const trigger = compact
        ? button(page.locator('.sigil-sdk-layer-head'), 'Page map')
        : button(page.getByRole('navigation', { name: '面板', exact: true }), '頁面地圖')
      await use(trigger)
      const map = page.getByRole('region', { name: t('頁面地圖', 'Page map'), exact: true })
      const before = button(map, t('返回跳轉前的位置', 'Return to position before jump'))
      const finder = page.getByRole('dialog', { name: t('尋找章節', 'Find section'), exact: true })
      const query = finder.getByRole('searchbox')
      const frame = canvas(page).contentFrame()
      const details = frame.locator('details')
      const arrival = frame.locator('#arrival-desk')
      const materials = frame.locator('#materials-desk')
      const anchor = (name: string) => finder.getByRole('button', { name: new RegExp(name) })
      const peekToggle = button(finder, t('暫覽結果', 'Preview results'))
      const peek = (name: string) =>
        page.getByRole('dialog', { name: t(`暫覽「${name}」`, `Preview “${name}”`), exact: true })
      async function peekArrival() {
        if (compact) await anchor('Arrival desk').tap()
        else {
          if (
            !(await anchor('Arrival desk').evaluate(
              (element) => element === document.activeElement,
            ))
          ) {
            await query.press('ArrowDown')
            await page.keyboard.press('ArrowDown')
          }
          await anchor('Arrival desk').press('Enter')
        }
        await expect(peek('Arrival desk')).toBeVisible()
        await expect(arrival).toHaveAttribute('data-sigil-layer-preview', '')
        await expect(details).toHaveJSProperty('open', true)
      }

      await use(button(map, t('搜尋地圖章節', 'Search map sections')))
      await query.fill('#desk')
      await use(peekToggle)
      await expect(peekToggle).toHaveAttribute('aria-pressed', 'true')
      await peekArrival()
      await expect(arrival).toBeInViewport()
      expect((await editorState(page)).selected).toBe('overview')
      await use(button(peek('Arrival desk'), t('上一筆', 'Previous result')))
      await expect(materials).toHaveAttribute('data-sigil-layer-preview', '')
      await expect(materials).toBeInViewport()
      await expect(details).toHaveJSProperty('open', false)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('page-map-section-peek.png'),
          animations: 'disabled',
        })
      }
      if (compact) await use(button(peek('Materials desk'), t('返回清單', 'Back to results')))
      else await page.keyboard.press('Escape')
      await expect(finder).toBeVisible()
      await expect(query).toHaveValue('#desk')
      await expect(anchor('Materials desk')).toBeFocused()
      await expect(frame.locator('[data-sigil-layer-preview]')).toHaveCount(0)
      await expect.poll(() => position(page)).toBe(110)
      expect(await editorState(page)).toEqual(baseline)

      await peekArrival()
      await use(button(peek('Arrival desk'), t('前往此處', 'Go to this section')))
      await expect(finder).toBeHidden()
      await expect(arrival).toHaveAttribute('data-sigil-selected', '1')
      await expect(arrival).toBeInViewport()
      await expect(details).toHaveJSProperty('open', true)
      await use(before)
      await expect.poll(() => position(page)).toBe(110)
      await expect(details).toHaveJSProperty('open', false)
      expect(await editorState(page)).toEqual(baseline)
      await expect(before).toBeHidden()
      await use(button(map, t('關閉頁面地圖', 'Close page map')))

      await use(button(page, t('搜尋指令', 'Search commands')))
      const palette = page.getByRole('dialog', { name: t('指令面板', 'Command palette') })
      const command = t('尋找章節', 'Find section')
      await palette.getByRole('combobox').fill(command)
      await use(palette.getByRole('option', { name: command, exact: true }))
      await query.fill('Materials desk')
      await use(peekToggle)
      if (compact) await use(anchor('Materials desk'))
      else await query.press('Enter')
      await expect(materials).toHaveAttribute('data-sigil-layer-preview', '')
      await use(button(peek('Materials desk'), t('返回清單', 'Back to results')))
      await use(button(finder, t('關閉', 'Close')))
      await expect.poll(() => position(page)).toBe(110)
      expect(await editorState(page)).toEqual(baseline)
      expect(errors).toEqual([])
    })

    test('從地圖搜尋該章文字，畫布校稿後保留章節範圍', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const t = (zh: string, en: string) => (compact ? en : zh)
      const use = (control: Locator) => (compact ? control.tap() : control.press('Enter'))
      await page.goto(compact ? '/fixtures/viewport-sdk.html?sections&theme=dark' : '/')
      const text = (id: string, content: string): ComponentNode => ({ id, type: 'text', content })
      await seed(page, [
        heading('intro', 'Overview'),
        text('intro-note', 'Check the workshop schedule'),
        spacer('before-arrival'),
        heading('arrival', 'Arrival'),
        text('route', 'Check the access route'),
        spacer('between-h2-and-h3'),
        { ...heading('doors', 'Doors'), tagName: 'h3' },
        text('ramp', 'Check the ramp'),
        spacer('before-departure'),
        heading('departure', 'Departure'),
        text('exit', 'Check the exit'),
      ])
      const before = await editorState(page)
      const opener = compact
        ? button(page.locator('.sigil-sdk-layer-head'), 'Page map')
        : button(page.getByRole('navigation', { name: '面板', exact: true }), '頁面地圖')
      await use(opener)
      const map = page.getByRole('region', { name: t('頁面地圖', 'Page map'), exact: true })
      const finder = page.getByRole('dialog', { name: t('尋找章節', 'Find section'), exact: true })
      async function visitArrival() {
        await use(button(map, t('搜尋地圖章節', 'Search map sections')))
        await finder.getByRole('searchbox').fill('Arrival')
        await use(finder.locator('[data-section-id="arrival"]'))
        await expect.poll(async () => (await editorState(page)).selected).toBe('arrival')
      }
      await visitArrival()
      const searchChapter = button(map, t('搜尋「Arrival」的文字', 'Find text in Arrival'))
      await expect(searchChapter).toBeInViewport({ ratio: 1 })
      const from = await position(page)
      await use(searchChapter)
      const search = page.getByRole('dialog', {
        name: t('尋找與取代', 'Find and replace'),
        exact: true,
      })
      const query = search.getByRole('searchbox')
      const scope = search.getByRole('combobox', { name: t('搜尋範圍', 'Search scope') })
      const results = search.getByRole('listbox')
      await expect(query).toBeFocused()
      await expect(scope.locator('option:checked')).toHaveText(
        t('章節 · Arrival', 'Section · Arrival'),
      )
      await query.fill('Check')
      await expect(results.getByRole('option')).toHaveCount(2)
      await expect(results.getByRole('option').first()).toContainText('Check the access route')
      await expect(results.getByRole('option').last()).toContainText('Check the ramp')
      expect((await editorState(page)).selected).toBe('arrival')
      expect(await position(page)).toBe(from)
      const editOnCanvas = button(search, t('在畫布編輯', 'Edit on canvas'))
      const options = search.locator('button[data-find-action="compact-options"]')
      if (compact) {
        await expect(options).toHaveAttribute('aria-expanded', 'false')
        await expect(search.getByRole('combobox', { name: 'Search device' })).toBeHidden()
        const excerpts = results.locator('.sigil-page-text-context')
        await expect(excerpts).toHaveCount(2)
        await expect(excerpts.first()).toBeInViewport({ ratio: 1 })
        await expect(excerpts.last()).toBeInViewport({ ratio: 1 })
        await expect(editOnCanvas).toBeInViewport({ ratio: 1 })
        await options.tap()
        await search.getByRole('checkbox', { name: 'Whole words', exact: true }).check()
        await options.tap()
        await expect(options).toHaveAccessibleName('Search options (1 active)')
        await expect(options).toHaveAttribute('aria-expanded', 'false')
      } else await expect(options).toBeHidden()
      if (compact && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('map-chapter-text-320.png'),
          animations: 'disabled',
        })

      await use(editOnCanvas)
      await expect(search).toBeHidden()
      const target = canvas(page).contentFrame().locator('[data-sigil-id="route"]')
      await expect(target).toHaveAttribute('contenteditable', 'true')
      await use(button(page, t('返回搜尋結果', 'Back to results')))
      await expect(search).toBeVisible()
      await expect(scope).toHaveValue('arrival')
      await expect(query).toHaveValue('Check')
      await expect(results.getByRole('option')).toHaveCount(2)
      if (compact) {
        await expect(options).toHaveAttribute('aria-expanded', 'false')
        await expect(options).toHaveAccessibleName('Search options (1 active)')
      }
      await use(button(search, t('取消', 'Cancel')))
      await expect(map.locator('.sigil-page-map-text')).toBeFocused()
      expect((await editorState(page)).tree).toEqual(before.tree)

      await visitArrival()
      await use(searchChapter)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('arrival', { tagName: 'p' })
      })
      await expect(scope.locator('option:checked')).toHaveText(
        t('原範圍已失效', 'Previous scope unavailable'),
      )
      await expect(results.getByRole('option')).toHaveCount(0)
      await scope.selectOption('')
      await expect(results.getByRole('option')).toHaveCount(4)
      expect(errors).toEqual([])
    })

    test('地圖可收藏編輯位置、接續閱讀書籤並返回跳轉前的位置', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const t = (zh: string, en: string) => (compact ? en : zh)
      const use = (control: Locator) => (compact ? control.tap() : control.press('Enter'))
      await page.goto(compact ? '/fixtures/viewport-sdk.html?sections&theme=dark' : '/')
      await seed(page, chapters)
      if (compact) await use(button(page, 'Mobile'))
      const before = await editorState(page)
      const opener = compact
        ? button(page.locator('.sigil-sdk-layer-head'), 'Page map')
        : button(page.getByRole('navigation', { name: '面板', exact: true }), '頁面地圖')
      await use(opener)
      const map = page.getByRole('region', { name: t('頁面地圖', 'Page map'), exact: true })
      const sections = button(map, t('搜尋地圖章節', 'Search map sections'))
      const finder = page.getByRole('dialog', { name: t('尋找章節', 'Find section'), exact: true })
      const search = finder.getByRole('searchbox')
      async function locate(id: string, title: string) {
        await use(sections)
        await search.fill(title)
        await use(finder.locator(`[data-section-id="${id}"]`))
        await expect.poll(async () => (await editorState(page)).selected).toBe(id)
        await expect(
          canvas(page).contentFrame().getByRole('heading', { name: title }),
        ).toBeInViewport()
      }
      const bookmarkLabel = t('閱讀書籤', 'Reading bookmarks')
      const bookmarks = button(map, bookmarkLabel)
      const dialog = page.getByRole('dialog', { name: bookmarkLabel, exact: true })
      const mark = button(dialog, t('標記目前位置', 'Bookmark current position'))
      const close = button(dialog, t('關閉', 'Close'))
      const item = dialog.locator('[data-bookmark-action="jump"]')
      const note = 'Workshop checklist'
      const name = 'Packing checkpoint'
      await locate('packing', 'Packing list')
      await expect(bookmarks).toBeInViewport({ ratio: 1 })
      if (compact) {
        const size = (await bookmarks.boundingBox())!
        expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
        expect(
          await map
            .locator('.sigil-page-map-controls > button:not([hidden])')
            .evaluateAll((buttons) =>
              buttons.every((button) => button.scrollWidth <= button.clientWidth + 1),
            ),
        ).toBe(true)
      }
      await use(bookmarks)
      await expect(mark).toBeFocused()
      await use(mark)
      await expect(mark).toHaveAttribute('aria-pressed', 'true')
      await expect(item).toContainText('Packing list')
      await use(dialog.locator('[data-bookmark-action="settings"]'))
      await dialog.getByRole('textbox', { name: t('書籤名稱', 'Bookmark name') }).fill(name)
      await dialog.getByRole('textbox', { name: t('校稿備註', 'Review note') }).fill(note)
      await dialog.getByRole('checkbox', { name: t('標為已完成', 'Mark as reviewed') }).check()
      await use(button(dialog, t('儲存書籤', 'Save bookmark')))
      await expect(item).toContainText(name)
      await expect(item).toContainText(note)
      await dialog
        .getByRole('combobox', { name: t('校稿狀態', 'Review status') })
        .selectOption('completed')
      if (info.project.name === 'chromium') {
        await dialog.screenshot({
          path: info.outputPath(compact ? 'map-bookmarks-320.png' : 'map-bookmarks-desktop.png'),
          animations: 'disabled',
        })
      }
      await use(close)
      await expect(bookmarks).toBeFocused()

      await locate('arrival', 'Arrival')
      const details = canvas(page).contentFrame().locator('details')
      await details.evaluate((disclosure: HTMLDetailsElement) => (disclosure.open = false))
      const returnPosition = await position(page)
      expect(returnPosition).toBeGreaterThan(0)
      await use(bookmarks)
      await expect(item).toContainText(name)
      await use(item)
      await expect(dialog).toBeHidden()
      await expect(bookmarks).toBeFocused()
      await expect(details).toHaveJSProperty('open', true)
      await expect.poll(async () => (await editorState(page)).selected).toBe('packing')
      await expect(
        canvas(page).contentFrame().getByRole('heading', { name: 'Packing list' }),
      ).toBeInViewport()
      await use(button(map, t('返回跳轉前的位置', 'Return to position before jump')))
      await expect.poll(async () => (await editorState(page)).selected).toBe('arrival')
      await expect.poll(() => position(page)).toBe(returnPosition)
      await expect(details).toHaveJSProperty('open', false)
      expect((await editorState(page)).tree).toEqual(before.tree)

      await use(button(page, t('預覽', 'Preview')))
      await expect(bookmarks).toBeHidden()
      await use(button(page, bookmarkLabel))
      await expect(item).toContainText(name)
      await expect(item).toContainText(note)
      await expect(
        dialog.getByRole('combobox', { name: t('校稿狀態', 'Review status') }),
      ).toHaveValue('completed')
      await expect(dialog.locator('[data-bookmark-action="viewport"]')).toHaveCount(1)
      await use(close)
      expect((await editorState(page)).tree).toEqual(before.tree)

      if (!compact) {
        await use(button(page, '編輯'))
        if (!(await map.isVisible())) await use(opener)
        await locate('arrival', 'Arrival')
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('packing', { hiddenOn: ['desktop'] })
        })
        const edited = await editorState(page)
        await use(bookmarks)
        const fallback = item.getByText(/^在此尺寸約 \d+%$/)
        await expect(fallback).toBeVisible()
        const label = await fallback.innerText()
        const percent = Number(label.match(/\d+/)![0])
        await use(item)
        await expect(dialog).toBeHidden()
        await expect
          .poll(async () =>
            canvas(page).evaluate((frame: HTMLIFrameElement) => {
              const scroll = frame.contentDocument!.scrollingElement!
              return Math.round(
                (100 * scroll.scrollTop) / (scroll.scrollHeight - scroll.clientHeight),
              )
            }),
          )
          .toBe(percent)
        expect(await editorState(page)).toEqual(edited)
      }
      expect(errors).toEqual([])
    })
  })
}

test('Studio 的頁面地圖可預看與取消跳轉，也能直接選取目前章節', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.goto('/')
  const longPage = [
    ...chapters,
    ...Array.from({ length: 26 }, (_, index) =>
      heading(`topic-${index}`, `Workshop topic ${index + 1}`),
    ),
    heading('closing', 'Closing recap'),
  ]
  await seed(page, longPage)
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.select('start')
  })
  const before = await editorState(page)
  const palette = button(page, '搜尋指令')
  const rail = page.getByRole('navigation', { name: '面板', exact: true })
  const railTrigger = button(rail, '頁面地圖')
  await expect(railTrigger).toBeVisible()
  await expect(railTrigger).toHaveAttribute('aria-expanded', 'false')
  await palette.press('Enter')
  const query = page.getByRole('dialog', { name: '指令面板' }).getByRole('combobox')
  await query.fill('頁面地圖')
  await query.press('Enter')

  const map = page.getByRole('region', { name: '頁面地圖' })
  const range = map.getByRole('slider', { name: '捲動頁面' })
  const sections = button(map, '搜尋地圖章節')
  const finder = page.getByRole('dialog', { name: '尋找章節', exact: true })
  const headingSearch = finder.getByRole('searchbox', { name: '搜尋標題或區段' })
  const back = button(map, '返回跳轉前的位置')
  const location = map.locator('.sigil-page-map-location')
  const destination = map.locator('.sigil-page-map-destination')
  await expect(railTrigger).toHaveAttribute('aria-expanded', 'true')
  await expect(range).toBeFocused()
  await expect(back).toBeHidden()
  await range.press('End')
  await expect(range).toHaveAttribute('aria-valuetext', '100%')
  await expect.poll(() => position(page)).toBeGreaterThan(500)
  expect(await editorState(page)).toEqual(before)
  await back.press('Enter')
  await expect.poll(() => position(page)).toBe(0)
  await expect(back).toBeHidden()
  await expect(range).toBeFocused()
  const track = (await range.boundingBox())!
  async function scrub() {
    await page.mouse.move(track.x + 8, track.y + track.height / 2)
    await page.mouse.down()
    await page.mouse.move(track.x + track.width * 0.7, track.y + track.height / 2, { steps: 5 })
    await expect(range).toHaveAttribute('aria-valuetext', /^[6-7][0-9]% · .+/)
    await expect(location).toHaveText(/^預看 · /)
    await expect(destination).toBeVisible()
    expect(await position(page)).toBe(0)
    expect(await editorState(page)).toEqual(before)
  }
  await scrub()
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('page-map-destination.png'),
      animations: 'disabled',
    })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(map).toBeVisible()
  await expect(destination).toBeHidden()
  await expect(range).toHaveAttribute('aria-valuetext', '0%')
  await expect(back).toBeHidden()
  expect(await position(page)).toBe(0)
  await scrub()
  const destinationName = (await location.innerText()).replace(/^預看 · /, '')
  await page.mouse.up()
  await expect.poll(() => position(page)).toBeGreaterThan(500)
  await expect(destination).toBeHidden()
  expect(await editorState(page)).toEqual(before)
  await expect(location).toHaveText(destinationName)
  const frame = canvas(page).contentFrame()
  const headingAtDestination = frame.getByRole('heading', { name: destinationName, exact: true })
  const destinationId = await headingAtDestination.getAttribute('data-sigil-id')
  await button(map, `定位章節 · ${destinationName}`).press('Enter')
  await expect.poll(async () => (await editorState(page)).selected).toBe(destinationId)
  await expect(headingAtDestination).toBeInViewport()
  await back.press('Enter')
  expect(await editorState(page)).toEqual(before)
  await range.press('Home')
  await expect.poll(() => position(page)).toBe(0)

  const disclosure = frame.locator('details')
  await canvas(page).evaluate((element: HTMLIFrameElement) =>
    element.contentWindow!.scrollTo(0, 137),
  )
  await expect.poll(() => position(page)).toBe(137)
  await sections.press('Enter')
  await expect(headingSearch).toBeFocused()
  await headingSearch.fill('unmatched title')
  await expect(finder.getByRole('status')).toHaveText('找不到符合的標題。')
  await headingSearch.fill('ＰＡＣＫ list')
  const packingResult = finder.locator('[data-section-id="packing"]')
  await expect(finder.locator('[data-section-id]')).toHaveCount(1)
  await headingSearch.press('ArrowDown')
  await expect(packingResult).toBeFocused()
  await packingResult.press('Enter')
  await expect(finder).toBeHidden()
  await expect(sections).toBeFocused()
  await expect(disclosure).toHaveJSProperty('open', true)
  await expect(frame.getByRole('heading', { name: 'Packing list' })).toBeInViewport()
  await expect.poll(async () => (await editorState(page)).selected).toBe('packing')
  await back.press('Enter')
  await expect.poll(() => position(page)).toBe(137)
  await expect(disclosure).toHaveJSProperty('open', false)
  await expect(back).toBeVisible()
  expect(await editorState(page)).toEqual(before)

  await sections.press('Enter')
  await expect(headingSearch).toHaveValue('ＰＡＣＫ list')
  await headingSearch.clear()
  await expect(finder.locator('[data-section-id="closing"]')).toHaveCount(0)
  await headingSearch.fill('ＣＬＯＳＩＮＧ recap')
  await headingSearch.press('Enter')
  await expect.poll(async () => (await editorState(page)).selected).toBe('closing')
  await expect(frame.getByRole('heading', { name: 'Closing recap' })).toBeInViewport()
  expect((await editorState(page)).tree).toEqual(before.tree)
  await expect(back).toBeVisible()
  await seed(page, [...longPage, heading('feedback', 'Feedback')])
  await expect(back).toBeHidden()

  await range.press('Escape')
  await expect(map).toBeHidden()
  await expect(palette).toBeFocused()
  await expect(railTrigger).toHaveAttribute('aria-expanded', 'false')
  await railTrigger.press('Enter')
  await expect(range).toBeFocused()
  await range.press('Escape')
  await expect(railTrigger).toBeFocused()
  expect(errors).toEqual([])
})

test('Studio 關閉再開啟地圖後，仍可往返多個編輯位置', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.goto('/')
  await seed(page, chapters)
  const trigger = button(page.getByRole('navigation', { name: '面板', exact: true }), '頁面地圖')
  await trigger.press('Enter')
  const map = page.getByRole('region', { name: '頁面地圖' })
  const range = map.getByRole('slider')
  const back = button(map, '返回跳轉前的位置')
  const forward = button(map, '前往下一個跳轉位置')
  const nextChapter = map.getByRole('button', { name: /^下一個地圖章節/ })
  const previousChapter = map.getByRole('button', { name: /^上一個地圖章節/ })
  const frame = canvas(page).contentFrame()
  const disclosure = frame.locator('details')
  const selected = async () => (await editorState(page)).selected
  async function visit(id: string, label: string) {
    await button(map, '搜尋地圖章節').press('Enter')
    const finder = page.getByRole('dialog', { name: '尋找章節', exact: true })
    await finder.getByRole('searchbox').fill(label)
    await finder.locator(`[data-section-id="${id}"]`).press('Enter')
    await expect.poll(selected).toBe(id)
    await expect(frame.getByRole('heading', { name: label, exact: true })).toBeInViewport()
  }

  await canvas(page).evaluate((element: HTMLIFrameElement) =>
    element.contentWindow!.scrollTo(0, 137),
  )
  await expect.poll(() => position(page)).toBe(137)
  const initialSelection = await selected()
  await expect(previousChapter).toBeDisabled()
  await expect(nextChapter).toHaveAccessibleName('下一個地圖章節 · Packing list')
  await nextChapter.press('Enter')
  await expect(nextChapter).toBeFocused()
  await expect.poll(selected).toBe('packing')
  await expect(disclosure).toHaveJSProperty('open', true)
  const packingPosition = await position(page)
  await visit('arrival', 'Arrival')
  await expect(previousChapter).toHaveAccessibleName('上一個地圖章節 · Packing list')
  await button(map, '關閉頁面地圖').press('Enter')
  await expect(map).toBeHidden()
  await trigger.press('Enter')
  await expect(back).toBeVisible()
  await expect(forward).toBeHidden()

  await back.press('Enter')
  await expect.poll(selected).toBe('packing')
  await expect.poll(async () => Math.abs((await position(page)) - packingPosition)).toBeLessThan(1)
  await expect(back).toBeFocused()
  await expect(forward).toBeVisible()
  await back.press('Enter')
  await expect(back).toBeHidden()
  await expect(range).toBeFocused()
  await expect.poll(selected).toBe(initialSelection)
  await expect.poll(() => position(page)).toBe(137)
  await expect(disclosure).toHaveJSProperty('open', false)

  await forward.press('Enter')
  await expect.poll(selected).toBe('packing')
  await expect(disclosure).toHaveJSProperty('open', true)
  await expect.poll(async () => Math.abs((await position(page)) - packingPosition)).toBeLessThan(1)
  await expect(forward).toBeFocused()
  await forward.press('Enter')
  await expect.poll(selected).toBe('arrival')
  await expect(forward).toBeHidden()

  await back.press('Enter')
  await expect.poll(selected).toBe('packing')
  await expect(forward).toBeVisible()
  await range.press('End')
  await expect(range).toHaveValue('100')
  await expect(forward).toBeHidden()
  await expect(back).toBeVisible()
  await button(page, '手機').press('Enter')
  await expect(back).toBeVisible()
  await expect(forward).toBeHidden()
  await back.press('Enter')
  await expect.poll(selected).toBe('packing')
  await expect(frame.getByRole('heading', { name: 'Packing list', exact: true })).toBeInViewport()
  await expect(button(page, '手機')).toHaveAttribute('aria-pressed', 'true')
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 編輯地圖紀錄' : '編輯地圖紀錄鍵盤操作', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 740 }, hasTouch: touch })

    test('從跳轉紀錄往返多筆位置，還原捲動、選取及摺疊狀態', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
      await seed(page, chapters)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.select(null)
      })
      await canvas(page).evaluate((element: HTMLIFrameElement) =>
        element.contentWindow!.scrollTo(0, 137),
      )
      await expect.poll(async () => Math.abs((await position(page)) - 137)).toBeLessThan(1)
      const initialPosition = await position(page)
      const baseline = await editorState(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const trigger = button(page.locator('.sigil-sdk-layer-head'), 'Page map')
      await use(trigger)
      const map = page.getByRole('region', { name: 'Page map' })
      const history = button(map, 'Navigation history')
      const range = map.getByRole('slider')
      const next = map.getByRole('button', { name: /^Next map section/ })
      const frame = canvas(page).contentFrame()
      const disclosure = frame.locator('details')
      await expect(history).toBeHidden()
      await use(next)
      await expect.poll(async () => (await editorState(page)).selected).toBe('packing')
      await expect(disclosure).toHaveJSProperty('open', true)
      await expect(
        frame.getByRole('heading', { name: 'Packing list', exact: true }),
      ).toBeInViewport()
      const packing = await position(page)
      await use(next)
      await expect.poll(async () => (await editorState(page)).selected).toBe('arrival')
      await expect(frame.getByRole('heading', { name: 'Arrival', exact: true })).toBeInViewport()
      const arrival = await position(page)
      if (touch) {
        await expect(history).toBeInViewport({ ratio: 1 })
        const box = (await history.boundingBox())!
        expect(Math.min(box.width, box.height) + 0.001).toBeGreaterThanOrEqual(44)
      }

      await use(history)
      const finder = page.getByRole('dialog', { name: 'Find section', exact: true })
      const trail = finder.locator('.sigil-preview-sections-history')
      const trailLabel = trail.locator('summary')
      await expect(trail).toHaveJSProperty('open', true)
      await expect(trailLabel).toBeFocused()
      await expect(trail.getByRole('listitem')).toHaveCount(3)
      await expect(trail.locator('[aria-current=location]')).toHaveText('Current position')
      const jump = (step: number) => trail.locator(`[data-history-step="${step}"]`)
      await expect(jump(-1)).toHaveAccessibleName(/Packing list.*Page progress/)
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('edit-map-history-320.png'),
          animations: 'disabled',
        })
      await use(jump(-2))
      await expect(finder).toBeHidden()
      await expect(history).toBeFocused()
      await expect
        .poll(async () => Math.abs((await position(page)) - initialPosition))
        .toBeLessThan(1)
      await expect(disclosure).toHaveJSProperty('open', false)
      expect(await editorState(page)).toEqual(baseline)

      await use(history)
      await expect(trail.locator('li').first()).toHaveText('Current position')
      await expect(jump(1)).toHaveAccessibleName(/Packing list/)
      await expect(jump(2)).toHaveAccessibleName(/Arrival/)
      await use(jump(2))
      await expect.poll(async () => (await editorState(page)).selected).toBe('arrival')
      await expect.poll(async () => Math.abs((await position(page)) - arrival)).toBeLessThan(1)
      await expect(disclosure).toHaveJSProperty('open', true)
      await expect(history).toBeFocused()
      await use(button(map, 'Return to position before jump'))
      await expect.poll(async () => (await editorState(page)).selected).toBe('packing')
      await expect.poll(async () => Math.abs((await position(page)) - packing)).toBeLessThan(1)
      await range.press('End')
      await expect(button(map, 'Go to next map position')).toBeHidden()
      await use(history)
      await expect(jump(1)).toHaveCount(0)
      await trailLabel.press('Escape')
      await expect(history).toBeFocused()
      if (touch) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
      expect(errors).toEqual([])
    })

    test('跳轉紀錄跨裝置與精確寬度定位，隱藏章節可依進度返回', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
      await seed(
        page,
        chapters.map((node) =>
          node.id === 'before-disclosure'
            ? {
                ...node,
                style: { 'min-height': '900px' },
                responsiveStyles: { mobile: { 'min-height': '1450px' } },
              }
            : node,
        ),
      )
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const device = (name: string) =>
        button(page.getByRole('group', { name: 'Canvas controls' }), name)
      const frame = canvas(page).contentFrame()
      const packing = frame.getByRole('heading', { name: 'Packing list', exact: true })
      const desktop = frame.getByRole('heading', { name: 'Desktop directions', exact: true })
      const arrival = frame.getByRole('heading', { name: 'Arrival', exact: true })
      const selected = async () => (await editorState(page)).selected
      const initialTree = (await editorState(page)).tree
      await use(device('Desktop'))
      await use(button(page.locator('.sigil-sdk-layer-head'), 'Page map'))
      const map = page.getByRole('region', { name: 'Page map', exact: true })
      const history = button(map, 'Navigation history')
      const finder = page.getByRole('dialog', { name: 'Find section', exact: true })
      async function visit(id: string, name: string, target: Locator) {
        await use(button(map, 'Search map sections'))
        await finder.getByRole('searchbox').fill(name)
        await use(finder.locator(`[data-section-id="${id}"]`))
        await expect.poll(selected).toBe(id)
        await expect(target).toBeInViewport()
      }
      await visit('packing', 'Packing list', packing)
      const originalPackingOffset = await position(page)
      await visit('desktop', 'Desktop directions', desktop)
      await visit('arrival', 'Arrival', arrival)

      await use(device('Mobile'))
      await use(page.locator('.sigil-viewport-width-trigger'))
      const width = page.getByRole('spinbutton', { name: 'Width (px)' })
      await width.fill('412')
      await width.press('Enter')
      const frameWidth = () =>
        canvas(page).evaluate((element: HTMLIFrameElement) => element.contentWindow?.innerWidth)
      await expect.poll(frameWidth).toBe(412)
      await expect(desktop).toHaveAttribute('data-sigil-hidden', '1')
      await use(history)
      const previous = finder.locator('[data-history-step="-1"]')
      await expect(previous).toHaveAccessibleName(
        /Desktop directions.*Hidden at this size.*Jump to \d+%/,
      )
      const progress = (await previous.locator('small').innerText()).match(/\d+(?=%)/)?.[0]
      expect(progress).toBeDefined()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('map-history-responsive-320.png'),
          animations: 'disabled',
        })
      await use(previous)
      await expect(finder).toBeHidden()
      await expect(history).toBeFocused()
      await expect.poll(selected).toBe(null)
      await expect(map.getByRole('slider')).toHaveValue(progress!)

      await use(button(map, 'Return to position before jump'))
      await expect(packing).toBeInViewport()
      await expect(frame.locator('details')).toHaveJSProperty('open', true)
      await expect.poll(selected).toBe('packing')
      await expect
        .poll(async () => (await position(page)) - originalPackingOffset)
        .toBeGreaterThan(400)
      await expect.poll(frameWidth).toBe(412)
      await expect(device('Mobile')).toHaveAttribute('aria-pressed', 'true')
      const forward = button(map, 'Go to next map position')
      await use(forward)
      await use(forward)
      await expect(arrival).toBeInViewport()
      await expect.poll(selected).toBe('arrival')
      await expect(forward).toBeHidden()
      expect((await editorState(page)).tree).toEqual(initialTree)
      expect(errors).toEqual([])
    })

    test('修改文案並重排版面後，跳轉紀錄仍可回到原章節', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
      await seed(
        page,
        chapters.map((node) =>
          node.id === 'before-disclosure' ? { ...node, style: { 'min-height': '900px' } } : node,
        ),
      )
      await page.evaluate(() => {
        ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.select(null)
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const trigger = button(page.locator('.sigil-sdk-layer-head'), 'Page map')
      await use(trigger)
      const map = page.getByRole('region', { name: 'Page map' })
      const next = map.getByRole('button', { name: /^Next map section/ })
      const back = button(map, 'Return to position before jump')
      const forward = button(map, 'Go to next map position')
      const frame = canvas(page).contentFrame()
      const packing = frame.locator('[data-sigil-id="packing"]')
      const arrival = frame.locator('[data-sigil-id="arrival"]')
      const disclosure = frame.locator('details')
      await use(next)
      await expect(packing).toBeInViewport()
      await expect(disclosure).toHaveJSProperty('open', true)
      const topOfPacking = () => packing.evaluate((el) => el.getBoundingClientRect().top)
      const packingTop = await topOfPacking()
      const packingPosition = await position(page)
      await use(next)
      await expect(arrival).toBeInViewport()
      await use(button(page, 'Edit text'))
      await expect(arrival).toBeFocused()
      await arrival.fill('Arrival and check-in')
      await use(button(page, 'Done editing'))
      await expect(arrival).toHaveText('Arrival and check-in')
      await expect(arrival).toBeInViewport()
      await expect(back).toBeVisible()
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(arrival).toHaveText('Arrival')
      await expect(back).toBeVisible()
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('redo'),
      )
      await expect(arrival).toHaveText('Arrival and check-in')

      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('before-disclosure', { style: { 'min-height': '1260px' } })
      })
      await expect(arrival).toBeInViewport()
      const history = button(map, 'Navigation history')
      await use(history)
      const finder = page.getByRole('dialog', { name: 'Find section', exact: true })
      const previous = finder.locator('[data-history-step="-1"]')
      await expect(previous).toHaveAccessibleName(/Packing list/)
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('map-history-after-edit.png'),
          animations: 'disabled',
        })
      await use(previous)
      await expect(finder).toBeHidden()
      await expect(history).toBeFocused()
      await expect(disclosure).toHaveJSProperty('open', true)
      await expect(packing).toBeInViewport()
      await expect.poll(async () => (await editorState(page)).selected).toBe('packing')
      await expect.poll(async () => (await position(page)) - packingPosition).toBeGreaterThan(300)
      await expect.poll(async () => Math.abs((await topOfPacking()) - packingTop)).toBeLessThan(6)
      await use(forward)
      await expect(arrival).toBeInViewport()
      await expect(arrival).toHaveText('Arrival and check-in')
      await expect.poll(async () => (await editorState(page)).selected).toBe('arrival')
      expect(errors).toEqual([])
    })
  })
}

test.describe('Studio 375 px 觸控', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

  test('可從更多工具開啟編輯地圖，關閉時回到按鈕', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/')
    await seed(page, chapters)
    const more = button(page, '更多工具')
    const editTrigger = button(page.locator('.sigil-extra-tools'), '頁面地圖')
    const map = page.getByRole('region', { name: '頁面地圖' })
    await more.tap()
    await expect(editTrigger).toBeInViewport({ ratio: 1 })
    await expect(editTrigger).toHaveAttribute('aria-expanded', 'false')
    const box = (await editTrigger.boundingBox())!
    expect(Math.min(box.width, box.height) + 0.001).toBeGreaterThanOrEqual(44)
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('studio-page-map-entry-375.png'),
        animations: 'disabled',
      })
    await editTrigger.tap()
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    await expect(map.getByRole('slider')).toBeFocused()
    await button(map, '關閉頁面地圖').tap()
    await expect(more).toBeFocused()

    await button(page, '預覽').tap()
    await button(page, '預覽工具').tap()
    const previewTrigger = button(page.locator('.sigil-preview-navigation'), '頁面地圖')
    await expect(button(page, '頁面地圖')).toHaveCount(1)
    await previewTrigger.tap()
    await expect(previewTrigger).toHaveAttribute('aria-expanded', 'true')
    await button(map, '關閉頁面地圖').tap()
    await expect(previewTrigger).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
    expect(errors).toEqual([])
  })
})

test.describe('SDK 320 px 觸控', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('編輯地圖可用觸控返回，並恢復空選取與捲動位置', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
    await seed(page, chapters)
    await button(page, 'Mobile').tap()
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.select(null)
    })
    const before = await editorState(page)
    const editTrigger = button(page.locator('.sigil-sdk-layer-head'), 'Page map')
    await expect(editTrigger).toBeInViewport({ ratio: 1 })
    const entry = (await editTrigger.boundingBox())!
    expect(Math.min(entry.width, entry.height) + 0.001).toBeGreaterThanOrEqual(44)
    await editTrigger.tap()
    await expect(editTrigger).toHaveAttribute('aria-expanded', 'true')
    const map = page.getByRole('region', { name: 'Page map' })
    const range = map.getByRole('slider', { name: 'Scroll through page' })
    const back = button(map, 'Return to position before jump')
    const forward = button(map, 'Go to next map position')
    const scrollFrom = await position(page)
    if (info.project.name === 'chromium') {
      const destination = map.locator('.sigil-page-map-destination')
      const client = await page.context().newCDPSession(page)
      const track = (await range.boundingBox())!
      const y = track.y + track.height / 2
      try {
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: track.x + 8, y }],
        })
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: track.x + track.width * 0.75, y }],
        })
        await expect(destination).toBeVisible()
        expect(await position(page)).toBe(scrollFrom)
        await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
        await expect(destination).toBeHidden()
        await expect(back).toBeHidden()
        expect(await position(page)).toBe(scrollFrom)
      } finally {
        await client.detach()
      }
    }
    const sections = button(map, 'Search map sections')
    await sections.tap()
    const finder = page.getByRole('dialog', { name: 'Find section', exact: true })
    const search = finder.getByRole('searchbox', { name: 'Search headings or sections' })
    await expect(search).toBeFocused()
    await search.fill('Arrival')
    const result = finder.locator('[data-section-id="arrival"]')
    await expect(result).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('edit-map-search-320.png'),
        animations: 'disabled',
      })
    await result.tap()
    await expect(sections).toBeFocused()
    await expect.poll(async () => (await editorState(page)).selected).toBe('arrival')
    await expect(
      canvas(page).contentFrame().getByRole('heading', { name: 'Arrival' }),
    ).toBeInViewport()
    await expect(back).toBeInViewport({ ratio: 1 })
    const box = (await back.boundingBox())!
    expect(Math.min(box.width, box.height) + 0.001).toBeGreaterThanOrEqual(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('edit-map-return-320.png'),
        animations: 'disabled',
      })
    await back.tap()
    await expect(back).toBeHidden()
    await expect(range).toBeFocused()
    await expect.poll(() => position(page)).toBe(scrollFrom)
    expect(await editorState(page)).toEqual(before)
    await expect(forward).toBeInViewport({ ratio: 1 })
    const forwardBox = (await forward.boundingBox())!
    expect(Math.min(forwardBox.width, forwardBox.height) + 0.001).toBeGreaterThanOrEqual(44)
    await forward.tap()
    await expect.poll(async () => (await editorState(page)).selected).toBe('arrival')
    await expect(forward).toBeHidden()
    await back.tap()
    expect(await editorState(page)).toEqual(before)
    await canvas(page).evaluate(async (element: HTMLIFrameElement) => {
      const frame = element.contentWindow!
      await new Promise<void>((resolve) =>
        frame.requestAnimationFrame(() => frame.requestAnimationFrame(() => resolve())),
      )
      frame.document.querySelector('[data-sigil-id="arrival"]')!.scrollIntoView({ block: 'start' })
    })
    const locate = button(map, 'Locate section · Arrival')
    await expect(locate).toBeInViewport({ ratio: 1 })
    const locateBox = (await locate.boundingBox())!
    expect(Math.min(locateBox.width, locateBox.height) + 0.001).toBeGreaterThanOrEqual(44)
    await locate.tap()
    await expect.poll(async () => (await editorState(page)).selected).toBe('arrival')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await button(map, 'Close page map').tap()
    await expect(editTrigger).toHaveAttribute('aria-expanded', 'false')
    await expect(editTrigger).toBeFocused()
    expect(errors).toEqual([])
  })

  test('預覽地圖同步捲動、裝置章節、摺疊狀態與上一個位置', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
    await seed(page, chapters)
    const before = await editorState(page)
    await button(page, 'Preview').tap()
    await button(page, 'Preview tools').tap()
    const trigger = button(page, 'Page map')
    await expect(trigger).toHaveCount(1)
    await expect(button(page.locator('.sigil-sdk-layer-head'), 'Page map')).toBeHidden()
    await expect(trigger).toBeInViewport({ ratio: 1 })
    await trigger.tap()
    const map = page.getByRole('region', { name: 'Page map' })
    const range = map.getByRole('slider', { name: 'Scroll through page' })
    const sections = button(map, 'Search map sections')
    const close = button(map, 'Close page map')
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    for (const control of [range, sections, close]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = (await control.boundingBox())!
      expect(Math.min(box.width, box.height) + 0.001).toBeGreaterThanOrEqual(44)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

    const finder = page.getByRole('dialog', { name: 'Jump to section', exact: true })
    await sections.tap()
    await expect(finder.locator('[data-section-id="desktop"]')).toHaveCount(1)
    await button(finder, 'Close').tap()
    await expect(sections).toBeFocused()
    await button(page, 'Mobile').tap()
    await sections.tap()
    await expect(finder.locator('[data-section-id="desktop"]')).toHaveCount(0)
    const frame = canvas(page).contentFrame()
    const disclosure = frame.locator('details')
    await expect(disclosure).toHaveJSProperty('open', false)
    const scrollFrom = await position(page)
    await finder.getByRole('searchbox', { name: 'Search headings or sections' }).fill('packing')
    await finder.locator('[data-section-id="packing"]').tap()
    await expect(disclosure).toHaveJSProperty('open', true)
    await expect(frame.getByRole('heading', { name: 'Packing list' })).toBeInViewport()
    await expect(map.locator('.sigil-page-map-location')).toHaveText('Packing list')
    const previousChapter = map.getByRole('button', { name: /^Previous map section/ })
    const nextChapter = map.getByRole('button', { name: /^Next map section/ })
    for (const step of [previousChapter, nextChapter]) {
      await expect(step).toBeInViewport({ ratio: 1 })
      const box = (await step.boundingBox())!
      expect(Math.min(box.width, box.height) + 0.001).toBeGreaterThanOrEqual(44)
    }
    await expect(nextChapter).toHaveAccessibleName('Next map section · Arrival')
    await nextChapter.tap()
    await expect(frame.getByRole('heading', { name: 'Arrival' })).toBeInViewport()
    await expect(map.locator('.sigil-page-map-location')).toHaveText('Arrival')
    await expect(nextChapter).toBeDisabled()
    expect(await editorState(page)).toEqual(before)
    await expect(button(map, 'Return to position before jump')).toBeHidden()
    await expect(button(map, 'Go to next map position')).toBeHidden()

    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('page-map-320.png'), animations: 'disabled' })

    await button(page, 'Back to previous position').tap()
    await expect(disclosure).toHaveJSProperty('open', true)
    await expect(frame.getByRole('heading', { name: 'Packing list' })).toBeInViewport()
    await expect(map.locator('.sigil-page-map-location')).toHaveText('Packing list')
    await button(page, 'Back to previous position').tap()
    await expect(disclosure).toHaveJSProperty('open', false)
    await expect(canvas(page)).toBeFocused()
    await expect.poll(() => position(page)).toBe(scrollFrom)
    expect(await editorState(page)).toEqual(before)

    await canvas(page).evaluate((frame: HTMLIFrameElement) =>
      frame.contentWindow!.scrollTo(0, frame.contentDocument!.scrollingElement!.scrollHeight),
    )
    await expect(range).toHaveValue('100')
    await expect(map.locator('.sigil-page-map-location')).toHaveText('Arrival')
    await close.tap()
    await expect(map).toBeHidden()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(trigger).toBeFocused()
    expect(errors).toEqual([])
  })
})

test('page map can step between sections at the same scroll position near the end', async ({
  page,
}) => {
  await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await seed(page, [
    { ...heading('start', 'Workshop'), tagName: 'h1' },
    spacer('long-section'),
    heading('questions', 'Questions'),
    heading('resources', 'Resources'),
    heading('thanks', 'Thank you'),
  ])
  await button(page.locator('.sigil-sdk-layer-head'), 'Page map').press('Enter')
  const map = page.getByRole('region', { name: 'Page map' })
  const next = map.getByRole('button', { name: /^Next map section/ })
  const previous = map.getByRole('button', { name: /^Previous map section/ })
  const back = button(map, 'Return to position before jump')
  const forward = button(map, 'Go to next map position')
  const location = map.locator('.sigil-page-map-location')
  await expect(next).toHaveAccessibleName('Next map section · Questions')
  await next.press('Enter')
  await expect(location).toHaveText('Questions')
  await expect(map.getByRole('slider')).toHaveValue('100')
  const bottom = await position(page)
  expect(bottom).toBeGreaterThan(0)
  await next.press('Enter')
  await expect(location).toHaveText('Resources')
  expect(await position(page)).toBe(bottom)
  await next.press('Enter')
  await expect(location).toHaveText('Thank you')
  await expect(next).toBeDisabled()
  await expect(next).toBeFocused()
  expect(await position(page)).toBe(bottom)
  await back.press('Enter')
  await expect(location).toHaveText('Resources')
  expect(await position(page)).toBe(bottom)
  await forward.press('Enter')
  await expect(location).toHaveText('Thank you')
  await previous.press('Enter')
  await expect(location).toHaveText('Resources')
  await canvas(page).evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.scrollTo(0, 0))
  await expect(location).toHaveText('Workshop')
  await expect(next).toHaveAccessibleName('Next map section · Questions')
})

test('無標題長頁仍能定位，頁面縮短後停用滑桿', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await seed(page, [spacer('long-section')])
  await button(page, 'Preview').press('Enter')
  await button(page, 'Page map').press('Enter')

  const map = page.getByRole('region', { name: 'Page map' })
  const range = map.getByRole('slider')
  await expect(button(map, 'Search map sections')).toBeHidden()
  await range.fill('65')
  await expect.poll(() => position(page)).toBeGreaterThan(0)
  await expect(range).toHaveAttribute('aria-valuetext', '65%')
  await seed(page, [{ id: 'short-content', type: 'text', tagName: 'p', content: 'Short page' }])
  await expect(range).toBeDisabled()
  await expect(range).toHaveAttribute('aria-valuetext', 'Full page')
  expect(errors).toEqual([])
})
