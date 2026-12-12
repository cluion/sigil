import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import {
  blockContactInfo,
  blockEventAgenda,
  blockQuotation,
  type EventAgendaItemOptions,
} from '@cluion/sigil-blocks'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

async function addBlockHere(sdk: Locator) {
  const toolbar = sdk.getByRole('toolbar', { name: 'Component actions', exact: true })
  const action = toolbar.getByRole('button', { name: 'Add block here', exact: true })
  if (!(await action.isVisible()))
    await toolbar
      .getByRole('button', { name: 'More component actions', exact: true })
      .press('Enter')
  await action.press('Enter')
}

async function openSettings(page: Page, component: ComponentNode) {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1&insert-blocks=1')
  await page.evaluate((block) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert(engine.getTree().id, block)
    engine.select(block.id)
  }, component)
  const commands = page.getByRole('button', { name: 'Search commands', exact: true })
  await commands.tap()
  await page.getByRole('combobox', { name: 'Search commands' }).fill('Open component properties')
  await page.getByRole('option', { name: 'Open component properties', exact: true }).tap()
  return errors
}

function openAgenda(page: Page, items: readonly EventAgendaItemOptions[] = []) {
  return openSettings(page, blockEventAgenda({ title: 'Workshop schedule', items }))
}

test.describe('桌面嵌入版工作區', () => {
  test.use({ viewport: { width: 1360, height: 760 }, hasTouch: false })

  for (const theme of ['light', 'dark'] as const) {
    test(`圖層與屬性各自捲動並維持 ${theme} 主題的對比`, async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks&theme=' + theme)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        for (let index = 1; index <= 12; index++) {
          engine.insert(engine.getTree().id, {
            id: `draft-layer-${index}`,
            type: 'text',
            content: `Draft note ${index}`,
          })
        }
      })
      const sdk = page.locator('.sigil-sdk')
      const settings = page.locator('.sigil-sdk-settings')
      const layerList = settings.locator('.sigil-sdk-layers')
      const properties = settings.locator('.sigil-sdk-props')
      const layerHeader = settings.getByRole('heading', { name: 'Layers', exact: true })
      const propertyHeader = settings.getByRole('heading', { name: 'Properties', exact: true })
      const search = settings.getByRole('searchbox', { name: 'Search layers', exact: true })
      await search.fill('Workshop agenda')
      await search.press('Enter')
      const row = layerList.getByRole('treeitem', { name: 'Workshop agenda', selected: true })
      await expect(row).toBeInViewport({ ratio: 1 })
      await expect(row).toBeFocused()
      await expect(row).toHaveCSS('outline-style', 'solid')
      await expect(settings).toHaveCSS('color-scheme', theme)
      function textContrast(element: Element) {
        function luminance(rgb: string) {
          const [r, g, b] = rgb
            .match(/[\d.]+/g)!
            .slice(0, 3)
            .map((value) => {
              const channel = Number(value) / 255
              return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
            })
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
        }
        const style = getComputedStyle(element)
        const text = luminance(style.color)
        let surface = element
        let fill = style.backgroundColor
        while (surface.parentElement && (fill === 'transparent' || fill === 'rgba(0, 0, 0, 0)')) {
          surface = surface.parentElement
          fill = getComputedStyle(surface).backgroundColor
        }
        const background = luminance(fill)
        return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05)
      }
      const rootPath = sdk.locator('.sigil-path-trail').getByRole('button', { name: 'Page' })
      expect(await row.evaluate(textContrast)).toBeGreaterThanOrEqual(4.5)
      expect(await rootPath.evaluate(textContrast)).toBeGreaterThanOrEqual(4.5)
      const content = properties.getByRole('textbox', { name: /^Content/ })
      await expect(content).toHaveValue('Workshop agenda')
      expect(await content.evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(190)
      const tools = (await sdk.locator('.sigil-canvas-chrome').boundingBox())!
      const viewport = (await sdk.locator('.sigil-canvas-viewport').boundingBox())!
      expect(tools.y + tools.height).toBeLessThanOrEqual(viewport.y + 1)
      if (info.project.name === 'chromium') {
        await info.attach('sdk-desktop-settings-' + theme, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }

      const top = (element: Element) => element.scrollTop
      const scrollToEnd = (element: Element) => {
        element.scrollTop = element.scrollHeight
        return element.scrollTop
      }
      const propertyTop = await properties.evaluate(top)
      const layerTop = await layerList.evaluate(scrollToEnd)
      expect(layerTop).toBeGreaterThan(0)
      expect(await properties.evaluate(top)).toBe(propertyTop)
      expect(await properties.evaluate(scrollToEnd)).toBeGreaterThan(propertyTop)
      expect(await layerList.evaluate(top)).toBe(layerTop)
      await expect(layerHeader).toBeInViewport({ ratio: 1 })
      await expect(propertyHeader).toBeInViewport({ ratio: 1 })

      await sdk.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
      const palette = page.getByRole('combobox', { name: 'Search commands', exact: true })
      await palette.fill('Open component properties')
      await palette.press('Enter')
      await expect(propertyHeader).toBeFocused()
      await expect(content).toBeInViewport({ ratio: 1 })
      await content.fill('Printmaking workshop')
      await expect(
        page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 }),
      ).toHaveText('Printmaking workshop')
      expect(errors).toEqual([])
    })
  }
})

