import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import {
  createHttpProjectStore,
  ActivityRenameConflict,
  HttpError,
  renameActivity,
  restoreActivityBackup,
} from '../resources/js/http-project-store'
import { createHttpAssetStore } from '../resources/js/http-asset-store'
import { createActivityDownload } from '../resources/js/activity-download'
import { createActivityLayerClipboard } from '../resources/js/activity-layer-clipboard'
import {
  acceptsDocumentStylesheets,
  acceptsImageAttribute,
  acceptsStyleDeclaration,
  assertDocument,
  validateGalleryDocument,
  validateDataTableDocument,
} from '../resources/js/document-validation'

it('uses the document stylesheet policy for editor drafts', () => {
  const valid = [{ id: 'cards', rules: '.workshop-card { border-radius: 12px; }' }]
  expect(acceptsDocumentStylesheets(valid)).toBe(true)
  expect(acceptsDocumentStylesheets([...valid, { ...valid[0], id: 'cards' }])).toBe(false)
  expect(
    acceptsDocumentStylesheets([
      { id: 'mobile', rules: '@media (max-width: 480px) { p { color: red } }' },
    ]),
  ).toBe(false)
})

describe('activity layer clipboard', () => {
  it('reads a group across mounts within one login and clears it when the login changes', () => {
    const entries = new Map<string, string>()
    const storage = {
      getItem: (key: string) => entries.get(key) ?? null,
      removeItem: (key: string) => entries.delete(key),
      setItem: (key: string, value: string) => entries.set(key, value),
    } as unknown as Storage
    const clipboard = (scope: string, bytes = 1024) =>
      createActivityLayerClipboard(
        () => storage,
        scope,
        bytes,
        () => '工藝節',
      )
    const group = {
      anchorIndex: 1,
      nodes: [
        { id: 'title', type: 'text', tagName: 'h2', content: '活動資訊' },
        { id: 'link', type: 'text', tagName: 'a', attributes: { href: '#schedule' } },
      ],
    }
    clipboard('current').write(group)
    expect(clipboard('current').read()).toEqual({ ...group, sourceLabel: '工藝節' })
    const saved = new Map(entries)
    expect(clipboard('current', 24).read()).toBeNull()
    expect(entries.size).toBe(0)
    for (const [key, value] of saved) entries.set(key, value)
    expect(clipboard('next').read()).toBeNull()
    expect(clipboard('current').read()).toBeNull()
    const single = { nodes: [group.nodes[0]!], anchorIndex: 0 }
    clipboard('current').write(single)
    expect(clipboard('current').read()).toEqual({ ...single, sourceLabel: '工藝節' })
    expect(() => clipboard('current').write({ nodes: [], anchorIndex: 0 })).toThrow()
    expect(() =>
      clipboard('current').write({ ...group, nodes: [group.nodes[0]!, group.nodes[0]!] }),
    ).toThrow()
  })
})

const doc: SigilDoc = {
  version: 1,
  root: {
    id: 'page-root',
    type: 'section',
    children: [
      {
        id: 'title',
        type: 'text',
        tagName: 'h1',
        content: '活動 <2026> — 原始文字',
        attributes: { title: 'A & B', 'aria-label': '標題' },
        style: { color: '#112233', padding: '16px' },
      },
    ],
  },
  meta: { title: '測試頁', device: 'desktop', updatedAt: '2026-10-23T04:05:06.000Z' },
  stylesheets: [
    { id: 'brand', rules: '.brand:hover { color: rgba(0, 0, 0, 0.5); padding: 16px; }' },
  ],
}
const asset = {
  id: 'asset-1',
  url: '/sigil/assets/asset-1/content',
  name: '圖.png',
  mimeType: 'image/png',
}

it('validates the table header scope and keyboard scroll wrapper consistently', () => {
  const candidate = (tagName: string, attributes: Record<string, string>): SigilDoc => ({
    version: 1,
    root: {
      id: 'page',
      type: 'section',
      children: [{ id: 'element', type: 'section', tagName, attributes }],
    },
  })
  expect(validateDataTableDocument(candidate('th', { scope: 'col' }), 1048576)).toBeUndefined()
  expect(
    validateDataTableDocument(
      candidate('div', { 'data-table-block': 'v1', tabindex: '0' }),
      1048576,
    ),
  ).toBeUndefined()
  expect(() => assertDocument(candidate('td', { scope: 'col' }))).toThrow()
  expect(() => assertDocument(candidate('th', { scope: 'grid' }))).toThrow()
  expect(() =>
    assertDocument(candidate('div', { 'data-table-block': 'v1', tabindex: '2' })),
  ).toThrow()
  expect(() => assertDocument(candidate('div', { tabindex: '0' }))).toThrow()
})

it('keeps native list numbering attributes when opening a saved document', () => {
  const draft = structuredClone(doc)
  draft.root.children = [
    {
      id: 'agenda',
      type: 'section',
      tagName: 'ol',
      attributes: { start: '+2147483647', reversed: '' },
      children: [
        { id: 'check-in', type: 'text', tagName: 'li', attributes: { value: '-2147483648' } },
      ],
    },
  ]
  const before = structuredClone(draft)
  assertDocument(draft)
  expect(draft).toEqual(before)
})

