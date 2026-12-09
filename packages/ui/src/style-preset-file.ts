import { decodeStylePreset, type StylePreset } from './style-presets.js'

const format = 'sigil-style-preset'
const version = 1
export const STYLE_PRESET_FILE_LIMIT = 4 * 1024 * 1024
type PresetData = Pick<StylePreset, 'name' | 'device' | 'values'>
type PresetFileResult =
  { ok: true; preset: PresetData } | { ok: false; reason: 'invalidFile' | 'unsupportedFile' }

export function writeStylePresetFile({ name, device, values }: PresetData): string {
  return JSON.stringify({ format, version, name, device, values }, null, 2) + '\n'
}

export function readStylePresetFile(text: string): PresetFileResult {
  try {
    const data: unknown = JSON.parse(text)
    if (!data || typeof data !== 'object' || !('format' in data) || data.format !== format)
      return { ok: false, reason: 'invalidFile' }
    if (!('version' in data) || typeof data.version !== 'number')
      return { ok: false, reason: 'invalidFile' }
    if (data.version !== version) return { ok: false, reason: 'unsupportedFile' }
    const { name, device, values } = data as Partial<PresetData>
    const preset = decodeStylePreset({ id: 'import', name, device, values })
    if (!preset) return { ok: false, reason: 'invalidFile' }
    return { ok: true, preset: { name: preset.name, device: preset.device, values: preset.values } }
  } catch {
    return { ok: false, reason: 'invalidFile' }
  }
}
