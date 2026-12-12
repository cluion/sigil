import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

for (const studio of [true, false]) {
  for (const touch of [false, true]) {
    test.describe(`${studio ? 'Studio' : 'SDK'} ${touch ? '320 px' : 'keyboard'}`, () => {
      test.use({ viewport: { width: touch ? 320 : 1360, height: 810 }, hasTouch: touch })
      test('starts an empty page from the canvas with a block, an image, pasted text, or a layout', async ({
        page,
      }, info) => {
        const errors = await prepareDemo(page)
        if (studio) {
          await page.addInitScript(() => {
            localStorage.setItem(
              'sigil-demo-activity-v1',
              JSON.stringify({ version: 1, root: { id: 'starting-page', type: 'section' } }),
            )
          })
          await page.goto('/activity/')
        } else {
          await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
          await page.evaluate(() => {
            const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
            engine.update(engine.getTree().id, { children: [] })
            engine.select(null)
          })
        }
        const use = (control: Locator) =>
          touch ? control.tap({ timeout: 10_000 }) : control.press('Enter', { timeout: 10_000 })
        const button = (scope: Page | Locator, en: string, zh: string) =>
          scope.getByRole('button', { name: studio ? zh : en, exact: true })
        const canvas = page.frameLocator('.sigil-canvas-iframe')
        const guide = page.getByRole('region', {
          name: studio ? '開始編排頁面' : 'Start your page',
        })
        const add = button(guide, 'Add the first block', '加入第一個區塊')
        const addImage = button(guide, 'Add the first image', '加入第一張圖片')
        const pasteText = button(guide, 'Paste text', '貼上文字')
        const startLayout = button(guide, 'Start with a layout', '從起始版型開始')
        const selected = canvas.locator('[data-sigil-selected="1"]')
        const undo = async () => {
          if (studio) {
            const more = button(page, 'More tools', '更多工具')
            if (touch && (await more.getAttribute('aria-expanded')) !== 'true') await use(more)
            await use(button(page, 'Undo', '復原'))
            if (touch && (await more.getAttribute('aria-expanded')) === 'true') await use(more)
          } else
            await page.evaluate(() =>
              (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
            )
        }
        await expect(guide).toBeVisible()
        for (const action of [startLayout, add, pasteText, addImage]) {
          await expect(action).toBeInViewport({ ratio: 0.99 })
          const bounds = (await action.boundingBox())!
          expect(bounds.height).toBeGreaterThanOrEqual(44)
        }
        if (info.project.name === 'chromium' && touch)
          await info.attach(studio ? 'empty-studio-320' : 'empty-sdk-320', {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
        await use(button(page, 'Preview', '預覽'))
        await expect(guide).toBeHidden()
        await use(button(page, 'Back to editing', '編輯'))
        await expect(guide).toBeVisible()

        const library = page.locator('.sigil-blocks-panel')
        const search = library.getByRole('searchbox', {
          name: studio ? '搜尋區塊' : 'Search blocks',
        })
        await use(add)
        await expect(search).toBeFocused()
        await search.press('Escape')
        await expect(add).toBeFocused()
        await use(add)
        await search.fill(studio ? '標題' : 'Note')
        await use(
          library.getByRole('button', { name: studio ? '插入 標題' : 'Insert Note', exact: true }),
        )
        await expect(selected).toHaveText(studio ? '標題' : 'Bring a notebook')
        await expect(guide).toBeHidden()
        await expect(
          page.getByRole('toolbar', { name: studio ? '元件操作' : 'Component actions' }),
        ).toBeFocused()
        await undo()
        await expect(guide).toBeVisible()

        await page.route('**/empty-guide-photo.svg', (route) =>
          route.fulfill({
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"><path fill="#4f46e5" d="M0 0h64v48H0z"/></svg>',
          }),
        )
        await use(addImage)
        const picker = page.getByRole('dialog', {
          name: studio ? '在此插入圖片' : 'Insert image here',
        })
        await expect(picker).toBeVisible()
        await use(button(picker, 'Close', '關閉'))
        await expect(addImage).toBeFocused()
        await use(addImage)
        const url = studio ? '圖片網址' : 'Image URL'
        await use(picker.getByRole('tab', { name: url, exact: true }))
        await picker.getByRole('textbox', { name: url, exact: true }).fill('/empty-guide-photo.svg')
        await picker
          .getByRole('textbox', { name: studio ? '替代文字' : 'Alternative text', exact: true })
          .fill('Workshop cover')
        await use(button(picker, 'Preview image', '預覽圖片'))
        const insert = button(picker, 'Insert image', '插入圖片')
        await expect(insert).toBeEnabled()
        await use(insert)
        await expect(picker).toBeHidden()
        await expect(canvas.locator('img[alt="Workshop cover"]')).toHaveJSProperty(
          'naturalWidth',
          64,
        )
        await expect(guide).toBeHidden()
        await undo()
        await expect(guide).toBeVisible()

        const libraryVisible = await library.isVisible()
        await use(pasteText)
        const importText = page.locator('dialog.sigil-block-batch-dialog')
        const text = importText.getByRole('textbox', {
          name: studio ? '要加入的文字' : 'Text to add',
        })
        await expect(text).toBeFocused()
        expect(await library.isVisible()).toBe(libraryVisible)
        await text.fill('Discard this draft')
        await use(button(importText, 'Cancel', '取消'))
        await expect(importText).toBeHidden()
        await expect(pasteText).toBeFocused()

        await use(pasteText)
        await expect(text).toHaveValue('')
        await text.fill('## Workshop notes\n\nBring a **notebook**.\n\n- Check in\n- Find a seat')
        const markdown = importText.getByRole('checkbox', {
          name: studio ? '辨識 Markdown 格式' : 'Recognize Markdown formatting',
        })
        if (touch) await markdown.tap()
        else await markdown.press('Space')
        const addText = button(importText, 'Add to batch', '加入這批')
        await expect(addText).toBeEnabled()
        await use(addText)
        await expect(importText).toHaveAccessibleName(
          studio ? '核對區塊順序' : 'Review block order',
        )
        await use(button(importText, 'Preview layout', '預覽版面'))
        const previewText = importText.frameLocator('iframe')
        await expect(previewText.getByRole('heading', { name: 'Workshop notes' })).toBeVisible()
        await expect(canvas.getByRole('heading', { name: 'Workshop notes' })).toHaveCount(0)
        if (info.project.name === 'chromium' && touch)
          await page.screenshot({
            path: info.outputPath(`paste-empty-canvas-${studio ? 'studio' : 'sdk'}-320.png`),
            animations: 'disabled',
          })
        await use(button(importText, 'Insert together', '一次加入'))
        await expect(importText).toBeHidden()
        await expect(selected).toHaveText('Workshop notes')
        await expect(canvas.locator('p > strong')).toHaveText('notebook')
        await expect(canvas.locator('ul > li')).toHaveText(['Check in', 'Find a seat'])
        await expect(
          page.getByRole('toolbar', { name: studio ? '元件操作' : 'Component actions' }),
        ).toBeFocused()
        await undo()
        await expect(guide).toBeVisible()
        await expect(canvas.getByRole('heading', { name: 'Workshop notes' })).toHaveCount(0)

        await use(startLayout)
        const layout = page.getByRole('dialog', {
          name: studio ? '從起始版型開始' : 'Start with a layout',
        })
        const event = layout.getByRole('radio', { name: studio ? '活動頁' : 'Event page' })
        await expect(event).toBeChecked()
        await expect(event).toBeFocused()
        const customize = layout.getByText(studio ? '自訂版型' : 'Customize layout', {
          exact: true,
        })
        const headline = layout.getByRole('textbox', {
          name: studio ? '主標題' : 'Main heading',
          exact: true,
        })
        const introduction = layout.getByRole('textbox', {
          name: studio ? '開場文字' : 'Introduction',
          exact: true,
        })
        await use(customize)
        await headline.fill('Discard this draft')
        await use(button(layout, 'Cancel', '取消'))
        await expect(startLayout).toBeFocused()

        const canvasWidth = () =>
          page.locator('.sigil-canvas-iframe').evaluate((iframe) => iframe.clientWidth)
        const initialWidth = await canvasWidth()
        await use(startLayout)
        const previewFrame = layout.locator('iframe[sandbox]')
        await expect(previewFrame).toHaveAttribute('sandbox', 'allow-same-origin')
        const preview = previewFrame.contentFrame()
        const previewDevice = layout.getByRole('combobox', {
          name: studio ? '預覽裝置' : 'Preview device',
        })
        await expect(preview.getByRole('heading', { level: 1 })).toHaveText(
          studio ? '週末手作工作坊' : 'Weekend craft workshop',
        )
        await expect(headline).toBeHidden()
        if (touch) await layout.getByText(studio ? '作品集' : 'Portfolio', { exact: true }).tap()
        else await event.press('ArrowRight')
        const portfolioTitle = studio ? '設計作品集' : 'Design portfolio'
        await expect(preview.getByRole('heading', { level: 1 })).toHaveText(portfolioTitle)
        const cards = preview
          .getByRole('heading', { name: studio ? '展覽識別' : 'Exhibition identity', exact: true })
          .locator('xpath=../..')
        const columns = () =>
          cards.evaluate(
            (element) => getComputedStyle(element).gridTemplateColumns.split(' ').length,
          )
        for (const [device, expected] of [
          ['desktop', 3],
          ['tablet', 2],
          ['mobile', 1],
        ] as const) {
          await previewDevice.selectOption(device)
          await expect.poll(columns).toBe(expected)
        }
        const article = layout.getByRole('radio', { name: studio ? '文章' : 'Article' })
        const portfolio = layout.getByRole('radio', { name: studio ? '作品集' : 'Portfolio' })
        if (touch) await layout.getByText(studio ? '文章' : 'Article', { exact: true }).tap()
        else await portfolio.press('ArrowRight')
        await expect(article).toBeChecked()
        await expect(preview.getByRole('heading', { level: 1 })).toHaveText(
          studio ? '沿著河岸散步' : 'A walk along the river',
        )
        if (touch) await layout.getByText(studio ? '作品集' : 'Portfolio', { exact: true }).tap()
        else await article.press('ArrowLeft')
        await expect(portfolio).toBeChecked()
        await expect(previewDevice).toHaveValue('mobile')
        await expect.poll(columns).toBe(1)

        await use(customize)
        await expect(headline).toHaveValue(portfolioTitle)
        const about = layout.getByRole('checkbox', {
          name: studio ? '關於我' : 'About me',
          exact: true,
        })
        const insertLayout = button(layout, 'Insert layout', '插入版型')
        const chosenTitle = studio ? '河岸設計 <作品集>' : 'River studio <portfolio>'
        const chosenIntro = studio
          ? '從研究到實作的三個專案。'
          : 'Three projects from research to launch.'
        await headline.fill('  ')
        await expect(headline).toHaveAccessibleDescription(
          studio ? '請輸入主標題。' : 'Enter a main heading.',
        )
        await expect(insertLayout).toBeDisabled()
        await headline.fill(chosenTitle)
        await introduction.fill(chosenIntro)
        if (touch) await about.tap()
        else await about.press('Space')
        await expect(about).not.toBeChecked()
        await expect(preview.getByRole('heading', { level: 1 })).toHaveText(chosenTitle)
        await expect(preview.getByText(chosenIntro, { exact: true })).toBeVisible()
        await expect(
          preview.getByRole('heading', { name: studio ? '關於我' : 'About me' }),
        ).toHaveCount(0)

        if (touch) await layout.getByText(studio ? '文章' : 'Article', { exact: true }).tap()
        else await portfolio.press('ArrowRight')
        const introDefault = await introduction.inputValue()
        await introduction.fill('')
        await expect(preview.getByText(introDefault, { exact: true })).toHaveCount(0)
        await use(button(layout, 'Reset layout content', '還原版型內容'))
        await expect(headline).toBeFocused()
        await expect(introduction).toHaveValue(introDefault)
        if (touch) await layout.getByText(studio ? '作品集' : 'Portfolio', { exact: true }).tap()
        else await article.press('ArrowLeft')
        await expect(headline).toHaveValue(chosenTitle)
        await expect(about).not.toBeChecked()
        await expect(previewDevice).toHaveValue('mobile')
        await expect(canvas.getByRole('heading', { name: portfolioTitle })).toHaveCount(0)
        await expect(canvas.getByRole('heading', { name: chosenTitle })).toHaveCount(0)
        await expect.poll(canvasWidth).toBe(initialWidth)
        if (info.project.name === 'chromium' && touch)
          await page.screenshot({
            path: info.outputPath(`customized-layout-${studio ? 'studio' : 'sdk'}-320.png`),
            animations: 'disabled',
          })
        await use(insertLayout)
        await expect(layout).toBeHidden()
        await expect(selected).toHaveText(chosenTitle)
        await expect(canvas.getByText(chosenIntro, { exact: true })).toBeVisible()
        await expect(canvas.getByRole('heading', { level: 2 })).toHaveText(
          studio ? '精選作品' : 'Selected work',
        )
        await expect(
          page.getByRole('toolbar', { name: studio ? '元件操作' : 'Component actions' }),
        ).toBeFocused()
        await undo()
        await expect(guide).toBeVisible()
        await expect(canvas.getByRole('heading', { name: chosenTitle })).toHaveCount(0)
        const sandboxDenial =
          "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
        expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
      })
    })
  }
}

test('pasted text asks for confirmation if content arrives on the previously empty page', async ({
  page,
}) => {
  await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: [] })
  })
  const guide = page.getByRole('region', { name: 'Start your page' })
  await guide.getByRole('button', { name: 'Paste text', exact: true }).press('Enter')
  const batch = page.locator('dialog.sigil-block-batch-dialog')
  await batch.getByRole('textbox', { name: 'Text to add' }).fill('Keep my writing.')
  await batch.getByRole('button', { name: 'Add to batch', exact: true }).press('Enter')
  const apply = batch.getByRole('button', { name: 'Insert together', exact: true })
  await expect(apply).toBeEnabled()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert(engine.getTree().id, {
      id: 'host-paragraph',
      type: 'text',
      content: 'Host update',
    })
  })
  await expect(apply).toBeDisabled()
  await expect(batch.getByRole('alert')).toContainText('The insertion position changed.')
  await batch.getByRole('button', { name: 'Confirm current position' }).press('Enter')
  await expect(apply).toBeEnabled()
  await apply.press('Enter')
  await expect(batch).toBeHidden()
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const hostParagraph = frame.locator('[data-sigil-id="host-paragraph"]')
  await expect(hostParagraph).toHaveText('Host update')
  await expect(hostParagraph.locator('+ p')).toHaveText('Keep my writing.')
})

