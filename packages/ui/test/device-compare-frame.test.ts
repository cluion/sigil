import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createRenderer, type ComponentNode } from '@cluion/sigil-core'
import { createDeviceCompareFrame } from '../src/device-compare-frame.js'
import { createLinkRepairPreview } from '../src/link-repair-preview.js'

const disposers: Array<() => void> = []
afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) dispose()
})

function createSource(root: ComponentNode) {
  const source = document.createElement('iframe')
  document.body.append(source)
  const renderer = createRenderer({ device: 'tablet' })
  renderer.mount(root, source.contentDocument!.body)
  disposers.push(() => {
    renderer.destroy()
    source.remove()
  })
  return source
}

function compare(
  root: ComponentNode,
  source: HTMLIFrameElement,
  events: Pick<
    Parameters<typeof createDeviceCompareFrame>[1],
    'onReady' | 'onPick' | 'onPickIntent' | 'onReadingScroll'
  > = {},
) {
  const mount = document.createElement('div')
  document.body.append(mount)
  const preview = createDeviceCompareFrame(mount, {
    root,
    canvasFrame: source,
    device: 'desktop',
    title: 'Desktop preview',
    ...events,
    getPickLabel: (_id, node) => node.name ?? node.type,
    pickInstructionsId: 'pick-help',
    stylesheets: [{ id: 'theme', rules: '.banner { color: navy }' }],
  })
  disposers.push(() => {
    preview.destroy()
    mount.remove()
  })
  return preview
}

