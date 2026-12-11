export type TemplateGallerySource = 'all' | 'pinned' | 'recent'
type TemplateGalleryOrder = 'default' | 'name' | 'pinned'

interface TemplateGalleryState {
  query: string
  category: string
  source: TemplateGallerySource
  order: TemplateGalleryOrder
}

function isGalleryState(value: unknown): value is TemplateGalleryState & { version: 1 } {
  if (!value || typeof value !== 'object') return false
  const { version, query, category, source, order } = value as Record<string, unknown>
  return (
    version === 1 &&
    typeof query === 'string' &&
    typeof category === 'string' &&
    (source === 'all' || source === 'pinned' || source === 'recent') &&
    (order === 'default' || order === 'name' || order === 'pinned')
  )
}

export function createTemplateGallerySession(win: Pick<Window, 'sessionStorage'>, scope: string) {
  const key = (rootId: string) =>
    'sigil:template-gallery-session:' + JSON.stringify([scope, rootId])

  return {
    read(rootId: string): TemplateGalleryState | undefined {
      try {
        const raw = win.sessionStorage.getItem(key(rootId))
        if (!raw) return
        const saved: unknown = JSON.parse(raw)
        if (isGalleryState(saved)) return saved
      } catch {
        // Invalid or unavailable storage leaves the gallery at its default view.
      }
    },
    write(rootId: string, state: TemplateGalleryState): void {
      try {
        win.sessionStorage.setItem(key(rootId), JSON.stringify({ ...state, version: 1 }))
      } catch {
        // Changes still apply to the open gallery.
      }
    },
  }
}
