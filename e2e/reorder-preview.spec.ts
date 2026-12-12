import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { blockEventAgenda } from '@cluion/sigil-blocks'
import { prepareDemo } from './demo-fixture'

// Playwright's DOM snapshot collector tries to run inside scriptless preview frames.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const button = (host: Locator, name: string) => host.getByRole('button', { name, exact: true })
const container = (host: Page | Locator, id: string) =>
  host.locator('iframe').contentFrame().locator(`[data-sigil-id="${id}"]`)
const ids = (parent: Locator) =>
  parent
    .locator(':scope > [data-sigil-id]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-sigil-id')))

async function openOrder(page: Page, node: ComponentNode, selection: string, command?: string) {
  await page.evaluate(
    async ({ node, selection, command }) => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      editor.engine.update(editor.engine.getTree().id, {
        children: [
          node,
          {
            id: 'note',
            type: 'text',
            content: 'Outside the reorder scope',
            style: { 'padding-bottom': '900px' },
          },
        ],
      })
      editor.engine.select(selection)
      if (command) await editor.runCommand(command)
    },
    { node, selection, command },
  )
}

const cards: ComponentNode = {
  id: 'cards',
  type: 'section',
  style: { display: 'grid', 'grid-template-columns': 'repeat(2,minmax(0,1fr))', gap: '12px' },
  responsiveStyles: { mobile: { 'grid-template-columns': 'minmax(0,1fr)' } },
  children: ['Alpha', 'Beta', 'Gamma'].map<ComponentNode>((title, index) => ({
    id: title.toLowerCase(),
    type: 'heading',
    tagName: 'h2',
    content: title,
    hiddenOn: index === 0 ? ['mobile'] : undefined,
    style: { background: ['#dbeafe', '#fef3c7', '#dcfce7'][index]!, padding: '14px', margin: '0' },
  })),
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px SDK 觸控' : 'Studio 鍵盤', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 680 : 860 },
      hasTouch: touch,
    })

    test('檢查場次時段能定位並修正重疊，再返回最新結果', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const label = (zh: string, en: string) => (touch ? en : zh)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const agenda = blockEventAgenda({
        title: 'Workshop schedule',
        items: [
          { time: '09:00–10:00', title: 'Opening' },
          { time: '09:45–10:30', title: 'Session to edit' },
          { time: '10:30–11:00', title: 'Next session' },
          { time: '11:15', title: 'Afternoon notes' },
        ],
      })
      const sessions = agenda.children!.at(-1)!
      const item = sessions.children![1]!
      sessions.children![0]!.locked = true
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/')
      await openOrder(page, agenda, agenda.id, touch ? 'open-component-properties' : undefined)

      const review = page.locator('.sigil-agenda-time-review')
      const summary = review.locator('summary')
      await expect(summary).toContainText(label('有重疊 2 場', 'Overlapping (2)'))
      await activate(summary)
      await expect(review.getByText(label('第 1 組重疊', 'Overlap group 1'))).toBeVisible()
      await expect(review.getByText('Opening', { exact: true })).toBeVisible()
      await expect(review.getByText(label('無法在此編輯', 'Read only'))).toBeVisible()
      await expect(review.getByRole('button', { name: /Opening/ })).toHaveCount(0)
      await expect(review.getByText('Next session', { exact: true })).toHaveCount(0)
      const edit = review.getByRole('button', { name: /Session to edit/ })
      if (info.project.name === 'chromium') {
        await edit.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('agenda-time-review.png'),
          animations: 'disabled',
        })
      }
      await activate(edit)
      const time = page.getByRole('textbox', {
        name: label('時間（必填）', 'Time (required)'),
        exact: true,
      })
      await expect(time).toBeFocused()
      await expect(time).toHaveValue('09:45–10:30')
      await time.fill('10:00–10:30')
      await activate(
        page.getByRole('button', {
          name: label('套用場次修改', 'Apply session changes'),
          exact: true,
        }),
      )
      const canvasItem = page
        .frameLocator('.sigil-canvas-iframe')
        .locator(`[data-sigil-id="${item.id}"]`)
      await expect(canvasItem).toContainText('10:00–10:30')
      await activate(
        page.getByRole('button', { name: label('返回清單', 'Back to list'), exact: true }),
      )
      await expect(summary).toBeFocused()
      await expect(review.getByRole('status')).toHaveText(
        label('已核對的時段沒有重疊。', 'No overlaps among the checked times.'),
      )
      await expect
        .poll(() =>
          page.evaluate(() =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getSelection(),
          ),
        )
        .toBe(agenda.id)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(edit).toContainText('09:45–10:30')
      const scope = review.getByRole('combobox', { name: label('檢查結果', 'Time check results') })
      await scope.selectOption('unverified')
      await expect(review.getByRole('button', { name: /Afternoon notes/ })).toContainText(
        label('請補上結束時間。', 'Add an end time.'),
      )
      expect(errors).toEqual([])
    })

    test('從活動流程面板按開始時間預排，保留未辨識時間與鎖定區間', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const label = (zh: string, en: string) => (touch ? en : zh)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const agenda = blockEventAgenda({
        title: 'Workshop schedule',
        items: [
          { time: '2:15 PM', title: 'Late studio' },
          { time: '待定', title: 'Open discussion' },
          { time: '9:00–10:00', title: 'Morning studio' },
          { time: '下午 1:00', title: 'Early afternoon' },
          { time: '13:00', title: 'Same time' },
          { time: '16:00', title: 'Fixed break' },
          { time: '20:00', title: 'Evening studio' },
          { time: '17:00', title: 'After the break' },
        ],
      })
      const sessions = agenda.children!.at(-1)!
      const original = sessions.children!.map(({ id }) => id)
      sessions.children![5]!.locked = true
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/')
      await openOrder(page, agenda, agenda.id, touch ? 'open-component-properties' : undefined)
      const actionName = label('排列活動場次', 'Reorder sessions')
      const action = page.getByRole('button', { name: actionName, exact: true })
      const order = page.getByRole('dialog', { name: actionName, exact: true })
      await activate(action)
      await expect(order.getByRole('combobox', { name: label('排序依據', 'Sort by') })).toHaveValue(
        'time',
      )
      await expect(
        order.getByText(/1 個場次的時間無法辨識|One session has an unrecognized time/),
      ).toBeVisible()
      const sort = button(order, label('時間由早到晚', 'Earliest first'))
      if (info.project.name === 'chromium') {
        await sort.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('agenda-time-tools.png'),
          animations: 'disabled',
        })
      }
      await activate(sort)
      const sessionList = order.getByRole('listbox', {
        name: label('場次順序', 'Session order'),
      })
      await expect(sessionList).toBeInViewport()
      if (touch) expect((await sessionList.boundingBox())?.height).toBeGreaterThanOrEqual(132)
      const draft = [2, 1, 3, 4, 0, 5, 6, 7].map((index) => original[index])
      const live = page
        .frameLocator('.sigil-canvas-iframe')
        .locator(`[data-sigil-id="${sessions.id}"]`)
      await expect.poll(() => ids(live)).toEqual(original)
      const previewName = label('比較排列前後', 'Compare before and after')
      await activate(button(order, previewName))
      const preview = page.getByRole('dialog', { name: previewName, exact: true })
      const before = container(
        preview.getByRole('region', { name: label('目前順序', 'Current order') }),
        sessions.id,
      )
      const after = container(
        preview.getByRole('region', { name: label('排列草稿', 'Draft order') }),
        sessions.id,
      )
      await expect.poll(() => ids(before)).toEqual(original)
      await expect.poll(() => ids(after)).toEqual(draft)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('agenda-time-order.png'),
          animations: 'disabled',
        })
      }
      await activate(button(preview, label('套用順序', 'Apply order')))
      await expect(order).toBeHidden()
      await expect(action).toBeFocused()
      await expect.poll(() => ids(live)).toEqual(draft)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect.poll(() => ids(live)).toEqual(original)
      expect(errors).toEqual([])
    })

    test('先比較響應式排列，返回後保留草稿並可套用及復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/')
      await openOrder(page, cards, 'cards', 'reorder-children')
      const order = page.getByRole('dialog', {
        name: touch ? 'Reorder children' : '排列子元件',
        exact: true,
      })
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="cards"]')
      const list = order.getByRole('listbox')
      const opener = button(order, touch ? 'Compare before and after' : '比較排列前後')
      await expect(opener).toBeHidden()
      if (touch) {
        await list.getByRole('option', { name: /Beta/ }).tap()
        await button(order, 'Move earlier').tap()
      } else {
        await expect(list).toBeFocused()
        await list.press('ArrowDown')
        await list.press('Alt+ArrowUp')
      }
      const original = ['alpha', 'beta', 'gamma']
      const draft = ['beta', 'alpha', 'gamma']
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(order, touch ? 'Select multiple' : '多選移動'))
      await activate(button(order, touch ? 'Show selected' : '只看已選'))
      await expect(list.getByRole('option')).toHaveCount(1)
      await expect(list.getByRole('option', { name: /Beta/ })).toBeVisible()
      const active = await list.getAttribute('aria-activedescendant')
      await activate(opener)
      const preview = page.getByRole('dialog', {
        name: touch ? 'Compare before and after' : '比較排列前後',
        exact: true,
      })
      const beforeRegion = preview.getByRole('region', {
        name: touch ? 'Current order' : '目前順序',
      })
      const before = container(beforeRegion, 'cards')
      const afterRegion = preview.getByRole('region', { name: touch ? 'Draft order' : '排列草稿' })
      const after = container(afterRegion, 'cards')
      const frames = [beforeRegion.locator('iframe'), afterRegion.locator('iframe')]
      for (const frame of frames) {
        await expect(frame).toHaveAttribute('sandbox', 'allow-same-origin')
        expect(
          await frame.evaluate((el: HTMLIFrameElement) => el.contentDocument?.scripts.length),
        ).toBe(0)
      }
      await expect.poll(() => ids(before)).toEqual(original)
      await expect.poll(() => ids(after)).toEqual(draft)
      const layer = preview.getByRole('combobox', { name: touch ? 'Changed layer' : '變動圖層' })
      const currentMarker = '[data-sigil-preview-current]'
      const expectLocated = async (id: string) => {
        for (const pane of [before, after])
          await expect(pane.locator(currentMarker)).toHaveAttribute('data-sigil-id', id)
      }
      await expect(layer).toHaveValue('beta')
      await expect(layer.getByRole('option')).toHaveText(['Beta · 2 → 1', 'Alpha · 1 → 2'])
      await expectLocated('beta')
      const nextLayer = button(preview, touch ? 'Next changed layer' : '下一個變動圖層')
      if (touch) expect((await nextLayer.boundingBox())?.width).toBeGreaterThanOrEqual(44)
      await activate(nextLayer)
      await expect(layer).toHaveValue('alpha')
      await expectLocated('alpha')
      await expect.poll(() => ids(live)).toEqual(original)
      const columns = () =>
        after.evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(/\s+/).length)
      await activate(button(preview, touch ? 'Mobile' : '手機'))
      await expect.poll(columns).toBe(1)
      const hiddenNotice = touch
        ? 'This layer is not visible at this width.'
        : '這個圖層在此寬度沒有顯示。'
      await expect(preview.getByText(hiddenNotice, { exact: true })).toHaveCount(2)
      await layer.selectOption('beta')
      await expectLocated('beta')
      await expect(preview.getByText(hiddenNotice, { exact: true })).toHaveCount(0)
      const sync = button(preview, touch ? 'Sync scrolling' : '同步捲動')
      await activate(sync)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      const widthButton = preview.getByRole('button', { name: /^(Preview width|預覽寬度) \(/ })
      const widthDialog = page.getByRole('dialog', {
        name: touch ? 'Preview width' : '預覽寬度',
        exact: true,
      })
      const expectWidths = async (width: number) => {
        for (const frame of frames) await expect(frame).toHaveCSS('width', `${width}px`)
      }
      await activate(widthButton)
      await activate(button(widthDialog, touch ? '480 px · Mobile' : '480 px · 手機'))
      await expect(widthButton).toBeFocused()
      await expectWidths(480)
      await expect.poll(columns).toBe(1)
      await activate(widthButton)
      await widthDialog
        .getByRole('spinbutton', { name: touch ? 'Width (px)' : '寬度（px）' })
        .fill('481')
      await activate(button(widthDialog, touch ? 'Apply' : '套用'))
      await expect(button(preview, touch ? 'Tablet' : '平板')).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expectWidths(481)
      await expect.poll(columns).toBe(2)
      if (touch) {
        expect(
          await preview.evaluate((node) => node.getBoundingClientRect().width),
        ).toBeLessThanOrEqual(320)
        if (info.project.name === 'chromium')
          await page.screenshot({
            path: info.outputPath('order-comparison-320.png'),
            animations: 'disabled',
          })
      } else {
        const scrollPosition = (el: Locator) =>
          el.evaluate((node) => node.ownerDocument.scrollingElement?.scrollTop ?? 0)
        const previous = await scrollPosition(after)
        await beforeRegion.getByLabel('捲動預覽內容').press('PageDown')
        await expect.poll(() => scrollPosition(after)).toBeGreaterThan(previous + 60)
      }
      await activate(button(preview, touch ? 'Desktop' : '桌面'))
      await expect.poll(columns).toBe(2)
      await expect.poll(() => ids(after)).toEqual(draft)
      await activate(button(preview, touch ? 'Mobile' : '手機'))
      await expectWidths(480)
      await activate(button(preview, touch ? 'Tablet' : '平板'))
      await expectWidths(481)
      await layer.selectOption('alpha')
      await expectLocated('alpha')
      if (touch) await button(preview, 'Back to reordering').tap()
      else await page.keyboard.press('Escape')
      await expect(opener).toBeFocused()
      expect(await list.getAttribute('aria-activedescendant')).toEqual(active)
      await expect(button(order, touch ? 'Back to search' : '返回搜尋')).toBeVisible()
      await expect(list.getByRole('option')).toHaveCount(1)

      await activate(opener)
      await expectWidths(481)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await expect(layer).toHaveValue('alpha')
      await expectLocated('alpha')
      await page.evaluate(() => {
        ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('note', {
          content: 'Host update',
        })
      })
      await expect(preview).toBeHidden()
      await expect(opener).toBeFocused()
      await expect.poll(() => ids(live)).toEqual(original)
      await activate(opener)
      await expect.poll(() => ids(after)).toEqual(draft)
      const apply = button(preview, touch ? 'Apply order' : '套用順序')
      await expect(apply).toBeInViewport({ ratio: 1 })
      await activate(apply)
      await expect(preview).toBeHidden()
      await expect(order).toBeHidden()
      await expect.poll(() => ids(live)).toEqual(draft)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect.poll(() => ids(live)).toEqual(original)
      await expect(
        page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="note"]'),
      ).toHaveText('Host update')
      expect(errors).toEqual([])
    })

    test('單欄切換保留閱讀位置，返回排列後可接續套用', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/')
      await openOrder(
        page,
        {
          ...cards,
          children: cards.children?.map((card) => ({
            ...card,
            hiddenOn: undefined,
            style: { ...card.style, 'min-height': '480px' },
          })),
        },
        'cards',
        'reorder-children',
      )
      const order = page.getByRole('dialog', { name: touch ? 'Reorder children' : '排列子元件' })
      const list = order.getByRole('listbox')
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) {
        await list.getByRole('option', { name: /Beta/ }).tap()
        await button(order, 'Move earlier').tap()
      } else {
        await list.press('ArrowDown')
        await list.press('Alt+ArrowUp')
      }
      const opener = button(order, touch ? 'Compare before and after' : '比較排列前後')
      await activate(opener)
      const preview = page.getByRole('dialog', {
        name: touch ? 'Compare before and after' : '比較排列前後',
      })
      const controls = preview.getByRole('group', {
        name: touch ? 'Preview layout' : '預覽顯示方式',
      })
      const both = button(controls, touch ? 'Both' : '同時顯示')
      const currentOnly = button(controls, touch ? 'Current' : '只看目前')
      const draftOnly = button(controls, touch ? 'Draft' : '只看草稿')
      const current = preview.getByRole('region', { name: touch ? 'Current order' : '目前順序' })
      const draft = preview.getByRole('region', { name: touch ? 'Draft order' : '排列草稿' })
      const scrollLabel = touch ? 'Scroll preview content' : '捲動預覽內容'
      await activate(button(preview, touch ? 'Mobile' : '手機'))
      const sync = button(preview, touch ? 'Sync scrolling' : '同步捲動')
      await activate(sync)
      const pairHeight = (await current.getByLabel(scrollLabel).boundingBox())!.height
      await activate(currentOnly)
      await expect(currentOnly).toHaveAttribute('aria-pressed', 'true')
      await expect(sync).toBeDisabled()
      await expect(draft).toHaveCount(0)
      await expect(current.getByLabel(scrollLabel)).toBeVisible()
      if (touch) {
        expect((await current.getByLabel(scrollLabel).boundingBox())!.height).toBeGreaterThan(
          pairHeight + 100,
        )
      }
      const scroller = current.getByLabel(scrollLabel)
      const position = (pane: Locator) =>
        pane.locator('iframe').evaluate((frame: HTMLIFrameElement) => {
          const page = frame.contentDocument!
          return {
            layerTop: page.querySelector('[data-sigil-id="beta"]')!.getBoundingClientRect().top,
            scrollTop: page.scrollingElement!.scrollTop,
          }
        })
      const start = await position(current)
      await scroller.focus()
      await expect(scroller).toBeFocused()
      for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown')
      const before = await position(current)
      expect(before.scrollTop - start.scrollTop).toBeGreaterThan(200)
      expect(before.layerTop).toBeLessThan(-50)
      await activate(draftOnly)
      await expect(draftOnly).toHaveAttribute('aria-pressed', 'true')
      await expect(current).toHaveCount(0)
      await expect(draft.getByLabel(scrollLabel)).toBeVisible()
      await expect
        .poll(async () => Math.abs((await position(draft)).layerTop - before.layerTop))
        .toBeLessThan(3)
      expect(before.scrollTop - (await position(draft)).scrollTop).toBeGreaterThan(400)
      await activate(currentOnly)
      await expect
        .poll(async () => Math.abs((await position(current)).layerTop - before.layerTop))
        .toBeLessThan(3)
      await activate(draftOnly)
      const apply = button(preview, touch ? 'Apply order' : '套用順序')
      await expect(apply).toBeEnabled()
      const footerButton = (await apply.boundingBox())!
      expect(footerButton.y + footerButton.height).toBeLessThanOrEqual(page.viewportSize()!.height)
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('single-preview-320.png'),
          animations: 'disabled',
        })
      }
      await activate(both)
      await expect(current).toBeVisible()
      await expect(draft).toBeVisible()
      await expect(sync).toBeEnabled()
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await activate(draftOnly)
      await activate(button(preview, touch ? 'Back to reordering' : '返回排列'))
      await expect(opener).toBeFocused()
      await activate(opener)
      await expect(draftOnly).toHaveAttribute('aria-pressed', 'true')
      await expect(current).toHaveCount(0)
      const draftFrame = draft.locator('iframe')
      await expect(draftFrame).toHaveAttribute('sandbox', 'allow-same-origin')
      expect(
        await draftFrame.evaluate(
          (frame: HTMLIFrameElement) => frame.contentDocument?.scripts.length,
        ),
      ).toBe(0)
      await expect
        .poll(() =>
          draftFrame.evaluate((frame: HTMLIFrameElement) =>
            frame.contentDocument
              ?.querySelector('[data-sigil-preview-current]')
              ?.getAttribute('data-sigil-id'),
          ),
        )
        .toBe('beta')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="cards"]')
      await expect.poll(() => ids(live)).toEqual(['alpha', 'beta', 'gamma'])
      await activate(apply)
      await expect(preview).toBeHidden()
      await expect.poll(() => ids(live)).toEqual(['beta', 'alpha', 'gamma'])
      expect(errors).toEqual([])
    })
  })
}

