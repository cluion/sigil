import { describe, expect, it, vi } from 'vitest'
import type { ComponentNode } from '@cluion/sigil-core'
import {
  createLayerSectionMatcher,
  indexLayerSections,
  layerSectionTitles,
} from '../src/layer-section.js'

const heading = (id: string, level: number, content: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'h' + level,
  content,
})
const button = (id: string): ComponentNode => ({ id, type: 'button', content: '報名' })
const section = (id: string, ...children: ComponentNode[]): ComponentNode => ({
  id,
  type: 'section',
  children,
})

describe('layer section context', () => {
  it('keeps section titles and inline heading text that can appear on at least one common device', () => {
    const branch = section(
      'mobile',
      {
        ...heading('title', 2, '活動'),
        children: [{ id: 'hidden', type: 'text', content: '桌面', hiddenOn: ['mobile'] }],
      },
      {
        ...heading('never-shown', 3, '報名'),
        style: { display: 'none' },
        responsiveStyles: { tablet: { display: 'grid' }, mobile: { display: 'none' } },
      },
      button('end'),
    )
    branch.hiddenOn = ['tablet', 'desktop']
    const { sections, headingTitles } = indexLayerSections(section('root', branch))
    expect([...headingTitles]).toEqual([['title', '活動']])
    expect(layerSectionTitles(sections.get('end'))).toEqual(['活動'])
  })
  it('uses heading order and rank while keeping each nested card under its enclosing section', () => {
    const { sections } = indexLayerSections(
      section(
        'root',
        button('intro'),
        heading('page', 1, '版畫課'),
        heading('morning', 2, '上午'),
        section(
          'card',
          heading('practice', 2, '實作'),
          heading('details', 3, '工具'),
          button('tools'),
          heading('other', 2, '練習'),
          button('exercise'),
        ),
        button('book-am'),
        heading('afternoon', 2, '下午'),
        button('book-pm'),
        heading('end', 1, '結語'),
        button('done'),
      ),
    )
    const titles = (id: string) => layerSectionTitles(sections.get(id))
    expect(titles('intro')).toEqual([])
    expect(titles('afternoon')).toEqual(['版畫課'])
    expect(titles('tools')).toEqual(['版畫課', '上午', '實作', '工具'])
    expect(titles('exercise')).toEqual(['版畫課', '上午', '練習'])
    expect(titles('book-am')).toEqual(['版畫課', '上午'])
    expect(titles('book-pm')).toEqual(['版畫課', '下午'])
    expect(titles('done')).toEqual(['結語'])
  })

  it('reads authored heading contents before accessibility and layer labels, including line breaks and image alt', () => {
    const { sections, headingTitles } = indexLayerSections(
      section(
        'root',
        {
          ...heading('a', 2, '  上午'),
          name: '圖層名稱',
          attributes: { 'aria-label': '其他標籤' },
          children: [
            { id: 'am', type: 'text', tagName: 'strong', content: '梯次' },
            { id: 'break', type: 'text', tagName: 'br' },
            { id: 'icon', type: 'image', attributes: { ALT: '木刻' } },
            {
              id: 'secret',
              type: 'text',
              content: '機密',
              attributes: { 'ArIa-Hidden': ' TRUE ' },
            },
          ],
        },
        button('one'),
        { ...heading('b', 2, ''), name: '舊名稱', attributes: { 'ARIA-LABEL': '下午梯次' } },
        button('two'),
        { ...heading('c', 2, '   '), name: ' 晚間梯次 ' },
        button('three'),
      ),
    )
    expect(headingTitles.get('a')).toBe('上午梯次 木刻')
    expect(headingTitles.has('am')).toBe(false)
    expect(layerSectionTitles(sections.get('one'))).toEqual(['上午梯次 木刻'])
    expect(layerSectionTitles(sections.get('two'))).toEqual(['下午梯次'])
    expect(layerSectionTitles(sections.get('three'))).toEqual(['晚間梯次'])
  })

  it('keeps hidden and managed content out of section names while their layers retain the public context', () => {
    const blocked = (id: string) =>
      section(id, heading(id + '-heading', 2, '私密'), button(id + '-button'))
    const { sections, headingTitles } = indexLayerSections(
      section(
        'root',
        heading('morning', 2, '上午'),
        { ...blocked('hidden'), hidden: true },
        { ...blocked('html'), attributes: { HIDDEN: '' } },
        { ...blocked('css'), style: { display: 'NONE !important' } },
        { ...blocked('widget'), type: 'host-opaque' },
        { ...blocked('code'), shortcode: { name: 'Signup', props: {} } },
        button('outside'),
      ),
      { supports: (n) => n.type === 'host-opaque' },
    )
    expect([...headingTitles.keys()]).toEqual(['morning'])
    for (const key of [
      'hidden-button',
      'html-button',
      'css-button',
      'widget-button',
      'code-button',
      'outside',
    ]) {
      expect(layerSectionTitles(sections.get(key))).toEqual(['上午'])
    }
  })

  it('keeps headings available on another authored breakpoint and clears a previous name at an untitled peer', () => {
    const { sections } = indexLayerSections(
      section(
        'root',
        heading('page', 1, '活動'),
        {
          ...heading('small', 2, '窄版說明'),
          style: { display: 'none' },
          responsiveStyles: { mobile: { display: 'block' } },
        },
        button('mobile'),
        heading('empty', 2, '  '),
        button('after'),
      ),
    )
    expect(layerSectionTitles(sections.get('mobile'))).toEqual(['活動', '窄版說明'])
    expect(layerSectionTitles(sections.get('after'))).toEqual(['活動'])
  })

  it('supports generic ARIA headings with a positive level while preserving native roles', () => {
    const aria = (id: string, rank?: string): ComponentNode => ({
      id,
      type: 'text',
      tagName: 'div',
      content: id,
      attributes: rank ? { ROLE: 'heading', 'ARIA-LEVEL': rank } : { ROLE: 'heading' },
    })
    const { sections } = indexLayerSections(
      section(
        'root',
        heading('page', 1, '活動'),
        aria('main'),
        aria('deep', '9'),
        button('nested'),
        aria('invalid', '1e2'),
        { ...button('native'), attributes: { role: 'heading' } },
        button('end'),
      ),
    )
    expect(layerSectionTitles(sections.get('nested'))).toEqual(['活動', 'main', 'deep'])
    expect(layerSectionTitles(sections.get('end'))).toEqual(['活動', 'invalid'])
  })

  it('shares deep ARIA section paths and memoizes normalized titles across repeated searches for different terms', () => {
    const children: ComponentNode[] = []
    for (let rank = 1; rank <= 4000; rank++) {
      children.push({
        id: 'h' + rank,
        type: 'text',
        tagName: 'div',
        attributes: { role: 'heading', 'aria-level': String(rank) },
        content: rank === 1 ? 'ＡＭ' : '同名章節',
      })
    }
    children.push(button('last'), button('same-section'))
    const { sections } = indexLayerSections(section('root', ...children))
    const last = sections.get('last')!
    expect(last).toBe(sections.get('same-section'))
    expect(last.parent).toBe(sections.get('h4000'))
    const normalize = vi.fn((s: string) => s.normalize('NFKC').toLowerCase())
    const matches = createLayerSectionMatcher(normalize)
    expect(matches(last, 'am')).toBe(true)
    expect(matches(last, 'pm')).toBe(false)
    expect(matches(last.parent, 'am')).toBe(true)
    expect(matches(last.parent, 'pm')).toBe(false)
    expect(normalize).toHaveBeenCalledTimes(2)
  })
})
