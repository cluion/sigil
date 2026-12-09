import { describe, it, expect } from 'vitest'
import {
  blockShortcode,
  blockSection,
  blockText,
  blockHeading,
  blockList,
  blockCallout,
  calloutBlockDef,
  blockDataTable,
  blockNavigation,
  navigationBlockDef,
  blockDropdownField,
  dropdownFieldBlockDef,
  blockRegistrationForm,
  registrationFormBlockDef,
  blockTextField,
  blockNumberField,
  blockDateField,
  numberFieldBlockDef,
  dateFieldBlockDef,
  blockCheckboxField,
  checkboxFieldBlockDef,
  blockRadioGroup,
  radioGroupBlockDef,
  multilineFieldBlockDef,
  textFieldBlockDef,
  blockEventAgenda,
  blockEventAgendaItem,
  eventAgendaBlockDef,
  blockHighlights,
  blockHighlightCard,
  highlightsBlockDef,
  blockContactDetail,
  blockContactInfo,
  contactInfoBlockDef,
  blockQuotation,
  quotationBlockDef,
  defineBlock,
  normalizeBlocks,
  basicBlockDefs,
  basicBlocks,
  templateToBlockDef,
  blockHero,
  blockPricing,
  blockFAQ,
  blockAccordionFAQ,
  blockFAQItem,
  heroBlockDef,
  pricingBlockDef,
  faqBlockDef,
  accordionFAQBlockDef,
  marketingBlockDefs,
} from '../src/index.js'
import { toHTML, type ComponentNode, type TemplateDef } from '@cluion/sigil-core'

