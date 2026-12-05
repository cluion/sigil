import { expect, test, type Locator } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import {
  openWorkshopPicker,
  workshopPage,
  workshopCover,
  workshopAlt,
} from './support/media-preview.js'

function photo(id: string, src: string, alt: string): ComponentNode {
  return { id, type: 'image', name: '作品圖', attributes: { src, alt } }
}

function responsivePhoto(id: string, src: string, alt: string): ComponentNode {
  return {
    id: id + '-picture',
    type: 'section',
    tagName: 'picture',
    attributes: { 'data-mobile-picture': 'v1' },
    children: [
      {
        id: id + '-mobile',
        type: 'section',
        tagName: 'source',
        attributes: {
          'data-mobile-image': 'v1',
          media: '(max-width: 480px)',
          srcset: workshopCover,
        },
      },
      photo(id, src, alt),
    ],
  }
}

const draft: SigilDoc = {
  ...workshopPage,
  root: {
    ...workshopPage.root,
    children: [
      ...workshopPage.root.children!,
      {
        id: 'portfolio',
        name: '作品大廳',
        type: 'section',
        children: Array.from({ length: 15 }, (_, i): ComponentNode => {
          const n = i + 1
          const alt = n === 14 ? '' : '第 ' + n + ' 場版畫紀錄'
          const child =
            n === 15
              ? responsivePhoto('card-' + n, workshopCover + '?wide', alt)
              : photo('card-' + n, workshopCover, alt)
          return {
            id: 'section-' + n,
            name: '場次 ' + n,
            type: 'section',
            ...(n === 14 && { hiddenOn: ['desktop', 'tablet', 'mobile'] }),
            children:
              n === 15
                ? [
                    {
                      id: 'gallery-details',
                      type: 'section',
                      tagName: 'details',
                      attributes: { id: 'gallery-details' },
                      children: [
                        {
                          id: 'gallery-summary',
                          type: 'text',
                          tagName: 'summary',
                          content: '場次十五照片',
                        },
                        child,
                      ],
                    },
                  ]
                : [child],
          }
        }),
      },
      { ...responsivePhoto('count-once', workshopCover, '展場入口的試印照片'), name: '展場入口' },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控' : '桌面鍵盤', () => {
    test.use({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('從本頁圖片核對不同使用位置，再回到大圖與原本搜尋', async ({ page }, info) => {
      const key = touch ? 'photo-locations-touch' : 'photo-locations-keyboard'
      await seedEditorPage(page, key, draft)
      const requests: string[] = []
      page.on('request', (request) => {
        if (request.method() === 'PUT' && request.url().endsWith('/sigil/pages/' + key))
          requests.push(request.url())
      })
      const { media, opener, use } = await openWorkshopPicker(page, touch)
      await use(media.getByRole('tab', { name: '本頁圖片', exact: true }))
      const search = media.getByRole('searchbox', { name: '搜尋本頁圖片', exact: true })
      await search.fill('作品大廳')
      await expect(media.locator('.sigil-media-card')).toHaveCount(2)
      const card = media.getByRole('button', { name: '工作坊封面', exact: true })
      await expect(card).toContainText('本頁使用 17 次')
      const full = media.getByRole('button', { name: '查看大圖 工作坊封面', exact: true })
      await use(full)
      const image = media.getByRole('img', { name: '工作坊封面', exact: true })
      await expect(image).toBeVisible()
      const locations = media.getByRole('button', { name: '查看 17 個使用位置', exact: true })
      if (touch) await expect(locations).toHaveCSS('min-block-size', '44px')
      await use(locations)
      const region = media.getByRole('region', { name: '圖片使用位置', exact: true })
      const list = region.getByRole('list')
      const rows = list.getByRole('listitem')
      const back = media.getByRole('button', { name: '返回大圖', exact: true })
      const filter = region.getByRole('searchbox')
      await expect(back).toHaveAttribute('aria-expanded', 'true')
      await expect(image).toBeHidden()
      await expect(rows).toHaveCount(12)
      await expect(rows.first()).toContainText(workshopAlt)
      await use(region.getByRole('button', { name: '下一頁', exact: true }))
      await expect(rows).toHaveCount(5)
      await expect(rows.last()).toContainText('預設圖與手機圖')
      await expect(rows.filter({ hasText: '空白替代文字' })).toHaveCount(1)
      await filter.fill('場次 15 手機圖')
      await expect(rows).toHaveCount(1)
      await expect(rows.first()).toContainText('作品大廳 › 場次 15')
      await expect(rows.first()).toContainText('第 15 場版畫紀錄')
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'page-image-locations-mobile' : 'page-image-locations-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await filter.press('ArrowLeft')
      await expect(filter).toBeFocused()
      await filter.fill('找不到的圖層')
      await expect(region.getByRole('status')).toHaveText('找不到符合的使用位置。')
      if (touch) await use(back)
      else await filter.press('Escape')
      await expect(image).toBeVisible()
      await expect(locations).toBeFocused()
      await use(media.getByRole('button', { name: '返回搜尋結果', exact: true }))
      await expect(search).toHaveValue('作品大廳')
      await expect(full).toBeFocused()
      await use(full)
      await use(locations)
      const pick = media.getByRole('button', { name: '使用這張圖片', exact: true })
      await expect(pick).toBeEnabled()
      await use(pick)
      await expect(media).toBeHidden()
      await expect(opener).toBeFocused()
      await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
      expect(requests).toHaveLength(0)
    })

    test('定位圖片時切到正確圖源與畫布位置', async ({ page }, info) => {
      await seedEditorPage(page, touch ? 'locate-image-touch' : 'locate-image-keyboard', draft)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const frame = page.locator('iframe[title="編輯畫布"]')
      const canvas = frame.contentFrame()
      const width = () => frame.evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth)
      const media = page.getByRole('dialog', {
        name: touch ? '插入圖片至頁尾' : '媒體庫',
        exact: true,
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function openSource() {
        if (touch) {
          await use(button('更多工具'))
          await use(button('插入圖片至頁尾'))
        } else await openWorkshopPicker(page, false)
        await use(media.getByRole('tab', { name: '本頁圖片', exact: true }))
        const preview = media.getByRole('button', { name: '查看大圖 工作坊封面', exact: true })
        await use(preview)
        await use(media.getByRole('button', { name: '查看 17 個使用位置', exact: true }))
        return media.getByRole('region', { name: '圖片使用位置' })
      }
      if (!touch) {
        await page.locator('.sigil-viewport-width-trigger').press('Enter')
        const widthInput = page.getByRole('dialog', { name: '畫布寬度' }).getByRole('spinbutton')
        await widthInput.fill('600')
        await widthInput.press('Enter')
        const uses = await openSource()
        await uses.getByRole('searchbox').fill('展場入口')
        await use(uses.getByRole('button', { name: '在平板畫布定位', exact: true }))
        await expect(media).toBeHidden()
        await expect(canvas.locator('[data-sigil-id="count-once"]')).toHaveAttribute(
          'data-sigil-selected',
          '1',
        )
        expect(await width()).toBe(600)
      }
      const uses = await openSource()
      const search = uses.getByRole('searchbox')
      await search.fill('場次 14')
      await expect(uses.getByRole('listitem')).toHaveCount(1)
      await expect(uses.getByRole('listitem').getByRole('button')).toHaveCount(0)
      await search.fill('場次 15 手機圖')
      const locate = uses.getByRole('button', { name: '在手機畫布定位', exact: true })
      await expect(locate).toHaveAccessibleDescription('作品圖 · 作品大廳 › 場次 15')
      await expect(canvas.locator('#gallery-details')).not.toHaveAttribute('open')
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'page-image-reveal-mobile' : 'page-image-reveal-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(locate)
      await expect(media).toBeHidden()
      const image = canvas.locator('[data-sigil-id="card-15"]')
      await expect(image).toHaveAttribute('data-sigil-selected', '1')
      await expect(canvas.locator('#gallery-details')).toHaveAttribute('open')
      await expect(image).toBeInViewport()
      expect(await width()).toBeLessThanOrEqual(480)
      await expect(image).toHaveJSProperty('currentSrc', new URL(workshopCover, page.url()).href)
      await expect(image).toHaveAttribute('src', workshopCover + '?wide')
      await expect(page.getByRole('toolbar', { name: '元件操作', exact: true })).toBeFocused()
      await expect(button('存檔')).toBeDisabled()
      await expect(canvas.locator('[data-sigil-id="cover"]')).toHaveAttribute('src', workshopCover)
    })
  })
}
