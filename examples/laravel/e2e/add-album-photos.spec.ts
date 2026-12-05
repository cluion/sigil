import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { childComponentIds, seedEditorPage } from './support/editor-page.js'
import { workshopCover, workshopCrops, workshopPage } from './support/media-preview.js'

const albumName = '週末版畫相簿'
const anchorAlt = '對位中的橙藍版畫'
const anchorCaption = '第二道套色'
const names = ['揭開色版', '桌角的試印']
const additions = [
  { alt: '學員把試印紙從刻版揭起', caption: '檢查第一張試印的邊緣。' },
  { alt: '木桌右側兩張橙藍試印', caption: '將兩張作品並排校色。' },
]
const sourceIds = ['start', 'proof', 'end']

function figure(id: string, src: string, alt: string): ComponentNode {
  return {
    id,
    type: 'section',
    tagName: 'figure',
    style: { margin: '0', 'min-width': '0' },
    children: [
      {
        id: id + '-image',
        type: 'image',
        attributes: { alt, src },
        style: { display: 'block', width: '100%', height: 'auto' },
      },
    ],
  }
}

async function seedAlbum(page: Page, key: string, sessionName: string) {
  await seedEditorPage(page, key, workshopPage)
  const crops = await workshopCrops(page)
  const detail = await page.evaluate(async (src) => {
    const photo = new Image()
    photo.src = src
    await photo.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 352
    canvas.height = 256
    canvas.getContext('2d')!.drawImage(photo, 420, 80, 352, 256, 0, 0, 352, 256)
    return canvas.toDataURL('image/jpeg').split(',')[1]!
  }, workshopCover)
  const csrf = (await page.locator('meta[name=csrf-token]').getAttribute('content'))!
  const urls = [workshopCover]
  const cover = await page.request.get(workshopCover)
  expect(cover.status()).toBe(200)
  const bytes = ['data:image/webp;base64,' + (await cover.body()).toString('base64')]
  const files = ['原始校樣', '裝框成品', ...names.map((name) => '補拍-' + name)].map(
    (part) => sessionName + '-' + part + '.jpg',
  )
  for (const [i, encoded] of [...crops.map((crop) => crop.encoded), detail].entries()) {
    const res = await page.request.post('/sigil/assets', {
      headers: { 'X-CSRF-TOKEN': csrf },
      multipart: {
        file: { name: files[i]!, mimeType: 'image/jpeg', buffer: Buffer.from(encoded, 'base64') },
      },
    })
    expect(res.status()).toBe(201)
    urls.push((await res.json()).url)
    bytes.push('data:image/jpeg;base64,' + encoded)
  }
  const figures = sourceIds.map((id, i) =>
    figure(id, urls[i]!, ['工作桌全景', anchorAlt, '課後裝框成品'][i]!),
  )
  const anchor = figures[1]!
  anchor.children = [
    {
      id: 'proof-link',
      type: 'section',
      tagName: 'a',
      attributes: { href: '/registration' },
      children: [
        {
          id: 'proof-picture',
          type: 'section',
          tagName: 'picture',
          attributes: { 'data-mobile-picture': 'v1' },
          children: [
            {
              id: 'proof-mobile',
              type: 'section',
              tagName: 'source',
              attributes: {
                'data-mobile-image': 'v1',
                media: '(max-width: 480px)',
                srcset: urls[2]!,
              },
            },
            anchor.children![0]!,
          ],
        },
      ],
    },
    { id: 'proof-caption', type: 'text', tagName: 'figcaption', content: anchorCaption },
  ]
  const album: ComponentNode = {
    id: 'album',
    type: 'section',
    name: albumName,
    attributes: { 'aria-label': albumName },
    style: { display: 'grid', 'grid-template-columns': 'repeat(2, minmax(0, 1fr))', gap: '14px' },
    responsiveStyles: { mobile: { 'grid-template-columns': 'minmax(0, 1fr)' } },
    children: figures,
  }
  const doc: SigilDoc = { ...workshopPage, root: { ...workshopPage.root, children: [album] } }
  const seeded = await page.request.put('/sigil/pages/' + key, {
    headers: { 'X-CSRF-TOKEN': csrf },
    data: { baseRevision: 1, doc },
  })
  expect(seeded.status(), seeded.ok() ? undefined : await seeded.text()).toBe(200)
  await page.reload()
  return { bytes, urls, files, album }
}

