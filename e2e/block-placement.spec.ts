import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

function button(host: Page | Locator, name: string) {
  return host.getByRole('button', { name, exact: true })
}
const positionNames = {
  before: '同層之前',
  after: '同層之後',
  first: '容器內開頭',
  last: '容器內結尾',
} as const
type Position = keyof typeof positionNames
const positions: Position[] = ['before', 'after', 'first', 'last']

test('resumes a reviewed batch at its saved destination and checks for changes before insertion', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 812 })
  const errors = await prepareDemo(page)
  await page.goto(
    '/fixtures/viewport-sdk.html?sections&batch-blocks&workspace-session=batch-target',
  )
  const getRoot = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree())
  const restoreTrack = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.insert('agenda', {
        id: 'event-track',
        type: 'section',
        name: 'Afternoon track',
        attributes: { id: 'event-track' },
        children: [{ id: 'event-break', type: 'text', content: 'Break for questions' }],
      })
      engine.select('event-track')
    })
  await restoreTrack()
  const before = await getRoot()
  await button(page, 'Add in batch').press('Enter')
  const dialog = page.locator('dialog.sigil-block-batch-dialog')
  const blockSearch = dialog.getByRole('searchbox', { name: 'Search blocks to add' })
  for (const name of ['Note', 'Reminder']) {
    await blockSearch.fill(name)
    await dialog.getByRole('checkbox', { name, exact: true }).press('Space')
  }
  await button(dialog, 'Review block order').press('Enter')
  await button(dialog, 'Move Reminder up').press('Enter')
  const selectInserted = dialog.getByRole('checkbox', { name: 'Select all inserted blocks' })
  await selectInserted.press('Space')
  await button(dialog, 'Preview layout').press('Enter')
  await button(dialog, 'Tablet').press('Enter')
  const pagePreview = button(dialog, 'Preview in page')
  await pagePreview.press('Enter')
  const change = button(dialog, 'Choose insertion target')
  const targetSearch = dialog.getByRole('searchbox', { name: 'Search layers' })
  const matches = dialog.getByLabel('Matching insertion targets')
  const use = button(dialog, 'Use this target')
  const fromSelection = button(dialog, 'Use selection')
  const containersOnly = dialog.getByRole('checkbox', { name: 'Containers only' })
  const targetOrder = dialog.locator('.sigil-block-target-details')
  const targetPosition = targetOrder.getByRole('combobox', { name: 'Insertion position' })
  const position = dialog.getByRole('combobox', { name: 'Insertion position' })
  const frame = dialog.frameLocator('iframe')
  const place = frame.locator('#event-track > [data-sigil-incoming-block]')

  await change.press('Enter')
  await expect(targetSearch).toBeFocused()
  await targetSearch.fill('Afternoon track')
  await containersOnly.press('Space')
  await expect(containersOnly).toBeChecked()
  await expect(matches.getByRole('option', { selected: true })).toHaveAttribute(
    'data-target-id',
    'event-track',
  )
  await expect(targetPosition).toHaveValue('last')
  await expect(targetOrder).toContainText('Break for questions → New content')
  await targetPosition.selectOption('first')
  await expect(targetOrder).toContainText('New content → Break for questions')
  await targetSearch.press('Escape')
  await expect(change).toBeFocused()
  await expect(dialog).toHaveAccessibleName('Preview selected blocks')
  await expect(pagePreview).toHaveAttribute('aria-pressed', 'true')
  await change.press('Enter')
  await expect(targetSearch).toHaveValue('Afternoon track')
  await expect(containersOnly).toBeChecked()
  await expect(fromSelection).toHaveAccessibleDescription(/Afternoon track/)
  await fromSelection.press('Enter')
  await expect(position).toBeFocused()
  await expect(position).toHaveValue('last')
  await expect(dialog.locator('iframe')).toHaveCSS('width', '768px')
  await expect(pagePreview).toHaveAttribute('aria-pressed', 'true')
  await expect(place).toHaveText([/Reminder sample/, /Notebook sample/])
  await expect(place.first().locator('xpath=preceding-sibling::*[1]')).toHaveText(
    'Break for questions',
  )
  await expect(selectInserted).toBeChecked()
  await position.selectOption('first')
  await expect(place.last().locator('xpath=following-sibling::*[1]')).toHaveText(
    'Break for questions',
  )
  expect(await getRoot()).toEqual(before)
  const suspend = button(dialog, 'Keep for later')
  await suspend.press('Enter')
  await expect(dialog).toBeHidden()
  expect(await getRoot()).toEqual(before)
  const resume = button(page, 'Continue batch (2)')
  await expect(resume).toBeFocused()
  await resume.press('Enter')
  await expect(dialog).toHaveAccessibleName('Review block order')
  await expect(position).toHaveValue('first')
  await expect(dialog.getByRole('listitem').first()).toContainText('Reminder')
  await expect(selectInserted).toBeChecked()
  await button(dialog, 'Preview layout').press('Enter')
  await expect(dialog.locator('iframe')).toHaveCSS('width', '768px')
  await expect(pagePreview).toHaveAttribute('aria-pressed', 'true')
  await expect(place).toHaveText([/Reminder sample/, /Notebook sample/])
  expect(await getRoot()).toEqual(before)

  await suspend.press('Enter')
  await expect(dialog).toBeHidden()
  await page.reload()
  await restoreTrack()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert('event-track', { id: 'event-intro', type: 'text', content: 'Welcome back' }, 0)
  })
  const changedTrack = await getRoot()
  await resume.press('Enter')
  const insert = button(dialog, 'Insert together')
  await expect(position).toHaveValue('first')
  await expect(dialog.getByRole('alert')).toContainText('The insertion position changed.')
  await expect(insert).toBeDisabled()
  await button(dialog, 'Confirm current position').press('Enter')
  await expect(insert).toBeEnabled()
  await button(dialog, 'Preview layout').press('Enter')
  await expect(dialog.locator('iframe')).toHaveCSS('width', '768px')
  await expect(pagePreview).toHaveAttribute('aria-pressed', 'true')
  await expect(place).toHaveText([/Reminder sample/, /Notebook sample/])
  await expect(place.last().locator('xpath=following-sibling::*[1]')).toHaveText('Welcome back')
  expect(await getRoot()).toEqual(changedTrack)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('retargeted-batch.png'), animations: 'disabled' })

  await suspend.press('Enter')
  await expect(dialog).toBeHidden()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert('agenda', { id: 'new-parent', type: 'section', name: 'Alternate track' })
    engine.move('event-track', 'new-parent', 0)
  })
  const movedTrack = await getRoot()
  await resume.press('Enter')
  await expect(insert).toBeDisabled()
  await expect(dialog.getByRole('alert')).toContainText('Choose another insertion target.')
  await expect(dialog.getByRole('listitem').first()).toContainText('Reminder')
  expect(await getRoot()).toEqual(movedTrack)
  await suspend.press('Enter')
  await expect(dialog).toBeHidden()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.remove('event-track'),
  )
  const withoutTarget = await getRoot()
  await resume.press('Enter')
  await expect(dialog).toHaveAccessibleName('Review block order')
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await expect(insert).toBeDisabled()
  await expect(dialog.getByRole('alert')).toHaveText(
    'The insertion position is unavailable. Choose another insertion target.',
  )
  expect(await getRoot()).toEqual(withoutTarget)
  await change.press('Enter')
  await expect(fromSelection).toBeHidden()
  await targetSearch.fill('Morning session')
  await expect(matches.getByRole('option', { selected: true })).toHaveAttribute(
    'data-target-id',
    'session-0',
  )
  await targetPosition.selectOption('before')
  await use.focus()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.remove('session-0')
  })
  const withoutMorning = await getRoot()
  await expect(
    dialog.getByRole('status').filter({ hasText: /Morning session.*unavailable/ }),
  ).toBeVisible()
  await expect(matches).toBeHidden()
  await expect(targetSearch).toBeFocused()
  await expect(targetSearch).toHaveValue('Morning session')
  await targetSearch.fill('session')
  await expect(matches.getByRole('option')).toHaveText(/Evening session/)
  await expect(matches.getByRole('option', { selected: true })).toHaveCount(0)
  await expect(use).toBeDisabled()
  await targetSearch.press('Enter')
  await expect(matches).toBeFocused()
  await matches.press('ArrowDown')
  await expect(matches.getByRole('option', { selected: true })).toHaveAttribute(
    'data-target-id',
    'session-1',
  )
  await targetPosition.selectOption('before')
  await expect(targetOrder).toContainText('New content → Evening session')
  await targetSearch.press('Enter')
  await expect(use).toBeFocused()
  await use.press('Enter')
  await expect(position).toHaveValue('before')
  await expect(dialog.getByRole('listitem').first()).toContainText('Reminder')
  await insert.press('Enter')
  await expect(dialog).toBeHidden()
  const frameContent = page.frameLocator('iframe[title="Canvas"]')
  const second = frameContent
    .locator('[data-sigil-id="session-1"]')
    .locator('xpath=preceding-sibling::*[1]')
  await expect(second).toContainText('Bring a notebook')
  await expect(second.locator('xpath=preceding-sibling::*[1]')).toContainText('Arrive early')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await getRoot()).toEqual(withoutMorning)
  const sandboxDenial =
    "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
  expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
})

test('SDK without a block library inserts a URL image into the selected container', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?sections=1&image-width=1')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const root = frame.locator('[data-sigil-id="agenda"]')
  const cover = frame.locator('[data-sigil-id="cover-photo"]')
  await expect(cover).toHaveJSProperty('naturalWidth', 1200)
  const original = await children(root)
  const source = (await cover.getAttribute('src'))!
  async function openImageInsertion() {
    await button(page, 'Search commands').press('Enter')
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    const search = palette.getByRole('combobox', { name: 'Search commands' })
    await search.fill('Insert image here')
    await search.press('Enter')
    const picker = page.getByRole('dialog', { name: 'Insert image here', exact: true })
    await expect(picker).toBeVisible()
    return picker
  }
  await page.evaluate(() => {
    ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('agenda')
  })
  let picker = await openImageInsertion()
  await expect(picker.getByRole('combobox', { name: 'Insertion position' })).toHaveValue('last')
  await page.evaluate(() => {
    ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('agenda', {
      locked: true,
    })
  })
  await expect(picker).toBeHidden()
  expect(await children(root)).toEqual(original)
  await page.evaluate(() => {
    ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('agenda', {
      locked: false,
    })
  })
  picker = await openImageInsertion()
  await picker.getByRole('combobox', { name: 'Insertion position' }).selectOption('first')
  await picker.getByRole('tab', { name: 'Image URL', exact: true }).press('Enter')
  await picker.locator('[data-image-url]').fill(source)
  await button(picker, 'Preview image').press('Enter')
  await picker.locator('[data-image-alt]').fill('Printed samples from the morning session')
  const insert = button(picker, 'Insert image')
  await expect(insert).toBeEnabled()
  await insert.press('Enter')
  await expect(picker).toBeHidden()
  const newImage = root.locator(':scope > img:first-child')
  await expect(newImage).toHaveAttribute('src', source)
  await expect(newImage).toHaveAttribute('alt', 'Printed samples from the morning session')
  await expect(newImage).toHaveAttribute('data-sigil-selected', '1')
  await button(page, 'Search commands').press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const commandSearch = palette.getByRole('combobox', { name: 'Search commands' })
  await commandSearch.fill('Undo')
  await expect(palette.getByRole('option', { name: 'Undo', exact: true })).toBeVisible()
  await commandSearch.press('Enter')
  expect(await children(root)).toEqual(original)
  expect(errors).toEqual([])
})

