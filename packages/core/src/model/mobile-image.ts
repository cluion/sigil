import { RESPONSIVE_BREAKPOINT_WIDTHS } from './responsive-style.js'
import type { ComponentNode } from './types.js'

const pictureMarker = 'data-mobile-picture'
const sourceMarker = 'data-mobile-image'
const media = '(max-width: ' + RESPONSIVE_BREAKPOINT_WIDTHS.mobile + 'px)'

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
const checkedSources = new WeakMap<ComponentNode, string | null>()
export function mobileSourceUrl(node: ComponentNode | undefined): string | null {
  if (
    !node ||
    node.type !== 'section' ||
    node.tagName !== 'source' ||
    node.shortcode ||
    attribute(node, sourceMarker) !== 'v1' ||
    attribute(node, 'media') !== media
  )
    return null
  const known = checkedSources.get(node)
  if (known !== undefined) return known
  const url = attribute(node, 'srcset')
  const valid = isMobileImageUrl(url) ? url : null
  checkedSources.set(node, valid)
  return valid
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

export function isManagedMobileSource(node: ComponentNode): boolean {
  return (
    mobileSourceUrl(node) !== null &&
    Object.keys(node.attributes!).length === 3 &&
    !node.children?.length &&
    !Object.keys(node.style ?? {}).length &&
    undecorated(node)
  )
}

export function isEditableMobileSource(node: ComponentNode): boolean {
  return !node.locked && isManagedMobileSource(node)
}

function isPictureShape(picture: ComponentNode, image: ComponentNode): boolean {
  const [source, fallback] = picture.children ?? []
  return (
    picture.type === 'section' &&
    picture.tagName === 'picture' &&
    picture.attributes?.[pictureMarker] === 'v1' &&
    Object.keys(picture.attributes).length === 1 &&
    picture.style?.display === 'contents' &&
    Object.keys(picture.style).length === 1 &&
    picture.children?.length === 2 &&
    !!source &&
    isManagedMobileSource(source) &&
    fallback?.id === image.id &&
    image.type === 'image' &&
    (image.tagName ?? 'img').toLowerCase() === 'img' &&
    !image.shortcode &&
    undecorated(picture)
  )
}

/** This wrapper may move with its fallback image, or disappear when the override is cleared. */
export function isMobileImagePicture(picture: ComponentNode, image: ComponentNode): boolean {
  return !picture.locked && !picture.children?.[0]?.locked && isPictureShape(picture, image)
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
  const image = picture.children?.[1]
  if (image && isPictureShape(picture, image)) return image
}
