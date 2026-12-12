import type { Locator } from '@playwright/test'

export function tableToolsButton(dialog: Locator) {
  return dialog.getByRole('button', { name: 'Table tools', exact: true })
}

export async function useDataTableTool(
  dialog: Locator,
  tool: Locator,
  use: (control: Locator) => Promise<void>,
) {
  const tools = tableToolsButton(dialog)
  if ((await tools.isVisible()) && (await tools.getAttribute('aria-expanded')) === 'false')
    await use(tools)
  await use(tool)
}
