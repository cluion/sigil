import { createWorkspaceStorageValues } from './workspace-storage-values.js'

export type ToolbarActionLayout = 'all' | 'focused' | 'adaptive'

export function isToolbarActionLayout(value: unknown): value is ToolbarActionLayout {
  return value === 'all' || value === 'focused' || value === 'adaptive'
}

const namespace = 'sigil:toolbar-action-layout:'
const layoutEvent = 'sigil-toolbar-action-layout'

export function createToolbarActionLayout(
  view: Window | null,
  scope: string | false,
  onChange: () => void,
) {
  const key = JSON.stringify(scope)
  let storage: Storage | undefined
  if (view && scope !== false) {
    try {
      storage = view.localStorage
    } catch {
      // Workspace preferences can still be used for this editor session.
    }
  }
  const values = createWorkspaceStorageValues<ToolbarActionLayout>(
    storage,
    namespace,
    (raw) => (isToolbarActionLayout(raw) ? raw : undefined),
    (value) => value,
  )
  let current = values.read(key) ?? 'all'

  function sync() {
    const next = values.read(key) ?? 'all'
    if (next === current) return
    current = next
    onChange()
  }
  function onStorage(event: StorageEvent) {
    if (event.key === null || event.key === namespace + key) sync()
  }
  function onLayout(event: Event) {
    if ((event as CustomEvent<string>).detail === key) sync()
  }
  if (storage) {
    view?.addEventListener('storage', onStorage)
    view?.addEventListener(layoutEvent, onLayout)
  }

  return {
    get: () => current,
    set(next: ToolbarActionLayout) {
      if (next === current) return
      const saved = values.write(key, next)
      current = next
      onChange()
      if (saved) view?.dispatchEvent(new CustomEvent(layoutEvent, { detail: key }))
    },
    sessionOnly: () => scope !== false && values.hasPending(key),
    destroy() {
      view?.removeEventListener('storage', onStorage)
      view?.removeEventListener(layoutEvent, onLayout)
    },
  }
}