describe('blocks', () => {
  it('輸出有名稱的原生導覽，保留目的地和新分頁設定', () => {
    const menu = blockNavigation({
      label: '活動導覽',
      layout: 'vertical',
      items: [
        { label: '交通資訊', href: '#arrival' },
        { label: '報名', href: '/registration?date=1', newTab: true },
      ],
    })
    expect(menu).toMatchObject({
      tagName: 'nav',
      attributes: { 'aria-label': '活動導覽' },
      children: [{ tagName: 'ul', style: { 'flex-direction': 'column' } }],
    })
    const html = toHTML({ version: 1, root: menu })
    expect(html).toContain('href="#arrival"')
    expect(html).toContain('href="/registration?date=1" target="_blank" rel="noopener"')
    const copy = navigationBlockDef.createFromTemplate!(menu)
    expect(copy.id).not.toBe(menu.id)
    expect(copy.children![0]!.children![0]!.id).not.toBe(menu.children![0]!.children![0]!.id)
    expect(() => blockNavigation({ items: [] })).toThrow(TypeError)
    expect(() =>
      blockNavigation({ items: [{ label: '無效網址', href: '//external.example' }] }),
    ).toThrow(TypeError)
  })

  it('輸出原生數字與日期欄位，保留零值和有效的閏日', () => {
    const number = blockNumberField({
      min: 0,
      max: 120,
      step: 'any',
      defaultValue: 0,
      required: true,
    })
    const date = blockDateField({
      min: '2028-02-01',
      max: '2028-03-01',
      defaultValue: '2028-02-29',
    })
    expect(number.children?.[1]).toMatchObject({
      tagName: 'input',
      attributes: {
        type: 'number',
        name: 'quantity',
        min: '0',
        max: '120',
        step: 'any',
        value: '0',
        required: '',
      },
    })
    expect(date.children?.[1]).toMatchObject({
      tagName: 'input',
      attributes: {
        type: 'date',
        name: 'date',
        min: '2028-02-01',
        max: '2028-03-01',
        value: '2028-02-29',
      },
    })
    expect(numberFieldBlockDef.create().children?.[1]?.attributes?.type).toBe('number')
    expect(dateFieldBlockDef.create().children?.[1]?.attributes?.type).toBe('date')
    expect(toHTML({ version: 1, root: date })).toContain('value="2028-02-29"')
    expect(() => blockNumberField({ min: 2, max: 1 })).toThrow(RangeError)
    expect(() => blockNumberField({ min: 0, defaultValue: -1 })).toThrow(RangeError)
    expect(() => blockNumberField({ step: 0 })).toThrow(RangeError)
    expect(() => blockDateField({ defaultValue: '2027-02-29' })).toThrow(RangeError)
  })

  it('建立有獨立提交名稱的原生單選群組，並依索引預選答案', () => {
    const sample = blockRadioGroup({
      label: '工作坊時段',
      required: true,
      defaultIndex: 1,
      choices: [
        { label: '上午', value: '' },
        { label: '下午', value: '' },
      ],
    })
    const inputs = (node: ComponentNode) => node.children!.slice(1).map((row) => row.children![0]!)
    const inserted = radioGroupBlockDef.createFromTemplate!(sample)
    expect(inserted).toMatchObject({ tagName: 'fieldset', attributes: { name: inserted.id } })
    expect(inserted.id).not.toBe(sample.id)
    expect(inserted.children![0]).toMatchObject({ tagName: 'legend', content: '工作坊時段' })
    expect(inputs(sample).map((input) => input.attributes?.name)).toEqual([sample.id, sample.id])
    expect(inputs(inserted).map((input) => input.attributes)).toEqual([
      { type: 'radio', name: inserted.id, required: '', value: '' },
      { type: 'radio', name: inserted.id, required: '', value: '', checked: '' },
    ])
    const html = toHTML({ version: 1, root: inserted })
    expect(html).toContain('type="radio"')
    expect(html).toContain('checked=""')
    const explicit = radioGroupBlockDef.createFromTemplate!(blockRadioGroup({ name: 'session' }))
    expect(inputs(explicit).map((option) => option.attributes?.name)).toEqual([
      'session',
      'session',
    ])
  })

  it('建立相互關聯的可見標籤、必填選單與空白提示選項', () => {
    const node = blockDropdownField({ label: '工作坊場次' })
    expect(node).toMatchObject({
      tagName: 'label',
      children: [
        { tagName: 'span', content: '工作坊場次' },
        {
          tagName: 'select',
          attributes: { name: 'session', required: '' },
          children: [
            {
              tagName: 'option',
              content: '請選擇場次',
              attributes: { value: '', selected: '', disabled: '' },
            },
            { tagName: 'option', content: '上午場', attributes: { value: 'morning' } },
            { tagName: 'option', content: '下午場', attributes: { value: 'afternoon' } },
          ],
        },
      ],
    })
    const html = toHTML({ version: 1, root: node })
    expect(html).toContain('<label')
    expect(html).toContain('工作坊場次')
    expect(html).toContain('name="session" required=""')
    expect(html).toContain('value="" selected="" disabled=""')

    const sample = dropdownFieldBlockDef.preview!()
    sample.children![0]!.content = '自訂欄位'
    const inserted = dropdownFieldBlockDef.createFromTemplate!(sample)
    expect(inserted.children![0]!.content).toBe('自訂欄位')
    expect(inserted.id).not.toBe(sample.id)
    expect(inserted.children![1]!.id).not.toBe(sample.children![1]!.id)
    expect(dropdownFieldBlockDef.create().children![0]!.content).toBe('場次')
  })

  it('報名表單預設可供預覽，宿主設定收件網址後才會輸出 POST', () => {
    const sample = registrationFormBlockDef.preview!()
    expect(sample).toMatchObject({
      tagName: 'form',
      attributes: { method: 'dialog', 'aria-label': '活動報名' },
      children: [
        { tagName: 'h2', content: '活動報名' },
        {
          tagName: 'label',
          children: [
            { content: '姓名（必填）' },
            {
              tagName: 'input',
              attributes: { type: 'text', name: 'name', autocomplete: 'name', required: '' },
            },
          ],
        },
        {
          tagName: 'label',
          children: [
            { content: '電子郵件（必填）' },
            {
              tagName: 'input',
              attributes: { type: 'email', name: 'email', autocomplete: 'email', required: '' },
            },
          ],
        },
        {
          tagName: 'label',
          children: [
            { content: '場次（必填）' },
            { tagName: 'select', attributes: { name: 'session', required: '' } },
          ],
        },
        { tagName: 'button', attributes: { type: 'submit' }, content: '送出報名' },
      ],
    })
    const draftHtml = toHTML({ version: 1, root: sample })
    expect(draftHtml).toContain('method="dialog"')
    expect(draftHtml).not.toContain('action=')
    const inserted = registrationFormBlockDef.createFromTemplate!(sample)
    expect(inserted.id).not.toBe(sample.id)
    expect(inserted.children![1]!.children![1]!.id).not.toBe(sample.children![1]!.children![1]!.id)

    const configured = blockRegistrationForm({
      title: '報名工作坊',
      session: false,
      action: '/registrations',
    })
    const html = toHTML({ version: 1, root: configured })
    expect(html).toContain('method="post" action="/registrations"')
    expect(html).not.toContain('<select')
    for (const action of [
      '//other.example/receive',
      'javascript:alert(1)',
      '#fragment',
      'mailto:news@example.test',
    ]) {
      expect(() => blockRegistrationForm({ action })).toThrow('Invalid registration form action')
    }
  })

  it('文字欄位和多行文字欄位保留原生標籤、欄位名稱及格式', () => {
    const email = blockTextField({
      kind: 'email',
      label: '聯絡信箱',
      name: 'guest[email]',
      placeholder: 'name@example.test',
      required: true,
      autocomplete: 'email',
    })
    const notes = multilineFieldBlockDef.preview!()
    expect(email).toMatchObject({
      tagName: 'label',
      children: [
        { tagName: 'span', content: '聯絡信箱' },
        {
          tagName: 'input',
          attributes: { type: 'email', name: 'guest[email]', required: '', autocomplete: 'email' },
        },
      ],
    })
    expect(notes.children?.[1]).toMatchObject({
      tagName: 'textarea',
      attributes: { name: 'notes', rows: '3' },
    })
    const html = toHTML({ version: 1, root: notes })
    expect(html).toContain('<textarea rows="3" name="notes"')
    expect(html).toContain('</textarea>')
    expect(textFieldBlockDef.create().children?.[1]?.attributes?.type).toBe('text')
    expect(multilineFieldBlockDef.createFromTemplate!(notes).children?.[1]?.id).not.toBe(
      notes.children?.[1]?.id,
    )
  })

  it('核取方塊保留瀏覽器預設值、明確空白值與預設勾選', () => {
    const sample = checkboxFieldBlockDef.preview!()
    expect(sample).toMatchObject({
      tagName: 'label',
      children: [
        { tagName: 'input', attributes: { type: 'checkbox', name: 'notifications' } },
        { tagName: 'span', content: '接收活動通知' },
      ],
    })
    expect(sample.children?.[0]?.attributes).not.toHaveProperty('value')
    expect(sample.children?.[0]?.attributes).not.toHaveProperty('checked')
    const explicit = blockCheckboxField({
      label: '收到通知',
      value: '',
      checked: true,
      required: true,
    })
    const html = toHTML({ version: 1, root: explicit })
    expect(html).toContain('type="checkbox" name="notifications" value="" required="" checked=""')
    expect(checkboxFieldBlockDef.createFromTemplate!(explicit).children?.[0]?.id).not.toBe(
      explicit.children?.[0]?.id,
    )
  })

  it('blockShortcode 產生 shortcode 節點', () => {
    const node = blockShortcode('counter', { count: 0 })
    expect(node.type).toBe('shortcode')
    expect(node.shortcode).toEqual({ name: 'counter', props: { count: 0 } })
    expect(typeof node.id).toBe('string')
  })

  it('blockShortcode 預設空 props', () => {
    const node = blockShortcode('hello')
    expect(node.shortcode?.props).toEqual({})
  })

  it('blockSection 仍正常', () => {
    const node = blockSection()
    expect(node.type).toBe('section')
    expect(node.children).toEqual([])
  })

  it('標題預設為第二級，每次從區塊庫插入有獨立 ID', () => {
    const standalone = blockHeading('交通資訊', 3)
    const fromRecord = basicBlocks.heading!()
    const fromLibrary = basicBlockDefs.find((block) => block.id === 'heading')!.create()
    expect(standalone).toMatchObject({ type: 'text', tagName: 'h3', content: '交通資訊' })
    for (const heading of [fromRecord, fromLibrary]) {
      expect(heading).toMatchObject({ type: 'text', tagName: 'h2', content: '標題' })
    }
    expect(fromRecord.id).not.toBe(fromLibrary.id)
    expect(() => blockHeading('Title', 7 as 6)).toThrow(RangeError)
  })

  it('defineBlock 保留欄位', () => {
    const def = defineBlock({
      id: 'x',
      label: 'X',
      category: '測試',
      icon: '★',
      keywords: ['x'],
      create: blockSection,
    })
    expect(def.category).toBe('測試')
    expect(def.create().type).toBe('section')
  })

  it('分隔線可預覽與重複插入，匯出為獨立的原生空元素', () => {
    const definition = basicBlockDefs.find((block) => block.id === 'divider')!
    const nodes = [definition.preview!(), definition.create(), basicBlocks.divider!()]
    expect(new Set(nodes.map((node) => node.id)).size).toBe(3)
    expect(nodes.every((node) => node.tagName === 'hr' && !node.children?.length)).toBe(true)
    const html = toHTML({ version: 1, root: nodes[1]! })
    expect(html).toMatch(/^<hr\b[^>]*>$/)
  })

  it('資料表區塊包含可捲動的外框、公開標題與欄標頭，各份預覽和插入獨立', () => {
    const definition = basicBlockDefs.find((block) => block.id === 'data-table')!
    const preview = definition.preview!()
    const inserted = definition.create()
    const table = blockDataTable({
      caption: 'Session <A>',
      headers: ['When', 'Where'],
      rows: [['9:00', 'Studio & Hall']],
    })
    const ids = (n: ComponentNode): string[] => [n.id, ...(n.children ?? []).flatMap(ids)]
    const copies = [...ids(preview), ...ids(inserted), ...ids(basicBlocks['data-table']!())]
    expect(new Set(copies).size).toBe(copies.length)
    expect(table).toMatchObject({ attributes: { tabindex: '0' }, style: { 'overflow-x': 'auto' } })
    const html = toHTML({ version: 1, root: table })
    expect(html).toMatch(
      /<table[^>]*><caption[^>]*>Session &lt;A&gt;<\/caption><thead><tr><th[^>]*scope="col"/,
    )
    expect(html).toMatch(
      /<tbody><tr><td[^>]*>9:00<\/td><td[^>]*>Studio &amp; Hall<\/td><\/tr><\/tbody><\/table>/,
    )
    expect(() => blockDataTable({ caption: '', headers: ['H'], rows: [['x', 'y']] })).toThrow(
      TypeError,
    )
  })

  it('重點提示的預覽與插入可獨立編輯，匯出保留提示語意與原生連結', () => {
    expect(basicBlockDefs).toContain(calloutBlockDef)
    const preview = calloutBlockDef.preview!()
    const inserted = basicBlocks.callout!()
    const ids = (node: ComponentNode) => [node.id, ...(node.children ?? []).map(({ id }) => id)]
    const copies = [...ids(preview), ...ids(inserted)]
    expect(new Set(copies).size).toBe(copies.length)
    preview.children![0]!.content = '僅在預覽改名'
    expect(inserted.children![0]!.content).toBe('活動提醒')
    const important = blockCallout({
      tone: 'important',
      title: '活動 <須知>',
      text: '請帶證件 & 確認信。',
      action: { label: '查看報名資訊', href: '#registration' },
    })
    expect(important.tagName).toBe('aside')
    expect(important.style?.['background-color']).toBe('#fff7ed')
    expect(blockCallout({ tone: 'tip' }).children?.[0]?.content).toBe('參加小提示')
    const html = toHTML({ version: 1, root: important })
    expect(html).toMatch(/^<aside\b[^>]*role="note"/)
    expect(html).toContain('活動 &lt;須知&gt;')
    expect(html).toContain('請帶證件 &amp; 確認信。')
    expect(html).toMatch(/<a\b[^>]*href="#registration"[^>]*>查看報名資訊<\/a>/)
    expect(() => blockCallout({ action: { label: '', href: '/registration' } })).toThrow(TypeError)
    expect(() => blockCallout({ action: { label: '報名', href: 'javascript:alert(1)' } })).toThrow(
      TypeError,
    )
  })

  it('normalizeBlocks 接受 Record 與陣列', () => {
    const fromRecord = normalizeBlocks(basicBlocks)
    expect(fromRecord.find((block) => block.id === 'link')?.create()).toMatchObject({
      type: 'text',
      tagName: 'a',
      attributes: { href: '#' },
    })
    expect(fromRecord[0]!.category).toBe('一般')

    const fromDefs = normalizeBlocks(basicBlockDefs)
    expect(fromDefs.some((d) => d.category === '版面')).toBe(true)
  })

  it('清單預覽和插入各自產生原生項目，並支援自訂步驟與空清單', () => {
    const definition = basicBlockDefs.find((entry) => entry.id === 'list')!
    const preview = definition.preview!()
    const fromLibrary = definition.create()
    const fromRecord = basicBlocks.list!()
    const allIds = [preview, fromLibrary, fromRecord].flatMap((node) => [
      node.id,
      ...node.children!.map((item) => item.id),
    ])
    expect(new Set(allIds).size).toBe(12)
    expect(fromLibrary.tagName).toBe('ul')
    expect(fromLibrary.children?.map((item) => item.content)).toEqual([
      '項目一',
      '項目二',
      '項目三',
    ])
    const list = blockList(['備料', '加熱 & 攪拌'], 'ol')
    expect(list.children).toMatchObject([
      { type: 'text', tagName: 'li', content: '備料' },
      { type: 'text', tagName: 'li', content: '加熱 & 攪拌' },
    ])
    const html = toHTML({ version: 1, root: list })
    expect(html).toContain('<ol')
    expect(html).toContain('加熱 &amp; 攪拌</li>')
    expect(blockList([]).children).toEqual([])
  })
})

