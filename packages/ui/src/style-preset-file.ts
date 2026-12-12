import { decodeStylePreset, stylePresetNameKey, type StylePresetData } from './style-presets.js'

const format = 'sigil-style-preset'
const collection = 'sigil-style-preset-collection'
const version = 1
export const STYLE_PRESET_FILE_LIMIT = 4 * 1024 * 1024
type PresetFileResult =
  | { ok: true; preset: StylePresetData }
  | { ok: true; presets: readonly StylePresetData[] }
  | { ok: false; reason: 'invalidFile' | 'duplicateFile' | 'unsupportedFile' }

export function writeStylePresetFile({ name, device, values }: StylePresetData): string {
  return JSON.stringify({ format, version, name, device, values }, null, 2) + '\n'
}

export function writeStylePresetCollection(presets: readonly StylePresetData[]): string {
  const entries = presets.map(({ name, device, values }) => ({ name, device, values }))
  return JSON.stringify({ format: collection, version, presets: entries }, null, 2) + '\n'
}

function decodeEntry(raw: unknown): StylePresetData | undefined {
  if (!raw || typeof raw !== 'object') return
  const { name, device, values } = raw as Partial<StylePresetData>
  const preset = decodeStylePreset({ id: 'import', name, device, values })
  if (preset) return { name: preset.name, device: preset.device, values: preset.values }
}

export function readStylePresetFile(text: string): PresetFileResult {
  try {
    const data: unknown = JSON.parse(text)
    if (
      !data ||
      typeof data !== 'object' ||
      !('format' in data) ||
      (data.format !== format && data.format !== collection)
    )
      return { ok: false, reason: 'invalidFile' }
    if (!('version' in data) || typeof data.version !== 'number')
      return { ok: false, reason: 'invalidFile' }
    if (data.version !== version) return { ok: false, reason: 'unsupportedFile' }
    if (data.format === format) {
      const preset = decodeEntry(data)
      return preset ? { ok: true, preset } : { ok: false, reason: 'invalidFile' }
    }
    if (!('presets' in data) || !Array.isArray(data.presets) || !data.presets.length)
      return { ok: false, reason: 'invalidFile' }
    const presets: StylePresetData[] = []
    const names = new Set<string>()
    for (const raw of data.presets as unknown[]) {
      const preset = decodeEntry(raw)
      if (!preset) return { ok: false, reason: 'invalidFile' }
      const key = stylePresetNameKey(preset.name)
      if (names.has(key)) return { ok: false, reason: 'duplicateFile' }
      names.add(key)
      presets.push(preset)
    }
    return { ok: true, presets }
  } catch {
    return { ok: false, reason: 'invalidFile' }
  }
}
