import {
  isLinkDestination,
  migrate,
  type ComponentNode,
  type TemplateDef,
} from '@cluion/sigil-core'
import { isTemplateUsageNote } from './template-usage-note.js'

export const TEMPLATE_FILE_LIMIT = 4 * 1024 * 1024
export const TEMPLATE_COLLECTION_LIMIT = 24 * 1024 * 1024
export const TEMPLATE_COLLECTION_COUNT = 200
const format = 'sigil-template'
const collectionFormat = 'sigil-template-collection'
const version = 1
const collectionStart = `{"format":"${collectionFormat}","version":${version},"templates":[\n`
const collectionEnd = '\n]}\n'
const types = new Set(['section', 'column', 'text', 'image', 'button'])
const tags = new Set(
  'section div article header footer main nav aside p span h1 h2 h3 h4 h5 h6 strong em b i u s mark sup sub small blockquote cite ul ol li dl dt dd a button img picture source figure figcaption details summary table caption thead tbody tfoot tr th td hr br'.split(
    ' ',
  ),
)
const nodeFields = new Set(
  'id type tagName attributes style responsiveStyles className content children name locked hidden hiddenOn contentsSource'.split(
    ' ',
  ),
)
const attributes = new Set(
  'id class src srcset href target rel alt title role lang dir type open hidden width height loading decoding referrerpolicy tabindex start value colspan rowspan scope media sizes data-faq-accordion data-keyboard-focus-ring data-interaction-feedback data-mobile-image data-mobile-picture data-image-link data-table-block data-table-scroll-height'.split(
    ' ',
  ),
)
const functions = new Set(
  'rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient minmax repeat calc min max clamp fit-content var translate translatex translatey translate3d scale scalex scaley rotate skew skewx skewy matrix inset circle ellipse polygon'.split(
    ' ',
  ),
)

type TemplateData = Pick<TemplateDef, 'label' | 'category' | 'usageNote' | 'node'>
type FileResult =
  { ok: true; template: TemplateData } | { ok: false; reason: 'invalid' | 'version' | 'size' }
type UploadResult =
  | { kind: 'file'; file: FileResult }
  | { kind: 'collection'; templates: FileResult[] }
  | {
      kind: 'collection-error'
      reason: 'invalid' | 'version' | 'collection_size' | 'collection_count'
    }

export interface TemplateCollectionEntry {
  text: string
  bytes: number
}

const encoder = new TextEncoder()

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function safeImage(value: string): boolean {
  return (
    !value ||
    /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z0-9+/]+={0,2}$/i.test(value) ||
    (!/^(?:#|(?:tel|mailto):)/i.test(value) && isLinkDestination(value))
  )
}

function safeAttribute(name: string, value: unknown, tag: unknown): boolean {
  if (typeof value !== 'string') return false
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    if (code === 127 || (code < 32 && code !== 9 && code !== 10 && code !== 13)) return false
  }
  if (!attributes.has(name)) return /^aria-[a-z][a-z0-9-]*$/.test(name)
  if (name === 'href') return tag === 'a' && (!value || isLinkDestination(value))
  if (name === 'src') return tag === 'img' && safeImage(value)
  if (name === 'srcset') return (tag === 'img' || tag === 'source') && safeImage(value)
  if (name === 'type')
    return tag === 'button'
      ? value === 'button'
      : tag === 'source' && /^image\/[a-z0-9.+-]+$/i.test(value)
  if (name === 'target') return tag === 'a' && (value === '_self' || value === '_blank')
  if (name === 'rel') return !value.toLowerCase().split(/\s+/).includes('opener')
  if (name === 'referrerpolicy')
    return [
      'no-referrer',
      'same-origin',
      'strict-origin',
      'strict-origin-when-cross-origin',
    ].includes(value)
  return true
}

