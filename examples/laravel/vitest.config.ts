import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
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
