import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import {
  admission,
  admissionEncoded,
  admissionLabel,
  oldSchedule,
  repairPage,
  scheduleLabel,
} from './support/link-repair.js'

const sharedSchedule = '完整場次表'
const desktopSchedule = '桌面場次'
const responsiveSchedule: SigilDoc = {
  version: 1,
  meta: { title: '開放日裝置版場次' },
  root: {
    id: 'page',
    type: 'section',
    style: { padding: '20px' },
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: '開放日裝置版場次' },
      {
        id: 'schedule-link',
        type: 'text',
        tagName: 'a',
        content: '查看場次',
        attributes: { href: '#desktop' },
      },
      {
        id: 'help',
        type: 'section',
        tagName: 'details',
        name: '手機常見問題',
        children: [
          { id: 'help-title', type: 'text', tagName: 'summary', content: '怎麼查看場次？' },
          {
            id: 'phone-link',
            type: 'text',
            tagName: 'a',
            content: '手機查場次',
            attributes: { href: '#desktop' },
            hiddenOn: ['desktop', 'tablet'],
          },
        ],
      },
      {
        id: 'desktop-link',
        type: 'text',
        tagName: 'a',
        content: '桌面場次備註',
        attributes: { href: '#desktop' },
        hiddenOn: ['tablet', 'mobile'],
      },
      {
        id: 'desktop',
        type: 'section',
        name: desktopSchedule,
        attributes: { id: 'desktop' },
        hiddenOn: ['mobile'],
        children: [
          { id: 'desktop-heading', type: 'text', tagName: 'h2', content: desktopSchedule },
        ],
      },
      {
        id: 'intro',
        type: 'text',
        tagName: 'p',
        content: '入場時請向工作人員出示報名資訊。',
        style: { 'min-height': '85vh' },
      },
      {
        id: 'shared',
        type: 'section',
        name: sharedSchedule,
        children: [
          { id: 'shared-heading', type: 'text', tagName: 'h2', content: sharedSchedule },
          {
            id: 'shared-copy',
            type: 'text',
            tagName: 'p',
            content: '上午示範版畫，下午開放自由體驗。',
          },
          {
            id: 'shared-phone-copy',
            type: 'text',
            tagName: 'p',
            content: '手機版入口在中庭東側。',
            hiddenOn: ['desktop', 'tablet'],
          },
        ],
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '手機修復開放日手冊' : '鍵盤修復開放日手冊', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('顯示手機的原目的地，保留已鎖定連結、錨點和平板設定', async ({ page, browser }, info) => {
      const doc = structuredClone(responsiveSchedule)
      const original = findNode(doc.root, 'desktop')!
      original.hiddenOn = ['tablet', 'mobile']
      findNode(doc.root, 'schedule-link')!.hiddenOn = ['tablet', 'mobile']
      findNode(doc.root, 'phone-link')!.locked = true
      const key = `repair-original-links-${touch ? 'touch' : 'keyboard'}-${info.repeatEachIndex}`
      await seedEditorPage(page, key, doc)
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      async function tool(name: string) {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const anchor = canvas.locator('[data-sigil-id=desktop]')
      const href = canvas.locator('[data-sigil-id=phone-link]')
      await tool('手機')
      await expect(anchor).toHaveAttribute('data-sigil-hidden', '1')
      await tool('匯出')
      const exporting = page.getByRole('dialog', { name: '匯出 HTML' })
      await use(exporting.locator('.sigil-page-links > summary'))
      const filter = exporting.getByRole('button', { name: '只看待處理' })
      await use(filter)
      await expect(exporting.locator('[data-page-link-id=phone-link]')).toContainText(
        '受影響裝置 · 手機',
      )
      await use(exporting.getByRole('button', { name: '修復頁內連結' }))
      const repair = page.getByRole('dialog', { name: '修復頁內連結' })
      const issue = repair.locator('[data-repair-fragment=desktop]')
      const show = repair.getByRole('button', { name: /在手機顯示原目的地/ })
      const action = (name: string) => repair.getByRole('button', { name, exact: true })
      await use(issue)
      await expect(show).toBeFocused()
      if (info.project.name === 'chromium')
        await info.attach(`original-link-choice-${touch ? 'mobile' : 'desktop'}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(show)
      await expect(repair.locator('[data-repair-preview]')).toContainText(
        '讓此區段在手機顯示，保留 1 個連結的原網址。',
      )
      const preview = repair.locator('[data-repair-destination-preview]')
      await use(preview.locator('summary').filter({ hasText: '預覽原目的地' }))
      await expect(preview.getByRole('combobox')).toHaveValue('mobile')
      await expect(preview.getByRole('combobox').locator('option')).toHaveCount(2)
      await expect(
        preview.frameLocator('iframe').locator('[data-sigil-id=desktop]'),
      ).toHaveAttribute('data-repair-destination', '')
      await expect(anchor).toHaveAttribute('data-sigil-hidden', '1')
      if (info.project.name === 'chromium') {
        await preview.locator('iframe').scrollIntoViewIfNeeded()
        await info.attach(`original-link-preview-${touch ? 'mobile' : 'desktop'}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(action('套用修復'))
      await expect(anchor).not.toHaveAttribute('data-sigil-hidden')
      await expect(anchor).toHaveAttribute('id', 'desktop')
      await expect(href).toHaveAttribute('href', '#desktop')
      await use(action('復原這次修復'))
      await expect(anchor).toHaveAttribute('data-sigil-hidden', '1')
      await use(issue)
      await use(show)
      await use(action('套用修復'))
      await use(action('關閉'))
      await expect(filter).toHaveAttribute('aria-pressed', 'true')
      await expect(exporting.getByText('沒有待處理的連結')).toBeVisible()
      await use(exporting.locator('.sigil-dialog-head').getByRole('button', { name: '關閉' }))
      const saving = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      const { doc: saved } = (await page.request
        .get('/sigil/pages/' + key)
        .then((response) => response.json())) as { doc: SigilDoc }
      expect(findNode(saved.root, 'desktop')).toEqual({ ...original, hiddenOn: ['tablet'] })
      expect(findNode(saved.root, 'phone-link')).toEqual(findNode(doc.root, 'phone-link'))
      await page.reload()
      await tool('手機')
      await expect(anchor).not.toHaveAttribute('data-sigil-hidden')
      await tool('平板')
      await expect(anchor).toHaveAttribute('data-sigil-hidden', '1')
      await tool('匯出')
      const downloading = page.waitForEvent('download')
      await use(exporting.getByRole('button', { name: '下載 .html', exact: true }))
      const path = info.outputPath('original-link.html')
      await (await downloading).saveAs(path)
      const reader = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: 320, height: 700 },
        hasTouch: touch,
      })
      try {
        await reader.route(/^https?:/, (route) => route.abort())
        const tab = await reader.newPage()
        await tab.goto(pathToFileURL(path).href)
        await reader.setOffline(true)
        await use(tab.locator('summary').filter({ hasText: '怎麼查看場次？' }))
        await use(tab.getByRole('link', { name: '手機查場次' }))
        await expect(tab.locator(':target')).toHaveAttribute('id', 'desktop')
        await expect(tab.locator(':target')).toBeInViewport()
        await tab.setViewportSize({ width: 640, height: 700 })
        await expect(tab.locator('#desktop')).toBeHidden()
      } finally {
        await reader.close()
      }
    })
    test('辨識手機看不到的目的地，重指受影響連結並保留可達的桌面連結', async ({
      page,
      browser,
    }, info) => {
      const key = `repair-responsive-links-${touch ? 'touch' : 'keyboard'}-${info.repeatEachIndex}`
      await seedEditorPage(page, key, responsiveSchedule)
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true })
      async function tool(name: string | RegExp) {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const exporting = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const exportName = exporting.getByRole('textbox', { name: '下載檔名', exact: true })
      const links = exporting.locator('.sigil-page-links')
      const issue = (id: string) => links.locator('[data-page-link-id="' + id + '"]')
      const repairButton = exporting.getByRole('button', { name: '修復頁內連結', exact: true })
      const repair = page.getByRole('dialog', { name: '修復頁內連結', exact: true })
      const group = repair.locator('[data-repair-fragment=desktop]')
      const target = repair.locator('[data-repair-target=shared]')
      const node = (id: string) =>
        page.frameLocator('iframe[title="編輯畫布"]').locator('[data-sigil-id="' + id + '"]')
      const entry = (name: string) => repair.getByRole('button', { name, exact: true })
      const href = '#' + encodeURIComponent(sharedSchedule)
      await tool(/^畫布寬度(?: \(\d+ px\))?$/)
      const width = page.getByRole('dialog', { name: '畫布寬度' }).getByRole('spinbutton')
      await width.fill('640')
      await width.press('Enter')
      const canvasWidth = () =>
        node('title').evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
      await expect.poll(canvasWidth).toBe(640)
      await tool('預覽')
      await tool('匯出')
      await exportName.fill('場次連結 - 核對稿')
      await use(links.locator('summary'))
      const filter = links.getByRole('button', { name: '只看待處理', exact: true })
      const search = links.getByRole('searchbox', { name: '搜尋頁面連結', exact: true })
      await use(filter)
      await expect(issue('schedule-link')).toContainText('頁內目標在部分裝置隱藏')
      await expect(issue('schedule-link')).toHaveAccessibleDescription(/受影響裝置 · 手機/)
      await expect(issue('phone-link')).toContainText('頁內目標已隱藏')
      await expect(issue('desktop-link')).toHaveCount(0)
      await expect(links.getByRole('status')).toHaveText('共 3 個連結，2 個待處理')
      if (info.project.name === 'chromium')
        await info.attach('responsive-link-report-' + (touch ? 'mobile' : 'desktop'), {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      const resume = button('返回連結檢查')
      const address = page
        .locator('.sigil-inspector')
        .getByRole('textbox', { name: '連結網址', exact: true })
      await expect(node('help')).toHaveJSProperty('open', false)
      await search.fill('常見問題 #desktop')
      await expect(links.getByRole('status')).toHaveText('找到 1 個連結')
      await expect(issue('schedule-link')).toHaveCount(0)
      await expect(issue('phone-link')).toHaveAccessibleDescription(/手機常見問題/)
      const tsv = links.getByRole('button', { name: '下載 TSV（1 筆）', exact: true })
      const downloadingTsv = page.waitForEvent('download')
      await use(tsv)
      const download = await downloadingTsv
      expect(download.suggestedFilename()).toBe('sigil-page-links.tsv')
      const bytes = await readFile(await download.path())
      expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]))
      expect(bytes.toString('utf8').slice(1).split('\r\n')).toEqual([
        '連結文字\t所在容器\t目的地\t狀態\t連結顯示裝置\t受影響裝置',
        '手機查場次\t手機常見問題\t#desktop\t頁內目標已隱藏\t手機\t手機',
      ])
      await expect(links.getByText('已開始下載連結清單。', { exact: true })).toBeVisible()
      if (!touch) {
        await expect(tsv).toBeFocused()
        await search.press('ArrowDown')
        await expect(issue('phone-link')).toBeFocused()
      } else {
        expect((await search.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect((await tsv.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      if (info.project.name === 'chromium')
        await info.attach('page-link-search-' + (touch ? 'mobile' : 'desktop'), {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(issue('phone-link'))
      await expect(exporting).toBeHidden()
      await expect(page.locator('.sigil-canvas-wrap')).toHaveAttribute('data-device', 'mobile')
      await expect(page.locator('.sigil-app')).toHaveAttribute('data-mode', 'edit')
      await expect(address).toBeFocused()
      await expect(address).toHaveValue('#desktop')
      await expect(node('help')).toHaveJSProperty('open', true)
      await expect(resume).toBeInViewport()
      if (info.project.name === 'chromium')
        await info.attach('link-review-edit-' + (touch ? 'mobile' : 'desktop'), {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(resume)
      await expect(exportName).toHaveValue('場次連結 - 核對稿')
      await expect.poll(canvasWidth).toBe(640)
      await expect(page.locator('.sigil-app')).toHaveAttribute('data-mode', 'preview')
      await expect(filter).toHaveAttribute('aria-pressed', 'true')
      await expect(search).toHaveValue('常見問題 #desktop')
      await expect(issue('phone-link')).toBeFocused()
      await search.fill('查看場次 #desktop')
      await use(issue('schedule-link'))
      await expect(address).toBeFocused()
      await address.fill('#')
      await use(
        page.locator('.sigil-link-fields').getByRole('button', { name: '套用', exact: true }),
      )
      await use(resume)
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('查看場次 #desktop')
      await expect(issue('schedule-link')).toHaveCount(0)
      await expect(links.getByRole('status')).toHaveText('找到 0 個連結')
      await expect(links.getByRole('button', { name: '下載 TSV（0 筆）' })).toBeDisabled()
      await expect(links.getByText(/找不到符合的連結/)).toBeVisible()
      await search.press('Escape')
      await expect(exporting).toBeVisible()
      await expect(search).toHaveValue('')
      await expect(links.getByRole('status')).toHaveText('共 3 個連結，1 個待處理')
      await use(exporting.locator('.sigil-dialog-head').getByRole('button', { name: '關閉' }))
      await tool('編輯')
      await tool('復原')
      await expect(node('schedule-link')).toHaveAttribute('href', '#desktop')
      await tool('匯出')
      await use(links.locator('summary'))
      await use(filter)

      const inheritedQuery = '常見問題 #desktop'
      await search.fill(inheritedQuery)
      await expect(links.getByRole('status')).toHaveText('找到 1 個連結')
      await use(repairButton)
      const findGroup = repair.getByRole('searchbox', { name: '搜尋待修復的網址或連結來源' })
      await expect(findGroup).toHaveValue(inheritedQuery)
      await expect(findGroup).toBeFocused()
      await expect(group).toContainText('目標隱藏於手機')
      await expect(group).toContainText('手機常見問題')
      await expect(group).toContainText('2 個連結')
      if (info.project.name === 'chromium')
        await info.attach('repair-with-page-search-' + (touch ? 'mobile' : 'desktop'), {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(group)
      await expect(repair.getByText('目的地須顯示於桌面、平板、手機。')).toBeVisible()
      await expect(repair.locator('[data-repair-target=desktop]')).toHaveCount(0)
      const sources = repair.locator('[data-repair-sources]')
      await use(sources.locator('summary'))
      await expect(sources.locator('li')).toHaveCount(2)
      await expect(sources.locator('li').last()).toContainText('手機查場次')
      await use(sources.locator('summary'))
      await use(target)
      await expect(repair.locator('[data-repair-preview]')).toContainText('建立 #' + sharedSchedule)
      await expect(node('shared')).not.toHaveAttribute('id')
      const canvasDevice = await page.locator('.sigil-canvas-wrap').getAttribute('data-device')
      const destination = repair.locator('[data-repair-destination-preview]')
      const disclosure = destination.locator('summary')
      await expect(destination.locator('iframe')).toHaveCount(0)
      await use(disclosure)
      const previewDevice = destination.getByRole('combobox', { name: '預覽裝置', exact: true })
      await expect(previewDevice).toBeEnabled()
      await expect(previewDevice).toHaveValue('mobile')
      await expect(destination.locator('iframe')).toHaveAttribute('sandbox', 'allow-same-origin')
      const destinationFrame = destination.frameLocator('iframe')
      const confirmed = destinationFrame.locator('[data-sigil-id=shared]')
      await expect(confirmed).toHaveAttribute('data-repair-destination', '')
      await expect
        .poll(() =>
          confirmed.evaluate((el) => {
            const { top, bottom } = el.getBoundingClientRect()
            return bottom > 0 && top < el.ownerDocument.defaultView!.innerHeight
          }),
        )
        .toBe(true)
      await expect(destinationFrame.getByText('手機版入口在中庭東側。')).toBeVisible()
      await expect(node('shared')).not.toHaveAttribute('data-repair-destination')
      await expect(node('shared')).not.toHaveAttribute('id')
      await expect(node('schedule-link')).toHaveAttribute('href', '#desktop')
      await expect(entry('套用修復')).toBeInViewport()
      if (info.project.name === 'chromium') {
        await destination.locator('iframe').scrollIntoViewIfNeeded()
        await info.attach('destination-preview-' + (touch ? 'mobile' : 'desktop'), {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await previewDevice.selectOption('desktop')
      await expect(destination.locator('iframe')).toHaveAttribute('title', '預覽新目的地 · 桌面')
      await expect(destinationFrame.getByText('手機版入口在中庭東側。')).toBeHidden()
      await expect(page.locator('.sigil-canvas-wrap')).toHaveAttribute('data-device', canvasDevice!)
      if (touch) await use(disclosure)
      else {
        const viewport = destination.getByRole('region', { name: '預覽新目的地 · 桌面' })
        await viewport.press('Home')
        const offset = () =>
          confirmed.evaluate((el) => el.ownerDocument.scrollingElement!.scrollTop)
        await expect.poll(offset).toBe(0)
        await use(destination.getByRole('button', { name: '定位目的地', exact: true }))
        await expect.poll(offset).toBeGreaterThan(0)
        await viewport.press('Escape')
        await expect(disclosure).toBeFocused()
      }
      await expect(destination.locator('iframe')).toHaveCount(0)
      if (info.project.name === 'chromium')
        await info.attach('responsive-link-preview-' + (touch ? 'mobile' : 'desktop'), {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(entry('套用修復'))
      for (const id of ['schedule-link', 'phone-link'])
        await expect(node(id)).toHaveAttribute('href', href)
      await expect(node('desktop-link')).toHaveAttribute('href', '#desktop')
      await expect(node('desktop')).toHaveAttribute('id', 'desktop')
      await use(entry('復原這次修復'))
      await expect(node('shared')).not.toHaveAttribute('id')
      await expect(node('schedule-link')).toHaveAttribute('href', '#desktop')
      await expect(findGroup).toHaveValue(inheritedQuery)
      await expect(group).toBeFocused()
      await use(group)
      await use(target)
      await use(entry('套用修復'))
      await use(entry('繼續檢查'))
      await expect(findGroup).toHaveValue(inheritedQuery)
      await expect(findGroup).toBeFocused()
      await expect(repair.getByText('沒有待修復的頁內連結。', { exact: true })).toBeVisible()
      await use(entry('關閉'))
      await expect(repairButton).toBeFocused()
      await expect(links).toHaveJSProperty('open', true)
      await expect(filter).toHaveAttribute('aria-pressed', 'true')
      await expect(search).toHaveValue(inheritedQuery)
      await expect(links.getByRole('status')).toHaveText('找到 0 個連結')
      await use(exporting.locator('.sigil-dialog-head').getByRole('button', { name: '關閉' }))
      const save = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await save).status()).toBe(200)
      await page.reload()
      await expect(node('schedule-link')).toHaveAttribute('href', href)
      await expect(node('shared')).toHaveAttribute('id', sharedSchedule)
      await tool('匯出')
      const downloading = page.waitForEvent('download')
      await use(exporting.getByRole('button', { name: '下載 .html', exact: true }))
      const path = info.outputPath('responsive-links.html')
      await (await downloading).saveAs(path)
      const reader = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        hasTouch: touch,
        viewport: { width: touch ? 320 : 1440, height: 700 },
      })
      const requests: string[] = []
      try {
        await reader.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const page = await reader.newPage()
        await page.goto(pathToFileURL(path).href)
        await reader.setOffline(true)
        await use(page.getByRole('link', { name: '查看場次', exact: true }))
        const destination = page.locator(':target')
        await expect(destination).toHaveAttribute('id', sharedSchedule)
        await expect(destination).toBeInViewport()
        if (!touch) {
          await use(page.getByRole('link', { name: '桌面場次備註', exact: true }))
          await expect(destination).toHaveAttribute('id', 'desktop')
        }
        expect(requests).toEqual([])
      } finally {
        await reader.close()
      }
    })
    test('從匯出與搜尋指令修復兩組頁內連結，存檔重開並在離線手冊實際跳轉', async ({
      page,
      browser,
    }, info) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      const key = 'fix-links-' + (touch ? 'mobile' : 'desktop')
      await seedEditorPage(page, key, repairPage)
      const data = () =>
        page.request.get('/sigil/pages/' + key).then((r) => r.json()) as Promise<{
          doc: SigilDoc
          revision: number
        }>
      const expected = (await data()).doc
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => frame.locator('[data-sigil-id="' + id + '"]')
      const use = async (el: Locator) => {
        await expect(el).toBeVisible()
        await expect(el).toBeEnabled()
        if (touch) await el.tap()
        else await el.press('Enter')
      }
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const tool = async (name: string) => {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const exporting = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const openRepair = exporting.getByRole('button', { name: '修復頁內連結', exact: true })
      const repair = page.getByRole('dialog', { name: '修復頁內連結', exact: true })
      const group = (fragment: string) =>
        repair.locator('[data-repair-fragment="' + fragment + '"]')
      const action = (key: string) => repair.locator('[data-repair-action=' + key + ']')
      const search = repair.getByRole('searchbox', { name: '搜尋目的區段' })
      const preview = repair.locator('[data-repair-preview]')
      async function selectTarget(fragment: string, needle: string, id: string) {
        await use(group(fragment))
        const sources = repair.locator('[data-repair-sources]')
        await expect(sources).toBeVisible()
        if (!(await sources.evaluate((el) => (el as HTMLDetailsElement).open)))
          await use(sources.locator('summary'))
        const sourceRows = sources.locator('li')
        await expect(sourceRows).toHaveCount(fragment === oldSchedule ? 3 : 2)
        await expect(sourceRows.nth(0)).toContainText(
          fragment === oldSchedule ? '查看週末場次' : '閱讀候補說明',
        )
        await expect(sourceRows.nth(1)).toContainText(
          fragment === oldSchedule ? '從版畫照片看示範場次' : '前往現場報到',
        )
        if (fragment === oldSchedule)
          await expect(sourceRows.nth(2)).toContainText('從常見問題查場次')
        await use(sources.locator('summary'))
        await search.fill(needle)
        await use(repair.locator('[data-repair-target="' + id + '"]'))
        await expect(preview).toBeVisible()
        await expect(preview).toContainText(needle)
      }
      async function scheduleHrefs(value: string) {
        await expect(node('time-text')).toHaveAttribute('href', value)
        await expect(node('time-picture')).toHaveAttribute('href', value)
        await expect(node('faq-time')).toHaveAttribute('href', value)
        await expect(node('faq')).toHaveJSProperty('open', false)
        await expect(node('other-page')).toHaveAttribute('href', '/archive#old-schedule')
      }
      async function admissionHrefs() {
        await expect(node('wait-text')).toHaveAttribute('href', admissionEncoded)
        await expect(node('wait-again')).toHaveAttribute('href', '#' + admission)
      }
      async function measureApply() {
        const apply = action('apply')
        await apply.scrollIntoViewIfNeeded()
        const geometry = await apply.evaluate((el) => {
          const r = el.getBoundingClientRect(),
            dialog = el.closest('[role=dialog],dialog')!
          return {
            height: r.height,
            width: r.width,
            hit: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
            overflow: document.documentElement.scrollWidth - innerWidth,
            dialogOverflow: dialog.scrollWidth - dialog.clientWidth,
          }
        })
        expect(geometry).toMatchObject({ hit: true, overflow: 0, dialogOverflow: 0 })
        if (touch) expect(Math.min(geometry.height, geometry.width)).toBeGreaterThanOrEqual(44)
        return geometry
      }
      await tool('匯出')
      await use(openRepair)
      await expect(group(oldSchedule)).toBeVisible()
      await expect(group(admission)).toBeVisible()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'repair-groups-mobile' : 'repair-groups-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      const findGroup = repair.getByRole('searchbox', { name: '搜尋待修復的網址或連結來源' })
      await findGroup.fill('關鍵字不存在')
      await expect(repair.getByText('沒有符合的連結群組。', { exact: true })).toBeVisible()
      await findGroup.fill('版畫照片')
      await expect(group(oldSchedule)).toBeVisible()
      await expect(group(admission)).toHaveCount(0)
      if (!touch) {
        await findGroup.press('ArrowDown')
        await expect(group(oldSchedule)).toBeFocused()
      }
      await selectTarget(oldSchedule, scheduleLabel, 'schedule-section')
      await scheduleHrefs('#' + oldSchedule)
      await use(action('close'))
      await expect(openRepair).toBeFocused()
      await expect(repair).toHaveCount(0)
      await scheduleHrefs('#' + oldSchedule)
      await use(openRepair)
      await selectTarget(oldSchedule, scheduleLabel, 'schedule-section')
      const retargetLayout = await measureApply()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'repair-retarget-mobile' : 'repair-retarget-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(action('apply'))
      await scheduleHrefs('#schedule')
      await expect(node('unchanged')).toHaveAttribute('href', '#schedule')
      await use(action('undo'))
      await scheduleHrefs('#' + oldSchedule)
      await selectTarget(oldSchedule, scheduleLabel, 'schedule-section')
      await use(action('apply'))
      await scheduleHrefs('#schedule')
      await use(action('close'))
      await expect(openRepair).toBeFocused()
      const source = await exporting.locator('.sigil-export-out').inputValue()
      expect(source).not.toContain('href="#' + oldSchedule + '"')
      expect(source.match(/href="#schedule"/g)).toHaveLength(4)
      expect(source).toContain('href="/archive#' + oldSchedule + '"')
      await use(
        exporting.locator('.sigil-dialog-head').getByRole('button', { name: '關閉', exact: true }),
      )
      await tool('復原')
      await scheduleHrefs('#' + oldSchedule)
      await tool('重做')
      await scheduleHrefs('#schedule')

      await tool('搜尋指令')
      const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
      const query = palette.getByRole('combobox', { name: '搜尋指令', exact: true })
      await query.fill('修復頁內連結')
      if (touch) await use(palette.getByRole('option').filter({ hasText: '修復頁內連結' }).first())
      else await query.press('Enter')
      await expect(repair).toBeVisible()
      await expect(group(oldSchedule)).toHaveCount(0)
      await selectTarget(admission, admissionLabel, 'wait-heading')
      await expect(node('wait-heading')).not.toHaveAttribute('id', admission)
      await admissionHrefs()
      const restoreLayout = await measureApply()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'repair-restore-mobile' : 'repair-restore-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(action('apply'))
      await expect(node('wait-heading')).toHaveAttribute('id', admission)
      await admissionHrefs()
      await use(action('close'))
      await expect(repair).toHaveCount(0)
      await expect(exporting).toHaveCount(0)
      await tool('復原')
      await expect(node('wait-heading')).not.toHaveAttribute('id', admission)
      await admissionHrefs()
      await scheduleHrefs('#schedule')
      await tool('重做')
      await expect(node('wait-heading')).toHaveAttribute('id', admission)

      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      for (const id of ['time-text', 'time-picture', 'faq-time'])
        findNode(expected.root, id)!.attributes!.href = '#schedule'
      findNode(expected.root, 'wait-heading')!.attributes = { id: admission }
      const stored = await data()
      expect(stored.revision).toBe(2)
      expect(stored.doc.root).toEqual(expected.root)
      await page.reload()
      await scheduleHrefs('#schedule')
      await admissionHrefs()
      await expect(node('wait-heading')).toHaveAttribute('id', admission)
      await tool('匯出')
      await use(exporting.locator('summary').filter({ hasText: '頁面連結' }))
      await use(exporting.getByRole('button', { name: '只看待處理', exact: true }))
      await expect(exporting.getByText('沒有待處理的連結', { exact: true })).toBeVisible()
      const downloading = page.waitForEvent('download')
      await use(exporting.getByRole('button', { name: '下載 .html', exact: true }))
      const path = info.outputPath('repaired-handbook.html')
      await (await downloading).saveAs(path)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('repair-offline', { contentType: 'text/html', path })
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
        hasTouch: touch,
      })
      const requests: string[] = []
      try {
        await offline.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const reader = await offline.newPage()
        const url = pathToFileURL(path).href
        await reader.goto(url)
        await offline.setOffline(true)
        await expect(reader.locator('#schedule')).not.toBeInViewport()
        const visits = [
          ['查看週末場次', 'schedule', scheduleLabel],
          ['閱讀候補說明', admission, admissionLabel],
          ['從版畫照片看示範場次', 'schedule', scheduleLabel],
          ['前往現場報到', admission, admissionLabel],
        ] as const
        for (const [label, anchor, heading] of visits) {
          await expect(reader.locator('[id="' + anchor + '"]:target')).toHaveCount(0)
          await use(reader.getByRole('link', { name: label, exact: true }))
          const target = reader.locator(':target')
          await expect(target).toHaveAttribute('id', anchor)
          await expect(target).toContainText(heading)
          await expect(target).toBeInViewport()
        }
        const faq = reader.locator('details')
        await expect(faq.locator('summary')).toHaveText('下一場版畫示範是什麼時候？')
        await expect(faq).not.toHaveAttribute('open', '')
        await use(faq.locator('summary'))
        await expect(faq).toHaveAttribute('open', '')
        await use(faq.getByRole('link', { name: '從常見問題查場次', exact: true }))
        await expect(reader.locator(':target')).toHaveAttribute('id', 'schedule')
        await expect(reader.locator(':target')).toContainText(scheduleLabel)
        await expect(reader.locator(':target')).toBeInViewport()
        expect(await reader.evaluate(() => window.scrollY)).toBeGreaterThan(0)
        await expect(reader.getByRole('img', { name: '長桌前的版畫示範' })).toHaveAttribute(
          'src',
          /^data:image\/webp;base64,/,
        )
        expect(requests).toEqual([])
        if (info.project.name === 'chromium' && !touch)
          await info.attach('repair-reader', {
            contentType: 'image/png',
            body: await reader.screenshot({ animations: 'disabled' }),
          })
      } finally {
        await offline.close()
      }
      expect(errors).toEqual([])
      await info.attach('repair-workflow', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          retargeted: 3,
          preservedOriginalHrefs: [admissionEncoded, '#' + admission],
          restoredId: admission,
          historyUndoRedo: true,
          foundGroupByPhotoLink: true,
          returnedExportSnapshotUpdated: true,
          revision: stored.revision,
          verifiedOfflineJumps: 5,
          openedReaderFaq: true,
          offlineRequests: requests.length,
          retargetLayout,
          restoreLayout,
        }),
      })
    })
  })
}
