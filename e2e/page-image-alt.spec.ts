import { expect, test, type Locator } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { SigilEditor } from '@cluion/sigil'
import { responsiveImageSourceMedia, type ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'
import { imagesForReview, posterDescription, archiveDescription } from './page-image-alt'

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio image review' : '320 px SDK image review', () => {
    test.use({ viewport: { width: studio ? 1360 : 320, height: 820 }, hasTouch: !studio })

    test('edits one image description directly from the canvas and preserves the link name', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const src = '/canvas-description.svg'
      await page.route('**/canvas-description.svg', (route) =>
        route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="90"><path fill="#6255b5" d="M0 0h140v90H0z"/><circle cx="70" cy="45" r="24" fill="#fff"/></svg>',
        }),
      )
      const document = imagesForReview(src)
      if (studio) {
        await page.addInitScript(
          (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
          document,
        )
        await page.goto('/activity/')
      } else {
        await page.goto('/fixtures/viewport-sdk.html?sections')
        await page.evaluate((children) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children })
        }, document.root.children)
      }
      const local = (en: string, zh: string) => (studio ? zh : en)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const toolbar = page.getByRole('toolbar', { name: local('Component actions', '元件操作') })
      const title = local('Edit image description', '編輯圖片描述')
      const edit = toolbar.getByRole('button', { name: title, exact: true })
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      const alt = dialog.getByRole('textbox', { name: local('Alternative text', '替代文字') })
      const apply = dialog.getByRole('button', { name: local('Apply description', '套用描述') })
      const mark = dialog.getByRole('button', {
        name: local('Mark as decorative', '標為裝飾圖片'),
      })
      const done = dialog.getByRole('button', { name: local('Done', '完成'), exact: true })
      async function openDescription() {
        if (!(await edit.isVisible())) {
          await use(
            toolbar.getByRole('button', { name: local('More component actions', '更多元件操作') }),
          )
        }
        await use(edit)
        await expect(alt).toBeFocused()
      }
      async function openFor(id: string) {
        const photo = canvas.locator(`img[data-sigil-id="${id}"]`)
        await expect(photo).toBeInViewport()
        const bounds = (await photo.boundingBox())!
        const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
        if (studio) await page.mouse.click(center.x, center.y)
        else await page.touchscreen.tap(center.x, center.y)
        await expect(photo).toHaveAttribute('data-sigil-selected', '1')
        await openDescription()
        return photo
      }
      const poster = await openFor('poster')
      await expect(dialog.getByRole('searchbox')).toHaveCount(0)
      await expect(dialog.getByRole('listbox')).toHaveCount(0)
      await expect(dialog.locator('.sigil-alt-current img')).toHaveAttribute('src', src)
      await expect(mark).toBeDisabled()
      await alt.fill(posterDescription)
      if (!studio) {
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('poster', { attributes: { alt: 'Earlier author edit' } })
        })
        await expect(alt).toHaveValue(posterDescription)
        await expect(apply).toBeDisabled()
        await use(dialog.getByRole('button', { name: 'Keep draft for review', exact: true }))
      }
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('canvas-image-description.png'),
          animations: 'disabled',
        })
      }
      await use(apply)
      await expect(poster).toHaveAttribute('alt', posterDescription)
      await expect(canvas.locator('[data-sigil-id="tickets"]')).toHaveAttribute('href', '#details')
      await use(done)
      await expect(dialog).toBeHidden()
      await expect(edit).toBeFocused()

      const footer = await openFor('footer-photo')
      await alt.fill('Draft that will be cancelled')
      await use(done)
      await use(dialog.getByRole('button', { name: local('Discard drafts', '放棄草稿') }))
      await expect(footer).not.toHaveAttribute('alt')
      await openDescription()
      await use(mark)
      await expect(footer).toHaveAttribute('alt', '')
      await expect(alt).toBeFocused()
      await use(done)
      await expect(poster).toHaveAttribute('alt', posterDescription)
      expect(errors).toEqual([])
    })

    test('edits a photo caption from the canvas with a draft preview', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const src = '/canvas-caption.webp'
      await page.route('**/canvas-caption.webp', (route) =>
        route.fulfill({ path: 'examples/laravel/public/workshop-printmaking.webp' }),
      )
      const figure: ComponentNode = {
        id: 'photo-figure',
        type: 'section',
        tagName: 'figure',
        style: { margin: '16px 0' },
        children: [
          {
            id: 'figure-photo',
            type: 'image',
            attributes: { alt: 'Workshop photo', src },
            style: { width: '180px', height: '100px', 'object-fit': 'cover' },
          },
          {
            id: 'figure-caption',
            type: 'text',
            tagName: 'figcaption',
            content: 'Original caption',
          },
        ],
      }
      if (studio) {
        await page.addInitScript((figure) => {
          localStorage.setItem(
            'sigil-demo-activity-v1',
            JSON.stringify({
              version: 1,
              root: { id: 'editor-page', type: 'section', children: [figure] },
            }),
          )
        }, figure)
        await page.goto('/activity/')
      } else {
        await page.goto('/fixtures/viewport-sdk.html?sections&caption-approval')
        await page.evaluate((figure) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: [figure] })
        }, figure)
      }

      const local = (en: string, zh: string) => (studio ? zh : en)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const photo = canvas.getByRole('img', { name: 'Workshop photo' })
      const canvasCaption = canvas.locator('[data-sigil-id="photo-figure"] figcaption')
      const toolbar = page.getByRole('toolbar', { name: local('Component actions', '元件操作') })
      const name = local('Edit photo caption', '編輯照片圖說')
      const edit = toolbar.getByRole('button', { name, exact: true })
      const dialog = page.getByRole('dialog', { name, exact: true })
      const field = dialog.getByRole('textbox', { name: local('Photo caption', '相片圖說') })
      const preview = dialog.locator('.sigil-photo-caption-preview')
      const apply = dialog.getByRole('button', {
        name: local('Apply caption', '套用圖說'),
        exact: true,
      })
      const undo = page.getByRole('button', { name: local('Undo', '復原'), exact: true })

      await expect(photo).toBeInViewport()
      const position = (await photo.boundingBox())!
      const x = position.x + position.width / 2
      const y = position.y + position.height / 2
      if (studio) await page.mouse.click(x, y)
      else await page.touchscreen.tap(x, y)
      await expect(photo).toHaveAttribute('data-sigil-selected', '1')
      if (!(await edit.isVisible()))
        await use(
          toolbar.getByRole('button', { name: local('More component actions', '更多元件操作') }),
        )
      await use(edit)
      await expect(field).toBeFocused()
      await expect(field).toHaveValue('Original caption')
      await expect(preview.locator('canvas')).toBeVisible()
      await field.fill('Draft that will be cancelled')
      await expect(preview.locator('figcaption')).toHaveText('Draft that will be cancelled')
      await expect(canvasCaption).toHaveText('Original caption')
      await field.dispatchEvent('compositionstart')
      await dialog.dispatchEvent('cancel', { cancelable: true })
      await expect(field).toHaveValue('Draft that will be cancelled')
      await field.dispatchEvent('compositionend')
      if (studio) await field.press('Escape')
      else await use(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(dialog).toBeHidden()
      await expect(edit).toBeFocused()

      await use(edit)
      if (!studio) {
        await field.fill('Needs approval')
        await use(apply)
        await expect(dialog.getByRole('alert')).toHaveText('Review this caption before publishing.')
        await expect(canvasCaption).toHaveText('Original caption')
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('figure-caption', { content: 'Caption from another edit' })
        })
        await expect(field).toHaveValue('Needs approval')
        await expect(apply).toBeDisabled()
        await expect(preview.locator('figcaption')).toBeHidden()
        await use(dialog.getByRole('button', { name: 'Reload caption', exact: true }))
        await expect(field).toHaveValue('Caption from another edit')
      }
      await field.fill('Ink and paper\nOpening demonstration')
      await expect(preview.locator('figcaption')).toHaveText('Ink and paper Opening demonstration')
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('canvas-photo-caption.png'),
          animations: 'disabled',
        })
      }
      if (studio) await field.press('ControlOrMeta+Enter')
      else await use(apply)
      await expect(dialog).toBeHidden()
      await expect(edit).toBeFocused()
      await expect(canvasCaption).toHaveText('Ink and paper Opening demonstration')
      await expect(photo).toHaveAttribute('alt', 'Workshop photo')

      await use(edit)
      await use(
        dialog.getByRole('button', { name: local('Remove caption', '移除圖說'), exact: true }),
      )
      const confirm = dialog.getByRole('button', {
        name: local('Confirm removal', '確認移除'),
        exact: true,
      })
      await expect(confirm).toBeFocused()
      await expect(canvasCaption).toHaveText('Ink and paper Opening demonstration')
      await use(confirm)
      await expect(dialog).toBeHidden()
      await expect(canvasCaption).toHaveCount(0)
      if (studio) await use(undo)
      else
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
        )
      await expect(canvasCaption).toHaveText('Ink and paper Opening demonstration')
      await expect(photo).toHaveAttribute('data-sigil-selected', '1')
      expect(errors).toEqual([])
    })

    test('scans image sources, repairs an inherited failure and keeps the description draft', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const defaultSrc = '/review-fallback.svg'
      const failedSrc = '/review-broken-tablet.svg'
      const fixedSrc = '/review-fixed-tablet.svg'
      await page.route('**/review-*.svg', (route) =>
        route.fulfill({
          contentType: 'image/svg+xml',
          body: route.request().url().includes('/review-broken-')
            ? ''
            : '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><path fill="#6f5ad3" d="M0 0h120v80H0z"/></svg>',
        }),
      )
      const picture: ComponentNode = {
        id: 'review-picture',
        type: 'section',
        tagName: 'picture',
        attributes: { 'data-mobile-picture': 'v1' },
        children: [
          {
            id: 'review-tablet',
            type: 'section',
            tagName: 'source',
            attributes: {
              'data-mobile-image': 'v1',
              media: responsiveImageSourceMedia.tablet,
              srcset: failedSrc,
            },
          },
          {
            id: 'review-image',
            type: 'image',
            name: 'Workshop poster',
            attributes: { src: defaultSrc, alt: 'Original poster' },
          },
        ],
      }
      const children: ComponentNode[] = [
        picture,
        {
          id: 'desktop-poster',
          type: 'image',
          name: 'Desktop warning',
          hiddenOn: ['tablet', 'mobile'],
          attributes: { src: '/review-broken-desktop.svg', alt: 'Desktop poster' },
        },
        {
          id: 'other-poster',
          type: 'image',
          name: studio ? 'Missing source' : 'Custom sources',
          attributes: studio
            ? { alt: 'Poster without a source' }
            : { src: defaultSrc, srcset: '/review-candidate.svg 2x', alt: 'Custom poster' },
        },
        {
          id: 'working-poster',
          type: 'image',
          name: 'Working poster',
          attributes: { src: defaultSrc, alt: 'Plain poster' },
        },
      ]
      const title = studio ? '圖片替代文字' : 'Image alternative text'
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const button = (scope: Locator, en: string, zh: string) =>
        scope.getByRole('button', { name: studio ? zh : en, exact: true })
      if (studio) {
        await page.addInitScript(
          (children) =>
            localStorage.setItem(
              'sigil-demo-activity-v1',
              JSON.stringify({
                version: 1,
                root: { id: 'photo-test', type: 'section', children },
              }),
            ),
          children,
        )
        await page.goto('/activity/')
        await use(page.getByRole('button', { name: '匯出', exact: true }))
        await use(page.getByRole('button', { name: '檢查頁面', exact: true }))
        await use(
          page
            .getByRole('dialog', { name: '檢查頁面', exact: true })
            .getByRole('button', { name: title, exact: true }),
        )
      } else {
        await page.goto('/fixtures/viewport-sdk.html?sections')
        await page.evaluate((children) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children })
        }, children)
        await use(page.getByRole('button', { name: 'Search commands', exact: true }))
        const search = page.getByRole('dialog', { name: 'Command palette' })
        await search.getByRole('combobox').fill(title)
        await search.getByRole('option', { name: title, exact: true }).tap()
      }
      const audit = page.getByRole('dialog', { name: title, exact: true })
      const device = audit.getByRole('combobox', {
        name: studio ? '圖片顯示裝置' : 'Image visibility device',
      })
      const filter = audit.getByRole('combobox', {
        name: studio ? '圖片狀態' : 'Image status',
      })
      const scan = button(audit, 'Check image sources', '檢查圖源載入')
      const rows = audit.getByRole('listbox')
      const item = (id: string) => rows.locator('[data-image-id="' + id + '"]')
      await device.selectOption('all')
      await use(scan)
      await expect(filter).toHaveValue('source_issues')
      await expect(rows.getByRole('option')).toHaveCount(3)
      await expect(item('review-image')).toContainText(studio ? '平板, 手機' : 'Tablet, Mobile')
      await expect(item('desktop-poster')).toContainText(studio ? '載入失敗' : 'Failed to load')
      await expect(item('other-poster')).toContainText(studio ? '沒有圖源' : 'Needs a preview')
      await expect(item('working-poster')).toHaveCount(0)
      await expect(button(audit, 'Edit tablet image source', '編輯平板圖源')).toBeVisible()
      if (info.project.name === 'chromium')
        await info.attach(studio ? 'image-source-issues-desktop' : 'image-source-issues-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await device.selectOption('mobile')
      await expect(item('desktop-poster')).toHaveCount(0)
      const preview = audit.locator('.sigil-alt-current')
      await expect(preview.getByRole('status')).toHaveText(
        studio ? '圖片無法載入。' : 'The image could not be loaded.',
      )
      const alt = audit.getByRole('textbox', { name: studio ? '替代文字' : 'Alternative text' })
      await alt.fill('Updated workshop poster')
      await use(button(audit, 'Edit tablet image source', '編輯平板圖源'))
      const tabletPicker = page.locator('[data-responsive-image-pick="tablet"]')
      await expect(tabletPicker).toBeFocused()
      await use(tabletPicker)
      const media = page.getByRole('dialog', { name: studio ? '媒體庫' : 'Media library' })
      const url = studio ? '圖片網址' : 'Image URL'
      await use(media.getByRole('tab', { name: url, exact: true }))
      const address = media.getByRole('textbox', { name: url, exact: true })
      await address.fill(fixedSrc)
      await address.press('Enter')
      await use(button(media, 'Use image', '使用這張圖片'))
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const image = frame.locator('[data-sigil-id="review-image"]')
      await expect(frame.locator('[data-sigil-id="review-tablet"]')).toHaveAttribute(
        'srcset',
        fixedSrc,
      )
      await expect(frame.locator('[data-sigil-id="review-picture"] > source')).toHaveCount(1)
      await expect(image).toHaveAttribute('alt', 'Original poster')
      await use(
        page.getByRole('button', {
          name: studio ? '返回圖片檢查' : 'Back to image review',
          exact: true,
        }),
      )
      await expect(device).toHaveValue('mobile')
      await expect(filter).toHaveValue('source_issues')
      await expect(item('review-image')).toContainText(studio ? '尚未檢查' : 'Not checked')
      await expect(preview.locator('img')).toHaveJSProperty('naturalWidth', 120)
      await expect(preview.getByRole('status')).toBeHidden()
      await expect(alt).toHaveValue('Updated workshop poster')
      await expect(alt).toHaveJSProperty('readOnly', true)
      const apply = button(audit, 'Apply description', '套用描述')
      await expect(apply).toBeDisabled()
      if (!studio && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('image-source-and-draft.png') })
      }
      await use(button(audit, 'Keep draft for review', '保留草稿並重新核對'))
      await expect(alt).toBeFocused()
      await expect(apply).toBeEnabled()
      await expect(image).toHaveAttribute('alt', 'Original poster')
      await use(apply)
      await expect(image).toHaveAttribute('alt', 'Updated workshop poster')
      await use(scan)
      await expect(item('review-image')).toHaveCount(0)
      await expect(item('other-poster')).toBeVisible()
      await device.selectOption('all')
      await expect(item('desktop-poster')).toBeVisible()
      expect(errors).toEqual([])
    })
  })
}

