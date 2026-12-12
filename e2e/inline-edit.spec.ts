import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const frame = (page: Page) => page.frameLocator('iframe[title="編輯畫布"]')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const title = (page: Page) => frame(page).locator('[data-sigil-id="activity-title"]')
const signup = (page: Page) => frame(page).locator('a[href="#event-info"]')
const editing = (page: Page) => page.getByRole('group', { name: '正在編輯文字', exact: true })
const edit = (page: Page) =>
  page
    .getByRole('toolbar', { name: '元件操作', exact: true })
    .getByRole('button', { name: '編輯文字', exact: true })

test('SDK edits a button destination and leaves controls with a host action as buttons', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?button-links')
  const action = page.locator('.sigil-selection-toolbar').getByRole('button', { name: 'Edit link' })
  const tree = page.getByRole('tree', { name: 'Layers', exact: true })
  const source = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('[data-sigil-id="button-contact"]')
  await tree
    .getByRole('treeitem', { name: 'Open the registration dialog', exact: true })
    .press('Enter')
  await expect(action).toBeHidden()
  await tree.getByRole('treeitem', { name: 'Contact the workshop', exact: true }).press('Enter')
  await action.press('Enter')
  const kind = page.getByRole('combobox', { name: 'Link type', exact: true })
  await expect(kind).toBeFocused()
  await kind.selectOption('email')
  const email = page.getByRole('textbox', { name: 'Email address', exact: true })
  await email.fill('studio@example.org')
  await email.press('Enter')
  await expect(source).toHaveAttribute('href', 'mailto:studio@example.org')
  await expect(email).toBeFocused()

  await kind.selectOption('url')
  const address = page.getByRole('textbox', { name: 'Link address', exact: true })
  await address.fill('/workshop')
  await address.press('Enter')
  const newTab = page.getByRole('checkbox', { name: 'Open in a new tab', exact: true })
  await newTab.press('Space')
  await expect(source).toHaveAttribute('target', '_blank')
  await expect(source).toHaveAttribute('rel', 'noopener')
  await page.getByLabel('Link to section', { exact: true }).selectOption('heading')
  const reveal = page.getByRole('button', { name: 'Show section on canvas', exact: true })
  await reveal.press('Enter')
  await expect(
    page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]'),
  ).toHaveAttribute('data-sigil-selected', '1')
  await page.getByRole('button', { name: 'Back to link source', exact: true }).press('Enter')
  await expect(source).toHaveAttribute('data-sigil-selected', '1')
  await expect(reveal).toBeFocused()
  await page
    .getByRole('button', { name: 'Remove link and restore button', exact: true })
    .press('Enter')
  await expect(source).toHaveAttribute('type', 'button')
  await expect(source).not.toHaveAttribute('href')
  await expect(source).not.toHaveAttribute('target')
  await expect(kind).toBeFocused()
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px touch' : 'Desktop keyboard', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 650 : 900 },
      hasTouch: touch,
    })
    test('counts the inline draft and selected Unicode text as visible characters', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const original = '中文 👩🏽‍💻 e\u0301'
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections&theme=dark' : '/')
      await page.evaluate((content) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'draft-copy',
              type: 'text',
              tagName: 'p',
              content,
              style: { 'white-space': 'pre-wrap', padding: '8px' },
            },
          ],
        })
        engine.select('draft-copy')
      }, original)
      const source = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="draft-copy"]')
      const label = (zh: string, en: string) => (touch ? en : zh)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const counts = page.getByRole('group', {
        name: label('文字統計', 'Text counts'),
        exact: true,
      })
      const metric = (zh: string, en: string) => counts.getByText(label(zh, en), { exact: true })
      await use(button(page, label('編輯文字', 'Edit text')))
      await expect(source).toBeFocused()
      await expect(metric('草稿 6 字元 · 2 詞', 'Draft 6 characters · 2 words')).toBeVisible()

      await source.press('ArrowRight')
      await expect(counts.getByText(touch ? /^Selected / : /^已選取 /)).toBeHidden()
      await source.press('Enter')
      await page.keyboard.insertText('Go')
      await expect(metric('草稿 9 字元 · 3 詞', 'Draft 9 characters · 3 words')).toBeVisible()

      await source.evaluate((element, offset) => {
        const text = element.firstChild!
        element.ownerDocument.getSelection()!.setBaseAndExtent(text, offset, text, 3)
      }, original.length)
      const selected = metric('已選取 3 字元 · 1 詞', 'Selected 3 characters · 1 word')
      await expect(selected).toBeInViewport({ ratio: 1 })
      await expect(source).toBeFocused()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('inline-text-counts-320.png') })

      await use(button(page, label('取消編輯', 'Cancel editing')))
      await expect(counts).toBeHidden()
      await expect(source).toHaveText(original)
      expect(errors).toEqual([])
    })

    test('merges adjacent paragraphs while preserving the anchor and pending copy', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      const prefix = 'Bring a pencil. '
      const suffix = 'Bring your sketchbook.'
      await page.evaluate((content) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const style = { 'white-space': 'pre-wrap', color: '#1d3557' }
        const attributes = { lang: 'en' }
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'workshop-copy',
              type: 'section',
              children: [
                {
                  id: 'intro-copy',
                  type: 'text',
                  tagName: 'p',
                  content,
                  style,
                  attributes: { ...attributes, id: 'materials' },
                },
                {
                  id: 'continued-copy',
                  type: 'text',
                  tagName: 'p',
                  content: 'Bring paper.',
                  style,
                  attributes,
                },
                {
                  id: 'reception-copy',
                  type: 'text',
                  tagName: 'p',
                  content: 'Meet us at reception.',
                  style,
                  attributes: { ...attributes, id: 'reception' },
                },
              ],
            },
          ],
        })
        engine.select('continued-copy')
      }, prefix)
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const paragraphs = canvas.locator('[data-sigil-id="workshop-copy"] > p')
      const first = canvas.locator('[data-sigil-id="intro-copy"]')
      const second = canvas.locator('[data-sigil-id="continued-copy"]')
      const reception = canvas.locator('#reception')
      const tools = page.getByRole('group', { name: 'Editing text', exact: true })
      const join = tools.getByRole('button', { name: 'Merge into previous paragraph', exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const setCaret = (locator: Locator, offset: number) =>
        locator.evaluate(
          (el, at) => el.ownerDocument.getSelection()!.setPosition(el.firstChild, at),
          offset,
        )
      await use(page.getByRole('button', { name: 'Edit text', exact: true }))
      await expect(second).toBeFocused()
      await second.fill(suffix)
      await expect(join).toBeInViewport({ ratio: 1 })
      await expect(join).toBeEnabled()

      if (touch) {
        await setCaret(second, 7)
        const bounds = (await join.boundingBox())!
        expect(bounds.height).toBeGreaterThanOrEqual(44)
        expect(bounds.width).toBeGreaterThanOrEqual(84)
        if (info.project.name === 'chromium')
          await page.screenshot({ path: info.outputPath('merge-paragraph-320.png') })
        await use(join)
      } else {
        await setCaret(second, 0)
        await second.press('Backspace')
      }
      const merged = prefix + suffix
      await expect(paragraphs).toHaveCount(2)
      await expect(first).toHaveText(merged)
      await expect(first).toHaveAttribute('id', 'materials')
      await expect(first).toBeFocused()
      expect(await first.evaluate((el) => el.ownerDocument.getSelection()!.anchorOffset)).toBe(
        prefix.length,
      )
      await expect(reception).toHaveText('Meet us at reception.')

      await first.press('Control+z')
      await expect(paragraphs).toHaveCount(3)
      await expect(second).toHaveText(suffix)
      await expect(second).toBeFocused()
      expect(await second.evaluate((el) => el.ownerDocument.getSelection()!.anchorOffset)).toBe(
        touch ? 7 : 0,
      )
      if (touch) {
        await setCaret(second, 0)
        const allowed = await second.evaluate((el) =>
          el.dispatchEvent(
            new InputEvent('beforeinput', { inputType: 'deleteContentBackward', cancelable: true }),
          ),
        )
        expect(allowed).toBe(false)
        await expect(paragraphs).toHaveCount(2)
        await expect(first).toHaveText(merged)
      } else {
        await second.press('Alt+Shift+Enter')
        await expect(first).toBeFocused()
        await setCaret(first, prefix.length)
        await first.press('Delete')
        await expect(paragraphs).toHaveCount(2)
        await expect(first).toHaveText(merged)
        await setCaret(first, merged.length)
        await first.press('Delete')
        await expect(paragraphs).toHaveCount(2)
        await expect(reception).toHaveText('Meet us at reception.')
      }
      expect(errors).toEqual([])
    })

    test('splits a paragraph at the caret and restores the pending text in one undo', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      const original = 'Bring your own notebook.'
      const before = 'Bring a sketchbook. '
      const after = 'Bring a pencil.'
      const draft = before + after
      await page.evaluate((content) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'instructions',
              type: 'section',
              children: [
                {
                  id: 'materials',
                  type: 'text',
                  tagName: 'p',
                  name: 'Materials',
                  className: 'materials-copy',
                  attributes: { id: 'materials-list', lang: 'en' },
                  content,
                  style: { color: '#1d3557', 'white-space': 'pre-wrap' },
                  responsiveStyles: { mobile: { 'font-size': '1.2rem' } },
                },
              ],
            },
          ],
        })
        engine.select('materials')
      }, original)
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const paragraphs = canvas.locator('[data-sigil-id="instructions"] > p')
      const first = paragraphs.first()
      const second = paragraphs.nth(1)
      const tools = page.getByRole('group', { name: 'Editing text', exact: true })
      const split = tools.getByRole('button', { name: 'Split paragraph', exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(page.getByRole('button', { name: 'Edit text', exact: true }))
      await expect(first).toBeFocused()
      await expect(split).toBeDisabled()
      await first.fill(draft)
      await first.evaluate((el, offset) => {
        el.ownerDocument.getSelection()!.setPosition(el.firstChild, offset)
      }, before.length)
      await expect(split).toBeEnabled()
      await expect(split).toBeInViewport({ ratio: 1 })
      if (touch && info.project.name === 'chromium') {
        expect((await split.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await page.screenshot({ path: info.outputPath('split-paragraph-320.png') })
      }
      if (touch) await use(split)
      else await first.press('Control+Shift+Enter')
      await expect(paragraphs).toHaveCount(2)
      await expect(first).toHaveText(before.trim())
      await expect(first).toHaveAttribute('id', 'materials-list')
      await expect(second).toHaveText(after)
      await expect(second).toHaveAttribute('lang', 'en')
      await expect(second).toHaveClass('materials-copy')
      await expect(second).not.toHaveAttribute('id', 'materials-list')
      await expect(second).toHaveCSS('color', 'rgb(29, 53, 87)')
      await expect(second).toBeFocused()
      expect(await second.evaluate((el) => el.ownerDocument.getSelection()!.anchorOffset)).toBe(0)
      if (touch) {
        await use(tools.getByRole('button', { name: 'Done editing', exact: true }))
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
        )
      } else await second.press('Control+z')
      await expect(paragraphs).toHaveCount(1)
      await expect(first).toHaveText(draft)
      if (!touch) {
        await expect(first).toBeFocused()
        expect(await first.evaluate((el) => el.ownerDocument.getSelection()!.anchorOffset)).toBe(
          before.length,
        )
        await first.press('Control+Shift+z')
        await expect(second).toHaveText(after)
        await expect(second).toBeFocused()
        await second.evaluate((el) => {
          el.ownerDocument.getSelection()!.setPosition(el.lastChild, el.textContent!.length)
        })
        await second.press('Control+Shift+Enter')
        await expect(paragraphs).toHaveCount(3)
        const empty = paragraphs.last()
        await expect(empty).toBeVisible()
        await expect(empty).toBeFocused()
        await expect(empty).toBeEmpty()
        await empty.fill('Wear an apron.')
        await empty.press('Control+Enter')
        await expect(empty).toHaveText('Wear an apron.')
        await expect(tools).toBeHidden()
      }
      expect(errors).toEqual([])
    })

    test('pastes plain paragraphs at the selection and restores the draft on undo', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'paste-flow',
              type: 'section',
              children: [
                {
                  id: 'paste-source',
                  type: 'text',
                  tagName: 'p',
                  attributes: { id: 'workshop-notes', lang: 'en' },
                  className: 'workspace-copy',
                  content: 'Bring a notebook.',
                  style: { color: '#1d3557' },
                },
                { id: 'after-paste', type: 'text', tagName: 'h2', content: 'What to bring' },
              ],
            },
          ],
        })
        engine.select('paste-source')
      })
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const paragraphs = canvas.locator('[data-sigil-id="paste-flow"] > p')
      const original = paragraphs.first()
      const last = paragraphs.last()
      const draft = 'Notes: replace me. Read more.'
      const start = 'Notes: '.length
      const end = 'Notes: replace me.'.length
      const firstText = 'Materials <b>example</b>'
      const finalText = 'Collect your work.'
      const clipboard = `${firstText}\r\nCheck the list.\r\n \t\r\nChoose a seat.\r\n\r\n${finalText}`
      const edit = page.getByRole('button', { name: 'Edit text', exact: true })
      if (touch) await edit.tap()
      else await edit.press('Enter')
      await original.fill(draft)
      await original.evaluate(
        (el, { start, end }) => {
          el.ownerDocument
            .getSelection()!
            .setBaseAndExtent(el.firstChild!, end, el.firstChild!, start)
        },
        { start, end },
      )
      const handled = await original.evaluate(
        (el, { clipboard, touch }) => {
          const frame = el.ownerDocument.defaultView!
          if (touch) {
            return !el.dispatchEvent(
              new frame.InputEvent('beforeinput', {
                bubbles: true,
                cancelable: true,
                inputType: 'insertFromPaste',
                data: clipboard,
              }),
            )
          }
          const data = new frame.DataTransfer()
          data.setData('text/plain', clipboard)
          const event = new frame.ClipboardEvent('paste', {
            bubbles: true,
            cancelable: true,
            clipboardData: data,
          })
          if (event.clipboardData !== data)
            Object.defineProperty(event, 'clipboardData', { value: data })
          return !el.dispatchEvent(event)
        },
        { clipboard, touch },
      )
      expect(handled).toBe(true)
      const pasted = [
        `Notes: ${firstText}\nCheck the list.`,
        'Choose a seat.',
        `${finalText} Read more.`,
      ]
      const contents = () =>
        paragraphs.evaluateAll((elements) => elements.map((el) => el.textContent))
      await expect.poll(contents).toEqual(pasted)
      await expect(original).toHaveAttribute('id', 'workshop-notes')
      await expect(last).not.toHaveAttribute('id', 'workshop-notes')
      await expect(last).toHaveAttribute('lang', 'en')
      await expect(last).toHaveClass('workspace-copy')
      await expect(last).toHaveCSS('color', 'rgb(29, 53, 87)')
      await expect(paragraphs.locator('b')).toHaveCount(0)
      await expect(canvas.getByRole('heading', { name: 'What to bring' })).toBeVisible()
      await expect(last).toBeFocused()
      expect(await last.evaluate((el) => el.ownerDocument.getSelection()!.anchorOffset)).toBe(
        finalText.length,
      )
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('paste-paragraphs-320.png') })
      const history = async (target: Locator, inputType: 'historyUndo' | 'historyRedo') => {
        if (!touch) {
          await target.press(inputType === 'historyUndo' ? 'Control+z' : 'Control+Shift+z')
          return
        }
        expect(
          await target.evaluate(
            (el, inputType) =>
              !el.dispatchEvent(
                new el.ownerDocument.defaultView!.InputEvent('beforeinput', {
                  bubbles: true,
                  cancelable: true,
                  inputType,
                }),
              ),
            inputType,
          ),
        ).toBe(true)
      }
      await history(last, 'historyUndo')
      await expect.poll(contents).toEqual([draft])
      await expect(original).toBeFocused()
      expect(
        await original.evaluate((el) => {
          const selection = el.ownerDocument.getSelection()!
          return { anchor: selection.anchorOffset, focus: selection.focusOffset }
        }),
      ).toEqual({ anchor: end, focus: start })
      await history(original, 'historyRedo')
      await expect.poll(contents).toEqual(pasted)
      await expect(last).toBeFocused()
      expect(await last.evaluate((el) => el.ownerDocument.getSelection()!.anchorOffset)).toBe(
        finalText.length,
      )
      expect(errors).toEqual([])
    })

    test('applies inline copy and moves through nested text within the starting card', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const node = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      const first = node('copy-title')
      const description = node('copy-description')
      const last = node('copy-action')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'copy-card',
              type: 'section',
              children: [
                { id: 'copy-title', type: 'text', tagName: 'h2', content: 'Workshop registration' },
                { id: 'copy-locked', type: 'text', content: 'Legal notice', locked: true },
                { id: 'copy-hidden', type: 'text', content: 'Internal note', hidden: true },
                {
                  id: 'copy-css-hidden',
                  type: 'text',
                  content: 'Draft caption',
                  style: { display: 'none' },
                },
                { id: 'copy-spacer', type: 'section', style: { 'min-height': '850px' } },
                {
                  id: 'copy-locked-group',
                  type: 'section',
                  locked: true,
                  children: [{ id: 'copy-locked-child', type: 'text', content: 'Fixed notice' }],
                },
                {
                  id: 'copy-hidden-group',
                  type: 'section',
                  style: { display: 'none' },
                  children: [{ id: 'copy-hidden-child', type: 'text', content: 'Hidden note' }],
                },
                {
                  id: 'copy-description-group',
                  type: 'column',
                  style: { display: 'contents' },
                  children: [
                    {
                      id: 'copy-description-inner',
                      type: 'section',
                      children: [
                        {
                          id: 'copy-description',
                          type: 'text',
                          tagName: 'p',
                          content: 'Bring a laptop',
                        },
                      ],
                    },
                  ],
                },
                {
                  id: 'copy-action',
                  type: 'button',
                  tagName: 'a',
                  content: 'Reserve a seat',
                  attributes: { href: '/register' },
                },
              ],
            },
            {
              id: 'different-card',
              type: 'section',
              children: [{ id: 'different-copy', type: 'text', content: 'Another workshop' }],
            },
          ],
        })
        engine.select('copy-title')
      })
      await use(page.getByRole('button', { name: 'Edit text', exact: true }))
      const editing = page.getByRole('group', { name: 'Editing text' })
      const previous = editing.getByRole('button', { name: 'Apply and edit previous text' })
      const next = editing.getByRole('button', { name: 'Apply and edit next text' })
      if (!touch) await expect(page.locator('.sigil-sdk-settings')).toBeVisible()
      await expect(first).toBeFocused()
      await expect(previous).toBeDisabled()
      await expect(next).toHaveAttribute('title', /Bring a laptop/)
      expect((await next.boundingBox())!.height).toBeGreaterThanOrEqual(touch ? 44 : 30)
      if (touch && info.project.name === 'chromium') {
        await info.attach('inline-sibling-navigation-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await first.fill('Register for the workshop')
      if (touch) await use(next)
      else {
        await first.dispatchEvent('compositionstart')
        await expect(next).toBeDisabled()
        await page.keyboard.press('Alt+Enter')
        await expect(first).toBeFocused()
        await first.dispatchEvent('compositionend')
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          const update = engine.update
          engine.update = (id, patch) => {
            if (id === 'copy-title' && patch.content === 'Register for the workshop') {
              engine.update = update
              return
            }
            update.call(engine, id, patch)
          }
        })
        await page.keyboard.press('Alt+Enter')
        await expect(editing.getByRole('status')).not.toBeEmpty()
        await expect(first).toBeFocused()
        await expect(first).toHaveText('Register for the workshop')
        await page.keyboard.press('Alt+Enter')
      }
      await expect(description).toBeFocused()
      await expect(description).toBeInViewport()
      await expect(first).not.toHaveAttribute('contenteditable')
      await expect(first).toHaveText('Register for the workshop')
      await expect(next).toHaveAttribute('title', /Reserve a seat/)
      await expect(previous).toHaveAttribute('title', /Register for the workshop/)
      await description.fill('Bring your laptop')
      if (touch) await use(next)
      else await page.keyboard.press('Alt+Enter')
      await expect(last).toBeFocused()
      await expect(description).toHaveText('Bring your laptop')
      await expect(last).toHaveAttribute('href', '/register')
      await expect(next).toBeDisabled()
      await expect(previous).toBeEnabled()
      expect(await last.evaluate((el) => el.ownerDocument.getSelection()?.toString())).toBe(
        'Reserve a seat',
      )

      await last.fill('Book a seat')
      if (touch) await use(previous)
      else {
        await page.keyboard.press('Alt+Enter')
        await expect(last).toBeFocused()
        await page.keyboard.press('Alt+Shift+Enter')
      }
      await expect(description).toBeFocused()
      await expect(last).toHaveText('Book a seat')
      if (touch) await use(previous)
      else await page.keyboard.press('Alt+Shift+Enter')
      await expect(first).toBeFocused()
      await first.fill('Discard this draft')
      await use(editing.getByRole('button', { name: 'Cancel editing' }))
      await expect(first).toHaveText('Register for the workshop')
      const undo = () =>
        page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
        )
      expect(await undo()).toBe(true)
      await expect(last).toHaveText('Reserve a seat')
      await expect(first).toHaveText('Register for the workshop')
      expect(await undo()).toBe(true)
      await expect(description).toHaveText('Bring a laptop')
      expect(await undo()).toBe(true)
      await expect(first).toHaveText('Workshop registration')
      await expect(node('copy-locked')).toHaveText('Legal notice')
      await expect(node('copy-locked-child')).toHaveText('Fixed notice')
      await expect(node('different-copy')).toHaveText('Another workshop')
      expect(errors).toEqual([])
    })

    test('keeps intentional line breaks when editing a paragraph on the canvas', async ({
      page,
      browser,
    }, info) => {
      const errors = await prepareDemo(page)
      const original = 'Bring your booking confirmation.\nCheck-in opens at 09:00.'
      const updated = original + '\n\nUse the east entrance.'
      const whiteSpace = touch ? 'pre-wrap' : 'pre-line'
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections&theme=dark' : '/')
      await page.evaluate(
        ({ original, whiteSpace }) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, {
            children: [
              {
                id: 'multiline-heading',
                type: 'text',
                tagName: 'h2',
                content: 'Check-in',
                style: { 'white-space': whiteSpace },
              },
              {
                id: 'multiline-copy',
                type: 'text',
                tagName: 'p',
                content: original,
                attributes: { id: 'arrival-instructions' },
                style: { 'white-space': whiteSpace, padding: '8px' },
              },
            ],
          })
          engine.select('multiline-copy')
        },
        { original, whiteSpace },
      )

      const label = (zh: string, en: string) => (touch ? en : zh)
      const launch = button(page, label('編輯文字', 'Edit text'))
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const paragraph = canvas.locator('#arrival-instructions')
      const dock = page.getByRole('group', {
        name: label('正在編輯文字', 'Editing text'),
        exact: true,
      })
      const finish = dock.getByRole('button', {
        name: label('完成編輯', 'Done editing'),
        exact: true,
      })
      const text = () => paragraph.evaluate((element) => element.textContent)
      await use(launch)
      await expect(paragraph).toBeFocused()
      await expect(paragraph).toHaveAttribute('aria-multiline', 'true')
      await expect(paragraph).toHaveAttribute('enterkeyhint', 'enter')
      expect(
        await paragraph.evaluate((el) =>
          el.dispatchEvent(
            new el.ownerDocument.defaultView!.InputEvent('beforeinput', {
              inputType: 'insertFromPaste',
              data: 'Line one\n\nLine two',
              bubbles: true,
              cancelable: true,
            }),
          ),
        ),
      ).toBe(true)
      await expect(dock.getByText(label('Enter 可換行', 'Enter for line break'))).toBeVisible()
      await expect(finish).toHaveAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('Enter')
      await page.keyboard.press('Enter')
      await page.keyboard.insertText('Use the east entrance.')
      await expect(paragraph).toBeFocused()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('editing-multiline-320.png'),
          animations: 'disabled',
        })
      if (touch) await use(finish)
      else await page.keyboard.press('ControlOrMeta+Enter')
      await expect(dock).toBeHidden()
      await expect.poll(text).toBe(updated)
      await expect(paragraph).toHaveCSS('white-space', whiteSpace)

      await use(button(page, label('預覽', 'Preview')))
      await expect.poll(() => paragraph.innerText()).toBe(updated)
      await use(button(page, label('編輯', 'Back to editing')))
      const html = await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML(),
      )
      const file = info.outputPath('arrival.html')
      await mkdir(info.outputDir, { recursive: true })
      await writeFile(file, html)
      const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
      try {
        await reader.route(/^https?:/, (route) => route.abort())
        const exported = await reader.newPage()
        await exported.goto(pathToFileURL(file).href)
        const copy = exported.locator('#arrival-instructions')
        await expect(copy).toHaveCSS('white-space', whiteSpace)
        await expect.poll(() => copy.innerText()).toBe(updated)
      } finally {
        await reader.close()
      }
      const undo = await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      expect(undo).toBe(true)
      await expect.poll(text).toBe(original)

      if (touch)
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(
            'open-component-properties',
          ),
        )
      const content = page.locator('textarea.sigil-text-content')
      await expect(content).toHaveAccessibleName(label('內容', 'Content:'))
      await expect(content).toHaveValue(original)
      await content.fill(updated)
      await expect.poll(text).toBe(updated)
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('properties-multiline-320.png'),
          animations: 'disabled',
        })
      await content.fill(original)
      await expect.poll(text).toBe(original)

      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('multiline-heading'),
      )
      await use(launch)
      const heading = canvas.locator('[data-sigil-id="multiline-heading"]')
      await expect(heading).toHaveAttribute('aria-multiline', 'false')
      await heading.press('Enter')
      await expect(dock).toBeHidden()
      expect(errors).toEqual([])
    })

    test('opens matching addresses from the link field and carries its draft into the batch', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const old = 'https://bookings.example/register?season=spring'
      const next = 'https://bookings.example/register?season=summer'
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections&theme=dark' : '/')
      await page.evaluate((href) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const link = (id: string, content: string, url = href) => ({
          id,
          type: 'text',
          tagName: 'a',
          content,
          attributes: { href: url },
        })
        engine.update(engine.getTree().id, {
          children: [
            {
              ...link('registration', 'Register'),
              attributes: { href, target: '_blank', rel: 'noopener' },
            },
            {
              id: 'event-details',
              type: 'section',
              name: 'Event details',
              children: [link('reserve', 'Reserve a seat'), link('details', 'Event registration')],
            },
            { ...link('footer', 'Footer registration'), hiddenOn: ['mobile'] },
            {
              id: 'archive',
              type: 'section',
              locked: true,
              children: [link('archived', 'Archived link')],
            },
            link('school', 'School bookings', href + '&group=school'),
          ],
        })
        engine.select('registration')
      }, old)
      const run = (id: string) =>
        page.evaluate(
          (id) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(id),
          id,
        )
      if (touch) await run('open-component-properties')
      const t = (zh: string, en: string) => (touch ? en : zh)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const address = page.getByRole('textbox', {
        name: t('連結網址', 'Link address'),
        exact: true,
      })
      const shortcut = button(page, t('更換相同網址', 'Replace matching addresses'))
      const batch = page.getByRole('dialog', {
        name: t('批次更換連結網址', 'Replace link addresses'),
        exact: true,
      })
      const checkbox = (name: string) => batch.getByRole('checkbox', { name, exact: true })
      await address.fill(next)
      await use(shortcut)
      await expect(checkbox(t('選取所有可編輯的連結', 'Select all editable links'))).toBeFocused()
      await expect(checkbox('Archived link')).toBeDisabled()
      await expect(checkbox('School bookings')).toHaveCount(0)
      await expect(checkbox('Footer registration')).toBeChecked()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('matching-addresses-320.png'),
          animations: 'disabled',
        })
      if (touch) await use(batch.getByRole('button', { name: 'Close', exact: true }))
      else await page.keyboard.press('Escape')
      await expect(batch).toBeHidden()
      await expect(shortcut).toBeFocused()
      await expect(address).toHaveValue(next)

      await use(shortcut)
      await checkbox('Footer registration').uncheck()
      if (touch) await checkbox('Register').uncheck()
      await use(
        batch.getByRole('button', { name: t('設定新目的地', 'Set new destination'), exact: true }),
      )
      const change = page.getByRole('dialog', {
        name: t('批次修改連結', 'Change link destinations'),
      })
      const destination = change.getByRole('textbox', {
        name: t('網站網址', 'Web address'),
        exact: true,
      })
      await expect(destination).toHaveValue(next)
      await use(
        change.getByRole('button', { name: t('套用目的地', 'Apply destination'), exact: true }),
      )
      await expect(batch).toBeHidden()
      await expect(address).toBeFocused()
      await expect(address).toHaveValue(next)
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const source = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      await expect(source('registration')).toHaveAttribute('href', touch ? old : next)
      await expect(source('registration')).toHaveAttribute('target', '_blank')
      await expect(source('reserve')).toHaveAttribute('href', next)
      await expect(source('details')).toHaveAttribute('href', next)
      await expect(source('footer')).toHaveAttribute('href', old)
      await expect(source('archived')).toHaveAttribute('href', old)
      await expect(source('school')).toHaveAttribute('href', old + '&group=school')
      expect(await run('undo')).toBe(true)
      await expect(source('registration')).toHaveAttribute('href', old)
      await expect(source('reserve')).toHaveAttribute('href', old)
      await expect(source('details')).toHaveAttribute('href', old)
      expect(errors).toEqual([])
    })
  })
}

