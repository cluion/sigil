import { describe, it, expect } from 'vitest'
import {
  DATA_TABLE_READER_CSS,
  INTERACTION_FEEDBACK_CSS,
  toHTML,
  toHTMLParts,
} from '../src/index.js'
import type { SigilDoc, ComponentNode, RichTextResolver, ShortcodeResolver } from '../src/index.js'

const richTextResolver: RichTextResolver = {
  supports: (node) => node.type === 'rich-text',
  read: (node) => node.content ?? '',
}

describe('toHTML — 基本節點', () => {
  it('section + text 子節點', () => {
    const doc: SigilDoc = {
      version: 1,
      root: { id: 'r', type: 'section', children: [{ id: 't', type: 'text', content: 'Hi' }] },
    }
    expect(toHTML(doc)).toBe('<section><span>Hi</span></section>')
  })

  it('type 推導 tagName(image→img)', () => {
    const doc: SigilDoc = {
      version: 1,
      root: { id: 'r', type: 'image', attributes: { src: 'x.png', alt: 'x' } },
    }
    expect(toHTML(doc)).toBe('<img src="x.png" alt="x">')
  })

  it('未知 type fallback div', () => {
    const doc: SigilDoc = { version: 1, root: { id: 'r', type: 'unknown-type' } }
    expect(toHTML(doc)).toBe('<div></div>')
  })
})

describe('scrollable native tables', () => {
  const table = (id: string): ComponentNode => ({
    id,
    type: 'section',
    tagName: 'table',
    children: [{ id: id + '-caption', type: 'text', tagName: 'caption', content: 'Schedule' }],
  })
  const ordinary: ComponentNode = {
    id: 'ordinary',
    type: 'section',
    tagName: 'div',
    children: [table('table-1')],
  }
  const marked: ComponentNode = {
    ...ordinary,
    id: 'marked',
    attributes: { 'data-table-block': 'v1' },
    children: [table('table-2')],
  }
  it.each(['static', 'hydrated'] as const)(
    'keeps a single reader stylesheet outside the %s table markup',
    (mode) => {
      const doc: SigilDoc = {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            ordinary,
            marked,
            { ...marked, id: 'also-marked', children: [table('table-3')] },
          ],
        },
      }
      const { styles, html } = toHTMLParts(doc, { mode })
      expect(styles).toBe('<style data-sigil-data-table>' + DATA_TABLE_READER_CSS + '</style>')
      expect(html.match(/<caption>Schedule<\/caption>/g)).toHaveLength(3)
      expect(toHTML(doc, { mode })).toBe(styles + html)
    },
  )
  it('does not emit the layout for an ordinary table or a marker without a direct table', () => {
    const doc: SigilDoc = { version: 1, root: { ...marked, children: [ordinary] } }
    expect(toHTMLParts(doc).styles).toBe('')
    expect(toHTML({ ...doc, root: ordinary })).toBe(
      '<div><table><caption>Schedule</caption></table></div>',
    )
  })
})

describe('interaction feedback', () => {
  it.each(['static', 'hydrated'] as const)(
    'exports one reader stylesheet and omits editor state in %s markup',
    (mode) => {
      const root: ComponentNode = {
        id: 'root',
        type: 'section',
        children: [
          {
            id: 'action',
            type: 'button',
            attributes: {
              'data-interaction-feedback': 'lift',
              'data-sigil-interaction-preview': 'pressed',
            },
            content: 'Reserve',
          },
          {
            id: 'link',
            type: 'text',
            tagName: 'a',
            attributes: { href: '#schedule', 'data-interaction-feedback': 'underline' },
            content: 'Schedule',
          },
        ],
      }
      const parts = toHTMLParts({ version: 1, root }, { mode })
      expect(parts.styles).toBe(
        '<style data-sigil-interaction-feedback>' + INTERACTION_FEEDBACK_CSS + '</style>',
      )
      expect(parts.html).toContain('<button data-interaction-feedback="lift">Reserve</button>')
      expect(parts.html).toContain('href="#schedule" data-interaction-feedback="underline"')
      expect(toHTML({ version: 1, root }, { mode })).not.toContain('data-sigil-interaction-preview')
    },
  )

  it('does not emit interaction CSS when the preset is absent or unrecognized', () => {
    const root: ComponentNode = {
      id: 'action',
      type: 'button',
      attributes: { 'data-interaction-feedback': 'unknown' },
    }
    expect(toHTMLParts({ version: 1, root }).styles).toBe('')
  })
})

