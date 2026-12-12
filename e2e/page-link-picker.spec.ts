import { expect, test, type Locator } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'
import { selectText, startEditing } from './inline-list-fixture'

// Read the scriptless preview through its owning page.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

type Host = { __sigil: SigilApp | SigilEditor }
const workshop = 'https://example.org/workshop?day=1'
const arrival = workshop + '#' + encodeURIComponent('交通方式')

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 跨頁預覽' : '鍵盤跨頁預覽', () => {
    test.use({ hasTouch: touch, viewport: { width: 1360, height: 800 } })

    test('從畫布連結預覽另一份草稿的章節並返回原處', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      if (touch) await page.emulateMedia({ colorScheme: 'dark' })
      const requests: string[] = []
      await page.route('https://event-preview.example/**', (route) => {
        requests.push(route.request().url())
        return route.abort()
      })
      await page.addInitScript(() => {
        const site = 'https://event-preview.example'
        const draftKey = 'sigil-demo-activity-page-v1:'
        const link = (id: string, content: string, href: string) => ({
          id,
          type: 'text',
          tagName: 'a',
          attributes: { href },
          content,
          style: { display: 'block', padding: '12px' },
        })
        const save = (key: string, title: string, canonicalUrl: string, children: unknown[]) =>
          localStorage.setItem(
            key,
            JSON.stringify({
              version: 1,
              meta: { title, canonicalUrl },
              root: { id: 'root', type: 'section', children },
            }),
          )
        save('sigil-demo-activity-v1', '原稿', site + '/event', [
          { id: 'before-navigation', type: 'section', style: { height: '620px' } },
          link('gate-link', '查閱入口', '/arrival?day=2#' + encodeURIComponent('場館/入口')),
          link('missing-link', '查閱舊入口', site + '/arrival?day=2#old-entrance'),
          link('shared-link', '共用網址', site + '/shared'),
          { id: 'after-navigation', type: 'section', style: { height: '610px' } },
        ])
        save(draftKey + '抵達資訊', '交通與抵達', site + '/arrival?day=2', [
          {
            id: 'arrival-title',
            type: 'text',
            tagName: 'h2',
            content: '交通與抵達',
            style: { 'margin-bottom': '460px' },
          },
          {
            id: 'venue',
            type: 'text',
            tagName: 'h2',
            attributes: { id: '場館/入口' },
            content: '東側玻璃門',
            hiddenOn: ['mobile'],
            style: { color: '#173e33', background: '#e9f7ec', padding: '18px', margin: '16px' },
          },
          {
            id: 'directions',
            type: 'text',
            tagName: 'p',
            content: '從廣場繞到建築東側，報到處在玻璃門內右手邊。',
            style: { margin: '16px', 'font-size': '19px' },
          },
          {
            id: 'venue-photo',
            type: 'image',
            attributes: { src: site + '/venue.webp', alt: '入口照片' },
          },
          { id: 'after', type: 'section', style: { height: '380px' } },
        ])
        save(draftKey + '另一日期', '第一天', site + '/arrival?day=1', [])
        save(draftKey + '共用甲', '共用甲', site + '/shared', [])
        save(draftKey + '共用乙', '共用乙', site + '/shared', [])
      })
      await page.goto('/activity/')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const savedSource = () => page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))
      const before = await savedSource()
      await use(page.getByRole('treeitem', { name: '查閱入口', exact: true }))
      await page
        .locator('.sigil-inspector')
        .getByRole('textbox', { name: '內容', exact: true })
        .fill('查閱入口（尚未儲存）')
      await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
      await use(page.getByRole('button', { name: '手機', exact: true }))
      await use(page.getByRole('button', { name: '預覽', exact: true }))
      if (touch) await page.setViewportSize({ width: 320, height: 740 })
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const source = canvas.getByRole('link', { name: '查閱入口', exact: true })
      const review = page.getByRole('group', { name: '預覽連結網址', exact: true })
      const preview = review.getByRole('button', { name: '預覽連結頁面', exact: true })
      const dialog = page.getByRole('dialog', { name: '預覽連結頁面', exact: true })
      const back = dialog.getByRole('button', { name: '返回連結網址', exact: true })
      const iframe = dialog.locator('iframe')
      const target = iframe.contentFrame()
      const marker = target.locator('[data-sigil-preview-current]')
      const device = dialog.getByRole('combobox', { name: '預覽裝置', exact: true })
      const hiddenSection = dialog.getByText('目前裝置看不到此章節。', { exact: true })
      const editedSource = canvas.getByRole('link', { name: '查閱入口（尚未儲存）', exact: true })
      await editedSource.scrollIntoViewIfNeeded()
      const scrollTop = () =>
        canvas.locator('html').evaluate((html) => html.ownerDocument.scrollingElement!.scrollTop)
      const sourceScroll = await scrollTop()
      await use(editedSource)
      await expect(preview).toBeVisible()
      await use(preview)
      await expect(back).toBeFocused()
      await expect(dialog).toContainText('交通與抵達')
      await expect(iframe).toHaveAttribute('sandbox', 'allow-same-origin')
      await expect(device).toHaveValue('mobile')
      await expect(hiddenSection).toBeVisible()
      await expect(marker).toHaveCount(0)
      if (touch && info.project.name === 'chromium')
        await dialog.screenshot({ path: info.outputPath('linked-page-preview-hidden-320.png') })
      await device.selectOption('tablet')
      await expect(marker).toHaveText('東側玻璃門')
      await expect(marker).toBeInViewport()
      await expect(hiddenSection).toBeHidden()
      if (info.project.name === 'chromium') {
        expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        if (touch) expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await dialog.screenshot({
          path: info.outputPath(
            touch ? 'linked-page-preview-320.png' : 'linked-page-preview-desktop.png',
          ),
        })
      }
      if (touch) await use(back)
      else await back.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(preview).toBeFocused()
      await use(review.getByRole('button', { name: '回到連結', exact: true }))
      await expect(editedSource).toBeFocused()
      await expect.poll(scrollTop).toBe(sourceScroll)
      expect(await savedSource()).toBe(before)
      await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')

      await use(canvas.getByRole('link', { name: '查閱舊入口', exact: true }))
      await expect(preview).toBeVisible()
      await use(preview)
      await expect(
        dialog.getByText('此章節在目前的頁面快照中已移除或無法唯一辨認。', { exact: true }),
      ).toBeVisible()
      await expect(target.getByRole('heading', { name: '交通與抵達' })).toBeVisible()
      await expect(marker).toHaveCount(0)
      await use(back)
      await use(review.getByRole('button', { name: '回到連結', exact: true }))
      await use(canvas.getByRole('link', { name: '共用網址', exact: true }))
      await expect(review.getByRole('link', { name: '在新分頁開啟' })).toBeVisible()
      await expect(preview).toHaveCount(0)
      await use(review.getByRole('button', { name: '回到連結', exact: true }))
      await expect(editedSource).toBeVisible()
      await use(page.getByRole('button', { name: '編輯', exact: true }))
      const previewMode = page.getByRole('button', { name: '預覽', exact: true })
      await expect(previewMode).toHaveAttribute('aria-pressed', 'false')
      await expect(previewMode).toBeFocused()
      if (touch) {
        const more = page.getByRole('button', { name: '更多工具', exact: true })
        await use(more)
        await expect(more).toHaveAttribute('aria-expanded', 'true')
      }
      await use(page.getByRole('button', { name: '復原', exact: true }))
      await expect(source).toBeVisible()
      expect(await savedSource()).toBe(before)
      expect(requests).toEqual([])
      expect(errors).toEqual([])
    })

    test('開啟連結草稿編輯並返回來源，保留兩邊的修改與工作位置', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const sourceKey = 'sigil-demo-activity-v1'
      const draftKey = 'sigil-demo-activity-page-v1:場地資料'
      await page.addInitScript(
        ({ sourceKey, draftKey }) => {
          if (sessionStorage.getItem('linked-draft-fixture')) return
          sessionStorage.setItem('linked-draft-fixture', 'ready')
          const site = 'https://event-preview.example'
          const save = (key: string, canonicalUrl: string, children: unknown[]) =>
            localStorage.setItem(
              key,
              JSON.stringify({
                version: 1,
                meta: { canonicalUrl },
                root: {
                  id: key === sourceKey ? 'source-root' : 'venue-root',
                  type: 'section',
                  children,
                },
              }),
            )
          save(sourceKey, site + '/event', [
            { id: 'before-link', type: 'section', style: { height: '820px' } },
            {
              id: 'directions-link',
              type: 'text',
              tagName: 'a',
              content: '查看場地',
              attributes: { href: '/venue#entrance' },
              style: { display: 'block', padding: '14px' },
            },
            { id: 'after-link', type: 'section', style: { height: '700px' } },
          ])
          save(draftKey, site + '/venue', [
            {
              id: 'entrance',
              type: 'text',
              tagName: 'h2',
              content: '場地入口',
              attributes: { id: 'entrance' },
              hiddenOn: ['desktop', 'mobile'],
            },
          ])
        },
        { sourceKey, draftKey },
      )
      await page.goto('/activity/')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const inspect = page
        .locator('.sigil-inspector')
        .getByRole('textbox', { name: '內容', exact: true })
      const viewport = page.locator('.sigil-canvas-iframe')
      const scroll = () =>
        viewport.evaluate((iframe: HTMLIFrameElement) => iframe.contentWindow!.scrollY)
      await use(page.getByRole('treeitem', { name: '查看場地', exact: true }))
      await inspect.fill('查看活動場地')
      await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
      await use(page.getByRole('button', { name: '手機', exact: true }))
      await use(page.getByRole('button', { name: '預覽', exact: true }))
      if (touch) await page.setViewportSize({ width: 320, height: 740 })
      const link = canvas.getByRole('link', { name: '查看活動場地', exact: true })
      await link.scrollIntoViewIfNeeded()
      await use(link)
      const preview = page.getByRole('button', { name: '預覽連結頁面', exact: true })
      const dialog = page.getByRole('dialog', { name: '預覽連結頁面', exact: true })
      const edit = dialog.getByRole('button', { name: '開啟草稿編輯', exact: true })
      const back = dialog.getByRole('button', { name: '返回連結網址', exact: true })
      const device = dialog.getByRole('combobox', { name: '預覽裝置' })
      await use(preview)
      await device.selectOption('tablet')
      await expect(
        dialog.frameLocator('iframe').locator('[data-sigil-preview-current]'),
      ).toHaveText('場地入口')
      await page.evaluate((key) => {
        const saved = JSON.parse(localStorage.getItem(key)!)
        saved.root.children[0].content = '更新後的場地入口'
        localStorage.setItem(key, JSON.stringify(saved))
      }, draftKey)
      await use(edit)
      await expect(
        dialog.getByText('連結草稿已變更。請返回連結網址，再開啟預覽核對。'),
      ).toBeVisible()
      await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
      await use(back)
      await use(preview)
      await device.selectOption('tablet')
      await expect(
        dialog.frameLocator('iframe').locator('[data-sigil-preview-current]'),
      ).toHaveText('更新後的場地入口')
      const originScroll = await scroll()
      const originWidth = await viewport.evaluate(
        (iframe: HTMLIFrameElement) => iframe.contentWindow!.innerWidth,
      )
      await Promise.all([
        page.waitForURL((url) => url.searchParams.get('draft') === '場地資料'),
        use(edit),
      ])
      const goBack = page.getByRole('button', { name: '返回來源草稿「預設草稿」', exact: true })
      await expect(goBack).toBeVisible()
      await expect(page).not.toHaveURL(/[?&](?:component|linked-from)=/)
      const heading = canvas.locator('h2[data-sigil-id="entrance"]')
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      await expect(heading).toHaveText('更新後的場地入口')
      await expect
        .poll(() =>
          viewport.evaluate((iframe: HTMLIFrameElement) => iframe.contentWindow!.innerWidth),
        )
        .toBe(768)
      await expect
        .poll(() => page.evaluate((key) => localStorage.getItem(key), sourceKey))
        .toContain('查看活動場地')
      if (touch && info.project.name === 'chromium') {
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          320,
        )
        await page.screenshot({
          path: info.outputPath('linked-draft-editor-320.png'),
          animations: 'disabled',
        })
      }
      await startEditing(page, heading, touch)
      await heading.fill('玻璃門入口')
      await use(page.getByRole('button', { name: '完成編輯', exact: true }))
      await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
      await Promise.all([page.waitForURL((url) => !url.searchParams.has('draft')), use(goBack)])
      await expect(goBack).toBeHidden()
      await expect(page.getByRole('button', { name: '編輯', exact: true })).toBeVisible()
      await expect.poll(scroll).toBe(originScroll)
      await expect
        .poll(() =>
          viewport.evaluate((iframe: HTMLIFrameElement) => iframe.contentWindow!.innerWidth),
        )
        .toBe(originWidth)
      await expect(link).toBeInViewport()
      await expect
        .poll(() => page.evaluate((key) => localStorage.getItem(key), draftKey))
        .toContain('玻璃門入口')
      expect(errors).toEqual([])
    })

    test('跨草稿核對連入連結並在返回時接續所選章節與搜尋', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const sourceKey = 'sigil-demo-activity-page-v1:宣傳首頁'
      await page.addInitScript((sourceKey) => {
        if (sessionStorage.getItem('incoming-draft-fixture')) return
        sessionStorage.setItem('incoming-draft-fixture', 'ready')
        const pageUrl = 'https://season.example/event?day=2'
        const save = (key: string, canonicalUrl: string, children: unknown[]) =>
          localStorage.setItem(
            key,
            JSON.stringify({
              version: 1,
              meta: { canonicalUrl },
              root: { id: 'root', type: 'section', children },
            }),
          )
        const link = (id: string, content: string, href: string) => ({
          id,
          type: 'text',
          tagName: 'a',
          content,
          attributes: { href },
        })
        save('sigil-demo-activity-v1', pageUrl, [
          {
            id: 'entrance',
            type: 'text',
            tagName: 'h2',
            content: '早場入口',
            attributes: { id: '入口' },
            hiddenOn: ['mobile'],
          },
          {
            id: 'evening',
            type: 'text',
            tagName: 'h2',
            content: '晚場場地',
            attributes: { id: 'evening' },
          },
        ])
        save(sourceKey, 'https://season.example/home', [
          link('entry-link', '報到入口', '/event?day=2#' + encodeURIComponent('入口')),
          link('venue-link', '晚場時間', '/event?day=2#evening'),
          link('wrong-day', '其他日期', '/event?day=3#evening'),
        ])
        save('sigil-demo-activity-page-v1:合作夥伴', 'https://partner.example/news', [
          link('old-link', '舊版交通訊息', pageUrl + '#removed'),
          link('same-path', '合作站自己的活動', '/event?day=2#removed'),
        ])
        save('sigil-demo-activity-page-v1:共用正式網址的備稿', pageUrl, [])
      }, sourceKey)
      if (touch) await page.emulateMedia({ colorScheme: 'dark' })
      await page.goto('/activity/')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(page.getByRole('treeitem', { name: '早場入口', exact: true }))
      if (touch) await page.setViewportSize({ width: 320, height: 760 })
      await use(page.locator('.host-options summary'))
      await use(page.getByRole('button', { name: '檢查連入連結' }))
      const dialog = page.getByRole('dialog', { name: '連入連結', exact: true })
      const resultList = dialog.getByRole('list', { name: '連入連結清單' })
      const results = resultList.getByRole('listitem')
      const filter = dialog.getByRole('combobox', { name: '顯示範圍' })
      const search = dialog.getByRole('searchbox', { name: '搜尋連結' })
      const entrance = results.filter({ hasText: '報到入口' })
      const locate = entrance.getByRole('button', { name: '在草稿定位', exact: true })
      const refresh = dialog.getByRole('button', { name: '重新檢查' })
      await expect(results).toHaveCount(3)
      await expect(dialog.getByText(/有其他草稿共用這個正式網址/)).toBeVisible()
      await filter.selectOption('issues')
      await expect(results).toHaveCount(2)
      await expect(entrance).toContainText('手機')
      await expect(results.filter({ hasText: '舊版交通訊息' })).toContainText('找不到已編輯的錨點')
      await filter.selectOption('selected')
      await expect(results).toHaveCount(1)
      await expect(entrance).toContainText('#入口')
      await search.fill('宣傳 報到')
      if (touch && info.project.name === 'chromium') {
        expect(await dialog.evaluate((panel) => panel.scrollWidth)).toBeLessThanOrEqual(300)
        await dialog.screenshot({ path: info.outputPath('incoming-links-320.png') })
      }
      await page.evaluate((key) => {
        const doc = JSON.parse(localStorage.getItem(key)!)
        doc.root.children[0].content = '報到入口（更新）'
        localStorage.setItem(key, JSON.stringify(doc))
      }, sourceKey)
      await use(locate)
      await expect(dialog.getByText('來源草稿已變更。請重新檢查這份清單。')).toBeVisible()
      await use(refresh)
      await expect(entrance).toContainText('報到入口（更新）')
      await Promise.all([
        page.waitForURL((url) => url.searchParams.get('draft') === '宣傳首頁'),
        use(locate),
      ])
      await expect(
        page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="entry-link"]'),
      ).toHaveAttribute('data-sigil-selected', '1')
      await expect(dialog).toBeHidden()
      const back = page.getByRole('button', { name: '返回連入連結檢查' })
      await Promise.all([page.waitForURL((url) => !url.searchParams.has('draft')), use(back)])
      await expect(dialog).toBeVisible()
      await expect(search).toHaveValue('宣傳 報到')
      await expect(filter).toHaveValue('selected')
      await expect(results).toHaveCount(1)
      await expect(locate).toBeFocused()
      await use(dialog.getByRole('button', { name: '關閉', exact: true }))
      await expect(dialog).toBeHidden()
      expect(errors).toEqual([])
    })

    test('在目的草稿選章節，於來源核對並可復原連入連結修復', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      if (touch) await page.setViewportSize({ width: 320, height: 740 })
      const targetKey = 'sigil-demo-activity-v1'
      const sourceKey = 'sigil-demo-activity-page-v1:活動資訊'
      const oldHref = '/event?day=2#removed'
      const newHref = '/event?day=2#' + encodeURIComponent('新入口')
      await page.addInitScript(
        ({ targetKey, sourceKey, oldHref }) => {
          if (sessionStorage.getItem('incoming-repair-fixture')) return
          sessionStorage.setItem('incoming-repair-fixture', 'ready')
          const save = (key: string, canonicalUrl: string, children: unknown[]) =>
            localStorage.setItem(
              key,
              JSON.stringify({
                version: 1,
                meta: { canonicalUrl },
                root: { id: 'root', type: 'section', children },
              }),
            )
          save(targetKey, 'https://season.example/event?day=2', [
            {
              id: 'entry',
              type: 'text',
              tagName: 'h2',
              content: '報到與交通',
              attributes: { id: '新入口' },
            },
            {
              id: 'desktop-entry',
              type: 'text',
              tagName: 'h2',
              content: '桌面專用入口',
              attributes: { id: 'desktop-entry' },
              hiddenOn: ['mobile', 'tablet'],
            },
          ])
          save(sourceKey, 'https://season.example/home', [
            {
              id: 'north-link',
              type: 'text',
              tagName: 'a',
              content: '北門報到',
              attributes: { href: oldHref, target: '_blank' },
            },
            {
              id: 'unreviewed',
              type: 'text',
              tagName: 'a',
              content: '另一場次',
              attributes: { href: oldHref },
            },
          ])
        },
        { targetKey, sourceKey, oldHref },
      )
      await page.goto('/activity/')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const baseTarget = await page.evaluate((key) => localStorage.getItem(key)!, targetKey)
      await use(page.locator('.host-options summary'))
      await use(button('檢查連入連結'))
      const audit = page.getByRole('dialog', { name: '連入連結', exact: true })
      const results = audit.getByRole('listitem')
      const filter = audit.getByRole('combobox', { name: '顯示範圍' })
      await filter.selectOption('issues')
      await audit.getByRole('searchbox').fill('北門')
      await expect(results).toHaveCount(1)
      const fix = results.getByRole('button', { name: '修復目的地' })
      const picker = page.getByRole('dialog', { name: '選擇新章節', exact: true })
      const destination = picker.getByRole('combobox', { name: '新的目的章節' })
      const next = picker.getByRole('button', { name: '前往來源核對' })
      await use(fix)
      await expect(destination).toBeFocused()
      await expect(destination.getByRole('option', { name: /桌面專用入口/ })).toHaveCount(0)
      await expect(next).toBeDisabled()
      await destination.selectOption({ label: '整頁' })
      await expect(picker.locator('#draft-link-repair-preview')).toHaveText('/event?day=2')
      await destination.selectOption('新入口')
      await expect(picker).toContainText(newHref)
      await use(picker.getByRole('button', { name: '返回清單' }))
      await expect(fix).toBeFocused()
      await use(fix)
      await destination.selectOption('新入口')
      await Promise.all([
        page.waitForURL((url) => url.searchParams.get('draft') === '活動資訊'),
        use(next),
      ])
      const confirm = page.getByRole('dialog', { name: '核對連結修復', exact: true })
      const apply = confirm.getByRole('button', { name: '套用新目的地', exact: true })
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const source = frame.locator('[data-sigil-id="north-link"]')
      await expect(confirm).toContainText(newHref)
      await expect(source).toHaveAttribute('href', oldHref)
      await expect(page).not.toHaveURL(/[?&]review-link-repair=/)
      if (touch && info.project.name === 'chromium') {
        expect(await confirm.evaluate((panel) => panel.scrollWidth <= panel.clientWidth + 1)).toBe(
          true,
        )
        await confirm.screenshot({ path: info.outputPath('incoming-repair-320.png') })
      }
      await page.evaluate((key) => {
        const doc = JSON.parse(localStorage.getItem(key)!)
        doc.root.children[0].attributes.id = 'moved'
        localStorage.setItem(key, JSON.stringify(doc))
      }, targetKey)
      await use(apply)
      await expect(confirm.getByText('連結或目的章節已變更。請返回連入連結檢查。')).toBeVisible()
      await expect(source).toHaveAttribute('href', oldHref)
      await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), {
        key: targetKey,
        raw: baseTarget,
      })
      await use(apply)
      await expect(confirm).toBeHidden()
      await expect(source).toHaveAttribute('href', newHref)
      await expect(source).toHaveAttribute('target', '_blank')
      await expect(frame.locator('[data-sigil-id="unreviewed"]')).toHaveAttribute('href', oldHref)
      await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
      const undo = button('復原')
      if (!(await undo.isVisible())) await use(button('更多工具'))
      await use(undo)
      await expect(source).toHaveAttribute('href', oldHref)
      const redo = button('重做')
      if (!(await redo.isVisible())) await use(button('更多工具'))
      await use(redo)
      await expect(source).toHaveAttribute('href', newHref)
      const back = button('返回連入連結檢查')
      await Promise.all([page.waitForURL((url) => !url.searchParams.has('draft')), use(back)])
      await expect(audit).toBeVisible()
      await expect(filter).toHaveValue('issues')
      await expect(audit.getByRole('searchbox')).toHaveValue('北門')
      await expect(results).toHaveCount(0)
      await audit.getByRole('searchbox').fill('')
      await expect(results).toHaveCount(1)
      await expect(results).toContainText('另一場次')
      const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), sourceKey)
      expect(saved.root.children[0].attributes.href).toBe(newHref)
      expect(errors).toEqual([])
    })
  })
}

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    test('在選擇頁內區段前核對裝置，返回來源後保留篩選', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      await page.evaluate(() => {
        const { engine } = (window as unknown as Host).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'source-link',
              type: 'text',
              tagName: 'a',
              content: 'View the schedule',
              attributes: { href: '#desktop-schedule' },
            },
            {
              id: 'source-image',
              type: 'image',
              attributes: { src: 'https://placehold.co/200x120', alt: 'Workshop cover' },
              hiddenOn: ['mobile'],
            },
            {
              id: 'desktop-schedule',
              type: 'section',
              name: 'Desktop schedule',
              attributes: { id: 'desktop-schedule' },
              hiddenOn: ['mobile'],
            },
            {
              id: 'alternate-schedule',
              type: 'text',
              tagName: 'h2',
              content: 'Alternate schedule',
              responsiveStyles: { mobile: { display: 'none' } },
            },
            {
              id: 'common-schedule',
              type: 'section',
              name: 'Common schedule',
              attributes: { id: 'common-schedule' },
              children: [
                { id: 'details', type: 'text', tagName: 'p', content: 'Workshop details' },
              ],
            },
          ],
        })
      })
      const t = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const select = (id: string) =>
        page.evaluate(
          async ({ id, studio }) => {
            const app = (window as unknown as Host).__sigil
            app.engine.select(id)
            if (!studio) await app.runCommand('open-component-properties')
          },
          { id, studio },
        )
      const node = (id: string) =>
        page.frameLocator('.sigil-canvas-iframe').locator(`[data-sigil-id="${id}"]`)
      await select('source-link')
      const scope = page.locator('.sigil-link-fields:not(.sigil-image-link-field)')
      const target = (panel: Locator) =>
        panel.getByRole('combobox', { name: t('連到頁內區段', 'Link to section'), exact: true })
      const checkbox = (panel: Locator) =>
        panel.getByRole('checkbox', {
          name: t('只看各來源裝置都可見的區段', 'Only sections visible on all source devices'),
          exact: true,
        })
      const hidden = t('手機隱藏', 'Hidden on Mobile')
      const field = target(scope)
      const saved = field.locator('option[value="desktop-schedule"]')
      const alternate = field.locator('option[value="alternate-schedule"]')
      await expect(saved).toContainText(hidden)
      await expect(alternate).toContainText(hidden)
      await expect(field).toHaveValue('desktop-schedule')
      const filter = checkbox(scope)
      if (studio) await filter.press('Space')
      else await filter.tap()
      await expect(filter).toBeChecked()
      await expect(alternate).toHaveCount(0)
      await expect(field).toHaveValue('desktop-schedule')
      await expect(saved).toHaveText(t('目前', 'Current') + ' · Desktop schedule')
      const filterStatus = scope.locator('.sigil-link-target-filter').getByRole('status')
      await expect(filterStatus).toContainText(
        t('目前區段在手機隱藏', 'The current section is hidden on Mobile'),
      )
      await expect(node('source-link')).toHaveAttribute('href', '#desktop-schedule')
      if (!studio && info.project.name === 'chromium') {
        const bounds = (await filter.locator('..').boundingBox())!
        expect(bounds.height).toBeGreaterThanOrEqual(44)
        await filterStatus.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await page.screenshot({ path: info.outputPath('link-target-visibility-320.png') })
      }

      const search = scope.getByRole('searchbox', { name: t('搜尋區段', 'Search sections') })
      await search.fill('common')
      await field.selectOption('common-schedule')
      await expect(node('source-link')).toHaveAttribute('href', '#common-schedule')
      await act(
        scope.getByRole('button', {
          name: t('在畫布定位區段', 'Show section on canvas'),
          exact: true,
        }),
      )
      await expect(node('common-schedule')).toHaveAttribute('data-sigil-selected', '1')
      await act(
        page.getByRole('button', { name: t('返回連結來源', 'Back to link source'), exact: true }),
      )
      await expect(node('source-link')).toHaveAttribute('data-sigil-selected', '1')
      await expect(filter).toBeChecked()
      await expect(search).toHaveValue('common')
      await expect(search).toBeFocused()

      await select('source-image')
      const imageFields = page.locator('.sigil-image-link-field')
      await expect(target(imageFields).locator('option[value="desktop-schedule"]')).toHaveText(
        'Desktop schedule',
      )
      await expect(checkbox(imageFields)).toBeHidden()
      expect(errors).toEqual([])
    })

    test('先預覽同名區段，再確認文字或圖片的頁內連結', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      await page.evaluate(() => {
        const { engine } = (window as unknown as Host).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'preview-source',
              type: 'text',
              tagName: 'a',
              content: 'See the workshop',
              attributes: { href: '#arrival' },
            },
            {
              id: 'preview-photo',
              type: 'image',
              attributes: { src: 'https://placehold.co/200x120', alt: 'Workshop photograph' },
            },
            {
              id: 'arrival',
              type: 'section',
              name: 'Arrival',
              attributes: { id: 'arrival' },
              children: [
                { id: 'arrival-note', type: 'text', content: 'Arrive ten minutes early.' },
              ],
            },
            ...[
              ['morning', 'Morning session', 'Bring your own paper.'],
              ['evening', 'Evening session', 'Paper and tools are provided.'],
            ].map(([id, name, content], index) => ({
              id: id!,
              type: 'section',
              name,
              style: { padding: '18px', background: index ? '#e0f2e9' : '#fdeecb' },
              children: [
                { id: id + '-title', type: 'text', tagName: 'h2', content: 'Studio details' },
                { id: id + '-details', type: 'text', tagName: 'p', content },
              ],
            })),
          ],
        })
      })
      const local = (zh: string, en: string) => (studio ? zh : en)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const name = local('預覽頁內區段', 'Preview page section')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const node = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      const dialog = page.getByRole('dialog', { name, exact: true })
      const destination = dialog.getByRole('combobox', {
        name: local('連到頁內區段', 'Link to section'),
        exact: true,
      })
      const iframe = dialog.locator('iframe')
      const previewLocation = () =>
        iframe.evaluate((frame: HTMLIFrameElement) => {
          const doc = frame.contentDocument
          const location = doc?.querySelector('[data-link-section-location]')
          const box = location?.getBoundingClientRect()
          return {
            id: location?.getAttribute('data-sigil-id'),
            visible: !!(
              box &&
              box.width > 0 &&
              box.top >= 0 &&
              box.bottom <= (frame.contentWindow?.innerHeight ?? 0)
            ),
            context: location?.nextElementSibling?.textContent,
          }
        })
      const commit = dialog.getByRole('button', {
        name: local('連到此區段', 'Link to this section'),
        exact: true,
      })
      const undo = () => page.evaluate(() => (window as unknown as Host).__sigil.engine.undo())
      const select = (id: string) =>
        page.evaluate(
          async ({ id, studio }) => {
            const app = (window as unknown as Host).__sigil
            app.engine.select(id)
            if (!studio) await app.runCommand('open-component-properties')
          },
          { id, studio },
        )

      await select('preview-source')
      const fields = page.locator('.sigil-link-fields:not(.sigil-image-link-field)')
      const address = fields.getByRole('textbox', { name: local('連結網址', 'Link address') })
      const search = fields.getByRole('searchbox', { name: local('搜尋區段', 'Search sections') })
      const open = fields.getByRole('button', { name, exact: true })
      await search.fill('studio details')
      await address.fill('/unapplied-draft')
      await use(open)
      await expect(dialog.getByRole('searchbox')).toHaveValue('studio details')
      await expect(destination).toHaveValue('morning-title')
      await expect.poll(previewLocation).toMatchObject({ id: 'morning-title', visible: true })
      await expect(iframe).toHaveAttribute('sandbox', 'allow-same-origin')
      await iframe.evaluate((el) => el.setAttribute('data-test-frame', 'initial'))
      await destination.selectOption('evening-title')
      await expect.poll(previewLocation).toMatchObject({ id: 'evening-title', visible: true })
      await expect(iframe).toHaveAttribute('data-test-frame', 'initial')
      await dialog
        .getByRole('combobox', { name: local('預覽裝置', 'Preview device') })
        .selectOption('mobile')
      await expect.poll(previewLocation).toMatchObject({
        id: 'evening-title',
        visible: true,
        context: 'Paper and tools are provided.',
      })
      await expect(node('preview-source')).toHaveAttribute('href', '#arrival')
      await expect(node('evening-title')).not.toHaveAttribute('id')
      if (!studio && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('link-section-preview-320.png'),
          animations: 'disabled',
        })
      }
      if (studio) await destination.press('Escape')
      else await use(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(dialog).toBeHidden()
      await expect(open).toBeFocused()
      await expect(address).toHaveValue('/unapplied-draft')
      await expect(search).toHaveValue('studio details')

      await use(open)
      await destination.selectOption('evening-title')
      await use(commit)
      await expect(dialog).toBeHidden()
      await expect(node('preview-source')).toHaveAttribute('href', '#studio-details')
      await expect(node('evening-title')).toHaveAttribute('id', 'studio-details')
      await expect(node('morning-title')).not.toHaveAttribute('id')
      await undo()
      await expect(node('preview-source')).toHaveAttribute('href', '#arrival')
      await expect(node('evening-title')).not.toHaveAttribute('id')

      await select('preview-photo')
      await use(page.locator('.sigil-image-link-field').getByRole('button', { name, exact: true }))
      await destination.selectOption('evening-title')
      await expect.poll(previewLocation).toMatchObject({ id: 'evening-title', visible: true })
      await use(commit)
      await expect(dialog).toBeHidden()
      await expect(node('preview-photo').locator('..')).toHaveAttribute('href', '#studio-details')
      await expect(node('evening-title')).toHaveAttribute('id', 'studio-details')
      await undo()
      await expect(node('preview-photo').locator('..')).not.toHaveAttribute('href')
      await expect(node('evening-title')).not.toHaveAttribute('id')
      expect(errors).toEqual([])
    })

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
      const pageTitle = t('活動資訊', 'Workshop information')
      const sectionTitle = t('交通資訊', 'Getting here')
      const pageResult = pages.getByRole('button', { name: new RegExp(pageTitle) })
      if (studio) {
        await search.press('ArrowDown')
        await expect(pageResult).toBeFocused()
        await pageResult.press('ArrowDown')
        const registration = pages.getByRole('button', { name: /報名表/ })
        await expect(registration).toBeFocused()
        await registration.press('ArrowUp')
        await expect(pageResult).toBeFocused()
      }
      await search.fill(pageTitle)
      await expect(pages.getByRole('listitem')).toHaveCount(1)
      await act(pageResult)
      const sections = page.getByRole('dialog', { name: pageTitle, exact: true })
      await expect(sections.getByRole('searchbox')).toHaveValue('')
      await expect(sections.getByRole('listitem')).toHaveCount(2)
      await expect(
        sections.getByRole('button', { name: t('連到整頁', 'Link to the page') }),
      ).toBeFocused()
      await sections.getByRole('searchbox').fill('交通方式')
      await expect(sections.getByRole('listitem')).toHaveCount(1)
      await act(sections.getByRole('button', { name: t('返回頁面清單', 'Back to pages') }))
      await expect(search).toHaveValue(pageTitle)
      await search.fill(pageTitle + ' #交通方式')
      await expect(pages.getByRole('listitem')).toHaveCount(1)
      const direct = pages.getByRole('button', { name: new RegExp('^' + sectionTitle) })
      await expect(direct).toContainText(pageTitle)
      await expect(direct).toContainText(workshop + '#交通方式')
      if (!studio && info.project.name === 'chromium') {
        expect(await pages.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
        await page.screenshot({ path: info.outputPath('cross-page-section-search-320.png') })
      }
      if (studio) {
        await search.press('ArrowDown')
        await expect(direct).toBeFocused()
      }
      await act(direct)
      await expect(pages).toBeHidden()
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

    test('從整頁檢查將勾選的失效連結改指向其他頁面，套用後一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const requests: string[] = []
      await page.route('https://example.org/**', (route) => {
        requests.push(route.request().url())
        return route.abort()
      })
      await page.goto(studio ? '/?link-pages' : '/fixtures/viewport-sdk.html?sections&link-pages')
      await page.waitForFunction(() => !!(window as unknown as Host).__sigil)
      await page.evaluate(() => {
        const { engine } = (window as unknown as Host).__sigil
        const sources = ['Registration', 'Arrival', 'Leave unchanged', 'Locked link']
        engine.update(engine.getTree().id, {
          children: sources.map((content, index) => ({
            id: 'broken-' + index,
            type: 'text',
            tagName: 'a',
            content,
            locked: index === 3,
            attributes: { href: '#retired' },
            style: { display: 'block' },
          })),
        })
      })
      const t = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const reviewTitle = t('檢查頁面', 'Review page')
      await act(page.getByRole('button', { name: t('搜尋指令', 'Search commands'), exact: true }))
      const commands = page.getByRole('dialog', { name: t('指令面板', 'Command palette') })
      await commands.getByRole('combobox').fill(reviewTitle)
      await act(commands.getByRole('option', { name: reviewTitle, exact: true }))
      const overview = page.getByRole('dialog', { name: reviewTitle, exact: true })
      await overview
        .getByRole('combobox', { name: t('檢查裝置', 'Review device') })
        .selectOption('mobile')
      const links = overview.getByRole('button', { name: t('頁內連結', 'Page links'), exact: true })
      await act(links)
      const repair = page.getByRole('dialog', { name: t('修復頁內連結', 'Repair page links') })
      const filter = repair.getByRole('combobox', { name: t('受影響裝置', 'Affected device') })
      await expect(filter).toHaveValue('mobile')
      const group = repair.getByRole('button', { name: /^#retired/ })
      await act(group)
      const label = t('選擇其他頁面', 'Choose another page')
      const openPages = repair.getByRole('button', { name: label, exact: true })
      await expect(openPages).toBeDisabled()
      await act(repair.locator('[data-repair-sources] > summary'))
      await act(
        repair.getByRole('button', { name: t('只選可編輯項目 (3)', 'Select editable (3)') }),
      )
      await expect(repair.getByRole('checkbox', { name: 'Locked link' })).not.toBeChecked()
      const untouched = repair.getByRole('checkbox', { name: 'Leave unchanged' })
      if (studio) await untouched.press('Space')
      else await untouched.tap()
      await expect(untouched).not.toBeChecked()
      await expect(openPages).toBeEnabled()
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const addresses = () =>
        canvas
          .locator('a[data-sigil-id^="broken-"]')
          .evaluateAll((links) => links.map((link) => link.getAttribute('href')))
      const before = await addresses()
      expect(before).toEqual(['#retired', '#retired', '#retired', '#retired'])

      const picker = page.getByRole('dialog', { name: label, exact: true })
      async function pickChapter() {
        await act(openPages)
        await picker.getByRole('searchbox').fill('#交通方式')
        await act(picker.getByRole('button', { name: new RegExp(t('^交通資訊', '^Getting here')) }))
        await expect(picker).toBeHidden()
        await expect(repair.locator('[data-repair-preview]')).toContainText(arrival)
        await expect(repair.locator('[data-repair-preview]')).toContainText(
          t('活動資訊 › 交通資訊', 'Workshop information › Getting here'),
        )
      }
      await pickChapter()
      expect(await addresses()).toEqual(before)
      await act(repair.getByRole('button', { name: t('返回', 'Back'), exact: true }))
      await expect(openPages).toBeFocused()
      await pickChapter()
      await expect(repair.locator('[data-repair-preview]')).toContainText(t('2 個連結', '2 links'))
      if (!studio && info.project.name === 'chromium') {
        expect(await repair.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
        await page.screenshot({ path: info.outputPath('page-review-cross-page-repair-320.png') })
      }
      await act(repair.getByRole('button', { name: t('套用修復', 'Apply repair') }))
      await expect.poll(addresses).toEqual([arrival, arrival, '#retired', '#retired'])
      await act(repair.getByRole('button', { name: t('復原這次修復', 'Undo this repair') }))
      await expect.poll(addresses).toEqual(before)
      await expect(filter).toHaveValue('mobile')
      await expect(group).toBeFocused()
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

for (const compact of [false, true]) {
  test(`活動草稿可預覽其他已儲存頁面的章節（${compact ? '320 px' : '桌面'}）`, async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    if (compact) await page.setViewportSize({ width: 320, height: 720 })
    const requests: string[] = []
    await page.route('https://example.org/**', (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    await page.addInitScript(() => {
      const doc = (title: string, canonicalUrl?: string, chapters = false) =>
        JSON.stringify({
          version: 1,
          meta: { title, canonicalUrl },
          root: {
            id: 'draft',
            type: 'section',
            children: chapters
              ? [
                  {
                    id: 'arrival-heading',
                    type: 'text',
                    tagName: 'h2',
                    content: '抵達與報到',
                    attributes: { id: '車站/入口' },
                    hiddenOn: ['mobile'],
                  },
                  {
                    id: 'destination-photo',
                    type: 'image',
                    attributes: {
                      src: 'https://example.org/preview-network.svg',
                      alt: '場館入口照片',
                    },
                  },
                  {
                    id: 'hidden-heading',
                    type: 'text',
                    tagName: 'h2',
                    content: '未公開場次',
                    attributes: { id: 'hidden-event' },
                    style: { display: 'none' },
                  },
                ]
              : [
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
        doc('交通指引', 'https://example.org/arrival?day=2', true),
      )
      localStorage.setItem('sigil-demo-activity-page-v1:未填網址', doc('未填網址', undefined, true))
      localStorage.setItem(
        'sigil-demo-activity-page-v1:共用網址甲',
        doc('共用網址甲', 'https://example.org/shared', true),
      )
      localStorage.setItem(
        'sigil-demo-activity-page-v1:共用網址乙',
        doc('共用網址乙', 'https://example.org/shared'),
      )
    })
    await page.goto('/activity/')
    const link = page
      .frameLocator('iframe[title="編輯畫布"]')
      .getByRole('link', { name: '參加資訊' })
    await expect(link).toBeVisible()
    const act = (control: Locator) => (compact ? control.click() : control.press('Enter'))
    if (compact) await act(page.getByRole('button', { name: '圖層／設定', exact: true }))
    await act(page.getByRole('treeitem', { name: '參加資訊', exact: true }))
    if (compact) {
      const drawer = page.locator('[data-compact-panel="settings"]')
      await act(drawer.getByRole('button', { name: '元件設定', exact: true }))
    }
    const choose = page.getByRole('button', { name: '選擇其他頁面' })
    await act(choose)
    const pages = page.getByRole('dialog', { name: '選擇其他頁面' })
    await expect(pages.getByRole('listitem')).toHaveCount(2)
    await expect(
      pages
        .getByRole('listitem')
        .filter({ hasText: 'https://example.org/shared' })
        .getByRole('button'),
    ).toHaveCount(1)
    await act(pages.getByRole('button', { name: '預覽 交通指引', exact: true }))
    const preview = page.getByRole('dialog', { name: '預覽目的地' })
    const previewFrame = preview.locator('iframe')
    await expect(
      previewFrame.contentFrame().getByRole('heading', { name: '抵達與報到' }),
    ).toBeVisible()
    await act(preview.getByRole('button', { name: '返回搜尋結果' }))
    const search = pages.getByRole('searchbox')
    await search.fill('未公開場次')
    await expect(pages.getByRole('status')).toHaveText('找不到符合的結果。')
    await search.fill('抵達與報到')
    await expect(pages.getByRole('listitem')).toHaveCount(1)
    const chapter = pages.getByRole('button', { name: /^抵達與報到/ })
    await expect(chapter).toContainText('交通指引')
    const previewChapter = pages.getByRole('button', { name: '預覽 交通指引 › 抵達與報到' })
    await act(previewChapter)
    await expect(previewFrame).toHaveAttribute('sandbox', 'allow-same-origin')
    const marker = previewFrame.contentFrame().locator('[data-sigil-preview-current]')
    await expect(marker).toHaveText('抵達與報到')
    const device = preview.getByRole('combobox', { name: '預覽裝置' })
    await device.selectOption('mobile')
    await expect(marker).toHaveCount(0)
    await expect(preview.getByText('目前裝置看不到此章節。')).toBeVisible()
    await device.selectOption('tablet')
    await expect(marker).toHaveText('抵達與報到')
    await expect(preview.getByText('目前裝置看不到此章節。')).toBeHidden()
    await expect(link).toHaveAttribute('href', '/old')
    if (info.project.name === 'chromium') {
      expect(await preview.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      await page.screenshot({ path: info.outputPath('cross-page-destination-preview.png') })
    }
    await page.keyboard.press('Escape')
    await expect(search).toHaveValue('抵達與報到')
    await expect(previewChapter).toBeFocused()
    const previous = await page.evaluate(() => {
      const key = 'sigil-demo-activity-page-v1:交通指引'
      const stored = localStorage.getItem(key)!
      const current = JSON.parse(stored)
      current.root.children[0].attributes.id = 'updated-arrival'
      localStorage.setItem(key, JSON.stringify(current))
      return stored
    })
    await act(previewChapter)
    await expect(preview.getByText('此章節在目前的頁面快照中已移除或無法唯一辨認。')).toBeVisible()
    await expect(preview.getByRole('button', { name: '使用這個目的地' })).toBeDisabled()
    await act(preview.getByRole('button', { name: '返回搜尋結果' }))
    await page.evaluate(
      (value) => localStorage.setItem('sigil-demo-activity-page-v1:交通指引', value),
      previous,
    )
    await act(previewChapter)
    await act(preview.getByRole('button', { name: '使用這個目的地' }))
    const href = 'https://example.org/arrival?day=2#' + encodeURIComponent('車站/入口')
    await expect(page.getByRole('textbox', { name: '連結網址', exact: true })).toHaveValue(href)
    await expect(link).toHaveAttribute('href', '/old')
    await act(page.getByRole('button', { name: '套用', exact: true }))
    await expect(link).toHaveAttribute('href', href)
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  })
}