describe('device comparison snapshot', () => {
  it('checks the repair destination again when its first layout has zero width', async () => {
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [{ id: 'schedule', type: 'section', attributes: { id: 'schedule' } }],
    }
    const source = createSource(root)
    const engine = createEngine({ doc: { version: 1, root } })
    const repair = createLinkRepairPreview(source, engine)
    document.body.append(repair.el)
    disposers.push(() => {
      repair.destroy()
      repair.el.remove()
      engine.destroy()
    })
    repair.show({
      id: 'schedule',
      label: 'Schedule',
      context: '',
      devices: ['mobile'],
      owners: ['page'],
      anchor: 'schedule',
      href: '#schedule',
      mode: 'retarget',
    })
    repair.el.open = true
    repair.el.dispatchEvent(new Event('toggle'))
    const doc = repair.el.querySelector('iframe')!.contentDocument!
    Object.defineProperty(doc, 'scrollingElement', { value: doc.documentElement })
    const destination = doc.querySelector('[data-sigil-id=schedule]')!
    const bounds = vi.spyOn(destination, 'getBoundingClientRect')
    bounds.mockReturnValue(new DOMRect(0, 580, 240, 120))
    bounds.mockReturnValueOnce(new DOMRect(0, 580, 0, 120))

    await vi.waitFor(() => expect(destination.hasAttribute('data-repair-destination')).toBe(true))
    expect(bounds).toHaveBeenCalled()
    expect(doc.documentElement.scrollTop).toBeGreaterThan(0)
    expect(source.contentDocument!.querySelector('[data-repair-destination]')).toBeNull()
  })

  it('copies mounted document rules once and keeps host stylesheet order and media', () => {
    const root: ComponentNode = { id: 'banner', type: 'section', className: 'banner' }
    const source = createSource(root)
    const doc = source.contentDocument!
    const before = doc.createElement('style')
    before.textContent = '.banner { color: green }'
    const mounted = doc.createElement('style')
    mounted.dataset.sigilDocumentStyle = 'theme'
    mounted.textContent = '.banner { color: navy }'
    const after = doc.createElement('style')
    after.media = 'print'
    after.textContent = '.banner { color: black }'
    doc.head.append(before, mounted, after)
    const inner = compare(root, source).frame.contentDocument!
    const copied = Array.from(inner.head.querySelectorAll('style')).filter((style) =>
      style.textContent?.includes('.banner'),
    )
    expect(copied.map((style) => style.textContent)).toEqual([
      before.textContent,
      mounted.textContent,
      after.textContent,
    ])
    expect(copied[2]?.media).toBe('print')
  })

  it('copies only native picture candidates and resolves their URLs from the source document', () => {
    const root: ComponentNode = { id: 'gallery', type: 'section' }
    const source = createSource(root)
    const doc = source.contentDocument!
    const base = doc.createElement('base')
    base.href = document.location.origin + '/gallery/'
    doc.head.append(base)
    const picture = doc.createElement('picture')
    const choice = doc.createElement('source')
    choice.hidden = true
    choice.media = '(max-width: 600px)'
    choice.type = 'image/webp'
    choice.sizes = '50vw'
    choice.width = 320
    choice.height = 180
    choice.src = '/unused'
    choice.srcset = 'phone.webp 320w, https://other.test/phone.webp 1200w'
    const external = doc.createElement('source')
    external.srcset = 'https://other.test/large.webp'
    const image = doc.createElement('img')
    image.alt = 'Workshop'
    image.src = 'desktop.png'
    image.srcset = 'regular.webp 1x, detailed.webp 2x'
    image.sizes = '80vw'
    image.loading = 'lazy'
    picture.append(choice, external, image)
    doc.body.firstElementChild!.append(picture, choice.cloneNode())
    const frame = compare(root, source).frame.contentDocument!
    const result = frame.querySelector('picture > source')!
    expect(frame.querySelectorAll('source')).toHaveLength(1)
    expect(result.getAttribute('srcset')).toBe(base.href + 'phone.webp 320w')
    expect(result.hasAttribute('hidden')).toBe(true)
    expect(result.hasAttribute('src')).toBe(false)
    expect(
      ['type', 'media', 'sizes', 'width', 'height'].map((key) => result.getAttribute(key)),
    ).toEqual(['image/webp', '(max-width: 600px)', '50vw', '320', '180'])
    const output = frame.querySelector<HTMLImageElement>('picture > img')!
    expect(output.src).toBe(base.href + 'desktop.png')
    expect(output.srcset).toBe(base.href + 'regular.webp 1x, ' + base.href + 'detailed.webp 2x')
    expect([output.sizes, output.loading, output.alt]).toEqual(['80vw', 'lazy', 'Workshop'])
  })

  it('renders mounted rich text and component output, keeps names and prevents activation', () => {
    const root: ComponentNode = {
      id: 'root',
      type: 'section',
      children: [
        { id: 'editor', type: 'text' },
        { id: 'counter', type: 'shortcode', shortcode: { name: 'count', props: {} } },
        {
          id: 'link',
          type: 'text',
          tagName: 'a',
          content: 'Sign up',
          attributes: { href: '/signup', target: '_blank' },
        },
        { id: 'cover', type: 'image', attributes: { src: '/event.jpg', alt: 'Printing a poster' } },
      ],
    }
    const source = createSource(root)
    const original = source.contentDocument!
    const style = original.createElement('style')
    style.dataset.sigilCanvasChrome = ''
    style.textContent = 'section { outline: 1px dashed red }'
    const theme = original.createElement('style')
    theme.textContent = '.counter {display:flex}'
    original.head.append(style, theme)
    const bold = original.createElement('b')
    bold.textContent = 'Unpublished'
    original.querySelector('[data-sigil-id=editor]')!.append(bold)
    const button = original.createElement('button')
    button.textContent = '2'
    const activated = vi.fn()
    button.addEventListener('click', activated)
    original.querySelector('[data-sigil-id=counter]')!.append(button)
    const frame = compare(root, source).frame
    expect(frame.getAttribute('sandbox')).toBe('allow-same-origin')
    const doc = frame.contentDocument!
    expect(doc.querySelector('b')?.textContent).toBe('Unpublished')
    expect(doc.querySelector('button')?.textContent).toBe('2')
    expect(doc.querySelector('button')?.getAttribute('aria-disabled')).toBe('true')
    doc.querySelector('button')?.click()
    expect(doc.querySelector('a')?.getAttribute('aria-disabled')).toBe('true')
    expect(doc.querySelector('a')?.hasAttribute('href')).toBe(false)
    expect(original.querySelector('a')?.getAttribute('href')).toBe('/signup')
    expect(doc.querySelector('img')?.alt).toBe('Printing a poster')
    expect(doc.head.textContent).toContain('.banner')
    expect(doc.head.textContent).toContain('.counter')
    expect(doc.head.textContent).not.toContain('outline: 1px dashed red')
    button.textContent = '3'
    expect(doc.querySelector('button')?.textContent).toBe('2')
    expect(activated).not.toHaveBeenCalled()
  })

  it('restores base styles and opacity at each device without changing the original frame', () => {
    const root: ComponentNode = {
      id: 'hero',
      type: 'section',
      hiddenOn: ['tablet'],
      attributes: { style: 'opacity:.75;color:red' },
      style: { display: 'grid !important' },
      responsiveStyles: { tablet: { padding: '8px' }, mobile: { display: 'flex' } },
    }
    const source = createSource(root)
    const original = source.contentDocument!.body.firstElementChild as HTMLElement
    const preview = compare(root, source)
    const target = preview.frame.contentDocument!.body.firstElementChild as HTMLElement
    expect(original.dataset.sigilHidden).toBe('1')
    expect(Number(target.style.opacity)).toBe(0.75)
    expect(target.style.display).toBe('grid')
    expect(target.style.getPropertyPriority('display')).toBe('important')
    expect(target.style.color).toBe('red')
    expect(target.style.padding).toBe('')
    preview.setDevice('tablet', 'Tablet preview')
    expect(target.style.display).toBe('none')
    expect(target.style.padding).toBe('8px')
    expect(preview.reveal('hero')).toBe(false)
    preview.setDevice('mobile', 'Mobile preview')
    expect(target.style.display).toBe('flex')
    expect(preview.frame.style.width).toBe('375px')
    expect(preview.frame.title).toBe('Mobile preview')
    preview.setDevice('desktop', 'Desktop preview')
    expect(target.style.display).toBe('grid')
    expect(target.style.padding).toBe('')
    expect(original.dataset.sigilHidden).toBe('1')
  })

  it('keeps form semantics for layout without exposing form actions or editable controls', () => {
    const root: ComponentNode = { id: 'module', type: 'section' }
    const source = createSource(root)
    const doc = source.contentDocument!
    const node = doc.body.firstElementChild!
    const nested = doc.createElement('iframe')
    nested.title = 'Map'
    const form = doc.createElement('form')
    form.action = '/checkout'
    const checkbox = doc.createElement('input')
    checkbox.id = 'subscribe'
    checkbox.name = 'subscribe'
    checkbox.type = 'checkbox'
    checkbox.autofocus = true
    const label = doc.createElement('label')
    label.htmlFor = checkbox.id
    label.textContent = 'Receive workshop updates'
    const secret = doc.createElement('input')
    secret.type = 'password'
    secret.defaultValue = 'sample-password'
    const disabled = doc.createElement('select')
    disabled.disabled = true
    form.append(checkbox, label, secret, disabled)
    const script = doc.createElement('script')
    script.type = 'application/json'
    script.textContent = '{}'
    node.append(nested, form, script)
    const preview = compare(root, source)
    const rendered = preview.frame.contentDocument!
    expect(rendered.querySelector('iframe,script')).toBeNull()
    expect(rendered.body.textContent).toContain('Map')
    expect(preview.frame.getAttribute('sandbox')).toBe('allow-same-origin')
    const copiedForm = rendered.querySelector('form')!
    expect(copiedForm).not.toBeNull()
    expect(copiedForm.hasAttribute('action')).toBe(false)
    const copy = copiedForm.querySelector<HTMLInputElement>('#subscribe')!
    expect(copy.name).toBe('subscribe')
    expect(copy.disabled).toBe(false)
    expect(copy.tabIndex).toBe(-1)
    expect(copy.autofocus).toBe(false)
    expect(copy.labels?.[0]?.textContent).toBe(label.textContent)
    copy.labels?.[0]?.click()
    copy.click()
    expect(copy.checked).toBe(false)
    expect(copy.dispatchEvent(new Event('beforeinput', { bubbles: true, cancelable: true }))).toBe(
      false,
    )
    expect(copiedForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))).toBe(
      false,
    )
    expect(copiedForm.querySelector<HTMLInputElement>('input[type=password]')?.value).toBe('')
    expect(copiedForm.querySelector('select')?.disabled).toBe(true)
    expect(preview.reveal('missing')).toBe(false)
    preview.destroy()
    expect(preview.frame.isConnected).toBe(false)
    expect(nested.isConnected).toBe(true)
  })

  it.each(['waiting', 'reading', 'clipped', 'closed'])(
    'waits for the selected image to take its natural height (%s)',
    async (mode) => {
      const root: ComponentNode = {
        id: 'page',
        type: 'section',
        children: [
          {
            id: 'photo',
            type: 'image',
            attributes: {
              src: document.location.origin + '/photo.webp',
              loading: 'lazy',
            },
          },
        ],
      }
      const source = createSource(root)
      const preview = compare(root, source)
      const doc = preview.frame.contentDocument!
      Object.defineProperty(doc, 'scrollingElement', { value: doc.documentElement })
      const photo = doc.querySelector('img')!
      Object.defineProperty(photo, 'complete', { value: false })
      Object.defineProperty(photo, 'checkVisibility', { value: () => true })
      const bounds = vi.spyOn(photo, 'getBoundingClientRect')
      bounds.mockReturnValue(new DOMRect(0, 600, 200, 0))
      let resolve!: () => void
      Object.defineProperty(photo, 'decode', {
        value: () =>
          new Promise<void>((done) => {
            resolve = done
          }),
      })
      const retry = vi.fn(() => preview.reveal('photo'))
      const settled = vi.fn()
      expect(preview.reveal('photo')).toBe(false)
      expect(preview.retryAfterImageLayout('photo', retry, settled)).toBeTypeOf('function')
      expect(photo.loading).toBe('eager')
      expect(source.contentDocument!.querySelector('img')!.loading).toBe('lazy')
      if (mode === 'reading' || mode === 'clipped') {
        preview.frame.closest('[role=region]')!.dispatchEvent(new Event('wheel', { bubbles: true }))
        doc.documentElement.scrollTop = 177
      }
      if (mode === 'clipped') {
        photo.parentElement!.style.overflowY = 'hidden'
        vi.spyOn(photo.parentElement!, 'getBoundingClientRect').mockReturnValue(
          new DOMRect(0, 0, 200, 100),
        )
      }
      if (mode === 'closed') preview.destroy()
      bounds.mockReturnValue(new DOMRect(0, 600, 200, 120))
      resolve()
      await Promise.resolve()
      await new Promise<void>((done) => requestAnimationFrame(() => done()))
      expect(retry).toHaveBeenCalledTimes(mode === 'waiting' ? 1 : 0)
      if (mode === 'closed') expect(settled).not.toHaveBeenCalled()
      else expect(settled).toHaveBeenCalledExactlyOnceWith(mode !== 'clipped')
      if (mode === 'reading' || mode === 'clipped') expect(doc.documentElement.scrollTop).toBe(177)
    },
  )

  it('recovers a late source load and skips queued notifications after closing', async () => {
    const root: ComponentNode = { id: 'new', type: 'text', content: 'New page' }
    const source = createSource({ id: 'old', type: 'text', content: 'Old page' })
    const ready = vi.fn()
    const preview = compare(root, source, { onReady: ready })
    expect(preview.frame.contentDocument!.body.textContent).not.toContain('Old page')
    const renderer = createRenderer()
    renderer.mount(root, source.contentDocument!.body)
    source.dispatchEvent(new Event('load'))
    await new Promise<void>((done) => requestAnimationFrame(() => done()))
    expect(ready).toHaveBeenCalledTimes(1)
    expect(preview.frame.contentDocument!.body.textContent).toBe('New page')
    const closed = vi.fn()
    const second = compare(root, source, { onReady: closed })
    second.destroy()
    await new Promise<void>((done) => requestAnimationFrame(() => done()))
    expect(closed).not.toHaveBeenCalled()
    renderer.destroy()
  })
})

