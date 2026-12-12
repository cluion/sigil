import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import { prepareDemo } from './demo-fixture'

type Host = { __sigil: SigilApp | SigilEditor }
const workshopUrl = 'https://example.org/workshop?day=1'
const directionsUrl = workshopUrl + '#' + encodeURIComponent('交通方式')

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    test('跨搜尋核對本頁區段和其他頁面，再一起加入導覽草稿', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/?link-pages' : '/fixtures/viewport-sdk.html?sections&link-pages')
      await page.evaluate(async (studio) => {
        const app = (window as unknown as Host).__sigil
        app.engine.update(app.engine.getTree().id, {
          children: [
            {
              id: 'batch-nav',
              type: 'section',
              tagName: 'nav',
              attributes: { 'data-sigil-navigation': 'v1', 'aria-label': 'Workshop navigation' },
              children: [
                {
                  id: 'batch-list',
                  type: 'section',
                  tagName: 'ul',
                  children: [
                    {
                      id: 'batch-item',
                      type: 'section',
                      tagName: 'li',
                      children: [
                        {
                          id: 'batch-register',
                          type: 'text',
                          tagName: 'a',
                          attributes: { href: '/registration' },
                          content: 'Register',
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              id: 'batch-schedule',
              type: 'text',
              tagName: 'h2',
              attributes: { id: 'schedule' },
              content: 'Session schedule',
            },
          ],
        })
        app.engine.select('batch-nav')
        if (!studio) await app.runCommand('open-component-properties')
      }, studio)
      const t = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const check = (control: Locator) => (studio ? control.press('Space') : control.tap())
      const title = t('批次加入連結', 'Add multiple links')
      const reviewTitle = t('核對已選連結', 'Review selected links')
      await act(
        page.getByRole('button', {
          name: t('導覽選單設定', 'Navigation menu settings'),
          exact: true,
        }),
      )
      const settings = page.getByRole('dialog', {
        name: t('導覽選單設定', 'Navigation menu settings'),
      })
      const batch = settings.getByRole('button', { name: title })
      const links = settings
        .getByRole('combobox', { name: t('編輯連結', 'Edit a link') })
        .locator('option')
      await act(batch)
      const picker = page.getByRole('dialog', { name: title, exact: true })
      const registration = picker.getByRole('checkbox', {
        name: t('報名表', 'Registration'),
        exact: true,
      })
      const results = picker.getByRole('searchbox', {
        name: t('搜尋頁面或章節', 'Search pages or sections'),
      })
      const arrival = t('交通資訊', 'Getting here')
      const workshop = t('活動資訊', 'Workshop information')
      const directions = picker.getByRole('checkbox', { name: new RegExp('^' + arrival) })
      const local = picker.getByRole('checkbox', { name: /^Session schedule/ })
      await expect(registration).toBeDisabled()
      await expect(registration).toHaveAccessibleDescription(
        new RegExp(t('已在選單', 'Already in the menu')),
      )
      await results.fill('交通方式')
      await expect(picker.getByRole('listitem')).toHaveCount(1)
      if (studio) {
        await results.press('ArrowDown')
        await expect(directions).toBeFocused()
      }
      await check(directions)
      await expect(directions).toBeChecked()
      await act(picker.getByRole('button', { name: t('取消', 'Cancel'), exact: true }))
      await expect(batch).toBeFocused()
      await expect(links).toHaveText(['Register'])

      await act(batch)
      await expect(directions).not.toBeChecked()
      await results.fill('交通方式')
      await check(directions)
      await results.fill('schedule')
      await check(local)
      await results.fill(workshop)
      await check(picker.getByRole('checkbox', { name: workshop, exact: true }))
      await expect(picker.getByRole('status').first()).toHaveText(
        t('已選取 3 個連結', '3 links selected'),
      )
      await act(picker.getByRole('button', { name: reviewTitle, exact: true }))
      const review = page.getByRole('dialog', { name: reviewTitle, exact: true })
      await expect(review.getByRole('listitem')).toHaveCount(3)
      await expect(review.getByRole('checkbox').first()).toHaveAccessibleName(
        new RegExp('^' + arrival),
      )
      await check(review.getByRole('checkbox', { name: /^Session schedule/ }))
      await expect(review.getByRole('listitem')).toHaveCount(2)
      await act(review.getByRole('button', { name: t('返回選擇', 'Back to destinations') }))
      await expect(results).toHaveValue(workshop)
      await results.fill('schedule')
      await check(local)
      await act(picker.getByRole('button', { name: reviewTitle, exact: true }))
      await expect(review.getByRole('checkbox').last()).toHaveAccessibleName(/^Session schedule/)
      if (!studio && info.project.name === 'chromium') {
        expect(
          await review.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
        ).toBe(true)
        await page.screenshot({ path: info.outputPath('navigation-batch-review-320.png') })
      }
      await act(
        review.getByRole('button', {
          name: t('加入選取的連結', 'Add selected links'),
          exact: true,
        }),
      )
      await expect(review).toBeHidden()
      await expect(links).toHaveText(['Register', arrival, workshop, 'Session schedule'])
      const live = page
        .frameLocator('.sigil-canvas-iframe')
        .getByRole('navigation', { name: 'Workshop navigation' })
      await expect(live.getByRole('link')).toHaveText(['Register'])
      await act(
        settings.getByRole('button', {
          name: t('套用導覽設定', 'Apply navigation settings'),
          exact: true,
        }),
      )
      await expect(live.getByRole('link')).toHaveText([
        'Register',
        arrival,
        workshop,
        'Session schedule',
      ])
      expect(
        await live
          .getByRole('link')
          .evaluateAll((items) => items.map((item) => item.getAttribute('href'))),
      ).toEqual(['/registration', directionsUrl, workshopUrl, '#schedule'])
      await page.evaluate(() => (window as unknown as Host).__sigil.runCommand('undo'))
      await expect(live.getByRole('link')).toHaveText(['Register'])
      expect(errors).toEqual([])
    })
  })
}
