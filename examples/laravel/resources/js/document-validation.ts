import {
  isPageDirection,
  isPageLanguageTag,
  readPageIcon,
  responsiveImageSourceMedia,
  isPageMetadataText,
  readPageMetadataUrl,
  type SigilDoc,
} from '@cluion/sigil-core'

// Match this example's server admission policy; this is intentionally a native-block subset.
const nodeTypes = new Set(['section', 'column', 'text', 'image', 'button'])
const tags = new Set([
  'section',
  'div',
  'article',
  'header',
  'footer',
  'main',
  'nav',
  'aside',
  'p',
  'span',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'em',
  'u',
  's',
  'mark',
  'sup',
  'sub',
  'b',
  'i',
  'small',
  'blockquote',
  'cite',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'a',
  'button',
  'img',
  'picture',
  'source',
  'figure',
  'figcaption',
  'details',
  'summary',
  'table',
  'caption',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'hr',
  'br',
])
const devices = ['desktop', 'tablet', 'mobile']
const nodeFields = [
  'id',
  'type',
  'tagName',
  'attributes',
  'style',
  'responsiveStyles',
  'className',
  'content',
  'children',
  'name',
  'locked',
  'hidden',
  'hiddenOn',
  'contentsSource',
]
const styleProperties = new Set([
  'box-sizing',
  'width',
  'min-width',
  'max-width',
  'height',
  'min-height',
  'max-height',
  'display',
  'flex',
  'flex-flow',
  'flex-direction',
  'flex-wrap',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'align-items',
  'align-self',
  'align-content',
  'justify-content',
  'justify-items',
  'justify-self',
  'gap',
  'row-gap',
  'column-gap',
  'grid-gap',
  'grid-row-gap',
  'grid-column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'grid-auto-flow',
  'grid-column',
  'grid-row',
  'margin',
  'margin-inline',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'overflow',
  'overflow-x',
  'overflow-y',
  'overflow-wrap',
  'color',
  'background',
  'background-color',
  'background-image',
  'border',
  'border-width',
  'border-style',
  'border-color',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-radius',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'box-shadow',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-transform',
  'text-decoration',
  'white-space',
  'text-wrap-style',
  'word-break',
  'list-style',
  'list-style-type',
  'appearance',
  'cursor',
  'opacity',
  'transform',
  'rotate',
  'scale',
  'object-fit',
  'object-position',
  'aspect-ratio',
])
const styleFunctions = new Set([
  'rgb',
  'rgba',
  'hsl',
  'hsla',
  'linear-gradient',
  'radial-gradient',
  'repeating-linear-gradient',
  'repeating-radial-gradient',
  'minmax',
  'repeat',
  'calc',
  'min',
  'max',
  'clamp',
  'fit-content',
  'translate',
  'translatex',
  'translatey',
  'scale',
  'scalex',
  'scaley',
  'rotate',
])
const attributeNames = new Set([
  'id',
  'class',
  'title',
  'role',
  'alt',
  'src',
  'href',
  'target',
  'rel',
  'type',
  'width',
  'height',
  'loading',
  'scope',
  'tabindex',
  'start',
  'reversed',
  'value',
])
const encoder = new TextEncoder()
export const maxDocumentDepth = 32
export class DocumentSizeError extends Error {}
class DocumentNodeLimitError extends Error {}
const maxDocumentNodes = 5000

export function isDocumentByteLimit(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function invalid(path: string): never {
  throw new Error(`Invalid document: ${path}`)
}

function matchesEntire(value: string, pattern: RegExp): boolean {
  return pattern.exec(value)?.[0] === value
}

function assertRecord(value: unknown, path: string): asserts value is Record<string, unknown> {
  if (!isRecord(value)) invalid(path)
}

function assertFields(value: Record<string, unknown>, allowed: string[], path: string): void {
  if (Object.keys(value).some((key) => !allowed.includes(key))) invalid(path)
}

function isValidText(value: unknown, maxBytes: number): value is string {
  return (
    typeof value === 'string' &&
    !/\p{Cs}/u.test(value) &&
    encoder.encode(value).length <= maxBytes &&
    Array.from(value).every((character) => {
      const code = character.charCodeAt(0)
      return code !== 127 && (code >= 32 || [9, 10, 13].includes(code))
    })
  )
}

function assertText(value: unknown, maxBytes: number, path: string): asserts value is string {
  if (!isValidText(value, maxBytes)) invalid(path)
}

function assertIdentifier(value: unknown, path: string): asserts value is string {
  if (typeof value !== 'string' || !matchesEntire(value, /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/))
    invalid(path)
}

function isSafeUrl(value: string, link = false): boolean {
  if (value === '') return true
  if (
    Array.from(value).some(
      (character) => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127,
    ) ||
    /[\\<>"']/.test(value) ||
    /%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(value)
  )
    return false
  if (value.startsWith('/') && !value.startsWith('//')) return true
  if (link && value.startsWith('#')) return true
  if (link && matchesEntire(value, /^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/)) return true
  if (link && matchesEntire(value, /^tel:\+?[0-9][0-9().-]{0,31}$/)) return true
  try {
    const url = new URL(value)
    return (
      /^https?:\/\//i.test(value) &&
      ['http:', 'https:'].includes(url.protocol) &&
      url.hostname.length > 0 &&
      !url.username &&
      !url.password
    )
  } catch {
    return false
  }
}

export function isPersistentAssetUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    encoder.encode(value).length <= 2048 &&
    isSafeUrl(value)
  )
}

