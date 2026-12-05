import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const document: SigilDoc = {
  version: 1,
  meta: { title: '社區網印工作坊', device: 'desktop' },
  root: {
    id: 'agenda',
    type: 'section',
    children: [
      { id: 'heading', type: 'text', tagName: 'h1', content: '社區網印工作坊' },
      {
        id: 'workshops',
        type: 'section',
        name: '報名場次',
        style: {
          display: 'flex',
          gap: '12px 24px',
          padding: '18px',
          'background-color': '#ecfeff',
        },
        responsiveStyles: {
          mobile: {
            display: 'grid',
            'row-gap': '18px',
            'column-gap': '8px',
          },
        },
        children: [
          {
            id: 'morning',
            type: 'text',
            name: '上午場',
            tagName: 'p',
            content: '上午場 · 製作版模',
            style: { padding: '12px' },
          },
          {
            id: 'afternoon',
            type: 'text',
            name: '下午場',
            tagName: 'p',
            content: '下午場 · 套色印刷',
            style: { padding: '12px' },
          },
        ],
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 版面輔助線' : '桌面版面輔助線', () => {
    test.use({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 860 },
      hasTouch: touch,
    })

    test('預覽沿用平板間距，返回輸入並只移除手機間距覆寫', async ({ page }, info) => {
      const key = touch ? 'inherited-gaps-touch' : 'inherited-gaps-desktop'
      const initial = structuredClone(document)
      const section = initial.root.children![1]!
      section.responsiveStyles = {
        tablet: { gap: 'calc(6px + 4px) 14px' },
        mobile: { display: 'grid', gap: '22px 8px', 'row-gap': '18px', color: 'navy' },
      }
      await seedEditorPage(page, key, initial)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const child = frame.getByText('上午場 · 製作版模', { exact: true })
      const target = child.locator('..')
      const panel = page.getByRole('group', { name: '版面輔助線', exact: true })
      const adjust = panel.getByRole('button', { name: '調整間距', exact: true })
      const form = panel.getByRole('form', { name: '調整間距', exact: true })
      const row = form.getByRole('textbox', { name: '列間距', exact: true })
      const column = form.getByRole('textbox', { name: '欄間距', exact: true })
      const inherit = form.getByRole('button', { name: '預覽沿用上層', exact: true })
      const back = form.getByRole('button', { name: '返回間距編輯', exact: true })
      const apply = form.getByRole('button', { name: '套用間距', exact: true })
      async function tool(name: string) {
        const more = button('更多工具')
        if (!(await button(name).isVisible())) await activate(more)
        await activate(button(name))
        if (touch && (await more.getAttribute('aria-expanded')) === 'true') await activate(more)
      }

      await tool('手機')
      await child.scrollIntoViewIfNeeded()
      const { x, y, width, height } = (await child.boundingBox())!
      if (touch) await page.touchscreen.tap(x + width / 2, y + height / 2)
      else await page.mouse.click(x + width / 2, y + height / 2)
      await expect(child).toHaveAttribute('data-sigil-selected', '1')
      await tool('搜尋指令')
      const palette = page.getByRole('dialog', { name: '指令面板' })
      const query = palette.getByRole('combobox')
      await query.fill('版面輔助線')
      if (touch) await palette.getByRole('option', { name: '版面輔助線', exact: true }).tap()
      else await query.press('Enter')
      await activate(adjust)
      await expect(row).toHaveValue('18px')
      await expect(column).toHaveValue('8px')
      await row.fill('32px')
      await column.fill('-5px')
      await expect(column).toHaveAttribute('aria-invalid', 'true')
      await expect(target).toHaveCSS('row-gap', '32px')
      await activate(inherit)
      await expect(back).toBeFocused()
      await expect(row).toBeHidden()
      await expect(form.getByRole('note')).toContainText('列距 10px · 欄距 14px')
      await expect(target).toHaveCSS('row-gap', '10px')
      await expect(target).toHaveCSS('column-gap', '14px')
      await expect(button('存檔')).toBeDisabled()
      if (touch) {
        await expect(back).toBeInViewport({ ratio: 1 })
        await expect(apply).toBeInViewport({ ratio: 1 })
        for (const control of [back, apply])
          expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'gaps-inherit-touch' : 'gaps-inherit-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await activate(back)
      await expect(inherit).toBeFocused()
      await expect(row).toHaveValue('32px')
      await expect(column).toHaveValue('-5px')
      await expect(apply).toBeDisabled()
      await expect(target).toHaveCSS('row-gap', '32px')
      await activate(inherit)
      await tool('平板')
      await expect(form).toBeHidden()
      await tool('手機')
      await expect(target).toHaveCSS('row-gap', '18px')
      await activate(adjust)
      await activate(inherit)
      await activate(apply)
      await expect(form).toBeHidden()
      await expect(adjust).toBeFocused()
      await expect(target).toHaveCSS('row-gap', '10px')
      await expect(target).toHaveCSS('display', 'grid')
      await tool('復原')
      await expect(target).toHaveCSS('row-gap', '18px')
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expect(target).toHaveCSS('column-gap', '14px')

      const saved = page.waitForResponse(
        (res) => res.request().method() === 'PUT' && res.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saved).status()).toBe(200)
      section.responsiveStyles.mobile = { display: 'grid', color: 'navy' }
      expect((await (await page.request.get('/sigil/pages/' + key)).json()).doc).toEqual(initial)
      await page.reload()
      await tool('手機')
      await expect(target).toHaveCSS('row-gap', '10px')
      await expect(target).toHaveCSS('column-gap', '14px')
    })

    test('從畫布預覽手機間距與欄寬，復原後可存檔及離線顯示', async ({ page, browser }, info) => {
      const key = touch ? 'guides-touch' : 'guides-desktop'
      await seedEditorPage(page, key, document)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const morning = frame.getByText('上午場 · 製作版模', { exact: true })
      const afternoon = frame.getByText('下午場 · 套色印刷', { exact: true })
      const bounds = frame.locator('[data-sigil-layout-guides]')
      const panel = page.getByRole('group', { name: '版面輔助線', exact: true })
      const status = panel.getByRole('status')
      const close = panel.getByRole('button', { name: '關閉版面輔助線', exact: true })
      const adjust = panel.getByRole('button', { name: '調整間距', exact: true })
      const form = panel.getByRole('form', { name: '調整間距', exact: true })
      const row = form.getByRole('textbox', { name: '列間距', exact: true })
      const column = form.getByRole('textbox', { name: '欄間距', exact: true })
      const apply = form.getByRole('button', { name: '套用間距', exact: true })
      const presets = form.getByRole('group', { name: '等距預設（px）', exact: true })
      const preset = (size: number) =>
        presets.getByRole('button', { name: size + ' px', exact: true })
      const original = panel.getByRole('button', { name: '查看原版面', exact: true })
      const preview = panel.getByRole('button', { name: '回到試排', exact: true })
      const columns = panel.getByRole('button', { name: '調整格線欄數', exact: true })
      const columnsForm = panel.getByRole('form', { name: '調整格線欄數', exact: true })
      const two = columnsForm.getByRole('button', { name: '2 欄', exact: true })
      const custom = columnsForm.getByRole('textbox', { name: '自訂欄寬', exact: true })
      const applyColumns = columnsForm.getByRole('button', { name: '套用欄數', exact: true })
      const sameRow = (first: Locator) =>
        first.evaluate((el) => {
          const current = el.getBoundingClientRect()
          const next = el.nextElementSibling!.getBoundingClientRect()
          return Math.abs(next.top - current.top) < 0.1 && next.left > current.left
        })

      async function tool(name: string) {
        if (!(await button(name).isVisible())) await activate(button('更多工具'))
        await activate(button(name))
      }
      async function select(layer: Locator) {
        await layer.scrollIntoViewIfNeeded()
        const { x, y, width, height } = (await layer.boundingBox())!
        if (touch) await page.touchscreen.tap(x + width / 2, y + height / 2)
        else await page.mouse.click(x + width / 2, y + height / 2)
        await expect(layer).toHaveAttribute('data-sigil-selected', '1')
      }

      await tool('桌面')
      await select(morning)
      await tool('搜尋指令')
      const palette = page.getByRole('dialog', { name: '指令面板' })
      const query = palette.getByRole('combobox')
      await query.fill('版面輔助線')
      const suggestion = palette.getByRole('option', { name: '版面輔助線', exact: true })
      await expect(suggestion).toBeVisible()
      if (touch) await suggestion.tap()
      else await query.press('Enter')
      await expect(panel).toBeVisible()
      await expect(close).toBeFocused()
      await expect(bounds).toHaveAttribute('data-sigil-id', 'workshops')
      await expect(status).toHaveText('Flex 版面 · 列距 12px · 欄距 24px')
      await expect(columns).toBeHidden()
      await expect(afternoon).toHaveCSS('outline-color', 'rgb(3, 105, 161)')

      await tool('手機')
      if (touch && (await button('更多工具').getAttribute('aria-expanded')) === 'true')
        await activate(button('更多工具'))
      await expect(status).toHaveText('格線版面 · 列距 18px · 欄距 8px · 1 欄')
      await select(afternoon)
      await expect(bounds).toHaveCount(1)
      await expect(morning).toHaveCSS('outline-color', 'rgb(3, 105, 161)')
      await expect(close).toBeInViewport()
      const panelBox = (await panel.boundingBox())!
      const iframeBox = (await page.locator('iframe[title="編輯畫布"]').boundingBox())!
      expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(iframeBox.y)
      if (info.project.name === 'chromium') {
        if (!touch) {
          await tool('桌面')
          await expect(status).toHaveText('Flex 版面 · 列距 12px · 欄距 24px')
        }
        await info.attach(touch ? 'guides-mobile' : 'guides-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }

      await tool('預覽')
      await expect(panel).toBeHidden()
      await expect(bounds).toHaveCount(0)
      await tool('編輯')
      await expect(panel).toBeVisible()
      await expect(bounds).toHaveAttribute('data-sigil-id', 'workshops')
      await tool('手機')
      if (touch && (await button('更多工具').getAttribute('aria-expanded')) === 'true')
        await activate(button('更多工具'))
      await activate(adjust)
      await expect(touch ? preset(0) : row).toBeFocused()
      await expect(status).toHaveText('手機 · 間距預覽 · 1 欄')
      await expect(row).toHaveValue('18px')
      await expect(column).toHaveValue('8px')
      await row.fill('-6px')
      await expect(row).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await expect(bounds).toHaveCSS('row-gap', '18px')
      await activate(preset(32))
      await expect(preset(32)).toHaveAttribute('aria-pressed', 'true')
      await expect(bounds).toHaveCSS('row-gap', '32px')
      await expect(bounds).toHaveCSS('column-gap', '32px')
      if (touch) {
        const sizes = await presets.getByRole('button').evaluateAll((elements) =>
          elements.map((element) => {
            const { y, width, height } = element.getBoundingClientRect()
            return { y, minSide: Math.min(width, height) }
          }),
        )
        expect(sizes).toHaveLength(5)
        expect(sizes.every(({ minSide, y }) => minSide >= 44 && y === sizes[0]!.y)).toBe(true)
        await expect(presets).toBeInViewport({ ratio: 1 })
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'equal-gaps-touch' : 'equal-gaps-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await column.fill('16px')
      await expect(preset(32)).toHaveAttribute('aria-pressed', 'false')
      await expect(bounds).toHaveCSS('row-gap', '32px')
      await expect(bounds).toHaveCSS('column-gap', '16px')
      await expect(button('存檔')).toBeDisabled()
      await expect(apply).toBeInViewport()
      await expect(afternoon).toBeInViewport({ ratio: 1 })
      const canvasFrame = page.locator('iframe[title="編輯畫布"]')
      const previewHeight = (await canvasFrame.boundingBox())!.height
      await activate(original)
      await expect(preview).toBeFocused()
      await expect(status).toHaveText('手機 · 原版面 · 1 欄')
      await expect(bounds).toHaveCSS('row-gap', '18px')
      await expect(bounds).toHaveCSS('column-gap', '8px')
      await expect(panel.locator('form[inert]')).toBeVisible()
      await expect(button('存檔')).toBeDisabled()
      expect((await canvasFrame.boundingBox())!.height).toBeCloseTo(previewHeight, 0)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'gap-compare-original-touch' : 'gap-compare-original-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      if (touch) await activate(preview)
      else await preview.press('Escape')
      await expect(original).toBeFocused()
      await expect(row).toHaveValue('32px')
      await expect(column).toHaveValue('16px')
      await expect(bounds).toHaveCSS('row-gap', '32px')
      await expect(bounds).toHaveCSS('column-gap', '16px')
      await expect(afternoon).toHaveAttribute('data-sigil-selected', '1')
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'gap-preview-mobile' : 'gap-preview-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      if (touch) await form.getByRole('button', { name: '取消', exact: true }).tap()
      else await column.press('Escape')
      await expect(form).toBeHidden()
      await expect(adjust).toBeFocused()
      await expect(bounds).toHaveCSS('row-gap', '18px')
      await expect(bounds).toHaveCSS('column-gap', '8px')
      expect((await (await page.request.get('/sigil/pages/' + key)).json()).doc).toEqual(document)

      await activate(adjust)
      await row.fill('30px')
      await expect(bounds).toHaveCSS('row-gap', '30px')
      await activate(original)
      await tool('桌面')
      await expect(form).toBeHidden()
      await expect(preview).toBeHidden()
      await expect(status).toHaveText('Flex 版面 · 列距 12px · 欄距 24px')
      await tool('手機')
      if (touch && (await button('更多工具').getAttribute('aria-expanded')) === 'true')
        await activate(button('更多工具'))
      await expect(status).toHaveText('格線版面 · 列距 18px · 欄距 8px · 1 欄')

      await activate(adjust)
      await activate(preset(24))
      await activate(apply)
      await expect(form).toBeHidden()
      await expect(adjust).toBeFocused()
      await expect(afternoon).toHaveAttribute('data-sigil-selected', '1')
      await expect(status).toHaveText('格線版面 · 列距 24px · 欄距 24px · 1 欄')
      await tool('復原')
      await expect(status).toHaveText('格線版面 · 列距 18px · 欄距 8px · 1 欄')
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expect(status).toHaveText('格線版面 · 列距 24px · 欄距 24px · 1 欄')
      const saved = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saved).status()).toBe(200)
      const updated = structuredClone(document)
      const section = updated.root.children![1]!
      section.responsiveStyles!.mobile = {
        display: 'grid',
        'row-gap': '24px',
        'column-gap': '24px',
      }
      expect((await (await page.request.get('/sigil/pages/' + key)).json()).doc).toEqual(updated)
      await expect.poll(() => sameRow(morning)).toBe(false)
      await activate(columns)
      await expect(status).toHaveText('手機 · 格線欄寬預覽 · 1 欄')
      await activate(two)
      await expect(two).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(() => sameRow(morning)).toBe(true)
      if (touch) {
        const buttons = await columnsForm
          .getByRole('button', { name: /^[1-6] 欄$/ })
          .evaluateAll((elements) =>
            elements.map((el) => {
              const { y, width, height } = el.getBoundingClientRect()
              return { y, size: Math.min(width, height) }
            }),
          )
        expect(buttons).toHaveLength(6)
        for (const button of buttons) {
          expect(button.size).toBeGreaterThanOrEqual(44)
          expect(button.y).toBe(buttons[0]!.y)
        }
      }
      await expect(button('存檔')).toBeDisabled()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'columns-preview-mobile' : 'columns-preview-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await custom.fill('repeat(2,')
      await expect(custom).toHaveAttribute('aria-invalid', 'true')
      await expect(applyColumns).toBeDisabled()
      await custom.fill('var(--track-size)')
      await expect(columnsForm.getByRole('alert')).toHaveText('此網站不支援這種欄寬設定。')
      await expect.poll(() => sameRow(morning)).toBe(true)
      if (touch) await activate(columnsForm.getByRole('button', { name: '取消', exact: true }))
      else await custom.press('Escape')
      await expect(columns).toBeFocused()
      await expect.poll(() => sameRow(morning)).toBe(false)
      await activate(columns)
      await activate(two)
      await tool('桌面')
      await expect(columnsForm).toBeHidden()
      await expect(columns).toBeHidden()
      await tool('手機')
      if (touch && (await button('更多工具').getAttribute('aria-expanded')) === 'true')
        await activate(button('更多工具'))
      await expect.poll(() => sameRow(morning)).toBe(false)

      await activate(columns)
      const tracks = 'minmax(0, 1fr) minmax(0, 2fr)'
      await custom.fill(tracks)
      await expect.poll(() => sameRow(morning)).toBe(true)
      await expect
        .poll(() =>
          bounds.evaluate((el) => {
            const [first, second] = getComputedStyle(el)
              .gridTemplateColumns.split(/\s+/)
              .map((size) => Number.parseFloat(size))
            return second! / first!
          }),
        )
        .toBeCloseTo(2, 2)
      await activate(applyColumns)
      await expect(columnsForm).toBeHidden()
      await expect(columns).toBeFocused()
      await expect(status).toHaveText('格線版面 · 列距 24px · 欄距 24px · 2 欄')
      await tool('復原')
      await expect.poll(() => sameRow(morning)).toBe(false)
      await tool('重做')
      await expect.poll(() => sameRow(morning)).toBe(true)
      const savedColumns = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await savedColumns).status()).toBe(200)
      section.responsiveStyles!.mobile!['grid-template-columns'] = tracks
      expect((await (await page.request.get('/sigil/pages/' + key)).json()).doc).toEqual(updated)
      if (touch) await close.tap()
      else await close.press('Escape')
      await expect(panel).toBeHidden()
      await expect(bounds).toHaveCount(0)
      await page.reload()
      await tool('手機')
      await expect.poll(() => sameRow(morning)).toBe(true)
      await tool('匯出')
      const download = page.waitForEvent('download')
      await activate(
        page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }),
      )
      const file = info.outputPath('grid-columns.html')
      await (await download).saveAs(file)
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: 480, height: 740 },
      })
      const requests: string[] = []
      try {
        await offline.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(file).href)
        await offline.setOffline(true)
        const first = reader.getByText('上午場 · 製作版模', { exact: true })
        await expect(first.locator('..')).toHaveCSS('display', 'grid')
        await expect(first.locator('..')).toHaveCSS('row-gap', '24px')
        await expect(first.locator('..')).toHaveCSS('column-gap', '24px')
        await expect.poll(() => sameRow(first)).toBe(true)
        await reader.setViewportSize({ width: 481, height: 740 })
        await expect(first.locator('..')).toHaveCSS('display', 'flex')
        await expect(first.locator('..')).toHaveCSS('row-gap', '12px')
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }
    })

    test('預覽沿用平板欄寬，可返回輸入草稿，套用只移除手機欄寬', async ({ page }, info) => {
      const key = touch ? 'inherit-columns-touch' : 'inherit-columns-desktop'
      const initial = structuredClone(document)
      const grid = initial.root.children![1]!
      grid.style!.display = 'grid'
      grid.style!['grid-template-columns'] = 'repeat(3, minmax(0, 1fr))'
      grid.responsiveStyles!.tablet = { 'grid-template-columns': 'minmax(0, 1fr) minmax(0, 2fr)' }
      grid.responsiveStyles!.mobile!['grid-template-columns'] = 'minmax(0, 1fr)'
      await seedEditorPage(page, key, initial)

      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const first = frame.getByText('上午場 · 製作版模', { exact: true })
      const container = first.locator('..')
      const panel = page.getByRole('group', { name: '版面輔助線', exact: true })
      const open = page
        .getByRole('toolbar', { name: '元件操作', exact: true })
        .getByRole('button', { name: '調整格線欄數', exact: true })
      const form = panel.getByRole('form', { name: '調整格線欄數', exact: true })
      const inherit = form.getByRole('button', { name: '預覽沿用上層', exact: true })
      const back = form.getByRole('button', { name: '返回欄寬編輯', exact: true })
      const apply = form.getByRole('button', { name: '套用欄數', exact: true })
      const input = form.getByRole('textbox', { name: '自訂欄寬', exact: true })
      const columnRatio = () =>
        first.evaluate((element) => {
          const left = element.getBoundingClientRect()
          const right = element.nextElementSibling!.getBoundingClientRect()
          if (right.top !== left.top) return 0
          const [firstTrack, secondTrack] = getComputedStyle(element.parentElement!)
            .gridTemplateColumns.split(/\s+/)
            .map((width) => Number.parseFloat(width))
          return secondTrack! / firstTrack!
        })
      async function tool(name: string) {
        const more = button('更多工具')
        if (!(await button(name).isVisible())) await activate(more)
        await activate(button(name))
        if (touch && (await more.getAttribute('aria-expanded')) === 'true') await activate(more)
      }

      await tool('手機')
      await container.scrollIntoViewIfNeeded()
      const { x, y } = (await container.boundingBox())!
      if (touch) await page.touchscreen.tap(x + 4, y + 6)
      else await page.mouse.click(x + 4, y + 6)
      await expect(container).toHaveAttribute('data-sigil-selected', '1')
      await expect(open).toBeInViewport({ ratio: 1 })
      await expect(open.locator('span')).toBeVisible()
      await expect(open.locator('span')).toHaveText('調整格線欄數')
      await expect(panel).toBeHidden()
      await expect.poll(columnRatio).toBe(0)
      if (info.project.name === 'chromium') {
        await info.attach(
          touch ? 'grid-container-shortcut-touch' : 'grid-container-shortcut-desktop',
          {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          },
        )
      }

      await activate(open)
      const toGaps = panel.getByRole('button', { name: '調整間距', exact: true })
      const gapForm = panel.getByRole('form', { name: '調整間距', exact: true })
      const toColumns = panel.getByRole('button', { name: '調整格線欄數', exact: true })
      const originalTracks = await input.inputValue()
      await input.fill('repeat(2,')
      await activate(toGaps)
      const prompt = panel.getByRole('group', { name: '切換版面工具', exact: true })
      await expect(prompt.getByRole('button', { name: '套用並切換', exact: true })).toBeHidden()
      await activate(prompt.getByRole('button', { name: '放棄並切換', exact: true }))
      const gapFocus = touch
        ? gapForm.getByRole('button', { name: '0 px', exact: true })
        : gapForm.getByRole('textbox', { name: '列間距', exact: true })
      await expect(gapFocus).toBeFocused()
      if (touch) await expect(toColumns).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'grid-gap-switch-touch' : 'grid-gap-switch-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await activate(toColumns)
      await expect(input).toHaveValue(originalTracks)
      await input.fill('repeat(2, minmax(0, 1fr))')
      await expect.poll(columnRatio).toBeCloseTo(1, 2)
      await input.fill('repeat(2,')
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      await activate(inherit)
      await expect(back).toBeFocused()
      await expect(input).toBeHidden()
      await expect.poll(columnRatio).toBeCloseTo(2, 2)
      await expect(button('存檔')).toBeDisabled()
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'columns-inherit-touch' : 'columns-inherit-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await activate(back)
      await expect(inherit).toBeFocused()
      await expect(input).toHaveValue('repeat(2,')
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await expect.poll(columnRatio).toBeCloseTo(1, 2)

      await activate(inherit)
      await tool('平板')
      await expect(form).toBeHidden()
      await tool('手機')
      await expect.poll(columnRatio).toBe(0)
      await activate(open)
      await activate(inherit)
      await activate(apply)
      await expect(panel).toBeHidden()
      await expect(open).toBeFocused()
      await expect.poll(columnRatio).toBeCloseTo(2, 2)
      await expect(first.locator('..')).toHaveCSS('column-gap', '8px')
      await tool('復原')
      await expect.poll(columnRatio).toBe(0)
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expect.poll(columnRatio).toBeCloseTo(2, 2)

      const saved = page.waitForResponse(
        (res) => res.request().method() === 'PUT' && res.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saved).status()).toBe(200)
      delete grid.responsiveStyles!.mobile!['grid-template-columns']
      expect((await (await page.request.get('/sigil/pages/' + key)).json()).doc).toEqual(initial)
      await page.reload()
      await tool('手機')
      await expect.poll(columnRatio).toBeCloseTo(2, 2)
    })
  })
}