test('活動頁排列預覽維持沙盒且沒有腳本阻擋訊息', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = await prepareDemo(page)
  await page.addInitScript(() => {
    localStorage.setItem(
      'sigil-demo-activity-v1',
      JSON.stringify({
        version: 1,
        root: {
          id: 'schedule',
          type: 'section',
          name: '工作坊議程',
          children: ['first', 'second'].map((id) => ({ id, type: 'text', content: id })),
        },
      }),
    )
  })
  await page.goto('/activity/')
  await page.getByRole('treeitem', { name: '工作坊議程', exact: true }).click()
  await button(page.getByRole('toolbar', { name: '元件操作' }), '排列子元件').press('Enter')
  const order = page.getByRole('dialog', { name: '排列子元件', exact: true })
  const list = order.getByRole('listbox')
  await list.press('ArrowDown')
  await list.press('Alt+ArrowUp')
  await button(order, '比較排列前後').press('Enter')
  const preview = page.getByRole('dialog', { name: '比較排列前後', exact: true })
  const draft = preview.getByRole('region', { name: '排列草稿', exact: true })
  await expect(draft.locator('iframe')).toHaveAttribute('sandbox', 'allow-same-origin')
  await expect.poll(() => ids(container(draft, 'schedule'))).toEqual(['second', 'first'])
  await button(preview, '套用順序').press('Enter')
  await expect(preview).toBeHidden()
  await expect(order).toBeHidden()
  const original = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="schedule"]')
  await expect.poll(() => ids(original)).toEqual(['second', 'first'])
  expect(errors).toEqual([])
})