async function activateLayer(page: Page, name: string) {
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const item = (label: string) => tree.getByRole('treeitem', { name: label, exact: true })
  for (const parent of ['活動頁', '主視覺', '活動簡介']) {
    const branch = item(parent)
    if ((await branch.getAttribute('aria-expanded')) === 'false') await branch.press('ArrowRight')
  }
  const selected = item(name)
  await selected.press('Enter')
  return selected
}

async function tapCanvas(page: Page, target: Locator) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const box = (await target.boundingBox())!
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  await expect(target).toHaveAttribute('data-sigil-selected', '1')
}

async function actionSizes(group: Locator) {
  return group.getByRole('button').evaluateAll((items) =>
    items.map((el) => ({
      label: el.getAttribute('aria-label') ?? el.textContent,
      rect: el.getBoundingClientRect().toJSON(),
    })),
  )
}

async function expectEditCaption(page: Page) {
  const caption = edit(page).locator('span')
  await expect(caption).toBeVisible()
  await expect(caption).toHaveText('編輯文字')
  expect(await caption.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
}

test.describe('畫布直接編輯文字與按鈕', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('鍵盤從定位進入文字編輯，組字、取消、單步復原、存檔重開與欄位焦點', async ({
    page,
  }, testInfo) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    const heading = title(page)
    const original = await heading.innerText()
    const contact = signup(page)
    const originalContact = await contact.innerText()
    const field = page
      .locator('.sigil-inspector')
      .getByRole('textbox', { name: '內容', exact: true })
    const done = editing(page).getByRole('button', { name: '完成編輯', exact: true })
    const cancel = editing(page).getByRole('button', { name: '取消編輯', exact: true })
    const undo = button(page, '復原')
    const redo = button(page, '重做')
    const save = button(page, '存檔')
    const layer = await activateLayer(page, '活動標題')
    await heading.evaluate((el) =>
      el.ownerDocument.defaultView!.scrollTo(0, el.ownerDocument.body.scrollHeight),
    )
    const locate = button(page, '在畫布定位')
    await expect(locate).toBeVisible()
    await locate.press('Enter')
    await expect(heading).toBeInViewport()
    await edit(page).press('Enter')
    await expect(heading).toHaveAttribute('contenteditable', 'true')
    await expect(heading).toBeFocused()
    const draftCount = editing(page)
      .getByRole('group', { name: '文字統計', exact: true })
      .getByText(/^草稿 /)
    await expect(draftCount).toBeVisible()
    const initialCount = await draftCount.innerText()
    await heading.dispatchEvent('compositionstart')
    await expect(done).toBeDisabled()
    await expect(cancel).toBeDisabled()
    await heading.evaluate((element) => {
      element.textContent = '暫存組字'
      element.dispatchEvent(
        new element.ownerDocument.defaultView!.InputEvent('input', {
          data: '暫存組字',
          inputType: 'insertCompositionText',
          isComposing: true,
          bubbles: true,
        }),
      )
    })
    for (const key of ['Enter', 'Escape']) {
      await heading.dispatchEvent('keydown', { key, isComposing: true })
      await expect(heading).toBeFocused()
      await expect(editing(page)).toBeVisible()
    }
    await expect(draftCount).toHaveText(initialCount)
    await heading.dispatchEvent('compositionend', { data: '暫存組字' })
    await expect(draftCount).toHaveText(/^草稿 4 字元 ·/)
    await page.keyboard.press('Tab')
    await expect(done).toBeFocused()
    await expect(heading).toHaveAttribute('contenteditable', 'true')
    await expect(undo).toBeDisabled()
    await page.keyboard.press('Shift+Tab')
    await expect(heading).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(done).toBeFocused()
    const actions = editing(page).locator('button:enabled:visible')
    const actionCount = await actions.count()
    await expect(actions.last()).toHaveText('取消編輯')
    for (let index = 1; index < actionCount; index++) {
      await page.keyboard.press('Tab')
      await expect(actions.nth(index)).toBeFocused()
    }
    await expect(cancel).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(heading).toHaveText(original)
    await expect(edit(page)).toBeFocused()
    await expect(undo).toBeDisabled()
    await expect(save).toBeDisabled()

    await page.keyboard.press('Enter')
    const revised = '冬日版畫工作坊'
    await page.keyboard.insertText(revised)
    await expect(heading).toHaveText(revised)
    if (testInfo.project.name === 'chromium') {
      await page.screenshot({
        path: testInfo.outputPath('inline-desktop.png'),
        animations: 'disabled',
      })
    }
    await page.keyboard.press('Tab')
    await expect(done).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(heading).not.toHaveAttribute('contenteditable', 'true')
    await expect(edit(page)).toBeFocused()
    await expect(field).toHaveValue(revised)
    await undo.press('Enter')
    await expect(heading).toHaveText(original)
    await expect(undo).toBeDisabled()
    await redo.press('Enter')
    await save.press('Enter')
    await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
      '活動頁已儲存到此瀏覽器。',
    )
    await expect(save).toBeDisabled()
    await page.reload()
    await expect(heading).toHaveText(revised)
    await expect(contact).toHaveText(originalContact)
    await expect(contact).toHaveAttribute('href', '#event-info')

    await activateLayer(page, '活動標題')
    await edit(page).press('Enter')
    await page.keyboard.insertText('工作坊場次說明')
    await field.click()
    await expect(field).toBeFocused()
    await expect(field).toHaveValue('工作坊場次說明')
    await expect(editing(page)).toBeHidden()
    await undo.press('Enter')
    await expect(heading).toHaveText(revised)

    await layer.getByRole('button', { name: '鎖定', exact: true }).press('Enter')
    await expect(layer.getByRole('button', { name: '解鎖', exact: true })).toBeVisible()
    await expect(edit(page)).toBeDisabled()
    await heading.scrollIntoViewIfNeeded()
    const lockedBox = (await heading.boundingBox())!
    await page.mouse.dblclick(lockedBox.x + lockedBox.width / 2, lockedBox.y + lockedBox.height / 2)
    await expect(editing(page)).toBeHidden()
    await expect(heading).not.toHaveAttribute('contenteditable', 'true')
    expect(errors).toEqual([])
  })
})

