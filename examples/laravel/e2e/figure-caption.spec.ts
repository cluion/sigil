import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import { workshopCover, workshopCrops, workshopPage } from './support/media-preview.js'

const alts = ['長桌上的橙藍套色版畫', '學員壓住試印紙右側', '對齊木版的橙色紙張']
const oldCaptions = ['第一次試印', '', '尚待確認的圖說']
const newCaptions = ['第一場 <試印> & 校樣\n橙色與深藍套色。', '第二場工作坊的試印。', '']

function albumDocument(urls: string[]): SigilDoc {
  const doc = structuredClone(workshopPage)
  doc.root.children = [
    {
      id: 'workshop-album',
      type: 'section',
      name: '工作坊相簿',
      attributes: { 'aria-label': '工作坊相簿' },
      style: { display: 'grid', 'grid-template-columns': 'repeat(3, minmax(0, 1fr))', gap: '1rem' },
      responsiveStyles: { mobile: { 'grid-template-columns': 'minmax(0, 1fr)' } },
      children: urls.map((src, i) => {
        const children: ComponentNode[] = [
          {
            id: 'photo-' + i,
            name: alts[i],
            type: 'image',
            tagName: 'img',
            attributes: { src, alt: alts[i]! },
            style: { width: '100%', height: 'auto', display: 'block' },
          },
        ]
        if (oldCaptions[i])
          children.push({
            id: 'caption-' + i,
            type: 'text',
            tagName: 'figcaption',
            content: oldCaptions[i],
            style: { color: '#24344b', 'white-space': 'pre-wrap', 'margin-top': '0.5rem' },
          })
        return {
          id: 'figure-' + i,
          name: '試印 ' + (i + 1),
          type: 'section',
          tagName: 'figure',
          style: { margin: '0' },
          children,
        }
      }),
    },
  ]
  return doc
}

