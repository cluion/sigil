import { RESPONSIVE_BREAKPOINT_WIDTHS } from './responsive-style.js'
import type { ComponentNode } from './types.js'

const pictureMarker = 'data-mobile-picture'
const sourceMarker = 'data-mobile-image'
export type ImageSourceDevice = 'mobile' | 'tablet'

export const responsiveImageSourceMedia = {
  mobile: `(max-width: ${RESPONSIVE_BREAKPOINT_WIDTHS.mobile}px)`,
  tablet: `(max-width: ${RESPONSIVE_BREAKPOINT_WIDTHS.tablet}px)`,
} as const

function attribute(node: ComponentNode, name: string): string | undefined {
  const attrs = node.attributes
  if (!attrs || Object.hasOwn(attrs, name)) return attrs?.[name]
  const key = Object.keys(attrs).find((key) => key.toLowerCase() === name)
  return key === undefined ? undefined : attrs[key]
}

/** A descriptor-free srcset must contain exactly one image URL. */
export function isMobileImageUrl(value: string | undefined): value is string {
  if (!value || /[\s\p{Cc}\\]/u.test(value) || value.startsWith(',') || value.endsWith(','))
    return false
  if (/^data:/i.test(value)) return /^data:image\/[a-z\d.+-]+(?:;[^,]*)?,.+$/i.test(value)
  try {
    const url = new URL(value, 'https://example.invalid/')
    return (
      !value.startsWith('#') && /^https?:$/.test(url.protocol) && !url.username && !url.password
    )
  } catch {
    return false
  }
}

// The same immutable source is inspected by the fields, image tools and layer tree.
const checkedSources = new WeakMap<
  ComponentNode,
  { device: ImageSourceDevice; url: string } | null
>()
export function readResponsiveImageSource(
  node: ComponentNode | undefined,
): Readonly<{ device: ImageSourceDevice; url: string }> | null {
  if (
    !node ||
    node.type !== 'section' ||
    node.tagName !== 'source' ||
    node.shortcode ||
    attribute(node, sourceMarker) !== 'v1'
  )
    return null
  const known = checkedSources.get(node)
  if (known !== undefined) return known
  const media = attribute(node, 'media')
  const device: ImageSourceDevice | undefined =
    media === responsiveImageSourceMedia.mobile
      ? 'mobile'
      : media === responsiveImageSourceMedia.tablet
        ? 'tablet'
        : undefined
  const url = attribute(node, 'srcset')
  const valid = device && isMobileImageUrl(url) ? { device, url } : null
  checkedSources.set(node, valid)
  return valid
}

export function mobileSourceUrl(node: ComponentNode | undefined): string | null {
  const source = readResponsiveImageSource(node)
  return source?.device === 'mobile' ? source.url : null
}

/** Authored sources precede any host-provided candidates in narrow-to-wide order. */
export function findResponsivePictureSource(
  picture: ComponentNode,
  device: ImageSourceDevice,
): ComponentNode | undefined {
  const [first, second] = picture.children ?? []
  const leading = readResponsiveImageSource(first)
  if (leading?.device === device) return first
  if (leading?.device === 'mobile' && readResponsiveImageSource(second)?.device === device)
    return second
}

/** Read the authored override, allowing the mobile viewport to inherit tablet artwork. */
export function responsivePictureUrl(
  picture: ComponentNode,
  device: 'desktop' | ImageSourceDevice,
): string | null {
  if (device === 'desktop') return null
  const source = findResponsivePictureSource(picture, device)
  const fallback =
    device === 'mobile' && !source ? findResponsivePictureSource(picture, 'tablet') : undefined
  return readResponsiveImageSource(source ?? fallback)?.url ?? null
}

function undecorated(node: ComponentNode): boolean {
  return !(
    node.name ||
    node.className ||
    node.content ||
    node.shortcode ||
    node.hidden ||
    node.hiddenOn?.length ||
    Object.keys(node.responsiveStyles ?? {}).length
  )
}