const maxContentBytes = 100000

export function acceptsGalleryCaption(value: string): boolean {
  return isValidText(value, maxContentBytes)
}

export function validateGalleryDocument(
  doc: SigilDoc,
  maxBytes: number,
  operation: 'insert-album' | 'edit-caption' = 'insert-album',
): string | undefined {
  try {
    assertDocument(doc, maxBytes)
  } catch (error) {
    if (error instanceof DocumentNodeLimitError) {
      if (operation === 'edit-caption')
        return '新增圖說會超過 5,000 個元件。請先移除頁面中不需要的元件，再加入圖說。'
      return '加入相簿後會超過 5,000 個元件。請減少照片或清除部分圖說，再試一次。'
    }
    if (error instanceof DocumentSizeError) {
      if (operation === 'edit-caption') return '套用後會超過頁面的儲存容量。請縮短圖說，再試一次。'
      return '加入相簿後會超過頁面的儲存容量。請縮短文字或減少照片，再試一次。'
    }
    if (operation === 'edit-caption') return '這段圖說無法儲存到目前的頁面。請檢查圖說與頁面內容。'
    return '這份相簿無法儲存到目前的頁面。請檢查照片與圖說。'
  }
}

export function validateDataTableDocument(doc: SigilDoc, maxBytes: number): string | undefined {
  try {
    assertDocument(doc, maxBytes)
  } catch (error) {
    if (error instanceof DocumentNodeLimitError)
      return '套用表格後會超過 5,000 個元件。請減少資料列或欄位。'
    if (error instanceof DocumentSizeError)
      return '套用表格後會超過頁面的儲存容量。請縮短文字或減少資料列。'
    return '這份表格無法儲存到目前的頁面。請檢查表格內容。'
  }
}

export function validateTableOfContentsDocument(
  doc: SigilDoc,
  maxBytes: number,
): string | undefined {
  try {
    assertDocument(doc, maxBytes)
  } catch (error) {
    if (error instanceof DocumentNodeLimitError)
      return '加入目錄後會超過 5,000 個元件。請減少章節或移除頁面中的元件。'
    if (error instanceof DocumentSizeError)
      return '加入目錄後會超過頁面的儲存容量。請減少章節或縮短目錄名稱。'
    return '目前的目錄無法儲存到這份文件。請檢查章節與頁面內容。'
  }
}

