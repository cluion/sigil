import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import { blockHero } from '@cluion/sigil-blocks'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const buttonText = '立即報名'
const sectionName = '報名方式'

function draft(): SigilDoc {
  return {
    version: 1,
    meta: { title: '週末版畫工作坊' },
    root: {
      id: 'button-link-page',
      type: 'section',
      children: [
        blockHero({ title: '週末版畫工作坊', ctaLabel: buttonText }),
        {
          id: 'morning',
          type: 'section',
          name: '上午場',
          children: [
            {
              id: 'morning-registration',
              type: 'section',
              name: sectionName,
              attributes: { id: 'morning-signup' },
              children: [
                {
                  id: 'morning-label',
                  type: 'text',
                  tagName: 'h2',
                  content: sectionName,
                  attributes: { id: '報名方式' },
                },
              ],
            },
          ],
        },
        {
          id: 'evening',
          type: 'section',
          name: '晚場',
          children: [
            {
              id: 'registration',
              type: 'section',
              name: sectionName,
              style: { padding: '2rem 1rem', 'min-height': '100vh' },
              children: [
                {
                  id: 'registration-label',
                  type: 'text',
                  tagName: 'h2',
                  content: sectionName,
                  hiddenOn: ['mobile'],
                },
                {
                  id: 'registration-copy',
                  type: 'text',
                  tagName: 'p',
                  content: '到工房入口領取材料。',
                },
              ],
            },
          ],
        },
      ],
    },
  }
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控設定按鈕目的地' : '鍵盤設定按鈕目的地', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 720 : 900 },
      hasTouch: touch,
    })

    test('主視覺按鈕跨裝置定位錨點，可返回、復原並在下載頁跳轉', async ({
      page,
      browser,
    }, info) => {
      const key = touch ? 'button-link-touch' : 'button-link-keyboard'
      const initial = draft()
      const cta = initial.root.children![0]!.children!.at(-1)!
      await seedEditorPage(page, key, initial)
      const button = (name: string, host: Pick<typeof page, 'getByRole'> | Locator = page) =>
        host.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const tool = async (name: string) => {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const action = canvas.locator('[data-sigil-id="' + cta.id + '"]')
      const heading = canvas.locator('[data-sigil-id="registration-label"]')
      const canvasWidth = () => action.evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
      const settings = page.locator('[data-compact-panel="settings"]')
      const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
      const kind = page.getByLabel('連結類型', { exact: true })
      const address = page.getByLabel('連結網址', { exact: true })
      const chooseSection = page.getByLabel('連到頁內區段', { exact: true })
      const search = page.getByRole('searchbox', { name: '搜尋區段', exact: true })
      const editLink = button('編輯連結', toolbar)
      const closeSettings = async () => {
        if (touch && (await button('關閉面板', settings).isVisible()))
          await use(button('關閉面板', settings))
      }
      await expect(action).toHaveAttribute('type', 'button')
      await tool('手機')
      if (!touch) {
        await use(page.getByRole('button', { name: /^畫布寬度 \(/ }))
        const width = page.getByRole('dialog', { name: '畫布寬度' }).getByRole('spinbutton')
        await width.fill('435')
        await width.press('Enter')
        await expect.poll(canvasWidth).toBe(435)
      }
      await expect(heading).toHaveAttribute('data-sigil-hidden', '1')
      const originalWidth = await canvasWidth()
      await action.scrollIntoViewIfNeeded()
      const box = (await action.boundingBox())!
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      if (touch) await page.touchscreen.tap(x, y)
      else await page.mouse.click(x, y)
      await expect(action).toHaveAttribute('data-sigil-selected', '1')
      await use(editLink)
      await expect(kind).toBeFocused()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'button-link-touch-settings' : 'button-link-keyboard-settings', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await address.fill('invalid host name')
      await use(button('套用', page.locator('.sigil-link-fields')))
      await expect(address).toHaveAttribute('aria-invalid', 'true')
      await expect(action).toHaveAttribute('type', 'button')
      await expect(heading).not.toHaveAttribute('id')

      await expect(chooseSection.locator('option[value="morning-registration"]')).toHaveText(
        '上午場 › 報名方式',
      )
      await expect(chooseSection.locator('option[value="registration"]')).toHaveText(
        '晚場 › 報名方式',
      )
      await search.fill('晚場 H2 報名')
      await expect(page.getByText('找到 1 個區段', { exact: true })).toBeVisible()
      await expect(chooseSection.locator('option[value="morning-registration"]')).toHaveCount(0)
      await search.press('ArrowDown')
      await expect(chooseSection).toBeFocused()
      await chooseSection.selectOption('registration-label')
      const anchor = '報名方式-2'
      const href = '#' + encodeURIComponent(anchor)
      await expect(action).toHaveAttribute('href', href)
      await expect(action).toHaveText(buttonText)
      await expect(action).toHaveCSS('background-color', 'rgb(79, 70, 229)')
      await expect(action).not.toHaveAttribute('type')
      await expect(address).toBeFocused()
      await expect(heading).toHaveAttribute('id', anchor)
      await search.fill('#morning-signup')
      await expect(chooseSection).toHaveValue('registration-label')
      await expect(chooseSection.locator('option:checked')).toHaveText(
        '目前 · 晚場 › H2 · 報名方式',
      )
      await expect(action).toHaveAttribute('href', href)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'heading-target-touch' : 'heading-target-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(button('切到平板並定位區段'))
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      await expect(heading).not.toHaveAttribute('data-sigil-hidden')
      await expect(heading).toBeVisible()
      await expect(heading).toBeInViewport()
      await expect.poll(canvasWidth).toBeGreaterThan(originalWidth)
      if (touch) await expect(settings).toHaveAttribute('data-open', 'false')
      const back = button('返回連結來源')
      await expect(back).toBeInViewport({ ratio: 1 })
      if (touch) expect((await back.boundingBox())?.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'link-visit-touch' : 'link-visit-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(back)
      await expect(action).toHaveAttribute('data-sigil-selected', '1')
      await expect(action).toHaveAttribute('href', href)
      await expect(search).toHaveValue('#morning-signup')
      await expect(search).toBeFocused()
      await expect(chooseSection).toHaveValue('registration-label')
      await expect(back).toBeHidden()
      await expect.poll(canvasWidth).toBe(originalWidth)
      await expect(heading).toHaveAttribute('data-sigil-hidden', '1')
      await search.press('Escape')
      await expect(search).toHaveValue('')
      await closeSettings()
      await tool('復原')
      await expect(action).toHaveAttribute('type', 'button')
      await expect(heading).not.toHaveAttribute('id')
      await tool('重做')
      await expect(action).toHaveAttribute('href', href)
      await expect(heading).toHaveAttribute('id', anchor)

      await use(editLink)
      await use(button('移除連結並還原按鈕'))
      await expect(action).toHaveAttribute('type', 'button')
      await expect(action).not.toHaveAttribute('href')
      await expect(kind).toBeFocused()
      await chooseSection.selectOption('registration-label')
      await expect(action).toHaveAttribute('href', href)
      await closeSettings()
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      const response = await saved
      expect(response.status(), response.ok() ? undefined : await response.text()).toBe(200)
      await page.reload()
      await expect(action).toHaveAttribute('href', href)

      await tool('平板')
      await tool('預覽')
      const preview = canvas.getByRole('link', { name: buttonText, exact: true })
      if (touch) await preview.tap()
      else await preview.press('Enter')
      await expect(heading).toBeInViewport()
      await button('編輯').click()

      await tool('匯出')
      const download = page.waitForEvent('download')
      await use(button('下載 .html', page.getByRole('dialog')))
      const file = info.outputPath('button-link.html')
      await (await download).saveAs(file)
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: 375, height: 720 },
      })
      try {
        const requests: string[] = []
        await offline.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(file).href)
        await offline.setOffline(true)
        const exportedHeading = reader.locator('h2[id="' + anchor + '"]')
        await expect(exportedHeading).toBeHidden()
        await reader.setViewportSize({ width: 768, height: 720 })
        await expect(exportedHeading).toBeVisible()
        const link = reader.getByRole('link', { name: buttonText, exact: true })
        await expect(link).toHaveAttribute('href', href)
        await link.press('Enter')
        await expect(reader.locator(':target')).toHaveAttribute('id', anchor)
        await expect(reader.locator('h2:target')).toHaveText(sectionName)
        await expect(reader.locator('h2:target')).toBeInViewport()
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }
    })
  })
}
