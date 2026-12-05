import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'

export const handoutTitle = '週末木刻版畫課'
export const sessionTitle = '手刷上墨示範'

const text = (id: string, tagName: string, content: string): ComponentNode => ({
  id,
  type: 'text',
  tagName,
  content,
})

export const headingPage: SigilDoc = {
  version: 1,
  meta: { title: handoutTitle },
  root: {
    id: 'handout',
    type: 'section',
    tagName: 'main',
    name: '工作坊講義',
    style: {
      padding: '24px',
      'max-width': '840px',
      margin: '0 auto',
      'font-family': 'sans-serif',
      color: '#292d25',
      background: '#fbf8ed',
    },
    children: [
      {
        id: 'masthead',
        type: 'section',
        tagName: 'header',
        attributes: { id: 'class-intro' },
        children: [
          { ...text('course-title', 'h1', handoutTitle), attributes: { id: 'page-title' } },
          text('date', 'p', '週六 10:00–16:00 · 一樓印刷工房'),
          { ...text('jump', 'a', '跳到手刷示範'), attributes: { href: '#inking' } },
        ],
      },
      {
        id: 'programme',
        type: 'section',
        tagName: 'section',
        name: '課堂流程',
        children: [
          {
            ...text('wide-session-title', 'h2', '現場示範'),
            hiddenOn: ['mobile'],
            attributes: { id: 'programme-heading' },
          },
          {
            ...text('inking-title', 'h3', '手刷上墨'),
            name: '手刷上墨標題',
            attributes: { id: 'inking', 'data-session': 'inking' },
            className: 'session-title',
            style: { color: '#3d5534' },
            responsiveStyles: { mobile: { 'font-size': '24px' } },
            children: [text('inking-emphasis', 'em', '示範')],
          },
          text('step-one', 'p', '用軟布取少量油墨，從版面中心向四角推開，再用試紙檢查濃淡。'),
          {
            id: 'photo',
            type: 'image',
            attributes: { src: '/workshop-printmaking.webp', alt: '用滾筒在木刻版上均勻上墨' },
            style: { width: '100%', 'max-width': '560px', height: 'auto' },
          },
          { ...text('materials', 'h2', '材料與工具'), attributes: { id: 'materials' } },
          text('supplies', 'p', '工房提供木版、顏料、滾筒、試印紙與圍裙。'),
        ],
      },
    ],
  },
}
