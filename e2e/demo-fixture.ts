import type { Locator, Page } from '@playwright/test'

const placeholderSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">
    <rect width="200" height="120" fill="#e2e8f0" />
  </svg>
`

export async function prepareDemo(page: Page): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  await page.route('https://placehold.co/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: placeholderSvg,
    }),
  )
  return errors
}

export async function openCompactTextSearchOptions(dialog: Locator) {
  const options = dialog.locator(
    'button[data-find-action="compact-options"][aria-expanded="false"]',
  )
  if (await options.isVisible()) await options.press('Enter')
}

export async function openLayerResultOptions(
  panel: Locator,
  use: (control: Locator) => Promise<void>,
) {
  const options = panel.locator('[data-layer-result-options][aria-expanded="false"]')
  if (await options.isVisible()) await use(options)
}

export function layerSearchActions(
  page: Page,
  panel: Locator,
  use: (control: Locator) => Promise<void>,
  name = 'Batch actions',
) {
  const trigger = panel.getByRole('button', { name, exact: true })
  const menu = page.getByRole('menu', { name, exact: true })
  const item = (label: string) => menu.getByRole('menuitem', { name: label, exact: true })
  return {
    trigger,
    menu,
    item,
    async choose(label: string) {
      await openLayerResultOptions(panel, use)
      await use(trigger)
      await use(item(label))
    },
  }
}
