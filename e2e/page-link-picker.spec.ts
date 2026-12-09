import { expect, test, type Locator } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'
import { selectText, startEditing } from './inline-list-fixture'

type Host = { __sigil: SigilApp | SigilEditor }
const workshop = 'https://example.org/workshop?day=1'
const arrival = workshop + '#' + encodeURIComponent('交通方式')

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    test('搜尋其他頁面章節，將網址帶回文字和圖片連結', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const requests: string[] = []
      await page.route('https://example.org/**', (route) => {
        requests.push(route.request().url())
        return route.abort()
      })
      const query = '?sections&link-pages&link-catalog-retry'
      await page.goto((studio ? '/' : '/fixtures/viewport-sdk.html') + query)
      await page.evaluate(() => {
        const { engine } = (window as unknown as Host).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'source-link',
              tagName: 'a',
              type: 'text',
              content: 'Visit the workshop',
              attributes: { href: '/previous' },
            },
            {
              id: 'source-image',
              type: 'image',
              attributes: { src: 'https://placehold.co/200x120', alt: 'Workshop cover' },
              style: { width: '120px', display: 'block' },
            },
          ],
        })
      })
      const t = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const chooseName = t('選擇其他頁面', 'Choose another page')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const choose = page.getByRole('button', { name: chooseName, exact: true })
      const pages = page.getByRole('dialog', { name: chooseName, exact: true })
      const link = canvas.getByRole('link', { name: 'Visit the workshop' })
      const source = page.getByRole('textbox', { name: t('連結網址', 'Link address'), exact: true })
      async function select(id: string) {
        await page.evaluate(
          async ({ id, studio }) => {
            const app = (window as unknown as Host).__sigil
            app.engine.select(id)
            if (!studio) await app.runCommand('open-component-properties')
          },
          { id, studio },
        )
      }
      await select('source-link')
      await act(choose)
      await expect(pages.getByRole('status')).toHaveText(
        t('無法載入頁面。', 'Could not load pages.'),
      )
      await act(pages.getByRole('button', { name: t('重試', 'Retry') }))
      const search = pages.getByRole('searchbox', {
        name: t('搜尋頁面或章節', 'Search pages or sections'),
      })
      await expect(pages.getByRole('listitem')).toHaveCount(2)
      await expect(pages).not.toContainText('Invalid catalog URL')
      await search.fill('交通方式')
      await expect(pages.getByRole('listitem')).toHaveCount(1)
      const pageTitle = t('活動資訊', 'Workshop information')
      const pageResult = pages.getByRole('button', { name: new RegExp(pageTitle) })
      if (studio) {
        await search.press('ArrowDown')
        await expect(pageResult).toBeFocused()
      }
      await act(pageResult)
      const sections = page.getByRole('dialog', { name: pageTitle, exact: true })
      await expect(sections.getByRole('searchbox')).toHaveValue('交通方式')
      await expect(sections.getByRole('listitem')).toHaveCount(1)
      await expect(
        sections.getByRole('button', { name: t('連到整頁', 'Link to the page') }),
      ).toBeFocused()
      if (!studio && info.project.name === 'chromium') {
        expect(await sections.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(
          true,
        )
        await page.screenshot({ path: info.outputPath('cross-page-link-320.png') })
      }
      await act(sections.getByRole('button', { name: t('返回頁面清單', 'Back to pages') }))
      await expect(search).toHaveValue('交通方式')
      await act(pages.getByRole('button', { name: new RegExp(pageTitle) }))
      await act(sections.getByRole('button', { name: new RegExp(t('交通資訊', 'Getting here')) }))
      await expect(sections).toBeHidden()
      await expect(source).toHaveValue(arrival)
      await expect(link).toHaveAttribute('href', '/previous')
      await act(page.getByRole('button', { name: t('套用', 'Apply'), exact: true }))
      await expect(link).toHaveAttribute('href', arrival)
      await page.evaluate(() => (window as unknown as Host).__sigil.runCommand('undo'))
      await expect(link).toHaveAttribute('href', '/previous')

      await select('source-image')
      const imageSettings = page.locator('.sigil-image-link-field')
      const imageAddress = imageSettings.getByRole('textbox', {
        name: t('圖片連結', 'Image link'),
        exact: true,
      })
      await act(imageSettings.getByRole('button', { name: chooseName }))
      await act(pages.getByRole('button', { name: new RegExp(t('報名表', 'Registration')) }))
      await expect(imageAddress).toHaveValue('/registration')
      await expect(canvas.locator('a:has(img[data-sigil-id="source-image"])')).toHaveCount(0)
      await act(imageSettings.getByRole('button', { name: t('套用', 'Apply'), exact: true }))
      await expect(canvas.locator('a:has(img[data-sigil-id="source-image"])')).toHaveAttribute(
        'href',
        '/registration',
      )
      expect(requests).toEqual([])
      expect(errors).toEqual([])
    })
  })
}