export function acceptsImageAttribute(name: 'src' | 'alt', value: string): boolean {
  if (name === 'alt') return isValidText(value, 2048)
  if (!isPersistentAssetUrl(value)) return false
  if (value.startsWith('/')) return true

  // FILTER_VALIDATE_URL checks the original ASCII URL and hostname before browser normalization.
  if (!/^[!-~]+$/.test(value)) return false
  const host = /^https?:\/\/(\[[a-f\d:.]+\]|[a-z\d.-]+)(?::\d{0,5})?(?:[/?#]|$)/i.exec(value)?.[1]
  if (!host || host === '0') return false
  if (host.startsWith('[')) return true
  const domain = host.replace(/\.$/, '')
  return (
    domain.length <= 253 &&
    domain.split('.').every((label) => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label))
  )
}

function assertResponsiveImageSource(node: Record<string, unknown>, inPicture: boolean): void {
  const attributes = node.attributes
  if (node.type !== 'section' || !inPicture) invalid('node.tagName')
  assertRecord(attributes, 'source.attributes')
  assertFields(attributes, ['data-mobile-image', 'media', 'srcset'], 'source.attributes')
  if (
    attributes['data-mobile-image'] !== 'v1' ||
    (attributes.media !== responsiveImageSourceMedia.mobile &&
      attributes.media !== responsiveImageSourceMedia.tablet) ||
    typeof attributes.srcset !== 'string' ||
    attributes.srcset.endsWith(',') ||
    /[\s\p{Cc}]/u.test(attributes.srcset) ||
    !acceptsImageAttribute('src', attributes.srcset)
  )
    invalid('source.attributes')
}

function assertAttributes(value: unknown, path: string, tag: unknown): void {
  assertRecord(value, path)
  for (const [name, attribute] of Object.entries(value)) {
    if (
      (!attributeNames.has(name) && !matchesEntire(name, /^(?:aria|data)-[a-z][a-z0-9-]*$/)) ||
      name.startsWith('data-sigil')
    )
      invalid(path)
    assertText(attribute, 2048, path)
    if ((name === 'src' || name === 'href') && !isSafeUrl(attribute, name === 'href')) invalid(path)
    if (name === 'target' && !['_self', '_blank'].includes(attribute)) invalid(path)
    if (name === 'type' && attribute !== 'button') invalid(path)
    if (
      name === 'scope' &&
      (tag !== 'th' || !['col', 'row', 'colgroup', 'rowgroup'].includes(attribute))
    )
      invalid(path)
    if (
      name === 'tabindex' &&
      (attribute !== '0' || tag !== 'div' || value['data-table-block'] !== 'v1')
    )
      invalid(path)
    if (name === 'loading' && !['lazy', 'eager'].includes(attribute)) invalid(path)
    if (['width', 'height'].includes(name) && !matchesEntire(attribute, /^[1-9][0-9]{0,4}$/))
      invalid(path)
    if (name === 'start' || name === 'value') {
      const number = Number(attribute)
      if (
        tag !== (name === 'start' ? 'ol' : 'li') ||
        !matchesEntire(attribute, /^[+-]?[0-9]{1,10}$/) ||
        number < -2147483648 ||
        number > 2147483647
      )
        invalid(`${path}.${name}`)
    }
    if (
      name === 'reversed' &&
      (tag !== 'ol' || (attribute !== '' && attribute.toLowerCase() !== 'reversed'))
    )
      invalid(`${path}.${name}`)
  }
}

function isAcceptedCssValue(value: unknown, property: string): boolean {
  if (!isValidText(value, 2048) || !value.trim()) return false
  if (property === 'font-family') {
    const family = '(?:[A-Za-z][A-Za-z0-9 -]*|"[A-Za-z0-9 -]+"|\'[A-Za-z0-9 -]+\')'
    return matchesEntire(value, new RegExp(`^${family}(?:\\s*,\\s*${family})*$`))
  }
  if (
    !matchesEntire(value, /^[A-Za-z0-9#.,%+*/() -]+$/) ||
    value.includes('/*') ||
    value.includes('*/')
  )
    return false
  if (
    property === 'background-image' &&
    !matchesEntire(value.trim(), /^(?:none|(?:repeating-)?(?:linear|radial)-gradient\(.*\))$/i)
  )
    return false
  if (property === 'grid-auto-flow')
    return matchesEntire(
      value.trim(),
      /^(?:row|column|dense|(?:row|column) +dense|dense +(?:row|column)|initial|inherit|unset|revert(?:-layer)?)$/i,
    )
  for (const match of value.matchAll(/([A-Za-z][A-Za-z0-9-]*)\s*\(/g)) {
    if (!styleFunctions.has(match[1]!.toLowerCase())) return false
  }
  let depth = 0
  for (const character of value) {
    if (character === '(' && ++depth > 16) return false
    if (character === ')' && --depth < 0) return false
  }
  return depth === 0
}

export function acceptsCustomGridTracks(value: string): boolean {
  return isAcceptedCssValue(value, 'grid-template-columns')
}

export function acceptsStyleDeclaration(property: string, value: string): boolean {
  return styleProperties.has(property) && isAcceptedCssValue(value, property)
}

export function acceptsColorValue(value: string): boolean {
  return isAcceptedCssValue(value, 'color')
}

export function acceptsSpacingValue(value: string): boolean {
  return isAcceptedCssValue(value, 'padding')
}

export function acceptsTypographyValue(property: string, value: string): boolean {
  return isAcceptedCssValue(value, property)
}

function assertStyle(value: unknown, path: string): void {
  assertRecord(value, path)
  for (const [property, declaration] of Object.entries(value)) {
    if (!styleProperties.has(property)) invalid(path)
    if (!isAcceptedCssValue(declaration, property)) invalid(`${path}.${property}`)
  }
}

function assertMeta(value: unknown): void {
  assertRecord(value, 'meta')
  assertFields(
    value,
    [
      'title',
      'seoTitle',
      'description',
      'canonicalUrl',
      'shareImageUrl',
      'shareImageAlt',
      'icon',
      'language',
      'direction',
      'device',
      'updatedAt',
    ],
    'meta',
  )
  if ('title' in value) assertText(value.title, 1000, 'meta.title')
  for (const field of ['seoTitle', 'description', 'shareImageAlt'] as const) {
    if (field in value && !isPageMetadataText(field, value[field])) invalid(`meta.${field}`)
  }
  for (const field of ['canonicalUrl', 'shareImageUrl'] as const) {
    if (field in value && !readPageMetadataUrl(value[field])) invalid(`meta.${field}`)
  }
  if ('icon' in value && !readPageIcon(value.icon)) invalid('meta.icon')
  if ('language' in value && !isPageLanguageTag(value.language)) invalid('meta.language')
  if ('direction' in value && !isPageDirection(value.direction)) invalid('meta.direction')
  if ('device' in value && (typeof value.device !== 'string' || !devices.includes(value.device)))
    invalid('meta.device')
  if ('updatedAt' in value) {
    assertText(value.updatedAt, 40, 'meta.updatedAt')
    const match = value.updatedAt.match(
      /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|([+-])(\d{2}):(\d{2}))$/,
    )
    if (!match || match[0] !== value.updatedAt) invalid('meta.updatedAt')
    const year = Number(match[1]),
      month = Number(match[2]),
      day = Number(match[3])
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > days[month - 1]! ||
      Number(match[4]) > 23 ||
      Number(match[5]) > 59 ||
      Number(match[6]) > 59 ||
      Number(match[8] ?? 0) > 23 ||
      Number(match[9] ?? 0) > 59
    )
      invalid('meta.updatedAt')
  }
}

function assertStylesheets(value: unknown): void {
  if (!Array.isArray(value)) invalid('stylesheets')
  const ids = new Set<string>()
  const token = '(?:[a-z][a-z0-9-]*|\\*|[.#][A-Za-z_][A-Za-z0-9_-]*)'
  const compound =
    token +
    '(?:[.#][A-Za-z_][A-Za-z0-9_-]*|:(?:hover|focus|focus-visible|active|first-child|last-child))*'
  const selector = new RegExp(
    `^${compound}(?:\\s+(?:[>+~]\\s*)?${compound}|\\s*[>+~]\\s*${compound})*$`,
  )
  for (const sheet of value) {
    assertRecord(sheet, 'stylesheets')
    assertFields(sheet, ['id', 'rules'], 'stylesheets')
    assertIdentifier(sheet.id, 'stylesheets.id')
    if (ids.has(sheet.id)) invalid('stylesheets.id')
    ids.add(sheet.id)
    assertText(sheet.rules, 65536, 'stylesheets.rules')
    let remaining = sheet.rules.trim()
    while (remaining) {
      const rule = remaining.match(/^([^{}]+)\{([^{}]*)\}\s*/)
      if (!rule) invalid('stylesheets.rules')
      if (
        rule[1]!
          .trim()
          .split(',')
          .some((part) => !matchesEntire(part.trim(), selector))
      )
        invalid('stylesheets.rules')
      for (const declaration of rule[2]!.split(';')) {
        if (!declaration.trim()) continue
        const parts = declaration.match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/s)
        if (!parts) invalid('stylesheets.rules')
        assertStyle({ [parts[1]!]: parts[2] }, 'stylesheets.rules')
      }
      remaining = remaining.slice(rule[0].length)
    }
  }
}

export function acceptsDocumentStylesheets(stylesheets: unknown): boolean {
  try {
    assertStylesheets(stylesheets)
    return true
  } catch {
    return false
  }
}

/** Reject unsupported data before mounting; accepted data is returned without normalization. */
export function assertDocument(value: unknown, maxBytes = 1048576): asserts value is SigilDoc {
  if (!isDocumentByteLimit(maxBytes)) invalid('document byte limit')
  assertRecord(value, 'doc')
  assertFields(value, ['version', 'root', 'meta', 'stylesheets'], 'doc')
  if (value.version !== 1) invalid('doc')
  if (encoder.encode(JSON.stringify(value)).length > maxBytes)
    throw new DocumentSizeError('Invalid document: document exceeds the byte limit')
  const ids = new Set<string>()
  function visit(node: unknown, depth: number, inPicture = false): void {
    if (depth > maxDocumentDepth) invalid('root limits')
    if (ids.size >= maxDocumentNodes)
      throw new DocumentNodeLimitError('Invalid document: root limits')
    assertRecord(node, 'node')
    assertFields(node, nodeFields, 'node')
    assertIdentifier(node.id, 'node.id')
    if (ids.has(node.id)) invalid('duplicate node.id')
    ids.add(node.id)
    if (typeof node.type !== 'string' || !nodeTypes.has(node.type)) invalid('node.type')
    if ('tagName' in node && (typeof node.tagName !== 'string' || !tags.has(node.tagName)))
      invalid('node.tagName')
    for (const [field, limit] of [
      ['name', 500],
      ['content', maxContentBytes],
      ['className', 2048],
    ] as const) {
      if (field in node) assertText(node[field], limit, `node.${field}`)
    }
    if (
      'className' in node &&
      !matchesEntire(String(node.className), /^(?:[A-Za-z0-9_-]+(?: +[A-Za-z0-9_-]+)*)?$/)
    )
      invalid('node.className')
    for (const field of ['locked', 'hidden']) {
      if (field in node && typeof node[field] !== 'boolean') invalid(`node.${field}`)
    }
    if ('hiddenOn' in node) {
      const hidden = node.hiddenOn
      if (
        !Array.isArray(hidden) ||
        hidden.length > devices.length ||
        hidden.some((device) => typeof device !== 'string' || !devices.includes(device)) ||
        new Set(hidden).size !== hidden.length
      )
        invalid('node.hiddenOn')
    }
    if ('contentsSource' in node) {
      const source = node.contentsSource
      assertRecord(source, 'node.contentsSource')
      assertFields(
        source,
        ['headingId', 'labels', 'custom', 'fragment', 'indent'],
        'node.contentsSource',
      )
      assertIdentifier(source.headingId, 'node.contentsSource.headingId')
      assertRecord(source.labels, 'node.contentsSource.labels')
      assertFields(source.labels, devices, 'node.contentsSource.labels')
      if (node.tagName !== 'a' || !Object.keys(source.labels).length) invalid('node.contentsSource')
      for (const label of Object.values(source.labels))
        assertText(label, maxContentBytes, 'node.contentsSource.labels')
      if ('custom' in source && typeof source.custom !== 'boolean')
        invalid('node.contentsSource.custom')
      if (
        'indent' in source &&
        (typeof source.indent !== 'number' ||
          !Number.isInteger(source.indent) ||
          source.indent < 0 ||
          source.indent > 3)
      )
        invalid('node.contentsSource.indent')
      if ('fragment' in source) {
        assertText(source.fragment, 2048, 'node.contentsSource.fragment')
        if (!source.fragment.startsWith('#')) invalid('node.contentsSource.fragment')
      }
    }
    const picture = node.tagName === 'picture'
    if (
      picture &&
      (node.type !== 'section' ||
        !isRecord(node.attributes) ||
        node.attributes['data-mobile-picture'] !== 'v1')
    )
      invalid('picture.attributes')
    if (node.tagName === 'source') assertResponsiveImageSource(node, inPicture)
    else if ('attributes' in node)
      assertAttributes(node.attributes, 'node.attributes', node.tagName)
    if ('style' in node) assertStyle(node.style, 'node.style')
    if ('responsiveStyles' in node) {
      assertRecord(node.responsiveStyles, 'node.responsiveStyles')
      assertFields(node.responsiveStyles, ['tablet', 'mobile'], 'node.responsiveStyles')
      for (const [device, style] of Object.entries(node.responsiveStyles))
        assertStyle(style, `node.responsiveStyles.${device}`)
    }
    if ('children' in node) {
      if (!Array.isArray(node.children)) invalid('node.children')
      for (const child of node.children) visit(child, depth + 1, picture)
    }
  }
  visit(value.root, 1)
  if ('meta' in value) assertMeta(value.meta)
  if ('stylesheets' in value) assertStylesheets(value.stylesheets)
}