async function selectLayer(page: Page, ancestors: string[], id: string) {
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const row = (key: string) => tree.locator('[data-layer-id="' + key + '"][role=treeitem]')
  for (const key of ancestors)
    if ((await row(key).getAttribute('aria-expanded')) === 'false')
      await row(key).press('ArrowRight')
  await row(id).press('Enter')
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控補照片' : '桌面鍵盤補照片', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('從相簿中段補上兩張照片，復原並存檔後保留原照片、版面與離線成品', async ({
      page,
      browser,
    }, info) => {
      const key = 'add-photo-' + (touch ? 'mobile' : 'desktop')
      const sessionName = touch ? '上午場' : '下午場'
      const { bytes, urls, files, album } = await seedAlbum(page, key, sessionName)
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const root = frame.locator('[data-sigil-id=page]')
      const gallery = root.locator('[data-sigil-id=album]')
      const oldPhoto = gallery.locator('img[data-sigil-id=proof-image]')
      const use = async (control: Locator) => {
        await expect(control).toBeEnabled()
        if (touch) await control.tap()
        else await control.press('Enter')
      }
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const panel = page.locator('[data-compact-panel=settings]')
      const tool = async (name: string) => {
        if (touch && (await panel.getAttribute('data-open')) === 'true')
          await use(panel.getByRole('button', { name: '關閉面板', exact: true }))
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      if (touch) {
        await oldPhoto.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        const r = (await oldPhoto.boundingBox())!,
          f = (await page.locator('iframe[title="編輯畫布"]').boundingBox())!
        await page.touchscreen.tap(
          (Math.max(r.x, f.x) + Math.min(r.x + r.width, f.x + f.width)) / 2,
          (Math.max(r.y, f.y) + Math.min(r.y + r.height, f.y + f.height)) / 2,
        )
        await use(button('編輯 ' + anchorAlt))
      } else
        await selectLayer(
          page,
          ['page', 'album', 'proof', 'proof-link', 'proof-picture'],
          'proof-image',
        )
      await expect(oldPhoto).toHaveAttribute('data-sigil-selected', '1')
      const open = page.locator('.sigil-inspector [data-add-album-photos]')
      await expect(open).toHaveAccessibleName('在此照片後加入')
      const media = page.locator('.sigil-media-backdrop')
      const review = media.locator('[data-media-album-review]')
      const reviewPhotos = media.locator('[data-media-album-open]')
      const rows = review.locator('[data-album-row]')
      const action = (key: string) => review.locator('[data-album-action="' + key + '"]')
      const field = (index: number, key: string) =>
        rows.nth(index).locator('[data-album-field="' + key + '"]')
      const select = async (i: number) => {
        await media.getByRole('searchbox').fill(files[i + 2]!)
        const tile = media.getByRole('button', { name: files[i + 2]!, exact: true })
        await use(tile)
        await expect(tile).toHaveAttribute('aria-pressed', 'true')
      }
      await use(open)
      await expect(media).toHaveAccessibleName('加入相簿照片')
      const destination = media.locator('[data-media-album-destination]')
      await expect(destination).toBeVisible()
      await expect(destination).toContainText(albumName)
      await expect(destination).toContainText('2 · ' + anchorCaption)
      await expect(media.locator('[data-media-album-start]')).toBeHidden()
      await select(0)
      await use(reviewPhotos)
      await field(0, 'caption').fill('這次編輯已取消')
      await use(action('back'))
      await use(media.getByRole('button', { name: '關閉', exact: true }))
      await expect(open).toBeFocused()
      expect(await childComponentIds(gallery)).toEqual(sourceIds)
      await expect(button('存檔')).toBeDisabled()
      await use(open)
      for (const i of [0, 1]) await select(i)
      await media.getByRole('searchbox').fill(sessionName + '-補拍')
      await expect(media.locator('.sigil-media-card[aria-pressed=true]')).toHaveCount(2)
      await expect(reviewPhotos).toHaveAccessibleName('檢查照片（2）')
      await reviewPhotos.focus()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'add-picker-mobile' : 'add-picker-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(reviewPhotos)
      await expect(rows).toHaveCount(2)
      for (const [i, { alt, caption }] of additions.entries()) {
        await field(i, 'alt').fill(alt)
        await field(i, 'caption').fill(caption)
      }
      await use(rows.nth(1).locator('[data-album-action=up]'))
      await use(action('back'))
      await use(reviewPhotos)
      await expect(media).toHaveAccessibleName('檢查新增照片')
      await expect(destination).toBeVisible()
      await expect(destination).toContainText('2 · ' + anchorCaption)
      await expect(field(0, 'alt')).toHaveValue(additions[1]!.alt)
      await expect(field(1, 'caption')).toHaveValue(additions[0]!.caption)
      await expect(gallery.locator('figure')).toHaveCount(3)
      const submit = action('submit')
      await expect(submit).toHaveAccessibleName('加入相簿')
      await submit.scrollIntoViewIfNeeded()
      const layout = await submit.evaluate((el) => {
        const r = el.getBoundingClientRect(),
          panel = el.closest('.sigil-media-panel')!
        return {
          height: r.height,
          hit: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
          overflow: document.documentElement.scrollWidth - innerWidth,
          panelOverflow: panel.scrollWidth - panel.clientWidth,
        }
      })
      expect(layout).toMatchObject({ hit: true, overflow: 0, panelOverflow: 0 })
      expect(layout.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'add-review-mobile' : 'add-review-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(submit)
      await expect(media).toHaveCount(0)
      await expect(open).toBeFocused()
      await expect(oldPhoto).toHaveAttribute('data-sigil-selected', '1')
      await expect(gallery.locator('figure')).toHaveCount(5)
      expect(await childComponentIds(root)).toEqual(['album'])
      const order = await childComponentIds(gallery)
      expect(order).toEqual(['start', 'proof', expect.any(String), expect.any(String), 'end'])
      for (const [i, original] of [1, 0].entries()) {
        const row = gallery.locator('figure').nth(2 + i)
        await expect(row.locator('img')).toHaveAttribute('src', urls[3 + original]!)
        await expect(row.locator('img')).toHaveAttribute('alt', additions[original]!.alt)
        await expect(row.locator('figcaption')).toHaveText(additions[original]!.caption)
      }
      await tool('復原')
      expect(await childComponentIds(gallery)).toEqual(sourceIds)
      await expect(button('復原')).toBeDisabled()
      await expect(oldPhoto).toHaveAttribute('data-sigil-selected', '1')
      await tool('重做')
      expect(await childComponentIds(gallery)).toEqual(order)
      await expect(oldPhoto).toHaveAttribute('data-sigil-selected', '1')
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      const record: { revision: number; doc: SigilDoc } = await (
        await page.request.get('/sigil/pages/' + key)
      ).json()
      expect(record.revision).toBe(3)
      expect(record.doc.root.children).toHaveLength(1)
      const stored = record.doc.root.children![0]!
      expect({ ...stored, children: undefined }).toEqual({ ...album, children: undefined })
      expect([0, 1, 4].map((i) => stored.children![i])).toEqual(album.children)
      expect(stored.children!.map((c) => c.id)).toEqual(order)
      await page.reload()
      await expect(gallery.locator('figure')).toHaveCount(5)
      expect(await childComponentIds(gallery)).toEqual(order)
      await tool('匯出')
      const download = page.waitForEvent('download')
      await use(page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }))
      const path = info.outputPath('augmented-album.html')
      await (await download).saveAs(path)
      if (!touch && info.project.name === 'chromium')
        await info.attach('add-offline', { contentType: 'text/html', path })
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        viewport: { width: touch ? 320 : 1280, height: 800 },
      })
      const requests: string[] = []
      try {
        await offline.route(/^https?:/, (r) => {
          requests.push(r.request().url())
          return r.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(path).href)
        const collection = reader.locator('section[aria-label="' + albumName + '"]')
        const pictures = collection.locator(':scope > figure')
        await expect(pictures).toHaveCount(5)
        for (const [i, original] of [0, 1, 4, 3, 2].entries()) {
          const img = pictures.nth(i).locator('img')
          await expect(img).toHaveAttribute('src', bytes[original]!)
          await expect
            .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth))
            .toBeGreaterThan(0)
        }
        await expect(pictures.nth(1).locator('a')).toHaveAttribute('href', '/registration')
        await expect(pictures.nth(1).locator('source')).toHaveAttribute('srcset', bytes[2]!)
        expect(
          await pictures
            .nth(1)
            .locator('img')
            .evaluate((el) => (el as HTMLImageElement).currentSrc),
        ).toBe(bytes[touch ? 2 : 1])
        await expect(pictures.nth(1).locator('figcaption')).toHaveText(anchorCaption)
        for (const [i, src] of [1, 0].entries()) {
          const fig = pictures.nth(i + 2)
          await expect(fig.locator('img')).toHaveAttribute('alt', additions[src]!.alt)
          await expect(fig.locator('figcaption')).toHaveText(additions[src]!.caption)
        }
        const boxes = await pictures.evaluateAll((nodes) =>
          nodes.map((n) => Math.round(n.getBoundingClientRect().x)),
        )
        expect(new Set(boxes).size).toBe(touch ? 1 : 2)
        expect(requests).toEqual([])
        if (!touch && info.project.name === 'chromium')
          await info.attach('add-reader', {
            contentType: 'image/png',
            body: await collection.screenshot({ animations: 'disabled' }),
          })
      } finally {
        await offline.close()
      }
      await info.attach('add-flow', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          selected: 'proof-image',
          layout,
          order,
          committedPhotos: 2,
          preservedOriginalFigures: 3,
          revision: record.revision,
          offlineRequests: requests.length,
        }),
      })
    })
  })
}

