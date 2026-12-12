import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'

export const posterDescription = '查看版畫工作坊的報名資訊'
export const archiveDescription = '上次工作坊留下的版畫成品'

export function imagesForReview(src: string): SigilDoc {
  function image(id: string, alt?: string): ComponentNode {
    return {
      id,
      type: 'image',
      name: '版畫照片',
      attributes: { id, src, ...(alt === undefined ? {} : { alt }) },
      style: { width: '140px', height: '90px', 'object-fit': 'cover' },
    }
  }
  return {
    version: 1,
    meta: { title: '圖片說明校對' },
    root: {
      id: 'workshop',
      type: 'section',
      tagName: 'main',
      name: '版畫工作坊',
      children: [
        {
          id: 'tickets',
          type: 'section',
          tagName: 'a',
          name: '活動報名連結',
          attributes: { href: '#details' },
          children: [image('poster', '')],
        },
        {
          id: 'details',
          type: 'text',
          tagName: 'h2',
          name: '報名資訊',
          content: '工作坊報名資訊',
          attributes: { id: 'details' },
        },
        {
          id: 'footer',
          type: 'section',
          tagName: 'footer',
          name: '頁尾裝飾',
          children: [image('footer-photo')],
        },
        {
          id: 'archive',
          type: 'section',
          tagName: 'aside',
          name: '典藏紀錄',
          locked: true,
          children: [image('archive-photo', archiveDescription)],
        },
      ],
    },
  }
}