it.each([
  ['ul', 'start', '4'],
  ['ol', 'value', '4'],
  ['li', 'reversed', ''],
  ['ol', 'reversed', 'false'],
  ['ol', 'start', '2147483648'],
  ['li', 'value', '-2147483649'],
  ['ol', 'start', '1.5'],
  ['li', 'value', '4\n'],
  ['li', 'value', 4],
])('rejects unsupported list numbering on <%s> for %s=%s', (tagName, name, value) => {
  const draft = {
    version: 1,
    root: { id: 'agenda', type: 'section', tagName, attributes: { [name]: value } },
  }
  expect(() => assertDocument(draft)).toThrow('node.attributes')
})

it.each(['mark', 'u', 'sup', 'sub'])('accepts <%s> inline text in a document draft', (tagName) => {
  const draft = structuredClone(doc)
  draft.root.children![0]!.children = [
    { id: 'checkin', type: 'text', tagName, content: '請於 09:30 報到' },
  ]
  expect(() => assertDocument(draft)).not.toThrow()
})

it('allows CSS Grid fill modes in saved styles and rejects conflicting placement directions', () => {
  const draft = structuredClone(doc)
  for (const value of ['row', 'column', 'row dense', 'column dense']) {
    draft.root.responsiveStyles = { mobile: { 'grid-auto-flow': value } }
    expect(acceptsStyleDeclaration('grid-auto-flow', value)).toBe(true)
    expect(() => assertDocument(draft)).not.toThrow()
  }
  draft.root.responsiveStyles = { mobile: { 'grid-auto-flow': 'row column' } }
  expect(acceptsStyleDeclaration('grid-auto-flow', 'row column')).toBe(false)
  expect(() => assertDocument(draft)).toThrow()
})

it('gives the photo editor a caption-specific correction when the new text exceeds storage', () => {
  const draft: SigilDoc = {
    version: 1,
    root: {
      id: 'figure',
      type: 'section',
      tagName: 'figure',
      children: [
        { id: 'photo', type: 'image', attributes: { src: '/proof.jpg', alt: '' } },
        { id: 'caption', type: 'text', tagName: 'figcaption', content: '套色校樣' },
      ],
    },
  }
  const limit = new TextEncoder().encode(JSON.stringify(draft)).length
  expect(validateGalleryDocument(draft, limit, 'edit-caption')).toBeUndefined()
  draft.root.children![1]!.content += 'A'
  expect(validateGalleryDocument(draft, limit, 'edit-caption')).toContain('請縮短圖說')
  expect(validateGalleryDocument(draft, limit, 'insert-album')).toContain('減少照片')
})

describe('device visibility in activity documents', () => {
  it('preserves independent device choices and rejects malformed lists', () => {
    const root = { id: 'card', type: 'section', style: { display: 'flex' } }
    for (const hiddenOn of [[], ['tablet'], ['mobile', 'desktop', 'tablet']]) {
      const doc = { version: 1, root: { ...root, hiddenOn } }
      assertDocument(doc)
      expect(doc.root).toEqual({ ...root, hiddenOn })
    }
    for (const hiddenOn of [null, false, {}, ['tablet', 'tablet'], ['watch'], [1]]) {
      expect(() => assertDocument({ version: 1, root: { ...root, hiddenOn } })).toThrow()
    }
  })
})

describe('image URL insertion in the activity editor', () => {
  it('matches persisted src and alt limits in UTF-8 bytes', () => {
    const src = '/' + '圖'.repeat(682) + 'a'
    const alt = '海'.repeat(682) + 'ab'
    expect(acceptsImageAttribute('src', src)).toBe(true)
    expect(acceptsImageAttribute('alt', alt)).toBe(true)
    expect(acceptsImageAttribute('alt', '')).toBe(true)
    expect(acceptsImageAttribute('src', src + 'b')).toBe(false)
    expect(acceptsImageAttribute('alt', alt + 'a')).toBe(false)
    expect(acceptsImageAttribute('alt', 'a' + String.fromCharCode(127))).toBe(false)
    expect(() =>
      assertDocument({
        version: 1,
        root: { id: 'photo', type: 'image', attributes: { src, alt } },
      }),
    ).not.toThrow()
  })

  it('accepts root-relative Unicode paths and HTTP(S) addresses in the PHP storage format', () => {
    for (const src of [
      '/海報.webp',
      'https://cdn.example/%E5%9C%96.png',
      'http://[::1]:8080/photo.jpg',
    ])
      expect(acceptsImageAttribute('src', src)).toBe(true)
    for (const src of [
      '',
      '//cdn.example/x',
      'https://user@example.org/x',
      'https://example.com/圖.webp',
      'https://_cdn.example/a',
      'https:///a.jpg',
      'https://a:00000080/x',
    ])
      expect(acceptsImageAttribute('src', src)).toBe(false)
  })
})

function mobilePicture(srcset: string, fallback: string): ComponentNode {
  return {
    id: 'picture',
    type: 'section',
    tagName: 'picture',
    attributes: { 'data-mobile-picture': 'v1' },
    style: { display: 'contents' },
    children: [
      {
        id: 'mobile',
        type: 'section',
        tagName: 'source',
        attributes: {
          'data-mobile-image': 'v1',
          media: '(max-width: 480px)',
          srcset,
        },
      },
      { id: 'cover', type: 'image', attributes: { src: fallback, alt: 'Workshop cover' } },
    ],
  }
}

