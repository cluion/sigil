import type { ResponsiveDevice } from '@cluion/sigil-core'
import {
  readAlignmentGuidePreferences,
  type AlignmentGuidePreferences,
} from './canvas-alignment-guides.js'
import {
  isCanvasZoom,
  deviceForViewportWidth,
  isViewportWidth,
  type CanvasZoom,
} from './viewport-width.js'

type ScrollOffset = { left: number; top: number }

export interface CanvasWorkspaceState {
  version: 1
  rootId: string
  selectionId: string | null
  mode: 'edit' | 'preview'
  device: ResponsiveDevice
  width: number | null
  editingZoom: CanvasZoom
  previewZoom: CanvasZoom
  alignmentGuides?: AlignmentGuidePreferences
  canvas: ScrollOffset
  frame: ScrollOffset
  regions: { id: string; left: number; top: number }[]
  disclosures: { id: string; open: boolean; authoredOpen: boolean }[]
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function scrollOffset(value: unknown): value is ScrollOffset {
  return record(value) && Number.isFinite(value.left) && Number.isFinite(value.top)
}

type StoredWorkspaceState = Omit<CanvasWorkspaceState, 'alignmentGuides'> & {
  alignmentGuides?: unknown
}

function validState(value: unknown, rootId: string): value is StoredWorkspaceState {
  if (!record(value) || value.version !== 1 || value.rootId !== rootId) return false
  const {
    selectionId,
    mode,
    device,
    width,
    editingZoom,
    previewZoom,
    canvas,
    frame,
    regions,
    disclosures,
  } = value
  return (
    (selectionId === null || typeof selectionId === 'string') &&
    (mode === 'edit' || mode === 'preview') &&
    (device === 'desktop' || device === 'tablet' || device === 'mobile') &&
    (width === null ||
      (typeof width === 'number' &&
        isViewportWidth(width) &&
        deviceForViewportWidth(width) === device)) &&
    isCanvasZoom(editingZoom) &&
    isCanvasZoom(previewZoom) &&
    scrollOffset(canvas) &&
    scrollOffset(frame) &&
    Array.isArray(regions) &&
    regions.every(
      (region) => record(region) && typeof region.id === 'string' && scrollOffset(region),
    ) &&
    Array.isArray(disclosures) &&
    disclosures.every(
      (item) =>
        record(item) &&
        typeof item.id === 'string' &&
        typeof item.open === 'boolean' &&
        typeof item.authoredOpen === 'boolean',
    )
  )
}

export function createWorkspaceSession(win: Window, scope: string) {
  const key = 'sigil:workspace-session:' + scope
  return {
    read(rootId: string): CanvasWorkspaceState | undefined {
      try {
        const raw = win.sessionStorage.getItem(key)
        if (raw === null) return
        const parsed: unknown = JSON.parse(raw)
        if (validState(parsed, rootId)) {
          return {
            ...parsed,
            alignmentGuides: readAlignmentGuidePreferences(parsed.alignmentGuides),
          }
        }
      } catch {
        // Blocked storage or an incompatible snapshot must not block the editor.
      }
    },
    write(state: CanvasWorkspaceState): void {
      try {
        win.sessionStorage.setItem(key, JSON.stringify(state))
      } catch {
        // Keep the current workspace usable when session storage is unavailable.
      }
    },
  }
}
