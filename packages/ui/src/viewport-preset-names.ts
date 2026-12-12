import { createWorkspaceStorageValues } from './workspace-storage-values.js'

export const MAX_VIEWPORT_PRESET_NAME_LENGTH = 40

export function normalizeViewportPresetName(value: string): string | undefined {
  const name = value.trim().normalize('NFC')
  return name.length <= MAX_VIEWPORT_PRESET_NAME_LENGTH && !/[\p{Cc}\p{Cs}]/u.test(name)
    ? name
    : undefined
}

export function createViewportPresetNames(storage: Storage | undefined, prefix: string) {
  return createWorkspaceStorageValues(
    storage,
    prefix,
    (value) => normalizeViewportPresetName(value ?? '') || undefined,
    (name: string) => name,
  )
}