describe('toHTML — escape 動態值', () => {
  it('content 含 <script> 被 escape', () => {
    const doc: SigilDoc = {
      version: 1,
      root: { id: 'r', type: 'text', content: '<script>alert(1)</script>' },
    }
    expect(toHTML(doc)).toBe('<span>&lt;script&gt;alert(1)&lt;/script&gt;</span>')
  })

  it('attribute 值含 " 被 escape', () => {
    const doc: SigilDoc = {
      version: 1,
      root: { id: 'r', type: 'image', attributes: { alt: 'a "b" c' } },
    }
    expect(toHTML(doc)).toBe('<img alt="a &quot;b&quot; c">')
  })

  it('style 與 className 序列化', () => {
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'r',
        type: 'section',
        className: 'box',
        style: { color: 'red', 'padding-top': '4px' },
      },
    }
    expect(toHTML(doc)).toBe('<section class="box" style="color:red;padding-top:4px"></section>')
  })

  it('style property name 不可跳出 attribute', () => {
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'r',
        type: 'section',
        style: {
          color: 'red',
          'color" onmouseover="alert(1)': 'blue',
        },
      },
    }
    expect(toHTML(doc)).toBe('<section style="color:red"></section>')
  })
})

describe('toHTML — rich text', () => {
  const doc: SigilDoc = {
    version: 1,
    root: {
      id: 'rich',
      type: 'rich-text',
      content: '<strong>安全</strong><script>alert(1)</script>',
    },
  }

  it('sanitize 後輸出 markup，static／hydrated 行為一致', () => {
    const sanitize = (input: string): string => input.replace(/<script[\s\S]*?<\/script>/gi, '')
    const options = { richTextResolver, sanitize }

    expect(toHTML(doc, options)).toBe('<div><strong>安全</strong></div>')
    expect(toHTML(doc, { ...options, mode: 'hydrated' })).toBe('<div><strong>安全</strong></div>')
  })

  it('沒有 sanitize 時 escape markup', () => {
    expect(toHTML(doc, { richTextResolver })).toBe(
      '<div>&lt;strong&gt;安全&lt;/strong&gt;&lt;script&gt;alert(1)&lt;/script&gt;</div>',
    )
  })

  it('未命中 resolver 的節點不交給 sanitize', () => {
    let sanitized = false
    const plain: SigilDoc = {
      version: 1,
      root: { id: 'plain', type: 'text', content: '<strong>純文字</strong>' },
    }
    const html = toHTML(plain, {
      richTextResolver,
      sanitize: (input) => {
        sanitized = true
        return input
      },
    })

    expect(sanitized).toBe(false)
    expect(html).toBe('<span>&lt;strong&gt;純文字&lt;/strong&gt;</span>')
  })
})

describe('toHTML — void elements', () => {
  it('img 無閉合、不含 children', () => {
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'r',
        type: 'image',
        attributes: { src: 'x' },
        children: [{ id: 'c', type: 'text', content: 'nope' }],
      },
    }
    expect(toHTML(doc)).toBe('<img src="x">')
  })
})

describe('toHTML — 剝除編輯器屬性', () => {
  it('略過 data-sigil-id / data-shortcode', () => {
    const doc: SigilDoc = {
      version: 1,
      root: { id: 'r', type: 'section', attributes: { 'data-sigil-id': 'r', id: 'keep' } },
    }
    expect(toHTML(doc)).toBe('<section id="keep"></section>')
  })
})

describe('toHTML — shortcode', () => {
  const mkResolver = (fn: (node: ComponentNode) => string | null): ShortcodeResolver => ({
    resolve: () => null,
    renderStatic: fn,
  })

  it('有 renderStatic → 用其結果;children 忽略', () => {
    const resolver = mkResolver((n) => `<div data-x="${n.shortcode!.name}">static</div>`)
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'r',
        type: 'shortcode',
        shortcode: { name: 'counter', props: { step: 2 } },
        children: [{ id: 'c', type: 'text', content: 'ignored' }],
      },
    }
    expect(toHTML(doc, { shortcodeResolver: resolver })).toBe('<div data-x="counter">static</div>')
  })

  it('無 resolver → 空字串', () => {
    const doc: SigilDoc = {
      version: 1,
      root: { id: 'r', type: 'shortcode', shortcode: { name: 'counter', props: {} } },
    }
    expect(toHTML(doc)).toBe('')
  })

  it('renderStatic 回 null → 空字串', () => {
    const resolver = mkResolver(() => null)
    const doc: SigilDoc = {
      version: 1,
      root: { id: 'r', type: 'shortcode', shortcode: { name: 'x', props: {} } },
    }
    expect(toHTML(doc, { shortcodeResolver: resolver })).toBe('')
  })
})