describe('managed mobile pictures in activity documents', () => {
  it('admits mobile and tablet artwork in the same picture', () => {
    const picture = mobilePicture('/mobile.png', '/desktop.png')
    picture.children!.splice(1, 0, {
      ...picture.children![0]!,
      id: 'tablet',
      attributes: { 'data-mobile-image': 'v1', media: '(max-width: 768px)', srcset: '/tablet.png' },
    })
    expect(() => assertDocument({ version: 1, root: picture })).not.toThrow()
  })
  it('admits a persistent single mobile URL and requires its picture context', () => {
    const picture = mobilePicture('/mobile,red.png', '/desktop.webp')
    expect(() => assertDocument({ version: 1, root: picture })).not.toThrow()
    const source = picture.children![0]!
    expect(() => assertDocument({ version: 1, root: source })).toThrow()
    for (const srcset of [
      '',
      '/small.png 400w, /large.png 800w',
      '/small.png,',
      'blob:local',
      'https://user@host.test/image',
    ]) {
      source.attributes!.srcset = srcset
      expect(() => assertDocument({ version: 1, root: picture })).toThrow()
    }
    source.attributes!.srcset = '/small.png'
    source.attributes!.media = '(max-width: 900px)'
    expect(() => assertDocument({ version: 1, root: picture })).toThrow()
  })
})

