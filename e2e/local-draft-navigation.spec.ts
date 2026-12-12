import { expect, test, type Locator, type Page } from '@playwright/test'
import { responsiveImageSourceMedia, type ComponentNode, type SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const blockedPreviewInitScript =
  "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 跨草稿暫存圖層' : '桌面跨草稿暫存圖層', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 780 : 900 },
      hasTouch: touch,
    })

    test('切換草稿後仍可核對與貼上原稿的圖層、錨點和裝置照片', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const sourceTitle = '早場原稿'
      const targetTitle = '晚場草稿'
      const sourceKey = 'sigil-demo-activity-v1'
      const targetKey = `sigil-demo-activity-page-v1:${targetTitle}`
      const photos = await page.evaluate(
        async ({ sourceTitle, targetTitle, sourceKey, targetKey, media }) => {
          const photos = ['desktop', 'mobile'].map((device, index) => {
            const canvas = document.createElement('canvas')
            canvas.width = index ? 8 : 12
            canvas.height = index ? 12 : 8
            const context = canvas.getContext('2d')!
            context.fillStyle = index ? '#2d5873' : '#cd8739'
            context.fillRect(0, 0, canvas.width, canvas.height)
            const url = canvas.toDataURL('image/png')
            return {
              id: `copy-photo-${device}`,
              name: `${device}.png`,
              mimeType: 'image/png',
              size: atob(url.split(',')[1]!).length,
              url,
              width: canvas.width,
              height: canvas.height,
            }
          })
          await new Promise<void>((resolve, reject) => {
            const open = indexedDB.open('sigil-workshop-photos', 2)
            open.onupgradeneeded = () => {
              const db = open.result
              if (!db.objectStoreNames.contains('photos')) {
                db.createObjectStore('photos', { keyPath: 'id' }).createIndex('size', 'size')
              }
            }
            open.onerror = () => reject(open.error)
            open.onsuccess = () => {
              const db = open.result
              const tx = db.transaction('photos', 'readwrite')
              for (const photo of photos) tx.objectStore('photos').put(photo)
              tx.oncomplete = () => {
                db.close()
                resolve()
              }
              tx.onabort = () => {
                db.close()
                reject(tx.error)
              }
            }
          })
          const source: SigilDoc = {
            version: 1,
            meta: { title: sourceTitle },
            root: {
              id: 'source-root',
              type: 'section',
              children: [
                {
                  id: 'copy-card',
                  type: 'section',
                  name: '報名卡',
                  children: [
                    {
                      id: 'copy-heading',
                      type: 'text',
                      tagName: 'h2',
                      content: '早場報名資訊',
                      attributes: { id: 'signup' },
                    },
                    {
                      id: 'copy-link',
                      type: 'text',
                      tagName: 'a',
                      content: '查看報名資訊',
                      attributes: { href: '#signup' },
                    },
                    {
                      id: 'copy-picture',
                      type: 'section',
                      tagName: 'picture',
                      attributes: { 'data-mobile-picture': 'v1' },
                      children: [
                        {
                          id: 'copy-mobile',
                          type: 'section',
                          tagName: 'source',
                          attributes: {
                            'data-mobile-image': 'v1',
                            media,
                            srcset: '/placeholder.svg',
                          },
                        },
                        { id: 'copy-desktop', type: 'image', attributes: { alt: '場次封面' } },
                      ],
                    },
                  ],
                },
                {
                  id: 'copy-note',
                  type: 'text',
                  tagName: 'p',
                  name: '報到備註',
                  content: '請提早五分鐘報到。',
                },
              ],
            },
          }
          const destination: SigilDoc = {
            version: 1,
            root: {
              id: 'destination-root',
              type: 'section',
              children: [
                {
                  id: 'destination-heading',
                  type: 'text',
                  tagName: 'h1',
                  content: targetTitle,
                  attributes: { id: 'signup' },
                },
              ],
            },
          }
          localStorage.setItem(
            sourceKey,
            JSON.stringify({
              format: 'workshop-photos-v2',
              doc: source,
              photoRefs: [
                ['copy-desktop', photos[0]!.id],
                ['copy-mobile', photos[1]!.id],
              ],
            }),
          )
          localStorage.setItem(targetKey, JSON.stringify(destination))
          return photos
        },
        {
          sourceTitle,
          targetTitle,
          sourceKey,
          targetKey,
          media: responsiveImageSourceMedia.mobile,
        },
      )
      await page.goto('/activity/?component=copy-card')
      const use = (item: Locator) => (touch ? item.tap() : item.press('Enter'))
      const button = (parent: Page | Locator, name: string) =>
        parent.getByRole('button', { name, exact: true })
      const run = async (name: string) => {
        await use(button(page, '搜尋指令'))
        const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
        await palette.getByRole('combobox').fill(name)
        await use(palette.getByRole('option', { name, exact: true }))
        await expect(palette).toBeHidden()
      }
      const read = (key: string) => page.evaluate((key) => localStorage.getItem(key), key)
      const sourceBefore = await read(sourceKey)
      const destinationBefore = await read(targetKey)
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id="copy-card"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await page.evaluate(() => {
        const decode = HTMLImageElement.prototype.decode
        let release!: () => void
        const held = new Promise<void>((resolve) => (release = resolve))
        HTMLImageElement.prototype.decode = function () {
          return decode.call(this).then(() => held)
        }
        Object.assign(window, {
          finishClipboardPhotos() {
            HTMLImageElement.prototype.decode = decode
            release()
          },
        })
      })
      await run('複製到暫存圖層')
      if (touch) await use(button(page, '圖層／設定'))
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      await use(tree.getByRole('treeitem', { name: '報到備註', exact: true }))
      if (touch) await use(button(page.locator('[data-compact-panel="settings"]'), '關閉面板'))
      await run('複製到暫存圖層')

      const summary = page.locator('.host-options > summary')
      if (touch) await summary.tap()
      else await summary.press('ArrowDown')
      const nav = page.getByRole('navigation', { name: '本機草稿' })
      await use(nav.getByRole('link', { name: targetTitle, exact: true }))
      await expect(nav.getByText('正在保留已複製的圖層…', { exact: true })).toBeVisible()
      await expect(page.locator('#workspace-title')).toHaveText(sourceTitle)
      await page.evaluate(() =>
        (window as unknown as { finishClipboardPhotos(): void }).finishClipboardPhotos(),
      )
      await expect(page.locator('#workspace-title')).toHaveText(targetTitle)
      await run('在此貼上圖層')
      const dialog = page.getByRole('dialog', { name: '貼上暫存圖層', exact: true })
      const history = dialog.getByRole('combobox', { name: '選擇已複製的圖層', exact: true })
      await expect(history.locator('option:checked')).toContainText('報到備註')
      await expect(history.locator('option:checked')).toContainText(sourceTitle)
      await history.selectOption('1')
      await expect(history.locator('option:checked')).toContainText('報名卡')
      await expect(history.locator('option:checked')).toContainText(sourceTitle)
      const incoming = canvas.getByRole('heading', { name: '早場報名資訊', exact: true })
      await expect(incoming).toHaveCount(0)
      await use(button(dialog, '預覽版面'))
      const preview = dialog.frameLocator('iframe')
      await expect(
        preview.getByRole('heading', { name: '早場報名資訊', exact: true }),
      ).toBeVisible()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('cross-draft-layer-preview-320.png') })
      expect(await read(targetKey)).toBe(destinationBefore)
      await use(button(dialog, '貼上'))
      await expect(dialog).toBeHidden()
      await expect(incoming).toBeVisible()
      const newAnchor = await incoming.getAttribute('id')
      expect(newAnchor).toBeTruthy()
      expect(newAnchor).not.toBe('signup')
      await expect(canvas.getByRole('link', { name: '查看報名資訊' })).toHaveAttribute(
        'href',
        '#' + newAnchor,
      )
      const image = canvas.getByRole('img', { name: '場次封面' })
      await expect(image).toHaveAttribute('src', photos[0]!.url)
      await expect(canvas.locator('picture > source')).toHaveAttribute('srcset', photos[1]!.url)
      await use(button(page, '存檔'))
      await expect.poll(async () => (await read(targetKey)) ?? '').toContain('workshop-photos-v2')
      expect(await read(targetKey)).not.toContain('data:image/')
      expect(await read(sourceKey)).toBe(sourceBefore)
      await page.reload()
      await expect(image).toHaveAttribute('src', photos[0]!.url)
      await expect(canvas.locator('picture > source')).toHaveAttribute('srcset', photos[1]!.url)
      expect(errors.filter((message) => message !== blockedPreviewInitScript)).toEqual([])
    })
  })
}

async function seedLocalDrafts(page: Page, names: string[]) {
  await page.addInitScript((names) => {
    for (const [index, name] of names.entries()) {
      const key = 'sigil-demo-activity-page-v1:' + name
      if (localStorage.getItem(key) !== null) continue
      const doc: SigilDoc = {
        version: 1,
        root: {
          id: 'seed-' + index,
          type: 'section',
          children: [{ id: 'title', type: 'text', tagName: 'h1', content: name }],
        },
      }
      localStorage.setItem(key, JSON.stringify(doc))
    }
  }, names)
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 快速切換' : '鍵盤快速切換', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 780 }, hasTouch: touch })

    async function editTitle(page: Page, text: string, previous: string) {
      if (touch) {
        const heading = page
          .frameLocator('iframe[title="編輯畫布"]')
          .getByRole('heading', { name: previous })
        await expect(heading).toBeInViewport()
        const box = (await heading.boundingBox())!
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
        await page.getByRole('button', { name: '編輯 活動標題', exact: true }).tap()
      } else {
        await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
      }
      await page.getByRole('textbox', { name: '內容', exact: true }).fill(text)
      await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeEnabled()
      if (touch) await page.getByRole('button', { name: '關閉面板', exact: true }).tap()
    }

    test('從頁名快速切換草稿，先存檔並在衝突時留在原稿', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const name = 'Café Pottery'
      const label = '傍晚陶藝'
      const pinned = '已收藏的講座'
      const group = '藝文廣場'
      await seedLocalDrafts(page, [name, pinned])
      await page.goto('/activity/')
      await page.evaluate(
        ({ name, pinned, label, group }) => {
          const key = 'sigil-demo-activity-page-v1:'
          localStorage.setItem('sigil-demo-activity-label-v1:' + key + name, label)
          localStorage.setItem('sigil-demo-activity-group-v1:' + key + name, group)
          localStorage.setItem('sigil-demo-activity-pin-v1:' + key + pinned, '1')
        },
        { name, pinned, label, group },
      )
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const trigger = page.getByRole('button', { name: '快速切換草稿', exact: true })
      const switcher = page.getByRole('dialog', { name: '快速切換草稿' })
      const search = switcher.getByRole('combobox', { name: '搜尋草稿名稱或群組' })
      const option = (title: string) => switcher.getByRole('option', { name: title, exact: true })
      const title = page.locator('#workspace-title')
      await expect(trigger).toHaveAccessibleDescription('秋日設計工作坊')
      await activate(trigger)
      await expect(search).toBeFocused()
      await expect(switcher.getByRole('option').first()).toHaveAccessibleName(pinned)
      expect(await switcher.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
        (await switcher.boundingBox())!.width,
      )
      if (touch) await activate(switcher.getByRole('button', { name: '關閉', exact: true }))
      else await search.press('Escape')
      await expect(trigger).toBeFocused()

      const commands = page.getByRole('button', { name: '搜尋指令', exact: true })
      if (!touch) {
        await activate(commands)
        const palette = page.getByRole('dialog', { name: '指令面板' })
        const commandSearch = palette.getByRole('combobox')
        await commandSearch.fill('切換草稿')
        await commandSearch.press('Enter')
        await expect(search).toBeFocused()
        await search.press('Escape')
        await expect(commands).toBeFocused()
      }

      const savedTitle = '快速切換前儲存的頁面內容'
      await editTitle(page, savedTitle, '秋日設計工作坊')
      if (touch) await activate(trigger)
      else await commands.press('ControlOrMeta+Alt+O')
      await search.fill('cafe 藝文廣場')
      await expect(option(label)).toHaveAccessibleDescription(`${group} · ${name}`)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(touch ? 'draft-switcher-320.png' : 'draft-switcher-desktop.png'),
          animations: 'disabled',
        })
      }
      if (touch) await activate(option(label))
      else await search.press('Enter')
      await expect(title).toHaveText(label)
      expect(new URL(page.url()).searchParams.get('draft')).toBe(name)
      const defaultKey = 'sigil-demo-activity-v1'
      const saved = await page.evaluate((key) => localStorage.getItem(key)!, defaultKey)
      expect(saved).toContain(savedTitle)

      await activate(trigger)
      await activate(switcher.getByRole('button', { name: '最近開啟', exact: true }))
      await expect(switcher.getByRole('option')).toHaveCount(1)
      if (touch) await activate(option('預設草稿'))
      else await search.press('Enter')
      await expect(title).toHaveText(savedTitle)

      const conflictTitle = '發生衝突時保留這段編輯'
      await editTitle(page, conflictTitle, savedTitle)
      await page.evaluate(
        (key) => localStorage.setItem(key, localStorage.getItem(key)! + ' '),
        defaultKey,
      )
      await activate(trigger)
      await expect(switcher.getByRole('option').first()).toHaveAccessibleName(label)
      if (touch) await activate(option(label))
      else await search.press('Enter')
      await expect(page.locator('#draft-switch-status')).toContainText('目前草稿未能儲存')
      await expect(page.getByRole('button', { name: '另存目前修改' })).toBeVisible()
      await expect(
        page.frameLocator('iframe[title="編輯畫布"]').getByRole('heading', { name: conflictTitle }),
      ).toHaveCount(1)
      expect(new URL(page.url()).searchParams.get('draft')).toBeNull()
      expect(await page.evaluate((key) => localStorage.getItem(key), defaultKey)).toBe(saved + ' ')
      expect(errors).toEqual([])
    })

    test('快速切換可選同稿多個文字命中，並從指定手機元件開始比對', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const phrase = '請依照燈籠指示從側門入場'
      const first = '節目單 01'
      const second = '節目單 02'
      const archived = '歷年節目'
      await page.addInitScript(
        ({ phrase, first, second, archived }) => {
          for (const name of [first, second, archived, phrase]) {
            const key = 'sigil-demo-activity-page-v1:' + name
            if (localStorage.getItem(key) !== null) continue
            const desktopNote: ComponentNode = {
              id: 'desktop-note',
              type: 'text',
              tagName: 'h2',
              name: '入口須知',
              content: phrase + '，備妥票券。',
              hiddenOn: ['tablet', 'mobile'],
            }
            const doc: SigilDoc = {
              version: 1,
              root: {
                id: 'program',
                type: 'section',
                children: [
                  { id: 'program-name', type: 'text', tagName: 'h1', content: '晚場導覽' },
                  ...(name === second ? [desktopNote] : []),
                  {
                    id: 'entrance-note',
                    type: 'text',
                    tagName: 'h2',
                    name: '側門入場',
                    content: name === phrase ? '上午場報名資訊' : phrase,
                    hiddenOn: name === second ? ['desktop', 'tablet'] : undefined,
                  },
                ],
              },
            }
            localStorage.setItem(key, JSON.stringify(doc))
            if (name === archived)
              localStorage.setItem('sigil-demo-activity-archive-v1:' + key, '1')
          }
        },
        { phrase, first, second, archived },
      )
      await page.goto('/activity/')
      await page.evaluate((name) => {
        sessionStorage.setItem(
          'sigil-demo-activity-navigation-v1',
          JSON.stringify({
            view: 'all',
            recent: ['sigil-demo-activity-v1', 'sigil-demo-activity-page-v1:' + name],
          }),
        )
      }, second)
      const edited = '切換才能存檔的原稿標題'
      await editTitle(page, edited, '秋日設計工作坊')
      const stored = () => page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const switcher = page.getByRole('dialog', { name: '快速切換草稿' })
      await activate(page.getByRole('button', { name: '快速切換草稿', exact: true }))
      await switcher.getByRole('combobox', { name: '搜尋草稿名稱或群組' }).fill(phrase)
      await expect(switcher.getByRole('option', { name: phrase, exact: true })).toBeVisible()
      const contentMode = switcher.getByRole('checkbox', { name: '搜尋頁面文字' })
      if (touch) await contentMode.tap()
      else await contentMode.press('Space')
      const search = switcher.getByRole('combobox', { name: '搜尋草稿中的頁面文字' })
      await expect(contentMode).toBeChecked()
      await expect(search).toHaveValue(phrase)
      const option = (label: string) => switcher.getByRole('option', { name: label, exact: true })
      const desktopHit = option(`${second} · 入口須知`)
      const mobileHit = option(`${second} · 側門入場`)
      await expect(switcher.getByRole('option')).toHaveCount(3)
      await expect(option(phrase)).toHaveCount(0)
      await expect(option(archived)).toHaveCount(0)
      await expect(desktopHit).toHaveAccessibleDescription(`第 1 處 · 桌面 · ${phrase}，備妥票券。`)
      await expect(mobileHit).toHaveAccessibleDescription(`第 2 處 · 手機 · ${phrase}`)
      await expect(switcher.getByText('3 處文字', { exact: true })).toBeVisible()
      await activate(switcher.getByRole('button', { name: '最近開啟', exact: true }))
      await expect(switcher.getByRole('option')).toHaveCount(2)
      await expect(option(first)).toHaveCount(0)
      await expect(mobileHit).toBeVisible()
      await activate(switcher.getByRole('button', { name: '使用中的草稿', exact: true }))
      await search.fill('沒有這段內容')
      await expect(switcher.getByRole('option')).toHaveCount(0)
      await expect(switcher.getByText('找不到含有這段文字的草稿。')).toBeVisible()
      await search.fill(phrase)
      await expect(option(first)).toHaveAttribute('aria-selected', 'true')
      expect(await switcher.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath(
            touch ? 'draft-content-switcher-320.png' : 'draft-content-switcher.png',
          ),
        })

      if (touch) {
        await activate(switcher.getByRole('button', { name: '比對', exact: true }))
        await activate(mobileHit)
      } else {
        await search.press('ArrowDown')
        await search.press('ArrowDown')
        await expect(mobileHit).toHaveAttribute('aria-selected', 'true')
        await search.press('Alt+Enter')
      }
      const comparison = page.getByRole('dialog', { name: '比對草稿', exact: true })
      const choices = comparison.getByRole('combobox', { name: '切換比較稿' })
      await expect(choices.getByRole('option')).toHaveText([first, second])
      const target = comparison.getByRole('region', { name: second, exact: true })
      const matchBar = comparison.getByRole('group', { name: '比較稿搜尋結果', exact: true })
      const preview = target.frameLocator('iframe')
      const newTab = comparison.getByRole('link', { name: '在新分頁開啟', exact: true })
      await expect(matchBar.getByText('第 2／2 筆', { exact: true })).toBeVisible()
      await expect(preview.getByRole('heading', { name: phrase, exact: true })).toBeVisible()
      await activate(matchBar.getByRole('button', { name: '上一筆', exact: true }))
      await expect(preview.getByRole('heading', { name: phrase + '，備妥票券。' })).toBeVisible()
      await expect(newTab).toHaveAttribute(
        'href',
        /component=desktop-note&component-device=desktop/,
      )
      await activate(matchBar.getByRole('button', { name: '下一筆', exact: true }))
      await choices.selectOption({ label: first })
      await choices.selectOption({ label: second })
      await expect(matchBar.getByText('第 2／2 筆', { exact: true })).toBeVisible()
      await expect(newTab).toHaveAttribute(
        'href',
        /component=entrance-note&component-device=mobile/,
      )
      await expect(newTab).toBeInViewport({ ratio: 0.98 })
      expect((await newTab.boundingBox())!.height + 0.001).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('comparison-new-tab.png'),
          animations: 'disabled',
        })
      }
      const [opened] = await Promise.all([page.context().waitForEvent('page'), activate(newTab)])
      try {
        await expect(opened.locator('#workspace-title')).toHaveText(second)
        const openedCanvas = opened.frameLocator('iframe[title="編輯畫布"]')
        await expect(openedCanvas.locator('[data-sigil-id="entrance-note"]')).toHaveAttribute(
          'data-sigil-selected',
          '1',
        )
        await expect(
          openedCanvas.getByRole('heading', { name: phrase, exact: true }),
        ).toBeInViewport()
        expect(await opened.evaluate(() => window.opener === null)).toBe(true)
        expect(new URL(opened.url()).searchParams.get('draft')).toBe(second)
      } finally {
        await opened.close()
      }
      expect(new URL(page.url()).searchParams.get('draft')).toBeNull()
      await expect(comparison).toBeVisible()
      await expect(matchBar.getByText('第 2／2 筆', { exact: true })).toBeVisible()
      await expect(
        page.frameLocator('iframe[title="編輯畫布"]').getByRole('heading', { name: edited }),
      ).toHaveCount(1)
      expect(await stored()).toBeNull()
      await activate(comparison.getByRole('button', { name: '返回快速切換', exact: true }))
      await expect(search).toBeFocused()
      await expect(search).toHaveValue(phrase)
      await expect(contentMode).toBeChecked()
      await expect(mobileHit).toHaveAttribute('aria-selected', 'true')
      if (touch) {
        await activate(switcher.getByRole('button', { name: '切換並定位', exact: true }))
        await activate(mobileHit)
      } else await search.press('Enter')
      await expect(page.locator('#workspace-title')).toHaveText(second)
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      await expect(canvas.getByRole('heading', { name: phrase, exact: true })).toBeInViewport()
      expect(await stored()).toContain(edited)
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })

    test('從快速切換比對草稿，返回同一查詢、範圍與草稿', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const first = '陶藝課 01'
      const second = '陶藝課 02'
      const excluded = '陶藝課 03'
      await seedLocalDrafts(page, [first, second, excluded])
      await page.goto('/activity/')
      await page.evaluate(
        ([first, second]) => {
          const recent = [
            'sigil-demo-activity-v1',
            ...[first, second].map((name) => 'sigil-demo-activity-page-v1:' + name),
          ]
          sessionStorage.setItem(
            'sigil-demo-activity-navigation-v1',
            JSON.stringify({ view: 'all', recent }),
          )
        },
        [first, second],
      )
      const defaultKey = 'sigil-demo-activity-v1'
      const stored = () => page.evaluate((key) => localStorage.getItem(key), defaultKey)
      const edited = '目前稿的未存標題'
      await editTitle(page, edited, '秋日設計工作坊')

      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const switcher = page.getByRole('dialog', { name: '快速切換草稿' })
      const search = switcher.getByRole('combobox', { name: '搜尋草稿名稱或群組' })
      const recent = switcher.getByRole('button', { name: '最近開啟', exact: true })
      const compareMode = switcher.getByRole('button', { name: '比對', exact: true })
      const option = (name: string) => switcher.getByRole('option', { name, exact: true })
      const comparison = page.getByRole('dialog', { name: '比對草稿', exact: true })
      const other = (name: string) => comparison.getByRole('region', { name, exact: true })
      await activate(page.getByRole('button', { name: '快速切換草稿', exact: true }))
      await activate(recent)
      await search.fill('陶藝課')
      await expect(switcher.getByRole('option')).toHaveCount(2)
      await expect(option(excluded)).toHaveCount(0)
      if (touch) {
        await activate(compareMode)
        await activate(option(first))
      } else {
        await search.press('Alt+Enter')
      }
      await expect(switcher).toBeHidden()
      await expect(
        other(first).frameLocator('iframe').getByRole('heading', { name: first }),
      ).toBeVisible()
      if (touch) await activate(comparison.getByRole('button', { name: '目前草稿', exact: true }))
      const current = comparison.getByRole('region', { name: '預設草稿', exact: true })
      await expect(current.getByText('目前草稿 · 含未儲存修改')).toBeVisible()
      await expect(
        current.frameLocator('iframe').getByRole('heading', { name: edited }),
      ).toBeVisible()
      expect(await stored()).toBeNull()

      const select = comparison.getByRole('combobox', { name: '切換比較稿' })
      await expect(select.getByRole('option')).toHaveText([first, second])
      await select.selectOption({ label: second })
      await expect(
        other(second).frameLocator('iframe').getByRole('heading', { name: second }),
      ).toBeVisible()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(
            touch ? 'quick-draft-compare-320.png' : 'quick-draft-compare-desktop.png',
          ),
          animations: 'disabled',
        })
      }
      await activate(comparison.getByRole('button', { name: '返回快速切換', exact: true }))
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('陶藝課')
      await expect(recent).toHaveAttribute('aria-pressed', 'true')
      await expect(compareMode).toHaveAttribute('aria-pressed', String(touch))
      await expect(option(second)).toHaveAttribute('aria-selected', 'true')
      await expect(option(excluded)).toHaveCount(0)
      expect(await stored()).toBeNull()
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('quick-draft-compare-return-320.png'),
          animations: 'disabled',
        })
      }

      if (touch) await activate(option(second))
      else await search.press('Alt+Enter')
      await activate(comparison.getByRole('button', { name: '開啟比較稿', exact: true }))
      await expect(page.locator('#workspace-title')).toHaveText(second)
      await expect(switcher).toBeHidden()
      expect(await stored()).toContain(edited)
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })
  })
}

