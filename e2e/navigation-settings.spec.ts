import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import { prepareDemo } from './demo-fixture'

type Host = { __sigil: SigilApp | SigilEditor }
const crossPage = 'https://example.org/workshop?day=1#' + encodeURIComponent('交通方式')

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    test('插入、排序及匯出網站導覽，頁內與跨頁目的地可一起套用', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        studio
          ? '/?link-pages'
          : '/fixtures/viewport-sdk.html?sections&navigation-block&link-pages',
      )
      await page.evaluate(() => {
        const { engine } = (window as unknown as Host).__sigil
        engine.update(engine.getTree().id, { children: [] })
        engine.select(null)
      })
      const t = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const button = (zh: string, en: string) =>
        page.getByRole('button', { name: t(zh, en), exact: true })
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const initialName = t('網站導覽', 'Site navigation')
      const initialLink = t('回到頁首', 'Back to top')
      const title = t('導覽選單設定', 'Navigation menu settings')
      const run = (id: string) =>
        page.evaluate((id) => (window as unknown as Host).__sigil.runCommand(id), id)

      await act(button('加入第一個區塊', 'Add the first block'))
      await page.getByRole('searchbox', { name: t('搜尋區塊', 'Search blocks') }).fill(initialName)
      await act(button('預覽 網站導覽', 'Preview Site navigation'))
      const sample = page
        .getByRole('dialog', { name: t('區塊預覽', 'Block preview') })
        .locator('iframe[sandbox]')
        .first()
        .contentFrame()
        .getByRole('navigation', { name: initialName })
      await expect(sample).toHaveText(initialLink)
      await act(button('插入區塊', 'Insert block'))
      await expect(canvas.getByRole('navigation', { name: initialName })).toBeVisible()
      const ids = await page.evaluate(() => {
        const { engine } = (window as unknown as Host).__sigil
        const root = engine.getTree()
        const menu = root.children!.find((node) => node.tagName === 'nav')!
        engine.insert(root.id, {
          id: 'schedule-head',
          tagName: 'h2',
          type: 'text',
          content: 'Session schedule',
          attributes: { id: 'schedule' },
          style: { 'margin-top': '130vh', 'margin-bottom': '100vh' },
        })
        return { menu: menu.id, item: menu.children![0]!.children![0]!.children![0]!.id }
      })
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
      await select(ids.item)
      const trigger = page.getByRole('button', { name: title, exact: true })
      await act(trigger)
      const settings = page.getByRole('dialog', { name: title, exact: true })
      const name = settings.getByRole('textbox', { name: t('導覽名稱', 'Navigation name') })
      const text = settings.getByRole('textbox', { name: t('連結文字', 'Link text') })
      const href = settings.getByRole('textbox', { name: t('連結網址', 'Link address') })
      const editButton = (zh: string, en: string) =>
        settings.getByRole('button', { name: t(zh, en), exact: true })
      const apply = editButton('套用導覽設定', 'Apply navigation settings')
      const list = settings.getByRole('combobox', { name: t('編輯連結', 'Edit a link') })
      await expect(text).toHaveValue(initialLink)
      await expect(apply).toBeDisabled()
      await name.fill('Workshop navigation')
      await settings
        .getByRole('combobox', { name: t('排列方式', 'Layout') })
        .selectOption('vertical')
      await act(editButton('新增連結', 'Add link'))
      await expect(text).toBeFocused()
      await text.fill('Sessions')
      await href.fill('https://')
      await expect(href).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      const sections = settings.getByRole('combobox', {
        name: t('連到頁內區段', 'Link to a page section'),
      })
      await sections.selectOption('schedule-head')
      await expect(href).toHaveValue('#schedule')
      await page.evaluate(() => {
        ;(window as unknown as Host).__sigil.engine.update('schedule-head', {
          attributes: { id: 'current-schedule' },
        })
      })
      await expect(apply).toBeDisabled()
      await expect(sections).toHaveValue('')
      await sections.selectOption('schedule-head')
      await expect(href).toHaveValue('#current-schedule')
      await act(editButton('新增連結', 'Add link'))
      await text.fill('Workshop directions')
      await act(editButton('選擇其他頁面', 'Choose another page'))
      const picker = page.getByRole('dialog', { name: t('選擇其他頁面', 'Choose another page') })
      await act(
        picker.getByRole('button', { name: new RegExp(t('活動資訊', 'Workshop information')) }),
      )
      await act(
        page
          .getByRole('dialog', { name: t('活動資訊', 'Workshop information') })
          .getByRole('button', { name: new RegExp(t('交通資訊', 'Getting here')) }),
      )
      await expect(href).toHaveValue(crossPage)
      await settings.getByRole('checkbox', { name: t('在新分頁開啟', 'Open in a new tab') }).check()
      await act(editButton('上移', 'Move up'))
      await list.selectOption({ label: initialLink })
      await act(editButton('刪除連結', 'Remove link'))
      await expect(list.locator('option')).toHaveText(['Workshop directions', 'Sessions'])
      await expect(canvas.getByRole('navigation', { name: initialName })).toHaveText(initialLink)
      if (!studio && info.project.name === 'chromium') {
        expect(await settings.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(
          true,
        )
        await page.screenshot({ path: info.outputPath('navigation-settings-320.png') })
      }
      await act(apply)
      await expect(settings).toBeHidden()
      await expect(trigger).toBeFocused()
      const live = canvas.getByRole('navigation', { name: 'Workshop navigation' })
      await expect(live.locator('ul')).toHaveCSS('flex-direction', 'column')
      await expect(live.getByRole('link')).toHaveText(['Workshop directions', 'Sessions'])
      await expect(live.getByRole('link').first()).toHaveAttribute('href', crossPage)
      await expect(live.getByRole('link').first()).toHaveAttribute('rel', /noopener/)
      await expect(live.getByRole('link').first()).toHaveAttribute('target', '_blank')
      await run('undo')
      await expect(canvas.getByRole('navigation', { name: initialName })).toHaveText(initialLink)
      await run('redo')
      await expect(live.getByRole('link')).toHaveText(['Workshop directions', 'Sessions'])

      await select(ids.menu)
      await run('export-component-html')
      const exported = page.getByRole('dialog', {
        name: t('匯出元件 HTML', 'Export component HTML'),
      })
      const html = exported.getByRole('textbox', { name: t('HTML 片段', 'HTML fragment') })
      await expect(html).toHaveValue(/<nav[^>]*aria-label="Workshop navigation"/)
      await expect(html).toHaveValue(/<a[^>]*href="#current-schedule"[^>]*>Sessions<\/a>/)
      await page.keyboard.press('Escape')
      await act(button('預覽', 'Preview'))
      await act(live.getByRole('link', { name: 'Sessions', exact: true }))
      await expect(canvas.getByRole('heading', { name: 'Session schedule' })).toBeInViewport()

      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })
  })
}
