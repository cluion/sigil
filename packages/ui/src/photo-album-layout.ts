import type { ComponentNode, ResponsiveDevice, Style } from '@cluion/sigil-core'
import { imageFramingRatios, type FocusPoint } from './image-crop-geometry.js'

export const albumDevices = [
  'desktop',
  'tablet',
  'mobile',
] as const satisfies readonly ResponsiveDevice[]
export const albumColumnOptions = [1, 2, 3, 4] as const
export const albumGaps = { compact: '0.5rem', standard: '1rem', spacious: '1.5rem' } as const

export interface MediaAlbumLayout {
  columns?: Partial<Record<ResponsiveDevice, (typeof albumColumnOptions)[number]>>
  gap?: keyof typeof albumGaps
  photoRatio?: (typeof imageFramingRatios)[number]
}

const automaticLimits: Record<ResponsiveDevice, number> = { desktop: 3, tablet: 2, mobile: 1 }

export function defaultAlbumColumns(photoCount: number, device: ResponsiveDevice): number {
  return Math.min(Math.max(photoCount, 1), automaticLimits[device])
}

export const photoFigureStyle: Readonly<Style> = { margin: '0', 'min-width': '0' }
export const photoCaptionStyle: Readonly<Style> = {
  'margin-top': '0.5rem',
  'white-space': 'pre-wrap',
  'overflow-wrap': 'anywhere',
}

export function albumImageStyle(
  photoRatio?: MediaAlbumLayout['photoRatio'],
  cropFocus?: FocusPoint,
): Style {
  const style: Style = { display: 'block', width: '100%', height: 'auto' }
  if (photoRatio && imageFramingRatios.includes(photoRatio)) {
    style['aspect-ratio'] = photoRatio
    style['object-fit'] = 'cover'
    if (
      cropFocus &&
      [cropFocus.x, cropFocus.y].every(
        (value) => Number.isFinite(value) && value >= 0 && value <= 100,
      )
    )
      style['object-position'] = `${cropFocus.x}% ${cropFocus.y}%`
  }
  return style
}

function columns(count: number): string {
  return count === 1 ? 'minmax(0, 1fr)' : `repeat(${count}, minmax(0, 1fr))`
}

export function photoAlbumLayout(
  photoCount: number,
  options?: MediaAlbumLayout,
): Pick<ComponentNode, 'style' | 'responsiveStyles'> {
  function deviceColumns(device: ResponsiveDevice): string {
    const choice = options?.columns?.[device]
    return columns(
      choice && albumColumnOptions.includes(choice)
        ? choice
        : defaultAlbumColumns(photoCount, device),
    )
  }
  const desktop = deviceColumns('desktop')
  const tablet = deviceColumns('tablet')
  const mobile = deviceColumns('mobile')
  const gap = options?.gap
  const style = {
    display: 'grid',
    'grid-template-columns': desktop,
    gap: gap && Object.hasOwn(albumGaps, gap) ? albumGaps[gap] : albumGaps.standard,
    'align-items': 'start',
  }
  const responsiveStyles = {
    ...(tablet === desktop ? {} : { tablet: { 'grid-template-columns': tablet } }),
    ...(mobile === tablet ? {} : { mobile: { 'grid-template-columns': mobile } }),
  }
  return tablet === desktop && mobile === tablet ? { style } : { style, responsiveStyles }
}