for (const width of [375, 320]) {
  test.describe(`${width}px 觸控文字編輯`, () => {
    test.use({ hasTouch: true, viewport: { width, height: width === 320 ? 568 : 812 } })
    test('輕點按鈕改文字，可取消或完成，復原重做後存檔仍保留連結', async ({ page }, testInfo) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const contact = signup(page)
      const original = await contact.innerText()
      const heading = title(page)
      const originalTitle = await heading.innerText()
      const group = editing(page)
      const done = group.getByRole('button', { name: '完成編輯', exact: true })
      const cancel = group.getByRole('button', { name: '取消編輯', exact: true })
      const save = button(page, '存檔')
      const more = button(page, '更多工具')
      const canvas = page.locator('iframe[title="編輯畫布"]')
      const footer = page.locator('.sigil-status')
      const viewportTools = footer.locator('.sigil-viewport-tools')
      const componentPath = footer.getByRole('button', { name: '元件路徑', exact: true })
      await tapCanvas(page, heading)
      await expectEditCaption(page)
      await tapCanvas(page, contact)
      await expectEditCaption(page)
      const selection = page.getByRole('toolbar', { name: '元件操作', exact: true })
      const linkCaption = selection
        .getByRole('button', { name: '編輯連結', exact: true })
        .locator('span')
      await expect(linkCaption).toBeVisible()
      expect(await linkCaption.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      const linkActions = await actionSizes(selection)
      expect(linkActions.map(({ label }) => label)).toEqual(
        expect.arrayContaining(['選取父層', '編輯文字', '編輯連結', '組成容器']),
      )
      const parent = selection.getByRole('button', { name: '選取父層', exact: true })
      const wrap = selection.getByRole('button', { name: '組成容器', exact: true })
      for (const [shortcut, caption] of [
        [parent, '父層'],
        [wrap, '組成容器'],
      ] as const) {
        const label = shortcut.getByText(caption, { exact: true })
        await expect(label).toBeVisible()
        expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      }
      expect(new Set(linkActions.map(({ rect }) => Math.round(rect.y))).size).toBeLessThanOrEqual(2)
      for (const { label, rect } of linkActions) {
        expect(Math.min(rect.width, rect.height), label ?? '').toBeGreaterThanOrEqual(44)
        expect(rect.left).toBeGreaterThanOrEqual(0)
        expect(rect.right).toBeLessThanOrEqual(width)
      }
      if (width === 320 && testInfo.project.name === 'chromium') {
        await page.screenshot({ path: testInfo.outputPath('link-320.png'), animations: 'disabled' })
      }
      await wrap.tap()
      const wrapDialog = page.getByRole('dialog', { name: '組成容器', exact: true })
      await expect(wrapDialog).toBeVisible()
      await wrapDialog.getByRole('button', { name: '取消', exact: true }).tap()
      await expect(wrap).toBeFocused()
      const parentId = await contact.evaluate((el) =>
        el.parentElement?.closest('[data-sigil-id]')?.getAttribute('data-sigil-id'),
      )
      await parent.tap()
      await expect(frame(page).locator('[data-sigil-selected="1"]')).toHaveAttribute(
        'data-sigil-id',
        parentId!,
      )
      await tapCanvas(page, contact)
      await expect(componentPath).toBeVisible()
      await expect(viewportTools).toBeVisible()
      const beforeEditHeight = (await canvas.boundingBox())!.height
      await edit(page).tap()
      await expect(contact).toBeFocused()
      await expect(contact).toHaveAttribute('contenteditable', 'true')
      await expect(componentPath).toBeHidden()
      await expect(viewportTools).toBeHidden()
      await expect(save).toBeVisible()
      await expect
        .poll(async () => (await canvas.boundingBox())!.height)
        .toBeGreaterThan(beforeEditHeight)
      await page.keyboard.insertText('暫時不採用此文案')
      await cancel.tap()
      await expect(edit(page)).toBeFocused()
      await expect(componentPath).toBeVisible()
      await expect(viewportTools).toBeVisible()
      await expect(contact).toHaveText(original)
      await expect(save).toBeDisabled()
      await edit(page).tap()
      const revised = '查看場次與報名'
      await page.keyboard.insertText(revised)
      await expect(contact).toHaveText(revised)
      const actions = await actionSizes(group)
      expect(actions.map(({ label }) => label)).toEqual([
        '完成編輯',
        '套用並編輯上一段文字',
        '套用並編輯下一段文字',
        '取消編輯',
      ])
      for (const { label, rect } of actions) {
        expect(Math.min(rect.width, rect.height), label ?? '').toBeGreaterThanOrEqual(44)
        expect(rect.left).toBeGreaterThanOrEqual(0)
        expect(rect.right).toBeLessThanOrEqual(width)
      }
      const canvasRect = (await canvas.boundingBox())!
      const dockRect = (await group.boundingBox())!
      expect(dockRect.y).toBeGreaterThanOrEqual(canvasRect.y + canvasRect.height - 1)
      if (testInfo.project.name === 'chromium') {
        await page.screenshot({
          path: testInfo.outputPath(`inline-${width}.png`),
          animations: 'disabled',
        })
      }
      await done.tap()
      await expect(edit(page)).toBeFocused()
      await expect(componentPath).toBeVisible()
      await expect(viewportTools).toBeVisible()
      await expect(contact).not.toHaveAttribute('contenteditable', 'true')
      await expect(contact).toHaveAttribute('href', '#event-info')
      await more.tap()
      const undo = button(page, '復原')
      await undo.tap()
      await expect(undo).toBeDisabled()
      await expect(contact).toHaveText(original)
      await button(page, '重做').tap()
      await expect(contact).toHaveText(revised)
      await save.tap()
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await expect(save).toBeDisabled()
      await edit(page).tap()
      await expect(footer.getByRole('status')).toHaveText('活動頁已儲存到此瀏覽器。')
      await expect(footer.getByRole('status')).toBeInViewport()
      await expect(viewportTools).toBeHidden()
      await cancel.tap()
      await page.reload()
      await expect(contact).toHaveText(revised)
      await expect(contact).toHaveAttribute('href', '#event-info')
      await expect(heading).toHaveText(originalTitle)
      expect(errors).toEqual([])
      await testInfo.attach('touch-editing', {
        body: JSON.stringify({
          width,
          linkActions,
          actions,
          dockRect,
          canvasRect,
          beforeEditHeight,
          original,
          revised,
          href: await contact.getAttribute('href'),
        }),
        contentType: 'application/json',
      })
    })
  })
}