test('反白文字可暫選其他頁面，再確認加入連結', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?link-pages')
  const heading = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
  await startEditing(page, heading)
  await selectText(page, 9, 15)
  await page.keyboard.press('ControlOrMeta+k')
  const source = page.getByRole('dialog', { name: 'Add link', exact: true })
  const address = source.getByRole('textbox', { name: 'Link address' })
  await address.fill('/typed-address')
  const choose = source.getByRole('button', { name: 'Choose another page' })
  const pages = page.getByRole('dialog', { name: 'Choose another page' })
  await choose.press('Enter')
  await expect(pages.getByRole('listitem')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(pages).toBeHidden()
  await expect(choose).toBeFocused()
  await expect(address).toHaveValue('/typed-address')
  await choose.press('Enter')
  await pages.getByRole('button', { name: /Workshop information/ }).press('Enter')
  await page.getByRole('button', { name: 'Link to the page' }).press('Enter')
  await expect(address).toHaveValue(workshop)
  await expect(heading.getByRole('link')).toHaveCount(0)
  await source.getByRole('button', { name: 'Apply', exact: true }).press('Enter')
  await expect(heading.getByRole('link', { name: 'agenda', exact: true })).toHaveAttribute(
    'href',
    workshop,
  )
  expect(errors).toEqual([])
})

test('活動草稿只提供已儲存且填寫讀者網址的其他頁面', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.addInitScript(() => {
    const doc = (title: string, canonicalUrl?: string) =>
      JSON.stringify({
        version: 1,
        meta: { title, canonicalUrl },
        root: {
          id: 'draft',
          type: 'section',
          children: [
            {
              id: 'catalog-link',
              type: 'text',
              tagName: 'a',
              content: '參加資訊',
              attributes: { href: '/old' },
            },
          ],
        },
      })
    localStorage.setItem('sigil-demo-activity-v1', doc('目前草稿', 'https://example.org/current'))
    localStorage.setItem(
      'sigil-demo-activity-page-v1:交通指引',
      doc('交通指引', 'https://example.org/arrival'),
    )
    localStorage.setItem('sigil-demo-activity-page-v1:未填網址', doc('未填網址'))
  })
  await page.goto('/activity/')
  const link = page.frameLocator('iframe[title="編輯畫布"]').getByRole('link', { name: '參加資訊' })
  await page.getByRole('treeitem', { name: '參加資訊', exact: true }).press('Enter')
  const choose = page.getByRole('button', { name: '選擇其他頁面' })
  await choose.press('Enter')
  const pages = page.getByRole('dialog', { name: '選擇其他頁面' })
  await expect(pages.getByRole('listitem')).toHaveCount(1)
  await pages.getByRole('button', { name: /交通指引/ }).press('Enter')
  await expect(page.getByRole('textbox', { name: '連結網址', exact: true })).toHaveValue(
    'https://example.org/arrival',
  )
  await expect(link).toHaveAttribute('href', '/old')
  expect(errors).toEqual([])
})
