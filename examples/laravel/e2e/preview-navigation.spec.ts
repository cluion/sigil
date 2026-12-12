import { expect, test, type Locator } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const title = '週末手作市集'
const height = (id: string, pixels: number): ComponentNode => ({
  id,
  type: 'section',
  style: { 'min-height': `${pixels}px` },
})
const draft: SigilDoc = {
  version: 1,
  meta: { title },
  root: {
    id: 'page',
    type: 'section',
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: title },
      height('before-guide', 650),
      {
        id: 'guide',
        type: 'section',
        attributes: { id: 'guide' },
        style: { height: '160px', 'overflow-y': 'auto' },
        children: [
          height('before-link', 190),
          {
            id: 'source',
            type: 'text',
            tagName: 'a',
            content: '查看報名辦法',
            attributes: { href: '#registration' },
          },
          height('after-link', 180),
        ],
      },
      height('before-information', 740),
      {
        id: 'information',
        type: 'section',
        attributes: { id: 'information' },
        style: { height: '180px', 'overflow-y': 'auto' },
        children: [
          height('before-terms', 260),
          {
            id: 'general',
            type: 'section',
            tagName: 'details',
            attributes: { id: 'general' },
            children: [
              { id: 'general-title', type: 'text', tagName: 'summary', content: '入場資訊' },
              { id: 'general-copy', type: 'text', tagName: 'p', content: '上午九點開放入場。' },
            ],
          },
          {
            id: 'faq',
            type: 'section',
            tagName: 'details',
            attributes: { id: 'faq' },
            children: [
              { id: 'faq-title', type: 'text', tagName: 'summary', content: '怎麼報名？' },
              {
                id: 'registration',
                type: 'text',
                tagName: 'a',
                content: '填寫報名表',
                attributes: { id: 'registration', href: '/register' },
              },
            ],
          },
          height('after-terms', 210),
        ],
      },
      height('before-location', 960),
      { id: 'venue', type: 'text', tagName: 'h2', content: '活動地點' },
      height('after-location', 850),
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 預覽返回' : '桌面鍵盤預覽返回', () => {
    test.use({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('從章節和頁內連結逐步返回，還原巢狀捲動與問答展開狀態', async ({ page }, info) => {
      const key = `preview-history-${touch ? 'touch' : 'keyboard'}`
      await seedEditorPage(page, key, {
        ...draft,
        meta: { title, device: touch ? 'mobile' : 'desktop' },
      })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const act = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      // Firefox's touch emulation can suppress pointer activation after leaving the iframe.
      const toolbar = (control: Locator) =>
        touch && info.project.name === 'firefox' ? control.press('Enter') : act(control)
      const previous = button('返回預覽上一處')
      const sections = button('跳至章節')
      const source = frame.getByRole('link', { name: '查看報名辦法' })
      const faq = frame.locator('#faq')
      const general = frame.locator('#general')
      const read = () =>
        frame.locator('html').evaluate((html) => {
          const doc = html.ownerDocument
          return [
            doc.defaultView!.scrollY,
            doc.querySelector('#guide')!.scrollTop,
            doc.querySelector('#information')!.scrollTop,
          ].map((offset) => Math.round(offset))
        })

      await expect(previous).toBeHidden()
      await act(button('預覽'))
      await expect(previous).toBeDisabled()
      const url = page.url()
      const navigationEntries = await page.evaluate(() => history.length)
      await act(general.locator('summary'))
      await expect(general).toHaveAttribute('open')
      await source.scrollIntoViewIfNeeded()
      if (!touch) await source.focus()
      const initial = await read()
      expect(initial[1]).toBeGreaterThan(50)
      await expect(faq).not.toHaveAttribute('open')
      await act(source)
      await expect(frame.getByRole('link', { name: '填寫報名表' })).toBeInViewport()
      await expect(general).toHaveAttribute('open')
      await expect(faq).toHaveAttribute('open')
      await expect(previous).toBeEnabled()
      const atRegistration = await read()
      expect(atRegistration[2]).toBeGreaterThan(100)

      await toolbar(sections)
      const search = page.getByRole('searchbox', { name: '搜尋標題或區段' })
      await search.fill('活動地點')
      const venue = frame.getByRole('heading', { name: '活動地點' })
      await toolbar(
        page.getByRole('dialog', { name: '跳至章節' }).getByRole('button', { name: /活動地點/ }),
      )
      await expect(venue).toBeInViewport()
      expect((await read())[0]!).toBeGreaterThan(atRegistration[0]!)
      await expect(previous).toBeInViewport()
      if (touch) expect((await previous.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'preview-back-mobile' : 'preview-back-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      await toolbar(previous)
      await expect.poll(read).toEqual(atRegistration)
      await expect(faq).toHaveAttribute('open')
      await expect(previous).toBeEnabled()
      await toolbar(previous)
      await expect.poll(read).toEqual(initial)
      await expect(source).toBeFocused()
      await expect(general).toHaveAttribute('open')
      await expect(faq).not.toHaveAttribute('open')
      await expect(previous).toBeDisabled()
      await expect(page).toHaveURL(url)
      expect(await page.evaluate(() => history.length)).toBe(navigationEntries)
      await expect(button('存檔')).toBeDisabled()

      await act(source)
      await expect(previous).toBeEnabled()
      await toolbar(button('編輯'))
      await expect(previous).toBeHidden()
      await toolbar(button('預覽'))
      await expect(previous).toBeDisabled()
    })
  })
}