describe('templateToBlockDef', () => {
  it('預覽使用獨立快照，並與插入後的根元件同樣可見', () => {
    const source = {
      ...blockSection(),
      hidden: true,
      locked: true,
      children: [blockText('Original')],
    }
    const def = templateToBlockDef({ id: 'card', label: 'Card', node: source })
    const sample = def.preview!()
    expect(sample.hidden).toBeFalsy()
    sample.children![0]!.content = 'Changed preview'
    expect(def.create().children![0]!.content).toBe('Original')
    expect(source.hidden).toBe(true)
    expect(
      [...basicBlockDefs, ...marketingBlockDefs].every(
        (block) => typeof block.preview === 'function',
      ),
    ).toBe(true)
    expect(normalizeBlocks(basicBlocks).every((block) => block.preview === undefined)).toBe(true)
  })

  it('產生帶範本 category 的 BlockDef', () => {
    const def = templateToBlockDef({
      id: 'hero',
      label: 'Hero',
      node: blockSection(),
    })
    expect(def.id).toBe('template:hero')
    expect(def.label).toBe('Hero')
    expect(def.category).toBe('範本')
  })

  it('create 每次 clone 帶新 id', () => {
    const tpl: TemplateDef = {
      id: 't1',
      label: 'T',
      node: {
        id: 'orig',
        type: 'section',
        children: [{ id: 'child', type: 'text', content: 'x' }],
      },
    }
    const def = templateToBlockDef(tpl)
    const a = def.create()
    const b = def.create()
    // 每次插入都是新 id，不與原始或其他插入衝突
    expect(a.id).not.toBe('orig')
    expect(b.id).not.toBe('orig')
    expect(a.id).not.toBe(b.id)
    expect(a.children![0]!.id).not.toBe('child')
  })

  it('create 重設 locked／hidden', () => {
    const tpl: TemplateDef = {
      id: 't1',
      label: 'T',
      node: { id: 'orig', type: 'section', locked: true, hidden: true, children: [] },
    }
    const node = templateToBlockDef(tpl).create()
    expect(node.locked).toBeUndefined()
    expect(node.hidden).toBeUndefined()
  })

  it('保留 shortcode props 與響應式樣式', () => {
    const tpl: TemplateDef = {
      id: 't1',
      label: 'T',
      node: {
        id: 'orig',
        type: 'shortcode',
        shortcode: { name: 'counter', props: { step: 2 } },
        responsiveStyles: { tablet: { 'font-size': '14px' } },
      },
    }
    const node = templateToBlockDef(tpl).create()
    expect(node.shortcode).toEqual({ name: 'counter', props: { step: 2 } })
    expect(node.responsiveStyles?.tablet?.['font-size']).toBe('14px')
  })

  it('自訂 category 覆寫預設', () => {
    const def = templateToBlockDef({
      id: 'x',
      label: 'X',
      category: '自訂',
      icon: '★',
      node: blockText(),
    })
    expect(def.category).toBe('自訂')
    expect(def.icon).toBe('★')
  })
})

