import { createSelectionPins, type SelectionPinViewport } from './selection-pins.js'
import {
  createViewportPresetNames,
  normalizeViewportPresetName,
  MAX_VIEWPORT_PRESET_NAME_LENGTH,
} from './viewport-preset-names.js'

export const MAX_LAYER_SEARCH_NAME_LENGTH = MAX_VIEWPORT_PRESET_NAME_LENGTH

export function createLayerSearchPresets(
  view: Window | null,
  scope: string,
  rootId: string,
  onChange: () => void,
) {
  const pins = createSelectionPins(view, scope, rootId, onChange, 'layer-search')
  const prefix = 'sigil:layer-search-name:' + JSON.stringify([scope, rootId]) + ':'
  let storage: Storage | undefined
  try {
    storage = view?.localStorage
  } catch {
    // Names stay available in this editor when browser storage is blocked.
  }
  const names = createViewportPresetNames(storage, prefix)
  const nameKey = (key: string, savedAt: number) => JSON.stringify([key, savedAt])
  function onStorage(event: StorageEvent) {
    if (event.storageArea === storage && event.key?.startsWith(prefix)) onChange()
  }
  if (storage) view?.addEventListener('storage', onStorage)

  return {
    list: () =>
      pins.entries().map(([key, savedAt, viewport]) => ({
        key,
        savedAt,
        name: names.read(nameKey(key, savedAt)),
        ...(viewport && { viewport }),
      })),
    setViewport(key: string, savedAt: number, viewport?: SelectionPinViewport) {
      return pins.setViewport(key, viewport, savedAt)
    },
    save(key: string, name?: string): boolean {
      if (pins.list().includes(key)) return false
      pins.set(key, true)
      if (name) {
        const entry = pins.entries().find(([id]) => id === key)
        if (entry) names.write(nameKey(key, entry[1]), name)
      }
      return true
    },
    rename(key: string, savedAt: number, draft: string): boolean {
      const name = normalizeViewportPresetName(draft)
      if (
        name === undefined ||
        !pins.entries().some(([id, time]) => id === key && time === savedAt)
      )
        return false
      names.write(nameKey(key, savedAt), name || undefined)
      return true
    },
    remove(key: string, savedAt: number) {
      if (!pins.entries().some(([id, time]) => id === key && time === savedAt)) return
      pins.set(key, false)
      names.write(nameKey(key, savedAt))
    },
    destroy() {
      pins.destroy()
      if (storage) view?.removeEventListener('storage', onStorage)
    },
  }
}