test('比對本機草稿時可核對未儲存內容與裝置，返回後保留搜尋和復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await seedLocalDrafts(page, ['午後版畫場次'])
  await page.goto('/activity/')
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  const edited = '剛改好的工作坊標題'
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(edited)
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await page.locator('.host-options > summary').press('ArrowDown')
  const nav = page.getByRole('navigation', { name: '本機草稿' })
  const search = nav.getByRole('searchbox', { name: '搜尋草稿' })
  await search.fill('午後版畫')
  const compare = nav.getByRole('button', { name: '與「午後版畫場次」比對' })
  await compare.press('Enter')
  const dialog = page.getByRole('dialog', { name: '比對草稿', exact: true })
  await expect(dialog.getByRole('combobox', { name: '切換比較稿' })).toBeHidden()
  await expect(dialog.getByRole('group', { name: '目前草稿搜尋結果' })).toBeHidden()
  const current = dialog.getByRole('region', { name: '預設草稿', exact: true })
  const other = dialog.getByRole('region', { name: '午後版畫場次', exact: true })
  await expect(current.getByText('目前草稿 · 含未儲存修改')).toBeVisible()
  await expect(current.frameLocator('iframe').getByRole('heading', { name: edited })).toBeVisible()
  await expect(
    other.frameLocator('iframe').getByRole('heading', { name: '午後版畫場次' }),
  ).toBeVisible()
  expect((await current.boundingBox())!.x).toBeLessThan((await other.boundingBox())!.x)
  await dialog.getByRole('button', { name: '手機', exact: true }).press('Enter')
  await expect(current.locator('iframe')).toHaveCSS('width', '375px')
  await expect(other.locator('iframe')).toHaveCSS('width', '375px')
  await expect(other.locator('iframe')).toHaveAttribute('sandbox', 'allow-same-origin')
  if (info.project.name === 'chromium') {
    await info.attach('draft-compare-desktop', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  }
  const newTab = dialog.getByRole('link', { name: '在新分頁開啟', exact: true })
  await expect(newTab).toHaveAccessibleDescription('午後版畫場次')
  const [opened] = await Promise.all([page.context().waitForEvent('page'), newTab.press('Enter')])
  try {
    await expect(opened.locator('#workspace-title')).toHaveText('午後版畫場次')
    expect(new URL(opened.url()).searchParams.get('draft')).toBe('午後版畫場次')
  } finally {
    await opened.close()
  }
  await expect(current.frameLocator('iframe').getByRole('heading', { name: edited })).toBeVisible()
  await dialog.getByRole('button', { name: '手機', exact: true }).press('Escape')
  await expect(dialog).toBeHidden()
  await expect(compare).toBeFocused()
  await expect(search).toHaveValue('午後版畫')
  expect(new URL(page.url()).searchParams.get('draft')).toBeNull()
  expect(await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))).toBeNull()
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await page.locator('.host-options > summary').click()
  await page.getByRole('button', { name: '復原', exact: true }).click()
  await expect(
    page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { name: '秋日設計工作坊' }),
  ).toBeVisible()
  expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
})