describe('activity HTML download images', () => {
  const origin = 'https://workshop.test'
  const path = '/sigil/media/04a8d055-e70f-4f84-9c47-e53bd2312172'
  const cover = '/workshop-printmaking.webp'
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==',
    'base64',
  )
  const coverBytes = readFileSync(new URL('../public/workshop-printmaking.webp', import.meta.url))
  const pngData = 'data:image/png;base64,' + png.toString('base64')
  const signal = () => new AbortController().signal

  function page(sources: string[]): SigilDoc {
    return {
      version: 1,
      root: {
        id: 'root',
        type: 'section',
        children: sources.map((src, i) => ({
          id: 'pic-' + i,
          type: 'image',
          attributes: { src, alt: '工作坊照片' },
          responsiveStyles: { mobile: { width: '100%' } },
        })),
      },
    }
  }
  function prepare(request: typeof fetch) {
    return createActivityDownload({ origin, coverUrl: cover, laravelMedia: true, fetch: request })
  }
  function imageResponse(bytes: Uint8Array<ArrayBufferLike>, mime: string, status = 200) {
    return new Response(new Uint8Array(bytes), { status, headers: { 'Content-Type': mime } })
  }

  beforeEach(() =>
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ close: vi.fn() })),
  )
  afterEach(() => vi.unstubAllGlobals())

  it('embeds the managed mobile source and fallback once per URL without altering the saved picture', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(imageResponse(png, 'image/png'))
    const picture = mobilePicture(path, origin + path)
    const input: SigilDoc = { version: 1, root: picture }
    const result = await prepare(request)(input, signal())
    expect(request.mock.calls.map(([url]) => url)).toEqual([origin + path])
    expect(result.root).toEqual(mobilePicture(pngData, pngData))
    expect(input.root).toEqual(mobilePicture(path, origin + path))
  })

  it('embeds a tablet candidate and preserves its media condition', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(imageResponse(png, 'image/png'))
    const picture = mobilePicture('/mobile.png', '/desktop.png')
    const tablet = {
      ...picture.children![0]!,
      id: 'tablet',
      attributes: {
        'data-mobile-image': 'v1',
        media: '(max-width: 768px)',
        srcset: path,
      },
    }
    picture.children!.splice(1, 0, tablet)
    const result = await prepare(request)({ version: 1, root: picture }, signal())
    expect(result.root.children?.[1]?.attributes).toEqual({ ...tablet.attributes, srcset: pngData })
    expect(tablet.attributes.srcset).toBe(path)
  })

  it('leaves other mobile URLs untouched and never fetches unrelated picture candidates', async () => {
    const request = vi.fn<typeof fetch>()
    const custom = mobilePicture('https://images.example.org/mobile.webp', '/event-cover.webp')
    const unmanaged = mobilePicture(path, '/event-cover.webp')
    delete unmanaged.attributes!['data-mobile-picture']
    for (const root of [custom, unmanaged]) {
      const input: SigilDoc = { version: 1, root }
      expect(await prepare(request)(input, signal())).toEqual(input)
    }
    expect(request).not.toHaveBeenCalled()
  })

  it('embeds managed photos once per URL, preserves order, responsive styles and the original document', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(imageResponse(png, 'image/png'))
      .mockResolvedValueOnce(imageResponse(coverBytes, 'image/webp'))
    const external = 'https://images.example.org/flyer.png'
    const input = page([path, external, origin + path, cover, '/placeholder.svg'])
    const original = structuredClone(input)
    const abort = signal()
    const result = await prepare(request)(input, abort)
    expect(request.mock.calls).toEqual(
      [origin + path, origin + cover].map((url) => [
        url,
        {
          mode: 'same-origin',
          credentials: 'omit',
          redirect: 'error',
          signal: abort,
        },
      ]),
    )
    expect(input).toEqual(original)
    const images = result.root.children!
    expect(images[4]!.attributes!.src).toMatch(/^data:image\/svg\+xml;charset=utf-8,/)
    const expected = [
      pngData,
      external,
      pngData,
      'data:image/webp;base64,' + coverBytes.toString('base64'),
      images[4]!.attributes!.src,
    ]
    expect(result).toEqual(page(expected as string[]))
  })

  it('does not request unrelated same-origin routes, user URLs or src attributes of other elements', async () => {
    const request = vi.fn<typeof fetch>()
    const input = page([
      '/activities',
      '/sigil/media/not-a-uuid',
      path + '?preview=1',
      'https://external.test' + path,
      'https://user@workshop.test' + path,
      '//workshop.test' + path,
      'data:image/png;base64,AA==',
      'blob:https://workshop.test/id',
    ])
    input.root.children!.push({
      id: 'link',
      type: 'button',
      tagName: 'a',
      attributes: { src: path, href: path },
    })
    expect(await prepare(request)(input, signal())).toEqual(input)
    expect(request).not.toHaveBeenCalled()
  })

  it('the local demo fetches only its configured bundled cover', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(imageResponse(coverBytes, 'image/webp'))
    const bundled = '/assets/photo-abcdef.webp'
    const input = page([path, '/placeholder.svg', cover, pngData, bundled])
    const result = await createActivityDownload({
      origin,
      coverUrl: origin + bundled,
      fetch: request,
    })(input, signal())
    expect(request.mock.calls.map(([url]) => url)).toEqual([origin + bundled])
    expect(result.root.children!.slice(0, 4)).toEqual(input.root.children!.slice(0, 4))
  })

  it('embeds hidden images which HTML retains, and ignores children which void tags omit', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(imageResponse(coverBytes, 'image/webp'))
      .mockResolvedValueOnce(imageResponse(png, 'image/png'))
    const input = page([cover, path])
    input.root.children![0]!.hidden = true
    input.root.children!.push(
      {
        id: 'hidden-group',
        type: 'section',
        hidden: true,
        children: [{ id: 'hidden-picture', type: 'image', attributes: { src: path } }],
      },
      {
        id: 'void-tag',
        type: 'section',
        tagName: 'hr',
        children: [{ id: 'omitted-picture', type: 'image', attributes: { src: cover } }],
      },
    )
    const expected = structuredClone(input)
    expected.root.children![0]!.attributes!.src =
      'data:image/webp;base64,' + coverBytes.toString('base64')
    expected.root.children![1]!.attributes!.src = pngData
    expected.root.children![2]!.children![0]!.attributes!.src = pngData
    expect(await prepare(request)(input, signal())).toEqual(expected)
    expect(request.mock.calls.map(([url]) => url)).toEqual([origin + cover, origin + path])
  })

  it.each([
    [() => imageResponse(png, 'image/png', 404), 'Invalid image response'],
    [() => imageResponse(png, 'image/png', 206), 'Invalid image response'],
    [() => imageResponse(png, 'image/svg+xml'), 'Invalid image response'],
    [() => imageResponse(png, 'image/jpeg'), 'Image type mismatch'],
    [
      () => new Response('<html>Sign in</html>', { headers: { 'Content-Type': 'image/png' } }),
      'Image type mismatch',
    ],
    [
      () => Object.defineProperty(imageResponse(png, 'image/png'), 'redirected', { value: true }),
      'Invalid image response',
    ],
  ] as const)(
    'rejects failed, partial, redirected or mislabeled image responses (%#)',
    async (make, reason) => {
      const request = vi.fn<typeof fetch>().mockResolvedValue(make())
      await expect(prepare(request)(page([path]), signal())).rejects.toThrow(reason)
    },
  )

  it('an invalid raster fails decoding and a later download can retry without changing the input', async () => {
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error('Undecodable pixels'))
    const request = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => imageResponse(png, 'image/png'))
    const input = page([path]),
      download = prepare(request)
    await expect(download(input, signal())).rejects.toThrow('Undecodable pixels')
    expect(input).toEqual(page([path]))
    expect(await download(input, signal())).toEqual(page([pngData]))
  })

  it('counts actual streamed bytes and repeated uses towards the output budget', async () => {
    const bytes = new Uint8Array(4 * 1024 * 1024)
    bytes.set(png)
    const request = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => imageResponse(bytes, 'image/png'))
    // Five references to a single 4 MiB file would expand to over 16 MiB before Base64.
    await expect(prepare(request)(page(Array(5).fill(path)), signal())).rejects.toThrow('limit')
    expect(request).toHaveBeenCalledOnce()
    const canceled = vi.fn()
    const response = new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(4 * 1024 * 1024 + 1))
        },
        cancel: canceled,
      }),
      { headers: { 'Content-Type': 'image/png', 'Content-Length': '1' } },
    )
    request.mockResolvedValueOnce(response)
    await expect(prepare(request)(page([path]), signal())).rejects.toThrow('limit')
    expect(canceled).toHaveBeenCalledOnce()
  })

  it('counts both placeholder copies when duplicated pictures share immutable attributes', async () => {
    const input = page(['/placeholder.svg', '/placeholder.svg', path, path, path, path])
    const [first, second] = input.root.children!
    second!.attributes = first!.attributes
    const placeholderSize = readFileSync(
      new URL('../public/placeholder.svg', import.meta.url),
    ).byteLength
    const repeatedPhotoSize = 4 * 1024 * 1024 - Math.ceil(placeholderSize / 4)
    const response = imageResponse(png, 'image/png')
    response.headers.set('Content-Length', String(repeatedPhotoSize))
    const request = vi.fn<typeof fetch>().mockResolvedValue(response)
    await expect(prepare(request)(input, signal())).rejects.toThrow('Invalid image response')
    expect(first!.attributes!.src).toBe('/placeholder.svg')
    expect(second!.attributes).toBe(first!.attributes)
  })

  it('cancellation skips future requests and releases a pending response stream', async () => {
    const abort = new AbortController()
    let reading!: () => void
    const started = new Promise<void>((resolve) => {
      reading = resolve
    })
    const canceled = vi.fn()
    const stream = new ReadableStream(
      {
        pull() {
          reading()
        },
        cancel: canceled,
      },
      { highWaterMark: 0 },
    )
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(stream, { headers: { 'Content-Type': 'image/png' } }))
    const job = prepare(request)(page([path, cover]), abort.signal)
    await started
    abort.abort()
    await expect(job).rejects.toMatchObject({ name: 'AbortError' })
    expect(canceled).toHaveBeenCalledOnce()
    expect(request).toHaveBeenCalledOnce()
    await expect(prepare(request)(page([path]), abort.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(request).toHaveBeenCalledOnce()
  })
})

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function setupProject() {
  const request = vi.fn<typeof fetch>()
  const store = createHttpProjectStore({
    pageKey: 'campaign / 2026',
    csrfToken: 'csrf',
    fetch: request,
  })
  return { request, store }
}

