import { expect, test, type Locator } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { pathToFileURL } from 'node:url'
import { layerActions, seedEditorPage } from './support/editor-page.js'

const title = '凸版印刷體驗課'
const signup = 'https://example.com/workshop/register'
const link = (id: string, content: string, href: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'a',
  content,
  attributes: { href },
  style: { display: 'block', padding: '10px' },
})
const draft: SigilDoc = {
  version: 1,
  meta: { title },
  root: {
    id: 'page',
    type: 'section',
    children: [
      { id: 'main-title', type: 'text', tagName: 'h1', content: title },
      {
        id: 'registration',
        type: 'section',
        name: '報名方式',
        children: [
          link('reserve', '預約正取', '#opening'),
          { id: 'notice', type: 'text', tagName: 'p', content: '請留有空的時段' },
          {
            ...link('waitlist', '登記候補', signup),
            attributes: { href: signup, target: '_blank', rel: 'noopener' },
          },
          { id: 'locked', type: 'text', tagName: 'p', content: '內部流程', locked: true },
          link('staff', '查看助教名單', '#opening'),
        ],
      },
      {
        id: 'opening-title',
        type: 'text',
        tagName: 'h2',
        content: '開放時段',
        attributes: { id: 'opening' },
      },
      {
        id: 'workshop-title',
        type: 'text',
        tagName: 'h2',
        content: '報到須知',
        attributes: { id: 'check-in' },
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 批次修改連結' : '桌面批次修改連結', () => {
    test.use({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('預覽將變更的連結，以一步復原，儲存後可離線使用頁內目的地', async ({
      page,
      browser,
    }, info) => {
      const key = 'batch-link-' + (touch ? 'touch' : 'keyboard')
      await seedEditorPage(page, key, draft)

      const act = (node: Locator) => (touch ? node.tap() : node.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const node = (id: string) =>
        page.frameLocator('iframe[title="編輯畫布"]').locator(`[data-sigil-id="${id}"]`)
      const actions = layerActions(page, act, 'canvas')
      const editActions = touch ? actions : layerActions(page, act)
      const dialog = page.getByRole('dialog', { name: '批次修改連結', exact: true })
      const address = dialog.getByRole('textbox', { name: '網站網址' })
      const apply = dialog.getByRole('button', { name: '套用目的地', exact: true })
      const status = dialog.getByRole('status')
      async function pressCanvas(id: string) {
        const target = node(id)
        await target.scrollIntoViewIfNeeded()
        const hit = (await target.boundingBox())!
        const y = hit.y + hit.height / 2
        if (touch) await page.touchscreen.tap(hit.x + 10, y)
        else await page.mouse.click(hit.x + 10, y)
      }

      await pressCanvas('reserve')
      await act(button('搜尋指令'))
      const command = page.getByRole('dialog', { name: '指令面板' })
      const search = command.getByRole('combobox')
      await search.fill('選取同類圖層')
      if (touch) await command.getByRole('option', { name: '選取同類圖層' }).tap()
      else await search.press('Enter')
      await expect(node('waitlist')).toHaveAttribute('data-sigil-batch-selected', '1')
      await expect(actions.trigger).toBeFocused()

      await pressCanvas('notice')
      await act(actions.trigger)
      await expect(actions.item('批次修改連結')).toHaveCount(0)
      await act(actions.item('選取同類圖層 · 連結'))
      await editActions.choose('批次修改連結')
      await expect(address).toBeFocused()
      await expect(dialog).toContainText('為 2 個所選連結設定相同目的地。')
      await address.fill('javascript:alert(1)')
      await expect(status).toHaveText('請輸入有效的目的地。')
      await expect(apply).toBeDisabled()
      await address.fill(signup)
      await expect(status).toContainText('將更新 1 個連結')
      if (touch) await act(dialog.getByRole('button', { name: '取消', exact: true }))
      else await address.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(editActions.trigger).toBeFocused()
      await expect(node('reserve')).toHaveAttribute('href', '#opening')
      await expect(button('存檔')).toBeDisabled()

      await editActions.choose('批次修改連結')
      await address.fill(signup)
      if (touch) await act(apply)
      else await address.press('Enter')
      await expect(dialog).toBeHidden()
      await expect(node('reserve')).toHaveAttribute('href', signup)
      await expect(node('waitlist')).toHaveAttribute('href', signup)
      await expect(node('staff')).toHaveAttribute('href', '#opening')

      await actions.choose('批次修改連結')
      await address.fill(signup)
      await expect(status).toContainText('所選連結已使用此目的地。')
      await expect(apply).toBeDisabled()
      await dialog.getByRole('combobox', { name: '目的地類型' }).selectOption('section')
      await dialog.getByRole('combobox', { name: '頁內區段', exact: true }).selectOption('check-in')
      await expect(status).toContainText('將更新 2 個連結')
      await expect(status).toContainText('#check-in')
      await expect(apply).toBeInViewport()
      const bounds = (await dialog.boundingBox())!
      expect(bounds.x).toBeGreaterThanOrEqual(0)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(touch ? 320 : 1440)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'batch-link-mobile' : 'batch-link-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await act(apply)
      await expect(dialog).toBeHidden()
      async function checkDestination(href: string) {
        await expect(node('reserve')).toHaveAttribute('href', href)
        await expect(node('waitlist')).toHaveAttribute('href', href)
        await expect(node('staff')).toHaveAttribute('href', '#opening')
        await expect(node('waitlist')).toHaveAttribute('target', '_blank')
        await expect(node('waitlist')).toHaveAttribute('rel', 'noopener')
      }
      await checkDestination('#check-in')

      async function tool(name: string) {
        if (!(await button(name).isVisible())) await act(button('更多工具'))
        await act(button(name))
      }
      await tool('復原')
      await checkDestination(signup)
      await tool('重做')
      await checkDestination('#check-in')
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      await page.reload()
      await checkDestination('#check-in')
      await expect(button('存檔')).toBeDisabled()

      await tool('匯出')
      const download = page.waitForEvent('download')
      await act(
        page
          .getByRole('dialog', { name: '匯出 HTML' })
          .getByRole('button', { name: '下載 .html', exact: true }),
      )
      const file = info.outputPath('check-in.html')
      await (await download).saveAs(file)
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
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
        await expect(reader.getByRole('heading', { name: '報到須知' })).toHaveAttribute(
          'id',
          'check-in',
        )
        await reader.getByRole('link', { name: '預約正取' }).click()
        await expect.poll(() => new URL(reader.url()).hash).toBe('#check-in')
        await expect(reader.getByRole('link', { name: '登記候補' })).toHaveAttribute(
          'href',
          '#check-in',
        )
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }
    })
  })
}
