import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, findNode, type ComponentNode } from '@cluion/sigil-core'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

const cleanup: Array<() => void> = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()?.()
})

function pair(id: string, question: string, answer: string): ComponentNode {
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

describe.each([
  ['Inspector', createInspector],
  ['Props', createPropsPanel],
] as const)('%s 折疊式 FAQ', (_name, mount) => {
  function setup({ legacy = false } = {}) {
    const group: ComponentNode = {
      id: 'group',
      type: 'section',
      attributes: { 'data-faq-accordion': 'true' },
      children: [pair('first', '幾點開始？', '上午十點。')],
    }
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          children: [group, { id: 'other', type: 'text' }],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    let next = 0
    const createItem = vi.fn(({ question, answer }: { question: string; answer: string }) => {
      next++
      return pair(next === 1 ? 'new' : 'new-' + next, question, answer)
    })
    const revealSelection = vi.fn()
    const i18n = createI18n({
      zh: {},
      en: { 'faq.add': 'Add question', 'faq.question': 'Question', 'faq.answer': 'Answer' },
    })
    const panel = mount(legacy ? { ...engine, insertChildren: undefined } : engine, box, {
      faq: { createItem, revealSelection },
      i18n,
    })
    const button = (text: string) =>
      [...box.querySelectorAll('button')].find((el) => el.textContent === text)!
    const field = (key: string) =>
      box.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-faq-field="' + key + '"]')!
    const input = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      el.value = value
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
    engine.select(group.id)
    cleanup.push(() => {
      panel.destroy()
      engine.destroy()
      box.remove()
    })
    return { engine, group, box, button, field, input, i18n, createItem, revealSelection }
  }

  function openBatch(box: HTMLElement) {
    const trigger = box.querySelector<HTMLButtonElement>('[data-faq-import-open]')!
    trigger.click()
    const dialog = document.querySelector<HTMLDialogElement>('.sigil-faq-import-dialog[open]')!
    const text = dialog.querySelector<HTMLTextAreaElement>('[data-faq-import-text]')!
    const apply = dialog.querySelector<HTMLButtonElement>('[data-faq-import-apply]')!
    return { dialog, text, apply }
  }

  it('宿主新增相鄰問答或變更鎖定時，移動入口跟著目前可用位置更新', () => {
    const { engine, box } = setup()
    engine.select('first')
    const available = () => box.querySelector('[data-faq-position-open]:not([hidden])')
    expect(available()).toBeNull()
    engine.insert('group', pair('second', '地點？', '南門。'))
    expect(available()).not.toBeNull()
    engine.update('second-a', { locked: true })
    expect(available()).toBeNull()
    engine.update('second-a', { locked: false })
    expect(available()).not.toBeNull()
    engine.update('root', { locked: true })
    expect(available()).toBeNull()
    engine.update('root', { locked: false })
    expect(available()).not.toBeNull()
  })

  it('加入前可修正整批，宿主新增的題目與切換語系後的草稿都保留', () => {
    const { engine, box, input, field, i18n, createItem, button } = setup()
    const { dialog, text, apply } = openBatch(box)
    const draft = '"上午場\n要帶工具嗎？"\t"不必。\n現場領取。"\n下午場？\t兩點。'
    input(text, draft + '\n少了答案')
    expect(apply.disabled).toBe(true)
    apply.click()
    expect(createItem).not.toHaveBeenCalled()
    expect(engine.canUndo()).toBe(false)
    input(text, draft)
    expect(apply.disabled).toBe(false)
    const concurrent = pair('host', '需要登記？', '請至服務台。')
    engine.insertChildren!('group', [concurrent], 1)
    i18n.setLocale('en')
    expect(dialog.open).toBe(true)
    expect(text.value).toBe(draft)
    const before = engine.getTree()
    apply.click()
    const items = findNode(engine.getTree(), 'group')!.children!
    expect(items.map((item) => item.id)).toEqual(['first', 'host', 'new', 'new-2'])
    expect(items[2]!.children!.map((item) => item.content)).toEqual([
      '上午場\n要帶工具嗎？',
      '不必。\n現場領取。',
    ])
    expect(document.activeElement).toBe(button('上午場\n要帶工具嗎？'))
    engine.undo()
    expect(engine.getTree()).toBe(before)
    engine.redo()
    button('上午場\n要帶工具嗎？').click()
    expect(field('question').value).toBe('上午場\n要帶工具嗎？')
    input(field('question'), '上午場\n需要工具嗎？')
    expect(findNode(engine.getTree(), 'new-q')?.content).toBe('上午場\n需要工具嗎？')
  })

  it('宿主鎖定祖先時禁止套用，解鎖後保留草稿，切換目標使舊操作失效', () => {
    const { engine, box, input, createItem } = setup()
    const trigger = box.querySelector<HTMLButtonElement>('[data-faq-import-open]')!
    const firstRow = box.querySelector('[data-faq-item]')
    engine.update('root', { locked: true })
    expect(trigger.disabled).toBe(true)
    engine.update('root', { locked: false })
    expect(trigger.disabled).toBe(false)
    expect(box.querySelector('[data-faq-item]')).toBe(firstRow)
    const { dialog, text, apply } = openBatch(box)
    input(text, '時間？\n上午。')
    engine.update('root', { locked: true })
    apply.click()
    expect(createItem).not.toHaveBeenCalled()
    expect(findNode(engine.getTree(), 'group')!.children).toHaveLength(1)
    engine.update('root', { locked: false })
    expect(text.value).toBe('時間？\n上午。')
    expect(apply.disabled).toBe(false)
    engine.select('other')
    expect(dialog.isConnected && dialog.open).toBe(false)
    apply.click()
    expect(createItem).not.toHaveBeenCalled()
  })

  it('產生問答時宿主切換選取，舊對話框不能寫入原群組', () => {
    const { engine, box, input, createItem } = setup()
    const { dialog, text, apply } = openBatch(box)
    input(text, '問一\t答一\n問二\t答二')
    const original = engine.getTree()
    createItem.mockImplementationOnce(({ question, answer }) => {
      engine.select('other')
      return pair('late', question, answer)
    })
    apply.click()
    expect(dialog.isConnected).toBe(false)
    expect(engine.getTree()).toBe(original)
    expect(engine.getSelection()).toBe('other')
  })

  it('宿主產生重複 ID 時可在原草稿重試，文件不會留下半批問答', () => {
    const { engine, box, input, createItem } = setup()
    const { dialog, text, apply } = openBatch(box)
    input(text, '甲問題\n甲答案\n\n乙問題\n乙答案')
    const snapshot = engine.getTree()
    createItem.mockImplementationOnce(({ question, answer }) => pair('first', question, answer))
    apply.click()
    expect(engine.getTree()).toBe(snapshot)
    expect(engine.canUndo()).toBe(false)
    expect(dialog.open).toBe(true)
    expect(text.value).toContain('乙答案')
    apply.click()
    expect(findNode(engine.getTree(), 'group')!.children).toHaveLength(3)
    engine.undo()
    expect(engine.getTree()).toBe(snapshot)
  })

  it('舊引擎仍可逐題新增，批次入口只在能一次復原時出現', () => {
    const { engine, box, button } = setup({ legacy: true })
    expect(box.querySelector('[data-faq-import-open]:not([hidden])')).toBeNull()
    button('新增問答').click()
    expect(engine.getSelection()).toBe('new')
  })

  it('題目清單隨修改、排序及語系更新，返回後恢復焦點', () => {
    const { engine, button, field, input, i18n, revealSelection } = setup()
    button('幾點開始？').click()
    expect(field('question')).toBe(document.activeElement)
    input(field('question'), '幾點報到？')
    input(field('answer'), '九點半開門。\n十點開始。')
    engine.undo()
    expect(field('answer').value).toBe('上午十點。')
    engine.redo()
    expect(field('answer').value).toContain('\n')
    button('返回問答清單').click()
    expect(button('幾點報到？')).toBe(document.activeElement)
    engine.insert('group', pair('extra', '要報名嗎？', '請先報名。'), 0)
    expect(button('要報名嗎？').nextElementSibling).toBe(button('幾點報到？'))
    const row = button('幾點報到？')
    engine.update('other', { content: '其他區塊' })
    expect(button('幾點報到？')).toBe(row)
    expect(document.activeElement).toBe(row)
    i18n.setLocale('en')
    expect(button('Add question')).toBeDefined()
    expect(revealSelection).toHaveBeenCalledTimes(2)
  })

  it('鎖定控制新增或修改，舊選取的欄位與按鈕無法寫入文件', () => {
    const { engine, button, field, input, createItem } = setup()
    engine.update('group', { locked: true })
    const add = button('新增問答')
    expect(add.disabled).toBe(true)
    add.click()
    expect(createItem).not.toHaveBeenCalled()
    engine.update('group', { locked: false })
    add.click()
    expect(engine.getSelection()).toBe('new')
    const q = field('question')
    expect(q.selectionStart).toBe(0)
    expect(q.selectionEnd).toBe(q.value.length)
    engine.update('new-a', { locked: true })
    expect(field('answer').disabled).toBe(true)
    input(field('answer'), 'ignored')
    expect(findNode(engine.getTree(), 'new-a')?.content).toBe('請填寫答案。')
    expect(q.disabled).toBe(false)
    engine.update('new', { locked: true })
    expect(q.disabled).toBe(true)
    engine.update('new', { locked: false })
    engine.select('other')
    const snapshot = engine.getTree()
    input(q, 'outdated')
    add.click()
    expect(createItem).toHaveBeenCalledTimes(1)
    expect(engine.getTree()).toBe(snapshot)
  })
})
