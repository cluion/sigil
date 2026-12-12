import { describe, expect, it, vi } from 'vitest'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { ActivityBackupError, readActivityBackup } from '../resources/js/activity-backup'

function file(text: string) {
  return new File([text], 'workshop-backup.json')
}

function read(doc: SigilDoc) {
  return readActivityBackup(file(JSON.stringify(doc, null, 2)), 1048576)
}

function text(id: string, content: string, tagName?: string): ComponentNode {
  return { id, type: 'text', tagName, content }
}

const simple: SigilDoc = { version: 1, root: text('title', '文案「✨」', 'h1') }

describe('readActivityBackup', () => {
  it('reads a UTF-8 BOM backup without changing the document or fetching its images', async () => {
    const doc: SigilDoc = {
      version: 1,
      meta: { title: '舊名稱', language: 'zh-Hant-TW', direction: 'ltr' },
      root: {
        id: 'root',
        type: 'section',
        children: [
          text('h1', '頁首', 'h1'),
          { ...text('activity-title', '展覽', 'h1'), children: [text('season', '｜冬季', 'span')] },
          text('empty', ' ', 'h2'),
          text('intro', '導覽', 'h2'),
          { ...text('details', '活動', 'h2'), children: [text('detail-span', '資訊', 'span')] },
          text('faq', '常見問題', 'h2'),
          text('more', '其他', 'h2'),
          {
            id: 'picture',
            type: 'section',
            tagName: 'picture',
            style: { display: 'contents' },
            attributes: { 'data-mobile-picture': 'v1' },
            children: [
              {
                id: 'phone',
                type: 'section',
                tagName: 'source',
                attributes: {
                  'data-mobile-image': 'v1',
                  media: '(max-width: 480px)',
                  srcset: '/phone.webp',
                },
              },
              { id: 'cover', type: 'image', attributes: { src: 'https://example.com/cover.webp' } },
            ],
          },
        ],
      },
      stylesheets: [{ id: 'theme', rules: 'h1 { color: navy }' }],
    }
    const fetch = vi.spyOn(globalThis, 'fetch')
    try {
      const backup = await readActivityBackup(
        file('\ufeff' + JSON.stringify(doc, null, 2)),
        1048576,
      )
      expect(backup).toEqual({
        doc: JSON.parse(JSON.stringify(doc)),
        title: '展覽｜冬季',
        componentCount: 13,
        imageCount: 1,
        headings: ['導覽', '活動資訊', '常見問題'],
      })
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      fetch.mockRestore()
    }
  })

  it('uses the first nonblank h1, then metadata, then an unnamed activity title', async () => {
    const noHeading = { version: 1 as const, root: text('activity-title', ' ', 'h1') }
    expect((await read(simple)).title).toBe('文案「✨」')
    expect((await read({ ...noHeading, meta: { title: '  期末展  ' } })).title).toBe('期末展')
    expect(await read(noHeading)).toMatchObject({ title: '活動頁', headings: [] })
  })

  it('preserves a legacy indented download above the compact limit across read chunks', async () => {
    const note = '紙  票\n  第二列含有引號"、反斜線\\ 及插圖 🎟️'
    let root: ComponentNode = {
      id: 'event',
      type: 'section',
      children: Array.from({ length: 220 }, (_, i) => text('note-' + i, note)),
    }
    for (let i = 0; i < 29; i++) root = { id: 'section-' + i, type: 'section', children: [root] }
    const doc = { version: 1 as const, root }
    const limit = new TextEncoder().encode(JSON.stringify(doc)).length
    const indented = file('\ufeff' + JSON.stringify(doc, null, 2))
    expect(indented.size).toBeGreaterThan(65536)
    expect(indented.size).toBeGreaterThan(limit * 2 + 3)
    const result = await readActivityBackup(indented, limit)
    expect(result.doc).toEqual(JSON.parse(JSON.stringify(doc)))
    await expect(readActivityBackup(indented, limit - 1)).rejects.toThrow('大小上限')
  })

  it.each([
    ['{"value": "unterminated}', '有效的 UTF-8 JSON'],
    [JSON.stringify({ revision: 1, doc: simple }), '下載內容備份'],
    [JSON.stringify({ ...simple, version: 2 }), '不支援這份備份的版本'],
    [JSON.stringify({ version: 1, root: { id: 'x', type: '未知元件' } }), '不符合活動頁格式'],
    [
      JSON.stringify({ version: 1, root: text('x', String.fromCharCode(0xd800)) }),
      '不符合活動頁格式',
    ],
  ])('reports invalid input with a user-facing reason (%s)', async (input, message) => {
    await expect(readActivityBackup(file(input), 4096)).rejects.toThrow(message)
  })

  it('keeps invalid JSON invalid after removing line indentation', async () => {
    const input =
      '{"version":1,"root":{"id":"x","type":"text","content":"hello\n' +
      ' '.repeat(65536) +
      'world"}}'
    await expect(readActivityBackup(file(input), 1024)).rejects.toThrow('有效的 UTF-8 JSON')
  })

  it('stops reading a superseded backup before starting the next chunk', async () => {
    const input = file('{\n' + ' '.repeat(100000) + '}')
    const controller = new AbortController()
    const original = input.slice.bind(input)
    const slice = vi.spyOn(input, 'slice').mockImplementation((...args) => {
      controller.abort()
      return original(...args)
    })
    await expect(readActivityBackup(input, 1024, controller.signal)).rejects.toThrow('已取消讀取')
    expect(slice).toHaveBeenCalledTimes(1)
    const read = vi.spyOn(input, 'arrayBuffer')
    await expect(readActivityBackup(input, 1048576, controller.signal)).rejects.toThrow(
      '已取消讀取',
    )
    expect(read).not.toHaveBeenCalled()
  })

  it('rejects corrupt UTF-8 instead of replacing bytes in activity text', async () => {
    const input = new File(
      ['{"version":1,"root":{"id":"x","type":"text","content":"', new Uint8Array([0xc0]), '"}}'],
      'bad.json',
    )
    await expect(readActivityBackup(input, 1024)).rejects.toThrow('UTF-8')
  })

  it('reports unavailable files and rejects oversized files before reading them', async () => {
    const input = file(' ')
    vi.spyOn(input, 'arrayBuffer').mockRejectedValue(new Error('read failed'))
    await expect(readActivityBackup(input, 1024)).rejects.toThrow('無法讀取檔案')
    const oversized = file(' '.repeat(50000))
    const slice = vi.spyOn(oversized, 'slice')
    await expect(readActivityBackup(oversized, 256)).rejects.toBeInstanceOf(ActivityBackupError)
    expect(slice).not.toHaveBeenCalled()
  })
})
