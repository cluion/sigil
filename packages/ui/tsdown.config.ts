import { defineConfig } from 'tsdown'

export default defineConfig({
  // 比較視窗有同步公開入口，也由工作區按需載入。
  entry: ['src/index.ts', 'src/device-compare-dialog.ts'],
  format: 'esm',
  dts: true,
  clean: true,
  // 產出 ESM 與型別
  outExtensions: () => ({ js: '.js', dts: '.d.ts' }),
  inputOptions: { preserveEntrySignatures: 'strict' },
})