for (const touch of [false, true]) {
  test.describe(touch ? '320px 圖層狀態' : '1360px 圖層狀態', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 760 }, hasTouch: touch })

    test('依狀態找出圖層，恢復顯示後接續原篩選', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('reserve-0', { hidden: true })
        engine.update('reserve-1', { locked: true })
        engine.update('session-0', { hiddenOn: ['mobile'] })
        engine.update('session-1', { hidden: true })
      })
      const settings = page.locator('.sigil-sdk-settings')
      const find = settings.getByRole('searchbox', { name: 'Search layers', exact: true })
      const kind = settings.getByRole('combobox', { name: 'Component type', exact: true })
      const state = settings.getByRole('combobox', { name: 'Layer state', exact: true })
      const results = settings.locator('[data-layer-result]')
      const use = (control: typeof find) => (touch ? control.tap() : control.press('Enter'))
      await use(settings.getByRole('button', { name: 'Filters', exact: true }))
      await state.selectOption('device')
      await expect(results).toHaveCount(1)
      await expect(results.first()).toContainText('Hidden on Mobile')
      await state.selectOption('locked')
      await expect(results).toHaveCount(1)
      await expect(results.first()).toHaveAttribute('data-layer-result', 'reserve-1')
      await expect(results.first()).toContainText('Locked')
      await state.selectOption('hidden')
      await expect(results).toHaveCount(2)
      await kind.selectOption('button')
      await find.fill('reserve')
      const match = results.filter({ hasText: 'Reserve a place' })
      await expect(results).toHaveCount(1)
      await expect(match).toHaveAttribute('data-layer-result', 'reserve-0')
      await expect(match).toHaveAccessibleName(/Hidden/)
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'layer-state-filter-320' : 'layer-state-filter-1360', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }

      await use(match)
      const row = settings.getByRole('treeitem', { name: 'Reserve a place', selected: true })
      await expect(row).toBeFocused()
      const show = row.getByRole('button', { name: 'Show', exact: true })
      const lock = row.getByRole('button', { name: 'Lock', exact: true })
      await expect(show).toHaveAttribute('aria-pressed', 'true')
      await expect(show).toHaveCSS('font-size', '0px')
      await expect(show).toHaveAttribute('title', 'Show')
      expect(await show.evaluate((button) => getComputedStyle(button, '::after').width)).toBe(
        '17px',
      )
      for (const action of [show, lock]) {
        const bounds = (await action.boundingBox())!
        expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(touch ? 44 : 24)
      }
      if (info.project.name === 'chromium') {
        await row.scrollIntoViewIfNeeded()
        await info.attach(touch ? 'layer-state-icons-320' : 'layer-state-icons-1360', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      if (touch) await show.tap()
      else {
        await page.keyboard.press('Tab')
        await expect(show).toBeFocused()
        await show.press('Space')
      }
      await expect(row.getByRole('button', { name: 'Hide', exact: true })).toHaveAttribute(
        'aria-pressed',
        'false',
      )
      await use(settings.getByRole('button', { name: 'Back to search results', exact: true }))
      await expect(find).toBeFocused()
      await expect(state).toHaveValue('hidden')
      await expect(kind).toHaveValue('button')
      await expect(find).toHaveValue('reserve')
      await expect(
        settings.getByRole('status').filter({ hasText: 'No matching layers' }),
      ).toBeVisible()
      await find.press('Escape')
      await expect(state).toHaveValue('all')
      await expect(kind).toHaveValue('all')
      await expect(find).toHaveValue('')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
        touch ? 320 : 1360,
      )
      expect(errors).toEqual([])
    })
  })
}