describe('marketing Hero', () => {
  it('建立可拆解的語意節點樹與產品級預設', () => {
    const hero = blockHero()

    expect(hero.type).toBe('section')
    expect(hero.name).toBe('主視覺')
    expect(hero.attributes).toEqual({ 'aria-label': '主視覺' })
    expect(hero.style).toMatchObject({
      display: 'flex',
      width: '100%',
      'min-height': '34rem',
      background: expect.stringContaining('linear-gradient'),
    })
    expect(hero.responsiveStyles).toMatchObject({
      tablet: { padding: '4.5rem 2rem' },
      mobile: { padding: '3.5rem 1.25rem' },
    })

    expect(hero.children).toHaveLength(4)
    expect(hero.children?.map((node) => node.tagName ?? node.type)).toEqual([
      'span',
      'h1',
      'p',
      'button',
    ])
    expect(hero.children?.map((node) => node.name)).toEqual(['眉標', '主標題', '說明', '主要行動'])
    expect(hero.children?.[3]?.attributes).toEqual({ type: 'button' })
  })

  it('接受文案與 accessibility label 覆寫', () => {
    const hero = blockHero({
      eyebrow: '新功能',
      title: '產品標題',
      description: '產品說明',
      ctaLabel: '免費試用',
      ariaLabel: '產品介紹',
    })

    expect(hero.attributes?.['aria-label']).toBe('產品介紹')
    expect(hero.children?.map((node) => node.content)).toEqual([
      '新功能',
      '產品標題',
      '產品說明',
      '免費試用',
    ])
  })

  it('每次建立整棵 Hero 都使用唯一 id', () => {
    const first = collectIds(blockHero())
    const second = collectIds(blockHero())

    expect(new Set(first).size).toBe(first.length)
    expect(new Set(second).size).toBe(second.length)
    expect(first.some((id) => second.includes(id))).toBe(false)
  })

  it('輸出語意 HTML 與 responsive media rules', () => {
    const html = toHTML({ version: 1, root: blockHero({ title: '安全 Hero' }) })

    expect(html).toContain('<style data-sigil-responsive>')
    expect(html).toContain('@media (max-width:768px)')
    expect(html).toContain('@media (max-width:480px)')
    expect(html).toContain('<section aria-label="主視覺"')
    expect(html).toContain('<h1')
    expect(html).toContain('>安全 Hero</h1>')
    expect(html).toContain('<button type="button"')
  })

  it('公開 Hero definition 與 marketing definitions', () => {
    expect(heroBlockDef).toMatchObject({
      id: 'marketing-hero',
      label: 'Hero 主視覺',
      category: '行銷',
    })
    expect(heroBlockDef.create().type).toBe('section')
    expect(marketingBlockDefs).toContain(heroBlockDef)
  })
})

