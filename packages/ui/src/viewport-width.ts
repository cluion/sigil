import {
  RESPONSIVE_BREAKPOINT_WIDTHS,
  type ResponsiveBreakpoint,
  type ResponsiveDevice,
} from '@cluion/sigil-core'

export const MIN_VIEWPORT_WIDTH = 1
export const MAX_VIEWPORT_WIDTH = 7680
export const COMPARE_DEVICE_WIDTHS = { desktop: 1024, tablet: 768, mobile: 375 } as const
export const CANVAS_ZOOM_CHOICES = ['fit', 1, 1.25, 1.5, 2] as const
export const MIN_CANVAS_ZOOM = 1
export const MAX_CANVAS_ZOOM = 2
export type CanvasZoom = 'fit' | number

export function isCanvasZoom(value: unknown): value is CanvasZoom {
  return (
    value === 'fit' ||
    (typeof value === 'number' && value >= MIN_CANVAS_ZOOM && value <= MAX_CANVAS_ZOOM)
  )
}

export function canvasZoomOption(value: string): CanvasZoom | undefined {
  const zoom = value === 'fit' ? value : Number(value)
  if (isCanvasZoom(zoom)) return zoom
}

export function breakpointPair(breakpoint: ResponsiveBreakpoint): readonly [number, number] {
  const edge = RESPONSIVE_BREAKPOINT_WIDTHS[breakpoint]
  return [edge, edge + 1]
}

export function isViewportDimension(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_VIEWPORT_WIDTH && value <= MAX_VIEWPORT_WIDTH
}

export const isViewportWidth = isViewportDimension

export function formatViewportSize(width: number, height?: number | null): string {
  return height == null ? `${width} px` : `${width} × ${height} px`
}

export function parseViewportSizeText(text: string) {
  const match = text
    .normalize('NFKC')
    .trim()
    .match(/^(-?\d+(?:\.\d+)?)\s*(?:px)?(?:\s*[x×]\s*(-?\d+(?:\.\d+)?)\s*(?:px)?)?$/i)
  if (match) return { width: Number(match[1]), height: match[2] ? Number(match[2]) : null }
}

export function deviceForViewportWidth(width: number): ResponsiveDevice {
  if (width <= RESPONSIVE_BREAKPOINT_WIDTHS.mobile) return 'mobile'
  if (width <= RESPONSIVE_BREAKPOINT_WIDTHS.tablet) return 'tablet'
  return 'desktop'
}
