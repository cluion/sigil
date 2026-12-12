import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import { blockAccordionFAQ } from '@cluion/sigil-blocks'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const title = '巡航季行前指南'
const question = '在哪裡集合？'
const term = '夜航碼頭'
const rounds = [43, 50, 63]
const meetingPlaces = ['北棧橋', '東候船室', '南平台']
const boarding = [
  '出發前請核對票券上的日期和船班，並保留報名確認信。',
  '請在開航前二十分鐘抵達，向穿著藍色背心的領隊出示登船證。',
  '同行成員可以一起報到，未滿十二歲的兒童須由大人陪同上船。',
  '大型行李可寄放在入口旁的服務台，再沿著藍色指標前往候船區。',
  '若遇天候變化，請留意當日簡訊。各場集合位置不同，本場請至',
].join('')
const answers = Array.from({ length: 63 }, (_, index) => {
  const round = index + 1
  const match = rounds.indexOf(round)
  return match < 0
    ? '第 ' + round + ' 場請到中央大廳集合。'
    : boarding + term + '的' + meetingPlaces[match] + '集合。'
})
const changed = '請改到濱海步道入口向領隊報到。'
const faq = blockAccordionFAQ({
  title: '行前問答',
  items: answers.map((answer) => ({ question, answer })),
})
const items = faq.children!.filter((n) => n.tagName === 'details')
for (const [index, item] of items.entries()) item.id = 'round-' + (index + 1)
const document: SigilDoc = {
  version: 1,
  meta: { title },
  root: { id: 'page', type: 'section', name: title, children: [faq] },
}