describe('marketing Pricing', () => {
  it('建立三方案語意節點樹與 responsive grid', () => {
    const pricing = blockPricing()
    const list = findByName(pricing, '方案列表')
    const plans = list?.children ?? []

    expect(pricing.type).toBe('section')
    expect(pricing.name).toBe('方案價格')
    expect(pricing.attributes).toEqual({ 'aria-label': '方案價格' })
    expect(pricing.children?.map((node) => node.tagName ?? node.type)).toEqual([
      'span',
      'h2',
      'p',
      'div',
    ])
    expect(list?.style?.['grid-template-columns']).toBe('repeat(3, minmax(0, 1fr))')
    expect(list?.attributes).toEqual({ role: 'list', 'aria-label': '方案列表' })
    expect(list?.responsiveStyles).toMatchObject({
      tablet: { 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' },
      mobile: { 'grid-template-columns': 'minmax(0, 1fr)' },
    })
    expect(plans.map((node) => node.tagName)).toEqual(['article', 'article', 'article'])
    expect(plans.map((node) => node.name)).toEqual(['入門方案', '專業方案', '企業方案'])
    expect(plans.filter((node) => node.attributes?.['data-featured'] === 'true')).toHaveLength(1)
    expect(findByName(pricing, '專業功能')?.children?.map((node) => node.tagName)).toEqual([
      'li',
      'li',
      'li',
    ])
  })

  it('接受自訂方案且不修改輸入', () => {
    const plans = [
      {
        name: '開發者',
        price: 'NT$300',
        period: '／月',
        description: '開發者方案',
        features: ['兩個網站', 'Email 支援'],
        ctaLabel: '開始使用',
        featured: true,
        badgeLabel: '首選',
      },
    ] as const
    const before = structuredClone(plans)
    const pricing = blockPricing({
      eyebrow: '彈性方案',
      title: '自訂標題',
      description: '自訂說明',
      ariaLabel: '價格比較',
      plans,
    })

    expect(pricing.attributes?.['aria-label']).toBe('價格比較')
    expect(findByName(pricing, '價格眉標')?.content).toBe('彈性方案')
    expect(findByName(pricing, '價格標題')?.content).toBe('自訂標題')
    expect(findByName(pricing, '價格說明')?.content).toBe('自訂說明')
    expect(findByName(pricing, '開發者推薦標記')?.content).toBe('首選')
    expect(findByName(pricing, '開發者金額')?.content).toBe('NT$300')
    expect(findByName(pricing, '開發者週期')?.content).toBe('／月')
    expect(findByName(pricing, '開發者行動')?.content).toBe('開始使用')
    expect(plans).toEqual(before)
  })

  it('每次建立整棵 Pricing 都使用唯一 id', () => {
    const first = collectIds(blockPricing())
    const second = collectIds(blockPricing())

    expect(new Set(first).size).toBe(first.length)
    expect(new Set(second).size).toBe(second.length)
    expect(first.some((id) => second.includes(id))).toBe(false)
  })

  it('輸出安全的語意 HTML 與 responsive media rules', () => {
    const html = toHTML({
      version: 1,
      root: blockPricing({
        title: '<script>bad()</script>',
        plans: [
          {
            name: '<b>方案</b>',
            price: 'NT$1',
            features: ['<img src=x onerror=bad()>'],
            featured: true,
          },
        ],
      }),
    })

    expect(html).toContain('<section aria-label="方案價格"')
    expect(html).toContain(
      '<article role="listitem" aria-label="&lt;b&gt;方案&lt;/b&gt;方案" data-featured="true"',
    )
    expect(html).toContain('<h2')
    expect(html).toContain('&lt;script&gt;bad()&lt;/script&gt;</h2>')
    expect(html).toContain('<ul')
    expect(html).toContain('<li')
    expect(html).toContain('✓ &lt;img src=x onerror=bad()&gt;</li>')
    expect(html).toContain('@media (max-width:480px)')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img src=x')
  })

  it('公開 Pricing definition 並加入 marketing definitions', () => {
    expect(pricingBlockDef).toMatchObject({
      id: 'marketing-pricing',
      label: 'Pricing 方案價格',
      category: '行銷',
    })
    expect(pricingBlockDef.create().name).toBe('方案價格')
    expect(marketingBlockDefs).toContain(pricingBlockDef)
  })
})

describe('marketing FAQ', () => {
  it('建立六組語意問答與 responsive grid', () => {
    const faq = blockFAQ()
    const list = findByName(faq, '常見問題列表')
    const items = list?.children ?? []

    expect(faq.type).toBe('section')
    expect(faq.name).toBe('常見問題')
    expect(faq.attributes).toEqual({ 'aria-label': '常見問題' })
    expect(faq.children?.map((node) => node.tagName ?? node.type)).toEqual([
      'span',
      'h2',
      'p',
      'dl',
    ])
    expect(list?.attributes).toEqual({ 'aria-label': '常見問題列表' })
    expect(list?.style?.['grid-template-columns']).toBe('repeat(2, minmax(0, 1fr))')
    expect(list?.responsiveStyles).toMatchObject({
      tablet: { 'grid-template-columns': 'minmax(0, 1fr)' },
      mobile: { gap: '1rem' },
    })
    expect(items).toHaveLength(6)
    expect(items.every((node) => node.tagName === 'div')).toBe(true)
    expect(items.every((node) => node.children?.[0]?.tagName === 'dt')).toBe(true)
    expect(items.every((node) => node.children?.[1]?.tagName === 'dd')).toBe(true)
  })

  it('接受自訂問答且不修改輸入', () => {
    const items = [{ question: '如何開始？', answer: '安裝套件後加入區塊定義。' }] as const
    const before = structuredClone(items)
    const faq = blockFAQ({
      eyebrow: '支援中心',
      title: '自訂標題',
      description: '自訂說明',
      ariaLabel: '導入問答',
      items,
    })

    expect(faq.attributes?.['aria-label']).toBe('導入問答')
    expect(findByName(faq, 'FAQ 眉標')?.content).toBe('支援中心')
    expect(findByName(faq, 'FAQ 標題')?.content).toBe('自訂標題')
    expect(findByName(faq, 'FAQ 說明')?.content).toBe('自訂說明')
    expect(findByName(faq, '如何開始？問題')?.content).toBe('如何開始？')
    expect(findByName(faq, '如何開始？答案')?.content).toBe('安裝套件後加入區塊定義。')
    expect(items).toEqual(before)
  })

  it('每次建立整棵 FAQ 都使用唯一 id', () => {
    const first = collectIds(blockFAQ())
    const second = collectIds(blockFAQ())

    expect(new Set(first).size).toBe(first.length)
    expect(new Set(second).size).toBe(second.length)
    expect(first.some((id) => second.includes(id))).toBe(false)
  })

  it('輸出安全的 dl／dt／dd 與 responsive media rules', () => {
    const html = toHTML({
      version: 1,
      root: blockFAQ({
        title: '<script>bad()</script>',
        items: [
          {
            question: '<b>安全嗎？</b>',
            answer: '<img src=x onerror=bad()>',
          },
        ],
      }),
    })

    expect(html).toContain('<section aria-label="常見問題"')
    expect(html).toContain('<dl aria-label="常見問題列表"')
    expect(html).toContain('<dt')
    expect(html).toContain('&lt;b&gt;安全嗎？&lt;/b&gt;</dt>')
    expect(html).toContain('<dd')
    expect(html).toContain('&lt;img src=x onerror=bad()&gt;</dd>')
    expect(html).toContain('@media (max-width:768px)')
    expect(html).toContain('@media (max-width:480px)')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img src=x')
  })

  it('公開 FAQ definition 並加入 marketing definitions', () => {
    expect(faqBlockDef).toMatchObject({
      id: 'marketing-faq',
      label: 'FAQ 常見問題',
      category: '行銷',
    })
    expect(faqBlockDef.create().name).toBe('常見問題')
    expect(marketingBlockDefs).toEqual([
      heroBlockDef,
      pricingBlockDef,
      faqBlockDef,
      accordionFAQBlockDef,
      eventAgendaBlockDef,
      highlightsBlockDef,
      contactInfoBlockDef,
      quotationBlockDef,
    ])
  })
})

describe('引言與出處', () => {
  it('keeps attribution outside the quotation and uses a visible source link', () => {
    const node = blockQuotation({
      quote: '保留 <原話>。\n也留下空間。',
      author: '林老師',
      source: '版畫訪談',
      href: '#printmaking-interview',
    })
    const sample = quotationBlockDef.preview!()
    const ids = [...collectIds(sample), ...collectIds(node)]
    expect(new Set(ids).size).toBe(ids.length)
    expect(node.tagName).toBe('figure')
    expect(node.children?.map((child) => child.tagName)).toEqual(['blockquote', 'figcaption'])
    const html = toHTML({ version: 1, root: node })
    expect(html).toMatch(
      /<blockquote[^>]*><p[^>]*>保留 &lt;原話&gt;。\n也留下空間。<\/p><\/blockquote>/,
    )
    expect(html).toMatch(
      /<figcaption[^>]*><span[^>]*>林老師<\/span><cite[^>]*><a[^>]*href="#printmaking-interview"[^>]*>版畫訪談<\/a><\/cite>/,
    )
    expect(toHTML({ version: 1, root: sample })).not.toContain('href=')
  })

  it('omits empty attribution and rejects unusable source destinations', () => {
    const node = blockQuotation({ quote: '引言', author: '', source: '' })
    expect(node.children?.map((child) => child.tagName)).toEqual(['blockquote'])
    expect(() => blockQuotation({ source: '', href: '#notes' })).toThrow(TypeError)
    expect(() => blockQuotation({ source: '手記', href: 'javascript:alert(1)' })).toThrow(TypeError)
  })
})

describe('聯絡資訊', () => {
  it('提供原生名詞與描述清單，並讓預覽和插入各自建立元件', () => {
    expect(marketingBlockDefs).toContain(contactInfoBlockDef)
    const preview = contactInfoBlockDef.preview!()
    const inserted = contactInfoBlockDef.create()
    const ids = [...collectIds(preview), ...collectIds(inserted)]
    expect(new Set(ids).size).toBe(ids.length)
    const list = inserted.children![1]!
    expect(list.tagName).toBe('dl')
    expect(list.children?.map((detail) => detail.children?.[0]?.content)).toEqual([
      '電子郵件',
      '電話',
      '地點',
    ])
    const html = toHTML({ version: 1, root: inserted })
    expect(html).toContain('repeat(auto-fit, minmax(min(100%, 14rem), 1fr))')
    expect(html).toContain('填寫聯絡信箱')
    expect(html).not.toContain('href=')
  })

  it('保留自訂文字、順序與可用的連結目的地', () => {
    const block = blockContactInfo({
      title: '洽詢與交通',
      description: '',
      details: [
        { label: '信箱', value: 'studio@example.com', href: 'mailto:studio@example.com' },
        { label: '地點', value: '<入口> & 大廳', href: '#venue' },
      ],
    })
    const html = toHTML({ version: 1, root: block })
    expect(html).toContain('href="mailto:studio@example.com"')
    expect(html).toMatch(
      /<dt[^>]*>地點<\/dt><dd[^>]*><a[^>]*href="#venue"[^>]*>&lt;入口&gt; &amp; 大廳/,
    )
    expect(html).not.toMatch(/<p[ >]/)
    expect(() =>
      blockContactDetail({ label: '連結', value: '報名', href: 'invalid address' }),
    ).toThrow(TypeError)
  })
})

describe('特色卡片', () => {
  it('提供可預覽的行銷區塊，每次建立獨立的原生標題與清單', () => {
    expect(marketingBlockDefs.find((def) => def.id === 'marketing-highlights')).toBe(
      highlightsBlockDef,
    )
    const preview = highlightsBlockDef.preview!()
    const inserted = highlightsBlockDef.create()
    const ids = [...collectIds(preview), ...collectIds(inserted)]
    expect(new Set(ids).size).toBe(ids.length)
    expect(inserted.children?.[0]?.children?.[0]).toMatchObject({
      tagName: 'h2',
      content: '活動亮點',
    })
    expect(inserted.children?.[1]).toMatchObject({
      tagName: 'ul',
      children: [
        { tagName: 'li', children: [{ tagName: 'h3' }, { tagName: 'p' }] },
        { tagName: 'li', children: [{ tagName: 'h3' }, { tagName: 'p' }] },
        { tagName: 'li', children: [{ tagName: 'h3' }, { tagName: 'p' }] },
      ],
    })
  })

  it('支援自訂標題與單張卡片，HTML 保留純文字及容器自動換欄', () => {
    const block = blockHighlights({ title: '活動重點', description: '', cards: [] })
    const list = block.children![1]!
    expect(list.children).toEqual([])
    list.children!.push(blockHighlightCard({ title: '<版畫> & 印刷' }))
    const html = toHTML({ version: 1, root: block })
    expect(html).toMatch(/<h2[^>]*>活動重點<\/h2>/)
    expect(html).toContain('<ul role="list"')
    expect(html).toMatch(/<li[^>]*><h3[^>]*>&lt;版畫&gt; &amp; 印刷<\/h3><\/li>/)
    expect(html).toContain('repeat(auto-fit, minmax(min(100%, 15rem), 1fr))')
    expect(html).not.toMatch(/<p[ >]/)
  })
})

describe('活動流程', () => {
  it('區塊預覽與插入都會建立獨立的可編輯原生清單', () => {
    const preview = eventAgendaBlockDef.preview!()
    const node = eventAgendaBlockDef.create()
    const list = node.children?.find((child) => child.tagName === 'ul')
    expect(list?.attributes?.role).toBe('list')
    expect(list?.children?.map((row) => row.tagName)).toEqual(['li', 'li', 'li'])
    expect(list?.children?.[0]?.children?.[0]?.content).toBe('09:00–09:30')
    expect(list?.children?.[0]?.children?.[1]?.children?.[0]?.content).toBe('報到與領取材料')
    const ids = [...collectIds(preview), ...collectIds(node)]
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('支援空清單、個別場次與安全的純文字 HTML 輸出', () => {
    const agenda = blockEventAgenda({ title: '作者交流', items: [] })
    const list = agenda.children!.at(-1)!
    expect(list.children).toEqual([])
    list.children!.push(blockEventAgendaItem({ time: '午後', title: '<新作品> & 筆記' }))
    const html = toHTML({ version: 1, root: agenda })
    expect(html).toContain('<ul role="list"')
    expect(html).toContain('午後</span>')
    expect(html).toContain('&lt;新作品&gt; &amp; 筆記</h3>')
    expect(html).not.toContain('<p')
  })
})

describe('折疊式 FAQ', () => {
  it('可從目錄找到，預設三個問答都能直接編輯', () => {
    expect(accordionFAQBlockDef).toMatchObject({
      id: 'marketing-accordion-faq',
      label: '折疊式 FAQ',
      category: '行銷',
      keywords: expect.arrayContaining(['accordion', 'FAQ', '問答']),
    })
    const faq = accordionFAQBlockDef.create()
    expect(faq.attributes).toMatchObject({ 'data-faq-accordion': 'true', 'aria-label': '常見問題' })
    expect(faq.children?.map((node) => node.tagName)).toEqual([
      'h2',
      'details',
      'details',
      'details',
    ])
    const first = faq.children?.[1]
    expect(first?.name).toBe('問答項目')
    expect(first?.children).toMatchObject([
      {
        type: 'text',
        tagName: 'summary',
        name: '問題',
        content: '需要自備工具嗎？',
        style: { 'min-height': '44px' },
      },
      { type: 'text', tagName: 'p', name: '答案', content: '活動現場會提供所需工具與材料。' },
    ])
  })

  it('單題與整組可重複建立，且明確指定空清單可建立空 FAQ', () => {
    const item = { question: '何時開始？', answer: '早上十點。' }
    const first = blockFAQItem(item)
    const second = blockFAQItem(item)
    expect(first.tagName).toBe('details')
    const faq = blockAccordionFAQ({ items: [item, item] })
    const ids = [...collectIds(first), ...collectIds(second), ...collectIds(faq)]
    expect(new Set(ids).size).toBe(ids.length)
    expect(blockAccordionFAQ({ items: [] }).children?.map((node) => node.tagName)).toEqual(['h2'])
  })

  it('輸出可攜的原生展開控制項，保留文案並預設收合', () => {
    const item = { question: '可以帶 <工具> 嗎？', answer: '<b>可以</b>。\n請先登記。' }
    const root = blockAccordionFAQ({
      eyebrow: '工作坊',
      title: '行前準備',
      description: '報到前請確認以下事項。',
      ariaLabel: '工作坊問答',
      items: [item, item],
    })
    const dom = new DOMParser().parseFromString(toHTML({ version: 1, root }), 'text/html')
    const section = dom.querySelector('section[data-faq-accordion="true"]')!
    expect(section.getAttribute('aria-label')).toBe('工作坊問答')
    expect(section.querySelector('span')?.textContent).toBe('工作坊')
    expect(section.querySelector('h2')?.textContent).toBe('行前準備')
    expect(section.querySelector('p')?.textContent).toBe('報到前請確認以下事項。')
    const details = [...section.children].filter((el) => el.localName === 'details')
    expect(details).toHaveLength(2)
    for (const entry of details) {
      expect(entry.hasAttribute('open')).toBe(false)
      expect([...entry.children].map((el) => el.localName)).toEqual(['summary', 'p'])
      expect(entry.firstElementChild?.textContent).toBe(item.question)
      expect(entry.lastElementChild?.textContent).toBe(item.answer)
      expect(entry.querySelector('p')?.style.whiteSpace).toBe('pre-line')
      expect(entry.lastElementChild?.childElementCount).toBe(0)
    }
    expect(dom.querySelector('script, [onclick], [aria-expanded]')).toBeNull()
  })
})

function collectIds(node: ComponentNode): string[] {
  return [node.id, ...(node.children ?? []).flatMap(collectIds)]
}

function findByName(node: ComponentNode, name: string): ComponentNode | null {
  if (node.name === name) return node
  for (const child of node.children ?? []) {
    const found = findByName(child, name)
    if (found) return found
  }
  return null
}