test('相簿僅有一張照片時可補一張，在元件上限內保留退回後的草稿', async ({ page }, info) => {
  const key = 'add-photo-at-capacity'
  const original = figure('first', workshopCover, '已有的工作坊照片')
  const root: ComponentNode = {
    ...workshopPage.root,
    children: [
      { id: 'album', type: 'section', name: albumName, children: [original] },
      {
        id: 'archive',
        type: 'section',
        name: '印製紀錄',
        children: Array.from({ length: 4993 }, (_, i) => ({
          id: 'note-' + i,
          type: 'text',
          content: String(i + 1),
        })),
      },
    ],
  }
  await seedEditorPage(page, key, { ...workshopPage, root })
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const nodes = frame.locator('[data-sigil-id]')
  await expect(nodes).toHaveCount(4998)
  await selectLayer(page, ['page', 'album', 'first'], 'first-image')
  const opener = page.locator('.sigil-inspector [data-add-album-photos]')
  await opener.press('Enter')
  const media = page.locator('.sigil-media-backdrop')
  await media.locator('[data-media-source=page]').press('Enter')
  await media.locator('.sigil-media-card').first().press('Enter')
  await media.locator('[data-media-album-open]').press('Enter')
  const review = media.locator('[data-media-album-review]'),
    alt = review.locator('[data-album-field=alt]'),
    caption = review.locator('[data-album-field=caption]'),
    submit = review.locator('[data-album-action=submit]')
  await alt.fill('補上的試印記錄')
  await caption.fill('新增圖說將會超過上限')
  await submit.press('Enter')
  await expect(review.getByRole('alert')).toContainText('超過 5,000 個元件')
  await expect(alt).toHaveValue('補上的試印記錄')
  await expect(caption).toHaveValue('新增圖說將會超過上限')
  await expect(nodes).toHaveCount(4998)
  await expect(frame.locator('[data-sigil-id=first-image]')).toHaveAttribute(
    'data-sigil-selected',
    '1',
  )
  await expect(page.getByRole('button', { name: '復原', exact: true })).toBeDisabled()
  await caption.fill('')
  await submit.press('Enter')
  await expect(media).toHaveCount(0)
  await expect(nodes).toHaveCount(5000)
  const figures = frame.locator('[data-sigil-id=album] > figure')
  await expect(figures).toHaveCount(2)
  await expect(figures.nth(1).locator('img')).toHaveAttribute('alt', '補上的試印記錄')
  const saving = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
  )
  await page.getByRole('button', { name: '存檔', exact: true }).press('Enter')
  expect((await saving).status()).toBe(200)
  await page.reload()
  await expect(nodes).toHaveCount(5000)
  await expect(figures.nth(1).locator('img')).toHaveAttribute('alt', '補上的試印記錄')
  await info.attach('add-capacity', {
    contentType: 'application/json',
    body: JSON.stringify({
      original: 4998,
      attempted: 5001,
      afterRejection: 4998,
      reopened: 5000,
      originalAlbumLength: 1,
      finalAlbumLength: 2,
    }),
  })
})
