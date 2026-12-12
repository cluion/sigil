import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

function card(id: string, name: string, title: string): ComponentNode {
  return {
    id,
    type: 'section',
    name,
    children: [
      {
        id: `${id}-title`,
        type: 'text',
        tagName: 'h2',
        content: title,
        attributes: { id: `${id}-heading` },
      },
      {
        id: `${id}-link`,
        type: 'link',
        tagName: 'a',
        content: 'Registration',
        attributes: { href: '#legacy' },
      },
      {
        id: `${id}-details`,
        type: 'link',
        tagName: 'a',
        content: 'Arrival details',
        attributes: { href: '#legacy' },
      },
      {
        id: `${id}-jump`,
        type: 'link',
        tagName: 'a',
        content: 'Back to heading',
        attributes: { href: `#${id}-heading` },
      },
    ],
  }
}

const children: ComponentNode[] = [
  card('morning', 'Morning card', 'Original morning schedule'),
  card('evening', 'Evening card', 'Evening schedule'),
  {
    id: 'venue',
    type: 'section',
    name: 'Venue',
    attributes: { id: 'venue' },
    children: [
      {
        id: 'check-in',
        type: 'text',
        tagName: 'h2',
        content: 'Check in',
        attributes: { id: 'check-in' },
      },
      { id: 'doors', type: 'text', tagName: 'p', content: 'Doors open at 10.' },
    ],
  },
]

const button = (owner: Locator | Page, name: string) =>
  owner.getByRole('button', { name, exact: true })
const sandboxDenial =
  "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
const documentState = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ viewport: { width: studio ? 1360 : 320, height: 800 }, hasTouch: !studio })

    test('可換用先前複製的圖層，並在貼上前將失效連結改指向其他頁面', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const externalRequests: string[] = []
      await page.route('https://example.org/**', (route) => {
        externalRequests.push(route.request().url())
        return route.abort()
      })
      await page.goto(studio ? '/?link-pages' : '/fixtures/viewport-sdk.html?sections&link-pages')
      await page.evaluate((nodes) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children: nodes })
        engine.select('morning')
      }, children)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const t = (zh: string, en: string) => (studio ? zh : en)
      async function runCommand(name: string) {
        await use(button(page, t('搜尋指令', 'Search commands')))
        const palette = page.getByRole('dialog', { name: t('指令面板', 'Command palette') })
        await palette.getByRole('combobox').fill(name)
        await use(palette.getByRole('option', { name, exact: true }))
        await expect(palette).toBeHidden()
      }

      const copy = t('複製到暫存圖層', 'Copy to layer clipboard')
      await runCommand(copy)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('morning-title', { content: 'Revised morning schedule' })
        engine.select('evening')
      })
      await runCommand(copy)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('check-in'),
      )
      const before = await documentState(page)
      await runCommand(t('在此貼上圖層', 'Paste layers here'))
      const dialog = page.getByRole('dialog', { name: t('貼上暫存圖層', 'Paste copied layers') })
      const history = dialog.getByRole('combobox', {
        name: t('選擇已複製的圖層', 'Choose copied layers'),
      })
      const target = dialog.getByRole('combobox', { name: t('目的地', 'Destination'), exact: true })
      const edge = dialog.getByRole('combobox', { name: t('插入位置', 'Position'), exact: true })
      const anchor = dialog.getByRole('combobox', {
        name: t('插入參照元件', 'Insertion anchor'),
        exact: true,
      })
      await expect(history.locator('option:checked')).toContainText('Evening card')
      await expect(history).toBeInViewport()
      if (!studio) expect((await history.boundingBox())!.height + 0.001).toBeGreaterThanOrEqual(44)
      await expect(target).toHaveValue('venue')
      await expect(edge).toHaveValue('after')
      await expect(anchor).toHaveValue('check-in')

      const link = dialog.getByRole('combobox', {
        name: t('更換 #legacy 的目的地', 'Replace destination for #legacy'),
      })
      await use(dialog.locator('.sigil-layer-paste-links summary'))
      await link.focus()
      await link.selectOption('check-in')
      await expect(history).toBeInViewport()
      await history.selectOption({ value: '1' })
      await expect(history.locator('option:checked')).toContainText('Morning card')
      await expect(history.locator('option:checked')).toContainText('Original morning schedule')
      await expect(link).toHaveValue('')
      await expect(dialog.locator('[data-placement=incoming]')).toContainText('Morning card')
      await expect(target).toHaveValue('venue')
      await expect(edge).toHaveValue('after')
      await expect(anchor).toHaveValue('check-in')

      const choosePage = t('選擇其他頁面', 'Choose another page')
      const launch = button(dialog, choosePage)
      await expect(launch).toHaveAccessibleDescription('#legacy')
      await use(launch)
      const picker = page.getByRole('dialog', { name: choosePage, exact: true })
      await picker.getByRole('searchbox').fill('#交通方式')
      await expect(picker.getByRole('listitem')).toHaveCount(1)
      if (!studio && info.project.name === 'chromium') {
        expect(await picker.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
        await page.screenshot({ path: info.outputPath('clipboard-choose-page-320.png') })
      }
      await page.keyboard.press('Escape')
      await expect(picker).toBeHidden()
      await expect(launch).toBeFocused()
      await expect(link).toHaveValue('')

      await use(launch)
      await picker.getByRole('searchbox').fill('#交通方式')
      await use(picker.getByRole('button', { name: new RegExp(t('^交通資訊', '^Getting here')) }))
      const address = 'https://example.org/workshop?day=1#' + encodeURIComponent('交通方式')
      await expect(picker).toBeHidden()
      await expect(link.locator('option:checked')).toHaveText(address)
      await expect(link).toBeFocused()

      await use(button(dialog, t('預覽版面', 'Preview layout')))
      const preview = dialog.locator('.sigil-move-layout-viewport iframe')
      await expect
        .poll(() =>
          preview.evaluate(
            (iframe: HTMLIFrameElement) =>
              iframe.contentDocument?.querySelector('#venue')?.textContent,
          ),
        )
        .toContain('Original morning schedule')
      const changes = dialog.getByRole('list', {
        name: t('連結新目的地', 'New link destinations'),
      })
      await expect(changes.getByRole('listitem')).toHaveText('#legacy → ' + address)
      expect(await documentState(page)).toEqual(before)
      await use(button(dialog, t('貼上', 'Paste')))
      await expect(dialog).toBeHidden()
      const targetFrame = page.frameLocator('.sigil-canvas-iframe').locator('#venue')
      await expect(
        targetFrame.getByRole('heading', { name: 'Original morning schedule' }),
      ).toBeVisible()
      await expect(targetFrame.locator('#check-in + section')).toContainText(
        'Original morning schedule',
      )
      await expect(
        targetFrame.getByRole('link', { name: 'Registration', exact: true }),
      ).toHaveAttribute('href', address)
      await expect(targetFrame.getByRole('link', { name: 'Arrival details' })).toHaveAttribute(
        'href',
        address,
      )
      await expect(targetFrame.getByRole('link', { name: 'Back to heading' })).toHaveAttribute(
        'href',
        '#morning-heading-copy',
      )
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await documentState(page)).toEqual(before)
      expect(externalRequests).toEqual([])
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })
  })
}