describe('Laravel HTTP ProjectStore', () => {
  it('loads a restored document according to the configured byte limit', async () => {
    const large: SigilDoc = {
      version: 1,
      root: {
        id: 'root',
        type: 'section',
        children: Array.from({ length: 11 }, (_, index) => ({
          id: 'text-' + index,
          type: 'text',
          content: 'x'.repeat(100000),
        })),
      },
    }
    const load = (maxDocumentBytes?: number) =>
      createHttpProjectStore({
        pageKey: 'restore-test',
        csrfToken: 'csrf',
        maxDocumentBytes,
        fetch: async () => json({ revision: 1, workspaceName: '大型活動', doc: large }),
      }).load()
    await expect(load(2 * 1024 * 1024)).resolves.toEqual(large)
    await expect(load()).rejects.toThrow('document exceeds the byte limit')
    await expect(load(Number.NaN)).rejects.toThrow()
  })

  it('restores a backup without a source page and accepts a receipt for the same request', async () => {
    const id = '84F61968-df76-41c0-8003-db22de442671'
    const key = 'restore-' + id.toLowerCase()
    const request = vi.fn<typeof fetch>()
    for (const status of [201, 200]) {
      request.mockResolvedValueOnce(json({ key }, status))
      await expect(
        restoreActivityBackup({ csrfToken: 'csrf', fetch: request }, '還原', doc, id),
      ).resolves.toBe('/editor/' + key)
    }
    expect(request.mock.calls[0]).toEqual([
      '/sigil/restores/' + id,
      {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-CSRF-TOKEN': 'csrf',
        },
        body: JSON.stringify({ name: '還原', doc }),
      },
    ])
    expect(request.mock.calls[1]).toEqual(request.mock.calls[0])
  })

  it('rejects a mismatched restore acknowledgement and exposes restore conflicts', async () => {
    const id = '84f61968-df76-41c0-8003-db22de442671'
    const request = vi.fn<typeof fetch>()
    const restore = () =>
      restoreActivityBackup({ csrfToken: 'csrf', fetch: request }, '還原', doc, id)
    request.mockResolvedValueOnce(json({ key: 'copy-' + id }, 201))
    await expect(restore()).rejects.toThrow('Invalid restore response')
    for (const code of ['restore_name_taken', 'restore_request_conflict']) {
      request.mockResolvedValueOnce(json({ code }, 409))
      await expect(restore()).rejects.toMatchObject({ code, status: 409 })
    }
    request.mockResolvedValueOnce(json({}, 419))
    await expect(restore()).rejects.toMatchObject({ status: 419 })
  })

  it('keeps a copy name separate from its content and preserves the source revision when copying', async () => {
    const { request, store } = setupProject()
    const requestId = '84f61968-df76-41c0-8003-db22de442671'
    request.mockResolvedValueOnce(json({ revision: 4, workspaceName: '夏季工作稿', doc }))
    await expect(store.load()).resolves.toEqual(doc)
    expect(store.workspaceName).toBe('夏季工作稿')
    request.mockResolvedValueOnce(json({ key: 'copy-' + requestId }, 201))
    await expect(store.saveCopy('冬季工作稿', doc, requestId)).resolves.toBe(
      '/editor/copy-' + requestId,
    )
    expect(request.mock.calls[1]).toEqual([
      '/sigil/pages/campaign%20%2F%202026/copies/' + requestId,
      {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-CSRF-TOKEN': 'csrf',
        },
        body: JSON.stringify({ name: '冬季工作稿', doc }),
      },
    ])
    expect(store.workspaceName).toBe('夏季工作稿')
    request.mockResolvedValueOnce(json({ revision: 5 }))
    await store.save(doc)
    expect(JSON.parse(request.mock.calls[2]![1]!.body as string).baseRevision).toBe(4)
    request.mockResolvedValueOnce(json({ revision: 7, doc }))
    await store.load()
    expect(store.workspaceName).toBeUndefined()
  })

  it('sends only the expected names and accepts explicit or inherited activity names', async () => {
    const request = vi.fn<typeof fetch>()
    const rename = (base: string | null, name: string | null) =>
      renameActivity({ csrfToken: 'csrf', fetch: request }, 'spring-2027', base, name)
    const current = { workspaceName: '初稿', documentTitle: '春季展覽' }
    request.mockResolvedValueOnce(json(current))
    await expect(rename(null, '初稿')).resolves.toEqual(current)
    const [url, init] = request.mock.calls[0]!
    expect(url).toBe('/sigil/pages/spring-2027/name')
    expect(init).toMatchObject({
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'X-CSRF-TOKEN': 'csrf' },
    })
    expect(JSON.parse(init!.body as string)).toEqual({ baseName: null, name: '初稿' })
    request.mockResolvedValueOnce(json({ ...current, workspaceName: null }))
    await expect(rename('初稿', null)).resolves.toMatchObject({ workspaceName: null })
  })

  it('distinguishes rename conflicts from a taken name and rejects unverifiable acknowledgements', async () => {
    const request = vi.fn<typeof fetch>()
    const rename = () =>
      renameActivity({ csrfToken: 'csrf', fetch: request }, 'spring', null, '初稿')
    const current = { workspaceName: '審稿', documentTitle: '春季展覽' }
    request.mockResolvedValueOnce(json({ ...current, code: 'rename_conflict' }, 409))
    const conflict = await rename().catch((error: unknown) => error)
    expect(conflict).toBeInstanceOf(ActivityRenameConflict)
    expect(conflict).toMatchObject({ current, code: 'rename_conflict', status: 409 })
    request.mockResolvedValueOnce(json({ code: 'rename_name_taken' }, 409))
    await expect(rename()).rejects.toMatchObject({ code: 'rename_name_taken', status: 409 })
    for (const result of [
      current,
      { workspaceName: [], documentTitle: '活動' },
      { workspaceName: '初稿' },
    ]) {
      request.mockResolvedValueOnce(json(result))
      await expect(rename()).rejects.toThrow()
    }
  })

  it('checks copy acknowledgements and preserves the verified server conflict code for the form', async () => {
    const { request, store } = setupProject()
    const requestId = '84f61968-df76-41c0-8003-db22de442671'
    request.mockResolvedValueOnce(json({ key: 'another-page' }, 201))
    await expect(store.saveCopy('Copy', doc, requestId)).rejects.toThrow('Invalid copy response')
    request.mockResolvedValueOnce(json({ code: 'copy_name_taken' }, 409))
    await expect(store.saveCopy('Copy', doc, requestId)).rejects.toMatchObject({
      status: 409,
      code: 'copy_name_taken',
    })
    request.mockResolvedValueOnce(json({ key: 'copy-' + requestId }))
    await expect(store.saveCopy('Copy', doc, requestId)).resolves.toBe('/editor/copy-' + requestId)
  })

  it.each(['activity', 'basic', 'official-marketing', 'edited-metadata', 'contents-link'])(
    'loads the shared %s document fixture without changing any fields',
    async (name) => {
      const fixture: unknown = JSON.parse(
        readFileSync(
          new URL(`../tests/Fixtures/valid-documents/${name}.json`, import.meta.url),
          'utf8',
        ),
      )
      const { request, store } = setupProject()
      request.mockResolvedValueOnce(json({ revision: 1, doc: fixture }))
      await expect(store.load()).resolves.toEqual(fixture)
    },
  )

  it('loads a device-specific heading wrapping style without changing the document', async () => {
    const { request, store } = setupProject()
    const heading = {
      version: 1,
      root: {
        id: 'heading',
        type: 'text',
        tagName: 'h2',
        content: 'Design with care today',
        responsiveStyles: { mobile: { 'text-wrap-style': 'balance' } },
      },
    }
    request.mockResolvedValueOnce(json({ revision: 1, doc: heading }))
    await expect(store.load()).resolves.toEqual(heading)
  })

  it('validates and preserves loaded documents while encoding keys and disabling GET caching', async () => {
    const { request, store } = setupProject()
    request.mockResolvedValueOnce(json({ revision: 4, doc }))

    await expect(store.load()).resolves.toEqual(doc)
    expect(request).toHaveBeenCalledExactlyOnceWith('/sigil/pages/campaign%20%2F%202026', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
  })

  it('forbids writes before a completed load', async () => {
    const { request, store } = setupProject()
    await expect(store.save(doc)).rejects.toThrow('Load the page successfully')
    expect(request).not.toHaveBeenCalled()
    let resolve!: (response: Response) => void
    request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        }),
    )
    const loading = store.load()
    await expect(store.save(doc)).rejects.toThrow('Load the page successfully')
    expect(request).toHaveBeenCalledOnce()
    resolve(json({ revision: 1, doc }))
    await loading
  })

  it('uses base revision zero after a confirmed 404 and advances it after a 201 creation response', async () => {
    const { request, store } = setupProject()
    request
      .mockResolvedValueOnce(json(null, 404))
      .mockResolvedValueOnce(json({ revision: 1 }, 201))
      .mockResolvedValueOnce(json({ revision: 2 }))
    await expect(store.load()).resolves.toBeNull()
    await store.save(doc)
    await store.save(doc)
    expect(request.mock.calls[1]).toEqual([
      '/sigil/pages/campaign%20%2F%202026',
      {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-CSRF-TOKEN': 'csrf',
        },
        body: JSON.stringify({ baseRevision: 0, doc }),
      },
    ])
    expect(JSON.parse(request.mock.calls[2]![1]!.body as string).baseRevision).toBe(1)
  })

  it.each([401, 403, 500])('HTTP %s load failures never permit a blind write', async (status) => {
    const { request, store } = setupProject()
    request.mockResolvedValueOnce(json({}, status))
    await expect(store.load()).rejects.toMatchObject({ name: 'HttpError', status })
    await expect(store.save(doc)).rejects.toThrow('Load the page successfully')
    expect(request).toHaveBeenCalledOnce()
  })

  it('network and JSON parsing failures do not initialize a revision', async () => {
    const { request, store } = setupProject()
    const failure = new Error('network unavailable')
    request.mockRejectedValueOnce(failure).mockResolvedValueOnce(new Response('not JSON'))
    await expect(store.load()).rejects.toBe(failure)
    await expect(store.save(doc)).rejects.toThrow('Load the page successfully')
    await expect(store.load()).rejects.toThrow()
    await expect(store.save(doc)).rejects.toThrow('Load the page successfully')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('invalidates an earlier revision when refreshing the document fails', async () => {
    const { request, store } = setupProject()
    request.mockResolvedValueOnce(json({ revision: 4, doc })).mockResolvedValueOnce(json({}, 500))
    await store.load()
    await expect(store.load()).rejects.toBeInstanceOf(HttpError)
    await expect(store.save(doc)).rejects.toThrow('Load the page successfully')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('does not let a late earlier GET restore write permission after a newer load fails', async () => {
    const { request, store } = setupProject()
    let resolve!: (response: Response) => void
    request
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done
          }),
      )
      .mockResolvedValueOnce(json({}, 500))
    const earlier = store.load()
    await expect(store.load()).rejects.toBeInstanceOf(HttpError)
    resolve(json({ revision: 4, doc }))
    await expect(earlier).rejects.toThrow('superseded')
    await expect(store.save(doc)).rejects.toThrow('Load the page successfully')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('acknowledges an earlier PUT without restoring write permission after a newer failed load', async () => {
    const { request, store } = setupProject()
    let resolve!: (response: Response) => void
    request
      .mockResolvedValueOnce(json({ revision: 4, doc }))
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done
          }),
      )
      .mockResolvedValueOnce(json({}, 500))
    await store.load()
    const saving = store.save(doc)
    await expect(store.load()).rejects.toBeInstanceOf(HttpError)
    resolve(json({ revision: 5 }))
    await expect(saving).resolves.toBeUndefined()
    await expect(store.save(doc)).rejects.toThrow('Load the page successfully')
    expect(request).toHaveBeenCalledTimes(3)
  })

  it.each([409, 500])(
    'rejects HTTP %s without advancing revision or reloading automatically',
    async (status) => {
      const { request, store } = setupProject()
      request
        .mockResolvedValueOnce(json({ revision: 4, doc }))
        .mockResolvedValueOnce(json({ revision: 99 }, status))
        .mockResolvedValueOnce(json({ revision: 5 }))
      await store.load()
      await expect(store.save(doc)).rejects.toMatchObject({ name: 'HttpError', status })
      await store.save(doc)
      expect(
        request.mock.calls
          .slice(1)
          .map(([, init]) => JSON.parse(init!.body as string).baseRevision),
      ).toEqual([4, 4])
      expect(request.mock.calls.slice(1).map(([, init]) => init!.method)).toEqual(['PUT', 'PUT'])
    },
  )

  it.each([0, -1, 1.5, '1', null, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid loaded revision %s and keeps writes disabled',
    async (revision) => {
      const { request, store } = setupProject()
      request.mockResolvedValueOnce(json({ revision, doc }))
      await expect(store.load()).rejects.toThrow('Invalid page response')
      await expect(store.save(doc)).rejects.toThrow('Load the page successfully')
      expect(request).toHaveBeenCalledOnce()
    },
  )

  it.each([{}, null, { revision: 0 }, { revision: '6' }])(
    'rejects invalid successful PUT shape %j without advancing the base',
    async (payload) => {
      const { request, store } = setupProject()
      request
        .mockResolvedValueOnce(json({ revision: 5, doc }))
        .mockResolvedValueOnce(json(payload))
        .mockResolvedValueOnce(json({ revision: 6 }))
      await store.load()
      await expect(store.save(doc)).rejects.toThrow('Invalid save response')
      await store.save(doc)
      expect(JSON.parse(request.mock.calls[2]![1]!.body as string).baseRevision).toBe(5)
    },
  )

  it.each([
    { version: 2, root: doc.root },
    { version: 1, root: [] },
    { version: 1, root: { id: 'r', type: 'section', children: [{ id: 'r', type: 'text' }] } },
    { version: 1, root: { id: 'r', type: 'text', tagName: 'script' } },
    { version: 1, root: { id: 'r', type: 'text', attributes: { onclick: 'alert(1)' } } },
    { version: 1, root: { id: 'r', type: 'text', attributes: { href: 'javascript:alert(1)' } } },
    { version: 1, root: { id: 'r', type: 'image', attributes: { src: 'data:text/html,payload' } } },
    {
      version: 1,
      root: { id: 'r', type: 'text', style: { background: 'url(https://example.com)' } },
    },
    { version: 1, root: { id: 'r', type: 'shortcode', shortcode: { name: 'unknown', props: {} } } },
    { version: 1, root: { id: 'r', type: 'rich-text', content: '<img onerror="alert(1)">' } },
    { version: 1, root: { id: 'r', type: 'text', attributes: [] } },
    { version: 1, root: { id: 'r\n', type: 'text' } },
    { version: 1, root: { id: 'r', type: 'text', attributes: { 'data-label\n': 'x' } } },
    { version: 1, root: { id: 'r', type: 'text' }, meta: { device: ['desktop'] } },
    {
      version: 1,
      root: { id: 'r', type: 'text' },
      stylesheets: [{ id: 'bad', rules: '@import "https://example.com";' }],
    },
  ])(
    'rejects unsafe or malformed document %j before mounting or permitting saves',
    async (invalidDoc) => {
      const { request, store } = setupProject()
      request.mockResolvedValueOnce(json({ revision: 1, doc: invalidDoc }))
      await expect(store.load()).rejects.toThrow('Invalid document')
      await expect(store.save(doc)).rejects.toThrow('Load the page successfully')
      expect(request).toHaveBeenCalledOnce()
    },
  )
})