describe('toHTML — shortcode slot', () => {
  const mkResolver = (fn: (n: ComponentNode) => string | null): ShortcodeResolver => ({
    resolve: () => null,
    renderStatic: fn,
  })

  it('shortcode children 填 <slot>', () => {
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'r',
        type: 'shortcode',
        shortcode: { name: 'card', props: {} },
        children: [{ id: 'c', type: 'text', content: 'Hi' }],
      },
    }
    expect(toHTML(doc, { shortcodeResolver: mkResolver(() => '<div><slot>fb</slot></div>') })).toBe(
      '<div><span>Hi</span></div>',
    )
  })

  it('無 children → fallback 保留', () => {
    const doc: SigilDoc = {
      version: 1,
      root: { id: 'r', type: 'shortcode', shortcode: { name: 'card', props: {} } },
    }
    expect(toHTML(doc, { shortcodeResolver: mkResolver(() => '<div><slot>fb</slot></div>') })).toBe(
      '<div><slot>fb</slot></div>',
    )
  })

  it('render 無 <slot> → 不 replace(children 忽略)', () => {
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'r',
        type: 'shortcode',
        shortcode: { name: 'x', props: {} },
        children: [{ id: 'c', type: 'text', content: 'Hi' }],
      },
    }
    expect(toHTML(doc, { shortcodeResolver: mkResolver(() => '<div>noslot</div>') })).toBe(
      '<div>noslot</div>',
    )
  })
})

describe('toHTML — hydrated', () => {
  const resolver: ShortcodeResolver = {
    resolve: () => null,
    renderStatic: () => '<b>hi</b>',
  }

  it('shortcode 包 host 標記(data-shortcode/data-props)', () => {
    const doc: SigilDoc = {
      version: 1,
      root: { id: 's', type: 'shortcode', shortcode: { name: 'card', props: { a: 1 } } },
    }
    expect(toHTML(doc, { shortcodeResolver: resolver, mode: 'hydrated' })).toBe(
      '<div data-sigil-id="s" data-shortcode="card" data-props="{&quot;a&quot;:1}"><b>hi</b></div>',
    )
  })

  it('static 模式不加 host(現有行為)', () => {
    const doc: SigilDoc = {
      version: 1,
      root: { id: 's', type: 'shortcode', shortcode: { name: 'card', props: { a: 1 } } },
    }
    expect(toHTML(doc, { shortcodeResolver: resolver })).toBe('<b>hi</b>')
  })
})

describe('toHTML — responsive styles', () => {
  it('輸出 scoped tablet／mobile media queries，且 mobile 規則排在後面', () => {
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'r',
        type: 'section',
        style: { color: 'red' },
        responsiveStyles: {
          tablet: { color: 'blue', padding: '8px' },
          mobile: { color: 'green' },
        },
      },
    }
    const html = toHTML(doc)
    const key = html.match(/<section data-sigil-r="([^"]+)"/)?.[1]
    expect(html).toBe(
      '<style data-sigil-responsive>' +
        `[data-sigil-r="${key}"]{color:red}` +
        `@media (max-width:768px){[data-sigil-r="${key}"]{color:blue;padding:8px}}` +
        `@media (max-width:480px){[data-sigil-r="${key}"]{color:green}}` +
        `</style><section data-sigil-r="${key}"></section>`,
    )
  })

  it('只標記有 responsive 規則的節點，相同樣式輸出穩定的 key', () => {
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'r',
        type: 'section',
        children: [
          { id: 'plain', type: 'text', content: 'plain' },
          {
            id: 'responsive',
            type: 'text',
            content: 'small',
            responsiveStyles: { mobile: { 'font-size': '12px' } },
          },
        ],
      },
    }
    const html = toHTML(doc)
    const key = html.match(/<span data-sigil-r="([^"]+)"/)?.[1]
    expect(toHTML(doc)).toBe(html)
    expect(html).toContain(`@media (max-width:480px){[data-sigil-r="${key}"]{font-size:12px}}`)
    expect(html).toContain('<span>plain</span>')
    expect(html).toContain(`<span data-sigil-r="${key}">small</span>`)
  })

  it('static shortcode 有樣式時建立 host，hydrated host 保留 presentation', () => {
    const resolver: ShortcodeResolver = {
      resolve: () => null,
      renderStatic: () => '<b>card</b>',
    }
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 's',
        type: 'shortcode',
        className: 'card-host',
        style: { color: 'red' },
        responsiveStyles: { tablet: { color: 'blue' } },
        shortcode: { name: 'card', props: {} },
      },
    }
    const staticHtml = toHTML(doc, { shortcodeResolver: resolver })
    const key = staticHtml.match(/<div data-sigil-r="([^"]+)"/)?.[1]
    expect(staticHtml).toContain(`[data-sigil-r="${key}"]{color:red}`)
    expect(staticHtml).toContain(`<div data-sigil-r="${key}" class="card-host"><b>card</b></div>`)
    const hydratedHtml = toHTML(doc, { shortcodeResolver: resolver, mode: 'hydrated' })
    expect(hydratedHtml).toContain(`[data-sigil-r="${key}"]{color:red}`)
    expect(hydratedHtml).toContain(`data-props="{}" data-sigil-r="${key}" class="card-host">`)
  })

  it('responsive CSS value 不可跳出 style/rule', () => {
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'r',
        type: 'section',
        responsiveStyles: {
          tablet: {
            color: 'red}</style><script>alert(1)</script>',
            'bad;property': 'ignored',
          },
        },
      },
    }
    const html = toHTML(doc)
    expect(html).not.toContain('</style><script>')
    expect(html).not.toContain('bad;property')
    expect(html).toContain('color:red\\7d \\3c /style\\3e ')
  })
})