test('320 px Studio imports Markdown only after confirming replacement of text already typed', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 810 })
  const errors = await prepareDemo(page)
  await page.addInitScript(() => {
    localStorage.setItem(
      'sigil-demo-activity-v1',
      JSON.stringify({ version: 1, root: { id: 'starting-page', type: 'section' } }),
    )
  })
  await page.goto('/activity/')
  const guide = page.getByRole('region', { name: '開始編排頁面' })
  await guide.getByRole('button', { name: '貼上文字', exact: true }).click()
  const batch = page.locator('dialog.sigil-block-batch-dialog')
  const choose = batch.getByRole('button', { name: '選擇檔案', exact: true })
  const text = batch.getByRole('textbox', { name: '要加入的文字' })
  const markdown = '## 活動備忘\n\n攜帶 **識別證**。\n\n<b>這行保留為文字</b>'
  const file = {
    name: '活動備忘.markdown',
    mimeType: 'text/markdown',
    buffer: Buffer.from(markdown),
  }
  const chooseFile = async () => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), choose.click()])
    await chooser.setFiles(file)
  }
  await text.fill('已輸入的原稿')
  await chooseFile()
  const keep = batch.getByRole('button', { name: '保留目前文字' })
  await expect(keep).toBeVisible()
  await expect(text).toHaveValue('已輸入的原稿')
  await keep.click()
  await expect(choose).toBeFocused()
  await chooseFile()
  await batch.getByRole('button', { name: '使用檔案文字' }).click()
  await expect(text).toBeFocused()
  await expect(text).toHaveValue(markdown)
  await expect(batch.getByRole('checkbox', { name: '辨識 Markdown 格式' })).toBeChecked()
  if (info.project.name === 'chromium') {
    await choose.scrollIntoViewIfNeeded()
    await page.screenshot({
      path: info.outputPath('markdown-file-draft-320.png'),
      animations: 'disabled',
    })
  }
  await batch.getByRole('button', { name: '加入這批', exact: true }).click()
  const frame = page.frameLocator('.sigil-canvas-iframe')
  await expect(frame.getByRole('heading', { name: '活動備忘' })).toHaveCount(0)
  await batch.getByRole('button', { name: '一次加入' }).click()
  await expect(batch).toBeHidden()
  await expect(frame.getByRole('heading', { name: '活動備忘', level: 2 })).toBeVisible()
  await expect(frame.locator('p > strong')).toHaveText('識別證')
  await expect(frame.getByText('<b>這行保留為文字</b>', { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('SDK validates dropped text files and previews a CSV table before adding it', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: [] })
  })
  const guide = page.getByRole('region', { name: 'Start your page' })
  await guide.getByRole('button', { name: 'Paste text', exact: true }).press('Enter')
  const batch = page.locator('dialog.sigil-block-batch-dialog')
  const area = batch.locator('.sigil-block-batch-text')
  const status = area.locator('.sigil-block-batch-text-file').getByRole('status')
  const text = batch.getByRole('textbox', { name: 'Text to add' })
  async function drop(files: { name: string; source: string | number[] }[]) {
    const dataTransfer = await page.evaluateHandle((files) => {
      const transfer = new DataTransfer()
      for (const { name, source } of files) {
        const bytes = typeof source === 'string' ? source : new Uint8Array(source)
        transfer.items.add(new File([bytes], name))
      }
      return transfer
    }, files)
    try {
      await text.dispatchEvent('dragenter', { dataTransfer })
      await expect(area).toHaveAttribute('data-file-drag', '')
      await text.dispatchEvent('drop', { dataTransfer })
      await expect(area).not.toHaveAttribute('data-file-drag')
    } finally {
      await dataTransfer.dispose()
    }
  }
  await text.fill('Keep this draft')
  await drop([{ name: 'page.html', source: '<h1>Ignore</h1>' }])
  await expect(status).toContainText('Choose a TXT, Markdown, CSV, or TSV file.')
  await drop([{ name: 'bad.txt', source: [255, 127] }])
  await expect(status).toContainText('The file encoding could not be read.')
  await drop([
    { name: 'one.txt', source: '1' },
    { name: 'two.txt', source: '2' },
  ])
  await expect(status).toHaveText('Load one file at a time.')
  await area.locator('input[type=file]').setInputFiles({
    name: 'too-long.txt',
    mimeType: 'text/plain',
    buffer: Buffer.alloc(256 * 1024 + 1, 'a'),
  })
  await expect(status).toHaveText('Choose a file up to 256 KiB.')
  await expect(text).toHaveValue('Keep this draft')

  await text.fill('')
  const csv = 'Session,Venue\nWoodcut,"Room 2, South"\nPrint Lab,Studio'
  await drop([{ name: 'workshops.csv', source: csv }])
  await expect(status).toHaveText('Loaded “workshops.csv”')
  await expect(batch.getByRole('combobox', { name: 'Paste format' })).toHaveValue('csv')
  await expect(batch.getByRole('textbox', { name: 'Spreadsheet data' })).toHaveValue(csv)
  const add = batch.getByRole('button', { name: 'Add to batch', exact: true })
  await expect(add).toBeEnabled()
  await add.press('Enter')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  await expect(frame.getByRole('table')).toHaveCount(0)
  await batch.getByRole('button', { name: 'Insert together', exact: true }).press('Enter')
  await expect(frame.getByRole('columnheader', { name: 'Venue' })).toBeVisible()
  await expect(frame.getByRole('cell', { name: 'Room 2, South' })).toBeVisible()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
  )
  await expect(guide).toBeVisible()
  await expect(frame.getByRole('table')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a starting layout cannot overwrite a page that changes while its preview is open', async ({
  page,
}) => {
  await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: [] })
  })
  await page.getByRole('button', { name: 'Start with a layout' }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Start with a layout' })
  await expect(dialog.getByRole('button', { name: 'Insert layout' })).toBeEnabled()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert(engine.getTree().id, { id: 'host-edit', type: 'text', content: 'Host update' })
  })
  await expect(dialog.getByRole('button', { name: 'Insert layout' })).toBeDisabled()
  await expect(dialog.getByRole('status').filter({ hasText: 'The page changed.' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).press('Enter')
  await expect(dialog).toBeHidden()
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  await expect(canvas.getByText('Host update')).toBeVisible()
  await expect(canvas.getByRole('heading', { level: 1 })).toHaveCount(0)
})
