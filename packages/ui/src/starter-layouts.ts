import { createId, type ComponentNode, type Style } from '@cluion/sigil-core'

type Copy = (zh: string, en: string) => string

function text(
  tagName: 'h1' | 'h2' | 'h3' | 'p',
  content: string,
  style: Style = {},
): ComponentNode {
  return { id: createId(), type: 'text', tagName, content, style: { margin: '0', ...style } }
}

function section(name: string, children: ComponentNode[], style: Style): ComponentNode {
  return { id: createId(), type: 'section', tagName: 'section', name, children, style }
}

const spacing = { display: 'grid', gap: '1rem', padding: 'clamp(1.25rem, 6vw, 4.5rem)' }
const editorial = { 'font-family': 'Georgia, serif', 'font-weight': '600' }
const headline = { 'font-size': 'clamp(2rem, 6vw, 4.5rem)', 'line-height': '1.06' }
const lead = {
  'font-size': 'clamp(1rem, 2vw, 1.25rem)',
  'max-width': '38rem',
  'line-height': '1.6',
}

const threeColumns = { 'grid-template-columns': 'repeat(3, minmax(0, 1fr))' }
const columns = {
  tablet: { 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' },
  mobile: { 'grid-template-columns': 'minmax(0, 1fr)' },
}

function eventPage(t: Copy): ComponentNode[] {
  const info = [
    [t('時間', 'When'), t('星期六 14:00–16:00', 'Saturday, 2–4 pm')],
    [t('地點', 'Where'), t('社區創作教室', 'Community studio')],
    [t('對象', 'Who can join'), t('歡迎初學者', 'Beginners welcome')],
  ] as const
  return [
    section(
      t('活動開場', 'Event introduction'),
      [
        text('h1', t('週末手作工作坊', 'Weekend craft workshop'), { ...editorial, ...headline }),
        text(
          'p',
          t(
            '認識版畫工具，親手印出一張帶得走的作品。',
            'Learn the printmaking tools and make a print to take home.',
          ),
          lead,
        ),
      ],
      { ...spacing, 'background-color': '#6d253c', color: '#fff6f0' },
    ),
    {
      ...section(
        t('活動資訊', 'Event details'),
        info.map(([label, value]) =>
          section(label, [text('h2', label, { 'font-size': '1rem' }), text('p', value)], {
            display: 'grid',
            gap: '0.25rem',
          }),
        ),
        { ...spacing, ...threeColumns, 'background-color': '#fff0e4', color: '#421826' },
      ),
      responsiveStyles: columns,
    },
    section(
      t('活動流程', 'Schedule'),
      [
        text('h2', t('活動流程', 'Schedule'), { ...editorial, 'font-size': '2rem' }),
        text('p', t('14:00 認識材料與工具', '2:00 pm · Materials and tools')),
        text('p', t('14:30 印製與作品分享', '2:30 pm · Printing and sharing your work')),
      ],
      { ...spacing, 'background-color': '#fffbf7', color: '#421826' },
    ),
  ]
}

function portfolio(t: Copy): ComponentNode[] {
  const projects = [
    [
      t('展覽識別', 'Exhibition identity'),
      t(
        '從展名到導視，建立一致的參觀體驗。',
        'A visual system from exhibition title to wayfinding.',
      ),
    ],
    [
      t('編輯設計', 'Editorial design'),
      t(
        '整理訪談素材，讓讀者沿著故事翻閱。',
        'Interviews arranged into a story readers can follow.',
      ),
    ],
    [
      t('網站設計', 'Web design'),
      t('用清楚的頁面結構呈現作品與背景。', 'A clear page structure for the work and its context.'),
    ],
  ] as const
  return [
    section(
      t('作品集開場', 'Portfolio introduction'),
      [
        text('h1', t('設計作品集', 'Design portfolio'), headline),
        text(
          'p',
          t(
            '我透過版面、字體和視覺系統，讓複雜的資訊更容易閱讀。',
            'I use layout, type and visual systems to make complex information easier to read.',
          ),
          lead,
        ),
      ],
      { ...spacing, 'background-color': '#142943', color: '#f4f8ff' },
    ),
    section(
      t('精選作品', 'Selected work'),
      [
        text('h2', t('精選作品', 'Selected work'), { 'font-size': '2rem' }),
        {
          ...section(
            t('作品卡片', 'Project cards'),
            projects.map(([title, detail]) =>
              section(title, [text('h3', title, { 'font-size': '1.125rem' }), text('p', detail)], {
                display: 'grid',
                gap: '0.75rem',
                padding: '1.25rem',
                'background-color': '#fff',
                border: '1px solid #cad8e7',
                'border-radius': '0.75rem',
              }),
            ),
            { display: 'grid', ...threeColumns, gap: '1rem' },
          ),
          responsiveStyles: columns,
        },
      ],
      { ...spacing, 'background-color': '#eff5fb', color: '#172f49' },
    ),
    section(
      t('關於我', 'About me'),
      [
        text('h2', t('關於我', 'About me')),
        text(
          'p',
          t(
            '以研究釐清問題，再透過原型和測試修正設計。',
            'I clarify the problem through research, then refine the design through prototypes and testing.',
          ),
          lead,
        ),
      ],
      { ...spacing, 'background-color': '#fff', color: '#172f49' },
    ),
  ]
}

function article(t: Copy): ComponentNode[] {
  const surface = { ...spacing, 'background-color': '#f8f5ed', color: '#283329' }
  return [
    section(
      t('文章開場', 'Article introduction'),
      [
        text('h1', t('沿著河岸散步', 'A walk along the river'), {
          ...editorial,
          ...headline,
          'max-width': '42rem',
        }),
        text(
          'p',
          t(
            '從舊橋到堤頂步道，用一個下午認識城市的水岸。',
            'Spend an afternoon getting to know the waterfront, from the old bridge to the levee path.',
          ),
          lead,
        ),
      ],
      { ...surface, 'border-bottom': '1px solid #c8cec0' },
    ),
    section(
      t('文章內文', 'Article body'),
      [
        text('h2', t('從舊橋出發', 'Start at the old bridge'), {
          ...editorial,
          'font-size': '1.75rem',
        }),
        text(
          'p',
          t(
            '在橋頭停一下，先辨認河流的方向和兩岸的步道，再選一條路往下走。',
            'Pause at the bridge to get your bearings, then choose a path along either bank.',
          ),
          lead,
        ),
        text('h2', t('走上堤頂', 'Follow the levee'), {
          ...editorial,
          'font-size': '1.75rem',
          'margin-top': '1rem',
        }),
        text(
          'p',
          t(
            '堤頂視野開闊，能看見剛才走過的路。傍晚再沿著河岸折返。',
            'From the levee you can see the route you just walked. Follow the river back as the light fades.',
          ),
          lead,
        ),
      ],
      surface,
    ),
  ]
}

export const starterLayouts = [
  { label: ['活動頁', 'Event page'], create: eventPage },
  { label: ['作品集', 'Portfolio'], create: portfolio },
  { label: ['文章', 'Article'], create: article },
] as const