describe('toHTML — document stylesheets', () => {
  const root: ComponentNode = { id: 'cover', type: 'image', className: 'cover' }
  const responsiveRoot = { ...root, responsiveStyles: { mobile: { 'object-fit': 'contain' } } }

  it.each(['static', 'hydrated'] as const)(
    'keeps independent sheets in document order for %s HTML',
    (mode) => {
      const doc: SigilDoc = {
        version: 1,
        root,
        stylesheets: [
          { id: 'base', rules: '.cover { object-fit: fill }' },
          { id: 'empty', rules: ' \n' },
          { id: 'event "cover"', rules: '.cover { object-fit: cover }' },
        ],
      }
      const { styles, html } = toHTMLParts(doc, { mode })
      expect(html).toBe('<img class="cover">')
      expect(styles).toBe(
        '<style data-sigil-document-style="base">.cover { object-fit: fill }</style>' +
          '<style data-sigil-document-style="event &quot;cover&quot;">.cover { object-fit: cover }</style>',
      )
      expect(toHTML(doc, { mode })).toBe(styles + html)
      expect(toHTMLParts({ version: 1, root })).toEqual({ styles: '', html })
    },
  )

  it('retains literal text inside a CSS string and the less-than operator in a media query', () => {
    const rules = '@media (width < 600px) { .caption::after { content: "HTML </StYlE> tag" } }'
    const { styles } = toHTMLParts({ version: 1, root, stylesheets: [{ id: 'captions', rules }] })
    expect(styles).toContain('@media (width < 600px)')
    expect(styles).toContain(String.raw`content: "HTML <\/StYlE> tag"`)
    expect(styles.match(/<\/style>/gi)).toHaveLength(1)
  })

  it('keeps top-level CSS import conditions, layer order and namespaces in a responsive export', () => {
    const rules = [
      '@layer reset, theme;',
      '@import "base;wide.css" layer(reset) supports(display: grid) screen;',
      '@import url("narrow.css") print;',
      '@import "alt.css" layer;',
      '@namespace svg url(http://www.w3.org/2000/svg);',
      '@layer theme { svg|rect { fill: blue } }',
      '@media (width < 500px) { .cover { height: 50px } }',
    ].join('\n')
    const { styles } = toHTMLParts({
      version: 1,
      root: responsiveRoot,
      stylesheets: [{ id: 'theme', rules }],
    })
    expect(styles).toContain('@layer sigil-document.reset,sigil-document.theme;')
    expect(styles).toContain(
      '@import "base;wide.css" layer(sigil-document.reset) supports(display: grid) screen;',
    )
    expect(styles).toContain('@import url("narrow.css") layer(sigil-document) print;')
    expect(styles).toMatch(/@import "alt\.css" layer\(sigil-document\.sigil-import-0-\d+\) ;/)
    expect(styles).toContain(
      '@namespace svg url(http://www.w3.org/2000/svg);@layer sigil-document{',
    )
    expect(styles).toContain('@layer theme { svg|rect { fill: blue } }')
  })

  it('outputs only the effective declarations for each range when document selectors also apply', () => {
    const { styles } = toHTMLParts({
      version: 1,
      root: {
        ...responsiveRoot,
        style: { color: 'red !important' },
        responsiveStyles: {
          mobile: { color: 'blue', 'object-fit': 'contain' },
        },
      },
      stylesheets: [
        { id: 'theme', rules: '#agenda img.cover { color: green !important; object-fit: cover }' },
      ],
    })
    expect(styles).toMatch(
      /@media \(width > 768px\)\{\[data-sigil-r="\w+"\]\{color:red !important\}\}/,
    )
    expect(styles).toMatch(
      /@media \(width <= 480px\)\{\[data-sigil-r="\w+"\]\{color:blue;object-fit:contain\}\}/,
    )
    expect(styles.indexOf('@layer sigil-component-important')).toBeLessThan(
      styles.indexOf('@layer sigil-document{'),
    )
  })
})