test.describe('320 px 觸控比對草稿', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('從文字結果比對，可切換稿件，更新後先核對再開啟', async ({ page, context }, info) => {
    const errors = await prepareDemo(page)
    const draft = '工作坊晚場'
    const key = 'sigil-demo-activity-page-v1:' + draft
    const text = '報到請帶深色圍裙'
    const document: SigilDoc = {
      version: 1,
      root: {
        id: 'workshop',
        type: 'section',
        children: [
          { id: 'stage-title', type: 'text', tagName: 'h1', content: draft },
          { id: 'spacer', type: 'section', style: { 'min-height': '125vh' } },
          {
            id: 'notes',
            type: 'section',
            tagName: 'details',
            children: [
              { id: 'summary', type: 'text', tagName: 'summary', content: '攜帶物品' },
              {
                id: 'note',
                type: 'text',
                tagName: 'p',
                content: text,
                hiddenOn: ['desktop', 'tablet'],
              },
            ],
          },
        ],
      },
    }
    await page.addInitScript(
      ({ key, document }) => {
        if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(document))
      },
      { key, document },
    )
    await page.goto('/activity/')
    await page.locator('.host-options > summary').tap()
    const nav = page.getByRole('navigation', { name: '本機草稿' })
    await nav.getByRole('combobox', { name: '搜尋欄位' }).selectOption('content')
    await nav.getByRole('searchbox', { name: '搜尋草稿' }).fill('深色圍裙')
    await nav.getByRole('button', { name: `與「${draft}」比對` }).tap()
    const dialog = page.getByRole('dialog', { name: '比對草稿', exact: true })
    const current = dialog.locator('[data-comparison-pane="current"]')
    const other = dialog.locator('[data-comparison-pane="other"]')
    const target = other.frameLocator('iframe').locator('[data-sigil-batch-preview-current]')
    const open = dialog.getByRole('button', { name: '開啟比較稿', exact: true })
    const newTab = dialog.getByRole('link', { name: '在新分頁開啟', exact: true })
    await expect(dialog.getByRole('button', { name: '手機', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(current).toBeHidden()
    await expect(other.locator('iframe')).toHaveAttribute('sandbox', 'allow-same-origin')
    await expect(target).toHaveText(text)
    await expect(target).toBeInViewport()
    await dialog.getByRole('button', { name: '目前草稿', exact: true }).tap()
    await expect(other).toBeHidden()
    await expect(
      dialog.getByRole('status').filter({ hasText: '目前草稿沒有符合的文字。' }),
    ).toBeVisible()
    await expect(
      current.frameLocator('iframe').getByRole('heading', { name: '秋日設計工作坊' }),
    ).toBeVisible()
    await dialog.getByRole('button', { name: '比較稿', exact: true }).tap()
    await expect(target).toBeInViewport()
    if (info.project.name === 'chromium') {
      await info.attach('draft-compare-touch', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    }

    const otherTab = await context.newPage()
    try {
      await otherTab.goto('/activity/')
      const revised = text + '與手套'
      await otherTab.evaluate(
        ({ key, revised }) => {
          const stored = JSON.parse(localStorage.getItem(key)!) as SigilDoc
          stored.root.children![2]!.children![1]!.content = revised
          localStorage.setItem(key, JSON.stringify(stored))
        },
        { key, revised },
      )
      await page.bringToFront()
      const tabs = context.pages().length
      await newTab.tap()
      await expect(dialog.getByRole('status').filter({ hasText: '比較稿已更新' })).toBeVisible()
      await expect(target).toHaveText(revised)
      expect(context.pages()).toHaveLength(tabs)
      expect(new URL(page.url()).searchParams.get('draft')).toBeNull()
      expect(await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))).toBeNull()
      await open.tap()
      await expect(page.locator('#workspace-title')).toHaveText(draft)
      await expect(
        page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="note"]'),
      ).toHaveAttribute('data-sigil-selected', '1')
      expect(new URL(page.url()).searchParams.get('draft')).toBe(draft)
    } finally {
      await otherTab.close()
    }
    expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
  })
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 核對比較稿文字' : '桌面核對比較稿文字', () => {
    test.use({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('逐筆查看比較稿的文字命中，重新核對後仍開啟已選元件', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const draft = '工作坊入場說明'
      const key = 'sigil-demo-activity-page-v1:' + draft
      const alternate = '候補入場說明'
      const alternateKey = 'sigil-demo-activity-page-v1:' + alternate
      const document: SigilDoc = {
        version: 1,
        root: {
          id: 'entry-rules',
          type: 'section',
          children: [
            { id: 'registration', type: 'text', tagName: 'h1', content: '憑入場憑證報到' },
            { id: 'spacer', type: 'section', style: { 'min-height': '125vh' } },
            {
              id: 'notes',
              type: 'section',
              tagName: 'details',
              children: [
                { id: 'summary', type: 'text', tagName: 'summary', content: '手機報到方式' },
                {
                  id: 'phone-step',
                  type: 'text',
                  tagName: 'p',
                  hiddenOn: ['desktop', 'tablet'],
                  content: '手機入場憑證請調高亮度',
                },
              ],
            },
          ],
        },
      }
      await page.addInitScript(
        ({ key, document, alternateKey }) => {
          if (localStorage.getItem(key) === null)
            localStorage.setItem(key, JSON.stringify(document))
          if (localStorage.getItem(alternateKey) === null) {
            const alternate: SigilDoc = {
              version: 1,
              root: {
                id: 'alternate',
                type: 'section',
                children: [{ id: 'alternate-step', type: 'text', content: '候補請先出示入場憑證' }],
              },
            }
            localStorage.setItem(alternateKey, JSON.stringify(alternate))
          }
        },
        { key, document, alternateKey },
      )
      await seedLocalDrafts(page, ['補色示範'])
      await page.goto('/activity/')
      const menu = page.locator('.host-options > summary')
      if (touch) await menu.tap()
      else await menu.press('ArrowDown')
      const nav = page.getByRole('navigation', { name: '本機草稿' })
      await nav.getByRole('combobox', { name: '搜尋欄位' }).selectOption('content')
      await nav.getByRole('searchbox', { name: '搜尋草稿' }).fill('入場憑證')
      await use(nav.getByRole('button', { name: `與「${draft}」比對` }))

      const dialog = page.getByRole('dialog', { name: '比對草稿', exact: true })
      const select = dialog.getByRole('combobox', { name: '切換比較稿', exact: true })
      await expect(select.getByRole('option')).toHaveCount(2)
      await expect(select).toHaveValue(key)
      const currentFrame = dialog.locator('[data-comparison-pane="current"] iframe')
      await currentFrame.evaluate((iframe) => iframe.setAttribute('data-test-frame', 'baseline'))
      const finder = dialog.getByRole('group', { name: '比較稿搜尋結果', exact: true })
      const marker = dialog
        .locator('[data-comparison-pane="other"]')
        .frameLocator('iframe')
        .locator('[data-sigil-batch-preview-current]')
      const next = finder.getByRole('button', { name: '下一筆', exact: true })
      const previous = finder.getByRole('button', { name: '上一筆', exact: true })
      await expect(finder.getByRole('status')).toContainText('第 1／2 筆')
      await expect(marker).toHaveText('憑入場憑證報到')
      await expect(previous).toBeDisabled()
      await use(next)
      await expect(finder.getByRole('status')).toContainText('第 2／2 筆')
      await expect(marker).toHaveText('手機入場憑證請調高亮度')
      await expect(marker).toBeInViewport()
      await expect(dialog.getByRole('button', { name: '手機', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(next).toBeDisabled()
      if (!touch) await expect(previous).toBeFocused()
      else
        for (const control of [previous, next]) {
          await expect(control).toBeInViewport({ ratio: 1 })
          expect((await control.boundingBox())!.height + 0.001).toBeGreaterThanOrEqual(44)
        }
      await use(previous)
      await expect(finder.getByRole('status')).toContainText('第 1／2 筆')
      await expect(marker).toHaveText('憑入場憑證報到')
      await use(next)
      await expect(marker).toHaveText('手機入場憑證請調高亮度')

      if (touch) {
        await expect(select).toBeInViewport({ ratio: 1 })
        expect((await select.boundingBox())!.height + 0.001).toBeGreaterThanOrEqual(44)
      }
      await select.selectOption(alternateKey)
      await expect(dialog.getByRole('heading', { name: alternate, exact: true })).toBeVisible()
      await expect(marker).toHaveText('候補請先出示入場憑證')
      await expect(finder).toBeHidden()
      await expect(currentFrame).toHaveAttribute('data-test-frame', 'baseline')
      await select.selectOption(key)
      await expect(finder.getByRole('status')).toContainText('第 2／2 筆')
      await expect(marker).toHaveText('手機入場憑證請調高亮度')
      await expect(currentFrame).toHaveAttribute('data-test-frame', 'baseline')
      const open = dialog.getByRole('button', { name: '開啟比較稿', exact: true })
      if (touch) await expect(open).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath(`switch-compared-draft-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })

      await page.evaluate((key) => {
        const doc = JSON.parse(localStorage.getItem(key)!) as SigilDoc
        doc.root.children!.unshift({ id: 'extra', type: 'text', content: '入場憑證領取處' })
        localStorage.setItem(key, JSON.stringify(doc))
      }, key)
      await use(open)
      await expect(dialog.getByText('比較稿已更新，請重新核對。', { exact: true })).toBeVisible()
      await expect(finder.getByRole('status')).toContainText('第 3／3 筆')
      await expect(marker).toHaveText('手機入場憑證請調高亮度')
      expect(new URL(page.url()).searchParams.get('draft')).toBeNull()
      await use(open)
      await expect(page.locator('#workspace-title')).toHaveText(draft)
      await expect(
        page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="phone-step"]'),
      ).toHaveAttribute('data-sigil-selected', '1')
      await expect(page.locator('.sigil-canvas-wrap')).toHaveAttribute('data-device', 'mobile')
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })

    test('兩側可獨立定位文字命中，切換比較稿後保留未儲存的目前草稿', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const phrase = '城市創作空間'
      const draft = '週末版畫活動'
      const alternate = `${phrase}夏季班`
      const key = 'sigil-demo-activity-page-v1:' + draft
      const editedTitle = `由${phrase}主辦的春日活動`
      await seedLocalDrafts(page, [alternate])
      await page.addInitScript(
        ({ key, phrase }) => {
          const doc: SigilDoc = {
            version: 1,
            root: {
              id: 'workshop',
              type: 'section',
              children: [
                { id: 'introduction', type: 'text', content: `${phrase}的週末課程` },
                { id: 'spacer', type: 'section', style: { 'min-height': '125vh' } },
                {
                  id: 'arrival',
                  type: 'text',
                  content: `請出示${phrase}的電子入場憑證`,
                  hiddenOn: ['desktop', 'tablet'],
                },
              ],
            },
          }
          if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(doc))
        },
        { key, phrase },
      )
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/activity/')
      await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
      await page
        .locator('.sigil-inspector')
        .getByRole('textbox', { name: '內容', exact: true })
        .fill(editedTitle)
      await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
      if (touch) await page.setViewportSize({ width: 320, height: 740 })

      const menu = page.locator('.host-options > summary')
      if (touch) await menu.tap()
      else await menu.press('ArrowDown')
      const nav = page.getByRole('navigation', { name: '本機草稿' })
      await nav.getByRole('combobox', { name: '搜尋欄位' }).selectOption('content')
      const search = nav.getByRole('searchbox', { name: '搜尋草稿' })
      await search.fill(phrase)
      const trigger = nav.getByRole('button', { name: `與「${draft}」比對` })
      await use(trigger)

      const dialog = page.getByRole('dialog', { name: '比對草稿', exact: true })
      const current = dialog.getByRole('group', { name: '目前草稿搜尋結果', exact: true })
      const other = dialog.getByRole('group', { name: '比較稿搜尋結果', exact: true })
      const currentTab = dialog.getByRole('button', { name: '目前草稿', exact: true })
      const otherTab = dialog.getByRole('button', { name: '比較稿', exact: true })
      const marker = (side: string) =>
        dialog
          .locator(`[data-comparison-pane="${side}"]`)
          .frameLocator('iframe')
          .locator('[data-sigil-batch-preview-current]')
      await expect(other.getByRole('status')).toContainText('第 1／2 筆')
      if (touch) {
        await expect(current).toBeHidden()
        await use(currentTab)
        await expect(other).toBeHidden()
      }
      await expect(current.getByRole('status')).toContainText('第 1／3 筆')
      await expect(marker('current')).toHaveText(phrase)
      await use(current.getByRole('button', { name: '下一筆', exact: true }))
      await expect(current.getByRole('status')).toContainText('第 2／3 筆')
      await expect(marker('current')).toHaveText(editedTitle)
      await expect(marker('current')).toBeInViewport()
      if (touch) await use(otherTab)
      await expect(other.getByRole('status')).toContainText('第 1／2 筆')
      await use(other.getByRole('button', { name: '下一筆', exact: true }))
      await expect(marker('other')).toHaveText(`請出示${phrase}的電子入場憑證`)
      await expect(dialog.getByRole('button', { name: '手機', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )

      const select = dialog.getByRole('combobox', { name: '切換比較稿', exact: true })
      await select.selectOption('sigil-demo-activity-page-v1:' + alternate)
      await expect(marker('other')).toHaveText(alternate)
      if (touch) await use(currentTab)
      await expect(current.getByRole('status')).toContainText('第 2／3 筆')
      await expect(marker('current')).toHaveText(editedTitle)
      await expect(marker('current')).toBeInViewport()
      const open = dialog.getByRole('button', { name: '開啟比較稿', exact: true })
      await expect(open).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`compare-search-both-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      await use(dialog.getByRole('button', { name: '返回草稿清單', exact: true }))
      await expect(trigger).toBeFocused()
      await expect(search).toHaveValue(phrase)
      await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
      expect(await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))).toBeNull()
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })

    test('草稿同步捲動依元件對齊，找不到對應段落時保留另一側的位置', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const draft = '春日活動初稿'
      const alternate = '春日活動第二稿'
      const key = 'sigil-demo-activity-page-v1:' + draft
      const alternateKey = 'sigil-demo-activity-page-v1:' + alternate
      await page.addInitScript(
        ({ key, alternateKey }) => {
          function document(height: number, extra?: ComponentNode): SigilDoc {
            const stations: ComponentNode[] = Array.from({ length: 7 }, (_, index) => ({
              id: `station-${index + 1}`,
              type: 'text',
              tagName: 'h2',
              content: `工作站 ${index + 1}`,
              style: {
                height: `${height}px`,
                margin: '0',
                padding: '1rem',
                background: index % 2 ? '#e9f0fc' : '#f5efe5',
              },
            }))
            return {
              version: 1,
              root: {
                id: 'workshop',
                type: 'section',
                children: extra ? [extra, ...stations] : stations,
              },
            }
          }
          localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(document(490)))
          localStorage.setItem(
            key,
            JSON.stringify(
              document(750, {
                id: 'intro-first-draft',
                type: 'text',
                tagName: 'h2',
                content: '初稿專用的入場說明',
                style: { height: '1400px', margin: '0', padding: '1rem' },
              }),
            ),
          )
          localStorage.setItem(alternateKey, JSON.stringify(document(615)))
        },
        { key, alternateKey },
      )
      await page.goto('/activity/')
      const menu = page.locator('.host-options > summary')
      if (touch) await menu.tap()
      else await menu.press('ArrowDown')
      const nav = page.getByRole('navigation', { name: '本機草稿' })
      const trigger = nav.getByRole('button', { name: `與「${draft}」比對` })
      await use(trigger)

      const dialog = page.getByRole('dialog', { name: '比對草稿', exact: true })
      const view = (side: 'current' | 'other') =>
        dialog.locator(
          `[data-comparison-pane="${side}"] .sigil-block-preview-frame [role="region"]`,
        )
      const baseline = view('current')
      const other = view('other')
      const sync = dialog.getByRole('button', { name: '同步捲動', exact: true })
      const warning = dialog.getByText('另一份草稿沒有對應位置。', { exact: true })
      const reading = (pane: Locator) =>
        pane.evaluate((element) => {
          const frame = element.querySelector('iframe')!
          const inner = frame.contentDocument!
          const line = frame.clientHeight / 4
          const section = inner.elementFromPoint(frame.clientWidth / 2, line)?.closest('h2')
          const bounds = section?.getBoundingClientRect()
          return {
            id: section?.dataset.sigilId,
            fraction: bounds ? (line - bounds.top) / bounds.height : 0,
            top: inner.scrollingElement!.scrollTop,
            outer: element.scrollTop,
            height: frame.clientHeight,
          }
        })
      async function aligned() {
        const [current, comparison] = await Promise.all([reading(baseline), reading(other)])
        return (
          !!current.id &&
          current.id === comparison.id &&
          Math.abs(current.fraction - comparison.fraction) < 0.04
        )
      }

      await expect(sync).toBeEnabled()
      await expect(sync).toHaveAttribute('aria-pressed', 'false')
      if (touch) {
        await expect(sync).toBeInViewport({ ratio: 1 })
        expect((await sync.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await use(dialog.getByRole('button', { name: '目前草稿', exact: true }))
      }
      await baseline.press('PageDown')
      const initial = await reading(baseline)
      expect(initial.top).toBeGreaterThan(200)
      expect((await reading(other)).top).toBe(0)
      await use(sync)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      if (touch) await use(dialog.getByRole('button', { name: '比較稿', exact: true }))
      await expect.poll(aligned).toBe(true)
      expect((await reading(baseline)).top).toBe(initial.top)
      expect((await reading(other)).top).toBeGreaterThan(initial.top + 1000)

      const referenceBefore = await reading(other)
      await other.press('PageDown')
      await expect.poll(async () => (await reading(other)).top).toBeGreaterThan(referenceBefore.top)
      await expect.poll(aligned).toBe(true)
      const baselineBeforeMissing = await reading(baseline)
      await other.evaluate((element) => {
        const frame = element.querySelector('iframe')!
        const section = frame.contentDocument!.querySelector('[data-sigil-id="intro-first-draft"]')!
        const scale = frame.getBoundingClientRect().width / frame.offsetWidth
        element.scrollTop += (section.getBoundingClientRect().top + 550) * scale
      })
      await expect.poll(async () => (await reading(other)).id).toBe('intro-first-draft')
      await expect(warning).toBeVisible()
      expect((await reading(baseline)).top).toBe(baselineBeforeMissing.top)

      const select = dialog.getByRole('combobox', { name: '切換比較稿', exact: true })
      await select.selectOption(alternateKey)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await expect(warning).toBeHidden()
      await expect.poll(aligned).toBe(true)
      expect((await reading(baseline)).top).toBe(baselineBeforeMissing.top)
      await use(dialog.getByRole('button', { name: '平板', exact: true }))
      await expect.poll(aligned).toBe(true)
      expect((await reading(baseline)).id).toBe(baselineBeforeMissing.id)
      await other.press('Home')
      await expect
        .poll(async () => ({ current: await reading(baseline), other: await reading(other) }))
        .toMatchObject({ current: { id: 'station-1' }, other: { id: 'station-1' } })
      const alignedAtStart = await reading(baseline)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`linked-draft-reading-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }

      await use(sync)
      const independent = await reading(other)
      await other.press('PageDown')
      await expect.poll(async () => (await reading(other)).top).toBeGreaterThan(independent.top)
      await expect(sync).toHaveAttribute('aria-pressed', 'false')
      expect((await reading(baseline)).top).toBe(alignedAtStart.top)
      await use(dialog.getByRole('button', { name: '返回草稿清單', exact: true }))
      await expect(trigger).toBeFocused()
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })

    test('差異預覽同步捲動會對應同一個圖層', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const name = '長頁比較稿'
      const baselineKey = 'sigil-demo-activity-v1'
      const comparisonKey = 'sigil-demo-activity-page-v1:' + name
      await page.addInitScript(
        ({ baselineKey, comparisonKey }) => {
          function station(id: string, content: string, height: number): ComponentNode {
            return {
              id,
              type: 'text',
              tagName: 'h2',
              content,
              style: { height: height + 'px', margin: '0', background: '#edf2fb' },
            }
          }
          const doc = (height: number, extra?: ComponentNode): SigilDoc => ({
            version: 1,
            root: {
              id: 'event',
              type: 'section',
              children: [
                ...(extra ? [extra] : []),
                ...Array.from({ length: 6 }, (_, i) =>
                  station('station-' + (i + 1), '工作站 ' + (i + 1), height),
                ),
              ],
            },
          })
          if (localStorage.getItem(baselineKey) === null)
            localStorage.setItem(baselineKey, JSON.stringify(doc(520)))
          if (localStorage.getItem(comparisonKey) === null)
            localStorage.setItem(
              comparisonKey,
              JSON.stringify(doc(760, station('intro', '比較稿的入場說明', 1500))),
            )
        },
        { baselineKey, comparisonKey },
      )
      await page.goto('/activity/')
      const menu = page.locator('.host-options > summary')
      if (touch) await menu.tap()
      else await menu.press('ArrowDown')
      await use(page.getByRole('button', { name: `與「${name}」比對`, exact: true }))
      const comparison = page.getByRole('dialog', { name: '比對草稿', exact: true })
      const differences = comparison.getByRole('button', { name: '查看差異', exact: true })
      await expect(differences).toBeEnabled()
      await use(differences)
      const review = page.getByRole('dialog', { name: '草稿差異', exact: true })
      await use(review.getByRole('button', { name: '工作站 1 · 修改', exact: true }))
      const preview = review.getByRole('button', { name: '預覽修改前後', exact: true })
      await use(preview)
      const pane = (index: number) =>
        review
          .locator('.sigil-page-change-preview-panes > section')
          .nth(index)
          .locator('.sigil-block-preview-frame > [role="region"]')
      const before = pane(0)
      const after = pane(1)
      const versions = review.getByRole('group', { name: '預覽版本', exact: true })
      const beforeVersion = versions.getByRole('button', { name: '目前草稿', exact: true })
      const afterVersion = versions.getByRole('button', { name: '比較稿', exact: true })
      const sync = review.getByRole('button', { name: '同步捲動', exact: true })
      const warning = review.getByText('另一側找不到對應的閱讀位置。', { exact: true })
      const reading = (view: Locator) =>
        view.evaluate((element) => {
          const frame = element.querySelector('iframe')!
          const inner = frame.contentDocument!
          const line = frame.clientHeight / 4
          const station = [...inner.querySelectorAll('h2')].find((heading) => {
            const { top, bottom } = heading.getBoundingClientRect()
            return top <= line && bottom > line
          })
          const bounds = station?.getBoundingClientRect()
          return {
            id: station?.dataset.sigilId,
            fraction: bounds ? (line - bounds.top) / bounds.height : 0,
            top: inner.scrollingElement!.scrollTop,
          }
        })
      async function aligned() {
        const [left, right] = await Promise.all([reading(before), reading(after)])
        return !!left.id && left.id === right.id && Math.abs(left.fraction - right.fraction) < 0.04
      }
      async function readSection(view: Locator, id: string, offset = 200) {
        await view.evaluate(
          (element, { id, offset }) => {
            const frame = element.querySelector('iframe')!
            const target = frame.contentDocument!.querySelector(
              `[data-sigil-id="${CSS.escape(id)}"]`,
            )!
            const scale = frame.getBoundingClientRect().width / frame.clientWidth
            element.scrollTop += (target.getBoundingClientRect().top + offset) * scale
          },
          { id, offset },
        )
        await expect.poll(async () => (await reading(view)).id).toBe(id)
      }

      await expect(sync).toHaveAttribute('aria-pressed', 'false')
      await expect(sync).toBeInViewport({ ratio: 1 })
      await expect.poll(async () => (await reading(before)).id).toBe('station-1')
      await expect.poll(async () => (await reading(after)).id).toBe('station-1')
      const otherStart = await reading(after)
      if (touch) await use(beforeVersion)
      await before.press('PageDown')
      const firstReading = await reading(before)
      expect(firstReading.top).toBeGreaterThan(100)
      expect((await reading(after)).top).toBe(otherStart.top)
      await use(sync)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(aligned).toBe(true)
      expect((await reading(before)).top).toBe(firstReading.top)

      if (touch) await use(afterVersion)
      await readSection(after, 'station-3')
      await expect.poll(aligned).toBe(true)
      const devices = review.getByRole('group', { name: '預覽裝置' })
      await use(devices.getByRole('button', { name: '平板', exact: true }))
      await expect.poll(aligned).toBe(true)
      expect((await reading(before)).id).toBe('station-3')
      if (info.project.name === 'chromium') {
        await readSection(after, 'station-3', -24)
        await expect.poll(aligned).toBe(true)
        await page.screenshot({
          path: info.outputPath(`page-differences-sync-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      const beforeMissing = await reading(before)
      await readSection(after, 'intro')
      await expect(warning).toBeVisible()
      expect((await reading(before)).top).toBe(beforeMissing.top)

      await use(review.getByRole('button', { name: '返回欄位差異', exact: true }))
      await use(preview)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await expect(warning).toBeHidden()
      await use(sync)
      await expect(sync).toHaveAttribute('aria-pressed', 'false')
      const frozen = await reading(before)
      const otherBefore = await reading(after)
      await after.press('PageDown')
      await expect.poll(async () => (await reading(after)).top).toBeGreaterThan(otherBefore.top)
      expect((await reading(before)).top).toBe(frozen.top)
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })

    test('草稿差異可篩選變更、預覽對應版面並返回原比對', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const draft = '活動比較稿'
      const unchanged = '相同內容草稿'
      const baselineKey = 'sigil-demo-activity-v1'
      const comparisonKey = 'sigil-demo-activity-page-v1:' + draft
      const unchangedKey = 'sigil-demo-activity-page-v1:' + unchanged
      const initialTitle = '已儲存的活動標題'
      const liveTitle = '尚未儲存的活動標題'
      const nextTitle = '比較稿的活動標題'
      const addedText = '請出示電子入場憑證'
      await page.addInitScript(
        ({
          baselineKey,
          comparisonKey,
          unchangedKey,
          initialTitle,
          liveTitle,
          nextTitle,
          addedText,
        }) => {
          const title: ComponentNode = {
            id: 'activity-title',
            name: '活動標題',
            type: 'text',
            tagName: 'h1',
            content: initialTitle,
          }
          const spacer: ComponentNode = {
            id: 'spacer',
            type: 'section',
            style: { 'min-height': '108vh' },
          }
          const step: ComponentNode = {
            id: 'start-step',
            name: '開場步驟',
            type: 'text',
            content: '先領材料',
          }
          const removed: ComponentNode = {
            id: 'paper-note',
            name: '紙本提醒',
            type: 'text',
            content: '請帶紙本單據',
          }
          const added: ComponentNode = {
            id: 'entry-note',
            name: '電子提醒',
            type: 'text',
            tagName: 'p',
            content: addedText,
          }
          function document(
            headline: string,
            agenda: ComponentNode[],
            details: ComponentNode[],
          ): SigilDoc {
            return {
              version: 1,
              root: {
                id: 'event',
                type: 'section',
                children: [
                  { ...title, content: headline },
                  spacer,
                  { id: 'agenda', name: '活動流程', type: 'section', children: agenda },
                  { id: 'details', name: '活動須知', type: 'section', children: details },
                ],
              },
            }
          }
          localStorage.setItem(
            baselineKey,
            JSON.stringify(document(initialTitle, [step], [removed])),
          )
          localStorage.setItem(
            comparisonKey,
            JSON.stringify(document(nextTitle, [], [step, added])),
          )
          localStorage.setItem(unchangedKey, JSON.stringify(document(liveTitle, [step], [removed])))
        },
        { baselineKey, comparisonKey, unchangedKey, initialTitle, liveTitle, nextTitle, addedText },
      )
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/activity/')
      await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
      await page
        .locator('.sigil-inspector')
        .getByRole('textbox', { name: '內容', exact: true })
        .fill(liveTitle)
      await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
      const original = await page.evaluate((key) => localStorage.getItem(key), baselineKey)
      if (touch) await page.setViewportSize({ width: 320, height: 740 })

      const menu = page.locator('.host-options > summary')
      if (touch) await menu.tap()
      else await menu.press('ArrowDown')
      const nav = page.getByRole('navigation', { name: '本機草稿' })
      await use(nav.getByRole('button', { name: `與「${draft}」比對` }))
      const comparison = page.getByRole('dialog', { name: '比對草稿', exact: true })
      const differences = comparison.getByRole('button', { name: '查看差異', exact: true })
      const originalPreview = comparison.locator('[data-comparison-pane="current"] iframe')
      await originalPreview.evaluate((frame) => frame.setAttribute('data-test-frame', 'original'))
      await expect(differences).toBeInViewport({ ratio: 1 })
      if (touch)
        expect((await differences.boundingBox())!.height).toBeGreaterThanOrEqual(44 - 0.001)
      await use(differences)

      const review = page.getByRole('dialog', { name: '草稿差異', exact: true })
      const filter = review.getByRole('combobox', { name: '變更類型', exact: true })
      const search = review.getByRole('searchbox', { name: '搜尋變更', exact: true })
      const preview = review.getByRole('button', { name: '預覽修改前後', exact: true })
      const back = review.getByRole('button', { name: '返回草稿比對', exact: true })
      const rows = review.getByRole('listitem')
      await expect(search).toBeFocused()
      await expect(review.getByText('目前草稿 · 預設草稿', { exact: true })).toBeVisible()
      await expect(review.getByText(`比較稿 · ${draft}`, { exact: true })).toBeVisible()
      await expect(rows).toHaveCount(4)
      if (info.project.name === 'chromium' && !touch) {
        await page.screenshot({
          path: info.outputPath('draft-differences-list.png'),
          animations: 'disabled',
        })
      }
      const edited = review.getByRole('button', { name: '活動標題 · 修改', exact: true })
      await use(edited)
      await expect(review.locator('dd.sigil-page-change-text')).toHaveText([liveTitle, nextTitle])
      await expect(review.locator('dd.sigil-page-change-text del')).toHaveText('尚未儲存')
      await expect(review.locator('dd.sigil-page-change-text ins')).toHaveText('比較稿')
      await expect(review.getByText(initialTitle, { exact: true })).toBeHidden()
      await expect(
        review.getByRole('checkbox', { name: '採用「內容」', exact: true }),
      ).not.toBeChecked()
      await use(review.getByRole('button', { name: '返回修改清單', exact: true }))
      await expect(edited).toBeFocused()
      await filter.selectOption('moved')
      await expect(rows).toHaveCount(1)
      await expect(rows.first()).toContainText('開場步驟')
      await filter.selectOption('removed')
      await expect(rows).toHaveCount(1)
      await expect(rows.first()).toContainText('紙本提醒')
      await filter.selectOption('added')
      await search.fill('電子入場憑證')
      await expect(rows).toHaveCount(1)
      await use(review.getByRole('button', { name: '電子提醒 · 新增', exact: true }))
      await use(preview)

      const before = review.getByRole('region', { name: '目前草稿', exact: true })
      const after = review.getByRole('region', { name: '比較稿', exact: true })
      const versions = review.getByRole('group', { name: '預覽版本', exact: true })
      if (touch) await use(versions.getByRole('button', { name: '目前草稿', exact: true }))
      await expect(before.getByText(/這個版本沒有該元件/)).toBeVisible()
      if (touch) await use(versions.getByRole('button', { name: '比較稿', exact: true }))
      const marker = after.frameLocator('iframe').locator('[data-sigil-preview-focus="outlined"]')
      await expect(marker).toHaveText(addedText)
      await expect(marker).toBeInViewport()
      await expect(after.locator('iframe')).toHaveCSS('width', touch ? '375px' : '960px')
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`review-draft-differences-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      if (touch) await use(back)
      else {
        await page.keyboard.press('Escape')
        await expect(preview).toBeFocused()
        await page.keyboard.press('Escape')
        await expect(
          review.getByRole('button', { name: '電子提醒 · 新增', exact: true }),
        ).toBeFocused()
        await page.keyboard.press('Escape')
      }
      await expect(review).toBeHidden()
      await expect(differences).toBeFocused()
      await expect(originalPreview).toHaveAttribute('data-test-frame', 'original')

      await comparison
        .getByRole('combobox', { name: '切換比較稿', exact: true })
        .selectOption(unchangedKey)
      await use(differences)
      await expect(
        review.getByRole('status').filter({ hasText: '這兩份草稿的頁面內容相同。' }),
      ).toBeVisible()
      await expect(rows).toHaveCount(0)
      await use(back)

      const compareDraft = comparison.getByRole('combobox', { name: '切換比較稿', exact: true })
      await compareDraft.selectOption(comparisonKey)
      await use(differences)
      await filter.selectOption('added')
      await search.fill('電子入場憑證')
      await use(review.getByRole('button', { name: '電子提醒 · 新增', exact: true }))
      await use(preview)
      await use(review.getByRole('button', { name: '前往目前草稿的容器', exact: true }))
      await expect(review).toBeHidden()
      await expect(comparison).toBeHidden()
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id="details"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      const resume = page.getByRole('button', { name: '返回草稿差異', exact: true })
      await expect(resume).toBeInViewport({ ratio: 1 })
      await use(resume)
      await expect(review.getByRole('heading', { name: '電子提醒' })).toBeFocused()
      await use(review.getByRole('button', { name: '返回修改清單', exact: true }))
      await expect(filter).toHaveValue('added')
      await expect(search).toHaveValue('電子入場憑證')

      await filter.selectOption('edited')
      await search.fill('活動標題')
      await use(edited)
      await use(review.getByRole('button', { name: '回目前草稿編輯', exact: true }))
      await expect(review).toBeHidden()
      await expect(comparison).toBeHidden()
      const title = canvas.locator('[data-sigil-id="activity-title"]')
      await expect(title).toHaveAttribute('data-sigil-selected', '1')
      await expect(title).toBeInViewport()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`draft-review-edit-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      if (touch) {
        await use(page.getByRole('button', { name: '編輯 活動標題', exact: true }))
        const settings = page.locator('[data-compact-panel="settings"]')
        await settings.getByRole('textbox', { name: '內容', exact: true }).fill(nextTitle)
        await use(settings.getByRole('button', { name: '關閉面板' }))
      } else {
        await page
          .locator('.sigil-inspector')
          .getByRole('textbox', { name: '內容', exact: true })
          .fill(nextTitle)
      }
      await expect(title).toHaveText(nextTitle)
      await use(resume)
      await expect(search).toBeFocused()
      await expect(filter).toHaveValue('edited')
      await expect(search).toHaveValue('活動標題')
      await expect(review.getByText('找不到相符的變更。', { exact: true })).toBeVisible()
      await expect(rows).toHaveCount(0)
      await filter.selectOption('all')
      await search.fill('')
      await expect(rows).toHaveCount(3)
      await use(back)
      await use(comparison.getByRole('button', { name: '返回草稿清單', exact: true }))
      await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
      expect(await page.evaluate((key) => localStorage.getItem(key), baselineKey)).toBe(original)
      if (touch) await use(page.getByRole('button', { name: '更多工具', exact: true }))
      await use(page.getByRole('button', { name: '復原', exact: true }))
      await expect(title).toHaveText(liveTitle)
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })

    test('批次採用比較稿欄位會先檢查版本，並可一次復原', async ({ page, context }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toggle = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      const name = '活動核對稿'
      const baselineKey = 'sigil-demo-activity-v1'
      const comparisonKey = 'sigil-demo-activity-page-v1:' + name
      const baselineTitle = '工作坊草稿'
      const revisedTitle = '工作坊定稿'
      const baseline: SigilDoc = {
        version: 1,
        meta: { direction: 'ltr' },
        root: {
          id: 'activity',
          type: 'section',
          children: [
            {
              id: 'title',
              name: '工作坊標題',
              type: 'text',
              tagName: 'h1',
              content: baselineTitle,
            },
            {
              id: 'notice',
              name: '報到提醒',
              type: 'text',
              tagName: 'p',
              content: '請帶紙本票券。',
              style: { 'margin-top': '800px' },
              responsiveStyles: { mobile: { 'font-size': '22px', color: '#123456' } },
              hiddenOn: ['tablet'],
            },
            {
              id: 'locked',
              name: '鎖定公告',
              type: 'text',
              tagName: 'p',
              content: '開門時間為上午九點。',
              locked: true,
            },
          ],
        },
      }
      const comparisonDraft = structuredClone(baseline)
      comparisonDraft.meta!.direction = 'rtl'
      const [nextHeading, nextNotice, nextLocked] = comparisonDraft.root.children!
      nextHeading!.content = '待核對的活動標題'
      nextNotice!.content = '請出示電子入場憑證。'
      nextNotice!.responsiveStyles!.mobile = { 'font-size': '36px', color: '#884400' }
      nextLocked!.content = '開門時間為上午十點。'
      await page.addInitScript(
        ({ baselineKey, comparisonKey, baseline, comparisonDraft }) => {
          if (localStorage.getItem(baselineKey) === null)
            localStorage.setItem(baselineKey, JSON.stringify(baseline))
          if (localStorage.getItem(comparisonKey) === null)
            localStorage.setItem(comparisonKey, JSON.stringify(comparisonDraft))
        },
        { baselineKey, comparisonKey, baseline, comparisonDraft },
      )
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/activity/')
      await use(page.getByRole('button', { name: '手機', exact: true }))
      if (touch) await page.setViewportSize({ width: 320, height: 760 })
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const title = canvas.locator('[data-sigil-id="title"]')
      const notice = canvas.locator('[data-sigil-id="notice"]')
      const direction = canvas.locator('html')
      await expect(notice).toHaveCSS('font-size', '22px')
      await expect(direction).toHaveAttribute('dir', 'ltr')
      const original = await page.evaluate((key) => localStorage.getItem(key), baselineKey)
      const menu = page.locator('.host-options > summary')
      if (touch) await menu.tap()
      else await menu.press('ArrowDown')
      await use(page.getByRole('button', { name: `與「${name}」比對`, exact: true }))
      const comparison = page.getByRole('dialog', { name: '比對草稿', exact: true })
      await use(comparison.getByRole('button', { name: '查看差異', exact: true }))
      const review = page.getByRole('dialog', { name: '草稿差異', exact: true })
      const back = review.getByRole('button', { name: '返回修改清單', exact: true })
      const filter = review.getByRole('combobox', { name: '變更類型', exact: true })
      const search = review.getByRole('searchbox', { name: '搜尋變更', exact: true })
      const checkbox = (field: string) =>
        review.getByRole('checkbox', { name: `採用「${field}」`, exact: true })
      const adopt = review.getByRole('button', { name: '採用所選欄位（3）', exact: true })
      const previewBatch = review.getByRole('button', { name: '預覽整批採用', exact: true })
      const result = review.getByRole('region', { name: '套用所選欄位後', exact: true })
      const row = (name: string) =>
        review.getByRole('button', { name: `${name} · 修改`, exact: true })
      await use(row('鎖定公告'))
      await expect(review.getByRole('checkbox')).toHaveCount(0)
      await use(back)

      async function selectFields(titleValue: string) {
        await search.fill('工作坊標題')
        await use(row('工作坊標題'))
        await expect(review.getByText(titleValue, { exact: true })).toBeVisible()
        await expect(checkbox('內容')).not.toBeChecked()
        await toggle(checkbox('內容'))
        await use(back)
        await search.fill('報到提醒')
        await use(row('報到提醒'))
        await toggle(checkbox('手機樣式 · font-size'))
        await expect(checkbox('手機樣式 · color')).not.toBeChecked()
        await use(back)
        await search.fill('頁面資料')
        await use(row('頁面資料'))
        await toggle(checkbox('閱讀方向'))
        await use(back)
        await filter.selectOption('queued')
        await expect(search).toHaveValue('')
        await expect(review.getByRole('listitem')).toHaveCount(3)
        await expect(review.getByRole('status')).toContainText('已在 3 個項目勾選 3 個欄位。')
        await expect(adopt).toBeEnabled()
      }

      await selectFields(nextHeading!.content!)
      await use(previewBatch)
      await expect(result).toBeVisible()
      await use(back)
      await expect(previewBatch).toBeFocused()
      await expect(filter).toHaveValue('queued')
      await expect(review.getByRole('listitem')).toHaveCount(3)
      await use(previewBatch)
      const writer = await context.newPage()
      let sourceAfter: string
      try {
        await writer.goto('/activity/')
        sourceAfter = await writer.evaluate(
          ({ key, revisedTitle }) => {
            const draft = JSON.parse(localStorage.getItem(key)!) as SigilDoc
            draft.root.children![0]!.content = revisedTitle
            const raw = JSON.stringify(draft)
            localStorage.setItem(key, raw)
            return raw
          },
          { key: comparisonKey, revisedTitle },
        )
        await page.bringToFront()
        await expect(review.getByRole('status')).toContainText('草稿已更新。請重新整理差異')
        await expect(result).toBeHidden()
        await expect(adopt).toBeDisabled()
        await expect(title).toHaveText(baselineTitle)
        await use(review.getByRole('button', { name: '重新整理', exact: true }))
        await expect(filter).toHaveValue('all')
        await expect(review.getByRole('listitem')).toHaveCount(4)
      } finally {
        await writer.close()
      }

      await selectFields(revisedTitle)
      await use(previewBatch)
      const devices = review.getByRole('group', { name: '預覽裝置' })
      const device = (name: string) => devices.getByRole('button', { name, exact: true })
      await use(device('手機'))
      const navigation = review.getByRole('group', { name: '核對勾選圖層' })
      const position = navigation.getByRole('status')
      const previous = navigation.getByRole('button', { name: '上一個勾選圖層' })
      const next = navigation.getByRole('button', { name: '下一個勾選圖層' })
      const versions = review.getByRole('group', { name: '預覽版本', exact: true })
      const beforeVersion = versions.getByRole('button', { name: '目前草稿', exact: true })
      const afterVersion = versions.getByRole('button', { name: '套用所選欄位後', exact: true })
      const beforeRegion = review.getByRole('region', { name: '目前草稿', exact: true })
      const before = beforeRegion.frameLocator('iframe')
      const after = result.frameLocator('iframe')
      const scrollTop = (frame: typeof before) =>
        frame
          .locator('html')
          .evaluate((root) => root.ownerDocument.scrollingElement?.scrollTop ?? 0)
      const active = '[data-sigil-batch-preview-current]'
      await expect(position).toHaveText('第 1／2 個 工作坊標題')
      await expect(previous).toBeDisabled()
      if (touch) {
        await expect(afterVersion).toHaveAttribute('aria-pressed', 'true')
        await expect(beforeRegion).toBeHidden()
        await use(beforeVersion)
        await expect(result).toBeHidden()
      }
      await expect(before.locator(active)).toHaveText(baselineTitle)
      if (touch) await use(afterVersion)
      await expect(after.locator(active)).toHaveText(revisedTitle)
      await use(next)
      await expect(position).toHaveText('第 2／2 個 報到提醒')
      await expect(next).toBeDisabled()
      for (const [pane, version] of [
        [before, beforeVersion],
        [after, afterVersion],
      ] as const) {
        if (touch) await use(version)
        await expect(pane.locator(active)).toHaveText('請帶紙本票券。')
        await expect.poll(() => scrollTop(pane)).toBeGreaterThan(200)
      }
      if (touch) {
        const afterScroll = await scrollTop(after)
        await use(beforeVersion)
        await beforeRegion.getByRole('region').press('Home')
        await expect.poll(() => scrollTop(before)).toBe(0)
        await use(afterVersion)
        await expect.poll(() => scrollTop(after)).toBe(afterScroll)
        await use(beforeVersion)
        await expect.poll(() => scrollTop(before)).toBe(0)
        await use(afterVersion)
      } else {
        await expect(versions).toBeHidden()
      }
      await use(device('平板'))
      await expect(position).toHaveText('第 2／2 個 報到提醒')
      const unavailable = review
        .getByText('在這個裝置的預覽中無法定位此圖層。', { exact: true })
        .filter({ visible: true })
      await expect(unavailable).toHaveCount(touch ? 1 : 2)
      await expect(after.locator(active)).toHaveCount(0)
      await use(device('手機'))
      await expect(after.locator(active)).toHaveText('請帶紙本票券。')
      await expect(unavailable).toHaveCount(0)
      await use(previous)
      await expect(position).toHaveText('第 1／2 個 工作坊標題')
      await expect(after.locator(active)).toHaveText(revisedTitle)
      await use(next)
      if (touch) await use(beforeVersion)
      await expect(before.getByRole('heading', { name: baselineTitle, exact: true })).toHaveCount(1)
      await expect(before.getByText('請帶紙本票券。', { exact: true })).toHaveCSS(
        'font-size',
        '22px',
      )
      if (touch) await use(afterVersion)
      await expect(after.getByRole('heading', { name: revisedTitle, exact: true })).toHaveCount(1)
      const projectedNotice = after.getByText('請帶紙本票券。', { exact: true })
      await expect(projectedNotice).toHaveCSS('font-size', '36px')
      await expect(projectedNotice).toHaveCSS('color', 'rgb(18, 52, 86)')
      await expect(after.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(after.locator('[data-sigil-preview-focus="outlined"]')).toHaveCount(2)
      const syncPreview = review.getByRole('button', { name: '同步捲動', exact: true })
      await use(syncPreview)
      const editLayer = review.getByRole('button', { name: '調整此圖層勾選', exact: true })
      await expect(editLayer).toBeInViewport({ ratio: 1 })
      await use(editLayer)
      await expect(review.getByRole('heading', { name: '報到提醒', exact: true })).toBeFocused()
      await expect(result).toBeHidden()
      await expect(checkbox('手機樣式 · font-size')).toBeChecked()
      await toggle(checkbox('手機樣式 · font-size'))
      await toggle(checkbox('手機樣式 · color'))
      await expect(adopt).toBeHidden()
      await use(review.getByRole('button', { name: '返回整批預覽', exact: true }))
      await expect(editLayer).toBeFocused()
      await expect(device('手機')).toHaveAttribute('aria-pressed', 'true')
      await expect(syncPreview).toHaveAttribute('aria-pressed', 'true')
      await expect(position).toHaveText('第 2／2 個 報到提醒')
      await expect(after.locator(active)).toHaveText('請帶紙本票券。')
      await expect(projectedNotice).toHaveCSS('font-size', '22px')
      await expect(projectedNotice).toHaveCSS('color', 'rgb(136, 68, 0)')
      await expect(after.getByRole('heading', { name: revisedTitle, exact: true })).toHaveCount(1)
      await expect(after.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(title).toHaveText(baselineTitle)
      await expect(notice).toHaveCSS('font-size', '22px')
      await expect(direction).toHaveAttribute('dir', 'ltr')
      await expect(adopt).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`preview-batch-edit-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      await use(editLayer)
      await toggle(checkbox('手機樣式 · color'))
      await use(review.getByRole('button', { name: '返回整批預覽', exact: true }))
      await expect(navigation).toBeHidden()
      await expect(after.locator('[data-sigil-preview-focus="outlined"]')).toHaveText(revisedTitle)
      await expect(projectedNotice).toHaveCSS('color', 'rgb(18, 52, 86)')
      await use(back)
      await expect(filter).toHaveValue('queued')
      await expect(row('報到提醒')).toBeHidden()
      await filter.selectOption('all')
      await use(row('報到提醒'))
      await toggle(checkbox('手機樣式 · color'))
      await use(back)
      await use(previewBatch)
      await use(adopt)
      await expect(review.getByRole('status')).toContainText('已採用 3 個欄位。可用「復原」撤回。')
      await expect(title).toHaveText(revisedTitle)
      await expect(notice).toHaveText('請帶紙本票券。')
      await expect(notice).toHaveCSS('color', 'rgb(136, 68, 0)')
      await expect(notice).toHaveCSS('font-size', '22px')
      await expect(direction).toHaveAttribute('dir', 'rtl')
      await expect(canvas.locator('[data-sigil-id="locked"]')).toHaveText('開門時間為上午九點。')
      await use(review.getByRole('button', { name: '返回草稿比對', exact: true }))
      const updated = comparison.locator('[data-comparison-pane="current"]').frameLocator('iframe')
      await expect(updated.getByRole('heading', { name: revisedTitle, exact: true })).toHaveCount(1)
      await use(comparison.getByRole('button', { name: '返回草稿清單', exact: true }))
      await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
      expect(await page.evaluate((key) => localStorage.getItem(key), baselineKey)).toBe(original)
      expect(await page.evaluate((key) => localStorage.getItem(key), comparisonKey)).toBe(
        sourceAfter!,
      )
      if (touch) {
        await menu.tap()
        await use(page.getByRole('button', { name: '更多工具', exact: true }))
      }
      await use(page.getByRole('button', { name: '復原', exact: true }))
      await expect(title).toHaveText(baselineTitle)
      await expect(notice).toHaveCSS('font-size', '22px')
      await expect(notice).toHaveCSS('color', 'rgb(18, 52, 86)')
      await expect(direction).toHaveAttribute('dir', 'ltr')
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })

    test('整批預覽可搜尋並跳至同名的勾選圖層', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toggle = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      const name = '提醒比較稿'
      const baselineKey = 'sigil-demo-activity-v1'
      const comparisonKey = 'sigil-demo-activity-page-v1:' + name
      await page.addInitScript(
        ({ baselineKey, comparisonKey }) => {
          const note = (id: string, content: string, name = '提醒'): ComponentNode => ({
            id,
            name,
            type: 'text',
            tagName: 'p',
            content,
          })
          const section = (id: string, name: string, children: ComponentNode[]): ComponentNode => ({
            id,
            name,
            type: 'section',
            children,
            style: { 'min-height': '280px' },
          })
          const draft = (prefix: string): SigilDoc => ({
            version: 1,
            root: {
              id: 'event',
              type: 'section',
              children: [
                section('desk', '報到區', [
                  note('desk-note', prefix + '報到說明'),
                  note('arrival-note', prefix + '入場證明'),
                ]),
                section('venue', '現場區', [
                  note('venue-note', prefix + '現場說明'),
                  note('staff-note', prefix + '工作人員公告', '工作人員提醒'),
                ]),
              ],
            },
          })
          if (localStorage.getItem(baselineKey) === null)
            localStorage.setItem(baselineKey, JSON.stringify(draft('原')))
          if (localStorage.getItem(comparisonKey) === null)
            localStorage.setItem(comparisonKey, JSON.stringify(draft('新')))
        },
        { baselineKey, comparisonKey },
      )
      await page.goto('/activity/')
      const stored = () => page.evaluate((key) => localStorage.getItem(key), baselineKey)
      const original = await stored()
      const menu = page.locator('.host-options > summary')
      if (touch) await menu.tap()
      else await menu.press('ArrowDown')
      await use(page.getByRole('button', { name: `與「${name}」比對`, exact: true }))
      const compare = page.getByRole('dialog', { name: '比對草稿', exact: true })
      const differences = compare.getByRole('button', { name: '查看差異', exact: true })
      await expect(differences).toBeEnabled()
      await use(differences)
      const review = page.getByRole('dialog', { name: '草稿差異', exact: true })
      const back = review.getByRole('button', { name: '返回修改清單', exact: true })
      const match = review.getByRole('button', { name: '提醒 · 修改', exact: true })
      const desk = match.filter({ hasText: '報到區' })
      for (const row of [desk.nth(0), desk.nth(1), match.filter({ hasText: '現場區' })]) {
        await use(row)
        await toggle(review.getByRole('checkbox', { name: '採用「內容」', exact: true }))
        await use(back)
      }
      await use(review.getByRole('button', { name: '預覽整批採用', exact: true }))
      const jump = review.getByRole('button', { name: '跳至圖層', exact: true })
      const versions = review.getByRole('group', { name: '預覽版本', exact: true })
      const beforeVersion = versions.getByRole('button', { name: '目前草稿', exact: true })
      const afterVersion = versions.getByRole('button', { name: '套用所選欄位後', exact: true })
      const search = review.getByRole('search', { name: '跳至圖層', exact: true })
      const query = search.getByRole('searchbox', { name: '搜尋名稱、區段或元件 ID' })
      const active = '[data-sigil-batch-preview-current]'
      const before = review
        .getByRole('region', { name: '目前草稿', exact: true })
        .frameLocator('iframe')
      const after = review
        .getByRole('region', { name: '套用所選欄位後', exact: true })
        .frameLocator('iframe')
      await expect(jump).toBeInViewport({ ratio: 1 })
      await use(jump)
      await expect(query).toBeFocused()
      await expect(query).toHaveAttribute('placeholder', '名稱、區段、ID')
      await expect(search.getByRole('button', { name: /報到區.*desk-note/ })).toBeVisible()
      await expect(search.getByRole('button', { name: /報到區.*arrival-note/ })).toBeVisible()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`preview-batch-jump-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      await query.fill('staff-note')
      await expect(search.getByRole('status')).toHaveText('勾選的圖層中找不到相符項目。')
      await query.fill('現場區　提醒')
      const venue = search.getByRole('button', { name: /現場區.*提醒/ })
      if (touch) await venue.tap()
      else {
        await query.press('ArrowDown')
        await expect(venue).toBeFocused()
        await venue.press('Enter')
      }
      await expect(search).toBeHidden()
      await expect(jump).toBeFocused()
      if (touch) await use(beforeVersion)
      await expect(before.locator(active)).toHaveText('原現場說明')
      if (touch) await use(afterVersion)
      await expect(after.locator(active)).toHaveText('新現場說明')
      await use(
        review.getByRole('group', { name: '預覽裝置' }).getByRole('button', { name: '平板' }),
      )
      await use(jump)
      await query.fill('DESK-NOTE')
      if (touch) await search.getByRole('button', { name: /報到區.*desk-note/ }).tap()
      else await query.press('Enter')
      if (touch) await use(beforeVersion)
      await expect(before.locator(active)).toHaveText('原報到說明')
      if (touch) await use(afterVersion)
      await expect(after.locator(active)).toHaveText('新報到說明')

      await use(jump)
      if (touch) await search.getByRole('button', { name: '關閉搜尋' }).tap()
      else await query.press('Escape')
      await expect(jump).toBeFocused()
      await expect(search).toBeHidden()
      await expect(after.locator(active)).toHaveText('新報到說明')
      expect(await stored()).toBe(original)
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })

    test('草稿比較可保留並採用段落中的一處改動', async ({ page }) => {
      const errors = await prepareDemo(page)
      const name = '報到提醒比較稿'
      const baselineKey = 'sigil-demo-activity-v1'
      const comparisonKey = `sigil-demo-activity-page-v1:${name}`
      const before = 'Doors open at noon. Collect a badge at registration.'
      const after = 'Doors open at dusk. Collect a wristband at registration.'
      const revisedTime = 'twilight'
      const expected = before.replace('noon', revisedTime)
      await page.addInitScript(
        ({ baselineKey, comparisonKey, before, after }) => {
          const document = (content: string): SigilDoc => ({
            version: 1,
            root: {
              id: 'event',
              type: 'section',
              children: [{ id: 'notice', name: '報到提醒', type: 'text', tagName: 'p', content }],
            },
          })
          if (localStorage.getItem(baselineKey) === null)
            localStorage.setItem(baselineKey, JSON.stringify(document(before)))
          if (localStorage.getItem(comparisonKey) === null)
            localStorage.setItem(comparisonKey, JSON.stringify(document(after)))
        },
        { baselineKey, comparisonKey, before, after },
      )
      await page.goto('/activity/')
      const use = (control: Locator, key = 'Enter') => (touch ? control.tap() : control.press(key))
      const button = (scope: Locator | Page, name: string) =>
        scope.getByRole('button', { name, exact: true })
      const menu = page.locator('.host-options > summary')
      if (touch) await menu.tap()
      else await menu.press('ArrowDown')
      await use(button(page, `與「${name}」比對`))
      const comparison = page.getByRole('dialog', { name: '比對草稿', exact: true })
      await use(button(comparison, '查看差異'))
      const review = page.getByRole('dialog', { name: '草稿差異', exact: true })
      await use(button(review, '報到提醒 · 修改'))
      const choices = review.locator('.sigil-page-change-text-parts')
      const first = choices.getByRole('checkbox', { name: '改動 1，noon → dusk', exact: true })
      const second = choices.getByRole('checkbox', {
        name: '改動 2，badge → wristband',
        exact: true,
      })
      await use(choices.locator('summary'))
      await use(first, 'Space')
      await expect(first).toBeChecked()
      await expect(second).not.toBeChecked()
      const content = review.getByRole('checkbox', { name: '採用「內容」', exact: true })
      await expect(content).toHaveJSProperty('indeterminate', true)
      await use(button(review, '回目前草稿編輯'))
      await expect(review).toBeHidden()
      await use(button(page, '返回草稿差異'))
      await expect(first).toBeChecked()
      await expect(second).not.toBeChecked()

      await use(button(review, '回目前草稿編輯'))
      await page.evaluate(
        ({ comparisonKey, revisedTime }) => {
          const revised = JSON.parse(localStorage.getItem(comparisonKey)!) as SigilDoc
          const notice = revised.root.children![0]!
          notice.content = notice.content!.replace('dusk', revisedTime)
          localStorage.setItem(comparisonKey, JSON.stringify(revised))
        },
        { comparisonKey, revisedTime },
      )
      await use(button(page, '返回草稿差異'))
      await expect(review.getByRole('status')).toContainText(
        '有 1 個欄位已變更或無法採用，已取消勾選。',
      )
      await expect(content).toHaveJSProperty('indeterminate', false)
      await use(choices.locator('summary'))
      const revised = choices.getByRole('checkbox', {
        name: `改動 1，noon → ${revisedTime}`,
        exact: true,
      })
      await expect(revised).not.toBeChecked()
      await use(revised, 'Space')

      await use(button(review, '預覽整批採用'))
      const pane = '套用所選欄位後'
      if (touch) await use(button(review, pane))
      await expect(
        review
          .getByRole('region', { name: pane, exact: true })
          .frameLocator('iframe')
          .locator('[data-sigil-id="notice"]'),
      ).toHaveText(expected)
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="notice"]')
      await expect(live).toHaveText(before)
      await use(button(review, '採用所選欄位（1）'))
      await expect(live).toHaveText(expected)
      await expect(review.getByRole('status')).toContainText('已採用 1 個欄位。')
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })

    test('返回草稿差異可保留仍有效的欄位勾選', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toggle = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      const name = '活動版面比較稿'
      const baselineKey = 'sigil-demo-activity-v1'
      const comparisonKey = 'sigil-demo-activity-page-v1:' + name
      const localTitle = '畫布上重新編的標題'
      const updatedNotice = '比較稿更新的入場提醒'
      await page.addInitScript(
        ({ baselineKey, comparisonKey }) => {
          const title: ComponentNode = {
            id: 'title',
            name: '活動標題',
            type: 'text',
            tagName: 'h1',
            content: '週末版畫活動',
            style: { 'font-size': '23px' },
          }
          const notice: ComponentNode = {
            id: 'notice',
            name: '入場提醒',
            type: 'text',
            tagName: 'p',
            content: '請出示紙本票券。',
          }
          const doc = (direction: 'ltr' | 'rtl', children: ComponentNode[]): SigilDoc => ({
            version: 1,
            meta: { direction },
            root: { id: 'event', type: 'section', children },
          })
          if (localStorage.getItem(baselineKey) === null)
            localStorage.setItem(baselineKey, JSON.stringify(doc('ltr', [title, notice])))
          if (localStorage.getItem(comparisonKey) === null)
            localStorage.setItem(
              comparisonKey,
              JSON.stringify(
                doc('rtl', [
                  { ...title, content: '比較稿的活動標題', style: { 'font-size': '31px' } },
                  { ...notice, content: '請出示電子票券。' },
                ]),
              ),
            )
        },
        { baselineKey, comparisonKey },
      )
      await page.goto('/activity/')
      const original = await page.evaluate((key) => localStorage.getItem(key), baselineKey)
      const menu = page.locator('.host-options > summary')
      if (touch) await menu.tap()
      else await menu.press('ArrowDown')
      await use(page.getByRole('button', { name: `與「${name}」比對`, exact: true }))
      const comparison = page.getByRole('dialog', { name: '比對草稿', exact: true })
      await use(comparison.getByRole('button', { name: '查看差異', exact: true }))
      const review = page.getByRole('dialog', { name: '草稿差異', exact: true })
      const back = review.getByRole('button', { name: '返回修改清單', exact: true })
      const filter = review.getByRole('combobox', { name: '變更類型', exact: true })
      const edit = review.getByRole('button', { name: '回目前草稿編輯', exact: true })
      const resume = page.getByRole('button', { name: '返回草稿差異', exact: true })
      const checkbox = (field: string) =>
        review.getByRole('checkbox', { name: `採用「${field}」`, exact: true })
      const row = (name: string) =>
        review.getByRole('button', { name: `${name} · 修改`, exact: true })
      const titleContent = checkbox('內容')
      const titleSize = checkbox('桌面樣式 · font-size')
      await use(row('活動標題'))
      await toggle(titleContent)
      await toggle(titleSize)
      await use(back)
      await use(row('入場提醒'))
      await toggle(checkbox('內容'))
      await use(back)
      await use(row('頁面資料'))
      await toggle(checkbox('閱讀方向'))
      await use(back)
      await filter.selectOption('queued')
      await use(row('活動標題'))
      const preview = review.getByRole('button', { name: '預覽修改前後', exact: true })
      const widthTrigger = review.getByRole('button', { name: /^預覽寬度 \(/ })
      const widthDialog = page.getByRole('dialog', { name: '預覽寬度', exact: true })
      await use(preview)
      await use(widthTrigger)
      await widthDialog.getByRole('spinbutton', { name: '寬度（px）', exact: true }).fill('1040')
      await use(widthDialog.getByRole('button', { name: '套用', exact: true }))
      await expect(widthTrigger).toHaveAccessibleName('預覽寬度 (1040 px)')
      await use(edit)
      await expect(review).toBeHidden()
      await expect(page.locator('#draft-review-return-status')).toHaveText('已勾選 4 個欄位。')
      await expect(resume).toBeInViewport({ ratio: 1 })

      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const title = canvas.locator('[data-sigil-id="title"]')
      const notice = canvas.locator('[data-sigil-id="notice"]')
      await expect(title).toHaveAttribute('data-sigil-selected', '1')
      if (touch) {
        await use(page.getByRole('button', { name: '編輯 活動標題', exact: true }))
        const settings = page.locator('[data-compact-panel="settings"]')
        await settings.getByRole('textbox', { name: '內容', exact: true }).fill(localTitle)
        await use(settings.getByRole('button', { name: '關閉面板' }))
      } else
        await page
          .locator('.sigil-inspector')
          .getByRole('textbox', { name: '內容', exact: true })
          .fill(localTitle)
      await expect(title).toHaveText(localTitle)
      const revisedComparison = await page.evaluate(
        ({ key, text }) => {
          const draft = JSON.parse(localStorage.getItem(key)!) as SigilDoc
          draft.root.children!.find(({ id }) => id === 'notice')!.content = text
          const saved = JSON.stringify(draft)
          localStorage.setItem(key, saved)
          return saved
        },
        { key: comparisonKey, text: updatedNotice },
      )

      await use(resume)
      await expect(review.getByRole('heading', { name: '活動標題', exact: true })).toBeFocused()
      await expect(review.getByRole('status')).toContainText(
        '有 2 個欄位已變更或無法採用，已取消勾選。',
      )
      await expect(titleContent).not.toBeChecked()
      await expect(titleSize).toBeChecked()
      await use(preview)
      await expect(widthTrigger).toHaveAccessibleName('預覽寬度 (1040 px)')
      for (const frame of await review.locator('iframe').all())
        await expect(frame).toHaveCSS('width', '1040px')
      await use(review.getByRole('button', { name: '返回欄位差異', exact: true }))
      const adopt = review.getByRole('button', { name: '採用所選欄位（2）', exact: true })
      await expect(adopt).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`retained-draft-fields-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      await use(back)
      await expect(filter).toHaveValue('queued')
      await expect(review.getByRole('listitem')).toHaveCount(2)
      await expect(row('頁面資料')).toBeVisible()
      await expect(row('入場提醒')).toBeHidden()
      await use(adopt)
      await expect(review.getByRole('status')).toContainText('已採用 2 個欄位。')
      await expect(title).toHaveCSS('font-size', '31px')
      await expect(title).toHaveText(localTitle)
      await expect(notice).toHaveText('請出示紙本票券。')
      await expect(canvas.locator('html')).toHaveAttribute('dir', 'rtl')
      await use(review.getByRole('button', { name: '返回草稿比對', exact: true }))
      await use(comparison.getByRole('button', { name: '返回草稿清單', exact: true }))
      if (touch) {
        if ((await page.locator('.host-options').getAttribute('open')) !== null) await menu.tap()
        await use(page.getByRole('button', { name: '更多工具', exact: true }))
      }
      await use(page.getByRole('button', { name: '復原', exact: true }))
      await expect(title).toHaveCSS('font-size', '23px')
      await expect(title).toHaveText(localTitle)
      await expect(canvas.locator('html')).toHaveAttribute('dir', 'ltr')
      expect(await page.evaluate((key) => localStorage.getItem(key), baselineKey)).toBe(original)
      expect(await page.evaluate((key) => localStorage.getItem(key), comparisonKey)).toBe(
        revisedComparison,
      )
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })

    test('採用新增區塊會保留相鄰順序、連結、照片與原先勾選', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toggle = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      const name = '報到版比較稿'
      const baselineKey = 'sigil-demo-activity-v1'
      const comparisonKey = 'sigil-demo-activity-page-v1:' + name
      const photoId = 'adopted-registration-photo'
      await page.addInitScript(
        ({ baselineKey, comparisonKey, photoId }) => {
          const heading: ComponentNode = {
            id: 'intro',
            type: 'text',
            tagName: 'h1',
            name: '活動標題',
            content: '秋日工作坊',
          }
          const local: ComponentNode = {
            id: 'local',
            type: 'text',
            content: '保留的原稿提醒',
            attributes: { id: 'entry' },
          }
          const contact: ComponentNode = {
            id: 'contact',
            type: 'text',
            name: '聯絡資訊',
            content: '聯絡工作人員',
          }
          const carry: ComponentNode = { id: 'carry', type: 'text', content: '已在原稿的內容' }
          const area = (children: ComponentNode[]): ComponentNode => ({
            id: 'info',
            type: 'section',
            name: '活動資訊',
            children,
          })
          const locked = (children: ComponentNode[]): ComponentNode => ({
            id: 'locked-area',
            type: 'section',
            name: '鎖定的區段',
            locked: true,
            children,
          })
          const block: ComponentNode = {
            id: 'entry-block',
            name: '報到區塊',
            type: 'section',
            children: [
              {
                id: 'entry-title',
                type: 'text',
                tagName: 'h2',
                content: '確認入場資格',
                attributes: { id: 'entry' },
              },
              {
                id: 'entry-link',
                type: 'text',
                tagName: 'a',
                content: '跳到報到說明',
                attributes: { href: '#entry' },
              },
              { id: 'entry-picture', type: 'image', attributes: { alt: '報到台照片' } },
            ],
          }
          const queueNotice: ComponentNode = {
            id: 'queue-note',
            name: '排隊提醒',
            type: 'text',
            content: '請依序排隊入場。',
          }
          const footer = (children: ComponentNode[]): ComponentNode => ({
            id: 'closing',
            name: '頁尾資訊',
            type: 'section',
            children,
          })
          const footerLink: ComponentNode = {
            id: 'closing-entry-link',
            name: '報到連結',
            type: 'text',
            tagName: 'a',
            content: '返回報到說明',
            attributes: { href: '#entry' },
          }
          const document = (children: ComponentNode[]): SigilDoc => ({
            version: 1,
            root: { id: 'event', type: 'section', children },
          })
          if (!localStorage.getItem(baselineKey))
            localStorage.setItem(
              baselineKey,
              JSON.stringify(
                document([area([heading, local, contact, carry]), footer([]), locked([])]),
              ),
            )
          if (!localStorage.getItem(comparisonKey))
            localStorage.setItem(
              comparisonKey,
              JSON.stringify({
                format: 'workshop-photos-v1',
                doc: document([
                  area([
                    { ...heading, content: '秋日工作坊報到須知' },
                    block,
                    queueNotice,
                    contact,
                    {
                      id: 'new-group',
                      name: '重新分組',
                      type: 'section',
                      children: [carry],
                    },
                  ]),
                  footer([footerLink]),
                  locked([
                    {
                      id: 'new-locked',
                      name: '新增的鎖定公告',
                      type: 'text',
                      content: '活動開始前十分鐘開門',
                    },
                  ]),
                ]),
                photoRefs: [['entry-picture', photoId]],
              }),
            )
        },
        { baselineKey, comparisonKey, photoId },
      )
      await page.goto('/activity/')
      const setPhotoAvailable = (available: boolean) =>
        page.evaluate(
          async ({ photoId, available }) => {
            const bitmap = document.createElement('canvas')
            bitmap.width = 20
            bitmap.height = 16
            const context = bitmap.getContext('2d')!
            context.fillStyle = '#5743c1'
            context.fillRect(0, 0, 20, 16)
            const url = bitmap.toDataURL('image/png')
            const db = await new Promise<IDBDatabase>((resolve, reject) => {
              const request = indexedDB.open('sigil-workshop-photos', 2)
              request.onupgradeneeded = () => {
                request.result
                  .createObjectStore('photos', { keyPath: 'id' })
                  .createIndex('size', 'size')
              }
              request.onsuccess = () => resolve(request.result)
              request.onerror = () => reject(request.error)
            })
            try {
              await new Promise<void>((resolve, reject) => {
                const write = db.transaction('photos', 'readwrite')
                const photos = write.objectStore('photos')
                if (available)
                  photos.put({
                    id: photoId,
                    url,
                    name: '報到台照片.png',
                    mimeType: 'image/png',
                    size: atob(url.split(',')[1]!).length,
                    width: 20,
                    height: 16,
                  })
                else photos.delete(photoId)
                write.oncomplete = () => resolve()
                write.onabort = () => reject(write.error)
              })
            } finally {
              db.close()
            }
          },
          { photoId, available },
        )
      await setPhotoAvailable(true)

      const original = await page.evaluate((key) => localStorage.getItem(key), baselineKey)
      const comparisonRaw = await page.evaluate((key) => localStorage.getItem(key), comparisonKey)
      const menu = page.locator('.host-options > summary')
      if (touch) await menu.tap()
      else await menu.press('ArrowDown')
      await use(page.getByRole('button', { name: `與「${name}」比對`, exact: true }))
      const comparison = page.getByRole('dialog', { name: '比對草稿', exact: true })
      const differences = comparison.getByRole('button', { name: '查看差異', exact: true })
      await expect(differences).toBeEnabled()
      await use(differences)
      const review = page.getByRole('dialog', { name: '草稿差異', exact: true })
      const back = review.getByRole('button', { name: '返回修改清單', exact: true })
      const adopt = review.getByRole('button', { name: '採用新增區塊', exact: true })
      await use(review.getByRole('button', { name: '活動標題 · 修改', exact: true }))
      await toggle(review.getByRole('checkbox', { name: '採用「內容」', exact: true }))
      await use(back)
      await use(review.getByRole('button', { name: '重新分組 · 新增', exact: true }))
      await expect(review.getByText('這個區塊含有目前草稿已有的元件。')).toBeVisible()
      await expect(adopt).toBeHidden()
      await use(back)
      await use(review.getByRole('button', { name: '新增的鎖定公告 · 新增', exact: true }))
      await expect(review.getByText('目前草稿的插入位置已鎖定。')).toBeVisible()
      await expect(adopt).toBeHidden()
      await use(back)

      await use(review.getByRole('button', { name: '報到區塊 · 新增', exact: true }))
      const placement = review.getByText('將插入「活動資訊」，位於「聯絡資訊」之前。', {
        exact: true,
      })
      await expect(placement).toBeVisible()
      await use(review.getByRole('button', { name: '預覽修改前後', exact: true }))
      await expect(placement).toBeVisible()
      await expect(adopt).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`adopt-draft-block-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await setPhotoAvailable(false)
      await use(adopt)
      await expect(
        review.getByRole('status').filter({ hasText: '請從素材庫加入裝置照片後再存檔' }),
      ).toBeVisible()
      await expect(canvas.locator('[data-sigil-id="entry-block"]')).toHaveCount(0)
      await setPhotoAvailable(true)
      await use(adopt)
      await expect(review.getByRole('status')).toContainText('已採用新增區塊。可用「復原」撤回。')
      await expect(
        review.getByRole('button', { name: '報到區塊 · 新增', exact: true }),
      ).toHaveCount(0)
      await expect(
        review.getByRole('button', { name: '採用所選欄位（1）', exact: true }),
      ).toBeEnabled()
      await use(review.getByRole('button', { name: '返回草稿比對', exact: true }))
      await use(comparison.getByRole('button', { name: '返回草稿清單', exact: true }))
      if (touch) await menu.tap()

      const infoChildren = canvas.locator('[data-sigil-id="info"] > [data-sigil-id]')
      await expect
        .poll(() =>
          infoChildren.evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute('data-sigil-id')),
          ),
        )
        .toEqual(['intro', 'local', 'entry-block', 'contact', 'carry'])
      await expect(canvas.locator('[data-sigil-id="intro"]')).toHaveText('秋日工作坊')
      await expect(canvas.locator('[data-sigil-id="entry-title"]')).toHaveAttribute(
        'id',
        'entry-copy',
      )
      await expect(canvas.locator('[data-sigil-id="entry-link"]')).toHaveAttribute(
        'href',
        '#entry-copy',
      )
      const photo = canvas.locator('[data-sigil-id="entry-picture"]')
      await expect(photo).toHaveJSProperty('naturalWidth', 20)
      expect(await page.evaluate((key) => localStorage.getItem(key), baselineKey)).toBe(original)
      expect(await page.evaluate((key) => localStorage.getItem(key), comparisonKey)).toBe(
        comparisonRaw,
      )

      const more = page.getByRole('button', { name: '更多工具', exact: true })
      const openHistoryControls = async () => {
        if (touch && (await more.getAttribute('aria-expanded')) !== 'true') await use(more)
      }
      await openHistoryControls()
      await use(page.getByRole('button', { name: '復原', exact: true }))
      await expect(canvas.locator('[data-sigil-id="entry-block"]')).toHaveCount(0)
      await expect(canvas.locator('[data-sigil-id="local"]')).toHaveAttribute('id', 'entry')
      await openHistoryControls()
      await use(page.getByRole('button', { name: '重做', exact: true }))
      await expect(photo).toHaveJSProperty('naturalWidth', 20)
      await openHistoryControls()
      await use(page.getByRole('button', { name: '復原', exact: true }))
      await expect(photo).toHaveCount(0)
      if ((await page.locator('.host-options').getAttribute('open')) === null) {
        if (touch) await menu.tap()
        else await menu.press('ArrowDown')
      }
      await use(page.getByRole('button', { name: `與「${name}」比對`, exact: true }))
      await use(differences)
      const selectedBlock = review.getByRole('checkbox', {
        name: '將新增區塊加入整批採用',
        exact: true,
      })
      for (const block of ['報到連結', '排隊提醒', '報到區塊']) {
        await use(review.getByRole('button', { name: `${block} · 新增`, exact: true }))
        await toggle(selectedBlock)
        await expect(selectedBlock).toBeChecked()
        await use(back)
      }
      await use(review.getByRole('button', { name: '活動標題 · 修改', exact: true }))
      await toggle(review.getByRole('checkbox', { name: '採用「內容」', exact: true }))
      await use(back)
      await review.getByRole('combobox', { name: '變更類型', exact: true }).selectOption('queued')
      await expect(review.getByRole('listitem')).toHaveCount(4)
      await use(review.getByRole('button', { name: '排隊提醒 · 新增', exact: true }))
      await use(review.getByRole('button', { name: '前往目前草稿的容器', exact: true }))
      await expect(review).toBeHidden()
      await expect(page.locator('#draft-review-return-status')).toHaveText(
        '已勾選 3 個新增區塊與 1 個欄位。',
      )
      await use(page.getByRole('button', { name: '返回草稿差異', exact: true }))
      await expect(selectedBlock).toBeChecked()
      await use(back)
      await expect(review.getByRole('listitem')).toHaveCount(4)
      const previewBatch = review.getByRole('button', { name: '預覽整批採用', exact: true })
      const applyBatch = review.getByRole('button', { name: '採用所選變更（4）', exact: true })
      await use(previewBatch)
      const beforeBatch = review.frameLocator('iframe').first()
      const afterBatch = review.frameLocator('iframe').last()
      const versions = review.getByRole('group', { name: '預覽版本', exact: true })
      const beforeVersion = versions.getByRole('button', { name: '目前草稿', exact: true })
      const afterVersion = versions.getByRole('button', { name: '套用所選變更後', exact: true })
      await expect(beforeBatch.locator('[data-sigil-id="entry-block"]')).toHaveCount(0)
      await expect(afterBatch.locator('[data-sigil-id="intro"]')).toHaveText('秋日工作坊報到須知')
      await expect(afterBatch.locator('[data-sigil-id="entry-title"]')).toHaveAttribute(
        'id',
        'entry-copy',
      )
      await expect(afterBatch.locator('[data-sigil-id="closing-entry-link"]')).toHaveAttribute(
        'data-preview-link',
        '',
      )
      await use(review.getByRole('button', { name: '下一個勾選圖層', exact: true }))
      if (touch) await use(beforeVersion)
      await expect(review.getByText('這個版本尚無此圖層。', { exact: true })).toBeVisible()
      await expect(afterBatch.locator('[data-sigil-id="entry-block"]')).toHaveAttribute(
        'data-sigil-batch-preview-current',
        '',
      )
      await use(review.getByRole('button', { name: '調整此圖層勾選', exact: true }))
      await expect(selectedBlock).toBeChecked()
      await toggle(selectedBlock)
      await expect(selectedBlock).not.toBeChecked()
      await toggle(selectedBlock)
      await use(review.getByRole('button', { name: '返回整批預覽', exact: true }))
      if (touch) {
        await expect(beforeVersion).toHaveAttribute('aria-pressed', 'true')
        await use(afterVersion)
      }
      await expect(afterBatch.locator('[data-sigil-id="entry-block"]')).toHaveAttribute(
        'data-sigil-batch-preview-current',
        '',
      )
      await expect(canvas.locator('[data-sigil-id="entry-block"]')).toHaveCount(0)
      if (info.project.name === 'chromium')
        await review.screenshot({
          path: info.outputPath(`adopt-draft-batch-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })

      await setPhotoAvailable(false)
      await use(applyBatch)
      await expect(
        review.getByRole('status').filter({ hasText: '請從素材庫加入裝置照片後再存檔' }),
      ).toBeVisible()
      await expect(canvas.locator('[data-sigil-id="closing-entry-link"]')).toHaveCount(0)
      await expect(canvas.locator('[data-sigil-id="intro"]')).toHaveText('秋日工作坊')
      await setPhotoAvailable(true)
      await use(applyBatch)
      await expect(
        review.getByRole('status').filter({ hasText: '已採用 3 個新增區塊與 1 個欄位。' }),
      ).toBeVisible()
      await use(review.getByRole('button', { name: '返回草稿比對', exact: true }))
      await use(comparison.getByRole('button', { name: '返回草稿清單', exact: true }))
      if (touch && (await page.locator('.host-options').getAttribute('open')) !== null)
        await menu.tap()
      await expect
        .poll(() =>
          infoChildren.evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute('data-sigil-id')),
          ),
        )
        .toEqual(['intro', 'local', 'entry-block', 'queue-note', 'contact', 'carry'])
      await expect(
        canvas.locator('[data-sigil-id="closing"] > [data-sigil-id="closing-entry-link"]'),
      ).toHaveAttribute('href', '#entry-copy')
      await openHistoryControls()
      await use(page.getByRole('button', { name: '復原', exact: true }))
      await expect(canvas.locator('[data-sigil-id="entry-block"]')).toHaveCount(0)
      await expect(canvas.locator('[data-sigil-id="queue-note"]')).toHaveCount(0)
      await expect(canvas.locator('[data-sigil-id="closing-entry-link"]')).toHaveCount(0)
      await expect(canvas.locator('[data-sigil-id="intro"]')).toHaveText('秋日工作坊')
      await openHistoryControls()
      await use(page.getByRole('button', { name: '重做', exact: true }))
      await expect(canvas.locator('[data-sigil-id="intro"]')).toHaveText('秋日工作坊報到須知')
      if (touch && (await more.getAttribute('aria-expanded')) === 'true') await use(more)
      await use(page.getByRole('button', { name: '存檔', exact: true }))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      const saved = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)!),
        baselineKey,
      )
      expect(saved.photoRefs).toContainEqual(['entry-picture', photoId])
      await page.reload()
      await expect(photo).toHaveJSProperty('naturalWidth', 20)
      await expect(canvas.locator('[data-sigil-id="entry-link"]')).toHaveAttribute(
        'href',
        '#entry-copy',
      )
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })
    test('採用搬移位置會保留目前草稿的內容並分步復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const name = '搬移版比較稿'
      const baselineKey = 'sigil-demo-activity-v1'
      const comparisonKey = 'sigil-demo-activity-page-v1:' + name
      await page.addInitScript(
        ({ baselineKey, comparisonKey }) => {
          const text = (id: string, name: string): ComponentNode => ({
            id,
            type: 'text',
            tagName: 'p',
            name,
            content: name,
          })
          const section = (id: string, name: string, children: ComponentNode[]): ComponentNode => ({
            id,
            type: 'section',
            name,
            children,
          })
          const schedule = text('registration', '報到卡')
          schedule.content = '目前草稿的報到說明'
          schedule.style = { 'font-size': '22px' }
          const edited = {
            ...schedule,
            content: '比較稿的報到說明',
            style: { 'font-size': '30px' },
          }
          const intro = text('intro', '活動前言')
          const local = text('local', '內部提醒')
          const anchor = text('contact', '聯絡資訊')
          const ordered = [
            text('slot-1', '物品清單'),
            text('slot-2', '紙張'),
            text('slot-3', '油墨'),
            text('slot-4', '圍裙'),
          ]
          const locked = [
            text('before-locked', '開場提醒'),
            { ...text('fixed', '已鎖定提示'), locked: true },
            text('middle', '中場'),
            text('ending', '結束'),
          ]
          const doc = (children: ComponentNode[]): SigilDoc => ({
            version: 1,
            root: { id: 'event', type: 'section', children },
          })
          localStorage.setItem(
            baselineKey,
            JSON.stringify(
              doc([
                section('agenda', '活動流程', [intro, schedule]),
                section('details', '活動須知', [local, anchor]),
                section('supplies', '物品順序', ordered),
                section('locked-list', '固定順序', locked),
                section('outdoor', '戶外區段', [
                  section('indoor', '室內區段', [text('notice', '雨天提醒')]),
                ]),
              ]),
            ),
          )
          localStorage.setItem(
            comparisonKey,
            JSON.stringify(
              doc([
                section('agenda', '活動流程', [intro]),
                section('details', '活動須知', [text('new-sign', '補充指引'), edited, anchor]),
                section('supplies', '物品順序', [...ordered.slice(1), ordered[0]!]),
                section('locked-list', '固定順序', [...locked.slice(1), locked[0]!]),
                section('indoor', '室內區段', [
                  text('notice', '雨天提醒'),
                  section('outdoor', '戶外區段', []),
                ]),
              ]),
            ),
          )
        },
        { baselineKey, comparisonKey },
      )
      await page.goto('/activity/')
      const original = await page.evaluate((key) => localStorage.getItem(key), baselineKey)
      const originalComparison = await page.evaluate(
        (key) => localStorage.getItem(key),
        comparisonKey,
      )
      const menu = page.locator('.host-options > summary')
      const comparison = page.getByRole('dialog', { name: '比對草稿', exact: true })
      const extras = page.locator('.host-options')
      async function openComparison() {
        if ((await extras.getAttribute('open')) === null) {
          if (touch) await menu.tap()
          else await menu.press('ArrowDown')
        }
        await use(page.getByRole('button', { name: `與「${name}」比對`, exact: true }))
        await use(comparison.getByRole('button', { name: '查看差異', exact: true }))
      }
      await openComparison()
      const review = page.getByRole('dialog', { name: '草稿差異', exact: true })
      const filter = review.getByRole('combobox', { name: '變更類型', exact: true })
      const adopt = review.getByRole('button', { name: '採用搬移位置', exact: true })
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const sequence = (id: string) =>
        canvas
          .locator(`[data-sigil-id="${id}"] > [data-sigil-id]`)
          .evaluateAll((elements) =>
            elements.map((element) => element.getAttribute('data-sigil-id')),
          )
      await filter.selectOption('moved')
      await use(review.getByRole('button', { name: '開場提醒 · 搬移', exact: true }))
      await expect(
        review.getByText('目前草稿的鎖定或圖層結構限制了這次搬移。', { exact: true }),
      ).toBeVisible()
      await expect(adopt).toBeHidden()
      const queueMove = review.getByRole('checkbox', {
        name: '將搬移位置加入整批採用',
        exact: true,
      })
      await expect(queueMove).toBeHidden()
      await use(review.getByRole('button', { name: '返回修改清單', exact: true }))

      await use(review.getByRole('button', { name: '報到卡 · 搬移 · 修改', exact: true }))
      const content = review.getByRole('checkbox', { name: '採用「內容」', exact: true })
      if (touch) await content.tap()
      else await content.press('Space')
      await use(review.getByRole('button', { name: '預覽修改前後', exact: true }))
      await expect(
        review.getByText('將移到「活動須知」，位於「聯絡資訊」之前。', { exact: true }),
      ).toBeVisible()
      await expect(adopt).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`adopt-draft-position-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      await use(adopt)
      await expect(review.getByRole('status')).toContainText('已採用搬移位置。可用「復原」撤回。')
      await expect.poll(() => sequence('details')).toEqual(['local', 'registration', 'contact'])
      const card = canvas.locator('[data-sigil-id="registration"]')
      await expect(card).toHaveText('目前草稿的報到說明')
      await expect(card).toHaveCSS('font-size', '22px')
      await filter.selectOption('queued')
      await expect(review.getByRole('button', { name: '報到卡 · 修改', exact: true })).toBeVisible()
      await expect(
        review.getByRole('button', { name: '採用所選欄位（1）', exact: true }),
      ).toBeEnabled()

      await filter.selectOption('moved')
      await use(review.getByRole('button', { name: '物品清單 · 搬移', exact: true }))
      await expect(
        review.getByText('將移到「物品順序」，位於「圍裙」之後。', { exact: true }),
      ).toBeVisible()
      await use(adopt)
      await expect
        .poll(() => sequence('supplies'))
        .toEqual(['slot-2', 'slot-3', 'slot-4', 'slot-1'])
      await use(review.getByRole('button', { name: '返回草稿比對', exact: true }))
      await use(comparison.getByRole('button', { name: '返回草稿清單', exact: true }))
      const more = page.getByRole('button', { name: '更多工具', exact: true })
      async function openHistoryControls() {
        if (touch && (await extras.getAttribute('open')) !== null) await menu.tap()
        if (touch && (await more.getAttribute('aria-expanded')) !== 'true') await use(more)
      }
      const undo = page.getByRole('button', { name: '復原', exact: true })
      await openHistoryControls()
      await use(undo)
      await expect
        .poll(() => sequence('supplies'))
        .toEqual(['slot-1', 'slot-2', 'slot-3', 'slot-4'])
      await expect.poll(() => sequence('details')).toEqual(['local', 'registration', 'contact'])
      await use(undo)
      await expect.poll(() => sequence('agenda')).toEqual(['intro', 'registration'])

      await openComparison()
      const back = review.getByRole('button', { name: '返回修改清單', exact: true })
      const toggle = (checkbox: Locator) => (touch ? checkbox.tap() : checkbox.press('Space'))
      const openChange = (label: string) =>
        use(review.getByRole('button', { name: label, exact: true }))
      await filter.selectOption('moved')
      await openChange('戶外區段 · 搬移')
      await expect(queueMove).toBeHidden()
      await use(back)
      await openChange('室內區段 · 搬移')
      await toggle(queueMove)
      await use(back)
      await openChange('戶外區段 · 搬移')
      await expect(
        review.getByText('可與其他已勾選的位置一起搬移。', { exact: true }),
      ).toBeVisible()
      await toggle(queueMove)
      await use(back)
      await openChange('室內區段 · 搬移')
      await toggle(queueMove)
      await use(back)
      const previewBatch = review.getByRole('button', { name: '預覽整批採用', exact: true })
      await use(previewBatch)
      await expect(review.getByRole('status')).toContainText(
        '無法預覽整批變更，請核對勾選的結構變更。',
      )
      await expect.poll(() => sequence('outdoor')).toEqual(['indoor'])
      await openChange('室內區段 · 搬移')
      await toggle(queueMove)
      await use(back)
      await openChange('物品清單 · 搬移')
      await toggle(queueMove)
      await use(back)
      await openChange('報到卡 · 搬移 · 修改')
      await toggle(queueMove)
      await toggle(content)
      await use(back)
      await filter.selectOption('added')
      await openChange('補充指引 · 新增')
      await toggle(review.getByRole('checkbox', { name: '將新增區塊加入整批採用', exact: true }))
      await use(back)
      await filter.selectOption('queued')
      await expect(review.getByRole('listitem')).toHaveCount(5)
      await openChange('報到卡 · 搬移 · 修改')
      await use(review.getByRole('button', { name: '回目前草稿編輯', exact: true }))
      const returnButton = page.getByRole('button', { name: '返回草稿差異', exact: true })
      await expect(page.locator('#draft-review-return-status')).toHaveText(
        '已勾選 1 個新增區塊、4 筆搬移與 1 個欄位。',
      )
      await use(returnButton)
      await expect(queueMove).toBeChecked()
      await expect(content).toBeChecked()
      await use(back)
      await expect(review.getByRole('listitem')).toHaveCount(5)
      await use(previewBatch)
      const after = review.frameLocator('iframe').last()
      const previewOrder = (id: string) =>
        after
          .locator(`[data-sigil-id="${id}"] > [data-sigil-id]`)
          .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-sigil-id')))
      await expect
        .poll(() => previewOrder('details'))
        .toEqual(['local', 'new-sign', 'registration', 'contact'])
      await expect.poll(() => previewOrder('indoor')).toEqual(['notice', 'outdoor'])
      await expect
        .poll(() => previewOrder('supplies'))
        .toEqual(['slot-2', 'slot-3', 'slot-4', 'slot-1'])
      const previewCard = after.locator('[data-sigil-id="registration"]')
      await expect(previewCard).toHaveText('比較稿的報到說明')
      await expect(previewCard).toHaveCSS('font-size', '22px')
      await expect(card).toHaveText('目前草稿的報到說明')
      await expect.poll(() => sequence('agenda')).toEqual(['intro', 'registration'])
      if (info.project.name === 'chromium') {
        await review.screenshot({
          path: info.outputPath(`adopt-draft-moves-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      await use(review.getByRole('button', { name: '採用所選變更（6）', exact: true }))
      await expect(review.getByRole('status')).toContainText(
        '已採用 1 個新增區塊、4 筆搬移與 1 個欄位。',
      )
      await use(review.getByRole('button', { name: '返回草稿比對', exact: true }))
      await use(comparison.getByRole('button', { name: '返回草稿清單', exact: true }))
      await expect
        .poll(() => sequence('details'))
        .toEqual(['local', 'new-sign', 'registration', 'contact'])
      await expect.poll(() => sequence('indoor')).toEqual(['notice', 'outdoor'])
      await expect(card).toHaveText('比較稿的報到說明')
      await expect(card).toHaveCSS('font-size', '22px')
      await openHistoryControls()
      await use(undo)
      await expect.poll(() => sequence('agenda')).toEqual(['intro', 'registration'])
      await expect.poll(() => sequence('outdoor')).toEqual(['indoor'])
      await expect
        .poll(() => sequence('supplies'))
        .toEqual(['slot-1', 'slot-2', 'slot-3', 'slot-4'])
      await expect(card).toHaveText('目前草稿的報到說明')
      await expect(canvas.locator('[data-sigil-id="new-sign"]')).toHaveCount(0)
      expect(await page.evaluate((key) => localStorage.getItem(key), baselineKey)).toBe(original)
      expect(await page.evaluate((key) => localStorage.getItem(key), comparisonKey)).toBe(
        originalComparison,
      )
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })

    test('從草稿差異預覽移除範圍並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const name = '活動精簡版'
      const baselineKey = 'sigil-demo-activity-v1'
      const comparisonKey = 'sigil-demo-activity-page-v1:' + name
      await page.addInitScript(
        ({ baselineKey, comparisonKey }) => {
          const text = (id: string, name: string): ComponentNode => ({
            id,
            name,
            type: 'text',
            tagName: 'p',
            content: name,
          })
          const section = (id: string, name: string, children: ComponentNode[]): ComponentNode => ({
            id,
            name,
            type: 'section',
            children,
          })
          const retired = section('retired', '舊報到區', [
            { ...text('old-signup', '舊報到說明'), attributes: { id: 'old-signup' } },
            {
              ...text('old-contact', '舊聯絡方式'),
              tagName: 'a',
              attributes: { href: '#old-room' },
            },
          ])
          const locked = section('locked-area', '保護區塊', [
            { ...text('locked-note', '保護中的提示'), locked: true },
          ])
          const moved = text('contact', '聯絡資訊')
          const oldGroup = {
            ...section('old-group', '原聯絡區', [moved]),
            attributes: { id: 'old-room' },
          }
          const link = {
            ...text('shortcut', '跳至報到說明'),
            tagName: 'a',
            attributes: { href: '#old-signup' },
          }
          const title = text('summary', '行前提醒')
          const roomLink = {
            ...text('room-link', '跳至原聯絡區'),
            tagName: 'a',
            attributes: { href: '#old-room' },
          }
          const brokenLink = {
            ...text('broken-link', '舊連結'),
            tagName: 'a',
            attributes: { href: '#before-missing' },
          }
          const replacement = {
            ...text('new-signup', '新版報到說明'),
            attributes: { id: 'old-signup' },
          }
          const doc = (children: ComponentNode[]): SigilDoc => ({
            version: 1,
            root: section('event', '活動頁', [section('main', '活動資訊', children)]),
          })
          localStorage.setItem(
            baselineKey,
            JSON.stringify(doc([title, link, roomLink, brokenLink, retired, locked, oldGroup])),
          )
          localStorage.setItem(
            comparisonKey,
            JSON.stringify(doc([{ ...title, content: '更新後的行前提醒' }, replacement, moved])),
          )
        },
        { baselineKey, comparisonKey },
      )
      await page.goto('/activity/')
      const readDraft = (key: string) => page.evaluate((key) => localStorage.getItem(key), key)
      const original = await readDraft(baselineKey)
      const originalComparison = await readDraft(comparisonKey)
      const menu = page.locator('.host-options > summary')
      const extras = page.locator('.host-options')
      const comparison = page.getByRole('dialog', { name: '比對草稿', exact: true })
      async function openComparison() {
        if ((await extras.getAttribute('open')) === null) {
          if (touch) await menu.tap()
          else await menu.press('ArrowDown')
        }
        await use(page.getByRole('button', { name: `與「${name}」比對`, exact: true }))
        await use(comparison.getByRole('button', { name: '查看差異', exact: true }))
      }
      await openComparison()
      const review = page.getByRole('dialog', { name: '草稿差異', exact: true })
      const filter = review.getByRole('combobox', { name: '變更類型', exact: true })
      const back = review.getByRole('button', { name: '返回修改清單', exact: true })
      const preview = review.getByRole('button', { name: '預覽移除範圍', exact: true })
      const remove = review.getByRole('button', { name: '從目前草稿移除', exact: true })
      const queueRemoval = review.getByRole('checkbox', {
        name: '將移除區塊加入整批採用',
        exact: true,
      })
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const retired = canvas.locator('[data-sigil-id="retired"]')
      await use(review.getByRole('button', { name: '行前提醒 · 修改', exact: true }))
      const content = review.getByRole('checkbox', { name: '採用「內容」', exact: true })
      if (touch) await content.tap()
      else await content.press('Space')
      await use(back)
      await filter.selectOption('removed')
      await use(review.getByRole('button', { name: '保護區塊 · 移除', exact: true }))
      await expect(review.getByText('目前草稿的鎖定或圖層結構限制了這次移除。')).toBeVisible()
      await expect(preview).toBeHidden()
      await expect(queueRemoval).toBeHidden()
      await use(back)
      await use(review.getByRole('button', { name: '原聯絡區 · 移除', exact: true }))
      await expect(review.getByText(/請先採用這些圖層的搬移位置/)).toBeVisible()
      await expect(remove).toBeHidden()
      await expect(queueRemoval).toBeHidden()
      await use(back)

      await use(review.getByRole('button', { name: '舊報到區 · 移除', exact: true }))
      await expect(review.getByText(/從「活動資訊」移除共 3 個圖層/)).toBeVisible()
      await expect(remove).toBeHidden()
      await use(preview)
      const returnToDetail = review.getByRole('button', { name: '返回移除明細', exact: true })
      await use(returnToDetail)
      await expect(preview).toBeFocused()
      await expect(retired).toHaveCount(1)
      await use(preview)

      const navigation = review.getByRole('group', { name: '瀏覽相符變更', exact: true })
      await use(navigation.getByRole('button', { name: '下一筆變更', exact: true }))
      await expect(navigation.getByRole('heading')).toHaveText('保護區塊')
      await expect(remove).toBeHidden()
      await expect(review.getByRole('region', { name: '套用移除後', exact: true })).toBeHidden()
      await use(navigation.getByRole('button', { name: '上一筆變更', exact: true }))
      await expect(navigation.getByRole('heading')).toHaveText('舊報到區')
      await expect(retired).toHaveCount(1)

      const before = review.getByRole('region', { name: '目前草稿', exact: true })
      const after = review.getByRole('region', { name: '套用移除後', exact: true })
      const versions = review.getByRole('group', { name: '預覽版本', exact: true })
      if (touch) await use(versions.getByRole('button', { name: '目前草稿', exact: true }))
      await expect(
        before.frameLocator('iframe').locator('[data-sigil-preview-focus="outlined"]'),
      ).toContainText('舊報到說明')
      if (touch) await use(versions.getByRole('button', { name: '套用移除後', exact: true }))
      await expect(after.getByText(/這個版本沒有該元件/)).toBeVisible()
      const projected = after.frameLocator('iframe')
      await expect(projected.getByText('行前提醒', { exact: true })).toHaveCount(1)
      await expect(projected.getByText('跳至報到說明', { exact: true })).toHaveCount(1)
      await expect(projected.getByText('舊報到說明', { exact: true })).toHaveCount(0)
      await expect(remove).toHaveAccessibleDescription(
        /移除共 3 個圖層.*有 1 處連結或其他參照會失去目標/,
      )
      await expect(remove).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`adopt-draft-removal-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      await use(remove)
      await expect(review.getByRole('status')).toContainText(
        '已從目前草稿移除區塊。可用「復原」撤回。',
      )
      await expect(retired).toHaveCount(0)
      await expect(canvas.locator('[data-sigil-id="locked-note"]')).toHaveCount(1)
      await expect(
        canvas.locator('[data-sigil-id="old-group"] [data-sigil-id="contact"]'),
      ).toHaveCount(1)
      await expect(canvas.locator('[data-sigil-id="shortcut"]')).toHaveAttribute(
        'href',
        '#old-signup',
      )
      await expect(
        review.getByRole('button', { name: '舊報到區 · 移除', exact: true }),
      ).toBeHidden()
      await filter.selectOption('queued')
      await expect(
        review.getByRole('button', { name: '採用所選欄位（1）', exact: true }),
      ).toBeEnabled()
      await use(review.getByRole('button', { name: '返回草稿比對', exact: true }))
      await use(comparison.getByRole('button', { name: '返回草稿清單', exact: true }))
      const more = page.getByRole('button', { name: '更多工具', exact: true })
      const undo = page.getByRole('button', { name: '復原', exact: true })
      async function undoCanvasEdit() {
        if (touch && (await extras.getAttribute('open')) !== null) await menu.tap()
        if (touch && (await more.getAttribute('aria-expanded')) !== 'true') await use(more)
        await use(undo)
      }
      await undoCanvasEdit()
      await expect(retired).toContainText('舊聯絡方式')
      await expect(retired.locator('#old-signup')).toHaveText('舊報到說明')

      await openComparison()
      const openChange = (label: string) =>
        use(review.getByRole('button', { name: label, exact: true }))
      const toggle = (checkbox: Locator) => (touch ? checkbox.tap() : checkbox.press('Space'))
      await openChange('行前提醒 · 修改')
      await toggle(content)
      await use(back)
      await filter.selectOption('moved')
      await openChange('聯絡資訊 · 搬移')
      await toggle(review.getByRole('checkbox', { name: '將搬移位置加入整批採用', exact: true }))
      await use(back)
      await filter.selectOption('added')
      await openChange('新版報到說明 · 新增')
      await toggle(review.getByRole('checkbox', { name: '將新增區塊加入整批採用', exact: true }))
      await use(back)
      await filter.selectOption('removed')
      await openChange('原聯絡區 · 移除')
      await expect(
        review.getByText('可在已勾選的圖層搬出後一併移除。', { exact: true }),
      ).toBeVisible()
      await toggle(queueRemoval)
      await use(back)
      await openChange('舊報到區 · 移除')
      await toggle(queueRemoval)
      await use(review.getByRole('button', { name: '回目前草稿編輯', exact: true }))
      await expect(page.locator('#draft-review-return-status')).toHaveText(
        '已勾選 1 個新增區塊、1 筆搬移、2 筆移除與 1 個欄位。',
      )
      await use(page.getByRole('button', { name: '返回草稿差異', exact: true }))
      await expect(queueRemoval).toBeChecked()
      await use(back)
      await filter.selectOption('queued')
      const apply = review.getByRole('button', { name: '採用所選變更（5）', exact: true })
      await expect(apply).toBeHidden()
      await use(review.getByRole('button', { name: '預覽整批採用', exact: true }))
      await expect(apply).toHaveAccessibleDescription(/將移除 4 個圖層.*會失去目標的參照（1）/)
      const impact = review.locator('summary').filter({ hasText: '會失去目標的參照（1）' })
      await use(impact)
      await expect(review.getByText('活動資訊 › 跳至原聯絡區', { exact: false })).toBeVisible()
      await expect(review.getByText('href="#old-room"', { exact: true })).toBeVisible()
      await use(impact)
      const next = review.getByRole('button', { name: '下一個勾選圖層', exact: true })
      for (let step = 0; step < 3; step++) await use(next)
      await expect(
        review.getByText('此圖層將移除。預覽顯示原本的容器。', { exact: true }),
      ).toBeVisible()
      const finalVersion = review.frameLocator('iframe').last()
      await expect(finalVersion.locator('#old-signup')).toHaveText('新版報到說明')
      await expect(finalVersion.locator('[data-sigil-id="contact"]')).toHaveCount(1)
      await expect(retired).toHaveCount(1)
      if (info.project.name === 'chromium') {
        await review.screenshot({
          path: info.outputPath(`adopt-draft-removal-batch-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      await use(apply)
      await expect(review.getByRole('status')).toContainText(
        '已採用 1 個新增區塊、1 筆搬移、2 筆移除與 1 個欄位。',
      )
      await use(review.getByRole('button', { name: '返回草稿比對', exact: true }))
      await use(comparison.getByRole('button', { name: '返回草稿清單', exact: true }))
      await expect(retired).toHaveCount(0)
      await expect(canvas.locator('[data-sigil-id="old-group"]')).toHaveCount(0)
      await expect(
        canvas.locator('[data-sigil-id="main"] > [data-sigil-id="contact"]'),
      ).toHaveCount(1)
      await expect(canvas.locator('#old-signup')).toHaveText('新版報到說明')
      await expect(canvas.locator('[data-sigil-id="summary"]')).toHaveText('更新後的行前提醒')
      await undoCanvasEdit()
      await expect(retired.locator('#old-signup')).toHaveText('舊報到說明')
      await expect(canvas.locator('#old-room [data-sigil-id="contact"]')).toHaveCount(1)
      await expect(canvas.locator('[data-sigil-id="summary"]')).toHaveText('行前提醒')
      expect(await readDraft(baselineKey)).toBe(original)
      expect(await readDraft(comparisonKey)).toBe(originalComparison)
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })
  })
}

test('同名草稿保留原稿，無效或不存在的網址可返回預設草稿', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const menu = page.locator('.host-options > summary')
  const navigation = page.getByRole('navigation', { name: '本機草稿' })
  const input = navigation.getByRole('textbox', { name: '新草稿名稱' })
  const create = navigation.getByRole('button', { name: '建立並開啟' })
  const name = 'Café 夏季 / 活動'
  const key = 'sigil-demo-activity-page-v1:' + name
  const stored = () => page.evaluate((k) => localStorage.getItem(k), key)
  await menu.click()
  await input.fill('預設草稿')
  await create.press('Enter')
  await expect(navigation.getByRole('status')).toContainText('請輸入')
  await expect(input).toBeFocused()
  await input.fill(name)
  await create.press('Enter')
  await expect(page.locator('#workspace-title')).toHaveText(name)
  const saved = await stored()
  expect(saved).toBeTruthy()
  expect(new URL(page.url()).searchParams.get('draft')).toBe(name)
  await menu.click()
  await input.fill(name.normalize('NFD'))
  await create.press('Enter')
  await expect(navigation.getByRole('status')).toContainText('已有同名草稿')
  expect(await stored()).toBe(saved)
  await expect(input).toBeFocused()
  await page.goto('/activity/?draft=missing-workshop')
  await expect(page.locator('#page-status')).toContainText('找不到這份草稿')
  await expect(page.locator('.sigil-app')).toHaveCount(0)
  await page.goto('/activity/?draft=%0B')
  await expect(page.locator('#page-status')).toContainText('名稱無效')
  await page.getByRole('link', { name: '返回預設草稿' }).click()
  await expect(page.locator('#workspace-title')).toHaveText('秋日設計工作坊')
  await menu.click()
  await expect(navigation.getByRole('link', { name, exact: true })).toBeVisible()
  expect(await stored()).toBe(saved)
  expect(errors).toEqual([])
})

test('等待建立新草稿時仍可編輯原稿，重試會先儲存最新內容', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activity/')
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  const name = '春季體驗場'
  const key = 'sigil-demo-activity-page-v1:' + name
  await page.evaluate(
    (key) =>
      new Promise<void>((ready) => {
        void navigator.locks.request(
          key,
          () =>
            new Promise<void>((release) => {
              window.addEventListener('release-test-draft', () => release(), { once: true })
              ready()
            }),
        )
      }),
    key,
  )
  await page.locator('.host-options > summary').click()
  const navigation = page.getByRole('navigation', { name: '本機草稿' })
  await navigation.getByRole('textbox', { name: '新草稿名稱' }).fill(name)
  const create = navigation.getByRole('button', { name: '建立並開啟' })
  await create.click()
  await expect(create).toBeDisabled()
  const title = '等待期間改好的標題'
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(title)
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await page.evaluate(() => window.dispatchEvent(new Event('release-test-draft')))
  await expect(navigation.getByRole('status')).toContainText('編輯內容又有變更')
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull()
  await create.click()
  await expect(page.locator('#workspace-title')).toHaveText(name)
  expect(await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))).toContain(title)
  expect(errors).toEqual([])
})

test('在同一分頁切換草稿會各自還原畫布和閱讀位置', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const workspace: SigilDoc = {
    version: 1,
    root: {
      id: 'workspace-root',
      type: 'section',
      children: [
        { id: 'space', type: 'section', style: { 'min-height': '150vh' } },
        { id: 'edition', type: 'text', tagName: 'h2', content: '器材清單' },
        {
          id: 'notes',
          type: 'section',
          tagName: 'details',
          children: [
            { id: 'summary', type: 'text', tagName: 'summary', content: '查看說明' },
            {
              id: 'notes-body',
              type: 'text',
              tagName: 'p',
              content: '請於報到前閱讀說明。'.repeat(200),
              style: { height: '250px', overflow: 'auto' },
            },
          ],
        },
        { id: 'end', type: 'section', style: { 'min-height': '170vh' } },
      ],
    },
  }
  const defaultKey = 'sigil-demo-activity-v1'
  const otherName = '進階工作坊'
  const otherKey = 'sigil-demo-activity-page-v1:' + otherName
  await page.addInitScript(
    ({ doc, defaultKey, otherKey }) => {
      if (localStorage.getItem(defaultKey) === null)
        localStorage.setItem(defaultKey, JSON.stringify(doc))
      if (localStorage.getItem(otherKey) === null)
        localStorage.setItem(
          otherKey,
          JSON.stringify({ ...doc, root: { ...doc.root, id: 'other-root' } }),
        )
    },
    { doc: workspace, defaultKey, otherKey },
  )
  await page.goto('/activity/')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const title = frame.getByRole('heading', { name: '器材清單' })
  const width = page.locator('.sigil-viewport-width-trigger')
  const zoom = page.getByRole('combobox', { name: '編輯倍率' })
  const workspaceTitle = page.locator('#workspace-title')
  const menu = page.locator('.host-options > summary')
  const navigation = page.getByRole('navigation', { name: '本機草稿' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  async function setWidth(value: string) {
    await width.press('Enter')
    const slider = page.getByRole('dialog', { name: '畫布寬度' }).getByRole('spinbutton')
    await slider.fill(value)
    await slider.press('Enter')
    await expect(width).toHaveText(value + ' px')
  }
  async function openDraft(name: string) {
    await menu.click()
    await navigation.getByRole('link', { name, exact: true }).click()
    await expect(workspaceTitle).toHaveText(name === '預設草稿' ? '秋日設計工作坊' : name)
  }
  const scroll = () => title.evaluate((el) => el.ownerDocument.defaultView!.scrollY)

  await menu.click()
  await expect(page.locator('#return-to-draft')).toBeHidden()
  await menu.click()
  await setWidth('640')
  await zoom.selectOption('1.25')
  const layer = page.getByRole('treeitem', { name: '器材清單', exact: true })
  await layer.press('Enter')
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  await title.evaluate((el) => el.ownerDocument.defaultView!.scrollTo(0, 230))
  await expect.poll(async () => Math.abs((await scroll()) - 230)).toBeLessThan(1)
  const editScroll = await scroll()
  await openDraft(otherName)
  await expect(title).not.toHaveAttribute('data-sigil-selected')
  await setWidth('460')
  await button('預覽').press('Enter')
  const details = frame.locator('details')
  await details.locator('summary').click()
  await expect(details).toHaveJSProperty('open', true)
  const notes = frame.locator('[data-sigil-id="notes-body"]')
  await notes.evaluate((el) => {
    const win = el.ownerDocument.defaultView!
    win.scrollTo(0, win.scrollY + el.getBoundingClientRect().top - 160)
    el.scrollTop = 160
  })
  const readScroll = await scroll()
  const readNotes = () => notes.evaluate((el) => el.scrollTop)
  expect(readScroll).toBeGreaterThan(0)
  await expect.poll(readNotes).toBe(160)

  const height = () => title.evaluate((el) => el.ownerDocument.defaultView!.innerHeight)
  const readingHeight = await height()
  await menu.click()
  await expect(navigation).toBeVisible()
  await expect.poll(height).toBe(readingHeight)
  await expect.poll(scroll).toBe(readScroll)
  await button('切回「預設草稿」').press('Enter')
  await expect(workspaceTitle).toHaveText('秋日設計工作坊')
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  await expect(width).toHaveText('640 px')
  await expect(zoom).toHaveValue('1.25')
  await expect.poll(async () => Math.abs((await scroll()) - editScroll)).toBeLessThan(1)
  await expect(button('存檔')).toBeDisabled()
  await menu.click()
  await button(`切回「${otherName}」`).click()
  await expect(workspaceTitle).toHaveText(otherName)
  await expect(button('跳至章節')).toBeVisible()
  await expect(width).toHaveText('460 px')
  await expect(details).toHaveJSProperty('open', true)
  await expect.poll(scroll).toBe(readScroll)
  await expect.poll(readNotes).toBe(160)
  await page.reload()
  await expect(button('跳至章節')).toBeVisible()
  await expect(details).toHaveJSProperty('open', true)
  await expect.poll(readNotes).toBe(160)
  await expect(button('存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test('切回上一份草稿時會先保存修改，遇到衝突便停在原稿', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const otherName = '另一場工作坊'
  await seedLocalDrafts(page, [otherName])
  await page.goto('/activity/')
  const menu = page.locator('.host-options > summary')
  const navigation = page.getByRole('navigation', { name: '本機草稿' })
  const workspaceTitle = page.locator('#workspace-title')

  await menu.click()
  await navigation.getByRole('link', { name: otherName, exact: true }).click()
  await expect(workspaceTitle).toHaveText(otherName)
  await menu.click()
  await navigation.getByRole('button', { name: '切回「預設草稿」', exact: true }).click()
  await expect(workspaceTitle).toHaveText('秋日設計工作坊')

  async function editTitle(title: string) {
    await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
    await page.getByRole('textbox', { name: '內容', exact: true }).fill(title)
    await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  }
  const key = 'sigil-demo-activity-v1'
  const title = '切回前已儲存的活動名稱'
  await editTitle(title)
  const returnToOther = navigation.getByRole('button', {
    name: `切回「${otherName}」`,
    exact: true,
  })
  await menu.click()
  await returnToOther.press('Enter')
  await expect(workspaceTitle).toHaveText(otherName)
  const saved = await page.evaluate((key) => localStorage.getItem(key), key)
  expect(saved).toContain(title)
  await menu.click()
  await navigation.getByRole('button', { name: '切回「預設草稿」', exact: true }).click()
  await expect(workspaceTitle).toHaveText(title)

  const unsavedTitle = '存檔衝突後仍可接著編輯'
  await editTitle(unsavedTitle)
  await page.evaluate((key) => localStorage.setItem(key, localStorage.getItem(key)! + ' '), key)
  await menu.click()
  await returnToOther.press('Enter')
  await expect(navigation.getByRole('status')).toContainText('目前草稿未能儲存')
  await expect(page.getByRole('button', { name: '另存目前修改' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: '內容', exact: true })).toHaveValue(unsavedTitle)
  expect(new URL(page.url()).searchParams.get('draft')).toBeNull()
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(saved + ' ')
  expect(errors).toEqual([])
})

test('320 px 草稿清單分批顯示，可用組字、名稱搜尋與方向鍵開啟', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const errors = await prepareDemo(page)
  const name = 'Café Ａ組'
  await seedLocalDrafts(page, [
    ...Array.from({ length: 32 }, (_, index) => '工作坊 器材 ' + (index + 1)),
    name,
    name + ' 備用',
  ])
  await page.goto('/activity/')
  const menu = page.locator('.host-options > summary')
  await menu.press('ArrowDown')
  const nav = page.getByRole('navigation', { name: '本機草稿' })
  const search = nav.getByRole('searchbox', { name: '搜尋草稿' })
  const list = nav.getByRole('list')
  await expect(search).toBeFocused()
  await expect(list.getByRole('listitem')).toHaveCount(24)
  await search.fill('器材 工作坊')
  await expect(nav.getByText('顯示 24／32 份草稿。')).toBeVisible()
  await nav.getByRole('button', { name: '顯示更多草稿' }).press('Enter')
  await expect(list.getByRole('listitem')).toHaveCount(32)
  await expect(list.getByRole('link', { name: '工作坊 器材 25', exact: true })).toBeFocused()

  await search.fill('沒這份草稿')
  await expect(nav.getByText('找不到符合名稱的草稿。')).toBeVisible()
  await expect(list).toBeHidden()
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()
  await expect(list.getByRole('listitem')).toHaveCount(24)
  await search.press('Escape')
  await expect(nav).toBeHidden()
  await expect(menu).toBeFocused()
  await menu.press('ArrowDown')

  await search.fill('cafe a組')
  await expect(nav.getByText('找到 2 份草稿。')).toBeVisible()
  const first = list.getByRole('link', { name, exact: true })
  const second = list.getByRole('link', { name: name + ' 備用', exact: true })
  await search.press('ArrowDown')
  await expect(first).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(second).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(first).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(search).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('local-draft-search-320.png') })

  await search.evaluate((el) => {
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    el.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        isComposing: true,
        cancelable: true,
      }),
    )
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    )
  })
  await expect(first).toBeVisible()
  expect(new URL(page.url()).searchParams.get('draft')).toBeNull()
  await search.press('Enter')
  await expect(page.locator('#workspace-title')).toHaveText(name)
  expect(new URL(page.url()).searchParams.get('draft')).toBe(name)
  await menu.press('ArrowDown')
  await expect(nav.locator('[aria-current="page"]')).toHaveText(name)
  expect(errors).toEqual([])
})

test('以搜尋開啟另一份草稿前先儲存目前的修改', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedLocalDrafts(page, ['秋日工作坊 備用'])
  await page.goto('/activity/')
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  const title = '切換前寫下的新標題'
  await page.getByRole('textbox', { name: '內容', exact: true }).fill(title)
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await page.locator('#local-draft-query').evaluate((element) => {
    // 覆蓋選單開啟後，toggle 事件送出前就輸入並按 Enter 的情況。
    const search = element as HTMLInputElement
    search.closest('details')!.open = true
    search.focus()
    search.value = '秋日 備用'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    )
  })
  await expect(page.locator('#workspace-title')).toHaveText('秋日工作坊 備用')
  const saved = await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))
  expect(saved).toContain(title)
  expect(errors).toEqual([])
})

test('搜尋頁面文字可逐批展開並定位到另一份草稿指定的手機元件', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const draft = '初學者場次'
  const text = '寄物櫃在 Ｂ１ 樓'
  const doc: SigilDoc = {
    version: 1,
    root: {
      id: 'workshop',
      type: 'section',
      children: [
        { id: 'spacer', type: 'section', style: { 'min-height': '160vh' } },
        {
          id: 'arrival',
          type: 'section',
          tagName: 'details',
          name: '報到資訊',
          children: [
            { id: 'summary', type: 'text', tagName: 'summary', content: '報到須知' },
            {
              id: 'locker',
              type: 'text',
              tagName: 'p',
              content: `${'報到須出示邀請函。'.repeat(18)}${text}，請自備十元硬幣。`,
              hiddenOn: ['desktop', 'tablet'],
            },
            ...Array.from({ length: 8 }, (_, index): ComponentNode => ({
              id: `branch-${index + 1}`,
              type: 'text',
              tagName: 'p',
              content: `${text}，第 ${index + 1} 區的使用說明。`,
              hiddenOn: ['desktop', 'tablet'],
            })),
            {
              id: 'oversize',
              name: '大型器材寄放',
              type: 'text',
              tagName: 'p',
              content: `${text}，大型器材請向櫃台登記。`,
              hiddenOn: ['desktop', 'tablet'],
            },
            { id: 'hidden', type: 'text', tagName: 'p', content: text, hidden: true },
          ],
        },
      ],
    },
  }
  await page.addInitScript(
    ({ draft, doc }) => {
      localStorage.setItem(
        `sigil-demo-activity-page-v1:${draft}`,
        JSON.stringify({
          format: 'workshop-photos-v2',
          doc,
          photoRefs: [],
        }),
      )
      localStorage.setItem('sigil-demo-activity-page-v1:損壞草稿', '{')
    },
    { draft, doc },
  )
  await page.goto(`/activity/?draft=${encodeURIComponent(draft)}`)
  const menu = page.locator('.host-options > summary')
  const nav = page.getByRole('navigation', { name: '本機草稿' })
  await page.getByRole('button', { name: '預覽', exact: true }).press('Enter')
  await expect(page.getByRole('button', { name: '跳至章節', exact: true })).toBeVisible()
  await menu.press('ArrowDown')
  await nav.getByRole('link', { name: '預設草稿', exact: true }).press('Enter')
  await expect(page.locator('#workspace-title')).toHaveText('秋日設計工作坊')

  const unsavedTitle = '這次活動提前半小時報到'
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(unsavedTitle)
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')

  await menu.press('ArrowDown')
  await nav.getByRole('combobox', { name: '搜尋欄位' }).selectOption('content')
  const search = nav.getByRole('searchbox', { name: '搜尋草稿' })
  await search.fill('寄物櫃在   b1 樓')
  const results = nav.getByRole('list', { name: '草稿內容搜尋結果' })
  await expect(results.getByRole('link')).toHaveText(draft)
  await expect(results.locator('mark')).toHaveText(text)
  const expand = results.getByRole('button', { name: `查看 10 個元件（${draft}）` })
  await expect(expand).toHaveAttribute('aria-expanded', 'false')
  await expect(nav.getByText(/有 1 份草稿無法讀取內容/)).toBeVisible()
  await search.fill('不存在的文字')
  await expect(nav.getByText(/找不到含有這段文字的草稿/)).toBeVisible()
  await expect(results).toBeHidden()
  await search.fill('b1 樓')
  await expect(results.getByRole('link')).toHaveText(draft)
  await search.press('ArrowDown')
  await expect(results.getByRole('link', { name: draft, exact: true })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(expand).toBeFocused()
  await expand.press('Enter')
  const collapse = results.getByRole('button', { name: `收合 10 個元件（${draft}）` })
  await expect(collapse).toBeFocused()
  const matches = results.getByRole('list', { name: `「${draft}」的符合元件` })
  await expect(matches.getByRole('link')).toHaveCount(8)
  await collapse.press('ArrowDown')
  await expect(matches.getByRole('link').first()).toBeFocused()
  await expect(matches.getByRole('link').first()).toContainText('報到資訊 · 手機版')
  await page.keyboard.press('Escape')
  await expect(expand).toBeFocused()
  await expect(matches).toBeHidden()
  await expect(search).toHaveValue('b1 樓')
  await expand.press('Enter')
  await results.getByRole('button', { name: /顯示更多元件/ }).press('Enter')
  await expect(matches.getByRole('link')).toHaveCount(10)
  await expect(matches.getByRole('link', { name: /第 8 區/ })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  const oversizeMatch = matches.getByRole('link', { name: /大型器材寄放/ })
  await expect(oversizeMatch).toBeFocused()
  await expect(oversizeMatch.locator('mark')).toHaveText('Ｂ１ 樓')
  await oversizeMatch.press('Enter')
  await expect(page.locator('#workspace-title')).toHaveText(draft)
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const oversize = frame.locator('[data-sigil-id="oversize"]')
  await expect(oversize).toHaveAttribute('data-sigil-selected', '1')
  await expect(frame.locator('details')).toHaveJSProperty('open', true)
  await expect(oversize).toBeInViewport()
  await expect(page.getByRole('button', { name: '預覽', exact: true })).toBeVisible()
  expect(new URL(page.url()).searchParams.get('component')).toBeNull()
  expect(await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))).toContain(
    unsavedTitle,
  )
  await menu.press('ArrowDown')
  await expect(search).toHaveValue('b1 樓')
  await expect(nav.getByRole('combobox', { name: '搜尋欄位' })).toHaveValue('content')
  const place = nav.getByRole('button', { name: '定位上次結果' })
  await expect(place).toBeVisible()
  await expect(matches).toBeHidden()
  await place.press('Enter')
  await expect(matches.getByRole('link')).toHaveCount(10)
  await expect(oversizeMatch).toBeFocused()
  await expect(oversizeMatch).toBeInViewport()
  await expect(oversize).toHaveAttribute('data-sigil-selected', '1')
  await nav.getByRole('button', { name: '清除搜尋' }).press('Enter')
  await expect(place).toBeHidden()
  await page.reload()
  await menu.press('ArrowDown')
  await expect(search).toHaveValue('')
  await expect(place).toBeHidden()
  expect(errors).toEqual([])
})

test('320 px 可選目前草稿的第二筆命中，保留未存修改與復原紀錄', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activity/')
  const title = '春日活動由城市創作空間主辦，請先領取號碼牌'
  const layers = page.getByRole('tree')
  await layers.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(title)
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await layers.getByRole('treeitem', { name: '活動圖片', exact: true }).press('Enter')
  await page.setViewportSize({ width: 320, height: 640 })

  const menu = page.locator('.host-options > summary')
  const nav = page.getByRole('navigation', { name: '本機草稿' })
  await menu.press('ArrowDown')
  await nav.getByRole('combobox', { name: '搜尋欄位' }).selectOption('content')
  const search = nav.getByRole('searchbox', { name: '搜尋草稿' })
  await search.fill('城市創作空間')
  const result = nav.getByRole('link', { name: '預設草稿', exact: true })
  await expect(result).toBeVisible()
  await expect(nav.locator('.local-draft-excerpt mark')).toHaveText('城市創作空間')
  await nav.getByRole('button', { name: '查看 3 個元件（預設草稿）', exact: true }).click()
  const matches = nav.getByRole('list', { name: '「預設草稿」的符合元件' })
  await expect(matches.getByRole('link')).toHaveCount(3)
  const second = matches.getByRole('link', { name: /活動標題.*春日活動/ })
  await expect(second).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('draft-content-matches-320.png') })
  await second.click()
  await expect(nav).toBeHidden()
  const heading = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('[data-sigil-id="activity-title"]')
  await expect(heading).toHaveText(title)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await menu.click()
  const place = nav.getByRole('button', { name: '定位上次結果' })
  await expect(place).toBeVisible()
  await place.click()
  await expect(second).toBeFocused()
  await expect(second).toHaveCSS('outline-style', 'solid')
  await expect(second).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('draft-past-match-320.png') })
  await menu.click()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(heading).toHaveText('秋日設計工作坊')
  await menu.click()
  await expect(nav.getByRole('list', { name: '草稿內容搜尋結果' })).toBeVisible()
  await expect(second).toHaveCount(0)
  await expect(place).toBeHidden()
  expect(errors).toEqual([])
})

test('名稱搜尋跨草稿保存於同一分頁，可定位已開啟的草稿', async ({ page, context }) => {
  const errors = await prepareDemo(page)
  const draft = '春日美術備忘'
  await seedLocalDrafts(page, [draft, '秋日版畫活動'])
  await page.goto('/activity/')
  const menu = page.locator('.host-options > summary')
  const nav = page.getByRole('navigation', { name: '本機草稿' })
  const search = nav.getByRole('searchbox', { name: '搜尋草稿' })
  await menu.press('ArrowDown')
  await search.fill('美術')
  await search.press('Enter')
  await expect(page.locator('#workspace-title')).toHaveText(draft)
  await menu.press('ArrowDown')
  await expect(search).toHaveValue('美術')
  await expect(nav.getByRole('combobox', { name: '搜尋欄位' })).toHaveValue('name')
  await nav.getByRole('button', { name: '定位上次結果' }).press('Enter')
  const result = nav.getByRole('listitem').getByText(draft, { exact: true })
  await expect(result).toBeFocused()
  await expect(result).toBeInViewport()

  const separate = await context.newPage()
  try {
    await separate.goto('/activity/')
    await separate.locator('.host-options > summary').press('ArrowDown')
    await expect(separate.getByRole('searchbox', { name: '搜尋草稿' })).toHaveValue('')
    await expect(separate.getByRole('button', { name: '定位上次結果' })).toBeHidden()
  } finally {
    await separate.close()
  }
  await page.goBack()
  await expect(page.locator('#workspace-title')).toHaveText('秋日設計工作坊')
  await menu.press('ArrowDown')
  await expect(search).toHaveValue('美術')
  await nav.getByRole('button', { name: '定位上次結果' }).press('Enter')
  await expect(nav.getByRole('link', { name: draft, exact: true })).toBeFocused()
  expect(errors).toEqual([])
})

test('320 px 可釘選並搜尋草稿，偏好會跨分頁同步', async ({ page, context }, info) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const errors = await prepareDemo(page)
  const names = ['器材 A', '器材 B', '表單檢查']
  await seedLocalDrafts(page, names)
  await page.goto('/activity/')
  const menu = page.locator('.host-options > summary')
  const nav = page.getByRole('navigation', { name: '本機草稿' })
  const search = nav.getByRole('searchbox', { name: '搜尋草稿' })
  const list = nav.getByRole('list')
  const pins = nav.getByRole('button', { name: '已釘選', exact: true })
  const pinA = nav.getByRole('button', { name: '釘選草稿「器材 A」', exact: true })
  const pinB = nav.getByRole('button', { name: '釘選草稿「器材 B」', exact: true })
  const saved = () =>
    page.evaluate(
      (names) => names.map((name) => localStorage.getItem('sigil-demo-activity-page-v1:' + name)),
      names,
    )
  const before = await saved()

  await menu.press('ArrowDown')
  await search.fill('器材')
  await pinB.press('Enter')
  await expect(pinB).toBeFocused()
  await expect(pinB).toHaveAttribute('aria-pressed', 'true')
  await expect(list.getByRole('link').first()).toHaveText('器材 B')
  await pinA.press('Enter')
  await expect(pinA).toHaveAttribute('aria-pressed', 'true')
  await search.fill('b 器材')
  await pins.press('Enter')
  await expect(search).toHaveValue('b 器材')
  await expect(pins).toHaveAttribute('aria-pressed', 'true')
  await expect(list.getByRole('link')).toHaveText('器材 B')
  await search.press('Escape')
  await expect(list.getByRole('link')).toHaveText(['器材 A', '器材 B'])

  await page.reload()
  await menu.press('ArrowDown')
  await expect(pins).toHaveAttribute('aria-pressed', 'true')
  await expect(list.getByRole('link')).toHaveText(['器材 A', '器材 B'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('pinned-drafts-320.png') })

  const other = await context.newPage()
  const otherErrors = await prepareDemo(other)
  await other.goto('/activity/')
  await other.locator('.host-options > summary').press('ArrowDown')
  const otherNav = other.getByRole('navigation', { name: '本機草稿' })
  await expect(otherNav.getByRole('button', { name: '全部', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await otherNav.getByRole('button', { name: '已釘選', exact: true }).press('Enter')
  await expect(otherNav.getByRole('list').getByRole('link')).toHaveText(['器材 A', '器材 B'])
  await otherNav.getByRole('button', { name: '釘選草稿「器材 B」', exact: true }).press('Enter')
  await expect(otherNav.getByRole('button', { name: '已釘選', exact: true })).toBeFocused()
  await expect(list.getByRole('link')).toHaveText('器材 A')
  await otherNav.getByRole('button', { name: '釘選草稿「器材 A」', exact: true }).press('Enter')
  await expect(otherNav.getByText('尚未釘選草稿。')).toBeVisible()
  await expect(nav.getByText('尚未釘選草稿。')).toBeVisible()
  expect(await saved()).toEqual(before)
  expect(otherErrors).toEqual([])
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 草稿封存' : '鍵盤草稿封存', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 780 }, hasTouch: touch })

    test('封存會同步移出使用中清單，原網址可開啟且還原後保留釘選和群組', async ({
      page,
      context,
    }, info) => {
      const errors = await prepareDemo(page)
      const previous = '舞台核對舊稿'
      const current = '舞台核對現行稿'
      const key = 'sigil-demo-activity-page-v1:' + previous
      await seedLocalDrafts(page, [previous, current])
      await page.goto('/activity/')
      const original = await page.evaluate((id) => {
        localStorage.setItem('sigil-demo-activity-pin-v1:' + id, '1')
        localStorage.setItem('sigil-demo-activity-group-v1:' + id, '展演規劃')
        return localStorage.getItem(id)
      }, key)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const menu = (tab: Page) => tab.locator('.host-options > summary')
      const navigation = (tab: Page) => tab.getByRole('navigation', { name: '本機草稿' })
      const draftLink = (tab: Page, name: string) =>
        navigation(tab).getByRole('link', { name, exact: true })
      const view = (tab: Page, name: string) =>
        navigation(tab).getByRole('button', { name, exact: true })
      await use(menu(page))
      const nav = navigation(page)
      const search = nav.getByRole('searchbox', { name: '搜尋草稿', exact: true })
      await search.fill('舞台核對')
      const href = await draftLink(page, previous).getAttribute('href')
      await expect(view(page, '已封存')).toBeHidden()

      const other = await context.newPage()
      const otherErrors = await prepareDemo(other)
      try {
        await other.goto('/activity/')
        const switcher = other.getByRole('dialog', { name: '快速切換草稿' })
        await use(other.getByRole('button', { name: '快速切換草稿', exact: true }))
        const switchSearch = switcher.getByRole('combobox', { name: '搜尋草稿名稱或群組' })
        await switchSearch.fill('舞台核對')
        const option = (name: string) => switcher.getByRole('option', { name, exact: true })
        await expect(option(previous)).toBeVisible()

        const archive = nav.getByRole('button', { name: `封存草稿「${previous}」`, exact: true })
        const targetSize = (await archive.boundingBox())!
        expect(Math.min(targetSize.width, targetSize.height)).toBeGreaterThanOrEqual(44)
        await use(archive)
        await expect(nav.getByRole('status')).toHaveText(`已封存「${previous}」。`)
        await expect(draftLink(page, previous)).toHaveCount(0)
        await expect(draftLink(page, current)).toBeVisible()
        await expect(option(previous)).toHaveCount(0)
        await expect(option(current)).toBeVisible()
        await expect(switchSearch).toHaveValue('舞台核對')
        await use(view(page, '已釘選'))
        await expect(draftLink(page, previous)).toHaveCount(0)
        await use(view(page, '已封存'))
        await expect(search).toHaveValue('舞台核對')
        await expect(draftLink(page, previous)).toHaveAttribute('href', href!)
        await expect(draftLink(page, current)).toHaveCount(0)

        const field = nav.getByRole('combobox', { name: '搜尋欄位' })
        await field.selectOption('content')
        await expect(nav.getByRole('list', { name: '草稿內容搜尋結果' })).toContainText(previous)
        await expect(nav.getByRole('list', { name: '草稿內容搜尋結果' })).not.toContainText(current)
        await use(view(page, '全部'))
        await expect(nav.getByRole('list', { name: '草稿內容搜尋結果' })).toContainText(current)
        await expect(nav.getByRole('list', { name: '草稿內容搜尋結果' })).not.toContainText(
          previous,
        )
        await use(view(page, '已封存'))
        await expect(nav.getByRole('list', { name: '草稿內容搜尋結果' })).toContainText(previous)
        await field.selectOption('name')

        await use(nav.getByRole('button', { name: `與「${previous}」比對`, exact: true }))
        const comparison = page.getByRole('dialog', { name: '比對草稿', exact: true })
        const archivedPreview = comparison.getByRole('region', { name: previous, exact: true })
        await expect(archivedPreview.locator('iframe')).toHaveAttribute(
          'sandbox',
          'allow-same-origin',
        )
        await expect(
          archivedPreview
            .frameLocator('iframe')
            .getByRole('heading', { name: previous, exact: true }),
        ).toBeVisible()
        await use(comparison.getByRole('button', { name: '返回草稿清單', exact: true }))
        await expect(view(page, '已封存')).toHaveAttribute('aria-pressed', 'true')

        const restore = nav.getByRole('button', {
          name: `解除封存草稿「${previous}」`,
          exact: true,
        })
        await restore.scrollIntoViewIfNeeded()
        if (touch && info.project.name === 'chromium') {
          await page.screenshot({ path: info.outputPath('archived-drafts-320.png') })
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
          touch ? 320 : 1440,
        )
        await page.reload()
        await use(menu(page))
        await expect(view(page, '已封存')).toHaveAttribute('aria-pressed', 'true')
        await expect(restore).toBeVisible()

        await other.goto(href!)
        await expect(other.locator('#workspace-title')).toHaveText(previous)
        await expect(
          other.frameLocator('iframe[title="編輯畫布"]').getByRole('heading', { name: previous }),
        ).toBeVisible()
        await use(menu(other))
        await use(view(other, '已封存'))
        await use(
          navigation(other).getByRole('button', {
            name: `解除封存草稿「${previous}」`,
            exact: true,
          }),
        )
        await expect(navigation(other).getByRole('status')).toHaveText(
          `已解除封存「${previous}」。`,
        )
        await expect(nav.getByText('目前沒有已封存的草稿。', { exact: true })).toBeVisible()
        await use(view(page, '已釘選'))
        await expect(draftLink(page, previous)).toBeVisible()
        await expect(
          nav.getByRole('button', { name: `釘選草稿「${previous}」`, exact: true }),
        ).toHaveAttribute('aria-pressed', 'true')
        await expect(nav.getByText('展演規劃', { exact: true }).last()).toBeVisible()
        expect(await page.evaluate((id) => localStorage.getItem(id), key)).toBe(original)
        expect(otherErrors).toEqual([])
      } finally {
        await other.close()
      }
      expect(errors.filter((error) => error !== blockedPreviewInitScript)).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 草稿批次封存' : '鍵盤草稿批次封存', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 740 }, hasTouch: touch })

    test('批次封存與解除封存涵蓋未展開的相符草稿，保留排除項與草稿內容', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const names = Array.from(
        { length: 27 },
        (_, index) => `展演備案 ${String(index + 1).padStart(2, '0')}`,
      )
      await seedLocalDrafts(page, [...names, '獨立草稿'])
      await page.goto('/activity/')
      const read = () =>
        page.evaluate(
          (titles) =>
            titles.map((title) => {
              const id = 'sigil-demo-activity-page-v1:' + title
              return {
                content: localStorage.getItem(id),
                archived: localStorage.getItem('sigil-demo-activity-archive-v1:' + id) === '1',
              }
            }),
          [...names, '獨立草稿'],
        )
      const original = await read()
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(page.locator('.host-options > summary'))
      const nav = page.getByRole('navigation', { name: '本機草稿' })
      const search = nav.getByRole('searchbox', { name: '搜尋草稿' })
      await search.fill('展演備案')
      await use(nav.getByRole('button', { name: '批次封存', exact: true }))
      const dialog = page.getByRole('dialog', { name: '批次封存草稿', exact: true })
      await expect(dialog.getByRole('checkbox')).toHaveCount(24)
      const apply = dialog.getByRole('button', { name: /^封存/ })
      await expect(apply).toBeDisabled()
      await expect(dialog.getByRole('combobox', { name: '群組操作' })).toHaveCount(0)
      await use(dialog.getByRole('button', { name: '選取 27 份相符草稿' }))
      const excluded = dialog.getByRole('checkbox', { name: /^展演備案 05 / })
      await expect(excluded).toBeChecked()
      if (touch) await excluded.tap()
      else await excluded.press('Space')
      await use(dialog.getByRole('button', { name: '只看已選' }))
      await expect(excluded).toHaveCount(0)
      await expect(apply).toHaveAccessibleName('封存（26 份）')
      await expect(apply).toBeInViewport({ ratio: 1 })
      expect((await apply.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('batch-draft-archive-320.png') })
      }
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(nav.getByRole('status')).toHaveText('已封存 26 份草稿。')
      await expect(nav.getByRole('list').getByRole('link')).toHaveText('展演備案 05')
      const archived = await read()
      expect(archived.map(({ content }) => content)).toEqual(original.map(({ content }) => content))
      expect(archived.flatMap(({ archived }, i) => (archived ? [] : [i]))).toEqual([4, 27])

      await use(nav.getByRole('button', { name: '已封存', exact: true }))
      await expect(search).toHaveValue('展演備案')
      await use(nav.getByRole('button', { name: '批次解除封存', exact: true }))
      const restore = page.getByRole('dialog', { name: '批次解除封存草稿', exact: true })
      await use(restore.getByRole('button', { name: '選取 26 份相符草稿' }))
      await use(restore.getByRole('button', { name: '解除封存（26 份）', exact: true }))
      await expect(restore).toBeHidden()
      await expect(nav.getByRole('status')).toHaveText('已解除封存 26 份草稿。')
      await expect(search).toBeFocused()
      expect(await read()).toEqual(original)
      expect(errors).toEqual([])
    })
  })
}

test('批次封存遇到儲存失敗時只保留未完成項，並辨認其他分頁已封存的草稿', async ({
  page,
  context,
}) => {
  const errors = await prepareDemo(page)
  const names = ['場次草稿 A', '場次草稿 B', '場次草稿 C']
  await seedLocalDrafts(page, names)
  await page.addInitScript((name) => {
    const pending = 'sigil-demo-activity-archive-v1:sigil-demo-activity-page-v1:' + name
    const setItem = Storage.prototype.setItem
    let failsOnce = true
    Storage.prototype.setItem = function (key, value) {
      if (key === pending && failsOnce) {
        failsOnce = false
        throw new DOMException('Fixture: storage unavailable once', 'QuotaExceededError')
      }
      setItem.call(this, key, value)
    }
  }, names[1]!)
  await page.goto('/activity/')
  await page.locator('.host-options > summary').press('ArrowDown')
  const nav = page.getByRole('navigation', { name: '本機草稿' })
  await nav.getByRole('searchbox').fill('場次草稿')
  await nav.getByRole('button', { name: '批次封存', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '批次封存草稿', exact: true })
  await dialog.getByRole('button', { name: '選取 3 份相符草稿' }).press('Enter')

  const other = await context.newPage()
  const otherErrors = await prepareDemo(other)
  try {
    await other.goto('/activity/')
    await other.locator('.host-options > summary').press('ArrowDown')
    const otherNav = other.getByRole('navigation', { name: '本機草稿' })
    await otherNav
      .getByRole('button', { name: '封存草稿「場次草稿 C」', exact: true })
      .press('Enter')
    await expect(otherNav.getByRole('status')).toHaveText('已封存「場次草稿 C」。')
    await dialog.getByRole('button', { name: '封存（3 份）', exact: true }).press('Enter')
    await expect(dialog.getByRole('status').filter({ hasText: '無法更新' })).toHaveText(
      '已封存 1 份草稿。1 份草稿已符合設定。1 份草稿無法更新封存狀態。可重試所選草稿。',
    )
    await expect(dialog.getByRole('checkbox')).toHaveCount(1)
    await expect(dialog.getByRole('checkbox', { name: /^場次草稿 B / })).toBeChecked()
    await dialog.getByRole('button', { name: '封存（1 份）', exact: true }).press('Enter')
    await expect(dialog).toBeHidden()
    await expect(nav.getByRole('status')).toHaveText('已封存 1 份草稿。')
    await nav.getByRole('button', { name: '已封存', exact: true }).press('Enter')
    await expect(nav.getByRole('list').getByRole('link')).toHaveText(names)
    expect(otherErrors).toEqual([])
  } finally {
    await other.close()
  }
  expect(errors).toEqual([])
})

test.describe('320 px 草稿名稱', () => {
  test.use({ viewport: { width: 320, height: 760 }, hasTouch: true })

  test('改名同步清單與工作區，原網址、草稿內容和釘選可繼續使用', async ({
    page,
    context,
  }, info) => {
    const errors = await prepareDemo(page)
    const name = '版畫初稿'
    const label = '週末版畫工作坊'
    const route = '/activity/?draft=' + encodeURIComponent(name)
    const menu = (tab: Page) => tab.locator('.host-options > summary')
    const nav = (tab: Page) => tab.getByRole('navigation', { name: '本機草稿' })
    const query = (tab: Page) => nav(tab).getByRole('searchbox', { name: '搜尋草稿' })
    const rename = (tab: Page, title: string) =>
      nav(tab).getByRole('button', { name: `重新命名草稿「${title}」`, exact: true })
    const documentBytes = (tab: Page) =>
      tab.evaluate((id) => localStorage.getItem('sigil-demo-activity-page-v1:' + id), name)
    const draftTitle = (tab: Page) => tab.locator('#workspace-title')
    const canvasHeading = (tab: Page) =>
      tab.frameLocator('iframe[title="編輯畫布"]').getByRole('heading', { level: 1, name })

    await seedLocalDrafts(page, [name, '另一份草稿'])
    await page.goto('/activity/')
    const original = await documentBytes(page)
    await menu(page).press('ArrowDown')
    await query(page).fill(name)
    await nav(page)
      .getByRole('button', { name: `釘選草稿「${name}」`, exact: true })
      .tap()
    const link = nav(page).getByRole('link', { name: label, exact: true })

    const other = await context.newPage()
    const otherErrors = await prepareDemo(other)
    try {
      await other.goto(route)
      await expect(canvasHeading(other)).toBeVisible()
      await menu(other).press('ArrowDown')
      await rename(other, name).press('Enter')
      const dialog = other.getByRole('dialog', { name: '重新命名草稿' })
      const input = dialog.getByRole('textbox', { name: '工作區名稱' })
      await expect(input).toBeFocused()
      await expect(input).toHaveValue(name)
      await input.fill(label)
      if (info.project.name === 'chromium')
        await other.screenshot({ path: info.outputPath('rename-local-draft-320.png') })
      await dialog.getByRole('button', { name: '儲存名稱' }).tap()
      await expect(dialog).toBeHidden()
      await expect(rename(other, label)).toBeFocused()
      await expect(draftTitle(other)).toHaveText(label)
      await expect(canvasHeading(other)).toBeVisible()
      await expect(link).toBeVisible()
      expect(new URL((await link.getAttribute('href'))!).searchParams.get('draft')).toBe(name)
      await expect(nav(page).getByRole('button', { name: `釘選草稿「${label}」` })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
      await query(page).fill(label)
      await link.tap()
      await expect(draftTitle(page)).toHaveText(label)
      expect(new URL(page.url()).searchParams.get('draft')).toBe(name)
      await expect(canvasHeading(page)).toBeVisible()

      await menu(page).press('ArrowDown')
      await expect(query(page)).toHaveValue(label)
      await rename(page, label).tap()
      const reset = page.getByRole('dialog', { name: '重新命名草稿' })
      await reset.getByRole('textbox', { name: '工作區名稱' }).fill('')
      await reset.getByRole('button', { name: '儲存名稱' }).tap()
      await expect(reset).toBeHidden()
      await expect(query(page)).toBeFocused()
      await expect(draftTitle(page)).toHaveText(name)
      await expect(draftTitle(other)).toHaveText(name)
      await expect(canvasHeading(page)).toBeVisible()
      expect(await documentBytes(page)).toBe(original)
      expect(otherErrors).toEqual([])
    } finally {
      await other.close()
    }
    expect(errors).toEqual([])
  })
})

test.describe('320 px 草稿群組', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('分組可與釘選和文字搜尋併用，其他分頁調整後會同步清單', async ({ page, context }) => {
    const errors = await prepareDemo(page)
    const names = ['版畫主頁', '版畫備案', '其他頁']
    await seedLocalDrafts(page, names)
    await page.goto('/activity/')
    const draftBytes = () =>
      page.evaluate(
        (values) =>
          values.map((name) => localStorage.getItem('sigil-demo-activity-page-v1:' + name)),
        names,
      )
    const previousBytes = await draftBytes()
    const menu = (tab: Page) => tab.locator('.host-options > summary')
    const nav = (tab: Page) => tab.getByRole('navigation', { name: '本機草稿' })
    const filter = nav(page).getByRole('combobox', { name: '草稿群組' })
    const search = nav(page).getByRole('searchbox', { name: '搜尋草稿' })
    const rows = nav(page).getByRole('list').locator('[data-draft-row] > a')
    const groupButton = (tab: Page, name: string) =>
      nav(tab).getByRole('button', { name: `設定「${name}」的草稿群組`, exact: true })
    async function setGroup(tab: Page, name: string, group: string, previous = '') {
      const trigger = groupButton(tab, name)
      await trigger.press('Enter')
      const dialog = tab.getByRole('dialog', { name: '設定草稿群組' })
      await expect(dialog).toHaveAccessibleDescription(name)
      const input = dialog.getByLabel('群組名稱', { exact: true })
      await expect(input).toBeFocused()
      await expect(input).toHaveValue(previous)
      await input.fill(group)
      await dialog.getByRole('button', { name: '儲存群組' }).tap()
      await expect(dialog).toBeHidden()
    }

    await menu(page).press('ArrowDown')
    await expect(filter).toBeHidden()
    await setGroup(page, '版畫主頁', '  春季工作坊  ')
    await expect(groupButton(page, '版畫主頁')).toBeFocused()
    await setGroup(page, '版畫備案', '春季工作坊')
    await setGroup(page, '其他頁', '其他活動')
    await nav(page).getByRole('button', { name: '釘選草稿「版畫主頁」' }).tap()
    await filter.selectOption({ label: '春季工作坊' })
    await expect(rows).toHaveCount(2)
    await nav(page).getByRole('button', { name: '已釘選', exact: true }).tap()
    await expect(rows).toHaveText(['版畫主頁'])
    await nav(page).getByRole('button', { name: '全部', exact: true }).tap()
    await nav(page).getByRole('combobox', { name: '搜尋欄位' }).selectOption('content')
    await search.fill('版畫')
    await expect(rows).toHaveCount(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

    const other = await context.newPage()
    const otherErrors = await prepareDemo(other)
    try {
      await other.goto('/activity/')
      await menu(other).press('ArrowDown')
      await setGroup(other, '版畫主頁', '其他活動', '春季工作坊')
      await expect(rows).toHaveText(['版畫備案'])

      await page.reload()
      await menu(page).press('ArrowDown')
      await expect(filter.locator('option:checked')).toHaveText('春季工作坊')
      await expect(rows).toHaveText(['版畫備案'])
      await setGroup(page, '版畫備案', '', '春季工作坊')
      await expect(filter).toBeFocused()
      await expect(nav(page).getByText('這個範圍沒有符合群組的草稿。')).toBeVisible()
      await filter.selectOption({ label: '未分組' })
      await expect(rows).toHaveText(['版畫備案'])
      expect(await draftBytes()).toEqual(previousBytes)
      expect(otherErrors).toEqual([])
    } finally {
      await other.close()
    }
    expect(errors).toEqual([])
  })
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 草稿批次分組' : '草稿批次分組鍵盤操作', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 760 }, hasTouch: touch })

    test('從完整搜尋結果批次分組，保留排除的草稿及內容', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const names = Array.from(
        { length: 27 },
        (_, index) => `春季 ${String(index + 1).padStart(2, '0')}`,
      )
      await seedLocalDrafts(page, [...names, '秋季活動'])
      await page.goto('/activity/')
      const storage = () =>
        page.evaluate(
          (drafts) =>
            drafts.map((name) => {
              const id = 'sigil-demo-activity-page-v1:' + name
              return {
                content: localStorage.getItem(id),
                group: localStorage.getItem('sigil-demo-activity-group-v1:' + id),
              }
            }),
          [...names, '秋季活動'],
        )
      const before = await storage()
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.locator('.host-options > summary').press('ArrowDown')
      const nav = page.getByRole('navigation', { name: '本機草稿' })
      const search = nav.getByRole('searchbox', { name: '搜尋草稿' })
      await search.fill('春季')
      await expect(nav.getByRole('list').getByRole('link')).toHaveCount(24)
      const open = nav.getByRole('button', { name: '批次分組', exact: true })
      const dialog = page.getByRole('dialog', { name: '批次分組草稿', exact: true })
      const query = dialog.getByRole('searchbox', { name: '搜尋這份清單' })
      const group = dialog.getByLabel('群組名稱', { exact: true })
      const apply = dialog.getByRole('button', { name: /^套用分組/ })
      const pickAll = dialog.getByRole('button', { name: '選取 27 份相符草稿', exact: true })
      await use(open)
      await expect(query).toBeFocused()
      await expect(apply).toBeDisabled()
      await use(pickAll)
      await query.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(open).toBeFocused()
      expect(await storage()).toEqual(before)

      await use(open)
      await use(pickAll)
      await expect(dialog.getByRole('status').filter({ hasText: '已選 27 份' })).toBeVisible()
      await query.fill('春季 26')
      const exclude = dialog.getByRole('checkbox', { name: /春季 26/ })
      await expect(exclude).toBeChecked()
      const hit = exclude.locator('..')
      expect((await hit.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (touch) await hit.tap()
      else await exclude.press('Space')
      await query.fill('')
      await use(dialog.getByRole('button', { name: '只看已選', exact: true }))
      await expect(dialog.getByRole('status').filter({ hasText: '已選 26 份' })).toBeVisible()
      await group.fill('春季場次')
      await expect(apply).toHaveAccessibleName('套用分組（26 份）')
      await expect(apply).toBeInViewport({ ratio: 1 })
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('batch-draft-group-320.png'),
          animations: 'disabled',
        })
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(nav.getByRole('status')).toHaveText('已將 26 份草稿移至「春季場次」。')
      await expect(open).toBeFocused()
      await expect(search).toHaveValue('春季')
      const after = await storage()
      expect(after.map(({ content }) => content)).toEqual(before.map(({ content }) => content))
      expect(
        after
          .map(({ group }, index) => ({ group, index }))
          .filter(({ group }) => !group)
          .map(({ index }) => index),
      ).toEqual([25, 27])
      await nav.getByRole('combobox', { name: '草稿群組' }).selectOption({ label: '春季場次' })
      await use(open)
      await use(dialog.getByRole('button', { name: '選取 26 份相符草稿' }))
      await dialog.getByRole('combobox', { name: '群組操作' }).selectOption('remove')
      await expect(group).toBeHidden()
      await use(dialog.getByRole('button', { name: '移出群組（26 份）', exact: true }))
      await expect(dialog).toBeHidden()
      await expect(search).toBeFocused()
      await expect(nav.getByRole('status')).toHaveText('已將 26 份草稿移出群組。')
      expect(await storage()).toEqual(before)
      expect(errors).toEqual([])
    })
  })
}

test('草稿批次分組遇到其他分頁改群組時，先保留變更再重新核對', async ({ page, context }) => {
  const errors = await prepareDemo(page)
  const names = ['版畫甲', '版畫乙']
  await seedLocalDrafts(page, names)
  await page.goto('/activity/')
  await page.locator('.host-options > summary').press('ArrowDown')
  const nav = page.getByRole('navigation', { name: '本機草稿' })
  await nav.getByRole('searchbox').fill('版畫')
  await nav.getByRole('button', { name: '批次分組', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '批次分組草稿', exact: true })
  await dialog.getByRole('button', { name: '選取 2 份相符草稿' }).press('Enter')
  await dialog.getByLabel('群組名稱', { exact: true }).fill('印刷課程')

  const other = await context.newPage()
  const otherErrors = await prepareDemo(other)
  try {
    await other.goto('/activity/')
    await other.locator('.host-options > summary').press('ArrowDown')
    await other.getByRole('button', { name: '設定「版畫乙」的草稿群組' }).press('Enter')
    const single = other.getByRole('dialog', { name: '設定草稿群組' })
    await single.getByLabel('群組名稱', { exact: true }).fill('外部分類')
    await single.getByRole('button', { name: '儲存群組', exact: true }).press('Enter')
    await expect(single).toBeHidden()

    const groups = () =>
      page.evaluate(
        (names) =>
          names.map((name) =>
            localStorage.getItem(
              'sigil-demo-activity-group-v1:sigil-demo-activity-page-v1:' + name,
            ),
          ),
        names,
      )
    const apply = dialog.getByRole('button', { name: /^套用分組/ })
    await apply.press('Enter')
    await expect(dialog.getByRole('status').filter({ hasText: '群組已變更' })).toContainText(
      '已將 1 份草稿移至「印刷課程」。',
    )
    await expect(dialog.getByRole('checkbox', { name: /版畫乙.*外部分類/ })).toBeChecked()
    await expect(dialog.getByRole('checkbox')).toHaveCount(1)
    expect(await groups()).toEqual(['印刷課程', '外部分類'])
    await apply.press('Enter')
    await expect(dialog).toBeHidden()
    expect(await groups()).toEqual(['印刷課程', '印刷課程'])
    expect(otherErrors).toEqual([])
  } finally {
    await other.close()
  }
  expect(errors).toEqual([])
})

test('最近開啟依目前分頁的切換順序排列，也可保留查詢切換範圍', async ({ page }) => {
  const errors = await prepareDemo(page)
  await seedLocalDrafts(page, ['京劇排練', '編舞筆記', '未開啟的備用草稿'])
  await page.goto('/activity/')
  const menu = page.locator('.host-options > summary')
  const nav = page.getByRole('navigation', { name: '本機草稿' })
  const list = nav.getByRole('list')
  const search = nav.getByRole('searchbox', { name: '搜尋草稿' })
  const recent = nav.getByRole('button', { name: '最近開啟', exact: true })
  const all = nav.getByRole('button', { name: '全部', exact: true })
  const title = page.locator('#workspace-title')
  const names = list.locator('[data-draft-row] > :is(a, span)')

  async function openDraft(name: string) {
    await menu.press('ArrowDown')
    await list.getByRole('link', { name, exact: true }).press('Enter')
    await expect(title).toHaveText(name)
  }
  await openDraft('編舞筆記')
  await openDraft('京劇排練')
  await menu.press('ArrowDown')
  await recent.press('Enter')
  await expect(names).toHaveText(['京劇排練', '編舞筆記', '預設草稿'])
  await expect(list.locator('[aria-current="page"]')).toHaveText('京劇排練')
  await search.fill('備用')
  await expect(nav.getByText('找不到符合名稱的草稿。')).toBeVisible()
  await all.press('Enter')
  await expect(search).toHaveValue('備用')
  await expect(list.getByRole('link')).toHaveText('未開啟的備用草稿')
  await search.press('Escape')
  await recent.press('Enter')
  await list.getByRole('link', { name: '編舞筆記', exact: true }).press('Enter')
  await expect(title).toHaveText('編舞筆記')
  await menu.press('ArrowDown')
  await expect(recent).toHaveAttribute('aria-pressed', 'true')
  await expect(names).toHaveText(['編舞筆記', '京劇排練', '預設草稿'])
  expect(errors).toEqual([])
})
