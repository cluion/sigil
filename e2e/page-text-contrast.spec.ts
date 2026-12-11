import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const fixture: SigilDoc = {
  version: 1,
  root: {
    id: 'contrast-page',
    type: 'section',
    tagName: 'main',
    style: { background: '#fff', color: '#111', padding: '16px', 'font-size': '16px' },
    children: [
      {
        id: 'entry',
        type: 'text',
        tagName: 'p',
        content: 'Entrance directions',
        style: { color: '#aaa', margin: '0', padding: '4px 8px' },
        responsiveStyles: { tablet: { color: '#111' } },
      },
      {
        id: 'contact',
        type: 'text',
        tagName: 'p',
        content: 'Workshop contact',
        style: { margin: '0', padding: '4px 8px' },
        responsiveStyles: { mobile: { color: '#aaa' } },
      },
      {
        id: 'gradient',
        type: 'text',
        tagName: 'p',
        content: 'Photo credits',
        style: { background: 'linear-gradient(90deg, #fff, #eee)', margin: '0', padding: '8px' },
      },
      {
        id: 'locked-card',
        type: 'section',
        locked: true,
        children: [
          {
            id: 'locked-note',
            type: 'text',
            tagName: 'p',
            content: 'Locked announcement',
            style: { color: '#aaa', margin: '0', padding: '4px 8px' },
          },
        ],
      },
      {
        id: 'registration',
        type: 'text',
        tagName: 'a',
        content: 'Registration link',
        attributes: { href: '#contact' },
        style: { color: '#aaa' },
      },
      { id: 'hidden', type: 'text', tagName: 'p', content: 'Hidden sample', hidden: true },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? 'SDK 320 px 文字對比' : 'Studio 文字對比', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 568 : 800 },
      hasTouch: touch,
    })

    const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
    const names = touch
      ? {
          commands: 'Search commands',
          review: 'Review page',
          contrast: 'Text contrast',
          title: 'Check text contrast',
          device: 'Review device',
          manual: 'Manual review',
          fail: 'Needs adjustment',
          pass: 'Meets target',
          search: 'Search text or component path',
          back: 'Back to page review',
          locate: 'Locate on canvas',
          changed: 'The draft or canvas size changed.',
          again: 'Check again',
        }
      : {
          commands: '搜尋指令',
          review: '檢查頁面',
          contrast: '文字對比',
          title: '檢查文字對比',
          device: '檢查裝置',
          manual: '需人工確認',
          fail: '需調整',
          pass: '達標',
          search: '搜尋文字或元件路徑',
          back: '返回頁面檢查',
          locate: '在畫布定位',
          changed: '草稿或畫布尺寸已更新',
          again: '重新檢查',
        }
    async function openContrast(page: Page) {
      const errors = await prepareDemo(page)
      if (touch) {
        await page.goto('/fixtures/viewport-sdk.html?sections')
        await page.evaluate((root) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          const current = engine.getTree().id
          engine.update(current, { children: root.children, style: root.style })
          engine.update('entry', { style: { transition: 'color 4s linear' } })
        }, fixture.root)
        await use(page.getByRole('button', { name: 'Desktop', exact: true }))
      } else {
        await page.addInitScript((doc) => {
          localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
        }, fixture)
        await page.goto('/activity/')
      }
      const frame = page.locator('.sigil-canvas-iframe')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id="entry"]')).toHaveText('Entrance directions')
      const originalWidth = await frame.evaluate(
        (node: HTMLIFrameElement) => node.contentWindow!.innerWidth,
      )
      if (touch) {
        await use(page.getByRole('button', { name: names.commands, exact: true }))
        const search = page.getByRole('combobox', { name: names.commands, exact: true })
        await search.fill(names.review)
        await use(page.getByRole('option', { name: names.review, exact: true }))
      } else {
        await use(page.getByRole('button', { name: '匯出', exact: true }))
        await use(
          page
            .getByRole('dialog', { name: '匯出 HTML', exact: true })
            .getByRole('button', { name: names.review, exact: true }),
        )
      }
      const review = page.getByRole('dialog', { name: names.review, exact: true })
      const launch = review.getByRole('button', { name: names.contrast, exact: true })
      const dialog = page.getByRole('dialog', { name: names.title, exact: true })
      await use(launch)
      const device = dialog.getByRole('combobox', { name: names.device, exact: true })
      await expect(device).toHaveValue('canvas')
      await expect(device.locator('option[value="canvas"]')).toContainText(`${originalWidth} px`)
      const report = dialog.getByRole('region', { name: names.contrast, exact: true })
      const results = report.locator('[data-contrast-row]')
      return {
        errors,
        frame,
        canvas,
        originalWidth,
        review,
        launch,
        dialog,
        device,
        report,
        results,
      }
    }

    test('從頁面檢查量測各尺寸的文字並在畫布局部定位', async ({ page }, info) => {
      const {
        errors,
        frame,
        canvas,
        originalWidth,
        review,
        launch,
        dialog,
        device,
        report,
        results,
      } = await openContrast(page)
      const editLabel = touch ? 'Edit text color' : '編輯文字顏色'
      const registration = results.filter({ hasText: 'Registration link' })
      await expect(registration).toHaveAttribute('data-contrast-status', 'fail')
      await device.selectOption('desktop')
      const entrance = results.filter({ hasText: 'Entrance directions' })
      await expect(entrance.locator('[data-contrast-side="after"] dd')).toHaveText('2.32:1')
      await expect(entrance.locator('[data-contrast-minimum] dd')).toHaveText('4.5:1')
      await expect(entrance.locator('[data-contrast-side="before"]')).toHaveCount(0)
      const locked = results.filter({ hasText: 'Locked announcement' })
      await expect(locked.getByRole('button', { name: names.locate, exact: true })).toBeVisible()
      await expect(locked.getByRole('button', { name: editLabel, exact: true })).toHaveCount(0)
      await use(report.getByRole('button', { name: `${names.manual} 2`, exact: true }))
      await expect(results.first()).toContainText('Photo credits')
      await expect(report.getByRole('button', { name: editLabel, exact: true })).toHaveCount(0)
      await expect(registration).toContainText(
        touch ? 'Verify this control on the live canvas' : '互動元件需在目前畫布核對',
      )
      await expect(
        report.getByRole('button', { name: `${names.pass} 1`, exact: true }),
      ).toBeEnabled()
      const search = report.getByRole('searchbox', { name: names.search, exact: true })
      await search.fill('Hidden sample')
      await expect(results).toHaveCount(0)

      await use(report.getByRole('button', { name: names.back, exact: true }))
      await expect(launch).toBeFocused()
      await use(launch)
      await device.selectOption('mobile')
      const contact = results.filter({ hasText: 'Workshop contact' })
      await expect(contact).toHaveAttribute('data-contrast-status', 'fail')
      await expect(canvas.locator('[data-sigil-id="contact"]')).toHaveCSS(
        'color',
        'rgb(17, 17, 17)',
      )
      expect(
        await frame.evaluate((node: HTMLIFrameElement) => node.contentWindow!.innerWidth),
      ).toBe(originalWidth)
      if (touch) {
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('contact', { content: 'Updated workshop contact' })
        })
        await expect(dialog.getByRole('status')).toContainText(names.changed)
        await expect(dialog.getByRole('button', { name: names.locate, exact: true })).toHaveCount(0)
        await use(dialog.getByRole('button', { name: names.again, exact: true }))
        await expect(device).toHaveValue('mobile')
        await expect(results.first()).toContainText('Updated workshop contact')
      }
      await search.fill('workshop contact')
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'page-contrast-320' : 'page-contrast-studio', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      const locate = contact.getByRole('button', { name: names.locate, exact: true })
      await expect(locate).toBeInViewport({ ratio: 1 })
      const edit = contact.getByRole('button', { name: editLabel, exact: true })
      await expect(edit).toBeInViewport({ ratio: 1 })
      await use(edit)
      await expect(dialog).toBeHidden()
      await expect(review).toBeHidden()
      await expect(canvas.locator('[data-sigil-id="contact"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await expect
        .poll(() => frame.evaluate((node: HTMLIFrameElement) => node.contentWindow!.innerWidth))
        .toBe(375)
      const returnToContrast = page.getByRole('button', {
        name: touch ? 'Return to contrast review' : '返回文字對比檢查',
        exact: true,
      })
      await expect(returnToContrast).toBeVisible()
      const colorTool = page.getByRole('group', {
        name: touch ? 'Adjust text color' : '調整文字顏色',
        exact: true,
      })
      const colorLabel = touch ? 'Text color' : '文字顏色'
      const color = colorTool.getByRole('textbox', { name: colorLabel, exact: true })
      const trialContrast = colorTool.locator('.sigil-appearance-contrast')
      const suggestedColor = colorTool.getByRole('button', {
        name: touch ? 'Preview passing color #767676' : '試用達標色 #767676',
        exact: true,
      })
      const applyColor = colorTool.getByRole('button', {
        name: touch ? 'Apply text color' : '套用文字顏色',
        exact: true,
      })
      await expect(color).toBeFocused()
      await expect(trialContrast).toContainText('2.32:1')
      const readSize = (element: HTMLIFrameElement) => [
        element.contentWindow!.innerWidth,
        element.contentWindow!.innerHeight,
      ]
      const measurementFrame = page.locator('.sigil-appearance-contrast-source iframe')
      await expect
        .poll(() => measurementFrame.evaluate(readSize))
        .toEqual(await frame.evaluate(readSize))
      await expect(canvas.locator('[data-sigil-id="contact"]')).toHaveCSS(
        'color',
        'rgb(170, 170, 170)',
      )
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'contrast-color-field-320' : 'contrast-color-field-studio', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await expect(suggestedColor).toBeEnabled()
      await expect(applyColor).toBeDisabled()
      await use(suggestedColor)
      await expect(color).toHaveValue('#767676')
      await expect(applyColor).toBeFocused()
      await expect(trialContrast).toContainText(
        touch ? 'Preview contrast 4.54:1' : '預覽對比 4.54:1',
      )
      await expect(canvas.locator('[data-sigil-id="contact"]')).toHaveCSS(
        'color',
        'rgb(118, 118, 118)',
      )
      await use(returnToContrast)
      await expect(colorTool).toBeHidden()
      await expect(contact).toHaveAttribute('data-contrast-status', 'fail')
      await expect(contact.locator('[data-contrast-side="after"] dd')).toHaveText('2.32:1')
      await use(edit)
      await expect(color).toBeFocused()
      await expect(suggestedColor).toBeEnabled()
      if (touch && info.project.name === 'chromium') {
        await colorTool.locator('.sigil-appearance-contrast-panel').scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath('contrast-suggestion-320.png') })
      }
      await use(suggestedColor)
      await expect(trialContrast).toContainText('4.54:1')
      await use(applyColor)
      await expect(colorTool).toBeHidden()

      await use(returnToContrast)
      await expect(device).toHaveValue('mobile')
      await expect(search).toHaveValue('workshop contact')
      await expect(contact).toHaveAttribute('data-contrast-status', 'pass')
      await expect(edit).toHaveCount(0)
      await expect(contact.locator('[data-contrast-side="before"] dd')).toHaveText('2.32:1')
      await expect(contact.locator('[data-contrast-side="after"] dd')).toHaveText('4.54:1')
      await expect(report.locator('.sigil-pc-contrast-recheck')).toHaveText(
        touch ? 'The reviewed text now meets the contrast target.' : '這段文字重測後達標。',
      )
      await expect(locate).toBeFocused()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'contrast-recheck-320' : 'contrast-recheck-studio', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(locate)
      await expect(dialog).toBeHidden()
      await expect(canvas.locator('[data-sigil-id="contact"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await use(page.getByRole('button', { name: touch ? 'Desktop' : '桌面', exact: true }))
      await expect(canvas.locator('[data-sigil-id="contact"]')).toHaveCSS(
        'color',
        'rgb(17, 17, 17)',
      )
      await use(page.getByRole('button', { name: touch ? 'Mobile' : '手機', exact: true }))
      await expect(canvas.locator('[data-sigil-id="contact"]')).toHaveCSS(
        'color',
        'rgb(118, 118, 118)',
      )
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })

    test('一次量測三種寬度，按裝置篩選並返回重測原結果', async ({ page }, info) => {
      const { frame, canvas, originalWidth, dialog, device, report, results } =
        await openContrast(page)
      await expect(report).toHaveAttribute('aria-busy', 'false')
      let previewFrames = 0
      const recordFrame = () => {
        previewFrames++
      }
      page.on('frameattached', recordFrame)
      await device.selectOption('all')
      await expect(
        report
          .getByRole('status')
          .filter({ hasText: touch ? '15 results across device sizes' : '共 15 筆裝置量測結果' }),
      ).toBeVisible()
      await expect(results).toHaveCount(5)
      const scope = report.getByRole('combobox', {
        name: touch ? 'Filter by device' : '篩選裝置',
        exact: true,
      })
      await expect(scope).toHaveValue('all')
      const failLabel = names.fail
      await expect(scope.locator('option[value="desktop"]')).toContainText(
        `1024 px · ${failLabel} 2`,
      )
      await expect(scope.locator('option[value="tablet"]')).toContainText(`768 px · ${failLabel} 1`)
      await expect(scope.locator('option[value="mobile"]')).toContainText(`375 px · ${failLabel} 2`)
      const entrance = results.filter({ hasText: 'Entrance directions' })
      await expect(entrance).toHaveAttribute('data-contrast-device', 'desktop')
      await expect(entrance).toContainText('1024 px')
      await expect(
        entrance.getByRole('button', {
          name: touch ? 'Edit text color' : '編輯文字顏色',
          exact: true,
        }),
      ).toBeInViewport({ ratio: 1 })
      const contact = results.filter({ hasText: 'Workshop contact' })
      await expect(contact).toHaveAttribute('data-contrast-device', 'mobile')
      await expect(contact).toContainText('375 px')
      expect(
        await frame.evaluate((node: HTMLIFrameElement) => node.contentWindow!.innerWidth),
      ).toBe(originalWidth)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'contrast-all-devices-320' : 'contrast-all-devices-studio', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      const compareDevice = touch ? 'Compare devices' : '對照裝置'
      const comparison = dialog.locator('.sigil-pc-contrast-comparison')
      const comparisonHeading = dialog.getByRole('heading', {
        name: touch ? 'Text contrast by device' : '各裝置的文字對比',
        exact: true,
      })
      const backToResults = dialog.getByRole('button', {
        name: touch ? 'Back to results' : '返回檢查結果',
        exact: true,
      })
      const compareEntrance = entrance.getByRole('button', { name: compareDevice, exact: true })
      await use(compareEntrance)
      await expect(comparisonHeading).toBeFocused()
      const desktopResult = comparison.locator('[data-comparison-device="desktop"]')
      const tabletResult = comparison.locator('[data-comparison-device="tablet"]')
      const mobileResult = comparison.locator('[data-comparison-device="mobile"]')
      await expect(desktopResult).toHaveAttribute('data-contrast-status', 'fail')
      await expect(tabletResult).toHaveAttribute('data-contrast-status', 'pass')
      await expect(mobileResult).toHaveAttribute('data-contrast-status', 'pass')
      if (touch) await use(backToResults)
      else await page.keyboard.press('Escape')
      await expect(compareEntrance).toBeFocused()

      await scope.selectOption('mobile')
      await expect(results).toHaveCount(2)
      await expect(entrance).toHaveCount(0)
      await expect(dialog.locator('.sigil-page-text-contrast-source')).toHaveCount(0)
      page.off('frameattached', recordFrame)
      expect(previewFrames).toBe(1)
      const search = report.getByRole('searchbox', { name: names.search, exact: true })
      if (!touch) {
        await scope.selectOption('desktop')
        await use(report.getByRole('button', { name: `${names.pass} 1`, exact: true }))
      }
      const query = touch ? '375px workshop' : '1024px workshop'
      await search.fill(query)
      await expect(results).toHaveCount(1)
      const openerDevice = touch ? 'mobile' : 'desktop'
      await expect(contact).toHaveAttribute('data-contrast-device', openerDevice)
      const compareContact = contact.getByRole('button', { name: compareDevice, exact: true })
      await use(compareContact)
      await expect(desktopResult).toHaveAttribute('data-contrast-status', 'pass')
      await expect(tabletResult).toHaveAttribute('data-contrast-status', 'pass')
      await expect(mobileResult).toHaveAttribute('data-contrast-status', 'fail')
      const edit = mobileResult.getByRole('button', {
        name: touch ? 'Edit text color' : '編輯文字顏色',
        exact: true,
      })
      await use(edit)
      await expect(dialog).toBeHidden()
      await expect
        .poll(() => frame.evaluate((node: HTMLIFrameElement) => node.contentWindow!.innerWidth))
        .toBe(375)
      const colorTool = page.getByRole('group', {
        name: touch ? 'Adjust text color' : '調整文字顏色',
        exact: true,
      })
      const color = colorTool.getByRole('textbox', {
        name: touch ? 'Text color' : '文字顏色',
        exact: true,
      })
      await expect(color).toBeFocused()
      await color.fill('#000000')
      await expect(canvas.locator('[data-sigil-id="contact"]')).toHaveCSS('color', 'rgb(0, 0, 0)')
      await use(
        colorTool.getByRole('button', {
          name: touch ? 'Apply text color' : '套用文字顏色',
          exact: true,
        }),
      )

      await use(
        page.getByRole('button', {
          name: touch ? 'Return to contrast review' : '返回文字對比檢查',
          exact: true,
        }),
      )
      await expect(device).toHaveValue('all')
      await expect(comparisonHeading).toBeVisible()
      await expect(mobileResult).toHaveAttribute('data-contrast-status', 'pass')
      await expect(mobileResult.locator('[data-contrast-side="before"] dd')).toHaveText('2.32:1')
      await expect(mobileResult.locator('[data-contrast-side="after"] dd')).toHaveText('21:1')
      await expect(tabletResult.locator('[data-contrast-side="before"]')).toHaveCount(0)
      await expect(
        mobileResult.getByRole('button', { name: names.locate, exact: true }),
      ).toBeFocused()
      await expect(dialog.locator('.sigil-pc-contrast-comparison-context')).toBeInViewport({
        ratio: 1,
      })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'contrast-comparison-320' : 'contrast-comparison-studio', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(backToResults)
      await expect(scope).toHaveValue(openerDevice)
      await expect(search).toHaveValue(query)
      await expect(compareContact).toBeFocused()
      await expect(contact).toHaveAttribute('data-contrast-device', openerDevice)
      await expect(contact).toHaveAttribute('data-contrast-status', 'pass')
      if (touch)
        await expect(contact.locator('[data-contrast-side="before"] dd')).toHaveText('2.32:1')
      else await expect(contact.locator('[data-contrast-side="before"]')).toHaveCount(0)
      await expect(contact.locator('[data-contrast-side="after"] dd')).toHaveText(
        touch ? '21:1' : '18.88:1',
      )
      await expect(scope.locator('option[value="mobile"]')).toContainText(`375 px · ${failLabel} 1`)
      await scope.selectOption('tablet')
      await expect(results).toHaveCount(0)
      await search.fill('Workshop contact')
      await expect(contact).toHaveAttribute('data-contrast-device', 'tablet')
      await expect(contact.locator('[data-contrast-side="before"]')).toHaveCount(0)
      await expect(contact.locator('[data-contrast-side="after"] dd')).not.toHaveText('21:1')
    })
  })
}
