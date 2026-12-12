import { describe, expect, it } from 'vitest'
import type { ComponentNode } from '@cluion/sigil-core'
import { componentDisplayName } from '../src/component-name.js'

describe('componentDisplayName', () => {
  const link: ComponentNode = {
    id: 'k-418',
    type: 'text',
    tagName: 'a',
    content: '前往',
    attributes: { id: 'registration', href: '#agenda' },
    children: [{ id: 'label', type: 'text', tagName: 'strong', content: '報名' }],
  }

  it('uses inline text in reading order and preserves the precedence of authored names', () => {
    expect(componentDisplayName(link)).toBe('前往報名')
    const labelled = { ...link, attributes: { ...link.attributes, 'ARIA-LABEL': ' 登記場次 ' } }
    expect(componentDisplayName(labelled)).toBe('登記場次')
    expect(componentDisplayName({ ...labelled, name: ' 主行動 ' })).toBe('主行動')
    expect(componentDisplayName({ ...link, content: '', children: [] })).toBe('registration')
  })

  it('includes an image description but omits decorative, hidden and opaque content', () => {
    const img: ComponentNode = { id: 'img', type: 'image', attributes: { ALT: ' 工作坊\n 封面 ' } }
    const widget: ComponentNode = {
      id: 'widget',
      type: 'text',
      tagName: 'span',
      content: '<b>Markup</b>',
    }
    const options = { richText: { supports: (node: ComponentNode) => node.id === widget.id } }
    const children = [
      img,
      { ...img, id: 'decorative', attributes: { alt: '' } },
      widget,
      { id: 'hidden', type: 'text', content: 'h', attributes: { HIDDEN: '' } },
      { id: 'badge', type: 'text', content: 'h', attributes: { 'aria-hidden': 'true' } },
    ]
    expect(componentDisplayName({ ...link, children }, options)).toBe('前往 工作坊 封面')
    expect(componentDisplayName(img)).toBe('工作坊 封面')
    expect(componentDisplayName(widget, options)).toBe('富文字')
    expect(
      componentDisplayName({
        ...widget,
        type: 'shortcode',
        shortcode: { name: 'agenda', props: {} },
      }),
    ).toBe('sc:agenda')
  })

  it('infers a link name from child text that shares a visible device with the link', () => {
    const label: ComponentNode = { id: 'name', type: 'text', content: '報名' }
    const target: ComponentNode = {
      ...link,
      hiddenOn: ['desktop', 'tablet'],
      children: [label, { ...label, id: 'badge', hiddenOn: ['mobile'], content: '早鳥' }],
    }
    expect(componentDisplayName(target)).toBe('前往報名')
    expect(componentDisplayName({ ...target, hiddenOn: [] })).toBe('前往報名早鳥')
  })

  it('keeps plain text literal and stops before splitting an emoji sequence', () => {
    expect(componentDisplayName({ ...link, children: [], content: '  2 < 3\n&\t4 > 1  ' })).toBe(
      '2 < 3 & 4 > 1',
    )
    const text = '文'.repeat(63) + '👩🏽‍🎨'
    expect(componentDisplayName({ ...link, content: text, children: [] })).toBe(text)
    expect(componentDisplayName({ ...link, content: text })).toBe(text + '…')
  })

  it('keeps an unnamed layout independent of the text in its children', () => {
    const section = { id: 'root', type: 'section', children: [link] }
    expect(componentDisplayName(section)).toBe('區段')
    expect(componentDisplayName(section, { root: true })).toBe('頁面')
    expect(componentDisplayName({ ...section, attributes: { ID: 'agenda' } })).toBe('agenda')
  })

  it('names the generated picture and its mobile source in Layers', () => {
    const picture = {
      id: 'cover',
      type: 'section',
      tagName: 'picture',
      attributes: { 'data-mobile-picture': 'v1' },
    }
    expect(componentDisplayName(picture)).toBe('響應式圖片')
    expect(componentDisplayName({ ...picture, name: '工作坊主圖' })).toBe('工作坊主圖')
    expect(componentDisplayName({ ...picture, attributes: {} })).toBe('區段')
    expect(
      componentDisplayName({
        id: 'mobile',
        type: 'section',
        tagName: 'source',
        attributes: { 'data-mobile-image': 'v1' },
      }),
    ).toBe('手機圖源')
  })
})
