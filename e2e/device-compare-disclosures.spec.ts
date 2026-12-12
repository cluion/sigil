import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

function disclosure(id: string, title: string, ...children: ComponentNode[]): ComponentNode {
  return {
    id,
    type: 'section',
    tagName: 'details',
    children: [
      { id: id + '-summary', type: 'text', tagName: 'summary', content: title },
      ...children,
    ],
  }
}

const faq: ComponentNode[] = [
  { id: 'faq-spacer', type: 'section', style: { 'min-height': '510px' } },
  disclosure(
    'faq-booking',
    'Workshop booking',
    { id: 'faq-answer', type: 'text', content: 'Bring your printed ticket.' },
    disclosure('faq-cancellation', 'Cancellation policy', {
      id: 'faq-cancellation-answer',
      type: 'text',
      content: 'Cancel before Thursday.',
    }),
  ),
  {
    ...disclosure('faq-access', 'Wheelchair access', {
      id: 'faq-access-answer',
      type: 'text',
      content: 'Use the courtyard entrance.',
    }),
    hiddenOn: ['desktop'],
  },
  { id: 'faq-tail', type: 'section', style: { 'min-height': '1000px' } },
]

for (const touch of [false, true]) {
  test.describe(touch ? '320 px disclosures' : 'keyboard disclosures', () => {
    test.use({
      viewport: { width: touch ? 320 : 1370, height: touch ? 660 : 860 },
      hasTouch: touch,
    })

    test('locates the same disclosure in both device previews and restores reading state', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id]').first()).toBeVisible()
      await page.evaluate((children) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children })
      }, faq)
      await expect(canvas.locator('details[data-sigil-id="faq-booking"]')).toBeAttached()
      const snapshot = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const before = await snapshot()
      const locale = (en: string, zh: string) => (touch ? en : zh)
      const button = (owner: typeof page | Locator, en: string, zh: string) =>
        owner.getByRole('button', { name: locale(en, zh), exact: true })
      const use = (target: Locator) => (touch ? target.tap() : target.press('Enter'))
      const compare = button(page, 'Compare devices', '比較裝置')
      await use(button(page, 'Preview', '預覽'))
      await use(compare)
      const dialog = page.getByRole('dialog', {
        name: locale('Compare devices', '比較裝置'),
        exact: true,
      })
      const panel = page.getByRole('dialog', {
        name: locale('Compare disclosures', '摺疊內容對照'),
        exact: true,
      })
      const trigger = button(dialog, 'Compare disclosures', '摺疊內容對照')
      const controls = button(dialog, 'Preview controls', '預覽控制')
      const search = panel.getByRole('searchbox', {
        name: locale('Search disclosures', '搜尋摺疊內容'),
      })
      const differences = panel.getByRole('checkbox', {
        name: locale('Different states only', '只看狀態不同'),
      })

      async function open() {
        if (
          (await controls.isVisible()) &&
          (await controls.getAttribute('aria-expanded')) === 'false'
        )
          await use(controls)
        await expect(trigger).toBeEnabled()
        await use(trigger)
        await expect(search).toBeFocused()
      }
      function positions() {
        return Promise.all(
          [0, 1].map((index) =>
            dialog
              .locator('iframe')
              .nth(index)
              .evaluate((frame: HTMLIFrameElement) => {
                const doc = frame.contentDocument!
                const read = (id: string) =>
                  doc.querySelector<HTMLDetailsElement>('details[data-sigil-id="' + id + '"]')?.open
                return {
                  top: doc.scrollingElement!.scrollTop,
                  booking: read('faq-booking') ?? false,
                  cancellation: read('faq-cancellation') ?? false,
                  access: read('faq-access') ?? false,
                }
              }),
          ),
        )
      }
      await open()
      const start = await positions()
      expect(start.map(({ booking, cancellation }) => [booking, cancellation])).toEqual([
        [false, false],
        [false, false],
      ])
      const access = panel.getByRole('listitem').filter({ hasText: 'Wheelchair access' })
      await expect(access).toContainText(locale('Desktop', '桌面'))
      await expect(access).toContainText(locale('Hidden', '未顯示'))
      await differences.check()
      await expect(panel.getByRole('listitem')).toHaveCount(1)
      await expect(access).toBeVisible()
      await differences.uncheck()
      await search.fill('booking')
      await expect(panel.getByRole('listitem')).toHaveCount(1)
      const expandBooking = button(
        panel,
        'Expand both · Workshop booking',
        '兩欄都展開 · Workshop booking',
      )
      if (!touch) {
        await search.press('ArrowDown')
        await expect(expandBooking).toBeFocused()
      } else expect((await expandBooking.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await use(expandBooking)
      await expect(panel).toBeHidden()
      const located = dialog.getByRole('group', {
        name: locale('Located disclosure', '已定位摺疊區'),
      })
      await expect(located).toContainText('Workshop booking')
      await expect
        .poll(async () => (await positions()).every(({ top, booking }) => top > 100 && booking))
        .toBe(true)

      await use(button(dialog, 'Resume later', '稍後繼續'))
      await expect(dialog).toBeHidden()
      await use(compare)
      await open()
      await expect(search).toHaveValue('booking')
      const booking = panel.getByRole('listitem').filter({ hasText: 'Workshop booking' })
      await expect(booking.getByText(new RegExp(locale('Expanded$', '已展開$')))).toHaveCount(2)
      const collapseMobile = booking.getByRole('button', {
        name: new RegExp(
          locale('^Collapse · Mobile.* · Workshop booking$', '^收合 · 手機.* · Workshop booking$'),
        ),
      })
      const beforeMobile = await positions()
      await use(collapseMobile)
      await expect(panel).toBeHidden()
      await expect.poll(async () => (await positions())[1]?.booking).toBe(false)
      expect((await positions())[0]).toEqual(beforeMobile[0])

      const backToDisclosures = button(dialog, 'Back to disclosures', '返回摺疊清單')
      await use(backToDisclosures)
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('booking')
      await differences.check()
      await expect(
        booking.getByText(new RegExp(locale('Desktop.*Expanded$', '桌面.*已展開$'))),
      ).toBeVisible()
      await expect(
        booking.getByText(new RegExp(locale('Mobile.*Collapsed$', '手機.*已收合$'))),
      ).toBeVisible()
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('compare-disclosures.png'),
          animations: 'disabled',
        })
      await use(button(panel, 'Close', '關閉'))
      await expect(backToDisclosures).toBeFocused()
      await use(button(dialog, 'Resume later', '稍後繼續'))
      await expect(dialog).toBeHidden()
      await use(compare)
      await use(backToDisclosures)
      await expect(differences).toBeChecked()
      await expect(search).toHaveValue('booking')
      await use(button(panel, 'Collapse both · Workshop booking', '兩欄都收合 · Workshop booking'))
      await expect.poll(async () => (await positions()).every(({ booking }) => !booking)).toBe(true)

      await use(backToDisclosures)
      await expect(panel.getByRole('listitem')).toHaveCount(0)
      await expect(panel.getByRole('status')).toHaveText(
        locale(
          'No matching disclosures with different states.',
          '沒有符合搜尋且狀態不同的摺疊區。',
        ),
      )
      await differences.uncheck()
      await search.fill('Cancellation policy')
      const expandDesktop = panel.getByRole('button', {
        name: new RegExp(
          locale(
            '^Expand · Desktop.* · Cancellation policy$',
            '^展開 · 桌面.* · Cancellation policy$',
          ),
        ),
      })
      await use(expandDesktop)
      await expect
        .poll(async () =>
          (await positions()).map(({ booking, cancellation }) => [booking, cancellation]),
        )
        .toEqual([
          [true, true],
          [false, false],
        ])
      await use(backToDisclosures)
      await use(
        button(panel, 'Expand both · Cancellation policy', '兩欄都展開 · Cancellation policy'),
      )
      await expect
        .poll(async () =>
          (await positions()).every(({ booking, cancellation }) => booking && cancellation),
        )
        .toBe(true)
      await open()
      await search.fill('Wheelchair access')
      await use(
        button(panel, 'Expand and locate · Wheelchair access', '展開並定位 · Wheelchair access'),
      )
      await expect
        .poll(async () => (await positions()).map(({ access }) => access))
        .toEqual([false, true])

      await use(button(dialog, 'Back to reading position', '返回閱讀位置'))
      await expect.poll(positions).toEqual(start)
      await expect(backToDisclosures).toBeHidden()
      expect(await snapshot()).toEqual(before)
      expect(errors).toEqual([])
    })
  })
}
