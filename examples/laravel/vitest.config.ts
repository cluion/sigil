import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { sigilSrcAliases } from '../vite.alias.js'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  resolve: { alias: sigilSrcAliases() },
  test: {
    environment: 'node',
    include: [
      'test/http-adapters.test.ts',
      'test/activity-copy-dialog.test.ts',
      'test/activity-rename-dialog.test.ts',
      'test/activity-backup.test.ts',
      'test/activity-draft.test.ts',
      'test/activity-switcher.test.ts',
    ],
  },
})
