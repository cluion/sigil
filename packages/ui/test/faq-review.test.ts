import { afterEach, describe, expect, it } from 'vitest'
import { createEngine, createI18n, findNode, type ComponentNode } from '@cluion/sigil-core'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

const cleanup: Array<() => void> = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()?.()
})

function item(id: string, answer: string, question = '如何領取？'): ComponentNode {
  return {
    id,
    type: 'section',
    tagName: 'details',
    children: [
      { id: id + '-q', type: 'text', tagName: 'summary', content: question },
      { id: id + '-a', type: 'text', tagName: 'p', content: answer },
    ],
  }
}

function group(id: string): ComponentNode {
  return {
    id,
    type: 'section',
    attributes: { 'data-faq-accordion': 'true' },
    children: Array.from({ length: 55 }, (_, index) => {
      const answer = [2, 32, 48, 54].includes(index)
        ? '工作坊報到與課程說明。'.repeat(18) + '\n在南門服務台領取第 ' + index + ' 份。'
        : '請到' + (index === 15 ? '寄物櫃' : '北門') + '領取第 ' + index + ' 份。'
      return item(id + '-' + index, answer)
    }),
  }
}

function write(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

function controls(box: HTMLElement) {
  return {
    search: () => box.querySelector<HTMLInputElement>('[data-faq-search]')!,
    answer: () => box.querySelector<HTMLTextAreaElement>('[data-faq-field="answer"]')!,
    question: () => box.querySelector<HTMLTextAreaElement>('[data-faq-field="question"]')!,
    row: (id: string) => box.querySelector<HTMLButtonElement>('[data-faq-item="' + id + '"]')!,
    rows: () =>
      [...box.querySelectorAll<HTMLButtonElement>('[data-faq-item]')].map(
        (el) => el.dataset.faqItem,
      ),
    next: () => box.querySelector<HTMLButtonElement>('[data-faq-review-next]')!,
    previous: () => box.querySelector<HTMLButtonElement>('[data-faq-review-prev]')!,
    back: () => box.querySelector<HTMLButtonElement>('[data-faq-review-back]')!,
    import: () => box.querySelector<HTMLButtonElement>('[data-faq-import-open]')!,
  }
}

describe.each([
  ['Inspector', createInspector],
  ['Props', createPropsPanel],
] as const)('%s 問答校稿', (_name, mount) => {
  function setup(legacy = false) {
    const engine = createEngine({
      doc: {
        version: 1,
        root: { id: 'root', type: 'section', children: [group('east'), group('west')] },
      },
    })
    const opaque = new Set<string>()
    const i18n = createI18n({ zh: {}, en: {} })
    let created = 0
    const host = legacy
      ? { ...engine, insertChildren: undefined, reorderChildren: undefined }
      : engine
    const mountPanel = () => {
      const box = document.createElement('div')
      document.body.append(box)
      const panel = mount(host, box, {
        i18n,
        faq: {
          createItem: ({ question, answer }) => item('new-' + ++created, answer, question),
        },
        richText: { supports: (node) => opaque.has(node.id), read: (node) => node.content ?? '' },
      })
      cleanup.push(() => {
        panel.destroy()
        box.remove()
      })
      return controls(box)
    }
    cleanup.push(() => engine.destroy())
    const view = mountPanel()
    engine.select('east')
    return { engine, opaque, i18n, view, mountPanel }
  }

  it('可在舊引擎以問答全文找到後段同名題，改掉關鍵字後仍能校對原本整組命中', () => {
    const { view, engine } = setup(true)
    const original = engine.getTree()
    write(view.search(), '領取 南門')
    expect(view.rows()).toEqual(['east-2', 'east-32', 'east-48', 'east-54'])
    expect(view.row('east-48').textContent).toContain('南門')
    expect(engine.canUndo()).toBe(false)
    expect(engine.getTree()).toBe(original)
    view.row('east-32').click()
    expect(engine.getSelection()).toBe('east-32')
    expect(document.querySelector('[data-faq-position-open]')).toBeNull()
    write(view.answer(), '請在東門取件。')
    view.next().click()
    expect(engine.getSelection()).toBe('east-48')
    view.previous().click()
    expect(engine.getSelection()).toBe('east-32')
    expect(view.answer().value).toBe('請在東門取件。')
    view.back().click()
    expect(view.search().value).toBe('領取 南門')
    expect(view.rows()).toEqual(['east-2', 'east-48', 'east-54'])
    expect(document.activeElement).toBe(view.row('east-48'))
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(view.rows()).toEqual(['east-2', 'east-32', 'east-48', 'east-54'])
    expect(engine.canUndo()).toBe(false)
  })

  it('從校稿題目移至整組指定題號後，保留原校稿順序、返回焦點與一次復原', () => {
    const { view, engine } = setup()
    const initial = engine.getTree()
    write(view.search(), '南門')
    view.row('east-32').click()
    const position = () => document.querySelector<HTMLButtonElement>('[data-faq-position-open]')!
    position().click()
    const dialog = document.querySelector<HTMLDialogElement>('[data-faq-position-dialog]')!
    const number = dialog.querySelector<HTMLInputElement>('[data-faq-position-number]')!
    expect(number.value).toBe('33')
    write(number, '2')
    expect(
      dialog.querySelector<HTMLElement>('[data-faq-position-row="previous"]')?.dataset.faqItemId,
    ).toBe('east-0')
    expect(
      dialog.querySelector<HTMLElement>('[data-faq-position-row="next"]')?.dataset.faqItemId,
    ).toBe('east-1')
    expect(engine.getTree()).toBe(initial)
    dialog.querySelector<HTMLButtonElement>('[data-faq-position-apply]')!.click()
    expect(dialog.isConnected).toBe(false)
    expect(findNode(engine.getTree(), 'east')?.children?.[1]?.id).toBe('east-32')
    expect(engine.getSelection()).toBe('east-32')
    expect(document.activeElement).toBe(position())
    expect(document.querySelector('[data-faq-position-status]')?.textContent).toBe('已移至第 2 題')
    view.next().click()
    expect(engine.getSelection()).toBe('east-48')
    view.back().click()
    expect(view.search().value).toBe('南門')
    expect(view.rows()).toEqual(['east-32', 'east-2', 'east-48', 'east-54'])
    expect(document.activeElement).toBe(view.row('east-48'))
    engine.undo()
    expect(engine.getTree()).toBe(initial)
    expect(engine.canUndo()).toBe(false)
  })

  it('只有答案命中時直接聚焦答案，最後一題失配後回到原查詢而可重新搜尋', () => {
    const { view, engine } = setup()
    write(view.search(), '寄物櫃')
    view.row('east-15').click()
    expect(document.activeElement).toBe(view.answer())
    write(view.answer(), '改至服務台索取。')
    view.back().click()
    expect(view.search().value).toBe('寄物櫃')
    expect(view.rows()).toEqual([])
    expect(document.activeElement).toBe(view.search())
    write(view.search(), '服務台索取')
    view.row('east-15').click()
    expect(engine.getSelection()).toBe('east-15')
  })

  it('復原與重做答案時，保留校稿欄位的焦點、反向選取範圍與捲動位置', () => {
    const { view, engine } = setup()
    write(view.search(), '南門')
    view.row('east-2').click()
    const original = view.answer().value
    const revised = original + '\n請準備報名單。'
    write(view.answer(), revised)
    view.answer().setSelectionRange(21, 30, 'backward')
    view.answer().scrollTop = 48
    function expectAnswer(value: string) {
      const answer = view.answer()
      expect(engine.getSelection()).toBe('east-2')
      expect(answer).toBe(document.activeElement)
      expect(answer.value).toBe(value)
      expect([answer.selectionStart, answer.selectionEnd, answer.selectionDirection]).toEqual([
        21,
        30,
        'backward',
      ])
      expect(answer.scrollTop).toBe(48)
    }
    expectAnswer(revised)
    engine.undo()
    expectAnswer(original)
    engine.redo()
    expectAnswer(revised)
  })

  it('宿主將同組答案改成其他標籤再恢復時，下一題導覽會即時收合並回復', () => {
    const { view, engine } = setup()
    engine.update('east-5-a', { content: '寄物櫃營業到八點。' })
    write(view.search(), '寄物櫃')
    expect(view.rows()).toEqual(['east-5', 'east-15'])
    view.row('east-5').click()
    expect(view.next().closest('[hidden]')).toBeNull()
    expect(view.next().disabled).toBe(false)
    engine.update('east-15-a', { tagName: 'aside' })
    expect(view.next().closest('[hidden]')).not.toBeNull()
    view.next().click()
    expect(engine.getSelection()).toBe('east-5')
    engine.update('east-15-a', { tagName: 'p' })
    expect(view.next().closest('[hidden]')).toBeNull()
    expect(view.next().disabled).toBe(false)
    view.next().click()
    expect(engine.getSelection()).toBe('east-15')
  })

  it('宿主調整文件時保留校稿順序，跳過已刪或已移出該組的題目，返回後顯示最新結果', () => {
    const { view, engine } = setup()
    write(view.search(), '南門')
    view.row('east-2').click()
    engine.move('east-54', 'east', 0)
    engine.insert('east', item('new', '請至南門集合。'), 0)
    engine.remove('east-32')
    engine.move('east-48', 'west')
    view.next().click()
    expect(engine.getSelection()).toBe('east-54')
    expect(view.next().disabled).toBe(true)
    view.previous().click()
    expect(engine.getSelection()).toBe('east-2')
    view.back().click()
    expect(view.rows()).toEqual(['new', 'east-54', 'east-2'])
    expect(document.activeElement).toBe(view.row('east-2'))
  })

  it('宿主接管題目時會重新核對下一筆，群組與祖先鎖定時只允許閱讀', () => {
    const { view, engine, opaque } = setup()
    write(view.search(), '南門')
    view.row('east-2').click()
    opaque.add('east-32')
    view.next().click()
    expect(engine.getSelection()).toBe('east-48')
    for (const id of ['east', 'root']) {
      engine.update(id, { locked: true })
      expect(view.question().disabled).toBe(true)
      expect(view.answer().disabled).toBe(true)
      const current = engine.getTree()
      write(view.answer(), '鎖定時的過期輸入')
      expect(engine.getTree()).toBe(current)
      engine.update(id, { locked: false })
      expect(view.answer().disabled).toBe(false)
    }
    engine.update('east-48-a', { locked: true })
    expect(view.answer().disabled).toBe(true)
    expect(view.question().disabled).toBe(false)
    expect(findNode(engine.getTree(), 'east-48-a')?.content).toContain('南門')
  })

  it('同一宿主的兩個面板與不同 FAQ 的查詢各自獨立，語系重繪保留查詢', () => {
    const { view, engine, i18n, mountPanel } = setup()
    const other = mountPanel()
    write(view.search(), '南門')
    write(other.search(), '寄物櫃')
    i18n.setLocale('en')
    expect(view.search().value).toBe('南門')
    expect(other.search().value).toBe('寄物櫃')
    expect(other.rows()).toEqual(['east-15'])
    view.row('east-2').click()
    const oldNext = view.next()
    engine.select('west')
    expect(view.search().value).toBe('')
    expect(other.search().value).toBe('')
    oldNext.click()
    expect(engine.getSelection()).toBe('west')
    write(view.search(), '寄物櫃')
    expect(view.rows()).toEqual(['west-15'])
  })

  it('批次加入後可在目前結果接著編輯新題，必要時清除篩選並翻到題目所在頁', () => {
    const { engine, view } = setup()
    write(view.search(), '南門')
    function append(answer: string) {
      view.import().click()
      const dialog = document.querySelector<HTMLDialogElement>('.sigil-faq-import-dialog[open]')!
      write(
        dialog.querySelector<HTMLTextAreaElement>('[data-faq-import-text]')!,
        '哪裡付款？\t' + answer,
      )
      dialog.querySelector<HTMLButtonElement>('[data-faq-import-apply]')!.click()
      expect(dialog.isConnected).toBe(false)
    }
    append('請到南門售票處。')
    expect(view.search().value).toBe('南門')
    expect(document.activeElement).toBe(view.row('new-1'))
    append('請到西側售票處。')
    expect(view.search().value).toBe('')
    expect(document.activeElement).toBe(view.row('new-2'))
    view.row('new-2').click()
    expect(engine.getSelection()).toBe('new-2')
    expect(view.answer().value).toBe('請到西側售票處。')
  })
})
