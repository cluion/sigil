import { expect, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'

export const workshopCover = '/workshop-printmaking.webp'
export const workshopAlt = '版畫工作坊的印製場景'
const title = '春季版畫工作坊照片校樣'
export const workshopPage: SigilDoc = {
  version: 1,
  meta: { title },
  root: {
    id: 'page',
    type: 'section',
    name: title,
    children: [
      {
        id: 'cover',
        name: '工作坊封面',
        type: 'image',
        tagName: 'img',
        attributes: { src: workshopCover, alt: workshopAlt },
      },
    ],
  },
}

export async function workshopCrops(page: Page) {
  return page.evaluate(async (src) => {
    const image = new Image()
    image.src = src
    await image.decode()
    return (
      [
        [640, 420, 0],
        [360, 480, 630],
        [520, 380, 370],
      ] as const
    ).map(([width, height, left]) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d')!.drawImage(image, left, 80, width, height, 0, 0, width, height)
      return {
        width,
        height,
        encoded: canvas.toDataURL('image/jpeg', 0.86).split(',')[1]!,
      }
    })
  }, workshopCover)
}

export async function openWorkshopPicker(page: Page, touch: boolean) {
  const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
  if (touch) await use(page.getByRole('button', { name: '圖層／設定', exact: true }))
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const root = tree.getByRole('treeitem', { name: title, exact: true })
  if ((await root.getAttribute('aria-expanded')) === 'false') {
    if (touch) await root.locator('[data-layer-action="toggle"]').tap()
    else await root.press('ArrowRight')
  }
  await use(tree.getByRole('treeitem', { name: '工作坊封面', exact: true }))
  const opener = page.getByRole('button', { name: '選圖', exact: true })
  await use(opener)
  const media = page.getByRole('dialog', { name: '媒體庫', exact: true })
  const search = media.getByRole('searchbox')
  return { media, search, opener, use }
}

export async function openWorkshopPhotos(page: Page, filename: string, touch = false) {
  const crops = await workshopCrops(page)
  const csrf = (await page.locator('meta[name=csrf-token]').getAttribute('content'))!
  const assets = []
  for (const { encoded, width, height } of crops) {
    const bytes = Buffer.from(encoded, 'base64')
    const response = await page.request.post('/sigil/assets', {
      headers: { 'X-CSRF-TOKEN': csrf, Accept: 'application/json' },
      multipart: { file: { buffer: bytes, name: filename, mimeType: 'image/jpeg' } },
    })
    expect(response.status()).toBe(201)
    const { url, name } = await response.json()
    expect(name).toBe(filename)
    assets.push({ url: String(url), width, height, bytes })
  }
  const { media, search, opener, use } = await openWorkshopPicker(page, touch)
  await search.fill(filename)
  await expect(media.locator('.sigil-media-card')).toHaveCount(3)
  return { assets, media, search, opener, use }
}
