import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

type Host = { __sigil: SigilApp | SigilEditor }

const form: ComponentNode = {
  id: 'placement-form',
  type: 'section',
  tagName: 'form',
  attributes: { id: 'workshop-form', method: 'dialog', 'aria-label': 'Workshop signup' },
  children: [
    { id: 'placement-heading', type: 'text', tagName: 'h2', content: 'Workshop signup' },
    {
      id: 'placement-other-submit',
      type: 'button',
      tagName: 'button',
      attributes: { form: 'other-form', type: 'submit' },
      content: 'Submit another form',
    },
    {
      id: 'placement-form-body',
      type: 'section',
      tagName: 'div',
      style: { display: 'grid', gap: '8px', padding: '12px' },
      children: [
        { id: 'placement-description', type: 'text', tagName: 'p', content: 'Enter your details' },
        { id: 'placement-reset', type: 'button', attributes: { type: 'reset' }, content: 'Reset' },
        { id: 'placement-submit', type: 'button', content: 'Send' },
        {
          id: 'placement-footer',
          type: 'text',
          tagName: 'p',
          content: 'Registration closes Friday',
        },
      ],
    },
  ],
}

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const childIds = (root: Locator) =>
  root
    .locator(':scope > [data-sigil-id]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-sigil-id')))

async function installForm(page: Page) {
  await page.evaluate((form) => {
    const { engine } = (window as unknown as Host).__sigil
    engine.update(engine.getTree().id, { children: [form] })
    engine.select(form.id)
  }, form)
  return page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="placement-form-body"]')
}

for (const mobile of [false, true]) {
  test.describe(mobile ? 'SDK 320 px 觸控' : 'Studio 桌面鍵盤', () => {
    test.use({ viewport: { width: mobile ? 320 : 1360, height: 800 }, hasTouch: mobile })

    test('在表單送出按鈕前預覽並連續新增文字與附件欄位', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(mobile ? '/fixtures/viewport-sdk.html?sections&registration-block' : '/')
      const formBody = await installForm(page)
      const original = await childIds(formBody)
      const t = (zh: string, en: string) => (mobile ? en : zh)
      const act = (control: Locator) => (mobile ? control.tap() : control.press('Enter'))
      const toolbar = page.getByRole('toolbar', { name: t('元件操作', 'Component actions') })
      const add = button(toolbar, t('在此新增區塊', 'Add block here'))
      if (!(await add.isVisible()))
        await act(button(toolbar, t('更多元件操作', 'More component actions')))
      await act(add)
      const library = page.locator('.sigil-blocks-panel')
      const positionName = t('插入位置', 'Insertion position')
      const position = library.getByRole('combobox', { name: positionName })
      await expect(position).toHaveValue('after')
      await expect(position.locator('option[value="before-submit"]')).toHaveText(
        t('送出按鈕之前', 'Before submit button'),
      )
      await position.selectOption('before-submit')
      const repeat = library.getByRole('checkbox', {
        name: t('插入後繼續新增', 'Keep adding blocks'),
      })
      if (mobile) await repeat.tap()
      else await repeat.press('Space')
      await act(button(library, t('預覽 文字欄位', 'Preview Text field')))
      const preview = page.getByRole('dialog', {
        name: t('區塊預覽', 'Block preview'),
        exact: true,
      })
      await expect(preview.getByRole('combobox', { name: positionName })).toHaveValue(
        'before-submit',
      )
      await act(button(preview, t('在頁面預覽', 'Preview in page')))
      const proposed = preview.frameLocator('iframe').locator('[data-sigil-incoming-block]')
      await expect(proposed.locator('xpath=preceding-sibling::*[1]')).toHaveText('Reset')
      await expect(proposed.locator('xpath=following-sibling::*[1]')).toHaveText('Send')
      await expect.poll(() => childIds(formBody)).toEqual(original)
      if (mobile && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('insert-before-submit-320.png'),
          animations: 'disabled',
        })
      }
      await act(button(preview, t('插入並繼續新增', 'Insert and keep adding')))
      await expect(preview).toBeHidden()
      await expect(position).toHaveValue('after')
      await expect(repeat).toBeChecked()
      const text = formBody.getByLabel(t('文字欄位', 'Text field'), { exact: true })
      await expect(text).toBeVisible()

      await act(button(library, t('插入 檔案欄位', 'Insert File field')))
      await act(button(library, t('完成新增', 'Done')))
      const first = formBody.locator('[data-sigil-id="placement-reset"] + label')
      await expect(first.getByLabel(t('文字欄位', 'Text field'))).toBeVisible()
      const second = first.locator('+ label')
      await expect(second.getByLabel(t('附件', 'Attachment'))).toHaveAttribute('type', 'file')
      await expect(second.locator('+ button')).toHaveText('Send')
      const undo = () => page.evaluate(() => (window as unknown as Host).__sigil.runCommand('undo'))
      await undo()
      await expect(first.locator('+ button')).toHaveText('Send')
      await undo()
      await expect.poll(() => childIds(formBody)).toEqual(original)
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })
  })
}

test('保存表單批次的位置，送出按鈕前的內容變更後須重新核對', async ({ page }) => {
  await prepareDemo(page)
  await page.goto(
    '/fixtures/viewport-sdk.html?sections&registration-block&workspace-session=form-submit',
  )
  const formBody = await installForm(page)
  await button(page, 'Add in batch').press('Enter')
  const batch = page.locator('dialog.sigil-block-batch-dialog')
  await batch.getByRole('checkbox', { name: /^Number field/ }).press('Space')
  await batch.getByRole('checkbox', { name: /^File field/ }).press('Space')
  await button(batch, 'Review block order').press('Enter')
  await button(batch, 'Choose insertion target').press('Enter')
  await button(batch, 'Use selection').press('Enter')
  const position = batch.getByRole('combobox', { name: 'Insertion position' })
  await position.selectOption('before-submit')
  await button(batch, 'Keep for later').press('Enter')
  await expect(batch).toBeHidden()

  await page.reload()
  await installForm(page)
  await page.evaluate(() => {
    const { engine } = (window as unknown as Host).__sigil
    engine.insert(
      'placement-form-body',
      {
        id: 'placement-guidance',
        type: 'text',
        tagName: 'p',
        content: 'Use your legal name',
      },
      2,
    )
  })
  const before = await childIds(formBody)
  await button(page, 'Continue batch (2)').press('Enter')
  await expect(position).toHaveValue('before-submit')
  const insert = button(batch, 'Insert together')
  await expect(insert).toBeDisabled()
  await expect(batch.getByRole('alert')).toContainText('The insertion position changed.')
  await button(batch, 'Confirm current position').press('Enter')
  await insert.press('Enter')
  await expect(batch).toBeHidden()
  const quantity = formBody.locator('[data-sigil-id="placement-guidance"] + label')
  await expect(quantity.getByLabel('Number of guests')).toHaveAttribute('type', 'number')
  const attachment = quantity.locator('+ label')
  await expect(attachment.getByLabel('Attachment')).toHaveAttribute('type', 'file')
  await expect(attachment.locator('+ button')).toHaveText('Send')
  await page.evaluate(() => (window as unknown as Host).__sigil.runCommand('undo'))
  await expect.poll(() => childIds(formBody)).toEqual(before)
})