for (const touch of [false, true]) {
  test.describe(touch ? '手機校對同名問答' : '桌面鍵盤校對同名問答', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('依答案找場次、逐題校稿，存檔和離線頁均保留原順序', async ({ page, browser }, info) => {
      const key = touch ? 'faq-review-compact' : 'faq-review-desktop'
      await seedEditorPage(page, key, document)
      const use = (target: Locator) => (touch ? target.tap() : target.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const settings = page.locator('[data-compact-panel="settings"]')
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      if (touch) await button('圖層／設定').tap()
      const root = tree.getByRole('treeitem', { name: title, exact: true })
      if ((await root.getAttribute('aria-expanded')) === 'false') {
        if (touch) await root.locator('[data-layer-action="toggle"]').tap()
        else await root.press('ArrowRight')
      }
      await use(tree.getByRole('treeitem', { name: '折疊式 FAQ', exact: true }))
      const controls = page.locator('.sigil-faq-fields')
      const search = controls.getByRole('searchbox', { name: '搜尋問答', exact: true })
      const results = controls.locator('[data-faq-item]')
      const row = (round: number) => controls.locator('[data-faq-item="round-' + round + '"]')
      await search.fill('未有此站名')
      await expect(results).toHaveCount(0)
      await use(controls.locator('[data-faq-clear]'))
      await expect(search).toHaveValue('')
      await search.fill('集合 ' + term)
      await expect(results).toHaveCount(3)
      await search.fill(term)
      const matched = await results.evaluateAll((items) =>
        items.map((el) => el.getAttribute('data-faq-item')),
      )
      expect(matched).toEqual(rounds.map((n) => 'round-' + n))
      for (const [i, round] of rounds.entries()) {
        await expect(row(round)).toContainText(question)
        await expect(row(round)).toContainText(term)
        await expect(row(round).locator('mark')).toHaveText([term])
        await expect(row(round)).toContainText(meetingPlaces[i]!)
        await expect(row(round)).toContainText(String(round))
      }
      await row(43).scrollIntoViewIfNeeded()
      const overflow = await controls.evaluate((el) => el.scrollWidth - el.clientWidth)
      expect(overflow).toBeLessThanOrEqual(1)
      const rowBox = (await row(43).boundingBox())!
      expect(rowBox.x).toBeGreaterThanOrEqual(0)
      expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1)
      if (touch) expect(rowBox.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === (touch ? 'webkit' : 'chromium')) {
        await info.attach(touch ? 'faq-review-mobile' : 'faq-review-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await expect(button('存檔')).toBeDisabled()
      if (touch) await row(43).tap()
      else {
        await search.press('ArrowDown')
        await expect(row(43)).toBeFocused()
        await page.keyboard.press('End')
        await expect(row(63)).toBeFocused()
        await page.keyboard.press('Home')
        await expect(row(43)).toBeFocused()
        await page.keyboard.press('Enter')
      }
      const answer = controls.getByRole('textbox', { name: '答案', exact: true })
      const prev = controls.locator('[data-faq-review-prev]')
      const next = controls.locator('[data-faq-review-next]')
      await expect(answer).toBeFocused()
      await expect(answer).toHaveValue(answers[42]!)
      const selectedExcerpt = await answer.evaluate((input: HTMLTextAreaElement) => {
        const measure = input.cloneNode(false) as HTMLTextAreaElement
        measure.removeAttribute('id')
        measure.removeAttribute('data-faq-field')
        measure.setAttribute('aria-hidden', 'true')
        Object.assign(measure.style, {
          position: 'absolute',
          visibility: 'hidden',
          overflow: 'hidden',
          boxSizing: 'border-box',
          width: input.clientWidth + 'px',
          height: '0',
          minHeight: '0',
          paddingBlock: '0',
          border: '0',
        })
        input.after(measure)
        measure.value = 'M'
        const lineHeight = measure.scrollHeight
        measure.value = input.value.slice(0, input.selectionEnd)
        const lastLine = measure.scrollHeight
        measure.remove()
        const bottom = lastLine + parseFloat(getComputedStyle(input).paddingTop) - input.scrollTop
        return {
          text: input.value.slice(input.selectionStart, input.selectionEnd),
          visible: bottom > lineHeight / 2 && bottom - lineHeight / 2 < input.clientHeight,
          scrollTop: input.scrollTop,
        }
      })
      expect(selectedExcerpt.text).toBe(term)
      expect(selectedExcerpt.visible).toBe(true)
      expect(selectedExcerpt.scrollTop).toBeGreaterThan(0)
      await expect(prev).toBeDisabled()
      await answer.fill(changed)
      await use(next)
      await expect(answer).toHaveValue(answers[49]!)
      await expect(answer).toBeFocused()
      await expect(controls.locator('.sigil-faq-review-nav')).toContainText(/2\s*\/\s*3/)
      await next.scrollIntoViewIfNeeded()
      if (info.project.name === (touch ? 'webkit' : 'chromium')) {
        await info.attach(
          touch ? 'faq-review-navigation-mobile' : 'faq-review-navigation-desktop',
          {
            contentType: 'image/png',
            body: await page.screenshot({ animations: 'disabled' }),
          },
        )
      }
      await use(next)
      await expect(answer).toHaveValue(answers[62]!)
      await expect(next).toBeDisabled()
      await use(prev)
      await expect(answer).toHaveValue(answers[49]!)
      await use(prev)
      await expect(answer).toHaveValue(changed)
      await use(controls.locator('[data-faq-review-back]'))
      await expect(search).toHaveValue(term)
      await expect(results).toHaveCount(2)
      await expect(row(50)).toBeFocused()
      const currentIds = await results.evaluateAll((items) =>
        items.map((el) => el.getAttribute('data-faq-item')),
      )
      expect(currentIds).toEqual(['round-50', 'round-63'])
      const details = page
        .frameLocator('iframe[title="編輯畫布"]')
        .locator('[data-faq-accordion] > details')
      if (touch) {
        await settings.getByRole('button', { name: '關閉面板', exact: true }).tap()
        await button('更多工具').tap()
      }
      await use(button('復原'))
      await expect(details.nth(42).locator('p')).toHaveText(answers[42]!)
      await expect(button('復原')).toBeDisabled()
      await use(button('重做'))
      await expect(details.nth(42).locator('p')).toHaveText(changed)
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await use(button('存檔'))
      expect((await saved).status()).toBe(200)
      const stored: { revision: number; doc: SigilDoc } = await (
        await page.request.get('/sigil/pages/' + key)
      ).json()
      expect(stored.revision).toBe(2)
      const expectedAnswers = [...answers]
      expectedAnswers[42] = changed
      const items = stored.doc.root.children![0]!.children!.filter((n) => n.tagName === 'details')
      expect(items.map((n) => n.id)).toEqual(answers.map((_, i) => 'round-' + (i + 1)))
      expect(items.map((n) => n.children![1]!.content)).toEqual(expectedAnswers)
      await page.reload()
      await expect(details).toHaveCount(63)
      expect(await details.locator('p').allTextContents()).toEqual(expectedAnswers)
      if (touch) await button('更多工具').tap()
      await use(button('匯出'))
      const download = page.waitForEvent('download')
      await use(page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }))
      const file = info.outputPath('reviewed-faq.html')
      await (await download).saveAs(file)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('faq-reviewed', { path: file, contentType: 'text/html' })
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        hasTouch: touch,
      })
      const requests: string[] = []
      try {
        await offline.route(/^https?:/, (r) => {
          requests.push(r.request().url())
          return r.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(file).href)
        await offline.setOffline(true)
        const published = reader.locator('[data-faq-accordion] > details')
        await expect(published).toHaveCount(63)
        expect(await published.locator('p').allTextContents()).toEqual(expectedAnswers)
        for (const round of rounds) {
          const item = published.nth(round - 1)
          await use(item.locator('summary'))
          await expect(item).toHaveAttribute('open', '')
          expect(await item.locator('p').innerText()).toBe(expectedAnswers[round - 1])
        }
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }
      await info.attach('faq-results', {
        contentType: 'application/json',
        body: JSON.stringify({
          matched,
          currentIds,
          visited: [43, 50, 63, 50, 43],
          selectedExcerpt,
          focusedAfterReturn: 50,
          originalCount: 63,
          checkedAnswers: items.length,
          singleUndoRedo: true,
          revision: stored.revision,
          overflow,
          offlineRequests: requests.length,
        }),
      })
    })
  })
}