test('SDK inserts and adjusts the layout of an album from a selected photo', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?sections=1&asset-usage=1')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const root = frame.locator('[data-sigil-id="agenda"]')
  await expect(frame.getByRole('heading', { name: 'Evening session', exact: true })).toBeVisible()
  const before = await children(root)
  await page.evaluate(() => {
    ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('session-1')
  })
  async function command(name: string) {
    await button(page, 'Search commands').press('Enter')
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    const search = palette.getByRole('combobox', { name: 'Search commands' })
    await search.fill(name)
    await expect(palette.getByRole('option', { name, exact: true })).toBeVisible()
    await search.press('Enter')
  }
  await command('Insert image here')
  const dialog = page.getByRole('dialog')
  await button(dialog, 'Create album').press('Enter')
  await button(dialog, 'Select all results (2)').press('Enter')
  await expect(button(dialog, 'Clear selected results (2)')).toBeFocused()
  await dialog.getByRole('searchbox').fill('Printmaking')
  await button(dialog, 'Clear selected results (1)').press('Enter')
  await expect(button(dialog, 'Arrange album (1)')).toBeEnabled()
  await button(dialog, 'Select all results (1)').press('Enter')
  await button(dialog, 'Arrange album (2)').press('Enter')
  const placement = dialog.getByRole('combobox', { name: 'Insertion position' })
  await expect(placement).toHaveAccessibleDescription(/Evening session/)
  await placement.selectOption('before')
  await button(dialog, 'Preview layout').press('Enter')
  const preview = dialog.getByRole('region', { name: 'Album photos' })
  await expect(preview.locator('figure')).toHaveCount(2)
  await dialog.getByRole('combobox', { name: 'Desktop columns' }).selectOption('1')
  await button(dialog, 'Mobile').press('Enter')
  await dialog.getByRole('combobox', { name: 'Mobile columns' }).selectOption('2')
  await dialog.getByRole('combobox', { name: 'Photo spacing' }).selectOption('compact')
  await dialog.getByRole('combobox', { name: 'Crop ratio' }).selectOption('4 / 3')
  await expect(preview.locator('img').first()).toHaveCSS('object-fit', 'cover')
  await expect(placement).toHaveValue('before')
  await button(dialog, 'Edit captions').press('Enter')
  const photo = dialog.getByRole('combobox', { name: 'Photo', exact: true })
  await expect(photo).toBeFocused()
  await preview.locator('figure img').nth(1).click()
  await expect(photo).toHaveValue('1')
  const previewCaption = dialog.getByRole('textbox', { name: 'Caption', exact: true })
  await previewCaption.fill('Proof <&>')
  await expect(preview.locator('figure').nth(1).locator('figcaption')).toHaveText('Proof <&>')
  await previewCaption.fill('')
  await expect(preview.locator('figcaption')).toHaveCount(0)
  await previewCaption.fill('Final proof <&>')
  await button(dialog, 'Insert album').press('Enter')
  await expect(dialog).toBeHidden()
  const album = root.locator(':scope > section[aria-label="Photo album"]')
  await expect(album).toHaveAttribute('data-sigil-selected', '1')
  await expect(album.locator('figure')).toHaveCount(2)
  await expect(album.locator('figure').nth(1).locator('figcaption')).toHaveText('Final proof <&>')
  const trackCount = () =>
    album.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(/\s+/).length)
  await expect.poll(trackCount).toBe(1)
  await page.locator('button[data-device="mobile"]').press('Enter')
  await expect.poll(trackCount).toBe(2)
  await expect(album).toHaveCSS('gap', '8px')
  await expect(album.locator('img').first()).toHaveCSS('aspect-ratio', '4 / 3')
  const placed = await children(root)
  expect(placed.indexOf((await album.getAttribute('data-sigil-id'))!)).toBe(
    placed.indexOf('session-1') - 1,
  )
  const firstPhoto = album.locator('img').first()
  const originalPhoto = (await firstPhoto.elementHandle())!
  await firstPhoto.scrollIntoViewIfNeeded()
  const photoBox = (await firstPhoto.boundingBox())!
  await page.mouse.click(photoBox.x + photoBox.width / 2, photoBox.y + photoBox.height / 2)
  await expect(firstPhoto).toHaveAttribute('data-sigil-selected', '1')
  await command('Adjust album layout')
  const editor = page.getByRole('dialog', { name: 'Adjust album layout', exact: true })
  const apply = button(editor, 'Apply layout')
  const columns = editor.getByRole('combobox', { name: 'Photo columns' })
  const spacing = editor.getByRole('combobox', { name: 'Photo spacing' })
  const crop = editor.getByRole('combobox', { name: 'Crop ratio (all devices)', exact: true })
  await expect(button(editor, 'Mobile')).toBeFocused()
  await expect(apply).toBeDisabled()
  await crop.selectOption('1 / 1')
  await button(editor, 'Desktop').press('Enter')
  await columns.selectOption('repeat(3, minmax(0, 1fr))')
  await spacing.selectOption('1.5rem')
  const previewAlbum = editor.frameLocator('iframe').locator('section:has(figure)')
  await expect(previewAlbum.locator('figure')).toHaveCount(2)
  await expect(previewAlbum.locator('img').first()).toHaveCSS('aspect-ratio', '1 / 1')
  await expect
    .poll(() =>
      previewAlbum.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(/\s+/).length),
    )
    .toBe(3)
  await expect.poll(trackCount).toBe(2)
  await expect(album).toHaveCSS('gap', '8px')
  await expect(firstPhoto).toHaveCSS('aspect-ratio', '4 / 3')
  if (info.project.name === 'chromium') {
    const path = info.outputPath('adjust-existing-album-layout.png')
    await editor.screenshot({ path, animations: 'disabled' })
    await info.attach('adjust-existing-album-layout', { path, contentType: 'image/png' })
  }
  await apply.press('Enter')
  await expect(editor).toBeHidden()
  await expect(firstPhoto).toHaveAttribute('data-sigil-selected', '1')
  expect(await originalPhoto.evaluate((img) => img.isConnected)).toBe(true)
  await expect.poll(trackCount).toBe(2)
  await expect(album).toHaveCSS('gap', '24px')
  const photoRatios = () =>
    album
      .locator('img')
      .evaluateAll((images) => images.map((image) => getComputedStyle(image).aspectRatio))
  await expect.poll(photoRatios).toEqual(['1 / 1', '1 / 1'])
  await page.locator('button[data-device="desktop"]').press('Enter')
  await expect.poll(trackCount).toBe(3)
  await expect(album).toHaveCSS('gap', '24px')
  await expect.poll(photoRatios).toEqual(['1 / 1', '1 / 1'])
  expect(await children(root)).toEqual(placed)
  await command('Undo')
  await expect.poll(trackCount).toBe(1)
  await expect.poll(photoRatios).toEqual(['4 / 3', '4 / 3'])
  await page.locator('button[data-device="mobile"]').press('Enter')
  await expect.poll(trackCount).toBe(2)
  await expect(album).toHaveCSS('gap', '8px')

  const lockedPhotoId = (await album.locator('img').last().getAttribute('data-sigil-id'))!
  await page.evaluate((id) => {
    ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.update(id, { locked: true })
  }, lockedPhotoId)
  await command('Adjust album layout')
  await expect(crop).toBeDisabled()
  await expect(columns).toBeEnabled()
  await button(editor, 'Cancel').press('Enter')
  await command('Undo')

  await command('Adjust album layout')
  await crop.selectOption('3 / 4')
  const albumId = (await album.getAttribute('data-sigil-id'))!
  await page.evaluate((id) => {
    ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.update(id, {
      name: 'Reviewed album',
    })
  }, albumId)
  await expect(editor.getByRole('alert')).toHaveText(
    'The album changed. Reopen its layout settings.',
  )
  await expect(apply).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(editor).toBeHidden()
  await expect.poll(trackCount).toBe(2)
  await command('Undo')
  await command('Undo')
  expect(await children(root)).toEqual(before)
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 批次拖曳' : '桌面批次拖曳', () => {
    test.use({
      viewport: { width: touch ? 320 : 1280, height: touch ? 720 : 820 },
      hasTouch: touch,
    })

    test('批次草稿可依序復原排序、新增與移除，包含最後一個區塊', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
      const root = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="agenda"]')
      const before = await children(root)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(button(page, 'Add in batch'))
      const batch = page.locator('dialog.sigil-block-batch-dialog')
      const search = batch.getByRole('searchbox', { name: 'Search blocks to add' })
      for (const name of ['Note', 'Reminder']) {
        await search.fill(name)
        await batch.getByRole('checkbox', { name, exact: true }).check()
      }
      await use(button(batch, 'Review block order'))
      const rows = batch.getByRole('listitem')
      await expect(rows).toHaveText([/^Note/, /^Reminder/])
      await use(button(batch, 'Move Reminder up'))
      await use(button(batch, 'Add another Reminder'))
      await use(button(batch, 'Deselect Reminder (copy 1 of 2)'))
      await expect(rows).toHaveText([/^Reminder/, /^Note/])

      if (touch) await use(button(batch, 'Undo removing a block'))
      else await page.keyboard.press('ControlOrMeta+z')
      await expect(rows).toHaveText([/^Reminder.*1 of 2/, /^Reminder.*2 of 2/, /^Note/])
      await use(button(batch, 'Undo adding a block'))
      await expect(rows).toHaveText([/^Reminder/, /^Note/])
      await use(button(batch, 'Undo order change'))
      await expect(rows).toHaveText([/^Note/, /^Reminder/])
      if (touch) await use(button(batch, 'Redo order change'))
      else await page.keyboard.press('ControlOrMeta+Shift+z')
      await use(button(batch, 'Redo adding a block'))
      await expect(rows).toHaveText([/^Reminder.*1 of 2/, /^Reminder.*2 of 2/, /^Note/])
      await use(button(batch, 'Redo removing a block'))
      await expect(rows).toHaveText([/^Reminder/, /^Note/])

      await use(button(batch, 'Deselect Reminder'))
      await use(button(batch, 'Deselect Note'))
      const insert = button(batch, 'Insert together')
      const undoRemoval = button(batch, 'Undo removing a block')
      await expect(batch).toHaveAccessibleName('Review block order')
      await expect(batch.getByRole('status')).toHaveText('0 selected')
      await expect(undoRemoval).toBeFocused()
      await expect(insert).toBeDisabled()
      await expect(button(batch, 'Preview layout')).toBeHidden()
      if (touch && info.project.name === 'chromium') {
        const path = info.outputPath('empty-batch-undo.png')
        await page.screenshot({ path, animations: 'disabled' })
        await info.attach('empty-batch-undo', { path, contentType: 'image/png' })
      }
      await use(undoRemoval)
      await expect(rows).toHaveText([/^Note/])
      await use(button(batch, 'Redo removing a block'))
      await expect(rows).toHaveCount(0)
      await use(undoRemoval)
      await use(undoRemoval)
      await expect(rows).toHaveText([/^Reminder/, /^Note/])
      expect(await children(root)).toEqual(before)
      await use(insert)
      await expect(batch).toBeHidden()
      await expect(root.getByText('Arrive early', { exact: true })).toBeVisible()
      await expect(root.getByText('Bring a notebook', { exact: true })).toBeVisible()
      expect(errors).toEqual([])
    })

    test('拖曳可重排重複區塊，預覽與插入沿用草稿順序', async ({ page, browserName }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(button(page, 'Add in batch'))
      const dialog = page.getByRole('dialog', { name: 'Add blocks in a batch', exact: true })
      const batch = page.locator('dialog.sigil-block-batch-dialog')
      const search = dialog.getByRole('searchbox', { name: 'Search blocks to add' })
      await search.fill('Note')
      await dialog.getByRole('checkbox', { name: 'Note', exact: true }).check()
      await search.fill('Reminder')
      await dialog.getByRole('checkbox', { name: 'Reminder', exact: true }).check()
      await use(button(dialog, 'Review block order'))
      await use(button(batch, 'Add another Reminder'))
      const order = batch.getByRole('listitem')
      await expect(order).toHaveText([/^Note/, /^Reminder.*1 of 2/, /^Reminder.*2 of 2/])
      const root = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="agenda"]')
      const before = await children(root)
      const grip = order.nth(1).locator('[data-reorder-grip]')
      await grip.scrollIntoViewIfNeeded()
      await batch.locator('ol[data-sigil-reorder-list]').evaluate((list) => (list.scrollTop = 0))
      const from = (await grip.boundingBox())!
      const to = (await order.first().boundingBox())!
      const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 }
      const finish = { x: to.x + to.width / 2, y: to.y + to.height / 3 }
      expect(
        await page.evaluate(
          ({ x, y }) =>
            document.elementFromPoint(x, y)?.closest('li')?.getAttribute('aria-posinset'),
          finish,
        ),
      ).toBe('1')
      if (touch) expect(Math.min(from.width, from.height)).toBeGreaterThanOrEqual(44)
      if (touch && browserName === 'chromium') {
        const protocol = await page.context().newCDPSession(page)
        try {
          await protocol.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [start],
          })
          for (let step = 1; step <= 8; step++) {
            await protocol.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [
                {
                  x: start.x + ((finish.x - start.x) * step) / 8,
                  y: start.y + ((finish.y - start.y) * step) / 8,
                },
              ],
            })
          }
          await expect(order.first()).toHaveAttribute('data-reorder-drop', 'before')
          await protocol.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        } finally {
          await protocol.detach()
        }
      } else {
        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(finish.x, finish.y, { steps: 8 })
        await expect(order.first()).toHaveAttribute('data-reorder-drop', 'before')
        await page.keyboard.press('Escape')
        await page.mouse.up()
        await expect(order.first()).toContainText('Note')
        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(finish.x, finish.y, { steps: 8 })
        await page.mouse.up()
      }
      await expect(order).toHaveText([/^Reminder.*1 of 2/, /^Note/, /^Reminder.*2 of 2/])
      expect(await children(root)).toEqual(before)
      const undo = button(batch, 'Undo order change')
      const redo = button(batch, 'Redo order change')
      if (touch) {
        const [undoBox, redoBox] = await Promise.all([undo.boundingBox(), redo.boundingBox()])
        expect(undoBox?.y).toBe(redoBox?.y)
      }
      if (touch) await undo.tap()
      else await page.keyboard.press('ControlOrMeta+z')
      await expect(order).toHaveText([/^Note/, /^Reminder.*1 of 2/, /^Reminder.*2 of 2/])
      await expect(button(batch, 'Undo adding a block')).toBeEnabled()
      expect(await children(root)).toEqual(before)
      if (touch) await redo.tap()
      else await page.keyboard.press('ControlOrMeta+Shift+z')
      await expect(order).toHaveText([/^Reminder.*1 of 2/, /^Note/, /^Reminder.*2 of 2/])
      await expect(redo).toBeDisabled()
      if (touch && browserName === 'chromium') {
        await info.attach('batch-drag-order-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(button(batch, 'Preview layout'))
      await expect(batch.frameLocator('iframe').locator('body')).toContainText(
        /Reminder sample.*Notebook sample.*Reminder sample/s,
      )
      await use(button(batch, 'Insert together'))
      await expect(batch).toBeHidden()
      await expect(root.getByText(/^(Arrive early|Bring a notebook)$/, { exact: true })).toHaveText(
        ['Arrive early', 'Bring a notebook', 'Arrive early'],
      )
      expect(errors).toEqual([])
    })
  })
}

