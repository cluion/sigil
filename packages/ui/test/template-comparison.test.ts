import { createI18n, type ComponentNode, type ResponsiveDevice } from '@cluion/sigil-core'
import { afterEach, describe, expect, it } from 'vitest'
import { createTemplateComparison } from '../src/template-comparison.js'

const landscape = 'data:image/png;base64,AAAA'
const portrait = 'data:image/png;base64,BBBB'
const revised = 'data:image/png;base64,CCCC'
function cover(mobile: string): ComponentNode {
  return {
    id: 'registration',
    type: 'section',
    tagName: 'a',
    attributes: { href: 'https://example.org/register' },
    children: [
      {
        id: 'art',
        type: 'section',
        tagName: 'picture',
        style: { display: 'contents' },
        attributes: { 'data-mobile-picture': 'v1' },
        children: [
          {
            id: 'portrait',
            type: 'section',
            tagName: 'source',
            attributes: {
              srcset: mobile,
              media: '(max-width: 480px)',
              'data-mobile-image': 'v1',
            },
          },
          { id: 'photo', type: 'image', attributes: { src: landscape, alt: 'Print workshop' } },
        ],
      },
    ],
  }
}
const disposals: (() => void)[] = []
afterEach(() => {
  for (const stop of disposals.splice(0)) stop()
})

function setup(source: ComponentNode, device: ResponsiveDevice = 'desktop') {
  const i18n = createI18n({ en: {}, zh: {} }, 'en')
  const review = createTemplateComparison(source, { document, i18n, device })
  document.body.append(review.element)
  disposals.push(review.destroy)
  function expanded(value: boolean) {
    review.element.open = value
    review.element.dispatchEvent(new Event('toggle'))
  }
  const frame = () => review.element.querySelector('iframe')
  const button = (name: string) =>
    [...review.element.querySelectorAll('button')].find((el) => el.textContent === name)!
  const image = () => frame()?.contentDocument?.querySelector('img')
  return { ...review, expanded, frame, button, image, i18n }
}

describe('responsive cover template preview', () => {
  it('offers a lazy new-template review with a device switch and keeps the link inert', () => {
    const h = setup(cover(portrait), 'tablet')
    h.setTarget(undefined, true)
    expect(h.element.hidden).toBe(false)
    expect(h.element.querySelector('summary')!.textContent).toBe('Preview template')
    expect(h.button('Current template').closest('[hidden]')).not.toBeNull()
    expect(h.frame()).toBeNull()
    h.expanded(true)
    expect(h.frame()!.title).toBe('Tablet layout preview')
    expect(h.image()?.getAttribute('src')).toBe(landscape)
    const link = h.frame()!.contentDocument!.querySelector('a')!
    expect(link.hasAttribute('href')).toBe(false)
    expect(link.getAttribute('aria-disabled')).toBe('true')
    h.button('Mobile').focus()
    h.button('Mobile').click()
    expect(h.button('Mobile').getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(h.button('Mobile'))
    expect(h.image()?.getAttribute('src')).toBe(portrait)
    expect(h.image()?.alt).toBe('Print workshop')
    h.expanded(false)
    expect(h.frame()).toBeNull()
  })

  it('opens on the differing mobile source and keeps the device when switching versions', () => {
    const h = setup(cover(revised))
    h.setTarget({ id: 'pattern', label: 'Cover', node: cover(portrait) })
    h.expanded(true)
    expect(h.element.textContent).toContain('The mobile image has changed.')
    expect(h.button('Mobile').getAttribute('aria-pressed')).toBe('true')
    expect(h.image()?.getAttribute('src')).toBe(portrait)
    h.button('After update').click()
    expect(h.image()?.getAttribute('src')).toBe(revised)
    h.button('Desktop').click()
    h.button('Current template').click()
    expect(h.image()?.getAttribute('src')).toBe(landscape)
    expect(h.frame()!.title).toBe('Desktop layout preview')
    h.i18n.setLocale('zh')
    expect(h.button('桌面').getAttribute('aria-pressed')).toBe('true')
    expect(h.element.textContent).toContain('手機圖片已變更。')
    h.setTarget()
    expect(h.frame()).toBeNull()
    expect(h.element.hidden).toBe(true)
  })

  it('keeps the alternative instead of showing a desktop image for an unavailable mobile source', () => {
    const url = 'https://external.example/asset?private=token'
    const h = setup(cover(revised))
    h.setTarget({ id: 'old', label: 'Cover', node: cover(url) })
    h.expanded(true)
    const body = h.frame()!.contentDocument!.body
    expect(body.querySelector('img, [srcset], [href]')).toBeNull()
    expect(body.textContent).toBe('Print workshop')
    expect(body.querySelector('[role=img]')?.getAttribute('aria-label')).toBe('Print workshop')
    expect(h.element.textContent).toContain('The image for this device is unavailable')
    expect(h.element.textContent + body.textContent).not.toContain('private=token')
    h.button('After update').click()
    expect(h.image()?.getAttribute('src')).toBe(revised)
  })

  it('preserves the initial canvas device for a regular template update', () => {
    const node = { id: 'title', type: 'text', content: 'Workshop' }
    const h = setup(node, 'tablet')
    h.setTarget(undefined, true)
    expect(h.element.hidden).toBe(true)
    h.setTarget({ id: 'old', label: 'Title', node })
    h.expanded(true)
    expect(h.frame()!.title).toBe('Tablet layout preview')
    expect(h.frame()!.contentDocument!.body.textContent).toBe('Workshop')
  })
})