test.describe('原生按鈕的畫布文字編輯', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 } })

  test('透過鍵盤輸入改寫原生 button 標籤，完成後重開仍可操作', async ({ page }, testInfo) => {
    const errors = await prepareDemo(page)
    await page.addInitScript(() => {
      const key = 'sigil-demo-activity-v1'
      if (localStorage.getItem(key)) return
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          root: {
            id: 'workshop',
            type: 'section',
            name: '場次報名',
            style: { padding: '16px', display: 'flex', 'align-items': 'center', gap: '8px' },
            children: [
              {
                id: 'register',
                type: 'button',
                name: '報名操作',
                content: '預約名額',
                attributes: { type: 'button' },
                style: { 'min-height': '72px', 'min-width': '116px', padding: '8px' },
              },
              { id: 'description', type: 'text', content: '每人限報名一次' },
            ],
          },
        }),
      )
    })
    await page.goto('/activity/')
    const target = frame(page).locator('button[data-sigil-id="register"]')
    await tapCanvas(page, target)
    await expectEditCaption(page)
    const textLayout = (item: Locator) =>
      item.evaluate((el) => {
        const box = el.getBoundingClientRect()
        const range = el.ownerDocument.createRange()
        range.selectNodeContents(el)
        const text = range.getBoundingClientRect()
        return {
          width: box.width,
          height: box.height,
          textLeft: text.left - box.left,
          textTop: text.top - box.top,
        }
      })
    const before = await textLayout(target)
    await edit(page).tap()
    const input = frame(page).getByRole('textbox', { name: '報名操作', exact: true })
    await expect(input).toHaveAttribute('contenteditable', 'true')
    await expect(input).toHaveAttribute('data-sigil-selected', '1')
    await expect(input).toBeFocused()
    const during = await textLayout(input)
    expect(Math.abs(during.textTop - before.textTop)).toBeLessThanOrEqual(1)
    expect(Math.abs(during.textLeft - before.textLeft)).toBeLessThanOrEqual(1)
    expect(during.width).toBeCloseTo(before.width)
    expect(during.height).toBeCloseTo(before.height)
    await page.keyboard.insertText('登記')
    await page.keyboard.type(' 2')
    await expect(input).toHaveText('登記 2')
    await editing(page).getByRole('button', { name: '完成編輯', exact: true }).tap()
    await expect(edit(page)).toBeFocused()
    const save = button(page, '存檔')
    await save.tap()
    await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
      '活動頁已儲存到此瀏覽器。',
    )
    await expect(save).toBeDisabled()
    await page.reload()
    await expect(target).toHaveText('登記 2')
    await expect(target).toHaveAttribute('type', 'button')
    await expect(frame(page).locator('[data-sigil-id="description"]')).toHaveText('每人限報名一次')
    await tapCanvas(page, target)
    await edit(page).tap()
    await expect(input).toBeFocused()
    await editing(page).getByRole('button', { name: '取消編輯', exact: true }).tap()
    await expect(save).toBeDisabled()
    expect(errors).toEqual([])
    await testInfo.attach('native-button-layout', {
      body: JSON.stringify({ before, during }),
      contentType: 'application/json',
    })
  })
})