test('全頁校稿可勾選跨區段草稿，一次套用與復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 780 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const src = (await frame.locator('[data-sigil-id="activity-image"]').getAttribute('src'))!
  const doc = imagesForReview(src)
  doc.root.children = ['早場', '晚場', '場地'].map((name, index) => ({
    id: `section-${index}`,
    name,
    type: 'section',
    children: [{ id: `photo-${index}`, type: 'image', name: '活動照片', attributes: { src } }],
  }))
  await page.evaluate(
    (value) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(value)),
    doc,
  )
  await page.reload()
  const button = (scope: Locator | typeof page, name: string) =>
    scope.getByRole('button', { name, exact: true })
  const exportButton = button(page, '匯出')
  if (!(await exportButton.isVisible())) await button(page, '更多工具').click()
  await exportButton.click()
  const exportDialog = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  await button(exportDialog, '圖片替代文字').click()
  const audit = page.getByRole('dialog', { name: '圖片替代文字', exact: true })
  const search = audit.getByRole('searchbox', { name: '搜尋圖片' })
  const alt = audit.getByRole('textbox', { name: '替代文字', exact: true })
  const photo = (id: number) => frame.locator(`[data-sigil-id="photo-${id}"]`)
  await search.fill('早場')
  await alt.fill('志工示範如何上墨')
  await search.fill('晚場')
  await alt.fill('學員展示完工的版畫')
  await search.fill('場地')
  await alt.fill('中庭外的報到桌')
  await button(audit, '核對草稿（3）').click()
  const review = audit.getByRole('region', { name: '核對圖片描述草稿' })
  const entry = (id: number) => review.locator(`[data-alt-draft-id="photo-${id}"]`)
  await expect(review.getByRole('checkbox')).toHaveCount(3)
  await expect(entry(0)).toContainText('志工示範如何上墨')
  await expect(entry(1)).toContainText('學員展示完工的版畫')
  await entry(2).getByRole('checkbox').uncheck()
  expect(await photo(0).getAttribute('alt')).toBeNull()
  expect(await photo(1).getAttribute('alt')).toBeNull()
  if (info.project.name === 'chromium') {
    const path = info.outputPath('page-image-drafts-320.png')
    await page.screenshot({ path, animations: 'disabled' })
    await info.attach('page-image-drafts-320', { path, contentType: 'image/png' })
  }
  await button(review, '套用所選描述').click()
  await expect(photo(0)).toHaveAttribute('alt', '志工示範如何上墨')
  await expect(photo(1)).toHaveAttribute('alt', '學員展示完工的版畫')
  expect(await photo(2).getAttribute('alt')).toBeNull()
  await expect(search).toHaveValue('場地')
  await expect(alt).toHaveValue('中庭外的報到桌')
  await expect(button(audit, '核對草稿（1）')).toBeFocused()
  await expect(audit.getByRole('status')).toContainText('已套用 2 份圖片描述')
  await button(audit, '完成').click()
  await button(audit, '放棄草稿').click()
  const output = exportDialog.locator('textarea')
  await expect(output).toHaveValue(/志工示範如何上墨/)
  await expect(output).toHaveValue(/學員展示完工的版畫/)
  await page.keyboard.press('Escape')
  const undo = button(page, '復原')
  if (!(await undo.isVisible())) await button(page, '更多工具').click()
  await undo.click()
  expect(await photo(0).getAttribute('alt')).toBeNull()
  expect(await photo(1).getAttribute('alt')).toBeNull()
  await expect(undo).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320 px 圖片描述試算表', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('下載指定裝置的圖片，貼回後保留草稿並略過鎖定與已變更的描述', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: ['first', 'second', 'locked', 'draft', 'changed', 'desktop'].map((id) => ({
          id,
          name: 'Workshop photo',
          type: 'image',
          locked: id === 'locked',
          hiddenOn: id === 'desktop' ? ['mobile'] : undefined,
          attributes: {
            src: 'https://placehold.co/200x120.svg',
            ...(id === 'changed' && { alt: 'Original' }),
          },
        })),
      })
    })
    const button = (scope: Locator | typeof page, name: string) =>
      scope.getByRole('button', { name, exact: true })
    await button(page, 'Search commands').tap()
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Image alternative text')
    await page.getByRole('option', { name: 'Image alternative text', exact: true }).tap()
    const audit = page.getByRole('dialog', { name: 'Image alternative text', exact: true })
    const alt = audit.getByRole('textbox', { name: 'Alternative text', exact: true })
    const device = audit.getByRole('combobox', { name: 'Image visibility device' })
    await device.selectOption('mobile')
    await audit.locator('[data-image-id="draft"]').tap()
    await alt.fill('Keep this manual draft')
    const spreadsheet = button(audit, 'Spreadsheet editing')
    await spreadsheet.tap()
    const worksheet = audit.getByRole('region', {
      name: 'Edit image descriptions in a spreadsheet',
    })
    const pending = page.waitForEvent('download')
    await button(worksheet, 'Download matching images TSV').tap()
    const download = await pending
    expect(download.suggestedFilename()).toBe('sigil-image-descriptions.tsv')
    const path = info.outputPath('image-descriptions.tsv')
    await download.saveAs(path)
    const [header, ...lines] = (await readFile(path, 'utf8')).replace(/^\uFEFF/u, '').split('\r\n')
    expect(header?.split('\t').slice(0, 2)).toEqual(['Image ID', 'New description'])
    const rows = lines.map((line) => line.split('\t'))
    expect(rows.map(([id]) => id).sort()).toEqual([
      'sigil:changed',
      'sigil:draft',
      'sigil:first',
      'sigil:locked',
      'sigil:second',
    ])
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('changed', { attributes: { alt: 'Updated by another editor' } })
    })
    for (const row of rows) row[1] = 'Description for ' + row[0]?.slice('sigil:'.length)
    const input = worksheet.getByRole('textbox', { name: 'Paste image description rows' })
    const table = [header, ...rows.map((row) => row.join('\t'))].join('\n')
    await input.fill(table)
    await expect(worksheet.getByText('2 descriptions ready, 3 skipped.')).toBeVisible()
    await expect(worksheet.getByText(/existing draft was kept/)).toBeVisible()
    await expect(worksheet.getByText(/a parent is locked/)).toBeVisible()
    await expect(worksheet.getByText(/current description has changed/)).toBeVisible()
    await input.press('Escape')
    await expect(spreadsheet).toBeFocused()
    await spreadsheet.tap()
    await expect(input).toHaveValue(table)
    const stage = button(worksheet, 'Add drafts and review')
    await expect(stage).toBeEnabled()
    await stage.scrollIntoViewIfNeeded()
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('image-worksheet-320.png'),
        animations: 'disabled',
      })
    await stage.tap()
    const review = audit.getByRole('region', { name: 'Review image description drafts' })
    await expect(review.getByText('2 of 3 drafts selected')).toBeVisible()
    await expect(
      review.locator('[data-alt-draft-id="draft"]').getByRole('checkbox'),
    ).not.toBeChecked()
    await expect(review.getByText('Keep this manual draft')).toBeVisible()
    const canvas = page.frameLocator('.sigil-canvas-iframe')
    const image = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
    expect(await image('first').getAttribute('alt')).toBeNull()
    expect(await image('second').getAttribute('alt')).toBeNull()
    await button(review, 'Apply selected descriptions').tap()
    await expect(image('first')).toHaveAttribute('alt', 'Description for first')
    await expect(image('second')).toHaveAttribute('alt', 'Description for second')
    await expect(image('changed')).toHaveAttribute('alt', 'Updated by another editor')
    expect(await image('locked').getAttribute('alt')).toBeNull()
    expect(await image('draft').getAttribute('alt')).toBeNull()
    await expect(alt).toHaveValue('Keep this manual draft')
    await expect(device).toHaveValue('mobile')
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
    expect(await image('first').getAttribute('alt')).toBeNull()
    expect(await image('second').getAttribute('alt')).toBeNull()
    await expect(image('changed')).toHaveAttribute('alt', 'Updated by another editor')
    expect(errors).toEqual([])
  })
})