test('SDK reviews a batch after the destination changes and preserves each inserted block’s anchor', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const root = frame.locator('[data-sigil-id="agenda"]')
  const before = await children(root)
  await button(page, 'Add in batch').press('Enter')
  const dialog = page.locator('dialog.sigil-block-batch-dialog')
  const search = dialog.getByRole('searchbox', { name: 'Search blocks to add' })
  const review = button(dialog, 'Review block order')
  const insert = button(dialog, 'Insert together')
  const preview = button(dialog, 'Preview layout')
  const returnToOrder = button(dialog, 'Back to block order')
  const position = dialog.getByRole('combobox', { name: 'Insertion position' })
  const previewFrame = dialog.locator('iframe')
  const previewContent = dialog.frameLocator('iframe').locator('body')
  const pagePreview = button(dialog, 'Preview in page')
  const incoming = previewContent.locator('[data-sigil-incoming-block]')
  await expect(search).toBeFocused()
  await expect(review).toBeDisabled()
  await search.fill('Note')
  await dialog.getByRole('checkbox', { name: 'Note', exact: true }).press('Space')
  await search.fill('Reminder')
  await dialog.getByRole('checkbox', { name: 'Reminder', exact: true }).press('Space')
  await expect(dialog.getByRole('status')).toHaveText('2 selected')
  await review.press('Enter')
  const selectInserted = dialog.getByRole('checkbox', { name: 'Select all inserted blocks' })
  await expect(selectInserted).not.toBeChecked()
  await selectInserted.press('Space')
  await button(dialog, 'Move Reminder up').press('Enter')
  const ordered = dialog.getByRole('listitem')
  await expect(ordered.first()).toContainText('Reminder')
  expect(await children(root)).toEqual(before)
  await expect(position).toHaveValue('last')
  await position.selectOption('first')
  await expect(dialog.getByText('Before Workshop agenda')).toBeVisible()
  await position.selectOption('last')
  await button(dialog, 'Edit selection').press('Enter')
  await expect(search).toHaveValue('Reminder')
  await expect(dialog.getByRole('checkbox', { name: 'Reminder', exact: true })).toBeChecked()
  await review.press('Enter')
  await preview.press('Enter')
  await button(dialog, 'Tablet').press('Enter')
  await expect(previewFrame).toHaveCSS('width', '768px')
  await pagePreview.press('Enter')
  await expect(pagePreview).toHaveAttribute('aria-pressed', 'true')
  await expect(previewFrame).toHaveAttribute('title', 'Page layout preview')
  await expect(incoming).toHaveText([/Reminder sample/, /Notebook sample/])
  await expect(incoming.first()).toHaveCSS('outline-style', 'solid')
  const beforeInsert = button(dialog, 'Before insertion')
  const afterInsert = button(dialog, 'After insertion')
  await beforeInsert.press('Enter')
  await expect(beforeInsert).toHaveAttribute('aria-pressed', 'true')
  await expect(incoming).toHaveCount(0)
  await expect(previewFrame).toHaveCSS('width', '768px')
  await position.selectOption('first')
  await expect(previewContent.locator('[data-sigil-preview-focus]')).toHaveText('Workshop agenda')
  await afterInsert.press('Enter')
  await expect(
    previewContent.locator(':scope > * > [data-sigil-incoming-block]:first-child'),
  ).toHaveText(/Reminder sample/)
  await position.selectOption('last')
  await expect(
    previewContent.locator(':scope > * > [data-sigil-incoming-block]:last-child'),
  ).toHaveText(/Notebook sample/)
  expect(await children(root)).toEqual(before)

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert('agenda', { id: 'host-tail', type: 'text', content: 'Live update' })
  })
  await expect(insert).toBeDisabled()
  await expect(dialog.getByRole('alert')).toContainText('The insertion position changed')
  await expect(dialog.getByText('After Live update')).toBeVisible()
  await expect(previewContent.locator(':scope > * > :nth-last-child(3)')).toHaveText('Live update')
  await expect(previewContent).toContainText(/Reminder sample.*Notebook sample/s)
  if (info.project.name === 'chromium')
    await info.attach('sdk-batch-reconfirm-position', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await button(dialog, 'Confirm current position').press('Enter')
  await expect(insert).toBeEnabled()
  await expect(insert).toBeFocused()
  await expect(dialog).toHaveAccessibleName('Preview selected blocks')
  await expect(previewFrame).toHaveCSS('width', '768px')
  await beforeInsert.press('Enter')
  await returnToOrder.press('Enter')
  await expect(ordered.first()).toContainText('Reminder')
  await expect(dialog.getByText(/After.*Live update/)).toBeVisible()
  if (info.project.name === 'chromium')
    await info.attach('sdk-batch-block-review', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await preview.press('Enter')
  await expect(dialog).toHaveAccessibleName('Preview selected blocks')
  await expect(pagePreview).toHaveAttribute('aria-pressed', 'true')
  await expect(beforeInsert).toHaveAttribute('aria-pressed', 'true')
  await expect(incoming).toHaveCount(0)
  await afterInsert.press('Enter')
  await expect(previewFrame).toHaveAttribute('sandbox', 'allow-same-origin')
  await button(dialog, 'Desktop').press('Enter')
  await expect(previewFrame).toHaveCSS('width', '960px')
  await expect(previewContent).toContainText(/Reminder sample.*Notebook sample/s)
  await expect(
    previewContent.getByText('Notebook sample', { exact: true }).locator('..'),
  ).toHaveCSS('padding-top', '24px')
  await button(dialog, 'Tablet').press('Enter')
  await expect(previewFrame).toHaveCSS('width', '768px')
  await button(dialog, 'Mobile').press('Enter')
  await expect(previewFrame).toHaveCSS('width', '375px')
  await expect(
    previewContent.getByText('Notebook sample', { exact: true }).locator('..'),
  ).toHaveCSS('padding-top', '8px')
  expect(await children(root)).toEqual([...before, 'host-tail'])
  if (info.project.name === 'chromium')
    await info.attach('sdk-batch-block-layout-preview', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await returnToOrder.press('Enter')
  await expect(preview).toBeFocused()
  await expect(previewFrame).toHaveCount(0)
  await button(dialog, 'Move Note up').press('Enter')
  await preview.press('Enter')
  await expect(previewContent).toContainText(/Notebook sample.*Reminder sample/s)
  await expect(incoming).toHaveText([/Notebook sample/, /Reminder sample/])
  await expect(button(dialog, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveAccessibleName('Review block order')
  await button(dialog, 'Move Reminder up').press('Enter')
  const duplicateReminder = button(dialog, 'Add another Reminder')
  await duplicateReminder.press('Enter')
  await expect(button(dialog, 'Add another Reminder (copy 2 of 2)')).toBeFocused()
  await button(dialog, 'Deselect Reminder (copy 2 of 2)').press('Enter')
  await expect(dialog.getByRole('status')).toHaveText('2 selected')
  await duplicateReminder.press('Enter')
  await button(dialog, 'Edit selection').press('Enter')
  const reminderCopies = dialog.getByRole('checkbox', { name: /Reminder.*2 copies selected/ })
  await expect(reminderCopies).toBeChecked()
  await reminderCopies.press('Space')
  await expect(dialog.getByRole('status')).toHaveText('1 selected')
  await dialog.getByRole('checkbox', { name: 'Reminder', exact: true }).press('Space')
  await review.press('Enter')
  await button(dialog, 'Move Reminder up').press('Enter')
  await duplicateReminder.press('Enter')
  await button(dialog, 'Move Note up').press('Enter')
  await expect(ordered).toHaveText([/Reminder.*copy 1 of 2/, /Note/, /Reminder.*copy 2 of 2/])
  if (info.project.name === 'chromium')
    await info.attach('sdk-batch-repeat-blocks', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await preview.press('Enter')
  await expect(previewContent).toContainText(/Reminder sample.*Notebook sample.*Reminder sample/s)
  await expect(incoming).toHaveText([/Reminder sample/, /Notebook sample/, /Reminder sample/])
  await expect(selectInserted).toBeChecked()
  await insert.press('Enter')
  await expect(dialog).toBeHidden()
  const reminders = root.getByText('Arrive early', { exact: true }).locator('..')
  const note = root.getByText('Bring a notebook', { exact: true }).locator('..')
  await expect(reminders).toHaveCount(2)
  await expect(reminders.first()).toHaveAttribute('data-sigil-selected', '1')
  await expect(
    root.locator(':scope > :is([data-sigil-selected], [data-sigil-batch-selected])'),
  ).toHaveCount(3)
  await expect(note).toHaveAttribute('data-sigil-batch-selected', '1')
  const canvasSelection = page.getByRole('group', { name: 'Canvas selection', exact: true })
  await expect(canvasSelection.getByRole('status')).toHaveText('3 layers selected')
  await expect(button(canvasSelection, 'Layer actions')).toBeFocused()
  const nodeIds = [
    await reminders.first().getAttribute('data-sigil-id'),
    await note.getAttribute('data-sigil-id'),
    await reminders.last().getAttribute('data-sigil-id'),
  ]
  expect(new Set(nodeIds).size).toBe(3)
  expect(await children(root)).toEqual([...before, 'host-tail', ...nodeIds])
  await expect(reminders.first().getByRole('link', { name: 'Back to note' })).toHaveAttribute(
    'href',
    '#batch-note-anchor',
  )
  await expect(note.getByRole('link', { name: 'Back to note' })).toHaveAttribute(
    'href',
    '#batch-note-anchor-copy',
  )
  await expect(note.locator('[id="batch-note-anchor-copy"]')).toHaveText('Bring a notebook')
  await expect(reminders.last().getByRole('link', { name: 'Back to note' })).toHaveAttribute(
    'href',
    '#batch-note-anchor-copy-2',
  )
  await expect(reminders.last().locator('[id="batch-note-anchor-copy-2"]')).toHaveText(
    'Arrive early',
  )
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(note).toHaveCount(0)
  await expect(canvasSelection).toBeHidden()
  expect(await children(root)).toEqual([...before, 'host-tail'])

  await button(page, 'Add in batch').press('Enter')
  await dialog.getByRole('checkbox', { name: 'Note', exact: true }).press('Space')
  await dialog.getByRole('checkbox', { name: 'Protected block', exact: true }).press('Space')
  await review.press('Enter')
  await expect(selectInserted).not.toBeChecked()
  await selectInserted.press('Space')
  await insert.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText(
    'These blocks cannot be selected together here.',
  )
  expect(await children(root)).toEqual([...before, 'host-tail'])
  await selectInserted.press('Space')
  await insert.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(root.getByText('Protected content', { exact: true })).toBeVisible()
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  await expect(canvasSelection).toBeHidden()
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(note).toHaveCount(0)

  await button(page, 'Add in batch').press('Enter')
  await dialog.getByRole('checkbox', { name: 'Note', exact: true }).press('Space')
  await dialog.getByRole('checkbox', { name: 'Unavailable block', exact: true }).press('Space')
  await review.press('Enter')
  await preview.press('Enter')
  await expect(previewContent).toContainText(
    /Notebook sample.*Preview unavailable for Unavailable block/s,
  )
  await insert.press('Enter')
  await expect(dialog.getByRole('alert')).toHaveText(
    'Could not insert the blocks. Review the selection and position.',
  )
  expect(await children(root)).toEqual([...before, 'host-tail'])
  const sandboxDenial =
    "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
  expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
})

async function children(node: Locator) {
  return node
    .locator(':scope > [data-sigil-id]')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-sigil-id')!))
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px text preview' : 'Desktop text preview', () => {
    test.use({
      viewport: touch ? { width: 320, height: 680 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('previews pasted Markdown before staging and preserves the source', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const dialog = page.locator('dialog.sigil-block-batch-dialog')
      const field = dialog.getByRole('textbox', { name: 'Text to add' })
      const markdown = dialog.getByRole('checkbox', { name: 'Recognize Markdown formatting' })
      const preview = dialog.frameLocator('iframe')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const source =
        '## Arrival checklist\n\n7. Check in\n8. Pick up the kit\n\nRead the [guide](/guide) and bring **your ticket**.\n\n<i>Raw stays text</i>'

      await use(button(page, 'Add in batch'))
      await use(button(dialog, 'Paste text'))
      await field.fill(source)
      const show = button(dialog, 'Preview text')
      if (touch) {
        await markdown.locator('..').tap()
        await field.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(3, 10))
        await expect(show).toBeEnabled()
        await use(show)
        await expect(field).toBeHidden()
      } else {
        await use(show)
        await expect(preview.getByText('## Arrival checklist', { exact: true })).toBeVisible()
        await expect(field).toBeVisible()
        await markdown.press('Space')
      }
      await expect(
        preview.getByRole('heading', { name: 'Arrival checklist', level: 2 }),
      ).toBeVisible()
      await expect(preview.locator('ol')).toHaveAttribute('start', '7')
      await expect(preview.getByRole('listitem')).toHaveText(['Check in', 'Pick up the kit'])
      await expect(preview.getByRole('link', { name: 'guide' })).toHaveAttribute(
        'aria-disabled',
        'true',
      )
      await expect(preview.getByRole('link', { name: 'guide' })).not.toHaveAttribute('href', /.+/)
      await expect(preview.getByText('<i>Raw stays text</i>', { exact: true })).toBeVisible()
      await expect(preview.locator('i')).toHaveCount(0)
      await expect(canvas.getByRole('heading', { name: 'Arrival checklist' })).toHaveCount(0)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(touch ? 'paste-preview-320.png' : 'paste-preview-desktop.png'),
          animations: 'disabled',
        })
      }

      await use(button(dialog, 'Tablet'))
      await expect(button(dialog, 'Tablet')).toHaveAttribute('aria-pressed', 'true')
      if (touch) {
        await use(button(dialog, 'Back to text'))
        await expect(field).toBeFocused()
        await expect(field).toHaveValue(source)
        expect(
          await field.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]),
        ).toEqual([3, 10])
      }
      await field.fill(source.replace('Arrival checklist', 'Updated checklist'))
      if (touch) await use(show)
      await expect(preview.getByRole('heading', { name: 'Updated checklist' })).toBeVisible()
      await expect(button(dialog, 'Tablet')).toHaveAttribute('aria-pressed', 'true')
      if (touch) {
        await page.keyboard.press('Escape')
        await expect(field).toBeFocused()
        await expect(field).toHaveValue(source.replace('Arrival checklist', 'Updated checklist'))
        await use(show)
      }
      await use(button(dialog, 'Add to batch'))
      await expect(dialog).toHaveAccessibleName('Review block order')
      await expect(dialog.locator('iframe')).toHaveCount(0)
      await expect(canvas.getByRole('heading', { name: 'Updated checklist' })).toHaveCount(0)
      await use(button(dialog, 'Insert together'))
      await expect(canvas.getByRole('heading', { name: 'Updated checklist' })).toBeVisible()
      await expect(canvas.getByRole('link', { name: 'guide' })).toHaveAttribute('href', '/guide')

      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px spreadsheet paste' : 'Desktop spreadsheet paste', () => {
    test.use({
      viewport: touch ? { width: 320, height: 680 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('pastes a spreadsheet onto an empty page and resumes the source format', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        '/fixtures/viewport-sdk.html?sections&batch-blocks&workspace-session=spreadsheet-paste',
      )
      const blank = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: [] })
          engine.select(engine.getTree().id)
        })
      await blank()
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const dialog = page.locator('dialog.sigil-block-batch-dialog')
      const field = dialog.getByRole('textbox', { name: 'Spreadsheet data' })
      const format = dialog.getByRole('combobox', { name: 'Paste format' })
      const headings = dialog.getByRole('checkbox', { name: 'Use first row as column headings' })
      const preview = dialog.frameLocator('iframe').getByRole('table')
      const table = page.frameLocator('.sigil-canvas-iframe').getByRole('table')
      const apply = button(dialog, 'Add to batch')
      const badSource = 'Session\tRoom\tNotes\nTour A\tHall\t"Line 1\nLine 2"\nTour B\tStudio'
      const goodSource = badSource + '\t'
      await use(button(page, 'Add in batch'))
      await use(button(dialog, 'Paste text'))
      const clipboardAccepted = await dialog
        .getByRole('textbox', { name: 'Text to add' })
        .evaluate((control: HTMLTextAreaElement, value) => {
          const clipboardData = new DataTransfer()
          clipboardData.setData('text/plain', value)
          if (
            !control.dispatchEvent(
              new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }),
            )
          )
            return false
          control.value = value
          control.dispatchEvent(
            new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }),
          )
          return true
        }, goodSource)
      expect(clipboardAccepted).toBe(true)
      await expect(format).toHaveValue('tsv')
      await expect(dialog.getByText('Detected TSV spreadsheet data.')).toBeVisible()
      await expect(headings).toBeChecked()
      await field.fill(badSource)
      await expect(field).toHaveAttribute('aria-invalid', 'true')
      await expect(field).toHaveAccessibleDescription(
        'Line 4 has 2 columns. The header row has 3. Check the separators.',
      )
      await expect(apply).toBeDisabled()
      await use(button(dialog, 'Go to line'))
      await expect(field).toBeFocused()
      expect(
        await field.evaluate((el: HTMLTextAreaElement) =>
          el.value.slice(el.selectionStart, el.selectionEnd),
        ),
      ).toBe('Tour B\tStudio')
      await headings.uncheck()
      await expect(field).toHaveAccessibleDescription(
        'Line 4 has 2 columns. The first line has 3. Check the separators.',
      )
      await headings.check()
      await field.fill(goodSource)
      await expect(field).not.toHaveAttribute('aria-invalid')
      await expect(dialog.getByRole('status')).toHaveText('Table (columns: 3, rows: 2)')
      await use(button(dialog, 'Preview draft'))
      await expect(preview.getByRole('columnheader')).toHaveText(['Session', 'Room', 'Notes'])
      await expect(preview.getByRole('cell', { name: 'Line 1 Line 2' })).toHaveCSS(
        'white-space',
        'pre-wrap',
      )
      await expect(preview.getByRole('cell').last()).toHaveText('')
      await expect(table).toHaveCount(0)
      if (touch) await use(button(dialog, 'Back to text'))
      await headings.uncheck()
      if (touch) await use(button(dialog, 'Preview draft'))
      await expect(preview.getByRole('columnheader')).toHaveText([
        'Column 1',
        'Column 2',
        'Column 3',
      ])
      await expect(preview.getByRole('cell', { name: 'Session', exact: true })).toBeVisible()
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('spreadsheet-table-preview.png'),
          animations: 'disabled',
        })
      await use(button(dialog, 'Back to selection'))
      await expect(dialog.locator('iframe')).toHaveCount(0)
      await use(button(dialog, 'Paste text'))
      await expect(field).toHaveValue(goodSource)
      await use(apply)
      await expect(dialog).toHaveAccessibleName('Review block order')
      await use(button(dialog, 'Keep for later'))
      await page.reload()
      await blank()
      await use(button(page, 'Continue batch (1)'))
      await use(button(dialog, 'Edit table Column 1 / Column 2 / Column 3'))
      await expect(format).toHaveValue('tsv')
      await expect(field).toHaveValue(goodSource)
      await expect(headings).not.toBeChecked()
      await format.selectOption('csv')
      await headings.check()
      const csv = 'Session,Room,Notes\n"Tour A, east",Hall,<em>Meet at 8</em>\nTour B,Studio,'
      await field.fill(csv)
      await use(button(dialog, 'Apply table'))
      await use(button(dialog, 'Preview layout'))
      await expect(preview.getByRole('cell', { name: 'Tour A, east' })).toBeVisible()
      await expect(preview.getByRole('cell', { name: '<em>Meet at 8</em>' })).toBeVisible()
      await expect(preview.locator('em')).toHaveCount(0)
      await use(button(dialog, 'Insert together'))
      await expect(table.getByRole('columnheader')).toHaveText(['Session', 'Room', 'Notes'])
      await expect(table.getByRole('cell').last()).toHaveText('')
      await use(button(page, 'Edit data table'))
      const editor = page.locator('[data-data-table-dialog]')
      await expect(editor.getByRole('textbox', { name: 'Row 1, column 3, Notes' })).toHaveValue(
        '<em>Meet at 8</em>',
      )
      await use(button(editor, 'Cancel'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(table).toHaveCount(0)
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px Markdown table' : 'Desktop Markdown table', () => {
    test.use({
      viewport: touch ? { width: 320, height: 640 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('resumes and edits an imported Markdown table before and after insertion', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        '/fixtures/viewport-sdk.html?sections&batch-blocks&workspace-session=table-import',
      )
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const dialog = page.locator('dialog.sigil-block-batch-dialog')
      const source = '| **Time** | Place |\n| ---: | :--- |\n| 09:00 | Hall A \\| B |'
      const edit = button(dialog, 'Edit table Time / Place')
      const textarea = dialog.getByRole('textbox', { name: 'Markdown table' })
      const draftTable = dialog.frameLocator('iframe').getByRole('table')
      const table = page.frameLocator('.sigil-canvas-iframe').getByRole('table')
      const editedSource = source.replace('09:00', '10:00') + '\n| 11:00 | Studio |'
      await use(button(page, 'Add in batch'))
      await use(button(dialog, 'Paste text'))
      await dialog.getByRole('textbox', { name: 'Text to add' }).fill('## Schedule\n\n' + source)
      const markdown = dialog.getByRole('checkbox', { name: 'Recognize Markdown formatting' })
      if (touch) await markdown.locator('..').tap()
      else await markdown.press('Space')
      await expect(dialog.getByRole('status')).toHaveText('Blocks to add: 2 (tables: 1)')
      await use(button(dialog, 'Add to batch'))
      await expect(dialog.getByText('Table (columns: 2, rows: 1)', { exact: true })).toBeVisible()
      await use(button(dialog, 'Keep for later'))
      await page.reload()
      await use(button(page, 'Continue batch (2)'))
      await use(edit)
      await expect(textarea).toBeFocused()
      await expect(textarea).toHaveValue(source)
      await use(button(dialog, 'Preview draft'))
      await expect(draftTable.getByRole('columnheader')).toHaveText(['Time', 'Place'])
      await expect(draftTable.getByRole('cell').last()).toHaveText('Hall A | B')
      await expect(draftTable.getByRole('cell').first()).toHaveCSS('text-align', 'right')
      await textarea.fill(source.replace('Hall A \\| B', 'Hall A | B'))
      await expect(textarea).toHaveAttribute('aria-invalid', 'true')
      await expect(button(dialog, 'Apply table')).toBeDisabled()
      await expect(draftTable).toHaveCount(0)
      await textarea.fill(editedSource)
      await expect(draftTable.getByRole('row')).toHaveCount(3)
      await expect(table).toHaveCount(0)
      if (info.project.name === 'chromium') {
        const path = info.outputPath('markdown-table-draft.png')
        await page.screenshot({ path, animations: 'disabled' })
        await info.attach('Markdown table draft', { path, contentType: 'image/png' })
      }
      await use(button(dialog, 'Apply table'))
      await expect(edit).toBeFocused()
      await use(button(dialog, 'Preview layout'))
      await expect(draftTable.getByRole('cell').last()).toHaveText('Studio')
      await use(button(dialog, 'Insert together'))
      await expect(table.getByRole('columnheader')).toHaveText(['Time', 'Place'])
      const place = table.getByRole('cell', { name: 'Studio' })
      await place.scrollIntoViewIfNeeded()
      const { x, y, width, height } = (await place.boundingBox())!
      if (touch) await page.touchscreen.tap(x + width / 2, y + height / 2)
      else await page.mouse.click(x + width / 2, y + height / 2)
      await use(button(page, 'Edit data table'))
      const tableDialog = page.locator('[data-data-table-dialog]')
      await tableDialog.getByRole('textbox', { name: 'Row 2, column 2, Place' }).fill('Workshop')
      await use(button(tableDialog, 'Apply table'))
      await expect(place).toHaveCount(0)
      await expect(table.getByRole('cell', { name: 'Workshop' })).toBeVisible()
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(place).toBeVisible()
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px pasted text' : 'Desktop pasted text', () => {
    test.use({
      viewport: touch ? { width: 320, height: 640 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('pastes, edits and formats a batch of text before inserting', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
      const root = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="agenda"]')
      const before = await children(root)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page, 'Add in batch'))
      const dialog = page.locator('dialog.sigil-block-batch-dialog')
      const search = dialog.getByRole('searchbox', { name: 'Search blocks to add' })
      await search.fill('Note')
      const note = dialog.getByRole('checkbox', { name: 'Note', exact: true })
      if (touch) await note.tap()
      else await note.press('Space')
      const paste = button(dialog, 'Paste text')
      await use(paste)
      const field = dialog.getByRole('textbox', { name: 'Text to add' })
      await expect(field).toBeFocused()
      await expect(button(dialog, 'Add to batch')).toBeDisabled()
      const literal = 'Meet <strong>in the lobby</strong>.\nUse the side entrance.'
      const draft =
        '## Morning workshop\n\n' +
        literal +
        '\n\n### Materials\nBring **paper** and [a kit](/kit).\n- **Pencil**\n• Ink\n\n7) Check in\n1. Pick up the kit'
      await field.fill(draft)
      await expect(dialog.getByRole('status')).toHaveText('4 text blocks to add')
      const recognize = dialog.getByRole('checkbox', {
        name: 'Recognize Markdown formatting',
      })
      if (touch) await recognize.locator('..').tap()
      else await recognize.press('Space')
      await expect(dialog.getByRole('status')).toHaveText('6 text blocks to add')
      if (touch) await use(button(dialog, 'Back to selection'))
      else await field.press('Escape')
      await expect(paste).toBeFocused()
      await expect(search).toHaveValue('Note')
      await expect(note).toBeChecked()
      await use(paste)
      await expect(field).toHaveValue(draft)
      await expect(recognize).toBeChecked()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'paste-block-text-320' : 'paste-block-text-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(button(dialog, 'Add to batch'))
      await expect(dialog).toHaveAccessibleName('Review block order')
      await expect(dialog.getByRole('listitem')).toHaveCount(7)
      await expect(dialog.getByText('Bulleted list (2)', { exact: true })).toBeVisible()
      await expect(dialog.getByText('Numbered list (2)', { exact: true })).toBeVisible()
      await use(button(dialog, 'Move Morning workshop up'))
      const position = dialog.getByRole('combobox', { name: 'Insertion position' })
      await position.selectOption('first')

      const editHeading = button(dialog, 'Edit text Morning workshop')
      const content = dialog.getByRole('textbox', { name: 'Text content' })
      const textFormat = dialog.getByRole('combobox', { name: 'Text format' })
      const startingNumber = dialog.getByRole('spinbutton', { name: 'Start at' })
      const applyText = button(dialog, 'Apply text')
      await use(editHeading)
      await expect(content).toBeFocused()
      await expect(content).toHaveValue('Morning workshop')
      await expect(textFormat).toHaveValue('h2')
      await textFormat.selectOption('p')
      await content.fill('Draft heading to discard')
      if (touch) await use(button(dialog, 'Cancel edit'))
      else await content.press('Escape')
      await expect(editHeading).toBeFocused()
      await use(editHeading)
      await expect(content).toHaveValue('Morning workshop')
      await expect(textFormat).toHaveValue('h2')
      await content.fill(' ')
      await expect(applyText).toBeDisabled()
      await content.fill('Early workshop')
      await use(applyText)
      await expect(button(dialog, 'Edit text Early workshop')).toBeFocused()
      await expect(dialog.getByRole('listitem').first()).toContainText('Early workshop')
      await use(button(dialog, 'Undo order change'))
      await expect(dialog.getByRole('listitem').nth(1)).toContainText('Early workshop')
      await use(button(dialog, 'Redo order change'))
      await expect(dialog.getByRole('listitem').first()).toContainText('Early workshop')
      await expect(position).toHaveValue('first')

      await use(button(dialog, 'Add another Early workshop'))
      await use(button(dialog, 'Edit text Early workshop (copy 2 of 2)'))
      await content.fill('Afternoon workshop')
      await use(applyText)
      await use(button(dialog, 'Undo adding a block'))
      await expect(dialog.getByRole('listitem')).toHaveCount(7)
      await expect(button(dialog, 'Edit text Afternoon workshop')).toHaveCount(0)
      await use(button(dialog, 'Redo adding a block'))
      await expect(dialog.getByRole('listitem').nth(1)).toContainText('Afternoon workshop')
      await use(button(dialog, 'Undo adding a block'))

      const paragraphDraft = literal.replace('side entrance', 'south entrance')
      await use(button(dialog, 'Edit text ' + literal.replace('\n', ' ')))
      await expect(content).toHaveValue(literal)
      await content.fill(paragraphDraft)
      await use(applyText)

      await use(button(dialog, 'Edit text Bring paper and a kit.'))
      await expect(content).toHaveValue('Bring **paper** and [a kit](/kit).')
      const inlineFormatting = dialog.getByRole('checkbox', {
        name: 'Recognize Markdown inline formatting',
      })
      await expect(inlineFormatting).toBeChecked()
      await expect(textFormat).toHaveValue('p')
      await textFormat.selectOption('h4')
      await content.fill('Bring **paper** and [a kit](/kit). Use `A4` or *A3*.')
      await use(applyText)

      await use(button(dialog, 'Add another Pencil'))
      await use(button(dialog, 'Edit text Pencil (copy 2 of 2)'))
      const listItems = dialog.getByRole('textbox', { name: 'List items (one per line)' })
      await expect(listItems).toHaveValue('**Pencil**\nInk')
      await listItems.fill('Graphite\nInk')
      await expect(textFormat).toHaveValue('ul')
      await textFormat.selectOption('ol')
      await expect(startingNumber).toHaveValue('1')
      await startingNumber.fill('3')
      await use(applyText)
      await expect(button(dialog, 'Edit text Graphite')).toBeFocused()
      await expect(button(dialog, 'Edit text Pencil')).toBeVisible()
      await use(button(dialog, 'Edit text Check in'))
      await expect(listItems).toHaveValue('Check in\nPick up the kit')
      await expect(inlineFormatting).toBeChecked()
      await expect(startingNumber).toHaveValue('7')
      await use(button(dialog, 'Preview draft'))
      const draftPreview = dialog.frameLocator('iframe')
      await expect(draftPreview.locator('ol')).toHaveAttribute('start', '7')
      await startingNumber.fill('0.25')
      await expect(startingNumber).toHaveAttribute('aria-invalid', 'true')
      await expect(applyText).toBeDisabled()
      await expect(dialog.getByText('Enter valid text to preview the draft.')).toBeVisible()
      await expect(dialog.locator('iframe')).toHaveCount(0)
      await startingNumber.fill('10')
      await textFormat.selectOption('ul')
      await expect(startingNumber).toBeHidden()
      await expect(draftPreview.locator('ul').getByRole('listitem')).toHaveCount(2)
      await textFormat.selectOption('ol')
      await expect(startingNumber).toHaveValue('10')
      await expect(applyText).toBeEnabled()
      await listItems.fill('Check in\n\nPick up the kit\nGet a badge')
      await expect(draftPreview.locator('ol')).toHaveAttribute('start', '10')
      await expect(draftPreview.getByRole('listitem').last()).toHaveText('Get a badge')
      await expect(listItems).toBeFocused()
      expect(await children(root)).toEqual(before)
      if (touch) {
        await expect(applyText).toBeInViewport({ ratio: 1 })
        const fields = (await dialog.locator('.sigil-block-batch-text').boundingBox())!
        const devices = (await dialog.getByRole('group', { name: 'Preview device' }).boundingBox())!
        expect(fields.y + fields.height).toBeLessThanOrEqual(devices.y)
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'edit-pasted-list-320' : 'edit-pasted-list-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(applyText)
      await expect(dialog.getByText('Numbered list (3)', { exact: true })).toBeVisible()
      await expect(dialog.getByRole('listitem')).toHaveCount(8)
      expect(await children(root)).toEqual(before)

      await use(button(dialog, 'Keep for later'))
      await expect(dialog).toBeHidden()
      const resume = button(page, 'Continue batch (8)')
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'batch-resume-320' : 'batch-resume-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(resume)
      await expect(dialog).toHaveAccessibleName('Review block order')
      await expect(dialog.getByRole('listitem')).toHaveCount(8)
      await expect(position).toHaveValue('first')
      await use(button(dialog, 'Edit text Graphite'))
      await expect(listItems).toHaveValue('Graphite\nInk')
      await expect(textFormat).toHaveValue('ol')
      await expect(startingNumber).toHaveValue('3')
      await expect(inlineFormatting).toBeChecked()
      await expect(applyText).toBeEnabled()
      await use(applyText)

      await use(button(dialog, 'Preview layout'))
      const preview = dialog.frameLocator('iframe')
      await expect(preview.getByRole('heading', { name: 'Early workshop', level: 2 })).toBeVisible()
      await expect(preview.getByRole('heading', { name: 'Materials', level: 3 })).toBeVisible()
      const previewCopy = preview.getByRole('heading', {
        name: 'Bring paper and a kit. Use A4 or A3.',
        level: 4,
      })
      await expect(previewCopy.locator('strong')).toHaveText('paper')
      await expect(previewCopy.locator('a')).toHaveText('a kit')
      await expect(previewCopy.locator('code')).toHaveText('A4')
      await expect(previewCopy.locator('em')).toHaveText('A3')
      if (info.project.name === 'chromium') {
        await previewCopy.scrollIntoViewIfNeeded()
        await info.attach(touch ? 'markdown-preview-320' : 'markdown-preview-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      const previewNumbered = preview.locator('ol').filter({ hasText: 'Check in' })
      await expect(previewNumbered).toHaveAttribute('start', '10')
      await expect(previewNumbered.locator(':scope > li')).toHaveText([
        'Check in',
        'Pick up the kit',
        'Get a badge',
      ])
      await expect(
        preview.locator('ul').filter({ hasText: 'Pencil' }).locator(':scope > li'),
      ).toHaveText(['Pencil', 'Ink'])
      const graphite = preview.locator('ol').filter({ hasText: 'Graphite' })
      await expect(graphite).toHaveAttribute('start', '3')
      await expect(graphite.locator(':scope > li')).toHaveText(['Graphite', 'Ink'])
      const chooser = dialog.getByRole('combobox', { name: 'Preview block', exact: true })
      const editBlock = button(dialog, 'Edit this block')
      if (touch) {
        const settings = button(dialog, 'Insertion settings')
        await expect(position).toBeHidden()
        await use(settings)
        await expect(position).toHaveValue('first')
        await expect(button(dialog, 'Choose insertion target')).toBeVisible()
        await use(settings)
        await expect(position).toBeHidden()
      }
      await chooser.selectOption({ label: '2. Note' })
      await expect(editBlock).toBeDisabled()
      await expect(chooser).toHaveAccessibleDescription('This block is preview only.')
      const checkedIn = chooser.locator('option').filter({ hasText: 'Check in' })
      const index = (await checkedIn.getAttribute('value'))!
      await chooser.selectOption(index)
      await expect(previewNumbered).toHaveAttribute('data-sigil-batch-preview-current', '')
      await expect(previewNumbered).toBeInViewport()
      await use(editBlock)
      await expect(startingNumber).toHaveValue('10')
      await startingNumber.fill('12')
      await expect(previewNumbered).toHaveAttribute('start', '12')
      await use(button(dialog, 'Cancel edit'))
      await expect(editBlock).toBeFocused()
      await expect(chooser).toHaveValue(index)
      await expect(previewNumbered).toHaveAttribute('start', '10')
      await chooser.selectOption('0')
      if (touch) {
        await expect(button(dialog, 'Back to block order')).toBeInViewport({ ratio: 1 })
        await expect(button(dialog, 'Insert together')).toBeInViewport({ ratio: 1 })
        await use(button(dialog, 'Preview in page'))
        await expect(preview.locator('[data-sigil-incoming-block]')).toHaveCount(8)
        await expect(
          preview.getByRole('heading', { name: 'Early workshop', level: 2 }),
        ).toBeInViewport()
        await expect(button(dialog, 'Insert together')).toBeInViewport({ ratio: 1 })
      }
      if (info.project.name === 'chromium') {
        await previewNumbered.evaluate((el) => el.scrollIntoView({ block: 'end' }))
        if (touch) {
          for (const name of ['Mobile', 'Preview in page', 'After insertion'])
            await expect(button(dialog, name)).toBeInViewport({ ratio: 1 })
        }
        await info.attach(touch ? 'paste-list-preview-320' : 'paste-list-preview-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      expect(await children(root)).toEqual(before)
      await use(button(dialog, 'Insert together'))
      await expect(dialog).toBeHidden()
      const added = root.locator(':scope > [data-sigil-id]')
      await expect(added.first()).toHaveText('Early workshop')
      await expect(added.nth(1).getByText('Bring a notebook', { exact: true })).toBeVisible()
      await expect(added.nth(1).getByRole('link', { name: 'Back to note' })).toBeVisible()
      const paragraph = root.locator(':scope > p').filter({ hasText: 'Meet <strong>' })
      expect(await paragraph.textContent()).toBe(paragraphDraft)
      await expect(paragraph).toHaveCSS('white-space', 'pre-line')
      await expect(paragraph.locator('strong')).toHaveCount(0)
      await expect(root.locator(':scope > h3').filter({ hasText: 'Materials' })).toBeVisible()
      const bullets = root.locator(':scope > ul').filter({ hasText: 'Pencil' })
      const numbered = root.locator(':scope > ol').filter({ hasText: 'Check in' })
      await expect(bullets.locator(':scope > li')).toHaveText(['Pencil', 'Ink'])
      await expect(bullets.locator('li > strong')).toHaveText('Pencil')
      const importedLink = root.locator(':scope > h4').getByRole('link', { name: 'a kit' })
      await expect(importedLink).toHaveAttribute('href', '/kit')
      await expect(numbered).toHaveAttribute('start', '10')
      await expect(numbered.locator(':scope > li')).toHaveText([
        'Check in',
        'Pick up the kit',
        'Get a badge',
      ])
      const html = await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML(),
      )
      expect(html).toMatch(/<ol[^>]* start="10"[^>]*>\s*<li[^>]*>Check in<\/li>/)
      expect(html).toContain('<a href="/kit">a kit</a>')
      expect(html).toContain('<code>A4</code>')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect.poll(() => children(root)).toEqual(before)

      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.redo(),
      )
      const firstItem = numbered.locator(':scope > li').first()
      await expect(firstItem).toHaveText('Check in')
      await firstItem.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      const bounds = (await firstItem.boundingBox())!
      if (touch) {
        await page.touchscreen.tap(bounds.x + 8, bounds.y + bounds.height / 2)
        await button(page, 'Edit text').tap()
      } else await page.mouse.dblclick(bounds.x + 8, bounds.y + bounds.height / 2)
      await expect(firstItem).toBeFocused()
      if (touch) await button(page, 'Add next item').tap()
      else {
        await page.keyboard.press('ControlOrMeta+a')
        await page.keyboard.press('ArrowRight')
        await page.keyboard.press('Enter')
      }
      await expect(numbered.locator(':scope > li')).toHaveText([
        'Check in',
        '',
        'Pick up the kit',
        'Get a badge',
      ])
      await expect(numbered).toHaveAttribute('start', '10')
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })
  })
}

function workspace(page: Page, touch: boolean) {
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const library = page.locator('.sigil-blocks-panel')
  const position = library.getByRole('combobox', { name: '插入位置' })
  const search = library.getByRole('searchbox', { name: '搜尋區塊' })
  const toolbar = page.getByRole('toolbar', { name: '元件操作' })
  const action = button(toolbar, '在此新增區塊')
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const drawer = button(page, '圖層／設定')
  const settings = page.locator('[data-compact-panel="settings"]')
  async function use(control: Locator) {
    if (touch) await control.tap()
    else await control.press('Enter')
  }
  async function layer(path: string[], name: string) {
    if (touch) {
      if ((await drawer.getAttribute('aria-expanded')) !== 'true') await drawer.tap()
      if (!(await tree.isVisible())) await button(settings, '圖層').tap()
    } else if (!(await tree.isVisible())) await button(page, '頁面結構').press('Enter')
    for (const item of path) {
      const parent = tree.getByRole('treeitem', { name: item, exact: true })
      if ((await parent.getAttribute('aria-expanded')) === 'false') await parent.press('ArrowRight')
    }
    return tree.getByRole('treeitem', { name, exact: true })
  }
  async function select(path: string[], name: string) {
    await use(await layer(path, name))
    if (touch && (await drawer.getAttribute('aria-expanded')) === 'true')
      await button(settings, '關閉面板').tap()
  }
  async function open(expected: Position, allowed: Position[]) {
    if (!(await action.isVisible())) {
      const more = button(toolbar, '更多元件操作')
      if (await more.isVisible()) await use(more)
      const searchActions = toolbar.getByRole('searchbox', { name: '搜尋元件操作' })
      if (!(await action.isVisible()) && (await searchActions.isVisible()))
        await searchActions.fill('在此新增區塊')
    }
    await use(action)
    await expect(position).toBeFocused()
    await expect(position).toHaveValue(expected)
    const options = await position.locator('option').evaluateAll((nodes) =>
      nodes.map((option) => ({
        value: (option as HTMLOptionElement).value,
        label: (option as HTMLOptionElement).label,
      })),
    )
    expect(options).toEqual(allowed.map((value) => ({ value, label: positionNames[value] })))
    if (touch) {
      const bounds = (await position.boundingBox())!
      expect(Math.min(bounds.height, bounds.width)).toBeGreaterThanOrEqual(44)
      await expect
        .poll(() =>
          position.evaluate((el) => {
            const r = el.getBoundingClientRect()
            return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          }),
        )
        .toBe(true)
    }
  }
  return {
    frame,
    library,
    position,
    search,
    action,
    tree,
    settings,
    drawer,
    use,
    layer,
    select,
    open,
  }
}

for (const width of [1440, 375]) {
  const touch = width === 375
  test.describe(width + 'px 指定區塊插入位置', () => {
    test.use({ viewport: { width, height: touch ? 812 : 900 }, hasTouch: touch })

    test('在選取位置預覽並插入素材庫圖片，原容器與頁尾順序保留', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const w = workspace(page, touch)
      await page.goto('/activity/')
      const root = w.frame.locator('[data-sigil-id="activity-root"]')
      const section = w.frame.locator('#event-info')
      const originalRoot = await children(root)
      const originalInfo = await children(section)
      await w.select(['活動頁'], '活動資訊')
      const toolbar = page.getByRole('toolbar', { name: '元件操作' })
      const action = button(toolbar, '在此插入圖片')
      if (!(await action.isVisible())) {
        await w.use(button(toolbar, '更多元件操作'))
        await toolbar.getByRole('searchbox', { name: '搜尋元件操作' }).fill('在此插入圖片')
      }
      await w.use(action)
      const picker = page.getByRole('dialog', { name: '在此插入圖片' })
      const position = picker.getByRole('combobox', { name: '插入位置' })
      await expect(position).toBeFocused()
      await expect(position).toHaveValue('after')
      await expect(position).toHaveAccessibleDescription(/活動資訊/)
      await w.use(button(picker, '查看大圖 工作坊版畫照片'))
      const preview = page.getByRole('dialog')
      const previewPosition = preview.getByRole('combobox', { name: '插入位置' })
      await expect(previewPosition).toHaveValue('after')
      await previewPosition.selectOption('first')
      expect(await children(section)).toEqual(originalInfo)
      if (info.project.name === 'chromium' && touch)
        await info.attach('studio-insert-image-at-container-start', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await w.use(button(preview, '使用這張圖片'))
      await expect(preview).toBeHidden()
      const image = section.locator(':scope > img:first-child')
      await expect(image).toHaveAttribute('data-sigil-selected', '1')
      await expect(image).toHaveJSProperty('naturalWidth', 1200)
      expect(await children(section)).toEqual([
        await image.getAttribute('data-sigil-id'),
        ...originalInfo,
      ])
      expect(await children(root)).toEqual(originalRoot)
      if (!(await button(page, '復原').isVisible())) await w.use(button(page, '更多工具'))
      await w.use(button(page, '復原'))
      expect(await children(section)).toEqual(originalInfo)
      expect(errors).toEqual([])
    })

    test('連續插入兩種區塊，保留搜尋與順序，完成後可逐筆復原及重開', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 720 })
      const w = workspace(page, touch)
      await page.goto('/activity/')
      const root = w.frame.locator('[data-sigil-id="activity-root"]')
      const section = w.frame.locator('#event-info')
      const originalRoot = await children(root)
      const originalInfo = await children(section)
      await w.select(['活動頁'], '活動資訊')
      await w.open('after', positions)
      const repeat = w.library.getByRole('checkbox', { name: '插入後繼續新增' })
      await expect(repeat).not.toBeChecked()
      if (touch) await repeat.locator('..').tap()
      else await repeat.press('Space')
      await expect(repeat).toBeChecked()
      await w.search.fill('折疊式 FAQ')
      const previewTrigger = button(w.library, '預覽 折疊式 FAQ')
      await w.use(previewTrigger)
      const preview = page.getByRole('dialog', { name: '區塊預覽' })
      await preview.getByRole('combobox', { name: '插入位置' }).selectOption('first')
      await w.use(button(preview, '插入並繼續新增'))
      await expect(preview).toBeHidden()
      await expect(previewTrigger).toBeFocused()
      await expect(w.search).toHaveValue('折疊式 FAQ')
      await expect(w.position).toHaveValue('after')
      await expect(
        w.library.getByRole('status').filter({ hasText: '插入於「折疊式 FAQ」之後' }),
      ).toBeVisible()
      const faq = section.locator(':scope > [data-faq-accordion]')
      await expect(faq).toHaveAttribute('data-sigil-selected', '1')
      const faqId = (await faq.getAttribute('data-sigil-id'))!
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'repeat-blocks-320' : 'repeat-blocks-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      await w.search.fill('活動流程')
      await w.use(button(w.library, '插入 活動流程'))
      const agenda = section.getByRole('heading', { name: '活動流程', exact: true }).locator('..')
      await expect(agenda).toHaveAttribute('data-sigil-selected', '1')
      const agendaId = (await agenda.getAttribute('data-sigil-id'))!
      const final = [faqId, agendaId, ...originalInfo]
      expect(await children(section)).toEqual(final)
      expect(await children(root)).toEqual(originalRoot)
      const done = button(w.library, '完成新增')
      await w.use(done)
      await expect(w.position).toBeHidden()

      async function tool(name: string) {
        if (!(await button(page, name).isVisible())) await w.use(button(page, '更多工具'))
        await w.use(button(page, name))
      }
      await tool('復原')
      expect(await children(section)).toEqual([faqId, ...originalInfo])
      await tool('復原')
      expect(await children(section)).toEqual(originalInfo)
      await tool('重做')
      await tool('重做')
      await tool('存檔')
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      expect(await children(section)).toEqual(final)
      expect(await children(root)).toEqual(originalRoot)
    })

    test('預覽並將 FAQ 插入活動資訊內，復原重做及重開後保留階層', async ({ page }, info) => {
      const w = workspace(page, touch)
      await page.goto('/activity/')
      const root = w.frame.locator('[data-sigil-id="activity-root"]')
      const section = w.frame.locator('#event-info')
      const originalRoot = await children(root),
        originalInfo = await children(section)
      await w.select(['活動頁'], '活動資訊')
      await w.open('after', positions)
      const destination = touch ? 'last' : 'first'
      const message = touch ? '插入「活動資訊」的結尾' : '插入「活動資訊」的開頭'
      const positionControl = await w.position.boundingBox()
      await w.search.fill('折疊式 FAQ')
      await expect(w.position).toHaveValue('after')
      if (info.project.name === 'chromium') {
        if (touch) await page.waitForTimeout(350)
        await info.attach('position-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      const trigger = button(w.library, '預覽 折疊式 FAQ')
      await w.use(trigger)
      const preview = page.getByRole('dialog', { name: '區塊預覽' })
      const previewPosition = preview.getByRole('combobox', { name: '插入位置' })
      const order = preview.getByRole('region', { name: '插入後順序' })
      const list = order.getByRole('listitem')
      await expect(previewPosition).toHaveValue('after')
      await expect(order).toBeInViewport({ ratio: 1 })
      await expect(order.getByText('在「活動頁」內', { exact: true })).toBeVisible()
      await expect(list).toHaveText([/前一個\s*活動資訊/, /新增\s*折疊式 FAQ/, /後一個\s*常見問題/])
      if (info.project.name === 'chromium') {
        await info.attach('placement-order-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      if (!touch) {
        await expect(button(preview, '桌面')).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(button(preview, '平板')).toBeFocused()
        for (const control of [
          button(preview, '手機'),
          button(preview, '預覽寬度'),
          button(preview, '比較裝置'),
          button(preview, '編輯插入文案'),
          button(preview, '試看替換選取區塊'),
          button(order, '在頁面預覽'),
          preview.getByRole('region', { name: '捲動預覽內容' }),
          button(preview, '加入批次'),
          previewPosition,
        ]) {
          await page.keyboard.press('Tab')
          await expect(control).toBeFocused()
        }
      } else {
        await expect(previewPosition).toBeInViewport({ ratio: 1 })
        expect((await previewPosition.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      const inPage = button(order, '在頁面預覽')
      const pagePreview = preview.frameLocator('iframe[title="頁面版面預覽"]')
      const incoming = pagePreview.locator('[data-sigil-incoming-block]')
      await w.use(inPage)
      await expect(inPage).toHaveAttribute('aria-pressed', 'true')
      await expect(pagePreview.locator('#event-info + [data-sigil-incoming-block]')).toHaveCount(1)
      await expect(incoming).toHaveCSS('outline-style', 'solid')
      await expect(incoming.getByRole('heading', { name: '常見問題' })).toBeInViewport()
      const comparison = preview.getByRole('group', { name: '插入前後', exact: true })
      await w.use(button(comparison, '插入前'))
      await expect(incoming).toHaveCount(0)
      await expect(pagePreview.locator('[data-sigil-preview-focus]')).toHaveAttribute(
        'id',
        'event-info',
      )
      await w.use(button(comparison, '插入後'))
      await expect(incoming.getByRole('heading', { name: '常見問題' })).toBeInViewport()
      await previewPosition.selectOption(destination)
      await expect(preview.getByText(message, { exact: true })).toBeVisible()
      await expect(order.getByText('在「活動資訊」內', { exact: true })).toBeVisible()
      await expect(list).toHaveText(
        touch
          ? [/前一個\s*參加對象/, /新增\s*折疊式 FAQ/]
          : [/新增\s*折疊式 FAQ/, /後一個\s*資訊標題/],
      )
      await expect(
        pagePreview.locator(`#event-info > [data-sigil-incoming-block]:${destination}-child`),
      ).toHaveCount(1)
      await expect(incoming.getByRole('heading', { name: '常見問題' })).toBeInViewport()
      await w.use(button(preview, touch ? '桌面' : '手機'))
      await expect(incoming.getByRole('heading', { name: '常見問題' })).toBeInViewport()
      await expect(inPage).toHaveAttribute('aria-pressed', 'true')
      if (info.project.name === 'chromium')
        await info.attach('in-page-preview-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await w.use(inPage)
      await expect(inPage).toHaveAttribute('aria-pressed', 'false')
      await expect(incoming).toHaveCount(0)
      if (touch) await button(preview, '關閉').tap()
      else await previewPosition.press('Escape')
      await expect(preview).toHaveCount(0)
      await expect(trigger).toBeFocused()
      await expect(w.position).toHaveValue('after')
      await expect(w.search).toHaveValue('折疊式 FAQ')
      expect(await children(root)).toEqual(originalRoot)
      expect(await children(section)).toEqual(originalInfo)
      await w.use(trigger)
      await expect(previewPosition).toHaveValue('after')
      await previewPosition.selectOption(destination)
      await expect(preview.getByText(message, { exact: true })).toBeVisible()
      if (info.project.name === 'chromium') {
        if (touch) await page.waitForTimeout(350)
        await info.attach('placement-preview-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      expect(await children(section)).toEqual(originalInfo)
      const confirm = button(preview, '插入區塊')
      await expect(confirm).toHaveAccessibleDescription(message)
      await w.use(confirm)
      const faq = section.locator(':scope > [data-faq-accordion]')
      await expect(faq).toHaveAttribute('data-sigil-selected', '1')
      const id = (await faq.getAttribute('data-sigil-id'))!
      const expected = touch ? [...originalInfo, id] : [id, ...originalInfo]
      expect(await children(section)).toEqual(expected)
      expect(await children(root)).toEqual(originalRoot)
      await expect(faq.locator('summary').first()).toHaveText('需要自備工具嗎？')
      const undo = button(page, '復原'),
        redo = button(page, '重做'),
        more = button(page, '更多工具')
      if (touch && !(await undo.isVisible())) await more.tap()
      await w.use(undo)
      expect(await children(section)).toEqual(originalInfo)
      await expect(undo).toBeDisabled()
      await w.use(redo)
      expect(await children(section)).toEqual(expected)
      if (touch && (await undo.isVisible())) await more.tap()
      await w.use(button(page, '存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(faq).toHaveAttribute('data-sigil-id', id)
      expect(await children(section)).toEqual(expected)
      expect(await children(root)).toEqual(originalRoot)
      await expect(w.frame.locator('a[href="#event-info"]')).toHaveText('查看活動資訊')
      const row = await w.layer(['活動頁', '活動資訊'], '折疊式 FAQ')
      const parent = w.tree.getByRole('treeitem', { name: '活動資訊', exact: true })
      expect(Number(await row.getAttribute('aria-level'))).toBe(
        Number(await parent.getAttribute('aria-level')) + 1,
      )
      await w.use(row)
      await expect(faq).toHaveAttribute('data-sigil-selected', '1')
      if (touch && (await w.drawer.getAttribute('aria-expanded')) === 'true')
        await button(w.settings, '關閉面板').tap()
      if (info.project.name === 'chromium') {
        if (touch) await page.waitForTimeout(350)
        await info.attach('inserted-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await info.attach('saved-structure', {
        body: JSON.stringify({
          destination,
          message,
          positionControl,
          originalRoot,
          originalInfo,
          expected,
          id,
        }),
        contentType: 'application/json',
      })
    })

    test('根層、空容器與葉節點提供對應位置，取消不寫入且同層之前順序正確', async ({
      page,
    }, info) => {
      const w = workspace(page, touch)
      await page.goto('/activity/')
      const root = w.frame.locator('[data-sigil-id="activity-root"]')
      const old = await children(root)
      await w.select([], '活動頁')
      await w.open('last', ['first', 'last'])
      await w.position.selectOption('first')
      await w.use(button(w.library, '取消'))
      await expect(w.action).toBeFocused()
      expect(await children(root)).toEqual(old)
      await expect(button(page, '存檔')).toBeDisabled()
      await w.open('last', ['first', 'last'])
      await w.position.selectOption('first')
      await w.search.fill('容器')
      await w.use(button(w.library, '插入 容器'))
      const empty = root.locator(':scope > [data-sigil-id]').first()
      await expect(empty).toHaveAttribute('data-sigil-selected', '1')
      const containerId = (await empty.getAttribute('data-sigil-id'))!
      expect(await children(root)).toEqual([containerId, ...old])
      expect(await children(empty)).toEqual([])
      await w.open('last', positions)
      await w.search.fill('文字')
      await w.use(button(w.library, '插入 文字'))
      const text = empty.locator(':scope > [data-sigil-id]').first()
      await expect(text).toHaveText('文字')
      await expect(text).toHaveAttribute('data-sigil-selected', '1')
      const textId = (await text.getAttribute('data-sigil-id'))!
      await w.open('after', ['before', 'after'])
      await w.position.selectOption('before')
      await w.search.fill('標題')
      await w.use(button(w.library, '插入 標題'))
      const heading = empty.getByRole('heading', { name: '標題', exact: true })
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      const headingId = (await heading.getAttribute('data-sigil-id'))!
      expect(await children(empty)).toEqual([headingId, textId])
      expect(await children(root)).toEqual([containerId, ...old])
      await info.attach('contextual-positions', {
        body: JSON.stringify({
          containerId,
          headingId,
          textId,
          rootOrder: await children(root),
          childOrder: await children(empty),
        }),
        contentType: 'application/json',
      })
    })
  })
}

test.describe('320×568 區塊插入順序', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('對照區塊時讓兩側跟隨插入位置，選用後只加入選定的 FAQ', async ({ page }, info) => {
    const w = workspace(page, true)
    await page.goto('/activity/')
    const target = w.frame.locator('#event-info')
    const original = await children(target)
    await w.select(['活動頁'], '活動資訊')
    await w.open('after', positions)
    await w.search.fill('FAQ')
    await button(w.library, '預覽 FAQ 常見問題').tap()
    const dialog = page.getByRole('dialog', { name: '區塊預覽' })
    const position = dialog.getByRole('combobox', { name: '插入位置' })
    await button(dialog, '對照區塊').tap()
    await button(dialog, '在頁面對照').tap()
    const panes = dialog.locator('.sigil-block-preview-panes > section')
    await expect(panes).toHaveCount(2)
    const frames = [panes.first().frameLocator('iframe'), panes.last().frameLocator('iframe')]
    for (const frame of frames)
      await expect(frame.locator('#event-info + [data-sigil-incoming-block]')).toHaveCount(1)
    await position.selectOption('first')
    for (const frame of frames)
      await expect(
        frame.locator('#event-info > [data-sigil-incoming-block]:first-child'),
      ).toHaveCount(1)
    await button(dialog, '對照').tap()
    const use = button(dialog, '選用此區塊')
    await expect(panes.last().getByRole('region', { name: '捲動預覽內容' })).toBeInViewport({
      ratio: 0.99,
    })
    await expect(button(dialog, '已選')).toBeInViewport({ ratio: 1 })
    await expect(use).toBeInViewport({ ratio: 1 })
    await expect(position).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('placement-comparison.png'),
        animations: 'disabled',
      })
    await use.tap()
    await expect(position).toHaveValue('first')
    expect(await children(target)).toEqual(original)
    await button(dialog, '插入區塊').tap()
    const faq = target.locator(':scope > [data-faq-accordion]:first-child')
    await expect(faq).toHaveAttribute('data-sigil-selected', '1')
    expect(await children(target)).toEqual([await faq.getAttribute('data-sigil-id'), ...original])
  })

  test('短螢幕同時看得到前後圖層、區塊內容與確認操作', async ({ page }, info) => {
    const w = workspace(page, true)
    await page.goto('/activity/')
    await w.select(['活動頁'], '活動資訊')
    await w.open('after', positions)
    await w.search.fill('折疊式 FAQ')
    await button(w.library, '預覽 折疊式 FAQ').tap()
    const dialog = page.getByRole('dialog', { name: '區塊預覽' })
    const order = dialog.getByRole('region', { name: '插入後順序' })
    const confirm = button(dialog, '插入區塊')
    await expect(order).toBeInViewport({ ratio: 1 })
    await expect(order.getByRole('listitem')).toHaveCount(3)
    const position = dialog.getByRole('combobox', { name: '插入位置' })
    const caption = dialog.getByText('插入位置', { exact: true })
    const box = (await position.boundingBox())!
    const labelBox = (await caption.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(labelBox.x + labelBox.width)
    expect(box.width).toBeGreaterThan(150)
    await expect(position).toBeInViewport({ ratio: 1 })
    await expect(
      dialog
        .frameLocator('iframe[title="手機版面預覽"]')
        .getByRole('heading', { name: '常見問題' }),
    ).toBeInViewport({ ratio: 0.99 })
    await expect(confirm).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await info.attach('placement-order-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await position.selectOption('before')
    await expect(order.getByRole('listitem').last()).toHaveText(/後一個\s*活動資訊/)
    await confirm.tap()
    await expect(w.frame.locator('[data-faq-accordion] + #event-info')).toHaveCount(1)
  })
})

test('指定區塊插入位置時，拖到其他容器依滑鼠落點插入，於畫布外放開則取消拖放', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const w = workspace(page, false)
  await page.goto('/activity/')
  const section = w.frame.locator('#event-info')
  const title = w.frame.locator('[data-sigil-id="activity-title"]')
  const intro = title.locator('..')
  const original = await children(intro)
  const target = await children(section)
  await w.select(['活動頁'], '活動資訊')
  await w.open('after', positions)
  await w.position.selectOption('first')
  await w.search.fill('標題')
  const item = button(w.library, '插入 標題')
  const drag = async (x: number, y: number) => {
    const box = (await item.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 20 })
    await page.mouse.up()
  }
  const toolbar = (await page.locator('.sigil-topbar').boundingBox())!
  await drag(toolbar.x + toolbar.width / 2, toolbar.y + toolbar.height / 2)
  await expect(w.position).toHaveValue('first')
  await expect(button(page, '存檔')).toBeDisabled()
  expect(await children(section)).toEqual(target)
  expect(await children(intro)).toEqual(original)
  await title.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await expect(title).toBeInViewport({ ratio: 1 })
  const box = (await title.boundingBox())!
  await drag(box.x + box.width / 2, box.y + box.height * 0.8)
  const inserted = title.locator('+ h2')
  await expect(inserted).toHaveText('標題')
  await expect(inserted).toHaveAttribute('data-sigil-selected', '1')
  const id = (await inserted.getAttribute('data-sigil-id'))!
  const expected = [...original]
  expected.splice(original.indexOf('activity-title') + 1, 0, id)
  expect(await children(intro)).toEqual(expected)
  expect(await children(section)).toEqual(target)
  await button(page, '復原').click()
  expect(await children(intro)).toEqual(original)
  expect(await children(section)).toEqual(target)
  await expect(button(page, '復原')).toBeDisabled()
  await info.attach('pointer-placement', {
    body: JSON.stringify({
      requested: 'activity-info:first',
      drop: 'activity-title:after',
      original,
      expected,
      target,
    }),
    contentType: 'application/json',
  })
})

test('桌面拖曳期間顯示圖層樹，取消可返回大綱，放開則在容器內選取新區塊', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const w = workspace(page, false)
  await page.goto('/activity/')
  const outline = button(page, '標題大綱')
  const library = page
    .locator('.sigil-workspace-rail')
    .getByRole('button', { name: '新增區塊', exact: true })
  const structure = button(page, '頁面結構')
  const section = w.frame.locator('#event-info')
  const inserted = section.locator(':scope > [data-faq-accordion]')
  const original = await children(section)
  const temporary = page.locator('.sigil-inspector-wrap[data-block-drop-layers]')
  const group = w.tree.getByRole('treeitem', { name: '活動資訊', exact: true })
  const canvas = page.locator('.sigil-canvas-iframe')
  await outline.click()
  await expect(outline).toHaveAttribute('aria-pressed', 'true')
  await library.click()
  await w.search.fill('折疊式 FAQ')
  const block = button(w.library, '插入 折疊式 FAQ')
  const pointer = page.locator('.sigil-drag-feedback')

  async function dragToLayer() {
    const { x, y, width, height } = (await block.boundingBox())!
    const previousCanvas = await canvas.boundingBox()
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(x + width / 2 + 10, y + height / 2)
    await expect(temporary.getByRole('tree', { name: '圖層', exact: true })).toBeVisible()
    await expect(block).toBeVisible()
    expect(await canvas.boundingBox()).toEqual(previousCanvas)
    await group.scrollIntoViewIfNeeded()
    const target = (await group.boundingBox())!
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 })
    await expect(group).toHaveAttribute('data-layer-drop', 'inside')
    await expect(pointer.locator('span')).toHaveText('放入「活動資訊」')
  }

  await dragToLayer()
  await expect(inserted).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(temporary).toHaveCount(0)
  await expect(pointer).toHaveCount(0)
  await expect(w.search).toHaveValue('折疊式 FAQ')
  expect(await children(section)).toEqual(original)
  await structure.click()
  await expect(outline).toHaveAttribute('aria-pressed', 'true')
  await library.click()
  await expect(w.search).toHaveValue('折疊式 FAQ')

  await dragToLayer()
  if (info.project.name === 'chromium')
    await info.attach('studio-block-to-layer', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
  await page.mouse.up()
  await expect(temporary).toHaveCount(0)
  await expect(pointer).toHaveCount(0)
  await expect(structure).toHaveAttribute('aria-expanded', 'true')
  await expect(inserted).toHaveAttribute('data-sigil-selected', '1')
  const id = (await inserted.getAttribute('data-sigil-id'))!
  await expect(w.tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)).toBeFocused()
  expect(await children(section)).toEqual([...original, id])
  await expect(button(page, '返回標題大綱')).toBeVisible()
  await button(page, '復原').click()
  expect(await children(section)).toEqual(original)
})