test('窄版 SDK 可在同一表單補寫引言來源', async ({ page }) => {
  const errors = await openSettings(
    page,
    blockQuotation({
      quote: 'First impression.',
      author: '',
      source: '',
      ariaLabel: 'Studio notes',
    }),
  )
  const form = page.getByRole('form', { name: 'Quotation content', exact: true })
  await form
    .getByRole('textbox', { name: 'Quote', exact: true })
    .fill('Keep the first print.\nLet it guide the next one.')
  await form
    .getByRole('textbox', { name: 'Author or speaker', exact: true })
    .fill('The studio team')
  await form.getByRole('textbox', { name: 'Source title', exact: true }).fill('Workshop notes')
  const apply = form.getByRole('button', { name: 'Apply quotation', exact: true })
  await apply.scrollIntoViewIfNeeded()
  await expect(apply).toBeInViewport({ ratio: 1 })
  const { height } = (await apply.boundingBox())!
  expect(height).toBeCloseTo(Math.max(height, 44), 3)
  await apply.tap()
  await expect(form.getByRole('status')).toHaveText('Quotation applied.')
  const figure = page
    .frameLocator('.sigil-canvas-iframe')
    .getByRole('figure', { name: 'Studio notes' })
  await expect(figure.locator('figcaption cite')).toHaveText('Workshop notes')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

test('窄版 SDK 可在聯絡清單新增、排列與移除欄位', async ({ page }) => {
  const errors = await openSettings(
    page,
    blockContactInfo({ title: 'Contact the studio', details: [] }),
  )
  const fields = page.getByRole('form', { name: 'Contact fields', exact: true })
  await expect(fields.getByRole('status')).toHaveText('No contact fields yet.')
  const addField = fields.getByRole('button', { name: 'Add field', exact: true })
  await addField.tap()
  const label = fields.getByRole('textbox', { name: 'Field label', exact: true })
  await expect(label).toBeFocused()
  await label.fill('Office phone')
  await fields.getByRole('textbox', { name: 'Displayed text', exact: true }).fill('+12025550147')
  await fields.getByRole('combobox', { name: 'Contact link type', exact: true }).selectOption('tel')
  const add = fields.getByRole('button', { name: 'Add to block', exact: true })
  await add.scrollIntoViewIfNeeded()
  await expect(add).toBeInViewport({ ratio: 1 })
  expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await add.tap()
  await expect(fields.getByRole('status')).toHaveText('Contact field added.')
  await expect(addField).toBeFocused()
  const contact = page
    .frameLocator('.sigil-canvas-iframe')
    .getByRole('region', { name: 'Contact the studio' })
  await expect(contact.locator('dl > div > dt')).toHaveText('Office phone')
  await expect(contact.getByRole('link', { name: '+12025550147' })).toHaveAttribute(
    'href',
    'tel:+12025550147',
  )
  await addField.tap()
  await label.fill('Front desk')
  await fields.getByRole('textbox', { name: 'Displayed text', exact: true }).fill('Main entrance')
  await add.tap()
  const order = fields.getByRole('group', { name: 'Field order', exact: true })
  await expect(order.getByText('2 of 2', { exact: true })).toBeVisible()
  await order.getByRole('button', { name: 'Move earlier', exact: true }).tap()
  await expect(order.getByText('1 of 2', { exact: true })).toBeVisible()
  await expect(contact.locator('dl > div > dt')).toHaveText(['Front desk', 'Office phone'])
  await expect(
    page.getByRole('button', { name: 'Adjust grid columns', exact: true }),
  ).toBeInViewport({
    ratio: 1,
  })
  const remove = fields.getByRole('button', { name: 'Remove field', exact: true })
  const confirm = fields.getByRole('button', { name: 'Confirm removal', exact: true })
  await remove.tap()
  await expect(
    fields.getByRole('group', { name: 'Remove “Front desk”?', exact: true }),
  ).toBeVisible()
  await expect(fields.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
  await confirm.tap()
  await expect(contact.locator('dt')).toHaveText('Office phone')
  await remove.tap()
  await confirm.tap()
  await expect(contact.locator('dt')).toHaveCount(0)
  await expect(addField).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

test('窄版 SDK 從空活動流程新增場次，保留同時間場次的名稱', async ({ page }, info) => {
  const errors = await openAgenda(page)
  const settings = page.locator('.sigil-sdk-settings')
  const fields = settings.locator('.sigil-event-agenda-fields')
  const time = fields.getByRole('textbox', { name: 'Time (required)', exact: true })
  const name = fields.getByRole('textbox', { name: 'Session title (required)', exact: true })
  const description = fields.getByRole('textbox', { name: 'Description (optional)', exact: true })
  const add = fields.getByRole('button', { name: 'Add session', exact: true })
  await expect(add).toBeDisabled()
  for (const field of [time, name, description, add]) {
    const bounds = (await field.boundingBox())!
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(320)
  }
  await time.fill('13:00')
  await name.fill('Studio tour')
  await description.fill('Meet in the courtyard.')
  await fields.scrollIntoViewIfNeeded()
  for (const control of [time, name, description, add])
    await expect(control).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'chromium')
    await info.attach('sdk-agenda-add-320', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await add.tap()
  await expect(fields.getByRole('status')).toHaveText('Added session “Studio tour”.')
  await expect(time).toBeFocused()
  await time.fill('13:00')
  await name.fill('Printmaking demo')
  await add.tap()
  const list = settings.getByRole('group', { name: 'Sessions', exact: true })
  await expect(list.getByRole('button')).toHaveText([
    '13:00 · Studio tour',
    '13:00 · Printmaking demo',
  ])
  const agenda = page.frameLocator('.sigil-canvas-iframe').locator('[data-event-agenda="v1"]')
  await expect(agenda.getByRole('heading', { level: 3 })).toHaveText([
    'Studio tour',
    'Printmaking demo',
  ])
  await expect(agenda.getByText('Meet in the courtyard.', { exact: true })).toBeAttached()

  await list.getByRole('button', { name: '13:00 · Printmaking demo', exact: true }).tap()
  await expect(time).toBeFocused()
  await expect(name).toHaveValue('Printmaking demo')
  await expect(description).toHaveValue('')
  const apply = fields.getByRole('button', { name: 'Apply session changes', exact: true })
  await expect(apply).toBeDisabled()
  await time.fill('14:00')
  await name.fill('Ink demonstration')
  await description.fill('Meet in the print studio.')
  await expect(agenda.getByRole('heading', { name: 'Printmaking demo' })).toBeAttached()
  await fields.scrollIntoViewIfNeeded()
  await expect(apply).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'chromium')
    await info.attach('sdk-agenda-edit-320', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await apply.tap()
  await expect(fields.getByRole('status')).toHaveText('Updated session “Ink demonstration”.')
  await expect(agenda.getByRole('listitem').last()).toContainText('Meet in the print studio.')
  await fields.getByRole('button', { name: 'Back to list', exact: true }).tap()
  await expect(
    list.getByRole('button', { name: '14:00 · Ink demonstration', exact: true }),
  ).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

test('窄版 SDK 貼上試算表，定位錯誤行並預覽後一次加入', async ({ page }, info) => {
  const errors = await openAgenda(page)
  const fields = page.locator('.sigil-event-agenda-fields')
  const manual = fields.getByRole('textbox', { name: 'Time (required)', exact: true })
  await manual.fill('12:00')
  const trigger = fields.getByRole('button', { name: 'Paste sessions', exact: true })
  await trigger.tap()
  const dialog = page.getByRole('dialog', { name: 'Paste sessions', exact: true })
  const source = dialog.getByRole('textbox', { name: 'Spreadsheet data', exact: true })
  await expect(source).toBeFocused()
  const header = 'Time\tSession title\tDescription'
  const first = '13:00\tStudio tour\t"Meet in the courtyard.\nBring a notebook."'
  await source.fill([header, first, '14:00\t\tPrepare ink'].join('\n'))
  await dialog.getByRole('checkbox', { name: 'First row contains column headers' }).check()
  await expect(dialog.getByRole('status')).toHaveText('Line 4 is missing the session title.')
  await expect(dialog.getByRole('button', { name: 'Add 1 session', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Go to line', exact: true }).tap()
  await expect(source).toBeFocused()
  expect(
    await source.evaluate((input: HTMLTextAreaElement) =>
      input.value.slice(input.selectionStart, input.selectionEnd),
    ),
  ).toBe('14:00\t\tPrepare ink')
  const titles = [
    'Studio tour',
    'Printing',
    'Paper selection',
    'Ink mixing',
    'Cleaning',
    'Signing',
    'Questions',
    'Closing',
  ]
  await source.fill([header, first, ...titles.slice(1).map((name) => `14:00\t${name}`)].join('\n'))
  const preview = dialog.getByRole('list', { name: 'Preview (8 sessions)', exact: true })
  await expect(preview.getByRole('listitem')).toHaveCount(6)
  const pageNumber = dialog.getByRole('spinbutton', { name: 'Preview page', exact: true })
  await pageNumber.fill('2')
  await pageNumber.press('Enter')
  await expect(preview.getByRole('listitem')).toHaveText(['14:00 · Questions', '14:00 · Closing'])
  const apply = dialog.getByRole('button', { name: 'Add 8 sessions', exact: true })
  await expect(apply).toBeInViewport({ ratio: 1 })
  const size = (await apply.boundingBox())!
  expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
  if (info.project.name === 'chromium')
    await info.attach('sdk-agenda-paste-320', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await apply.tap()
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
  await expect(manual).toHaveValue('12:00')
  await expect(fields.getByRole('status')).toHaveText('Added 8 sessions.')
  const agenda = page.frameLocator('.sigil-canvas-iframe').locator('[data-event-agenda="v1"]')
  await expect(agenda.getByRole('heading', { level: 3 })).toHaveText(titles)
  await expect(agenda.getByText('Bring a notebook.', { exact: false })).toBeAttached()
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(agenda.getByRole('listitem')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('窄版 SDK 複製場次時可選取 TSV 備用，原稿維持原順序', async ({ page }, info) => {
  const errors = await openAgenda(page, [
    { time: '14:00', title: 'Ink demonstration', description: '=1+2' },
    {
      time: '09:00',
      title: 'Studio tour',
      description: 'Meet in the courtyard.\nBring a notebook.',
    },
  ])
  const before = await page.evaluate(() =>
    JSON.stringify((window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON()),
  )
  await page.evaluate(() => {
    if (navigator.clipboard)
      Object.defineProperty(navigator.clipboard, 'writeText', {
        value: () => Promise.reject(new DOMException('Blocked for this test', 'NotAllowedError')),
      })
  })
  const trigger = page.getByRole('button', { name: 'Copy or download sessions', exact: true })
  await trigger.tap()
  const dialog = page.getByRole('dialog', { name: 'Copy or download sessions', exact: true })
  const copy = dialog.getByRole('button', { name: 'Copy', exact: true })
  const include = dialog.getByRole('checkbox', { name: 'Include column headers', exact: true })
  const preview = dialog.getByRole('list', { name: 'Preview of the first 2 sessions', exact: true })
  await expect(copy).toBeFocused()
  await expect(include).toBeChecked()
  await expect(preview.getByRole('listitem').first()).toContainText('14:00 · Ink demonstration')
  await expect(preview.getByRole('listitem').last()).toContainText('09:00 · Studio tour')
  await expect(dialog.getByText(/leading apostrophe/)).toBeVisible()
  expect((await copy.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  if (info.project.name === 'chromium')
    await info.attach('sdk-agenda-export-320', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await include.uncheck()
  await copy.tap()
  const output = dialog.getByRole('textbox', { name: 'Spreadsheet text', exact: true })
  await expect(output).toBeFocused()
  await expect(output).toHaveValue(
    '14:00\tInk demonstration\t\'=1+2\n09:00\tStudio tour\t"Meet in the courtyard.\nBring a notebook."',
  )
  expect(
    await output.evaluate(
      (input: HTMLTextAreaElement) => input.selectionEnd - input.selectionStart,
    ),
  ).toBe((await output.inputValue()).length)
  await dialog.getByRole('button', { name: 'Close', exact: true }).tap()
  await expect(trigger).toBeFocused()
  expect(
    await page.evaluate(() =>
      JSON.stringify((window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON()),
    ),
  ).toBe(before)
  expect(errors).toEqual([])
})

test('無區塊庫的窄版 SDK 讓圖層和屬性用整列，長名稱可觸控操作', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1')
  const name = 'Evening printmaking workshop'
  await page.evaluate((label) => {
    const sdk = (window as unknown as { __sigil: SigilEditor }).__sigil
    sdk.engine.update('session-1', { name: label })
  }, name)
  const sdk = page.locator('.sigil-sdk')
  const settings = sdk.locator('.sigil-sdk-settings')
  const blocks = sdk.locator('.sigil-sdk-blocks')
  async function expectFullWidth(width: number) {
    await expect(blocks).toBeHidden()
    await expect.poll(async () => (await settings.boundingBox())?.width).toBe(width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await expectFullWidth(320)
  const header = settings.locator('.sigil-sdk-layer-head')
  for (const label of ['Find and replace', 'Image alternative text']) {
    const control = header.getByRole('button', { name: label, exact: true })
    await expect(control).toBeInViewport({ ratio: 1 })
    const bounds = (await control.boundingBox())!
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
  }
  const row = settings.getByRole('treeitem', { name, exact: true })
  await row.scrollIntoViewIfNeeded()
  const label = row.locator('.sigil-layer-label')
  await expect(label).toHaveText(name)
  const lines = await label.evaluate((el) => ({
    height: el.clientHeight,
    content: el.scrollHeight,
    line: Number.parseFloat(getComputedStyle(el).lineHeight),
  }))
  expect(lines.height).toBeGreaterThan(lines.line)
  expect(lines.content).toBeLessThanOrEqual(lines.height + 1)
  if (info.project.name === 'chromium')
    await info.attach('sdk-320-full-width-layers', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })

  const action = (name: string) => row.getByRole('button', { name, exact: true })
  for (const [off, on] of [
    ['Hide', 'Show'],
    ['Lock', 'Unlock'],
  ] as const) {
    const target = action(off)
    const size = (await target.boundingBox())!
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
    await target.tap()
    await expect(action(on)).toHaveAttribute('aria-pressed', 'true')
    await action(on).tap()
    await expect(target).toHaveAttribute('aria-pressed', 'false')
  }
  const search = settings.getByRole('searchbox', { name: 'Search layers', exact: true })
  await search.fill('printmaking')
  await expect(settings.locator('.sigil-layer-search-results')).toBeVisible()
  await expectFullWidth(320)
  await search.press('Enter')
  const title = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="session-1"]')
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  const content = settings.getByRole('textbox', { name: /^Content/ })
  await expect(content).toHaveValue('Evening session')
  await content.fill('Evening printmaking')
  await expect(title).toHaveText('Evening printmaking')
  await expectFullWidth(320)
  await content.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await expect(content).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'chromium')
    await info.attach('sdk-320-full-width-properties', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })

  await sdk.getByRole('button', { name: 'Preview', exact: true }).tap()
  await expect(settings).toBeHidden()
  await sdk.getByRole('button', { name: 'Back to editing', exact: true }).tap()
  await expectFullWidth(320)
  await expect(title).toHaveAttribute('data-sigil-selected', '1')

  await page.setViewportSize({ width: 540, height: 740 })
  await expectFullWidth(540)
  await expect(content).toHaveValue('Evening printmaking')
  expect(errors).toEqual([])
})

test('窄版 SDK 可切到整列屬性並接續原本的圖層搜尋與分欄', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 600 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1&insert-blocks=1')
  const sdk = page.locator('.sigil-sdk')
  const settings = sdk.locator('.sigil-sdk-settings')
  const layerTree = settings.locator('.sigil-sdk-layers')
  const library = sdk.locator('.sigil-sdk-blocks')
  const open = settings.getByRole('button', { name: 'Open component properties', exact: true })
  const back = settings.getByRole('button', { name: 'Back to layers', exact: true })
  const heading = settings.getByRole('heading', { name: 'Properties', exact: true })
  const title = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
  const content = settings.getByRole('textbox', { name: /^Content/ })
  const layerSearch = settings.getByRole('searchbox', { name: 'Search layers', exact: true })

  await expect(open).toBeHidden()
  await library.getByRole('searchbox').fill('Note')
  const hit = (await title.boundingBox())!
  await page.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height / 2)
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  const originalWidth = (await settings.boundingBox())!.width
  expect(originalWidth).toBeLessThan(320)
  await open.tap()
  await expect(heading).toBeFocused()
  await expect(layerTree).toBeHidden()
  await expect(library).toBeHidden()
  await expect.poll(async () => (await settings.boundingBox())?.width).toBe(320)
  await expect(content).toBeInViewport({ ratio: 1 })
  const contentBounds = (await content.boundingBox())!
  expect(contentBounds.width).toBeGreaterThanOrEqual(280)
  expect(contentBounds.height).toBeGreaterThanOrEqual(44)
  const backBounds = (await back.boundingBox())!
  expect(Math.min(backBounds.width, backBounds.height)).toBeGreaterThanOrEqual(44)
  await content.fill('Workshop printmaking')
  await expect(title).toHaveText('Workshop printmaking')

  if (info.project.name === 'chromium')
    await info.attach('sdk-320-properties-view', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  const form = settings.locator('.sigil-sdk-props')
  await form.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await expect(back).toBeInViewport({ ratio: 1 })
  await back.tap()
  await expect(open).toBeFocused()
  await expect.poll(async () => (await settings.boundingBox())?.width).toBe(originalWidth)
  await expect(library.getByRole('searchbox')).toHaveValue('Note')

  await settings.getByRole('button', { name: 'Widen settings', exact: true }).tap()
  await layerSearch.fill('Morning')
  const results = settings.locator('.sigil-layer-search-results')
  await expect(results).toBeVisible()
  async function openFromCommands() {
    await sdk.getByRole('button', { name: 'Search commands', exact: true }).tap()
    const command = page.getByRole('combobox', { name: 'Search commands', exact: true })
    await command.fill('Open component properties')
    await expect(
      page.getByRole('option', { name: 'Open component properties', exact: true }),
    ).toBeVisible()
    await command.press('Enter')
    await expect(heading).toBeFocused()
  }
  await openFromCommands()
  await expect(layerTree).toBeHidden()
  await expect(content).toHaveValue('Workshop printmaking')
  await back.press('Escape')
  await expect(layerSearch).toBeFocused()
  await expect(results).toBeVisible()
  await expect(layerSearch).toHaveValue('Morning')
  await layerSearch.press('Escape')
  await expect(settings.getByRole('button', { name: 'Return to split view' })).toBeVisible()

  await open.tap()
  await addBlockHere(sdk)
  await expect(library.getByRole('combobox', { name: 'Insertion position' })).toBeVisible()
  await expect(settings).toBeHidden()
  await library.getByRole('button', { name: 'Cancel', exact: true }).tap()
  await expect(
    sdk.getByRole('button', { name: 'More component actions', exact: true }),
  ).toBeFocused()
  await expect(back).toBeVisible()
  await sdk.getByRole('button', { name: 'Preview', exact: true }).tap()
  await expect(settings).toBeHidden()
  await sdk.getByRole('button', { name: 'Back to editing', exact: true }).tap()
  await expect(back).toBeVisible()
  await back.focus()
  await page.setViewportSize({ width: 960, height: 600 })
  await expect(back).toBeHidden()
  await expect(open).toBeHidden()
  await expect(heading).toBeFocused()
  await expect(layerTree).toBeVisible()
  await expect(library).toBeVisible()

  await page.setViewportSize({ width: 320, height: 600 })
  await page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    editor.setLocale('zh')
  })
  const openZh = settings.getByRole('button', { name: '開啟元件屬性', exact: true })
  await openZh.tap()
  const backZh = settings.getByRole('button', { name: '返回圖層', exact: true })
  await expect(backZh).toBeVisible()
  await backZh.focus()
  await page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    editor.engine.select(null)
  })
  await expect(openZh).toBeHidden()
  await expect(backZh).toBeHidden()
  await expect(layerTree).toBeVisible()
  await expect(library).toBeVisible()
  expect(errors).toEqual([])
})

test('有區塊庫的窄版 SDK 可展開設定、插入區塊並回到分欄', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1&insert-blocks=1')
  const sdk = page.locator('.sigil-sdk')
  const settings = sdk.locator('.sigil-sdk-settings')
  const library = sdk.locator('.sigil-sdk-blocks')
  const widen = settings.getByRole('button', { name: 'Widen settings', exact: true })
  const split = settings.getByRole('button', { name: 'Return to split view', exact: true })
  const search = library.getByRole('searchbox')
  const layer = settings.getByRole('treeitem', { name: 'Workshop agenda', exact: true })
  const title = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
  const widthOf = async (locator: typeof settings) => (await locator.boundingBox())?.width

  await expect(widen).toHaveAttribute('aria-expanded', 'false')
  expect(await widthOf(settings)).toBeLessThan(320)
  await search.fill('Note')
  await widen.tap()
  await expect(split).toHaveAttribute('aria-expanded', 'true')
  await expect(split).toBeFocused()
  await expect(library).toBeHidden()
  await expect.poll(() => widthOf(settings)).toBe(320)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const bounds = (await split.boundingBox())!
  expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
  if (info.project.name === 'chromium')
    await info.attach('sdk-320-settings-expanded', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })

  await layer.press('Enter')
  const content = settings.getByRole('textbox', { name: /^Content/ })
  await content.fill('Evening workshop')
  await expect(title).toHaveText('Evening workshop')
  await content.press('Escape')
  await expect(split).toHaveAttribute('aria-expanded', 'true')
  await split.press('Escape')
  await expect(widen).toBeFocused()
  await expect(library).toBeVisible()
  await expect(search).toHaveValue('Note')
  await expect(content).toHaveValue('Evening workshop')

  await widen.tap()
  const layerSearch = settings.getByRole('searchbox', { name: 'Search layers', exact: true })
  await layerSearch.fill('Evening')
  await expect(settings.locator('.sigil-layer-search-results')).toBeVisible()
  await addBlockHere(sdk)
  await expect(settings).toBeHidden()
  await expect(library.getByRole('combobox', { name: 'Insertion position' })).toHaveValue('after')
  await expect.poll(() => widthOf(library)).toBe(320)
  await library.getByRole('button', { name: 'Cancel', exact: true }).tap()
  await expect(layerSearch).toHaveValue('Evening')
  await layerSearch.press('Escape')
  await expect(split).toBeVisible()
  await expect(library).toBeHidden()
  await addBlockHere(sdk)
  await expect(library.getByRole('combobox', { name: 'Insertion position' })).toBeVisible()
  await search.fill('Note')
  await library.getByRole('button', { name: 'Insert Note', exact: true }).tap()
  await expect(
    page.frameLocator('.sigil-canvas-iframe').getByText('Bring a notebook'),
  ).toBeVisible()
  await expect(split).toBeVisible()

  await split.tap()
  await expect(widen).toBeFocused()
  await expect(library).toBeVisible()
  await expect(search).toHaveValue('Note')
  const expandLibrary = library.getByRole('button', { name: 'Expand block library', exact: true })
  await expandLibrary.tap()
  await expect(settings).toBeHidden()
  await library.getByRole('button', { name: 'Collapse block library', exact: true }).tap()
  await expect(widen).toHaveAttribute('aria-expanded', 'false')

  await widen.tap()
  await sdk.getByRole('button', { name: 'Preview', exact: true }).tap()
  await expect(settings).toBeHidden()
  await sdk.getByRole('button', { name: 'Back to editing', exact: true }).tap()
  await expect(split).toHaveAttribute('aria-expanded', 'true')
  await split.focus()
  await page.setViewportSize({ width: 900, height: 740 })
  await expect(widen).toBeHidden()
  await expect(settings.getByRole('heading', { name: 'Layers', exact: true })).toBeFocused()
  await expect(library).toBeVisible()
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(widen).toHaveAttribute('aria-expanded', 'false')
  expect(errors).toEqual([])
})

test('窄版 SDK 從畫布和指令直達屬性，返回可接續圖層搜尋', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1&insert-blocks=1&named-link=1')
  const sdk = page.locator('.sigil-sdk')
  const settings = sdk.locator('.sigil-sdk-settings')
  const toolbar = sdk.locator('.sigil-selection-toolbar')
  const search = settings.getByRole('searchbox', { name: 'Search layers' })
  const back = settings.getByRole('button', { name: 'Back to layers', exact: true })
  const results = settings.locator('.sigil-layer-search-results')
  const title = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })

  await settings.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).press('Enter')
  await search.fill('Morning')
  await expect(results).toBeVisible()
  await toolbar.getByRole('button', { name: 'Edit typography', exact: true }).press('Enter')
  const preset = settings.getByRole('combobox', { name: 'Typography preset' })
  await expect(preset).toBeFocused()
  await expect(preset).toBeInViewport({ ratio: 1 })
  expect((await preset.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await expect.poll(async () => (await settings.boundingBox())?.width).toBe(320)
  await expect(results).toBeHidden()
  await preset.selectOption('body')
  await expect(title).toHaveCSS('font-size', '16px')
  const family = settings.getByRole('combobox', { name: 'Font family', exact: true })
  await family.scrollIntoViewIfNeeded()
  await expect(family).toBeInViewport({ ratio: 1 })
  expect((await family.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await family.selectOption({ label: 'Monospace' })
  await expect(title).toHaveCSS('font-family', 'ui-monospace, monospace')
  await family.focus()
  const peek = settings.getByRole('button', { name: 'View canvas', exact: true })
  const resume = sdk.getByRole('button', { name: 'Resume settings', exact: true })
  const scroll = settings.locator('.sigil-sdk-props')
  const savedTop = await scroll.evaluate((el) => el.scrollTop)
  expect(savedTop).toBeGreaterThan(0)
  await peek.tap()
  await expect(settings).toBeHidden()
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  await expect(title).toBeInViewport()
  await expect(resume).toBeFocused()
  await resume.press('Enter')
  await expect(family).toBeFocused()
  expect(Math.abs((await scroll.evaluate((el) => el.scrollTop)) - savedTop)).toBeLessThanOrEqual(1)
  await peek.tap()
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('sdk-settings-peek-320.png') })
  await resume.tap()
  await expect(peek).toBeFocused()
  expect(Math.abs((await scroll.evaluate((el) => el.scrollTop)) - savedTop)).toBeLessThanOrEqual(1)
  const fluid = settings.getByRole('button', { name: 'Fluid font size', exact: true })
  await fluid.tap()
  const fluidDialog = page.getByRole('dialog', { name: 'Fluid font size', exact: true })
  const narrow = fluidDialog.getByRole('spinbutton', { name: 'Narrow viewport (px)', exact: true })
  await expect(narrow).toBeFocused()
  await expect(fluidDialog).toBeInViewport({ ratio: 1 })
  expect((await narrow.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const previewPage = fluidDialog.getByRole('button', { name: 'Preview page layout', exact: true })
  await fluidDialog.getByRole('spinbutton', { name: 'Wide viewport (px)', exact: true }).fill('900')
  await previewPage.tap()
  const layout = page.getByRole('dialog', { name: 'Fluid font layout', exact: true })
  const heading = layout.frameLocator('iframe').getByRole('heading', { name: 'Workshop agenda' })
  await expect(heading).toHaveCSS('font-size', '16px')
  const override = layout.getByText('Mobile font size declarations take precedence at this width.')
  await expect(override).toBeVisible()
  await layout
    .getByRole('combobox', { name: 'Preview device', exact: true })
    .selectOption('desktop')
  await expect(override).toBeHidden()
  await expect(heading).toHaveCSS('font-size', '32px')
  await layout.getByRole('button', { name: 'Before', exact: true }).tap()
  await expect(heading).toHaveCSS('font-size', '16px')
  await layout.getByRole('button', { name: 'After', exact: true }).tap()
  await expect(heading).toHaveCSS('font-size', '32px')
  await expect(layout).toBeInViewport({ ratio: 1 })
  expect(await layout.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await expect(layout.locator('iframe')).toHaveAttribute('sandbox', 'allow-same-origin')
  await layout.getByRole('combobox', { name: 'Preview device', exact: true }).selectOption('mobile')
  await expect(override).toBeVisible()
  if (info.project.name === 'chromium') {
    await page.screenshot({ path: info.outputPath('fluid-font-layout-320.png') })
  }
  await layout.getByRole('button', { name: 'Back to fluid font size', exact: true }).tap()
  await expect(previewPage).toBeFocused()
  await fluidDialog.getByRole('button', { name: 'Cancel', exact: true }).tap()
  await expect(fluid).toBeFocused()
  await expect(title).toHaveCSS('font-size', '16px')
  if (info.project.name === 'chromium')
    await info.attach('sdk-320-canvas-typography', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await back.tap()
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('Morning')
  await expect(results).toBeVisible()

  await sdk.getByRole('button', { name: 'Search commands', exact: true }).tap()
  const command = page.getByRole('combobox', { name: 'Search commands', exact: true })
  await command.fill('Find style fields')
  await command.press('Enter')
  const styleSearch = settings.getByRole('searchbox', { name: 'Find style fields' })
  await expect(styleSearch).toBeFocused()
  await expect(styleSearch).toBeInViewport({ ratio: 1 })
  await styleSearch.fill('font size')
  await styleSearch.press('Enter')
  await expect(settings.getByLabel('Font size', { exact: true })).toBeFocused()
  await back.press('Escape')
  await expect(search).toHaveValue('Morning')

  const more = toolbar.getByRole('button', { name: 'More component actions', exact: true })
  await more.tap()
  await toolbar.getByRole('button', { name: 'Open component properties', exact: true }).tap()
  await expect(settings.getByRole('heading', { name: 'Properties', exact: true })).toBeFocused()
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  await back.tap()
  await expect(search).toHaveValue('Morning')

  await search.fill('Sign-up details')
  await search.press('Enter')
  const link = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="outbound"]')
  await expect(link).toHaveAttribute('data-sigil-selected', '1')
  await search.fill('Morning')
  await toolbar.getByRole('button', { name: 'Edit link', exact: true }).tap()
  const linkKind = settings.getByRole('combobox', { name: 'Link type' })
  await expect(linkKind).toBeFocused()
  await expect(linkKind).toBeInViewport({ ratio: 1 })
  expect((await linkKind.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('session-1', { attributes: { id: 'evening' }, hiddenOn: ['tablet', 'mobile'] })
  })
  const address = settings.getByRole('textbox', { name: 'Link address', exact: true })
  await address.fill('#evening')
  await expect(address).toHaveAccessibleDescription(
    'The new destination is hidden on Tablet, Mobile.',
  )
  await expect(link).toHaveAttribute('href', '#fees')
  await address.press('Enter')
  await expect(link).toHaveAttribute('href', '#evening')
  await expect(address).toHaveAccessibleDescription('This destination is hidden on Tablet, Mobile.')
  await back.tap()
  await expect(search).toHaveValue('Morning')
  const sandboxDenial =
    "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
  expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
})

test('窄版 SDK 的圖片工具可直接修改構圖和圖片連結', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1&insert-blocks=1&image-width=1')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('session-1', { attributes: { id: 'evening' }, hiddenOn: ['mobile'] })
  })
  const sdk = page.locator('.sigil-sdk')
  const settings = sdk.locator('.sigil-sdk-settings')
  const toolbar = sdk.locator('.sigil-selection-toolbar')
  const search = settings.getByRole('searchbox', { name: 'Search layers' })
  const back = settings.getByRole('button', { name: 'Back to layers', exact: true })
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const photo = frame.locator('[data-sigil-id="cover-photo"]')

  await search.fill('Workshop cover')
  await settings.locator('[data-layer-result="cover-photo"]').press('Enter')
  await expect(photo).toHaveAttribute('data-sigil-selected', '1')
  await search.fill('Morning')
  await toolbar.getByRole('button', { name: 'Adjust image framing', exact: true }).press('Enter')
  const composition = settings.getByRole('group', { name: 'Image framing', exact: true })
  await expect(composition).toBeFocused()
  const ratio = composition.getByRole('combobox', { name: 'Frame ratio' })
  await expect(ratio).toBeInViewport({ ratio: 1 })
  await ratio.selectOption('4 / 3')
  await expect(photo).toHaveCSS('aspect-ratio', '4 / 3')
  await back.tap()
  await expect(search).toHaveValue('Morning')

  await toolbar.getByRole('button', { name: 'Image link', exact: true }).tap()
  const linkGroup = settings.locator('.sigil-image-link-field')
  const address = linkGroup.getByRole('textbox', { name: 'Image link', exact: true })
  await expect(address).toHaveValue('/registration')
  await expect(address).toBeFocused()
  await expect(address).toBeInViewport({ ratio: 1 })
  await address.fill('/new-registration')
  await linkGroup.getByRole('button', { name: 'Apply', exact: true }).tap()
  await expect(frame.locator('[data-sigil-id="cover-link"]')).toHaveAttribute(
    'href',
    '/new-registration',
  )
  const naming = linkGroup.locator('.sigil-link-name-field')
  await naming.locator('summary').tap()
  const name = naming.getByRole('textbox', { name: 'Custom link name', exact: true })
  await name.fill('Register for the workshop')
  await naming.getByRole('button', { name: 'Apply name', exact: true }).tap()
  await expect(
    frame.getByRole('link', { name: 'Register for the workshop', exact: true }),
  ).toHaveAttribute('href', '/new-registration')
  await toolbar.getByRole('button', { name: 'Image link', exact: true }).tap()
  await expect(address).toBeFocused()
  await expect(address).toBeInViewport({ ratio: 1 })
  const previewWarning = 'The new destination is hidden on Mobile.'
  await address.fill('#evening')
  await expect(address).toHaveAccessibleDescription(previewWarning)
  const availability = linkGroup.locator('.sigil-link-availability')
  await expect(availability).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'webkit') {
    await page.screenshot({ path: info.outputPath('image-link-availability.png') })
  }
  const cover = frame.locator('[data-sigil-id="cover-link"]')
  await expect(cover).toHaveAttribute('href', '/new-registration')
  await linkGroup.getByRole('button', { name: 'Apply', exact: true }).tap()
  await expect(cover).toHaveAttribute('href', '#evening')
  await expect(availability).toHaveText('This destination is hidden on Mobile.')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('session-1', { hiddenOn: [] })
  })
  await expect(availability).toBeHidden()
  await back.tap()
  await expect(search).toHaveValue('Morning')
  expect(errors).toEqual([])
})