export function isManagedResponsiveImageSource(node: ComponentNode): boolean {
  return (
    readResponsiveImageSource(node) !== null &&
    Object.keys(node.attributes!).length === 3 &&
    !node.children?.length &&
    !Object.keys(node.style ?? {}).length &&
    undecorated(node)
  )
}

export function isEditableResponsiveImageSource(node: ComponentNode): boolean {
  return !node.locked && isManagedResponsiveImageSource(node)
}

export function isEditableMobileSource(node: ComponentNode): boolean {
  return mobileSourceUrl(node) !== null && isEditableResponsiveImageSource(node)
}

function isPictureShape(picture: ComponentNode, image: ComponentNode): boolean {
  if (picture.type !== 'section' || picture.tagName !== 'picture') return false
  const children = picture.children ?? []
  const fallback = children.at(-1)
  const sources = children.slice(0, -1)
  return (
    picture.attributes?.[pictureMarker] === 'v1' &&
    Object.keys(picture.attributes).length === 1 &&
    picture.style?.display === 'contents' &&
    Object.keys(picture.style).length === 1 &&
    (sources.length === 1 || sources.length === 2) &&
    sources.every(isManagedResponsiveImageSource) &&
    (sources.length === 1 ||
      (readResponsiveImageSource(sources[0])?.device === 'mobile' &&
        readResponsiveImageSource(sources[1])?.device === 'tablet')) &&
    fallback?.id === image.id &&
    image.type === 'image' &&
    (image.tagName ?? 'img').toLowerCase() === 'img' &&
    !image.shortcode &&
    undecorated(picture)
  )
}

/** This wrapper may move with its fallback image, or disappear when the override is cleared. */
export function isMobileImagePicture(picture: ComponentNode, image: ComponentNode): boolean {
  return (
    !picture.locked &&
    isPictureShape(picture, image) &&
    !picture.children?.some((child) => child.id !== image.id && child.locked)
  )
}

function isLayoutBox(link: ComponentNode): boolean {
  return (
    link.tagName?.toLowerCase() === 'a' &&
    link.type === 'section' &&
    attribute(link, 'data-image-link') === 'layout-v1' &&
    !link.shortcode &&
    !link.content &&
    link.children?.length === 1 &&
    link.style?.['grid-template-columns'] === 'minmax(0, 1fr)' &&
    link.style?.['grid-template-rows'] === 'minmax(0, 1fr)' &&
    ['grid', 'inline-grid', 'none'].includes(link.style.display ?? '')
  )
}

/** The one-image layout box survives saving and can remain after clearing its href. */
export function isImageLinkLayout(link: ComponentNode, image: ComponentNode): boolean {
  const child = link.children?.[0]
  return (
    isLayoutBox(link) &&
    !!child &&
    (child.id === image.id || isMobileImagePicture(child, image)) &&
    image.type === 'image' &&
    (image.tagName ?? 'img').toLowerCase() === 'img' &&
    !image.shortcode
  )
}

function isPlainImageLink(link: ComponentNode): boolean {
  return (
    link.type === 'section' &&
    link.tagName?.toLowerCase() === 'a' &&
    link.children?.length === 1 &&
    !!attribute(link, 'href')?.trim() &&
    Object.keys(link.attributes!).every((key) =>
      ['href', 'target', 'rel'].includes(key.toLowerCase()),
    ) &&
    !Object.keys(link.style ?? {}).length &&
    undecorated(link)
  )
}

/** Return the fallback image of a generated picture or its dedicated single-image link, including locked groups. */
export function mobileImageFallback(node: ComponentNode): ComponentNode | undefined {
  const picture = isLayoutBox(node) || isPlainImageLink(node) ? node.children![0]! : node
  if (picture.tagName !== 'picture') return
  const image = picture.children?.at(-1)
  if (image && isPictureShape(picture, image)) return image
}
