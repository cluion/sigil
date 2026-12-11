import { createI18n, type ComponentNode } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBlockPreviewFrame, type BlockPreviewPage } from '../src/block-preview-frame.js'
import { rememberPreviewPhoto } from '../src/preview-photo-memory.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})
function open(node: ComponentNode, canvasFrame?: HTMLIFrameElement, page?: BlockPreviewPage) {
  const mount = document.createElement('div'),
    sibling = document.createElement('p')
  sibling.textContent = 'keep'
  mount.append(sibling)
  document.body.append(mount)
  const i18n = createI18n({ zh: {}, en: {} }, 'en')
  const handle = createBlockPreviewFrame(mount, node, {
    device: 'desktop',
    i18n,
    canvasFrame,
    page,
  })
  cleanups.push(() => {
    handle.destroy()
    mount.remove()
  })
  const frame = mount.querySelector('iframe')!
  return {
    mount,
    handle,
    i18n,
    frame,
    body: frame.contentDocument!.body,
    notice: mount.querySelector('[role=status]')!,
  }
}
describe('static block layout preview', () => {
  it('keeps the numbering of a reversed native list and its nested items', () => {
    const { body } = open({
      id: 'steps',
      type: 'section',
      tagName: 'ol',
      attributes: { start: '+8', reversed: '' },
      children: [
        {
          id: 'step',
          type: 'text',
          tagName: 'li',
          content: 'Sign in',
          attributes: { value: '7' },
          children: [
            {
              id: 'details',
              type: 'section',
              tagName: 'ol',
              children: [
                {
                  id: 'badge',
                  type: 'text',
                  tagName: 'li',
                  content: 'Take a badge',
                  attributes: { value: '-2' },
                },
              ],
            },
          ],
        },
      ],
    })
    const list = body.querySelector('ol')!
    expect(list.getAttribute('start')).toBe('+8')
    expect(list.hasAttribute('reversed')).toBe(true)
    expect(list.querySelector(':scope > li')?.getAttribute('value')).toBe('7')
    expect(list.querySelector(':scope > li > ol > li')?.getAttribute('value')).toBe('-2')
  })

  it('marks the incoming block and keeps unloaded sample assets out of the page preview', () => {
    const existingSrc = new URL('/existing.webp', document.baseURI).href
    const sampleSrc = new URL('/sample.webp', document.baseURI).href
    const incoming: ComponentNode = {
      id: 'incoming',
      type: 'section',
      className: 'card',
      children: [
        { id: 'time', type: 'text', tagName: 'u', content: '10:30' },
        { id: 'sample', type: 'image', attributes: { src: sampleSrc, alt: 'Sample image' } },
      ],
    }
    const { body, frame, handle } = open(
      {
        id: 'page',
        type: 'section',
        tagName: 'main',
        children: [
          { id: 'existing', type: 'image', attributes: { src: existingSrc, alt: 'Page image' } },
          incoming,
        ],
      },
      undefined,
      { incoming: [incoming] },
    )
    handle.setDevice('mobile')
    expect(frame.title).toBe('Page layout preview')
    expect(body.querySelector('img')?.src).toBe(existingSrc)
    expect(body.querySelectorAll('img')).toHaveLength(1)
    expect(body.querySelector('.card u')?.textContent).toBe('10:30')
    expect(
      body.querySelector('.card[data-sigil-incoming-block] [data-preview-placeholder=image]')
        ?.textContent,
    ).toBe('Sample image')
  })

  it('preserves the CSS pixel dimensions of a reduced mobile snapshot', () => {
    const location = new URL('https://studio.test/page')
    const src = location.origin + '/large.webp'
    const data = 'data:image/png;base64,AAAA'
    const frame = {
      ownerDocument: { location },
      contentDocument: {
        baseURI: location.href,
        images: [],
        createElement: () => ({
          getContext: () => ({ drawImage() {}, getImageData() {} }),
          toDataURL: () => data,
        }),
      },
    } as unknown as HTMLIFrameElement
    rememberPreviewPhoto(frame, {
      currentSrc: src,
      complete: true,
      naturalWidth: 2880,
      naturalHeight: 1920,
    } as HTMLImageElement)
    const { body, handle } = open(
      {
        id: 'art',
        type: 'section',
        tagName: 'picture',
        attributes: { 'data-mobile-picture': 'v1' },
        style: { display: 'contents' },
        children: [
          {
            id: 'mobile',
            type: 'section',
            tagName: 'source',
            attributes: { 'data-mobile-image': 'v1', media: '(max-width: 480px)', srcset: src },
          },
          { id: 'photo', type: 'image', attributes: { src: '/default.webp' } },
        ],
      },
      frame,
    )
    handle.setDevice('mobile')
    const image = body.querySelector('img')!
    expect(image.getAttribute('srcset')).toBe(data + ' 0.5x')
    expect(image.hasAttribute('src')).toBe(false)
  })
  it('can reuse a decoded settings thumbnail from this editor without borrowing from a nested editor', () => {
    const location = new URL('https://editor.example.test/page')
    const host = document.createElement('aside')
    host.className = 'sigil-app'
    const nested = document.createElement('section')
    nested.className = 'sigil-sdk'
    host.append(nested)
    for (const [mount, resource] of [
      [host, 'active'],
      [nested, 'other'],
    ] as const) {
      const group = document.createElement('div')
      group.className = 'sigil-mobile-image'
      const image = document.createElement('img')
      Object.defineProperties(image, {
        complete: { value: true },
        naturalWidth: { value: 325 },
        naturalHeight: { value: 480 },
        currentSrc: { value: location.origin + '/' + resource + '.webp' },
      })
      mount.append(group)
      group.append(image)
    }
    const drawImage = vi.fn()
    const canvas = {
      ownerDocument: { location },
      closest: () => host,
      contentDocument: {
        baseURI: location.href,
        images: [],
        createElement: () => ({ getContext: () => ({ drawImage, getImageData: () => ({}) }) }),
      },
    } as unknown as HTMLIFrameElement
    const { body } = open(
      {
        id: 'root',
        type: 'section',
        children: ['active', 'other'].map((id) => ({
          id,
          type: 'image',
          attributes: { src: '/' + id + '.webp' },
        })),
      },
      canvas,
    )
    expect(body.querySelectorAll('img')).toHaveLength(1)
    expect(body.querySelector('img')?.src).toBe(location.origin + '/active.webp')
    expect(drawImage).toHaveBeenCalledOnce()
  })
  it('checks the decoded URL once across repeated images and devices, with failed or unready sources kept local', () => {
    const location = new URL('https://editor.example.test/page')
    const image = {
      currentSrc: location.origin + '/cover.webp',
      complete: true,
      naturalWidth: 1200,
      naturalHeight: 800,
    }
    const unsafe = { ...image, currentSrc: location.origin + '/redirect.webp' }
    const pending = { ...image, currentSrc: location.origin + '/pending.webp', complete: false }
    const remote = { ...image, currentSrc: 'https://example.test/remote.webp' }
    const draw = vi.fn(),
      read = vi
        .fn()
        .mockReturnValueOnce({})
        .mockImplementation(() => {
          throw new Error('Tainted canvas')
        })
    const create = vi.fn(() => {
      const bitmap = document.createElement('canvas')
      Object.defineProperty(bitmap, 'getContext', {
        value: () => ({ drawImage: draw, getImageData: read }),
      })
      return bitmap
    })
    const frame = {
      ownerDocument: { location },
      contentDocument: {
        baseURI: location.href,
        images: [image, pending, unsafe, remote],
        createElement: create,
      },
    } as unknown as HTMLIFrameElement
    const sources = [
      '/cover.webp',
      image.currentSrc,
      '/redirect.webp',
      '/pending.webp',
      remote.currentSrc,
    ]
    const { body, handle } = open(
      {
        id: 'layout',
        type: 'section',
        children: sources.map((src, i) => ({
          id: String(i),
          type: 'image',
          attributes: { src, alt: 'Photo ' + i },
        })),
      },
      frame,
    )
    for (const device of ['mobile', 'desktop'] as const) {
      handle.setDevice(device)
      const thumbnails = body.querySelectorAll('img')
      expect(thumbnails).toHaveLength(2)
      expect(thumbnails[0]!.src).toBe(image.currentSrc)
      expect(thumbnails[1]!.alt).toBe('Photo 1')
      expect(body.querySelectorAll('[data-preview-placeholder=image]')).toHaveLength(3)
      expect([...body.querySelectorAll('img')].every((item) => item.src === image.currentSrc)).toBe(
        true,
      )
    }
    expect(draw.mock.calls.map(([source]) => source)).toEqual([image, unsafe])
    expect(create).toHaveBeenCalledTimes(2)
  })
  it('releases the failed frame and its locale subscription when a factory returns malformed children', () => {
    const mount = document.createElement('div')
    document.body.append(mount)
    const unsubscribe = vi.fn()
    const i18n = { ...createI18n({ zh: {}, en: {} }, 'en'), subscribe: () => unsubscribe }
    try {
      expect(() =>
        createBlockPreviewFrame(
          mount,
          { id: 'r', type: 'section', children: [null as unknown as ComponentNode] },
          { device: 'mobile', i18n },
        ),
      ).toThrow()
      expect(unsubscribe).toHaveBeenCalledOnce()
      expect(mount.childElementCount).toBe(0)
    } finally {
      mount.remove()
    }
  })
  it('renders the authored hierarchy and own prefix with the canvas breakpoint cascade', () => {
    const node: ComponentNode = {
      id: 'row',
      type: 'section',
      tagName: 'article',
      attributes: { 'aria-label': 'Workshop' },
      style: { display: 'grid', 'grid-template-columns': '1fr 1fr', padding: '10px' },
      responsiveStyles: {
        tablet: { padding: '8px' },
        mobile: {
          'grid-template-columns': '1fr',
          'grid-auto-flow': 'row dense',
          'padding-left': '4px',
        },
      },
      children: [
        {
          id: 'h',
          type: 'text',
          tagName: 'h2',
          content: 'Type ',
          children: [{ id: 's', type: 'text', tagName: 'strong', content: 'together' }],
        },
        { id: 'b', type: 'button', content: 'Register' },
      ],
    }
    const before = JSON.stringify(node)
    const { body, frame, handle, notice } = open(node)
    expect(frame.title).toBe('Desktop layout preview')
    expect(frame.style.width).toBe('960px')
    expect(body.querySelector('article')?.getAttribute('aria-label')).toBe('Workshop')
    expect(body.querySelector('h2')?.textContent).toBe('Type together')
    expect(body.querySelector('h2 > strong')?.textContent).toBe('together')
    expect(body.querySelector('button')?.textContent).toBe('Register')
    expect(body.querySelector('article')?.style.gridTemplateColumns).toBe('1fr 1fr')
    expect(notice.hasAttribute('hidden')).toBe(true)
    handle.setDevice('mobile')
    expect(frame.title).toBe('Mobile layout preview')
    expect(frame.style.width).toBe('375px')
    const article = body.querySelector('article')!
    expect(article.style.gridTemplateColumns).toBe('1fr')
    expect(article.style.gridAutoFlow).toBe('row dense')
    expect(article.style.paddingTop).toBe('8px')
    expect(article.style.paddingLeft).toBe('4px')
    expect(JSON.stringify(node)).toBe(before)
  })
  it('blocks network-backed resources and actions while retaining native text, image alternatives and raster data', () => {
    const source = 'data:image/png;base64,iVBORw0KGgo='
    const node: ComponentNode = {
      id: 'root',
      type: 'section',
      children: [
        {
          id: 'link',
          type: 'text',
          tagName: 'a',
          content: 'Go',
          attributes: {
            href: 'https://example.test',
            onmouseover: 'noop()',
            id: 'example',
            target: '_blank',
          },
        },
        {
          id: 'remote',
          type: 'image',
          attributes: {
            src: 'https://example.test/photo',
            srcset: '//example.test/large 2x',
            alt: 'Summer picnic',
            width: '160',
          },
        },
        { id: 'local', type: 'image', attributes: { src: source, alt: 'Test image' } },
        {
          id: 'dynamic',
          type: 'shortcode',
          shortcode: { name: 'calendar', props: {} },
          content: 'PRIVATE',
        },
        { id: 'rich', type: 'rich-text', content: '<h2>adapter markup</h2>' },
        { id: 'malformed', type: 'section', tagName: 'script', content: 'doSomething()' },
        {
          id: 'style',
          type: 'text',
          content: 'Label',
          attributes: { style: 'padding:3px;background:url(https://example.test/photo)' },
          style: {
            'font-family': 'system-ui',
            background: 'image-set("https://example.test/photo" 1x)',
            color: 'rgb(12, 24, 36)',
            'background-image': 'url(https://example.test/photo)',
          },
        },
        {
          id: 'faq',
          type: 'section',
          tagName: 'details',
          children: [{ id: 'q', type: 'text', tagName: 'summary', content: 'Question' }],
        },
      ],
    }
    const { body, frame } = open(node)
    expect(frame.getAttribute('sandbox')).toBe('allow-same-origin')
    expect(body.querySelector('a')?.getAttribute('aria-disabled')).toBe('true')
    expect(body.querySelector('a')?.textContent).toBe('Go')
    expect(body.querySelector('[href],[srcset],[onmouseover],script,[target],#example')).toBeNull()
    expect(body.querySelector('[role=img]')?.textContent).toBe('Summer picnic')
    expect(body.querySelector('img')?.src).toBe(source)
    expect(body.textContent).toContain('Dynamic content · calendar')
    expect(body.textContent).not.toMatch(/PRIVATE|adapter markup|doSomething/)
    expect(
      body
        .querySelector('summary')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })),
    ).toBe(false)
    const span = [...body.querySelectorAll('span')].find((el) => el.textContent === 'Label')!
    expect(span.style.padding).toBe('3px')
    expect(span.style.backgroundImage).toBe('')
    expect(span.style.color).toBe('rgb(12, 24, 36)')
  })
  it('limits large previews, localizes notices, and leaves other mount content intact on close', () => {
    const { mount, notice, body, i18n, handle } = open({
      id: 'r',
      type: 'section',
      children: Array.from({ length: 5000 }, (_, i) => ({
        id: String(i),
        type: 'text',
        content: 'Row ' + i,
      })),
    })
    expect(body.querySelectorAll('[data-sigil-id]')).toHaveLength(200)
    expect(notice.textContent).toContain('first 200')
    i18n.setLocale('zh')
    expect(notice.textContent).toContain('前 200 個')
    handle.destroy()
    i18n.setLocale('en')
    handle.setDevice('mobile')
    expect(mount.textContent).toBe('keep')
  })
  it('explains an empty or hidden layout and does not expose hidden text', () => {
    const { notice, body } = open({
      id: 'r',
      type: 'section',
      children: [{ id: 's', type: 'text', hidden: true, content: 'Not visible' }],
    })
    expect(notice.textContent).toBe('This block has no visible content.')
    expect(body.querySelector('span')?.style.display).toBe('none')
  })
  it('suppresses nested content only on its hidden device and restores the authored layout', () => {
    const { notice, body, handle } = open({
      id: 'r',
      type: 'section',
      hiddenOn: ['tablet'],
      style: { display: 'grid' },
      children: [{ id: 's', type: 'text', content: 'Ticket' }],
    })
    for (const device of ['desktop', 'tablet', 'mobile', 'tablet', 'desktop'] as const) {
      handle.setDevice(device)
      expect(body.querySelector('section')?.style.display).toBe(
        device === 'tablet' ? 'none' : 'grid',
      )
      expect(notice.hasAttribute('hidden')).toBe(device !== 'tablet')
    }
  })
})