test('SDK draft review keeps a changed description when applying the other selected draft', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: ['Poster', 'Workshop photo'].map((name, index) => ({
        id: `photo-${index}`,
        name,
        type: 'image',
        attributes: { src: 'https://placehold.co/200x120.svg' },
      })),
    })
  })
  const button = (scope: Locator | typeof page, name: string) =>
    scope.getByRole('button', { name, exact: true })
  await button(page, 'Search commands').click()
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await palette.getByRole('combobox').fill('Image alternative text')
  await palette.getByRole('option', { name: 'Image alternative text', exact: true }).click()
  const audit = page.getByRole('dialog', { name: 'Image alternative text', exact: true })
  const alt = audit.getByRole('textbox', { name: 'Alternative text', exact: true })
  await alt.fill('Poster with the schedule')
  await button(audit, 'Next image').click()
  await alt.fill('Participants at the printing table')
  await button(audit, 'Review drafts (2)').click()
  const review = audit.getByRole('region', { name: 'Review image description drafts' })
  const apply = button(review, 'Apply selected descriptions')
  await expect(apply).toBeEnabled()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('photo-0', { attributes: { alt: 'Poster with the updated schedule' } })
  })
  const poster = review.locator('[data-alt-draft-id="photo-0"]')
  await expect(poster).toContainText('Your draft is still here')
  await expect(apply).toBeDisabled()
  await poster.getByRole('checkbox').uncheck()
  await apply.click()
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  await expect(canvas.locator('[data-sigil-id="photo-0"]')).toHaveAttribute(
    'alt',
    'Poster with the updated schedule',
  )
  await expect(canvas.locator('[data-sigil-id="photo-1"]')).toHaveAttribute(
    'alt',
    'Participants at the printing table',
  )
  await button(audit, 'Review drafts (1)').click()
  await expect(poster.getByRole('checkbox')).toBeDisabled()
  await button(poster, 'Edit draft · Poster').click()
  await expect(alt).toHaveValue('Poster with the schedule')
  await expect(alt).toHaveAttribute('readonly', '')
  expect(errors).toEqual([])
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  const touch = viewport.width === 375
  test.describe(`${viewport.width}px 全頁圖片替代文字`, () => {
    test.use({ viewport, hasTouch: touch })

    test('切換檢查裝置時預覽對應圖源並保留描述草稿', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: viewport.height })
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const sources = {
        desktop: '/review-desktop.png',
        tablet: '/review-tablet.png',
        mobile: '/review-mobile.png',
      }
      const pics = await page.evaluate(() =>
        Object.fromEntries(
          Object.entries({ desktop: '#4338ca', tablet: '#0f766e', mobile: '#be123c' }).map(
            ([device, color]) => {
              const canvas = document.createElement('canvas')
              canvas.width = 160
              canvas.height = 92
              const painter = canvas.getContext('2d')!
              painter.fillStyle = color
              painter.fillRect(0, 0, canvas.width, canvas.height)
              return [device, canvas.toDataURL('image/png').split(',')[1]!]
            },
          ),
        ),
      )
      for (const [device, path] of Object.entries(sources))
        await page.route('**' + path, (route) =>
          route.fulfill({ contentType: 'image/png', body: Buffer.from(pics[device]!, 'base64') }),
        )
      function picture(
        id: string,
        name: string,
        variants: readonly ('mobile' | 'tablet')[],
      ): ComponentNode {
        return {
          id: `${id}-picture`,
          type: 'section',
          tagName: 'picture',
          style: { display: 'contents' },
          attributes: { 'data-mobile-picture': 'v1' },
          children: [
            ...variants.map((device) => ({
              id: `${id}-${device}`,
              type: 'section',
              tagName: 'source',
              attributes: {
                'data-mobile-image': 'v1',
                media: responsiveImageSourceMedia[device],
                srcset: sources[device],
              },
            })),
            { id, name, type: 'image', attributes: { src: sources.desktop } },
          ],
        }
      }
      await page.evaluate(
        (children) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children })
        },
        [
          picture('poster', 'Poster', ['mobile', 'tablet']),
          picture('room', 'Room map', ['tablet']),
        ],
      )
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(page.getByRole('button', { name: 'Search commands', exact: true }))
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      await palette.getByRole('combobox').fill('Image alternative text')
      const match = palette.getByRole('option', { name: 'Image alternative text', exact: true })
      if (touch) await match.tap()
      else await palette.getByRole('combobox').press('Enter')
      const audit = page.getByRole('dialog', { name: 'Image alternative text', exact: true })
      const device = audit.getByRole('combobox', { name: 'Image visibility device', exact: true })
      const list = audit.getByRole('listbox', { name: 'Page images', exact: true })
      const selected = list.getByRole('option', { selected: true })
      const image = audit.locator('.sigil-alt-thumb img')
      const sourceLabel = audit.locator('.sigil-alt-source')
      const field = audit.getByRole('textbox', { name: 'Alternative text', exact: true })
      async function shows(path: string) {
        await expect
          .poll(() =>
            image.evaluate((element: HTMLImageElement) =>
              element.complete && element.naturalWidth > 0
                ? new URL(element.currentSrc).pathname
                : '',
            ),
          )
          .toBe(path)
      }
      await expect(selected).toHaveAttribute('data-image-id', 'poster')
      await shows(touch ? sources.mobile : sources.desktop)
      await field.fill('Details on the workshop poster')
      const enlarge = audit.getByRole('button', { name: 'Enlarge image' })
      await use(enlarge)
      await device.selectOption('mobile')
      await shows(sources.mobile)
      await expect(sourceLabel).toHaveText('Mobile source · review-mobile.png')
      await expect(audit.getByRole('button', { name: 'Collapse image' })).toBeVisible()
      await device.selectOption('tablet')
      await shows(sources.tablet)
      await expect(sourceLabel).toHaveText('Tablet source · review-tablet.png')
      await device.selectOption('desktop')
      await shows(sources.desktop)
      await expect(sourceLabel).toHaveText('Default source · review-desktop.png')
      await expect(field).toHaveValue('Details on the workshop poster')
      const search = audit.getByRole('searchbox', { name: 'Search images' })
      await search.fill('review-mobile.png')
      await expect(list.getByRole('option')).toHaveCount(1)
      await expect(selected).toHaveAttribute('data-image-id', 'poster')
      await use(audit.getByRole('button', { name: 'Apply description' }))
      const frame = page.frameLocator('.sigil-canvas-iframe')
      await expect(frame.locator('[data-sigil-id="poster"]')).toHaveAttribute(
        'alt',
        'Details on the workshop poster',
      )
      await search.fill('Room map')
      await device.selectOption('mobile')
      await shows(sources.tablet)
      await expect(sourceLabel).toHaveText('Uses tablet source · review-tablet.png')
      expect(await sourceLabel.evaluate((label) => label.scrollWidth <= label.clientWidth)).toBe(
        true,
      )
      if (touch && info.project.name === 'chromium')
        await info.attach('review-image-device-source', {
          body: await page.screenshot(),
          contentType: 'image/png',
        })
      expect(errors).toEqual([])
    })

    test('可逐張跨批次核對，套用後從原位置繼續處理待補圖片', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: viewport.height })
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const src = (await frame.locator('[data-sigil-id="activity-image"]').getAttribute('src'))!
      const doc = imagesForReview(src)
      doc.root.children = Array.from({ length: 27 }, (_, index) => ({
        id: 'sheet-' + index,
        type: 'image',
        name: '工作坊圖版 ' + index,
        attributes: { src },
        style: { width: '140px', height: '90px', 'object-fit': 'cover' },
        ...(index === 26 && { locked: true }),
      }))
      await page.evaluate(
        (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
        doc,
      )
      await page.reload()
      const activate = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (parent: Locator | typeof page, name: string) =>
        parent.getByRole('button', { name, exact: true })
      const launch = button(page, '匯出')
      if (touch && !(await launch.isVisible())) await button(page, '更多工具').tap()
      await activate(launch)
      const exp = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      await activate(button(exp, '檢查頁面'))
      const overview = page.getByRole('dialog', { name: '檢查頁面', exact: true })
      const images = button(overview, '圖片替代文字')
      await expect(images).toHaveAccessibleDescription('27 張圖片待補描述')
      await activate(images)
      const audit = page.getByRole('dialog', { name: '圖片替代文字', exact: true })
      const filter = audit.getByRole('combobox', { name: '圖片狀態' })
      const search = audit.getByRole('searchbox', { name: '搜尋圖片' })
      const list = audit.getByRole('listbox', { name: '頁面圖片' })
      const selected = list.locator('[aria-selected=true]')
      const field = audit.getByRole('textbox', { name: '替代文字', exact: true })
      const current = (id: number) => frame.locator('[data-sigil-id="sheet-' + id + '"]')
      await expect(filter).toHaveValue('missing')
      await search.fill('工作坊 圖版')
      await activate(button(audit, '下一批圖片'))
      await expect(selected).toHaveAttribute('data-image-id', 'sheet-24')
      await field.fill('志工正在整理版畫')
      await activate(button(audit, '上一張圖片'))
      await expect(selected).toHaveAttribute('data-image-id', 'sheet-23')
      await expect(field).toHaveValue('')
      await field.fill('第二張圖版的草稿')
      await activate(button(audit, '下一張圖片'))
      await expect(selected).toHaveAttribute('data-image-id', 'sheet-24')
      await expect(field).toHaveValue('志工正在整理版畫')
      await activate(button(audit, '跳到畫布'))
      await expect(audit).toBeHidden()
      await expect(overview).toBeHidden()
      await expect(current(24)).toHaveAttribute('data-sigil-selected', '1')
      expect(await current(24).getAttribute('alt')).toBeNull()
      const returnToImages = button(page, '返回圖片檢查')
      if (info.project.name === 'chromium' && touch) {
        const path = info.outputPath('return-image-review-320.png')
        await page.screenshot({ path, animations: 'disabled' })
        await info.attach('return-image-review-320', {
          path,
          contentType: 'image/png',
        })
      }
      await activate(returnToImages)
      await expect(page.locator('dialog.sigil-page-quality[open]')).toHaveCount(1)
      await expect(audit).toBeVisible()
      await expect(filter).toHaveValue('missing')
      await expect(search).toHaveValue('工作坊 圖版')
      await expect(selected).toHaveAttribute('data-image-id', 'sheet-24')
      await expect(field).toHaveValue('志工正在整理版畫')
      await expect(field).toBeFocused()
      await activate(button(audit, '上一張圖片'))
      await expect(field).toHaveValue('第二張圖版的草稿')
      await field.fill('')
      await activate(button(audit, '下一張圖片'))
      if (info.project.name === 'chromium' && touch)
        await info.attach('image-review-progress-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      if (touch) await activate(button(audit, '套用描述'))
      else await field.press('Enter')
      await expect(current(24)).toHaveAttribute('alt', '志工正在整理版畫')
      await expect(selected).toHaveAttribute('data-image-id', 'sheet-25')
      await expect(field).toHaveValue('')
      if (!touch) await expect(field).toBeFocused()
      await expect(search).toHaveValue('工作坊 圖版')
      const mark = button(audit, '標為裝飾圖片')
      if (touch) await mark.tap()
      else {
        await mark.focus()
        await page.keyboard.down('Enter')
        await page.keyboard.down('Enter')
        await page.keyboard.up('Enter')
      }
      await expect(current(25)).toHaveAttribute('alt', '')
      await expect(selected).toHaveAttribute('data-image-id', 'sheet-0')
      expect(await current(0).getAttribute('alt')).toBeNull()
      expect(await current(26).getAttribute('alt')).toBeNull()
      await activate(button(audit, '完成'))
      await expect(images).toHaveAccessibleDescription('25 張圖片待補描述')
      await expect(images).toBeFocused()
      expect(errors).toEqual([])
    })

    test('依使用位置描述或標為裝飾，保護鎖定內容和圖片連結名稱，復原後能重開草稿', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const src = (await frame.locator('[data-sigil-id="activity-image"]').getAttribute('src'))!
      await page.evaluate(
        (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
        imagesForReview(src),
      )
      await page.reload()
      const poster = frame.locator('#poster'),
        footer = frame.locator('#footer-photo'),
        archive = frame.locator('#archive-photo')
      await expect(poster).toHaveAttribute('alt', '')
      expect(await footer.getAttribute('alt')).toBeNull()
      const route = (name: string) => page.getByRole('button', { name, exact: true })
      const launch = route('匯出'),
        more = route('更多工具')
      const exp = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const trigger = exp.getByRole('button', { name: '圖片替代文字', exact: true })
      const audit = page.getByRole('dialog', { name: '圖片替代文字', exact: true })
      const list = audit.getByRole('listbox', { name: '頁面圖片', exact: true })
      const option = (id: string) => list.locator(`[role="option"][data-image-id="${id}"]`)
      const search = audit.getByRole('searchbox', { name: '搜尋圖片', exact: true })
      const filter = audit.getByRole('combobox', { name: '圖片狀態', exact: true })
      const field = audit.getByRole('textbox', { name: '替代文字', exact: true })
      const save = audit.getByRole('button', { name: '套用描述', exact: true })
      const decorative = audit.getByRole('button', { name: '標為裝飾圖片', exact: true })
      const done = audit.getByRole('button', { name: '完成', exact: true })
      const activate = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      async function open() {
        if (touch && !(await launch.isVisible())) await more.tap()
        await activate(launch)
        await activate(trigger)
        await expect(audit).toBeVisible()
      }
      async function choose(id: string) {
        if (touch) await option(id).tap()
        else {
          await list.press('Home')
          const count = await list.getByRole('option').count()
          for (
            let n = 0;
            n < count && (await option(id).getAttribute('aria-selected')) !== 'true';
            n++
          )
            await list.press('ArrowDown')
        }
        await expect(option(id)).toHaveAttribute('aria-selected', 'true')
      }
      await open()
      await filter.selectOption('all')
      await expect(list.getByRole('option')).toHaveCount(3)
      await search.fill('典藏紀錄')
      await expect(list.getByRole('option')).toHaveCount(1)
      await choose('archive-photo')
      await expect(field).toHaveValue(archiveDescription)
      await expect(field).toBeDisabled()
      await expect(save).toBeDisabled()
      await expect(decorative).toBeDisabled()
      await search.fill('')
      await filter.selectOption('missing')
      await expect(list.getByRole('option')).toHaveCount(2)
      await choose('poster')
      await expect(decorative).toBeDisabled()
      await expect(audit).toContainText('請填寫描述')
      await field.fill('這是尚未套用的草稿')
      await page.keyboard.press('Escape')
      const keep = audit.getByRole('button', { name: '繼續編輯', exact: true })
      await expect(keep).toBeFocused()
      await activate(keep)
      await expect(field).toHaveValue('這是尚未套用的草稿')
      await page.keyboard.press('Escape')
      await activate(audit.getByRole('button', { name: '放棄草稿', exact: true }))
      await expect(audit).toBeHidden()
      await expect(trigger).toBeFocused()
      expect(await exp.locator('textarea').inputValue()).not.toContain('這是尚未套用的草稿')
      await activate(trigger)
      await filter.selectOption('all')
      await choose('poster')
      await expect(field).toHaveValue('')
      await field.fill(posterDescription)
      await activate(save)
      await expect(poster).toHaveAttribute('alt', posterDescription)
      expect(await footer.getAttribute('alt')).toBeNull()
      await choose('footer-photo')
      await expect(decorative).toBeEnabled()
      const preview = audit.locator('figure img')
      await expect(preview).toHaveJSProperty('naturalWidth', 1200)
      const thumbnail = (await preview.boundingBox())!
      const originalPreview = (await preview.elementHandle())!
      await activate(audit.getByRole('button', { name: '放大圖片', exact: true }))
      await expect(preview).toHaveCount(1)
      expect(await originalPreview.evaluate((el) => el.isConnected)).toBe(true)
      const enlarged = (await preview.boundingBox())!
      expect(enlarged.width).toBeGreaterThan(thumbnail.width)
      expect(enlarged.height).toBeGreaterThan(thumbnail.height)
      if (info.project.name === 'chromium' && !touch)
        await page.screenshot({
          path: info.outputPath('image-alt-1440.png'),
          animations: 'disabled',
        })
      await activate(audit.getByRole('button', { name: '收合圖片', exact: true }))
      const bounds = (await audit.boundingBox())!
      expect(bounds.x).toBeGreaterThanOrEqual(0)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width)
      const listSize = await list.evaluate((el) => ({
        available: el.clientHeight,
        content: el.scrollHeight,
      }))
      expect(listSize.content).toBeLessThanOrEqual(listSize.available + 1)
      const controls = await audit
        .locator('button:visible,input:visible,textarea:visible,select:visible,[role=option]')
        .evaluateAll((items) =>
          items.map((el) => {
            const { width, height } = el.getBoundingClientRect()
            return {
              name: el.getAttribute('aria-label') ?? el.getAttribute('role') ?? el.textContent,
              width,
              height,
            }
          }),
        )
      if (touch)
        for (const control of controls)
          expect(
            Math.min(control.width, control.height),
            control.name ?? '',
          ).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium' && touch)
        await page.screenshot({
          path: info.outputPath(`image-alt-${viewport.width}.png`),
          animations: 'disabled',
        })
      await activate(decorative)
      await expect(footer).toHaveAttribute('alt', '')
      await expect(archive).toHaveAttribute('alt', archiveDescription)
      await filter.selectOption('decorative')
      await expect(list.getByRole('option')).toHaveCount(1)
      await expect(option('footer-photo')).toBeVisible()
      await filter.selectOption('missing')
      await expect(list.getByRole('option')).toHaveCount(0)
      await activate(done)
      await expect(audit).toBeHidden()
      await expect(trigger).toBeFocused()
      expect(await exp.locator('textarea').inputValue()).toContain(posterDescription)
      await page.keyboard.press('Escape')
      if (touch && !(await route('復原').isVisible())) await more.tap()
      await activate(route('復原'))
      expect(await footer.getAttribute('alt')).toBeNull()
      await expect(poster).toHaveAttribute('alt', posterDescription)
      await activate(route('復原'))
      await expect(poster).toHaveAttribute('alt', '')
      await expect(route('復原')).toBeDisabled()
      await activate(route('重做'))
      await activate(route('重做'))
      await expect(footer).toHaveAttribute('alt', '')
      await activate(route('存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(poster).toHaveAttribute('alt', posterDescription)
      await expect(footer).toHaveAttribute('alt', '')
      await open()
      await filter.selectOption('all')
      await choose('poster')
      await activate(audit.getByRole('button', { name: '跳到畫布', exact: true }))
      await expect(audit).toBeHidden()
      await expect(exp).toBeHidden()
      await expect(poster).toHaveAttribute('data-sigil-selected', '1')
      await expect(
        frame.getByRole('link', { name: posterDescription, exact: true }),
      ).toHaveAttribute('href', '#details')
      await activate(page.getByRole('button', { name: '返回圖片檢查', exact: true }))
      await expect(audit).toBeVisible()
      await expect(filter).toHaveValue('all')
      await expect(list.locator('[aria-selected=true]')).toHaveAttribute('data-image-id', 'poster')
      await activate(done)
      await expect(exp).toBeVisible()
      const output = await frame.locator('img').evaluateAll((images) =>
        images.map((el) => ({
          id: el.id,
          alt: el.getAttribute('alt'),
          src: el.getAttribute('src'),
        })),
      )
      expect(new Set(output.map((image) => image.src)).size).toBe(1)
      expect(errors).toEqual([])
      await info.attach('page-image-alt', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          dialog: bounds,
          listSize,
          preview: { thumbnail, enlarged },
          controls,
          images: output,
          readOnlyImage: 'archive-photo',
          focusedImage: 'poster',
        }),
      })
    })
  })
}