const sections: ComponentNode = {
  id: 'sections',
  type: 'section',
  children: ['alpha', 'beta'].flatMap((id) => [
    { id: `${id}-heading`, type: 'heading', tagName: 'h2', content: id },
    { id: `${id}-body`, type: 'text', content: `${id} section body` },
  ]),
}
const album: ComponentNode = {
  id: 'album',
  type: 'section',
  children: ['alpha', 'beta'].map((id) => ({
    id: `${id}-figure`,
    type: 'section',
    tagName: 'figure',
    children: [
      { id: `${id}-image`, type: 'image', attributes: { src: '/order-photo.webp', alt: id } },
      { id: `${id}-caption`, type: 'text', tagName: 'figcaption', content: `${id} photo caption` },
    ],
  })),
}

for (const scope of [
  {
    node: sections,
    selection: 'alpha-heading',
    command: 'reorder-sections',
    name: 'Reorder sibling sections',
    expected: ['beta-heading', 'beta-body', 'alpha-heading', 'alpha-body'],
  },
  {
    node: album,
    selection: 'alpha-image',
    name: 'Arrange album photos',
    expected: ['beta-figure', 'alpha-figure'],
  },
]) {
  test(`${scope.node.id} 的視覺預覽保留群組與其內容`, async ({ page }) => {
    await prepareDemo(page)
    await page.route('**/order-photo.webp', (route) =>
      route.fulfill({ path: 'examples/laravel/public/workshop-printmaking.webp' }),
    )
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.setViewportSize({ width: 1440, height: 900 })
    await openOrder(page, scope.node, scope.selection, scope.command)
    if (scope.node === album)
      await button(page.getByRole('toolbar', { name: 'Component actions' }), scope.name).click()
    const order = page.getByRole('dialog', { name: scope.name, exact: true })
    const list = order.getByRole('listbox')
    const live = page
      .frameLocator('.sigil-canvas-iframe')
      .locator(`[data-sigil-id="${scope.node.id}"]`)
    const original = scope.node.children?.map((child) => child.id)
    await expect(list).toBeFocused()
    await list.press('ArrowDown')
    await list.press('Alt+ArrowUp')
    await button(order, 'Compare before and after').press('Enter')
    const preview = page.getByRole('dialog', { name: 'Compare before and after', exact: true })
    const before = container(preview.getByRole('region', { name: 'Current order' }), scope.node.id)
    const after = container(preview.getByRole('region', { name: 'Draft order' }), scope.node.id)
    await expect.poll(() => ids(before)).toEqual(original)
    await expect.poll(() => ids(after)).toEqual(scope.expected)
    if (scope.node === album)
      await expect(after.locator('[data-sigil-id="beta-figure"] figcaption')).toHaveText(
        'beta photo caption',
      )
    await button(preview, 'Back to reordering').press('Enter')
    await button(order, 'Cancel').press('Enter')
    await expect(order).toBeHidden()
    await expect.poll(() => ids(live)).toEqual(original)
  })
}