test.describe('320 px 自動排欄', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('用最小欄寬試排、復原，存檔後仍可在相同裝置範圍內按寬度換列', async ({
    page,
    browser,
  }, info) => {
    const key = 'canvas-auto-fit-columns'
    const initial = structuredClone(document)
    const responsive = initial.root.children![1]!.responsiveStyles!.mobile!
    responsive['grid-template-columns'] = 'repeat(2, minmax(0, 1fr))'
    await seedEditorPage(page, key, initial)

    const button = (name: string, host: Page | Locator = page) =>
      host.getByRole('button', { name, exact: true })
    const frame = page.frameLocator('iframe[title="編輯畫布"]')
    const grid = frame.locator('[data-sigil-id="workshops"]')
    const panel = page.getByRole('group', { name: '版面輔助線', exact: true })
    const form = panel.getByRole('form', { name: '調整格線欄數', exact: true })
    const status = panel.getByRole('status')
    const showWidths = button('欄寬明細', panel)
    const widths = panel.getByRole('list', { name: '欄寬明細', exact: true })
    const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
    const open = button('調整格線欄數', toolbar)
    const auto = button('自動排欄', form)
    const css = button('自訂 CSS', form)
    const minimum = form.getByRole('spinbutton', { name: '最小欄寬', exact: true })
    const unit = form.getByRole('combobox', { name: '欄寬單位', exact: true })
    const apply = button('套用欄數', form)
    const tracks = 'repeat(auto-fit, minmax(min(100%, 10rem), 1fr))'

    function sameRow(grid: Locator) {
      return grid.evaluate((el) => {
        const [first, second] = el.children
        return (
          Math.abs(first!.getBoundingClientRect().top - second!.getBoundingClientRect().top) < 1
        )
      })
    }
    async function tool(name: string) {
      const more = button('更多工具')
      if (!(await button(name).isVisible())) await more.tap()
      await button(name).tap()
      if ((await more.getAttribute('aria-expanded')) === 'true') await more.tap()
    }
    async function selectGrid() {
      await grid.scrollIntoViewIfNeeded()
      const bounds = (await grid.boundingBox())!
      await page.touchscreen.tap(bounds.x + 4, bounds.y + 6)
      await expect(grid).toHaveAttribute('data-sigil-selected', '1')
    }

    await tool('手機')
    await selectGrid()
    await expect.poll(() => sameRow(grid)).toBe(true)
    await open.tap()
    await auto.tap()
    await expect(css).toBeVisible()
    await expect(minimum).toHaveValue('240')
    await expect.poll(() => sameRow(grid)).toBe(false)
    await minimum.fill('80')
    await expect.poll(() => sameRow(grid)).toBe(true)
    await expect(status).toHaveText('手機 · 格線欄寬預覽 · 2 欄')
    await showWidths.tap()
    await expect(widths.getByRole('listitem')).toHaveCount(2)
    if (info.project.name === 'chromium')
      await info.attach('auto-fit-widths-mobile', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await minimum.fill('0')
    await expect(minimum).toHaveAttribute('aria-invalid', 'true')
    await expect(apply).toBeDisabled()
    await expect.poll(() => sameRow(grid)).toBe(true)
    await minimum.fill('10')
    await unit.selectOption('rem')
    await expect.poll(() => sameRow(grid)).toBe(false)
    await expect(widths.getByRole('listitem')).toHaveCount(1)
    await css.tap()
    await expect(form.getByRole('textbox', { name: '自訂欄寬' })).toHaveValue(tracks)
    await auto.tap()
    await expect(minimum).toHaveValue('10')
    await expect(button('存檔')).toBeDisabled()
    await button('查看原版面', panel).tap()
    await expect.poll(() => sameRow(grid)).toBe(true)
    await expect(status).toHaveText('手機 · 原版面 · 2 欄')
    await expect(widths.getByRole('listitem')).toHaveCount(2)
    await button('回到試排', panel).tap()
    await expect(minimum).toHaveValue('10')
    await expect(unit).toHaveValue('rem')
    await expect(status).toHaveText('手機 · 格線欄寬預覽 · 1 欄')
    await expect(widths.getByRole('listitem')).toHaveCount(1)
    await expect.poll(() => sameRow(grid)).toBe(false)
    if (info.project.name === 'chromium')
      await info.attach('auto-fit-grid-mobile', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await apply.tap()
    await expect(form).toBeHidden()
    await expect(open).toBeFocused()
    await expect(grid).toHaveCSS('column-gap', '8px')
    await tool('復原')
    await expect.poll(() => sameRow(grid)).toBe(true)
    await expect(button('存檔')).toBeDisabled()
    await tool('重做')
    await expect.poll(() => sameRow(grid)).toBe(false)

    const saving = page.waitForResponse(
      (res) => res.request().method() === 'PUT' && res.url().endsWith('/sigil/pages/' + key),
    )
    await tool('存檔')
    expect((await saving).status()).toBe(200)
    responsive['grid-template-columns'] = tracks
    expect((await (await page.request.get('/sigil/pages/' + key)).json()).doc).toEqual(initial)
    await page.reload()
    await tool('手機')
    await selectGrid()
    await open.tap()
    await expect(css).toBeVisible()
    await expect(minimum).toHaveValue('10')
    await expect(unit).toHaveValue('rem')
    await button('取消', form).tap()

    if (!(await button('匯出').isVisible())) await button('更多工具').tap()
    await button('匯出').tap()
    const download = page.waitForEvent('download')
    await button('下載 .html', page.getByRole('dialog')).tap()
    const file = info.outputPath('auto-fit-columns.html')
    await (await download).saveAs(file)
    const offline = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 740 },
    })
    try {
      await offline.route(/^https?:/, (route) => route.abort())
      const reader = await offline.newPage()
      await reader.goto(pathToFileURL(file).href)
      await offline.setOffline(true)
      const exported = reader.getByText('上午場 · 製作版模', { exact: true }).locator('..')
      await expect(exported).toHaveCSS('display', 'grid')
      await expect.poll(() => sameRow(exported)).toBe(false)
      await reader.setViewportSize({ width: 480, height: 740 })
      await expect(exported).toHaveCSS('display', 'grid')
      await expect.poll(() => sameRow(exported)).toBe(true)
      await reader.setViewportSize({ width: 481, height: 740 })
      await expect(exported).toHaveCSS('display', 'flex')
    } finally {
      await offline.close()
    }
  })
})