for (const touch of [false, true]) {
  test.describe(touch ? '手機校訂已存的相簿' : '鍵盤校訂已存的相簿', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('從照片新增、修改、移除圖說，儲存重開並下載讀者看到的文字', async ({
      page,
      browser,
    }, info) => {
      const key = touch ? 'caption-mobile' : 'caption-desktop'
      await seedEditorPage(page, key, workshopPage)
      const crops = await workshopCrops(page)
      const workshopPhoto = await page.request.get(workshopCover)
      expect(workshopPhoto.status()).toBe(200)
      const coverData = 'data:image/webp;base64,' + (await workshopPhoto.body()).toString('base64')
      const csrf = (await page.locator('meta[name=csrf-token]').getAttribute('content'))!
      const urls = [workshopCover]
      for (const i of [1, 2]) {
        const response = await page.request.post('/sigil/assets', {
          headers: { 'X-CSRF-TOKEN': csrf },
          multipart: {
            file: {
              name: '試印-' + i + '.jpg',
              mimeType: 'image/jpeg',
              buffer: Buffer.from(crops[i]!.encoded, 'base64'),
            },
          },
        })
        expect(response.status()).toBe(201)
        urls.push((await response.json()).url)
      }
      const before = albumDocument(urls)
      const seeded = await page.request.put('/sigil/pages/' + key, {
        headers: { 'X-CSRF-TOKEN': csrf },
        data: { baseRevision: 1, doc: before },
      })
      expect(seeded.status()).toBe(200)
      await page.reload()
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const figures = frame.locator('figure')
      await expect(figures).toHaveCount(3)
      const caption = (i: number) => figures.nth(i).locator(':scope > figcaption')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const use = async (el: Locator) => {
        await expect(el).toBeEnabled()
        if (touch) await el.tap()
        else await el.press('Enter')
      }
      const side = page.locator('[data-compact-panel=settings]')
      const close = side.getByRole('button', { name: '關閉面板', exact: true })
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const open = page.locator('[data-figure-caption-open]')
      const field = page.locator('[data-figure-caption-text]')
      const apply = page.locator('[data-figure-caption-apply]')
      async function photo(i: number) {
        if (touch && i === 0) {
          const image = figures.first().locator('img')
          await image.scrollIntoViewIfNeeded()
          const box = (await image.boundingBox())!
          await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
          await use(button('編輯 ' + alts[i]!))
        } else {
          if (touch) {
            if ((await side.getAttribute('data-open')) !== 'true') await use(button('圖層／設定'))
            if (!(await tree.isVisible())) await use(side.locator('[data-settings-view=layers]'))
          }
          for (const name of [before.root.name!, '工作坊相簿', '試印 ' + (i + 1)]) {
            const row = tree.getByRole('treeitem', { name, exact: true })
            if ((await row.getAttribute('aria-expanded')) === 'false') {
              if (touch) await row.locator('[data-layer-action=toggle]').tap()
              else await row.press('ArrowRight')
            }
          }
          await use(tree.getByRole('treeitem', { name: alts[i]!, exact: true }))
        }
        await expect(figures.nth(i).locator('img')).toHaveAttribute('data-sigil-selected', '1')
        await expect(field).toBeHidden()
        if (oldCaptions[i]) await expect(open).toHaveAccessibleDescription(oldCaptions[i]!)
        await use(open)
        await expect(field).toBeFocused()
        await expect(field).toHaveAccessibleName('相片圖說')
        await expect(field).toHaveAccessibleDescription(new RegExp(alts[i]!))
      }
      async function tool(name: string) {
        if (touch && (await side.getAttribute('data-open')) === 'true') await use(close)
        const target = button(name)
        if (touch && !(await target.isVisible())) await use(button('更多工具'))
        await use(target)
      }

      await photo(0)
      await expect(field).toHaveValue(oldCaptions[0]!)
      await field.fill('先不套用的圖說')
      await expect(caption(0)).toHaveText(oldCaptions[0]!)
      if (touch) await use(page.locator('[data-figure-caption-cancel]'))
      else await field.press('Escape')
      await expect(open).toBeFocused()
      await expect(field).toBeHidden()
      await expect(caption(0)).toHaveText(oldCaptions[0]!)
      await use(open)
      await field.fill(newCaptions[0]!)
      await apply.scrollIntoViewIfNeeded()
      const layout = await apply.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const form = el.closest<HTMLElement>('[data-caption-fields]')!
        const input = form.querySelector('textarea')!
        const style = getComputedStyle(form)
        return {
          width: r.width,
          height: r.height,
          inputWidth: input.getBoundingClientRect().width,
          formContentWidth:
            form.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          inputOverflow: input.scrollWidth - input.clientWidth,
          hit: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
          overflow: document.documentElement.scrollWidth - innerWidth,
        }
      })
      expect(layout.hit).toBe(true)
      expect(layout.overflow).toBe(0)
      if (touch) {
        expect(layout.height).toBeGreaterThanOrEqual(44)
        expect(Math.abs(layout.inputWidth - layout.formContentWidth)).toBeLessThan(1)
        expect(layout.inputOverflow).toBe(0)
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'caption-editor-mobile' : 'caption-editor-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      if (touch) await use(apply)
      else await field.press('Control+Enter')
      await expect(caption(0)).toHaveText(newCaptions[0]!)
      await expect(figures.nth(0).locator('img')).toHaveAttribute('data-sigil-selected', '1')
      await tool('復原')
      await expect(caption(0)).toHaveText(oldCaptions[0]!)
      await expect(button('復原')).toBeDisabled()
      await tool('重做')
      await expect(caption(0)).toHaveText(newCaptions[0]!)

      await photo(1)
      await expect(field).toHaveValue('')
      await field.fill(newCaptions[1]!)
      await use(apply)
      await expect(caption(1)).toHaveText(newCaptions[1]!)
      await expect(figures.nth(1).locator('img')).toHaveAttribute('data-sigil-selected', '1')
      await tool('復原')
      await expect(caption(1)).toHaveCount(0)
      await expect(caption(0)).toHaveText(newCaptions[0]!)
      await tool('重做')
      await expect(caption(1)).toHaveText(newCaptions[1]!)

      await photo(2)
      await use(page.locator('[data-figure-caption-remove]'))
      await expect(field).toHaveValue('')
      await expect(caption(2)).toHaveText(oldCaptions[2]!)
      await expect(apply).toBeFocused()
      await expect(apply).toHaveAccessibleName('確認移除')
      await use(apply)
      await expect(caption(2)).toHaveCount(0)
      await expect(figures.nth(2).locator('img')).toHaveAttribute('data-sigil-selected', '1')
      await tool('復原')
      await expect(caption(2)).toHaveText(oldCaptions[2]!)
      await tool('重做')
      await expect(caption(2)).toHaveCount(0)
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      const record: { revision: number; doc: SigilDoc } = await (
        await page.request.get('/sigil/pages/' + key)
      ).json()
      expect(record.revision).toBe(3)
      const saved = record.doc.root.children![0]!.children!
      for (const [i, figure] of saved.entries())
        expect(figure.children![0]).toEqual(before.root.children![0]!.children![i]!.children![0])
      expect(saved[0]!.children![1]).toEqual({
        ...before.root.children![0]!.children![0]!.children![1],
        content: newCaptions[0],
      })
      expect(saved[1]!.children![1]).toMatchObject({
        type: 'text',
        tagName: 'figcaption',
        content: newCaptions[1],
      })
      expect(saved[2]!.children).toHaveLength(1)
      await page.reload()
      await expect(caption(0)).toHaveText(newCaptions[0]!)
      await expect(caption(1)).toHaveText(newCaptions[1]!)
      await expect(caption(2)).toHaveCount(0)

      await tool('匯出')
      const downloading = page.waitForEvent('download')
      await use(page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }))
      const path = info.outputPath('corrected-album.html')
      await (await downloading).saveAs(path)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('caption-offline', { contentType: 'text/html', path })
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        viewport: { width: touch ? 320 : 1280, height: 800 },
      })
      const requests: string[] = []
      try {
        await offline.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(path).href)
        const photos = reader.locator('figure')
        await expect(photos).toHaveCount(3)
        for (const i of [0, 1, 2]) {
          const image = photos.nth(i).locator('img')
          await expect(image).toHaveAttribute('alt', alts[i]!)
          await expect(image).toHaveAttribute(
            'src',
            i === 0 ? coverData : 'data:image/jpeg;base64,' + crops[i]!.encoded,
          )
          const box = await image.boundingBox()
          const ratio = i === 0 ? 800 / 1200 : crops[i]!.height / crops[i]!.width
          expect(box!.width).toBeGreaterThan(0)
          expect(Math.abs(box!.height - box!.width * ratio)).toBeLessThan(1)
          const text = photos.nth(i).locator('figcaption')
          if (newCaptions[i]) expect(await text.textContent()).toBe(newCaptions[i])
          else await expect(text).toHaveCount(0)
        }
        expect(requests).toEqual([])
        if (info.project.name === 'chromium' && !touch)
          await info.attach('caption-reader', {
            contentType: 'image/png',
            body: await photos.first().locator('..').screenshot({ animations: 'disabled' }),
          })
      } finally {
        await offline.close()
      }
      await info.attach('caption-flows', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          layout,
          fieldEdits: ['modify', 'add', 'remove'],
          cancelledDraft: true,
          singleUndoRedoPerEdit: true,
          originalCaptionId: saved[0]!.children![1]!.id,
          revision: record.revision,
          captions: newCaptions,
          offlineRequests: requests.length,
        }),
      })
    })
  })
}