describe('scrolling a comparison pane', () => {
  function positionedList(
    portY: number,
    rowY: number,
    rowX: number,
    pageHeight = 1500,
    onReadingScroll?: () => void,
  ) {
    const root = {
      id: 'page',
      type: 'section',
      children: [
        {
          id: 'sessions',
          type: 'section',
          style: { 'overflow-y': 'auto' },
          children: [{ id: 'session', type: 'text', content: 'Evening session' }],
        },
      ],
    }
    const preview = compare(root, createSource(root), { onReadingScroll })
    const frame = preview.frame
    const doc = frame.contentDocument!
    const page = doc.documentElement
    const view = frame.closest<HTMLElement>('[role=region]')!
    const list = doc.querySelector<HTMLElement>('[data-sigil-id=sessions]')!
    const row = doc.querySelector<HTMLElement>('[data-sigil-id=session]')!
    Object.defineProperty(doc, 'scrollingElement', { value: page })
    Object.defineProperties(view, { clientHeight: { value: 300 }, clientWidth: { value: 400 } })
    Object.defineProperties(frame, { clientHeight: { value: 300 }, clientWidth: { value: 1024 } })
    const port = (el: Element, height: number, scrollableHeight: number) => {
      let top = 0
      Object.defineProperties(el, {
        clientHeight: { value: height },
        scrollHeight: { value: scrollableHeight },
        scrollTop: {
          get: () => top,
          set: (value: number) => {
            top = Math.max(0, Math.min(scrollableHeight - height, value))
          },
        },
      })
    }
    port(page, 300, pageHeight)
    port(list, 120, 750)
    vi.spyOn(list, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(0, portY - page.scrollTop, 1024, 120),
    )
    vi.spyOn(row, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(rowX, portY - page.scrollTop + rowY - list.scrollTop, 120, 30),
    )
    preview.setFit(false)
    return { preview, view, row, list, page }
  }

  it('returns to the same row inside a scrolled list after edits move both the list and row', () => {
    const old = positionedList(580, 125, 325)
    old.page.scrollTop = 450
    old.list.scrollTop = 100
    old.view.scrollLeft = 180
    const saved = structuredClone(old.preview.capturePosition('session'))
    expect(saved.anchor).toEqual({ id: 'session', top: 155, left: 145 })
    old.preview.destroy()
    const fresh = positionedList(740, 205, 370)
    expect(fresh.preview.restorePosition(saved)).toBe(true)
    expect(fresh.page.scrollTop).toBe(610)
    expect(fresh.list.scrollTop).toBe(180)
    expect(fresh.view.scrollLeft).toBe(225)
    expect(fresh.row.getBoundingClientRect().top).toBe(155)
    expect(fresh.row.getBoundingClientRect().left - fresh.view.scrollLeft).toBe(145)
  })

  it('only reports vertical reading gestures, coalesces them, and does not echo a followed position', async () => {
    const notice = vi.fn()
    const { preview, view, page, list, row } = positionedList(580, 125, 200, 1500, notice)
    const paint = () => new Promise<void>((done) => requestAnimationFrame(() => done()))
    const key = (key: string) =>
      view.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))
    key('PageDown')
    await paint()
    expect(notice).not.toHaveBeenCalled()
    preview.setScrollLinked(true)
    key('ArrowRight')
    view.dispatchEvent(new Event('scroll'))
    await paint()
    expect(notice).not.toHaveBeenCalled()
    key('ArrowDown')
    key('ArrowDown')
    view.dispatchEvent(new Event('scroll'))
    await paint()
    expect(notice).toHaveBeenCalledTimes(1)

    const left = view.scrollLeft
    const focus = document.activeElement
    expect(
      preview.followScrollAnchor({
        points: [{ id: 'session', componentFraction: 0.5, viewportFraction: 0.25, ports: [] }],
      }),
    ).toBe(true)
    expect(list.scrollTop).toBeGreaterThan(0)
    expect(row.getBoundingClientRect().top + 15).toBe(75)
    expect(page.scrollTop).toBe(view.scrollTop)
    expect(view.scrollLeft).toBe(left)
    expect(document.activeElement).toBe(focus)
    view.dispatchEvent(new Event('scroll'))
    await paint()
    expect(notice).toHaveBeenCalledTimes(1)

    view.scrollTop += 10
    view.dispatchEvent(new Event('scroll'))
    await paint()
    expect(notice).toHaveBeenCalledTimes(2)
    key('PageUp')
    preview.setScrollLinked(false)
    await paint()
    expect(notice).toHaveBeenCalledTimes(2)
    preview.setScrollLinked(true)
    key('PageDown')
    preview.destroy()
    await paint()
    expect(notice).toHaveBeenCalledTimes(2)
  })

  it('reads from the visible part of the list the author scrolled, even below the page reading line', async () => {
    const notice = vi.fn()
    const { preview, view, page, list, row } = positionedList(370, 30, 180, 1500, notice)
    const doc = preview.frame.contentDocument!
    const hit = vi.fn((x: number, y: number) => {
      const box = row.getBoundingClientRect()
      if (x >= box.left && x < box.right && y >= box.top && y < box.bottom) return row
      return y >= list.getBoundingClientRect().top ? list : doc.body
    })
    Object.defineProperty(doc, 'elementFromPoint', { value: hit })
    view.scrollTop = 150
    view.dispatchEvent(new Event('scroll'))
    preview.setScrollLinked(true)
    const wheel = new WheelEvent('wheel', { deltaY: 20, cancelable: true })
    Object.defineProperties(wheel, { clientX: { value: 205 }, clientY: { value: 260 } })
    view.dispatchEvent(wheel)
    await new Promise<void>((done) => requestAnimationFrame(() => done()))
    expect(notice).toHaveBeenCalledOnce()
    expect(list.scrollTop).toBe(20)
    expect(page.scrollTop).toBe(150)
    expect(preview.readScrollAnchor()?.points[0]?.id).toBe('session')
  })

  it('keeps a deliberately different browsing location and clamps raw offsets if a target disappears', () => {
    const old = positionedList(580, 125, 325)
    old.page.scrollTop = 450
    old.list.scrollTop = 100
    old.view.scrollLeft = 180
    const saved = old.preview.capturePosition('session')
    old.page.scrollTop = 25
    expect(old.preview.capturePosition('session').anchor).toBeUndefined()
    const short = positionedList(80, 125, 325, 420)
    short.row.remove()
    expect(short.preview.restorePosition(saved)).toBe(false)
    expect(short.page.scrollTop).toBe(120)
    expect(short.view.scrollLeft).toBe(180)
    expect(short.list.scrollTop).toBe(100)
  })

  it('keeps raw offsets if the edited row is hidden or clipped by its redesigned list', () => {
    const original = positionedList(580, 125, 325)
    original.page.scrollTop = 450
    original.list.scrollTop = 100
    original.view.scrollLeft = 180
    const saved = original.preview.capturePosition('session')
    const current = positionedList(740, 435, 325)
    current.list.style.overflowY = 'hidden'
    expect(current.preview.restorePosition(saved)).toBe(false)
    expect(current.page.scrollTop).toBe(450)
    expect(current.list.scrollTop).toBe(100)
    expect(current.view.scrollLeft).toBe(180)
    current.list.style.overflowY = 'auto'
    vi.spyOn(current.row, 'getBoundingClientRect').mockReturnValue(new DOMRect())
    expect(current.preview.restorePosition(saved)).toBe(false)
    expect(current.page.scrollTop).toBe(450)
  })

  it('reaches the final row when the pane header changes height immediately before End', () => {
    const root: ComponentNode = { id: 'page', type: 'section' }
    const preview = compare(root, createSource(root))
    const frame = preview.frame
    const view = frame.closest<HTMLElement>('[role=region]')!
    const doc = frame.contentDocument!
    const page = doc.documentElement
    let availableHeight = 330
    let offset = 0
    Object.defineProperty(view, 'clientHeight', { get: () => availableHeight })
    Object.defineProperty(frame, 'clientHeight', { get: () => Number.parseInt(frame.style.height) })
    Object.defineProperty(doc, 'scrollingElement', { value: page })
    Object.defineProperties(page, {
      scrollHeight: { value: 1000 },
      scrollTop: {
        get: () => offset,
        set: (value: number) => {
          offset = Math.max(0, Math.min(1000 - frame.clientHeight, value))
        },
      },
    })
    preview.setFit(false)
    expect(frame.clientHeight).toBe(330)
    availableHeight = 250
    view.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', cancelable: true }))
    expect(page.scrollTop).toBe(750)
    availableHeight = 220
    window.dispatchEvent(new Event('resize'))
    expect(page.scrollTop).toBe(780)
  })

  it('uses a nested scroller first and passes its remaining wheel distance to this pane', () => {
    const root: ComponentNode = {
      id: 'article',
      type: 'section',
      children: [
        {
          id: 'schedule',
          type: 'section',
          style: { 'overflow-y': 'auto' },
          children: [{ id: 'item', type: 'text', content: 'Details' }],
        },
      ],
    }
    const source = createSource(root)
    const preview = compare(root, source)
    const { frame } = preview
    const view = frame.closest<HTMLElement>('[role=region]')!
    const inner = frame.contentDocument!
    const inside = inner.querySelector<HTMLElement>('[data-sigil-id="schedule"]')!
    const text = inside.firstElementChild!
    const sibling = compare(root, source).frame.closest<HTMLElement>('[role=region]')!
    const clipped = (el: Element, limit: number) => {
      let top = 0
      Object.defineProperties(el, {
        clientHeight: { value: 100, configurable: true },
        scrollHeight: { value: limit + 100, configurable: true },
        scrollTop: {
          get: () => top,
          set: (next: number) => {
            top = Math.max(0, Math.min(limit, next))
          },
          configurable: true,
        },
      })
    }
    clipped(inside, 70)
    clipped(view, 1000)
    clipped(inner.documentElement, 1000)
    Object.defineProperty(inner, 'scrollingElement', {
      value: inner.documentElement,
      configurable: true,
    })
    Object.defineProperty(inner, 'elementFromPoint', { value: () => text, configurable: true })
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100 })
    view.dispatchEvent(wheel)
    expect(wheel.defaultPrevented).toBe(true)
    expect(inside.scrollTop).toBe(70)
    expect(view.scrollTop).toBe(30)
    expect(inner.documentElement.scrollTop).toBe(30)
    expect(sibling.scrollTop).toBe(0)
    expect(preview.capturePosition().scrollers).toEqual([
      expect.objectContaining({ ownerId: 'schedule', path: [], top: 70 }),
    ])
    const next = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 })
    view.dispatchEvent(next)
    // At the edge the browser scrolls the outer region natively.
    expect(next.defaultPrevented).toBe(false)
    expect(inside.scrollTop).toBe(70)
  })
})