describe('Laravel HTTP AssetStore', () => {
  it('offers another file for invalid uploads and leaves network failures retryable', () => {
    const store = createHttpAssetStore({ csrfToken: 'csrf' })
    expect(store.uploadAccept).toBe('image/png,image/jpeg,image/webp')
    for (const status of [413, 422]) {
      const feedback = store.describeUploadError!(new HttpError(status, 'Upload asset'))
      expect(feedback?.retryable).toBe(false)
      expect(feedback?.message).toContain('圖片')
    }
    expect(store.describeUploadError!(new TypeError('Network failure'))).toBeUndefined()
  })

  it('validates the list and requests uncached same-origin JSON', async () => {
    const weighted = { ...asset, id: 'asset-2', size: 1536 }
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(json([asset, weighted]))
    const store = createHttpAssetStore({ csrfToken: 'csrf', fetch: request })
    await expect(store.list()).resolves.toEqual([asset, weighted])
    expect(request).toHaveBeenCalledExactlyOnceWith('/sigil/assets', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
  })

  it('uploads the original file as multipart with CSRF, leaving Content-Type to the browser', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(json(asset, 201))
    const store = createHttpAssetStore({ csrfToken: 'csrf', fetch: request })
    const file = new File(['png'], '圖.png', { type: 'image/png' })
    await expect(store.upload!(file)).resolves.toEqual(asset)
    const [url, init] = request.mock.calls[0]!
    expect(url).toBe('/sigil/assets')
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin' })
    const headers = new Headers(init!.headers)
    expect(headers.get('Accept')).toBe('application/json')
    expect(headers.get('X-CSRF-TOKEN')).toBe('csrf')
    expect(headers.has('Content-Type')).toBe(false)
    expect(init!.body).toBeInstanceOf(FormData)
    expect((init!.body as FormData).get('file')).toBe(file)
  })

  it.each([403, 422, 500])('rejects HTTP %s from either asset endpoint', async (status) => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({}, status))
      .mockResolvedValueOnce(json({}, status))
    const store = createHttpAssetStore({ csrfToken: 'csrf', fetch: request })
    await expect(store.list()).rejects.toMatchObject({ name: 'HttpError', status })
    await expect(store.upload!(new File(['x'], 'x.png'))).rejects.toMatchObject({
      name: 'HttpError',
      status,
    })
  })

  it.each([
    null,
    {},
    [{ ...asset, id: 1 }],
    [{ ...asset, name: 1 }],
    [{ ...asset, size: '223' }],
    [{ ...asset, size: -16 }],
    [{ ...asset, url: 'blob:https://example.com/temporary' }],
    [{ ...asset, url: 'data:image/png;base64,AAAA' }],
    [{ ...asset, url: 'javascript:alert(1)' }],
    [{ ...asset, thumbUrl: 'data:image/png;base64,AAAA' }],
  ])('rejects malformed or nonpersistent asset list %j', async (payload) => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(json(payload))
    const store = createHttpAssetStore({ csrfToken: 'csrf', fetch: request })
    await expect(store.list()).rejects.toThrow('Invalid asset')
  })

  it('rejects a successful upload with a temporary URL instead of acknowledging a persistent asset', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ ...asset, url: 'blob:temporary' }, 201))
    const store = createHttpAssetStore({ csrfToken: 'csrf', fetch: request })
    await expect(store.upload!(new File(['x'], 'x.png'))).rejects.toThrow('Invalid asset')
  })
})
