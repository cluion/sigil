import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'

export const oldSchedule = 'old-schedule'
export const admission = '候補入場'
export const admissionEncoded = '#' + encodeURIComponent(admission)
export const scheduleLabel = '版畫示範時間表'
export const admissionLabel = '現場候補報到'

function text(id: string, content: string, tagName = 'p'): ComponentNode {
  return { id, type: 'text', tagName, content }
}

function link(id: string, content: string, href: string): ComponentNode {
  return {
    ...text(id, content, 'a'),
    attributes: { href, target: '_self', title: content },
    style: { display: 'inline-block', padding: '8px', color: '#294b91' },
  }
}

export const repairPage: SigilDoc = {
  version: 1,
  meta: { title: '週末版畫開放日' },
  root: {
    id: 'page',
    type: 'section',
    name: '開放日手冊',
    style: { padding: '20px', 'max-width': '64rem', margin: '0 auto', color: '#263a33' },
    children: [
      {
        id: 'welcome',
        type: 'section',
        name: '活動導覽',
        children: [
          text('title', '週末版畫開放日', 'h1'),
          text('intro', '先看印製場次，再查看現場候補與入場方式。'),
          link('time-text', '查看週末場次', '#' + oldSchedule),
          link('wait-text', '閱讀候補說明', admissionEncoded),
        ],
      },
      {
        id: 'workshop',
        type: 'section',
        name: '工作坊現場',
        children: [
          {
            id: 'time-picture',
            type: 'section',
            tagName: 'a',
            attributes: { href: '#' + oldSchedule, 'aria-label': '從版畫照片看示範場次' },
            children: [
              {
                id: 'photo',
                type: 'image',
                attributes: { src: '/workshop-printmaking.webp', alt: '長桌前的版畫示範' },
                style: { display: 'block', width: '100%', 'max-width': '640px', height: 'auto' },
              },
            ],
          },
          link('wait-again', '前往現場報到', '#' + admission),
          text('visit-title', '第一次來工作室', 'h2'),
          text('visit-location', '從中庭東側的玻璃門入場，沿著藍色海報走到印刷長桌。'),
          text('visit-note', '現場提供圍裙，請穿著方便清洗的衣物，並預留作品晾乾的時間。'),
          text('process-title', '體驗流程', 'h2'),
          text('inking-title', '一、調色與上墨', 'h3'),
          text('inking-body', '先在試印紙上比較墨色，再用滾筒將顏色均勻印上版面。'),
          text('registration-title', '二、對位與套印', 'h3'),
          text('registration-body', '示範員會協助固定紙張邊線。完成第一層後，依序印上第二層。'),
          text('drying-title', '三、晾乾與帶回', 'h3'),
          text('drying-body', '把作品和姓名卡放在晾乾架上，可先離開展場，稍後回來取件。'),
          {
            id: 'faq',
            type: 'section',
            tagName: 'details',
            name: '場次常見問題',
            children: [
              text('faq-title', '下一場版畫示範是什麼時候？', 'summary'),
              link('faq-time', '從常見問題查場次', '#' + oldSchedule),
            ],
          },
        ],
      },
      {
        id: 'schedule-section',
        type: 'section',
        name: scheduleLabel,
        attributes: { id: 'schedule', 'aria-label': scheduleLabel },
        children: [
          text('schedule-title', scheduleLabel, 'h2'),
          text('schedule-text', '上午 10:00 示範雙色套印，下午 14:00 自由印製。'),
        ],
      },
      {
        id: 'wait-area',
        type: 'section',
        name: '參觀須知',
        children: [
          text('wait-heading', admissionLabel, 'h2'),
          text('wait-body', '請到工作室入口登記，工作人員將依序帶位。'),
          link('unchanged', '最新場次表', '#schedule'),
          link('other-page', '另一場活動', '/archive#' + oldSchedule),
        ],
      },
    ],
  },
}
