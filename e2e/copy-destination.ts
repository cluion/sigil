import type { SigilDoc } from '@cluion/sigil-core'

export const registrationCardPage: SigilDoc = {
  version: 1,
  meta: { title: '工作坊場次' },
  root: {
    id: 'workshops',
    type: 'section',
    name: '工作坊場次',
    style: { padding: '20px', color: '#18294e' },
    children: [
      {
        id: 'card',
        type: 'section',
        tagName: 'article',
        name: '報名卡',
        attributes: { id: 'workshop-card' },
        style: { padding: '16px', background: '#eef2ff' },
        responsiveStyles: { mobile: { padding: '12px' } },
        children: [
          {
            id: 'card-title',
            type: 'text',
            name: '報名標題',
            tagName: 'h2',
            content: '報名須知',
            attributes: { id: 'terms' },
            style: { margin: '0' },
          },
          {
            id: 'card-link',
            type: 'button',
            name: '須知連結',
            tagName: 'a',
            content: '閱讀本卡須知',
            attributes: { href: '#terms' },
          },
        ],
      },
      {
        id: 'destination',
        type: 'section',
        name: '晚場',
        attributes: { id: 'evening' },
        children: [
          {
            id: 'evening-title',
            type: 'text',
            tagName: 'h2',
            name: '晚場標題',
            content: '晚場工作坊',
          },
          {
            id: 'evening-note',
            type: 'text',
            tagName: 'p',
            name: '場次提醒',
            content: '請提早入場。',
          },
        ],
      },
    ],
  },
}