function safeStyle(value: unknown): boolean {
  if (!record(value)) return false
  return Object.entries(value).every(([name, css]) => {
    if (!/^(?:--[a-z0-9_-]+|-?[a-z][a-z0-9-]*)$/i.test(name) || name === 'constructor') return false
    if (typeof css !== 'string' || css.length > 2048) return false
    const declaration = css.replace(/\s*!important\s*$/i, '')
    if (/[/][*]|[*][/]|[^\p{L}\d#.,%+*/()[\] '"_-]/u.test(declaration)) return false
    return Array.from(declaration.matchAll(/([\p{L}_-][\p{L}\d_-]*)\s*\(/gu)).every(([, fn]) =>
      functions.has(fn!.toLowerCase()),
    )
  })
}

function nativeTree(root: unknown): root is ComponentNode {
  const pending = [{ node: root, depth: 0 }]
  const ids = new Set<string>()
  while (pending.length) {
    const { node, depth } = pending.pop()!
    if (!record(node) || depth > 32 || ids.size >= 5000) return false
    if (Object.keys(node).some((key) => !nodeFields.has(key))) return false
    if (typeof node.id !== 'string' || !/^[a-z0-9_-]{1,128}$/i.test(node.id) || ids.has(node.id))
      return false
    ids.add(node.id)
    if (typeof node.type !== 'string' || !types.has(node.type)) return false
    if (node.tagName !== undefined && (typeof node.tagName !== 'string' || !tags.has(node.tagName)))
      return false
    for (const key of ['name', 'className', 'content']) {
      if (node[key] !== undefined && typeof node[key] !== 'string') return false
    }
    for (const key of ['hidden', 'locked']) {
      if (node[key] !== undefined && typeof node[key] !== 'boolean') return false
    }
    const tag =
      node.tagName ??
      (node.type === 'image' ? 'img' : node.type === 'button' ? 'button' : undefined)
    if (
      node.attributes !== undefined &&
      (!record(node.attributes) ||
        !Object.entries(node.attributes).every(([name, value]) => safeAttribute(name, value, tag)))
    )
      return false
    if (node.style !== undefined && !safeStyle(node.style)) return false
    if (
      node.responsiveStyles !== undefined &&
      (!record(node.responsiveStyles) ||
        !Object.entries(node.responsiveStyles).every(
          ([device, style]) => (device === 'tablet' || device === 'mobile') && safeStyle(style),
        ))
    )
      return false
    if (node.children !== undefined) {
      if (!Array.isArray(node.children) || node.children.length + ids.size + pending.length > 5000)
        return false
      for (const child of node.children) pending.push({ node: child, depth: depth + 1 })
    }
  }
  return true
}

function label(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= 200 &&
    !/\p{Cc}/u.test(value)
  )
}

function decodeTemplate(data: unknown): FileResult {
  try {
    if (!record(data) || data.format !== format || !Number.isInteger(data.version))
      return { ok: false, reason: 'invalid' }
    if (data.version !== version) return { ok: false, reason: 'version' }
    if (
      !label(data.label) ||
      (data.category !== undefined && !label(data.category)) ||
      (data.usageNote !== undefined && !isTemplateUsageNote(data.usageNote)) ||
      !nativeTree(data.node)
    )
      return { ok: false, reason: 'invalid' }
    migrate({ version: 1, root: data.node })
    const usageNote = data.usageNote?.trim()
    return {
      ok: true,
      template: {
        label: data.label,
        category: data.category,
        ...(usageNote && { usageNote }),
        node: data.node,
      },
    }
  } catch {
    return { ok: false, reason: 'invalid' }
  }
}

export function readTemplateFile(text: string): FileResult {
  if (text.length > TEMPLATE_FILE_LIMIT || encoder.encode(text).byteLength > TEMPLATE_FILE_LIMIT)
    return { ok: false, reason: 'size' }
  try {
    return decodeTemplate(JSON.parse(text))
  } catch {
    return { ok: false, reason: 'invalid' }
  }
}

export function readTemplateUpload(text: string): UploadResult {
  if (text.length > TEMPLATE_COLLECTION_LIMIT)
    return { kind: 'collection-error', reason: 'collection_size' }
  const bytes = encoder.encode(text).byteLength
  if (bytes > TEMPLATE_COLLECTION_LIMIT)
    return { kind: 'collection-error', reason: 'collection_size' }
  const single = (data?: unknown): UploadResult => ({
    kind: 'file',
    file: bytes > TEMPLATE_FILE_LIMIT ? { ok: false, reason: 'size' } : decodeTemplate(data),
  })
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return single()
  }
  if (!record(data) || data.format !== collectionFormat) return single(data)
  if (!Number.isInteger(data.version)) return { kind: 'collection-error', reason: 'invalid' }
  if (data.version !== version) return { kind: 'collection-error', reason: 'version' }
  if (!Array.isArray(data.templates) || data.templates.length === 0)
    return { kind: 'collection-error', reason: 'invalid' }
  if (data.templates.length > TEMPLATE_COLLECTION_COUNT)
    return { kind: 'collection-error', reason: 'collection_count' }
  return {
    kind: 'collection',
    templates: data.templates.map((entry: unknown) => {
      const template = decodeTemplate(entry)
      if (!template.ok) return template
      try {
        if (encoder.encode(JSON.stringify(entry)).byteLength > TEMPLATE_FILE_LIMIT)
          return { ok: false, reason: 'size' }
        return template
      } catch {
        return { ok: false, reason: 'invalid' }
      }
    }),
  }
}

export function writeTemplateFile({
  label,
  category,
  usageNote,
  node,
}: TemplateData): string | undefined {
  const text = JSON.stringify({ format, version, label, category, usageNote, node }, null, 2) + '\n'
  if (readTemplateFile(text).ok) return text
}

export function prepareTemplateCollectionEntry(
  template: TemplateData,
): TemplateCollectionEntry | undefined {
  try {
    const text = writeTemplateFile(template)?.trimEnd()
    if (text) return { text, bytes: encoder.encode(text).byteLength }
  } catch {
    // A template from a host store may contain non-JSON values.
  }
}

export function templateCollectionBytes(
  entries: readonly Pick<TemplateCollectionEntry, 'bytes'>[],
): number {
  return (
    entries.reduce(
      (sum, entry) => sum + entry.bytes,
      collectionStart.length + collectionEnd.length,
    ) +
    Math.max(0, entries.length - 1) * 2
  )
}

export function writeTemplateCollection(
  entries: readonly TemplateCollectionEntry[],
): string | undefined {
  if (
    !entries.length ||
    entries.length > TEMPLATE_COLLECTION_COUNT ||
    templateCollectionBytes(entries) > TEMPLATE_COLLECTION_LIMIT
  )
    return undefined
  return collectionStart + entries.map((entry) => entry.text).join(',\n') + collectionEnd
}
