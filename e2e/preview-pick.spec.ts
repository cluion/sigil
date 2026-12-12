import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { openCompactTextSearchOptions, prepareDemo } from './demo-fixture'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const content = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const pick = (page: Page) => button(page, '選取元件來編輯')
const candidate = (page: Page) => content(page).locator('[data-sigil-preview-candidate]')
const selected = (page: Page) => content(page).locator('[data-sigil-selected="1"]')

function previewTextHighlight(page: Page) {
  return content(page)
    .locator('html')
    .evaluate((html) => {
      const highlight = html.ownerDocument.defaultView?.CSS.highlights?.get(
        'sigil-preview-text-match',
      )
      return Array.from(highlight ?? [], (range) => ({
        text: range.toString(),
        id: range.startContainer.parentElement
          ?.closest('[data-sigil-id]')
          ?.getAttribute('data-sigil-id'),
      }))
    })
}

for (const width of [1440, 320]) {
  test.describe(`Studio 預覽跳轉紀錄 ${width}px`, () => {
    const touch = width === 320
    test.use({ viewport: { width, height: touch ? 740 : 900 }, hasTouch: touch })
    test('一次跳過兩個位置，前進與返回都能恢復原本的閱讀狀態', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const doc: SigilDoc = {
        version: 1,
        root: {
          id: 'history-page',
          type: 'section',
          children: [
            { id: 'title', type: 'text', tagName: 'h1', content: '版畫工坊' },
            {
              id: 'see-tools',
              type: 'text',
              tagName: 'a',
              attributes: { href: '#tools' },
              content: '前往器材清單',
            },
            {
              id: 'gap1',
              type: 'section',
              style: { 'min-height': '125vh' },
              responsiveStyles: { mobile: { 'min-height': '230vh' } },
            },
            {
              id: 'supplies',
              type: 'section',
              tagName: 'details',
              children: [
                { id: 'expand', type: 'text', tagName: 'summary', content: '器材資訊' },
                {
                  id: 'tools-title',
                  type: 'text',
                  tagName: 'h2',
                  attributes: { id: 'tools' },
                  content: '器材清單',
                },
                {
                  id: 'see-checkin',
                  type: 'text',
                  tagName: 'a',
                  attributes: { href: '#checkin' },
                  content: '前往報到說明',
                },
              ],
            },
            { id: 'gap2', type: 'section', style: { 'min-height': '135vh' } },
            {
              id: 'arrival-title',
              type: 'text',
              tagName: 'h2',
              attributes: { id: 'checkin' },
              content: '報到說明',
            },
            { id: 'gap3', type: 'section', style: { 'min-height': '125vh' } },
          ],
        },
      }
      await page.addInitScript(
        (draft) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft)),
        doc,
      )
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/activity/')
      await use(button(page, '預覽'))
      const chapter = button(page, '跳至章節')
      const panel = page.getByRole('dialog', { name: '跳至章節', exact: true })
      const history = panel.locator('.sigil-preview-sections-history')
      const expand = history.locator('summary')
      const supplies = content(page).locator('details')
      const tools = content(page).getByRole('link', { name: '前往器材清單' })
      const checkin = content(page).getByRole('link', { name: '前往報到說明' })
      const arrival = content(page).getByRole('heading', { name: '報到說明' })
      const position = () => arrival.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
      await use(chapter)
      await expect(history).toBeHidden()
      await use(panel.getByRole('button', { name: '關閉' }))
      await expect(chapter).toBeFocused()
      await expect(supplies).toHaveJSProperty('open', false)
      const before = await position()
      await use(tools)
      await expect(supplies).toHaveJSProperty('open', true)
      await use(checkin)
      await expect(arrival).toBeInViewport()
      await expect(arrival).toBeFocused()
      const after = await position()
      expect(after).toBeGreaterThan(before)

      // Firefox may drop emulated taps in the host after a touch jump inside the iframe.
      const useHistory = (control: Locator) =>
        touch && info.project.name === 'firefox' ? control.press('Enter') : use(control)
      await useHistory(chapter)
      await useHistory(expand)
      await expect(history.getByRole('button', { name: /^前往報到說明/ })).toBeVisible()
      const first = history.getByRole('button', { name: /^前往器材清單/ })
      const hit = (await first.boundingBox())!
      if (touch) expect(hit.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium') {
        await info.attach(`preview-jump-history-${width}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await useHistory(first)
      await expect(panel).toBeHidden()
      await expect(tools).toBeFocused()
      await expect(supplies).toHaveJSProperty('open', false)
      await expect.poll(position).toBe(before)
      await expect(button(page, '返回預覽上一處')).toBeDisabled()

      await useHistory(chapter)
      await useHistory(expand)
      await useHistory(history.getByRole('button', { name: /^報到說明/ }))
      await expect(panel).toBeHidden()
      await expect(arrival).toBeFocused()
      await expect(supplies).toHaveJSProperty('open', true)
      await expect.poll(position).toBe(after)
      await expect(button(page, '前往預覽下一處')).toBeDisabled()

      const viewport = page.locator('.sigil-viewport-width-trigger')
      const back = button(page, '返回預覽上一處')
      const forward = button(page, '前往預覽下一處')
      const gapHeight = () =>
        content(page)
          .locator('[data-sigil-id="gap1"]')
          .evaluate((element) => element.getBoundingClientRect().height)
      const originalHeight = await gapHeight()
      const finalWidth = touch ? 540 : 460
      for (const px of [420, finalWidth]) {
        await useHistory(viewport)
        const viewportDialog = page.getByRole('dialog', { name: '畫布寬度', exact: true })
        const input = viewportDialog.getByRole('spinbutton', { name: '寬度（px）', exact: true })
        await input.fill(String(px))
        await input.press('Enter')
        await expect(viewport).toHaveText(px + ' px')
        await expect(back).toBeEnabled()
      }
      await expect.poll(gapHeight).not.toBe(originalHeight)
      await expect(arrival).toBeInViewport()
      await useHistory(back)
      await expect(checkin).toBeInViewport()
      await expect(supplies).toHaveJSProperty('open', true)
      await useHistory(back)
      await expect(tools).toBeInViewport()
      await expect(supplies).toHaveJSProperty('open', false)
      await expect(back).toBeDisabled()
      await useHistory(forward)
      await expect(checkin).toBeInViewport()
      await expect(supplies).toHaveJSProperty('open', true)
      await useHistory(forward)
      await expect(arrival).toBeInViewport()
      await expect(forward).toBeDisabled()
      await expect(viewport).toHaveText(`${finalWidth} px`)
      await useHistory(chapter)
      await useHistory(expand)
      await expect(history.getByRole('button', { name: /^前往報到說明/ })).toBeVisible()
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath(`preview-history-reflow-${width}.png`),
          animations: 'disabled',
        })
      expect(errors).toEqual([])
    })
  })
}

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
  const commandEntry = button(page, '搜尋指令')
  const previous = '上一個標題'
  const next = '下一個標題'
  async function searchCommand(name: string) {
    await commandEntry.press('Enter')
    await query.fill(name)
    return palette.getByRole('option', { name, exact: true })
  }
  async function step(name: string) {
    await expect(await searchCommand(name)).toBeVisible()
    await query.press('Enter')
    await expect(palette).toBeHidden()
  }
  await expect(await searchCommand(previous)).toBeVisible()
  await commandEntry.evaluate((trigger) => {
    const frame = trigger.ownerDocument.querySelector<HTMLIFrameElement>('.sigil-canvas-iframe')!
    const opening = frame.contentDocument!.querySelector('[data-sigil-id="opening"]')!
    const focusNextAction = new MutationObserver(() => {
      if (opening.getAttribute('data-sigil-selected') !== '1') return
      focusNextAction.disconnect()
      trigger.focus({ preventScroll: true })
    })
    focusNextAction.observe(opening, { attributes: true, attributeFilter: ['data-sigil-selected'] })
  })
  await query.press('Enter')
  await expect(palette).toBeHidden()
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'opening')
  await content(page)
    .locator('[data-sigil-id="opening"]')
    .evaluate((heading) => {
      const frame = heading.ownerDocument.defaultView!
      return new Promise<void>((resolve) =>
        frame.requestAnimationFrame(() => frame.requestAnimationFrame(() => resolve())),
      )
    })
  await expect(commandEntry).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(query).toBeFocused()
  await query.fill(previous)
  await expect(palette.getByRole('option', { name: previous, exact: true })).toHaveCount(0)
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

for (const touch of [false, true]) {
  test.describe(touch ? '320 px heading levels' : 'Desktop heading levels', () => {
    test.use({
      viewport: touch ? { width: 320, height: 760 } : { width: 1360, height: 850 },
      hasTouch: touch,
    })

    test('filters preview headings and keeps the level through device changes and editing', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections' + (touch ? '' : '&theme=light'))
      const baseline = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            { id: 'title', type: 'text', tagName: 'h1', content: 'Workshop guide' },
            { id: 'intro', type: 'text', tagName: 'h2', content: 'Overview' },
            { id: 'detail', type: 'text', tagName: 'h3', content: 'Workshop details' },
            {
              id: 'desktop-only',
              type: 'text',
              tagName: 'h2',
              content: 'Desktop notes',
              hiddenOn: ['mobile'],
            },
            {
              id: 'mobile-only',
              type: 'text',
              tagName: 'h2',
              content: 'Mobile notes',
              hiddenOn: ['desktop'],
            },
            {
              id: 'signup',
              type: 'section',
              name: 'Signup',
              attributes: { id: 'signup' },
              children: [{ id: 'signup-copy', type: 'text', content: 'Sign up' }],
            },
            { id: 'next', type: 'text', tagName: 'h2', content: 'Next steps' },
          ],
        })
        return engine.toJSON()
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page, 'Desktop'))
      await use(button(page, 'Preview'))
      await use(button(page, 'Jump to section'))
      const finder = page.getByRole('dialog', { name: 'Jump to section', exact: true })
      const level = finder.getByRole('combobox', { name: 'Heading level' })
      const results = finder.locator('ol button[data-section-id]')
      const heading = (name: string) => content(page).getByRole('heading', { name, exact: true })
      await expect(level).toHaveValue('all')
      await expect(results).toHaveCount(5)
      await level.selectOption('primary')
      await expect(results).toHaveCount(4)
      await expect(finder.locator('[data-section-id="detail"]')).toHaveCount(0)
      await level.selectOption('6')
      await expect(
        finder.getByRole('status').filter({ hasText: 'No matching headings.' }),
      ).toBeVisible()
      await level.selectOption('2')
      await expect(results).toHaveCount(3)
      const query = finder.getByRole('searchbox')
      await query.fill('#signup')
      await expect(level).toBeHidden()
      await expect(finder.locator('[data-section-id="signup"]')).toBeVisible()
      await query.fill('')
      await expect(level).toHaveValue('2')
      if (touch && info.project.name === 'chromium') {
        await expect(level).toHaveCSS('min-height', '44px')
        await page.screenshot({
          path: info.outputPath('preview-heading-level-320.png'),
          animations: 'disabled',
        })
      }
      await use(finder.locator('[data-section-id="intro"]'))
      await expect(heading('Overview')).toBeInViewport()
      const nav = page.getByRole('group', { name: 'Preview heading navigation' })
      await expect(nav.getByRole('status')).toHaveText(/Overview.*Heading 1 of 3/)
      await expect(nav.locator('.sigil-preview-search-count')).toHaveText('H2 · 1 / 3')
      await use(nav.getByRole('button', { name: 'Next heading', exact: true }))
      await expect(nav.getByRole('status')).toHaveText(/Desktop notes.*Heading 2 of 3/)
      await use(button(page, 'Mobile'))
      await expect(heading('Desktop notes')).toBeHidden()
      await expect(nav.getByRole('status')).toHaveText(/Mobile notes.*Heading 2 of 3/)

      await use(nav.getByRole('button', { name: /^Open heading list/ }))
      await expect(level).toHaveValue('2')
      await expect(results).toHaveCount(3)
      await use(finder.getByRole('button', { name: /^Edit heading .*Mobile notes/ }))
      await expect(selected(page)).toHaveAttribute('data-sigil-id', 'mobile-only')
      await use(button(page, 'Return to preview search'))
      await expect(level).toHaveValue('2')
      await expect(results).toHaveCount(3)
      await expect(finder.locator('[data-section-id="detail"]')).toHaveCount(0)
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
      ).toEqual(baseline)
      expect(errors).toEqual([])
    })
  })
}

test('Studio 預覽標題導覽支援鍵盤、裝置切換與回到清單', async ({ page }, info) => {
  await page.setViewportSize({ width: 1360, height: 850 })
  const errors = await prepareDemo(page)
  const draft: SigilDoc = {
    version: 1,
    root: {
      id: 'heading-navigation-page',
      type: 'section',
      children: ['課程簡介', '桌面補充資料', '報到方式'].map((title, index) => ({
        id: 'chapter-' + index,
        type: 'section',
        style: { 'min-height': '95vh' },
        children: [
          {
            id: 'heading-' + index,
            type: 'text',
            tagName: index === 0 ? 'h1' : 'h2',
            content: title,
            ...(index === 1 && { hiddenOn: ['mobile'] }),
          },
        ],
      })),
    },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    draft,
  )
  await page.goto('/activity/')
  await button(page, '預覽').press('Enter')
  const jump = button(page, '跳至章節')
  const finder = page.getByRole('dialog', { name: '跳至章節', exact: true })
  const nav = page.getByRole('group', { name: '預覽標題導覽' })
  const first = content(page).getByRole('heading', { name: '課程簡介', exact: true })
  const desktop = content(page).getByRole('heading', { name: '桌面補充資料', exact: true })
  const last = content(page).getByRole('heading', { name: '報到方式', exact: true })
  await expect(nav).toBeHidden()
  await jump.press('Enter')
  const level = finder.getByRole('combobox', { name: '標題層級' })
  await level.selectOption('2')
  await expect(finder.locator('button[data-section-id]')).toHaveCount(2)
  await level.selectOption('all')
  await finder.getByRole('button', { name: /^H2 桌面補充資料/ }).press('Enter')
  await expect(desktop).toBeFocused()
  await expect(nav.getByRole('status')).toHaveText(/桌面補充資料.*第 2 個標題，共 3 個/)
  await desktop.press('Alt+ArrowDown')
  await expect(last).toBeFocused()
  await expect(nav.getByRole('button', { name: '下一個標題' })).toHaveAttribute(
    'aria-disabled',
    'true',
  )
  if (info.project.name === 'chromium')
    await info.attach('preview-heading-navigation-desktop', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await button(page, '手機').press('Enter')
  await expect(desktop).toBeHidden()
  await expect(last).toBeInViewport()
  await expect(nav.getByRole('status')).toHaveText(/報到方式.*第 2 個標題，共 2 個/)
  await nav.getByRole('button', { name: '上一個標題' }).press('Enter')
  await expect(first).toBeInViewport()
  await expect(nav.getByRole('status')).toHaveText(/課程簡介.*第 1 個標題，共 2 個/)
  const reopen = nav.getByRole('button', { name: /開啟標題清單.*課程簡介/ })
  await reopen.press('Enter')
  await expect(finder.locator('button[aria-current="location"]')).toHaveAccessibleName(/課程簡介/)
  await finder.getByRole('button', { name: '關閉', exact: true }).press('Enter')
  await expect(reopen).toBeFocused()
  await nav.getByRole('button', { name: '收起標題導覽' }).press('Enter')
  await expect(nav).toBeHidden()
  await expect(jump).toBeFocused()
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

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 320 px 觸控' : 'SDK 桌面鍵盤', () => {
    test.use({
      hasTouch: studio,
      viewport: { width: studio ? 320 : 1360, height: studio ? 740 : 850 },
    })
    test(`預覽精準搜尋帶入批次取代並返回原閱讀位置（${studio ? 'Studio 觸控' : 'SDK 鍵盤'}）`, async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const draft: SigilDoc = {
        version: 1,
        root: {
          id: 'pass-page',
          type: 'section',
          children: [
            {
              id: 'pass-first',
              type: 'text',
              tagName: 'p',
              content: 'Desk pass for arrival. desk pass for visitors. Desk passport.',
            },
            { id: 'pass-spacer', type: 'section', style: { 'min-height': '140vh' } },
            {
              id: 'pass-last',
              type: 'text',
              tagName: 'p',
              content: 'Desk pass for departure',
            },
            { id: 'pass-tail', type: 'section', style: { 'min-height': '140vh' } },
          ],
        },
      }
      if (studio) {
        await page.addInitScript((doc) => {
          localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
        }, draft)
        await page.goto('/activity/')
      } else {
        await page.goto('/fixtures/viewport-sdk.html?sections')
        await page.evaluate((children) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children })
        }, draft.root.children!)
      }

      const act = (control: Locator) => (studio ? control.tap() : control.press('Enter'))
      const word = (zh: string, en: string) => (studio ? zh : en)
      const toggle = button(page, word('預覽', 'Preview'))
      const search = button(page, word('搜尋頁面文字', 'Search page text'))
      const preview = page.getByRole('dialog', { name: word('在預覽中搜尋', 'Find in preview') })
      const query = preview.getByRole('searchbox')
      const matchCase = preview.getByRole('button', { name: word('區分大小寫', 'Match case') })
      const wholeWords = preview.getByRole('button', { name: word('整詞比對', 'Whole words') })
      const results = preview.locator('button[data-section-id]')
      const replaceLabel = word('尋找與取代', 'Find and replace')
      const transfer = preview.getByRole('button', { name: replaceLabel, exact: true })
      const find = page.getByRole('dialog', { name: replaceLabel, exact: true })
      const first = content(page).locator('[data-sigil-id="pass-first"]')
      const last = content(page).locator('[data-sigil-id="pass-last"]')

      await act(toggle)
      const viewport = page.locator('.sigil-viewport-width-trigger')
      const px = studio ? '260' : '740'
      await act(viewport)
      const customWidth = page.getByRole('dialog', { name: word('畫布寬度', 'Canvas width') })
      const widthField = customWidth.getByRole('spinbutton', {
        name: word('寬度（px）', 'Width (px)'),
      })
      await widthField.fill(px)
      await widthField.press('Enter')
      await expect(viewport).toHaveText(px + ' px')
      await act(search)
      await expect(transfer).toBeHidden()
      await query.fill('Desk pass')
      await expect(results).toHaveCount(4)
      await act(wholeWords)
      await expect(wholeWords).toHaveAttribute('aria-pressed', 'true')
      await expect(results).toHaveCount(3)
      await act(matchCase)
      await expect(matchCase).toHaveAttribute('aria-pressed', 'true')
      await expect(results.locator('mark')).toHaveText(['Desk pass', 'Desk pass'])
      await act(wholeWords)
      await expect(results).toHaveCount(3)
      await act(wholeWords)
      await expect(results).toHaveCount(2)
      if (studio) expect((await wholeWords.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await preview.screenshot({
          path: info.outputPath(
            studio ? 'preview-matching-320.png' : 'preview-matching-desktop.png',
          ),
          animations: 'disabled',
        })
      await act(preview.locator('button[data-section-id="pass-last"]'))
      await expect(last).toBeFocused()
      await expect
        .poll(() => previewTextHighlight(page))
        .toEqual([{ id: 'pass-last', text: 'Desk pass' }])
      await last.evaluate((el) => {
        el.ownerDocument.defaultView?.scrollBy(0, el.getBoundingClientRect().top - 120)
      })
      await expect(last).toBeInViewport()
      const scroll = () => last.evaluate((el) => el.ownerDocument.scrollingElement?.scrollTop ?? 0)
      await expect.poll(scroll).toBeGreaterThan(300)
      const previousScroll = await scroll()

      await act(search)
      await expect(query).toHaveValue('Desk pass')
      await expect(matchCase).toHaveAttribute('aria-pressed', 'true')
      await expect(wholeWords).toHaveAttribute('aria-pressed', 'true')
      await act(transfer)
      await expect(preview).toBeHidden()
      await expect(
        find.getByRole('searchbox', { name: word('尋找文字', 'Find text') }),
      ).toHaveValue('Desk pass')
      await openCompactTextSearchOptions(find)
      await expect(
        find.getByRole('checkbox', { name: word('區分大小寫', 'Match case') }),
      ).toBeChecked()
      await expect(
        find.getByRole('checkbox', { name: word('整詞比對', 'Whole words') }),
      ).toBeChecked()
      await expect(find.getByRole('listbox').getByRole('option')).toHaveCount(2)
      await find.getByRole('textbox', { name: word('取代為', 'Replace with') }).fill('Entry ticket')
      await act(find.getByRole('button', { name: word('全部取代', 'Replace all'), exact: true }))
      await expect(first).toHaveText(
        'Desk pass for arrival. desk pass for visitors. Desk passport.',
      )
      await act(find.getByRole('button', { name: word('確認取代 2 處', 'Confirm 2 replacements') }))
      await expect(first).toHaveText(
        'Entry ticket for arrival. desk pass for visitors. Desk passport.',
      )
      await expect(last).toHaveText('Entry ticket for departure')
      await page.keyboard.press('Escape')
      await expect(find).toBeHidden()
      await act(button(page, word('返回預覽搜尋', 'Return to preview search')))
      await expect(query).toHaveValue('Desk pass')
      await expect(matchCase).toHaveAttribute('aria-pressed', 'true')
      await expect(wholeWords).toHaveAttribute('aria-pressed', 'true')
      await expect(preview.getByRole('status')).toHaveText(
        word('找不到符合的頁面文字。', 'No matching page text.'),
      )
      await expect(transfer).toBeVisible()
      await act(preview.getByRole('button', { name: word('關閉', 'Close'), exact: true }))
      await expect(
        page.getByRole('group', { name: word('頁面文字搜尋結果', 'Page text search results') }),
      ).toContainText(word('無結果', 'No matches'))
      await expect(last).toBeInViewport()
      await expect.poll(async () => Math.abs((await scroll()) - previousScroll)).toBeLessThan(32)
      await expect(viewport).toHaveText(px + ' px')

      await act(search)
      await act(transfer)
      await expect(find).toBeVisible()
      await expect(find.getByRole('listbox').getByRole('option')).toHaveCount(0)
      await openCompactTextSearchOptions(find)
      await find
        .getByRole('combobox', { name: word('搜尋裝置', 'Search device') })
        .selectOption('all')
      await page.keyboard.press('Escape')
      await expect(find).toBeHidden()
      await act(button(page, word('返回預覽搜尋', 'Return to preview search')))
      await expect(query).toHaveValue('Desk pass')
      expect(errors).toEqual([])
    })
  })

  test(`${studio ? 'Studio' : 'SDK'} opens preview text search from its keyboard shortcut`, async ({
    page,
  }) => {
    const errors = await prepareDemo(page)
    const draft: SigilDoc = {
      version: 1,
      root: {
        id: 'search-shortcut',
        type: 'section',
        children: [
          {
            id: 'reading-link',
            type: 'text',
            tagName: 'a',
            content: 'Workshop guide',
            attributes: { href: '#workshop-notes' },
          },
          {
            id: 'workshop-notes',
            type: 'text',
            tagName: 'p',
            content: 'Collect the printed guide after sunset.',
            attributes: { id: 'workshop-notes' },
          },
        ],
      },
    }
    if (studio) {
      await page.addInitScript((value) => {
        localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(value))
      }, draft)
      await page.goto('/activity/')
    } else {
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate((children) => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        editor.engine.update(editor.engine.getTree().id, { children })
      }, draft.root.children!)
    }

    const shortcut = 'ControlOrMeta+Shift+F'
    const toggle = button(page, studio ? '預覽' : 'Preview')
    const backToEdit = button(page, studio ? '編輯' : 'Back to editing')
    const editSearch = page.getByRole('dialog', {
      name: studio ? '尋找與取代' : 'Find and replace',
    })
    await toggle.press(shortcut)
    await expect(editSearch).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(editSearch).toBeHidden()
    await toggle.press('Enter')

    const finder = page.getByRole('dialog', {
      name: studio ? '在預覽中搜尋' : 'Find in preview',
      exact: true,
    })
    const searchName = studio ? '搜尋頁面文字' : 'Search page text'
    const query = finder.getByRole('searchbox', { name: searchName })
    const searchButton = button(page, searchName)
    const frame = page.locator('.sigil-canvas-iframe')
    const link = content(page).getByRole('link', { name: 'Workshop guide' })
    await link.evaluate((element) => {
      const field = element.ownerDocument.createElement('input')
      field.setAttribute('aria-label', 'Email address')
      element.after(field)
    })
    const field = content(page).getByRole('textbox', { name: 'Email address' })
    await expect(searchButton).toHaveAttribute('aria-keyshortcuts', 'Control+Shift+F Meta+Shift+F')
    await field.press(shortcut)
    await expect(finder).toBeHidden()
    await expect(field).toBeFocused()

    await link.press(shortcut)
    await expect(query).toBeFocused()
    await expect(
      finder.getByRole('button', { name: studio ? '頁面文字' : 'Page text' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await query.fill('after sunset')
    await expect(finder.locator('[data-section-id="workshop-notes"] mark')).toHaveText([
      'after',
      'sunset',
    ])
    await query.press('Escape')
    await expect(finder).toBeHidden()
    await expect(frame).toBeFocused()
    await expect(link).toBeFocused()

    await backToEdit.press(shortcut)
    await expect(query).toBeFocused()
    await expect(query).toHaveValue('after sunset')
    await query.press('Escape')
    await expect(backToEdit).toBeFocused()

    await link.press(shortcut)
    await query.press('Enter')
    await expect(finder).toBeHidden()
    await expect(content(page).locator('#workshop-notes')).toBeFocused()
    expect(errors).toEqual([])
  })
}

test('SDK searches visible page text, opens a disclosure and restores the reading position', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: 'Workshop' },
        { id: 'space', type: 'section', style: { 'min-height': '150vh' } },
        {
          id: 'details',
          type: 'section',
          tagName: 'details',
          children: [
            { id: 'summary', type: 'text', tagName: 'summary', content: 'Pick-up details' },
            {
              id: 'notes',
              type: 'text',
              tagName: 'p',
              content: 'Print collection: ',
              children: [
                { id: 'time', type: 'text', tagName: 'strong', content: 'after sunset' },
                {
                  id: 'concealed',
                  type: 'text',
                  tagName: 'span',
                  content: ' internal reference',
                  style: { display: 'none' },
                },
              ],
            },
          ],
        },
        {
          id: 'collection-link',
          type: 'text',
          tagName: 'a',
          content: 'Collection map',
          attributes: { href: '#notes' },
          locked: true,
        },
        {
          id: 'collection-button',
          type: 'button',
          content: 'Collection times',
        },
        {
          id: 'desktop-note',
          type: 'text',
          tagName: 'p',
          content: 'Collection for desktop',
          hiddenOn: ['mobile'],
        },
        {
          id: 'concealed-branch',
          type: 'section',
          attributes: { 'aria-hidden': 'true' },
          children: [
            { id: 'concealed-notes', type: 'text', tagName: 'p', content: 'Collection for staff' },
          ],
        },
      ],
    })
  })
  await button(page, 'Mobile').press('Enter')
  await button(page, 'Preview').press('Enter')
  const title = content(page).getByRole('heading', { name: 'Workshop' })
  const scroll = () => title.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  const origin = await scroll()
  const jump = button(page, 'Jump to section')
  await jump.press('Enter')
  const finder = page.getByRole('dialog', { name: 'Jump to section' })
  await finder.getByRole('searchbox', { name: 'Search headings or sections' }).fill('collection')
  await expect(finder.getByRole('listitem')).toHaveCount(0)
  const scope = finder.getByRole('button', { name: 'Page text', exact: true })
  expect((await scope.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await scope.press('Enter')
  await expect(scope).toHaveAttribute('aria-pressed', 'true')
  const query = finder.getByRole('searchbox', { name: 'Search page text' })
  await expect(query).toBeFocused()
  await expect(query).toHaveValue('collection')
  await expect(finder.getByRole('status')).toHaveText('3 text results')
  await expect(finder.getByRole('button', { name: /Edit text.*Collection map/ })).toHaveCount(0)
  await expect(finder.getByRole('button', { name: /Edit text.*Collection times/ })).toBeVisible()
  await expect(finder.locator('[data-section-id="notes"]')).toHaveText(
    'Print collection: after sunset',
  )
  await expect(finder.locator('[data-section-id="notes"] mark')).toHaveText('collection')
  expect(await finder.evaluate((dialog) => dialog.scrollWidth)).toBeLessThanOrEqual(320)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('preview-page-text-320.png') })
  await query.fill('after sunset')
  await query.press('ArrowDown')
  await expect(finder.locator('[data-section-id="notes"]')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(finder).toBeHidden()
  const notes = content(page).locator('[data-sigil-id="notes"]')
  const disclosure = content(page).locator('details')
  await expect(disclosure).toHaveJSProperty('open', true)
  await expect(notes).toBeInViewport()
  await expect(notes).toBeFocused()
  await page.getByRole('button', { name: 'Back to previous position', exact: true }).press('Enter')
  await expect(disclosure).toHaveJSProperty('open', false)
  await expect.poll(scroll).toBe(origin)
  const textFinder = page.getByRole('dialog', { name: 'Find in preview', exact: true })
  await button(page, 'Search page text').press('Enter')
  await expect(textFinder.getByRole('searchbox', { name: 'Search page text' })).toHaveValue(
    'after sunset',
  )
  await textFinder.getByRole('button', { name: 'Close' }).press('Enter')
  await jump.press('Enter')
  await expect(finder.getByRole('searchbox', { name: 'Search headings or sections' })).toHaveValue(
    'after sunset',
  )
  await expect(finder.getByRole('listitem')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('preview text excerpts jump to the matching line inside a scrolling paragraph', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: 'Workshop' },
        { id: 'space', type: 'section', style: { 'min-height': '140vh' } },
        {
          id: 'schedule',
          type: 'text',
          tagName: 'p',
          style: { height: '132px', 'overflow-y': 'auto', 'line-height': '24px' },
          content: 'Read the introductory notes before the workshop. '.repeat(90),
          children: [
            { id: 'match', type: 'text', tagName: 'strong', content: 'ﬁnal Ｋ２' },
            {
              id: 'next-line',
              type: 'text',
              tagName: 'span',
              content: ' Bring your printed pass to the gate.',
            },
          ],
        },
      ],
    })
  })
  await button(page, 'Mobile').press('Enter')
  await button(page, 'Preview').press('Enter')
  const paragraph = content(page).locator('[data-sigil-id="schedule"]')
  const target = paragraph.locator('strong')
  const scrollPosition = () =>
    paragraph.evaluate((el) => {
      const view = el.ownerDocument.defaultView!
      return [view.scrollY, el.scrollTop, view.frameElement!.parentElement!.scrollLeft]
    })
  const before = await scrollPosition()
  await button(page, 'Jump to section').press('Enter')
  const finder = page.getByRole('dialog', { name: 'Jump to section' })
  await finder.getByRole('button', { name: 'Page text', exact: true }).press('Enter')
  const query = finder.getByRole('searchbox', { name: 'Search page text' })
  await query.fill('FINAL k2')
  await expect(finder.getByRole('status')).toHaveText('1 text result')
  const result = finder.locator('button[data-section-id="schedule"]')
  await expect(result.locator('mark')).toHaveText(['ﬁnal', 'Ｋ２'])
  await expect(result).toHaveText('…workshop. ﬁnal Ｋ２ Bring your printed pass to the gate.')
  await expect(result).toBeInViewport({ ratio: 1 })
  await expect(finder.locator('[data-edit-section-id="schedule"]')).toHaveAccessibleName(
    /^Edit text “….{0,84}ﬁnal Ｋ２.*”$/,
  )
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('preview-text-match-320.png') })
  await query.press('Enter')
  await expect(finder).toBeHidden()
  await expect(paragraph).toBeFocused()
  await expect
    .poll(() =>
      target.evaluate((el) => {
        const textPort = el.parentElement!.getBoundingClientRect()
        const match = el.getBoundingClientRect()
        const frame = el.ownerDocument.defaultView!.frameElement!
        const viewport = frame.parentElement!
        const frameLeft = frame.getBoundingClientRect().left + frame.clientLeft
        const viewportLeft = viewport.getBoundingClientRect().left + viewport.clientLeft
        return (
          match.top >= Math.max(0, textPort.top) &&
          match.bottom <=
            Math.min(textPort.bottom, el.ownerDocument.documentElement.clientHeight) &&
          frameLeft + match.left >= viewportLeft - 1 &&
          frameLeft + match.right <= viewportLeft + viewport.clientWidth + 1
        )
      }),
    )
    .toBe(true)
  const after = await scrollPosition()
  expect(after[1]).toBeGreaterThan(before[1]!)
  const highlight = [{ id: 'match', text: 'ﬁnal Ｋ２' }]
  await expect.poll(() => previewTextHighlight(page)).toEqual(highlight)
  await expect(paragraph.locator('mark')).toHaveCount(0)
  const navigator = page.getByRole('group', { name: 'Page text search results' })
  await expect(navigator.getByRole('status')).toHaveText('Result 1 of 1')
  await expect(navigator.getByRole('button', { name: 'Next search result' })).toBeHidden()
  await info.attach('active-preview-text-highlight', {
    contentType: 'image/png',
    body: await page.screenshot({ animations: 'disabled' }),
  })
  await button(page, 'Back to previous position').press('Enter')
  await expect.poll(scrollPosition).toEqual(before)
  await expect.poll(() => previewTextHighlight(page)).toEqual([])
  await expect(navigator).toBeHidden()
  await button(page, 'Forward to next position').press('Enter')
  await expect.poll(scrollPosition).toEqual(after)
  await expect.poll(() => previewTextHighlight(page)).toEqual(highlight)
  await navigator.getByRole('button', { name: 'Close search results' }).press('Enter')
  await expect(navigator).toBeHidden()
  await expect.poll(() => previewTextHighlight(page)).toEqual([])
  expect(errors).toEqual([])
})

test('Studio 編輯預覽搜尋結果後以最新文字、原寬度與閱讀位置返回', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const draft: SigilDoc = {
    version: 1,
    root: {
      id: 'workshop',
      type: 'section',
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: '版畫工作坊' },
        { id: 'gap', type: 'section', style: { 'min-height': '140vh' } },
        {
          id: 'equipment',
          type: 'section',
          tagName: 'details',
          children: [
            { id: 'summary', type: 'text', tagName: 'summary', content: '查看器材' },
            { id: 'notes', type: 'text', tagName: 'p', content: '請攜帶圍裙與手套。' },
            { id: 'extra', type: 'text', tagName: 'p', content: '工作臺有備用手套。' },
            { id: 'end', type: 'section', style: { 'min-height': '125vh' } },
          ],
        },
      ],
    },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    draft,
  )
  await page.goto('/activity/')
  const width = page.locator('.sigil-viewport-width-trigger')
  await width.press('Enter')
  const field = page.getByRole('dialog', { name: '畫布寬度' }).getByRole('spinbutton')
  await field.fill('640')
  await field.press('Enter')
  await button(page, '預覽').press('Enter')
  await expect(width).toHaveText('640 px')
  const notes = content(page).locator('[data-sigil-id="notes"]')
  const details = content(page).locator('details')
  await details.locator('summary').click()
  await expect(details).toHaveJSProperty('open', true)
  await notes.evaluate((element) => {
    const view = element.ownerDocument.defaultView!
    view.scrollTo(0, view.scrollY + element.getBoundingClientRect().top - 120)
  })
  const readScroll = () => notes.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  const reading = await readScroll()
  expect(reading).toBeGreaterThan(0)
  await button(page, '跳至章節').press('Enter')
  const chapters = page.getByRole('dialog', { name: '跳至章節' })
  await chapters.getByRole('button', { name: /^H1 版畫工作坊/ }).press('Enter')
  const back = button(page, '返回預覽上一處')
  const forward = button(page, '前往預覽下一處')
  await back.press('Enter')
  await expect(forward).toBeEnabled()
  await expect.poll(readScroll).toBe(reading)
  const searchButton = button(page, '搜尋頁面文字')
  await searchButton.press('Enter')
  const finder = page.getByRole('dialog', { name: '在預覽中搜尋', exact: true })
  const query = finder.getByRole('searchbox', { name: '搜尋頁面文字' })
  await query.fill('手套')
  await expect(finder.locator('[data-section-id="notes"] mark')).toHaveText('手套')
  await query.press('ArrowDown')
  await page.keyboard.press('Tab')
  const edit = finder.getByRole('button', { name: '編輯文字「請攜帶圍裙與手套。」' })
  await expect(edit).toBeFocused()
  await edit.press('Enter')
  await expect(finder).toBeHidden()
  await expect(searchButton).toBeHidden()
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'notes')
  await expect(width).toHaveText('640 px')
  const returnToSearch = button(page, '返回預覽搜尋')
  await expect(returnToSearch).toBeInViewport({ ratio: 1 })
  await page.getByRole('textbox', { name: '內容', exact: true }).fill('請攜帶圍裙與毛巾。')
  await button(page, '手機').press('Enter')
  await returnToSearch.press('Enter')
  await expect(returnToSearch).toBeHidden()
  await expect(query).toBeFocused()
  await expect(query).toHaveValue('手套')
  await expect(finder.getByRole('status')).toHaveText('找到 1 處文字')
  await expect(finder.locator('[data-section-id="notes"]')).toHaveCount(0)
  await expect(finder.getByRole('button', { name: '在清單中定位' })).toHaveAccessibleDescription(
    /剛才編輯.*請攜帶圍裙與毛巾。/,
  )
  await expect(width).toHaveText('640 px')
  await expect(details).toHaveJSProperty('open', true)
  await query.press('Escape')
  await expect(searchButton).toBeFocused()
  await expect(notes).toHaveText('請攜帶圍裙與毛巾。')
  await expect(notes).toBeInViewport()
  await expect.poll(readScroll).toBe(reading)
  await expect(forward).toBeEnabled()
  await forward.press('Enter')
  await expect(content(page).getByRole('heading', { name: '版畫工作坊' })).toBeFocused()
  await back.press('Enter')
  await expect.poll(readScroll).toBe(reading)
  expect(errors).toEqual([])
})

test('preview lists each repeated phrase and restores the exact hit within one paragraph', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 620 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const separators = ' Advance through the workshop notes and safety information. '.repeat(48)
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'program',
          type: 'text',
          tagName: 'p',
          content: 'At arrival, collect the ',
          style: { height: '142px', 'overflow-y': 'auto', 'line-height': '24px' },
          children: [
            { id: 'arrival', type: 'text', tagName: 'strong', content: 'print  pass' },
            { id: 'break-1', type: 'text', content: separators + ' Midday: show the ' },
            { id: 'midday', type: 'text', tagName: 'strong', content: 'ＰＲＩＮＴ pass' },
            { id: 'break-2', type: 'text', content: separators + ' Closing: return the ' },
            {
              id: 'closing',
              type: 'text',
              tagName: 'strong',
              content: 'Print pass before leaving.',
            },
          ],
        },
      ],
    })
  })
  await button(page, 'Preview').press('Enter')
  const trigger = button(page, 'Search page text')
  await trigger.press('Enter')
  const finder = page.getByRole('dialog', { name: 'Find in preview' })
  const query = finder.getByRole('searchbox', { name: 'Search page text' })
  const hits = finder.locator('button[data-section-id="program"]')
  await query.fill('print pass')
  await expect(finder.getByRole('status')).toHaveText('3 text results')
  await expect(hits).toHaveCount(3)
  await expect(hits.nth(1)).toContainText('Match 2 in this text')
  await expect(hits.nth(1).locator('mark')).toHaveText('ＰＲＩＮＴ pass')
  await expect(hits.nth(2)).toContainText('Closing: return the')
  if (info.project.name === 'chromium')
    await info.attach('repeated-preview-text-results', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await hits.nth(1).press('Enter')

  const navigator = page.getByRole('group', { name: 'Page text search results' })
  const status = navigator.getByRole('status')
  const paragraph = content(page).locator('[data-sigil-id="program"]')
  await expect(paragraph).toBeFocused()
  await expect(status).toHaveText('Result 2 of 3')
  const highlight = () => previewTextHighlight(page)
  const middle = [{ id: 'midday', text: 'ＰＲＩＮＴ pass' }]
  const last = [{ id: 'closing', text: 'Print pass' }]
  await expect.poll(highlight).toEqual(middle)
  const scroll = () => paragraph.evaluate((el) => el.scrollTop)
  const middleScroll = await scroll()
  await page.keyboard.press('Alt+ArrowDown')
  await expect(status).toHaveText('Result 3 of 3')
  await expect.poll(highlight).toEqual(last)
  expect(await scroll()).toBeGreaterThan(middleScroll + 1000)

  await button(page, 'Back to previous position').press('Enter')
  await expect(status).toHaveText('Result 2 of 3')
  await expect.poll(highlight).toEqual(middle)
  await expect.poll(scroll).toBe(middleScroll)
  await button(page, 'Forward to next position').press('Enter')
  await expect(status).toHaveText('Result 3 of 3')
  await expect.poll(highlight).toEqual(last)

  await navigator.getByRole('button', { name: /Change search/ }).press('Enter')
  await expect(hits.nth(2)).toHaveAttribute('aria-current', 'location')
  await expect(finder.locator('button[aria-current="location"]')).toHaveCount(1)
  await finder.getByRole('button', { name: 'Show in list' }).press('Enter')
  await expect(hits.nth(2)).toBeFocused()
  await expect(query).toHaveValue('print pass')

  await finder.locator('button[data-edit-section-id="program"]').nth(1).press('Enter')
  await button(page, 'Return to preview search').press('Enter')
  await expect(hits.nth(1)).toHaveAttribute('aria-current', 'location')
  await expect(finder.locator('button[aria-current="location"]')).toHaveCount(1)
  await expect.poll(highlight).toEqual(last)

  await query.fill('closing arrival')
  await expect(finder.getByRole('status')).toHaveText('1 text result')
  await expect(hits).toHaveCount(1)
  await query.fill('print pass')
  await hits.nth(2).press('Enter')
  const exactEdit = navigator.getByRole('button', { name: 'Edit match', exact: true })
  await expect(exactEdit).toBeInViewport({ ratio: 1 })
  const bounds = (await exactEdit.boundingBox())!
  expect(Math.min(bounds.width, bounds.height) + 0.001).toBeGreaterThanOrEqual(44)
  if (info.project.name === 'chromium')
    await info.attach('preview-edit-match-action', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await exactEdit.press('Enter')
  const closing = content(page).locator('[data-sigil-id="closing"][role="textbox"]')
  await expect(closing).toBeFocused()
  await expect
    .poll(() => closing.evaluate((el) => el.ownerDocument.getSelection()?.toString()))
    .toBe('Print pass')
  if (info.project.name === 'chromium')
    await info.attach('preview-edit-selected-text', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await page.keyboard.insertText('Entry ticket')
  await expect(closing).toHaveText('Entry ticket before leaving.')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(closing).toHaveText('Print pass before leaving.')
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(closing).toHaveText('Entry ticket before leaving.')
  await page.keyboard.press('F2')
  await expect(query).toBeFocused()
  await expect(query).toHaveValue('print pass')
  await expect(finder.getByRole('status')).toHaveText('2 text results')
  await expect(content(page).locator('[data-sigil-id="closing"]')).toHaveText(
    'Entry ticket before leaving.',
  )
  expect(errors).toEqual([])
})

test('F2 edits selectable preview text and leaves a phrase crossing two text components in preview', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        { id: 'line', type: 'text', tagName: 'p', content: 'Bring the travel permit to the desk.' },
        {
          id: 'crossing',
          type: 'text',
          tagName: 'p',
          content: 'Bring the print',
          children: [{ id: 'suffix', type: 'text', tagName: 'strong', content: ' pass' }],
        },
      ],
    })
  })
  await button(page, 'Preview').press('Enter')
  const finder = page.getByRole('dialog', { name: 'Find in preview' })
  const query = finder.getByRole('searchbox', { name: 'Search page text' })
  const search = button(page, 'Search page text')
  await search.press('Enter')
  await query.fill('print pass')
  await query.press('Enter')
  await expect(content(page).locator('[data-sigil-id="crossing"]')).toBeFocused()
  await expect(button(page, 'Edit match')).toBeHidden()
  await page.keyboard.press('F2')
  await expect(button(page, 'Back to editing')).toBeVisible()

  await search.press('Enter')
  await query.fill('travel permit')
  await query.press('Enter')
  const line = content(page).locator('[data-sigil-id="line"]')
  await expect(line).toBeFocused()
  await page.keyboard.press('F2')
  await expect(line).toHaveAttribute('role', 'textbox')
  await expect
    .poll(() => line.evaluate((el) => el.ownerDocument.getSelection()?.toString()))
    .toBe('travel permit')
  await page.keyboard.press('Escape')
  await expect(line).not.toHaveAttribute('role', 'textbox')
  await expect(line).toHaveText('Bring the travel permit to the desk.')
  await expect(button(page, 'Return to preview search')).toBeVisible()
  expect(errors).toEqual([])
})

test('preview steps across all text search results and can reopen the current result', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: Array.from({ length: 26 }, (_, index) => ({
        id: 'result-' + (index + 1),
        type: 'text',
        tagName: 'p',
        content: 'Workshop session ' + (index + 1),
        style: { 'margin-block-end': '90vh' },
      })),
    })
  })
  await button(page, 'Mobile').press('Enter')
  await button(page, 'Preview').press('Enter')
  const searchButton = button(page, 'Search page text')
  await searchButton.press('Enter')
  const finder = page.getByRole('dialog', { name: 'Find in preview', exact: true })
  const query = finder.getByRole('searchbox', { name: 'Search page text' })
  await query.fill('Workshop session')
  await expect(finder.getByRole('listitem')).toHaveCount(24)
  await finder.getByRole('button', { name: 'Workshop session 24', exact: true }).press('Enter')
  await expect(finder).toBeHidden()
  const paragraph = (index: number) => content(page).locator(`[data-sigil-id="result-${index}"]`)
  await expect(paragraph(24)).toBeFocused()
  const navigator = page.getByRole('group', { name: 'Page text search results', exact: true })
  const status = navigator.getByRole('status')
  await expect(status).toHaveText('Result 24 of 26')
  const highlightAt = (index: number) => [{ id: `result-${index}`, text: 'Workshop session' }]
  await expect.poll(() => previewTextHighlight(page)).toEqual(highlightAt(24))
  await page.keyboard.press('Alt+ArrowDown')
  await expect(paragraph(25)).toBeFocused()
  await expect(paragraph(25)).toBeInViewport()
  await expect(status).toHaveText('Result 25 of 26')
  await expect.poll(() => previewTextHighlight(page)).toEqual(highlightAt(25))
  const next = navigator.getByRole('button', { name: 'Next search result' })
  const previous = navigator.getByRole('button', { name: 'Previous search result' })
  await expect(next).toBeInViewport({ ratio: 1 })
  const rect = (await next.boundingBox())!
  expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('preview-text-navigation-320.png') })
  await next.press('Enter')
  await expect(paragraph(26)).toBeInViewport()
  await expect(next).toHaveAttribute('aria-disabled', 'true')
  await expect(next).toBeFocused()
  await expect(status).toHaveText('Result 26 of 26')
  await expect.poll(() => previewTextHighlight(page)).toEqual(highlightAt(26))
  await next.press('Enter')
  await expect(status).toHaveText('Result 26 of 26')
  await button(page, 'Back to previous position').press('Enter')
  await expect(paragraph(25)).toBeInViewport()
  await expect(status).toHaveText('Result 25 of 26')
  await expect.poll(() => previewTextHighlight(page)).toEqual(highlightAt(25))

  const reopen = navigator.getByRole('button', { name: /Change search.*Workshop session/ })
  await reopen.press('Enter')
  await expect(query).toHaveValue('Workshop session')
  await expect(finder.locator('[data-section-id="result-25"]')).toHaveAttribute(
    'aria-current',
    'location',
  )
  await query.press('Escape')
  await expect(reopen).toBeFocused()
  const readScroll = () => paragraph(25).evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  const reading = await readScroll()
  await reopen.press('Enter')
  await finder.getByRole('button', { name: 'Edit text “Workshop session 25”' }).press('Enter')
  await expect(finder).toBeHidden()
  await expect.poll(() => previewTextHighlight(page)).toEqual([])
  const returnToSearch = button(page, 'Return to preview search')
  await expect(returnToSearch).toBeInViewport({ ratio: 1 })
  const toolbar = page.getByRole('toolbar', { name: 'Component actions' })
  await toolbar.getByRole('button', { name: 'Edit text', exact: true }).press('Enter')
  const surface = content(page).locator('[data-sigil-id="result-25"][role="textbox"]')
  await expect(surface).toBeFocused()
  await surface.fill('Workshop session 25 updated')
  await returnToSearch.press('Enter')
  await expect(query).toHaveValue('Workshop session')
  await expect(finder.locator('[data-section-id="result-25"]')).toHaveText(
    'Workshop session 25 updated',
  )
  await expect(finder.locator('[data-section-id="result-25"]')).toHaveAttribute(
    'aria-current',
    'location',
  )
  const rowMark = finder.locator('[data-section-id="result-25"] mark').first()
  const markBackground = await rowMark.evaluate((mark) => getComputedStyle(mark).backgroundColor)
  await expect(finder.locator('.sigil-preview-sections-current mark').first()).toHaveCSS(
    'background-color',
    markBackground,
  )
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('preview-edit-return-320.png') })
  await query.press('Escape')
  await expect(status).toHaveText('Result 25 of 26')
  await expect.poll(() => previewTextHighlight(page)).toEqual(highlightAt(25))
  await expect.poll(readScroll).toBe(reading)
  await previous.press('Enter')
  await expect(paragraph(24)).toBeInViewport()
  await expect(status).toHaveText('Result 24 of 26')
  await navigator.getByRole('button', { name: 'Close search results' }).press('Enter')
  await expect(navigator).toBeHidden()
  await expect.poll(() => previewTextHighlight(page)).toEqual([])
  await expect(searchButton).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

for (const width of [1440, 320]) {
  test.describe(`Studio 預覽搜尋接續 ${width}px`, () => {
    const touch = width === 320
    test.use({ viewport: { width, height: touch ? 740 : 900 }, hasTouch: touch })

    test('切換裝置與寬度後繼續逐筆搜尋', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const notes = '場地提供工具與紙材，請依工作人員的指示操作。'.repeat(85)
      const draft: SigilDoc = {
        version: 1,
        root: {
          id: 'print-study',
          type: 'section',
          children: [
            {
              id: 'program',
              type: 'text',
              tagName: 'p',
              hiddenOn: ['tablet'],
              style: { 'max-height': '140px', 'overflow-y': 'auto' },
              children: [
                {
                  id: 'morning',
                  type: 'text',
                  tagName: 'strong',
                  content: '銅版 上午場。 ',
                  hiddenOn: ['mobile'],
                },
                { id: 'setup-notes', type: 'text', tagName: 'span', content: notes },
                { id: 'afternoon', type: 'text', tagName: 'strong', content: '銅版 下午場。 ' },
                { id: 'finish-notes', type: 'text', tagName: 'span', content: notes },
                { id: 'closing', type: 'text', tagName: 'strong', content: '銅版 閉幕場。 ' },
              ],
            },
            {
              id: 'mobile-registration',
              type: 'text',
              tagName: 'p',
              content: '銅版 手機報名',
              hiddenOn: ['desktop', 'tablet'],
              style: { 'margin-top': '112vh' },
            },
          ],
        },
      }
      await page.addInitScript(
        (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
        draft,
      )
      await page.goto('/activity/')
      await button(page, '預覽').press('Enter')
      const viewport = page.locator('.sigil-viewport-width-trigger')
      async function setWidth(px: number) {
        if (touch) await viewport.tap()
        else await viewport.press('Enter')
        const input = page
          .getByRole('dialog', { name: '畫布寬度', exact: true })
          .getByRole('spinbutton')
        await input.fill(String(px))
        await input.press('Enter')
        await expect(viewport).toHaveText(px + ' px')
      }

      if (touch) await setWidth(1024)
      await button(page, '搜尋頁面文字').press('Enter')
      const finder = page.getByRole('dialog', { name: '在預覽中搜尋', exact: true })
      const query = finder.getByRole('searchbox', { name: '搜尋頁面文字' })
      await query.fill('銅版')
      const program = finder.locator('button[data-section-id="program"]')
      await expect(program).toHaveCount(3)
      await program.first().press('Enter')
      const navigator = page.getByRole('group', { name: '頁面文字搜尋結果' })
      const status = navigator.getByRole('status')
      const next = navigator.getByRole('button', { name: '下一筆搜尋結果' })
      const previous = navigator.getByRole('button', { name: '上一筆搜尋結果' })
      const back = button(page, '返回預覽上一處')
      const forward = button(page, '前往預覽下一處')
      const reopen = navigator.getByRole('button', { name: /^修改搜尋「銅版」/ })
      const registration = content(page).getByText('銅版 手機報名', { exact: true })
      const highlight = (id: string) =>
        expect.poll(() => previewTextHighlight(page)).toEqual([{ id, text: '銅版' }])
      await highlight('morning')
      await next.press('Enter')
      await expect(status).toHaveText('第 2 筆，共 3 筆')
      await highlight('afternoon')
      await next.press('Enter')
      await highlight('closing')

      if (touch) await setWidth(420)
      else await button(page, '手機').press('Enter')
      await expect(status).toHaveText('第 2 筆，共 3 筆')
      await highlight('closing')
      await back.press('Enter')
      await expect(status).toHaveText('第 1 筆，共 3 筆')
      await highlight('afternoon')
      await expect(content(page).getByText('銅版 下午場。')).toBeInViewport()
      await expect(previous).toBeDisabled()
      await back.press('Enter')
      await expect(navigator).toBeHidden()
      await expect.poll(() => previewTextHighlight(page)).toEqual([])
      await forward.press('Enter')
      await highlight('afternoon')
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, '跳至章節'))
      const chapters = page.getByRole('dialog', { name: '跳至章節', exact: true })
      const history = chapters.locator('.sigil-preview-sections-history')
      await activate(history.locator('summary'))
      await expect(history.getByRole('button', { name: /銅版 上午場/ })).toBeVisible()
      const closingVisit = history.getByRole('button', { name: /銅版 閉幕場/ })
      await expect(closingVisit).toBeVisible()
      if (touch) expect((await closingVisit.boundingBox())!.height).toBeLessThan(100)
      if (info.project.name === 'chromium') {
        await closingVisit.scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath(`preview-search-history-${width}.png`) })
      }
      await activate(closingVisit)
      await highlight('closing')
      await expect(content(page).getByText('銅版 閉幕場。')).toBeInViewport()
      await next.press('Enter')
      await expect(status).toHaveText('第 3 筆，共 3 筆')
      await expect(registration).toBeInViewport()
      await highlight('mobile-registration')

      if (touch) await setWidth(768)
      else await button(page, '平板').press('Enter')
      await expect(status).toHaveText('目前裝置沒有相符文字')
      await expect(next).toBeHidden()
      await expect(navigator.getByRole('button', { name: '編輯這處' })).toBeHidden()
      await expect.poll(() => previewTextHighlight(page)).toEqual([])
      if (info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath(`preview-search-empty-${width}.png`) })
      await reopen.press('Enter')
      await expect(query).toHaveValue('銅版')
      await query.press('Escape')
      await expect(reopen).toBeFocused()

      if (touch) await setWidth(420)
      else {
        const handle = page.getByRole('slider', { name: '調整預覽寬度', exact: true })
        await handle.hover()
        const start = await handle.boundingBox()
        expect(start).not.toBeNull()
        const x = start!.x + start!.width / 2
        const y = start!.y + start!.height / 2
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x - 174, y, { steps: 5 })
        await page.mouse.up()
        await expect(viewport).toHaveText('420 px')
      }
      await expect(status).toHaveText('第 3 筆，共 3 筆')
      await expect(registration).toBeInViewport()
      await highlight('mobile-registration')
      await setWidth(460)
      await expect(status).toHaveText('第 3 筆，共 3 筆')
      await highlight('mobile-registration')
      await setWidth(1024)
      await expect(status).toHaveText('第 3 筆，共 3 筆')
      await expect(registration).toBeHidden()
      await highlight('closing')
      if (info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath(`preview-search-reflow-${width}.png`) })
      await previous.press('Enter')
      await highlight('afternoon')
      await navigator.getByRole('button', { name: '編輯這處' }).press('Enter')
      const editing = content(page).locator('[data-sigil-id="afternoon"][role="textbox"]')
      await expect(editing).toBeFocused()
      await expect
        .poll(() => editing.evaluate((element) => element.ownerDocument.getSelection()?.toString()))
        .toBe('銅版')
      expect(errors).toEqual([])
    })
  })
}

test('SDK preview search updates when CSS hides a match at another width on the same device', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&compare-heading-visibility')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'short',
          type: 'text',
          tagName: 'p',
          className: 'short-trip',
          content: 'Trip by bus',
        },
        { id: 'long', type: 'text', tagName: 'p', className: 'long-trip', content: 'Trip by rail' },
        { id: 'both', type: 'text', tagName: 'p', content: 'Trip details' },
        { id: 'other', type: 'text', tagName: 'p', content: 'trip details and Trips' },
      ],
    })
  })
  await button(page, 'Preview').press('Enter')
  async function setWidth(px: number) {
    await page.locator('.sigil-viewport-width-trigger').press('Enter')
    const width = page
      .getByRole('dialog', { name: 'Canvas width', exact: true })
      .getByRole('spinbutton', { name: 'Width (px)', exact: true })
    await width.fill(String(px))
    await width.press('Enter')
  }
  await setWidth(390)
  await button(page, 'Search page text').press('Enter')
  const finder = page.getByRole('dialog', { name: 'Find in preview', exact: true })
  await finder.getByRole('searchbox').fill('Trip')
  await finder.getByRole('button', { name: 'Match case', exact: true }).press('Enter')
  await finder.getByRole('button', { name: 'Whole words', exact: true }).press('Enter')
  await expect(finder.locator('[data-section-id="other"]')).toHaveCount(0)
  await expect(finder.locator('[data-section-id="short"]')).toBeVisible()
  await finder.locator('[data-section-id="short"]').press('Enter')
  await expect.poll(() => previewTextHighlight(page)).toEqual([{ id: 'short', text: 'Trip' }])
  await setWidth(420)
  await expect.poll(() => previewTextHighlight(page)).toEqual([{ id: 'long', text: 'Trip' }])
  const results = page.getByRole('group', { name: 'Page text search results' })
  await expect(results.getByRole('status')).toHaveText('Result 1 of 2')
  await results.getByRole('button', { name: 'Next search result' }).press('Enter')
  await expect.poll(() => previewTextHighlight(page)).toEqual([{ id: 'both', text: 'Trip' }])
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

test('從挑選元件回到剛才的預覽，還原裝置寬度、展開區段和內外捲動位置', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const draft: SigilDoc = {
    version: 1,
    root: {
      id: 'workshop',
      type: 'section',
      children: [
        { id: 'start', type: 'section', style: { 'min-height': '145vh' } },
        {
          id: 'equipment',
          type: 'section',
          tagName: 'details',
          children: [
            { id: 'summary', type: 'text', tagName: 'summary', content: '查看工作坊場次' },
            {
              id: 'schedule',
              type: 'section',
              style: { height: '210px', 'overflow-y': 'auto' },
              children: Array.from({ length: 10 }, (_, i) => ({
                id: 'station-' + i,
                type: 'text',
                tagName: 'p',
                content: '工作坊場次 ' + (i + 1),
                style: { height: '80px', margin: '0' },
              })),
            },
          ],
        },
        { id: 'end', type: 'section', style: { 'min-height': '135vh' } },
      ],
    },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    draft,
  )
  await page.goto('/activity/')
  const width = page.locator('.sigil-viewport-width-trigger')
  await width.press('Enter')
  const field = page.getByRole('dialog', { name: '畫布寬度' }).getByRole('spinbutton')
  await field.fill('640')
  await field.press('Enter')
  await button(page, '預覽').press('Enter')
  const details = content(page).locator('details')
  await details.locator('summary').click()
  await expect(details).toHaveJSProperty('open', true)
  const list = content(page).locator('[data-sigil-id="schedule"]')
  const target = list.locator('[data-sigil-id="station-5"]')
  await list.evaluate((el) => {
    const view = el.ownerDocument.defaultView!
    view.scrollTo(0, view.scrollY + el.getBoundingClientRect().top - 160)
    el.scrollTop = 383
  })
  await pick(page).click()
  const point = await visibleCenter(page, target)
  await page.mouse.move(point.x, point.y)
  await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'station-5')
  const read = () =>
    list.evaluate((el) => ({ page: el.ownerDocument.defaultView!.scrollY, list: el.scrollTop }))
  const previous = await read()
  expect(previous.page).toBeGreaterThan(500)
  expect(previous.list).toBeGreaterThan(300)
  await page.mouse.click(point.x, point.y)
  await expect(selected(page)).toHaveAttribute('data-sigil-id', 'station-5')
  const resume = button(page, '返回剛才的預覽')
  await expect(resume).toBeInViewport({ ratio: 1 })
  await page.getByRole('textbox', { name: '內容', exact: true }).fill('加開的第六場工作坊')
  await button(page, '桌面').press('Enter')
  await expect(width).not.toHaveText('640 px')
  await list.evaluate((el) => {
    el.scrollTop = 0
    el.ownerDocument.defaultView!.scrollTo(0, 0)
  })
  await resume.press('Enter')
  await expect(resume).toBeHidden()
  await expect(pick(page)).toBeVisible()
  await expect(width).toHaveText('640 px')
  await expect(details).toHaveJSProperty('open', true)
  await expect(target).toBeFocused()
  await expect(target).toHaveText('加開的第六場工作坊')
  await expect
    .poll(async () => {
      const current = await read()
      return Math.max(
        Math.abs(current.page - previous.page),
        Math.abs(current.list - previous.list),
      )
    })
    .toBeLessThan(2)
  await expect(button(page, '存檔')).toBeEnabled()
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

  test('預覽可用觸控逐層挑選並確認編輯父元件', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const heading = content(page).getByRole('heading', { name: 'Workshop agenda' })
    await button(page, 'Preview').tap()
    const picker = button(page, 'Pick a component to edit')
    const hierarchy = button(page, 'Browse hierarchy')
    await picker.tap()
    await hierarchy.tap()
    await expect(hierarchy).toHaveAttribute('aria-expanded', 'true')
    const point = await visibleCenter(page, heading)
    await page.touchscreen.tap(point.x, point.y)
    await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'heading')
    await expect(button(page, 'Cancel picking')).toBeVisible()
    const parent = button(page, 'Parent')
    const child = button(page, 'Child')
    const edit = button(page, 'Edit component')
    await expect(child).toHaveAttribute('aria-disabled', 'true')
    await parent.tap()
    await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'agenda')
    await expect(child).toHaveAttribute('aria-disabled', 'false')
    await child.tap()
    await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'heading')

    await parent.tap()
    for (const control of [hierarchy, parent, child, edit]) {
      const rect = (await control.boundingBox())!
      expect(rect.height).toBeGreaterThanOrEqual(44)
      expect(rect.x + rect.width).toBeLessThanOrEqual(320)
    }
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('preview-pick-hierarchy-320.png') })
    await edit.tap()
    await expect(hierarchy).toBeHidden()
    await expect(selected(page)).toHaveAttribute('data-sigil-id', 'agenda')
    await expect(page.getByRole('heading', { name: 'Properties', exact: true })).toBeFocused()
    await button(page, 'Preview').tap()
    await picker.tap()
    await expect(hierarchy).toHaveAttribute('aria-expanded', 'false')
    await hierarchy.press('Enter')
    await hierarchy.press('Escape')
    await expect(hierarchy).toBeHidden()
    await expect(picker).toBeFocused()
    expect(errors).toEqual([])
  })

  for (const studio of [true, false]) {
    test(`${studio ? 'Studio' : 'SDK'} 在 320px 預覽可觸控搜尋文字，章節仍有獨立入口`, async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/activity/' : '/fixtures/viewport-sdk.html?sections')
      const searchName = studio ? '搜尋頁面文字' : 'Search page text'
      const sectionName = studio ? '跳至章節' : 'Jump to section'
      const searchButton = button(page, searchName)
      const sectionsButton = button(page, sectionName)
      await expect(searchButton).toBeHidden()
      await button(page, studio ? '預覽' : 'Preview').tap()
      const tools = button(page, studio ? '預覽工具' : 'Preview tools')
      const map = button(page, studio ? '頁面地圖' : 'Page map')
      const focusAudit = button(page, studio ? '鍵盤焦點檢查' : 'Keyboard focus audit')
      const reading = button(page, studio ? '閱讀模擬' : 'Reading simulation')
      await expect(tools).toHaveAttribute('aria-expanded', 'false')
      await expect(map).toBeHidden()
      await expect(focusAudit).toBeHidden()
      await expect(reading).toBeHidden()

      const primaryButtons = [
        button(page, studio ? '返回預覽上一處' : 'Back to previous position'),
        button(page, studio ? '前往預覽下一處' : 'Forward to next position'),
        sectionsButton,
        searchButton,
        button(page, studio ? '閱讀書籤' : 'Reading bookmarks'),
        tools,
      ]
      const centers = []
      for (const control of primaryButtons) {
        await expect(control).toBeInViewport({ ratio: 1 })
        const box = (await control.boundingBox())!
        expect(Math.min(box.width, box.height) + 0.001).toBeGreaterThanOrEqual(44)
        centers.push(box.y + box.height / 2)
      }
      expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(2)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
      const footer = page.locator(studio ? '.sigil-status' : '.sigil-sdk-footer')
      const closed = (await footer.boundingBox())!.height
      if (info.project.name === 'chromium')
        await info.attach(studio ? 'studio-preview-find-footer' : 'sdk-preview-find-footer', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await tools.tap()
      await expect(tools).toHaveAttribute('aria-expanded', 'true')
      for (const item of [map, focusAudit, reading]) {
        await expect(item).toBeInViewport({ ratio: 1 })
        expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      expect((await footer.boundingBox())!.height).toBeGreaterThan(closed)
      await map.focus()
      await page.setViewportSize({ width: 640, height: 740 })
      await expect(tools).toBeHidden()
      await expect(map).toBeFocused()
      await page.setViewportSize({ width: 320, height: 740 })
      await expect(tools).toHaveAttribute('aria-expanded', 'true')
      await expect(map).toBeFocused()
      await map.press('Escape')
      await expect(tools).toBeFocused()
      await expect(tools).toHaveAttribute('aria-expanded', 'false')
      expect((await footer.boundingBox())!.height).toBe(closed)

      await searchButton.tap()
      const finder = page.getByRole('dialog', {
        name: studio ? '在預覽中搜尋' : 'Find in preview',
      })
      const query = finder.getByRole('searchbox', { name: searchName })
      await expect(query).toBeFocused()
      const term = studio ? '親手完成' : 'Reserve'
      await query.fill(term)
      await expect(finder.locator('mark').first()).toHaveText(term)
      const closeName = studio ? '關閉' : 'Close'
      await finder.getByRole('button', { name: closeName }).tap()
      await expect(searchButton).toBeFocused()

      await sectionsButton.tap()
      const outline = page.getByRole('dialog', { name: sectionName })
      await expect(
        outline.getByRole('button', { name: studio ? '標題' : 'Headings' }),
      ).toHaveAttribute('aria-pressed', 'true')
      await outline.getByRole('button', { name: closeName }).tap()
      await searchButton.tap()
      await expect(query).toHaveValue(term)
      await finder.locator('button[data-section-id]').first().tap()
      await expect(finder).toBeHidden()
      await expect(
        studio
          ? content(page).getByText('用紙張、色塊與油墨，親手完成一張屬於你的海報。')
          : content(page).locator('[data-sigil-id="reserve-0"]'),
      ).toBeFocused()
      expect(errors).toEqual([])
    })
  }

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
    const notes = content(page).locator('[data-sigil-id="description-58"]')
    const preview = button(page, 'Preview')
    await preview.evaluate((toggle) => {
      toggle.addEventListener(
        'click',
        () => {
          const canvas =
            toggle.ownerDocument.querySelector<HTMLIFrameElement>('.sigil-canvas-iframe')!
          const doc = canvas.contentDocument!
          const notes = doc.querySelector('[data-sigil-id="description-58"]')!
          const frame = doc.defaultView!
          const top =
            notes.getBoundingClientRect().top - doc.documentElement.clientHeight * 0.35 + 4
          frame.scrollBy({ top, behavior: 'instant' })
        },
        { once: true },
      )
    })
    await preview.tap()
    await notes.evaluate((element) => {
      const frame = element.ownerDocument.defaultView!
      return new Promise<void>((resolve) =>
        frame.requestAnimationFrame(() => frame.requestAnimationFrame(() => resolve())),
      )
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
    const headingNavigation = page.getByRole('group', { name: 'Preview heading navigation' })
    const previousHeading = headingNavigation.getByRole('button', { name: 'Previous heading' })
    await expect(previousHeading).toBeInViewport({ ratio: 1 })
    expect((await previousHeading.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await previousHeading.tap()
    const resources = content(page).getByRole('heading', { name: 'Hidden resources' })
    await expect(resources).toBeInViewport()
    await expect(destination).not.toBeFocused()
    await expect(content(page).locator('details')).toHaveJSProperty('open', true)
    await expect(headingNavigation.getByRole('status')).toHaveText(
      /Hidden resources.*Heading 59 of 75/,
    )
    if (info.project.name === 'chromium')
      await info.attach('preview-heading-navigation-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await button(page, 'Back to previous position').press('Enter')
    await expect(destination).toBeInViewport()
    await expect(content(page).locator('details')).toHaveJSProperty('open', false)
    await expect(headingNavigation.getByRole('status')).toHaveText(/Session 59.*Heading 60 of 75/)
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
        for (let i = 1; i <= 7; i++) {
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
  await page.mouse.move(point.x, point.y)
  await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'agenda')
  await page.keyboard.press('ArrowRight')
  await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'heading')
  await page.keyboard.press('ArrowLeft')
  const headingPoint = await visibleCenter(page, heading)
  const pointerX = Math.abs(headingPoint.x - point.x) < 1 ? headingPoint.x + 2 : headingPoint.x
  await page.mouse.move(pointerX, headingPoint.y)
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
  await page.keyboard.press('Escape')
  const resume = button(page, 'Resume preview')
  await expect(resume).toBeInViewport({ ratio: 1 })
  await resume.press('Enter')
  await expect(resume).toBeHidden()
  await expect(trigger).toBeVisible()
  await trigger.press('Enter')
  await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'agenda')
  await page.keyboard.press('ArrowRight')
  await expect(candidate(page)).toHaveAttribute('data-sigil-id', 'heading')
  await page.keyboard.press('Enter')
  await expect(resume).toBeVisible()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.remove('heading'),
  )
  await expect(heading).toHaveCount(0)
  await resume.press('Enter')
  await expect(trigger).toBeFocused()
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