describe('picking a component in a comparison pane', () => {
  function setup(onIntent?: (kind: 'focus' | 'pointer') => void) {
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [
        { id: 'copy', name: 'Sign-up copy', type: 'text', tagName: 'a', content: 'Reserve' },
        {
          id: 'sealed',
          type: 'section',
          locked: true,
          children: [{ id: 'private', type: 'text', content: 'Locked' }],
        },
        { id: 'photo', type: 'image', name: 'Workshop photo', attributes: { alt: 'Ink' } },
      ],
    }
    const source = createSource(root)
    const nested = source.contentDocument!.createElement('strong')
    nested.textContent = 'Hosted rich text'
    nested.setAttribute('data-sigil-id', 'photo')
    source.contentDocument!.querySelector('[data-sigil-id=copy]')!.append(nested)
    const onPick = vi.fn()
    const preview = compare(root, source, { onPick, onPickIntent: onIntent })
    const { frame } = preview
    const doc = frame.contentDocument!
    const view = frame.closest<HTMLElement>('[role=region]')!
    const surface = frame.nextElementSibling as HTMLElement
    const bounds = (x: number, y: number, width: number, height: number) =>
      new DOMRect(x, y, width, height)
    Object.defineProperty(view, 'clientWidth', { value: 512 })
    Object.defineProperty(doc, 'scrollingElement', { value: doc.documentElement })
    preview.setFit(false)
    preview.setFit(true)
    vi.spyOn(frame, 'getBoundingClientRect').mockReturnValue(bounds(64, 40, 512, 300))
    for (const el of doc.querySelectorAll('[data-sigil-id]')) {
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(bounds(10, 20, 80, 30))
    }
    const hit = vi.fn().mockReturnValue(doc.querySelector('strong'))
    Object.defineProperty(doc, 'elementFromPoint', { value: hit })
    const candidate = () =>
      doc.querySelector('[data-sigil-preview-candidate]')?.getAttribute('data-sigil-id')
    const click = () =>
      surface.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 190, clientY: 90 }))
    const key = (value: string) =>
      view.dispatchEvent(
        new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }),
      )
    return { preview, onPick, view, surface, doc, hit, candidate, click, key }
  }

  it('picks the owner of unregistered rendered content using scaled viewport coordinates', () => {
    const { preview, onPick, view, doc, hit, candidate, click } = setup()
    click()
    expect(onPick).not.toHaveBeenCalled()
    preview.setPicking(true, 'photo')
    expect(candidate()).toBe('photo')
    expect(view.getAttribute('aria-describedby')).toContain('pick-help')
    click()
    expect(hit).toHaveBeenLastCalledWith(252, 100)
    expect(doc.querySelector('strong')!.hasAttribute('data-sigil-id')).toBe(false)
    expect(onPick).toHaveBeenCalledWith('copy')
    expect(candidate()).toBe('copy')
    expect(
      view.parentElement!.querySelector('[role=status].sigil-compare-candidate-label')?.textContent,
    ).toBe('Sign-up copy')
    hit.mockReturnValue(doc.querySelector('[data-sigil-id=private]'))
    click()
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(candidate()).toBeUndefined()
    const copy = doc.querySelector('[data-sigil-id=copy]')!
    copy.setAttribute('aria-hidden', 'true')
    hit.mockReturnValue(copy)
    click()
    expect(onPick).toHaveBeenCalledTimes(1)
    copy.removeAttribute('aria-hidden')
    copy.setAttribute('inert', '')
    click()
    expect(onPick).toHaveBeenCalledTimes(1)
    preview.setPicking(false)
    expect(view.hasAttribute('aria-describedby')).toBe(false)
    expect(view.parentElement!.querySelector('.sigil-compare-candidate-label')).toBeNull()
    hit.mockReturnValue(doc.querySelector('[data-sigil-id=photo]'))
    click()
    expect(onPick).toHaveBeenCalledTimes(1)
  })

  it('navigates to children, parents and the next unlocked component before accepting Enter', () => {
    const { preview, key, onPick, candidate, view, doc } = setup()
    preview.setPicking(true, 'page')
    key('ArrowRight')
    expect(candidate()).toBe('copy')
    key('ArrowLeft')
    expect(candidate()).toBe('page')
    key('ArrowDown')
    key('ArrowDown')
    expect(candidate()).toBe('photo')
    key('Enter')
    expect(onPick.mock.calls).toEqual([['photo']])
    doc.querySelector<HTMLElement>('[data-sigil-id=photo]')!.hidden = true
    key('Enter')
    expect(onPick).toHaveBeenCalledTimes(1)
    view.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }))
    preview.destroy()
    key('Enter')
    expect(onPick).toHaveBeenCalledTimes(1)
  })

  it('shows a single candidate as focus or the pointer moves between panes', () => {
    const activate = (pane: typeof left, other: typeof left) => {
      other.preview.setPickPaneActive(false)
      pane.preview.setPickPaneActive(true)
    }
    const left = setup(() => activate(left, right))
    const right = setup(() => activate(right, left))
    left.preview.setPicking(true, 'photo')
    right.preview.setPicking(true, 'page')
    left.view.focus()
    expect([left.candidate(), right.candidate()]).toEqual(['photo', undefined])
    const select = document.createElement('select')
    document.body.append(select)
    disposers.push(() => select.remove())
    select.focus()
    right.surface.dispatchEvent(
      new PointerEvent('pointermove', { pointerType: 'mouse', clientX: 190, clientY: 90 }),
    )
    expect(document.activeElement).toBe(select)
    expect([left.candidate(), right.candidate()]).toEqual([undefined, 'copy'])
    expect(document.querySelectorAll('.sigil-compare-candidate-label')).toHaveLength(1)
    left.key('Enter')
    expect(left.onPick).not.toHaveBeenCalled()
    left.view.focus()
    expect([left.candidate(), right.candidate()]).toEqual(['photo', undefined])
  })

  it('updates a stationary pointer after scrolling and leaves keyboard navigation in control', async () => {
    const { preview, surface, view, hit, doc, candidate, key, onPick } = setup()
    const paint = () => new Promise<void>((done) => requestAnimationFrame(() => done()))
    preview.setPicking(true)
    surface.dispatchEvent(
      new PointerEvent('pointermove', { pointerType: 'mouse', clientX: 190, clientY: 90 }),
    )
    expect(candidate()).toBe('copy')
    hit.mockReturnValue(doc.querySelector('[data-sigil-id=photo]'))
    view.dispatchEvent(new Event('scroll'))
    await paint()
    expect(candidate()).toBe('photo')
    hit.mockReturnValue(doc.querySelector('strong'))
    view.dispatchEvent(new WheelEvent('wheel'))
    key('Enter')
    expect(onPick.mock.calls).toEqual([['copy']])
    key('ArrowDown')
    expect(candidate()).toBe('photo')
    await paint()
    expect(candidate()).toBe('photo')
    key('Enter')
    expect(onPick.mock.calls).toEqual([['copy'], ['photo']])
    preview.setPicking(false)
    expect(candidate()).toBeUndefined()
  })
})
