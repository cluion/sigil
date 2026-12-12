import type { SigilDoc } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { planClassRename, readClassRenameScope } from '../src/class-rename.js'
import { renameStylesheetSelectors } from '../src/stylesheet-search.js'

const escape = (name: string) => name.replace(/[: ]/gu, (character) => '\\' + character)

describe('renaming a page class', () => {
  it('updates selector tokens and exact class attributes without changing declarations or lookalikes', () => {
    const source = [
      '/* .old */',
      '.older { --snippet: { .old {} }; content: ".old" }',
      '@supports selector(.old) { .old {} }',
      '@scope (.old) to (:not(.old)) {',
      '  .\\6f ld, [class~="old"], [CLASS="old keep" s], [class~="old keep"] {}',
      '}',
    ].join('\r\n')
    const authored = [{ before: 'old keep', after: 'winter:card keep' }]
    const result = renameStylesheetSelectors(source, 'old', 'winter:card', authored, escape)
    expect(result).toMatchObject({
      rules: [
        '/* .old */',
        '.older { --snippet: { .old {} }; content: ".old" }',
        '@supports selector(.old) { .winter\\:card {} }',
        '@scope (.winter\\:card) to (:not(.winter\\:card)) {',
        '  .winter\\:card, [class~="winter\\:card"], [CLASS="winter\\:card\\ keep" s], [class~="old keep"] {}',
        '}',
      ].join('\r\n'),
      count: 6,
    })
    if ('issue' in result) throw new Error(result.issue)
    expect(
      result.selectors.map(({ start, end, line, context, replacements }) => ({
        line,
        context,
        prelude: source.slice(start, end).trimEnd(),
        tokens: replacements.map(({ start, end }) => source.slice(start, end)),
      })),
    ).toEqual([
      {
        line: 3,
        context: '@supports selector(.old)',
        prelude: '.old',
        tokens: ['.old'],
      },
      {
        line: 4,
        context: undefined,
        prelude: '@scope (.old) to (:not(.old))',
        tokens: ['.old', '.old'],
      },
      {
        line: 5,
        context: '@scope (.old) to (:not(.old))',
        prelude: '.\\6f ld, [class~="old"], [CLASS="old keep" s], [class~="old keep"]',
        tokens: ['.\\6f ld', 'old', 'old keep'],
      },
    ])
  })

  it('blocks an affected pattern selector and an existing target selector', () => {
    const authored = [{ before: 'old kept', after: 'new kept' }]
    for (const selector of ['[class^="old"]', '[class~="OLD" i]', '[class="new kept"]']) {
      expect(renameStylesheetSelectors(selector + ' {}', 'old', 'new', authored, escape)).toEqual({
        issue: 'attribute',
      })
    }
    expect(renameStylesheetSelectors('.new {}', 'old', 'new', authored, escape)).toEqual({
      issue: 'used',
    })
    expect(renameStylesheetSelectors('[class$="kept"] {}', 'old', 'new', authored, escape)).toEqual(
      {
        rules: '[class$="kept"] {}',
        count: 0,
        selectors: [],
      },
    )
  })

  it('rejects a rename if any matching component is protected by an ancestor', () => {
    const snapshot: SigilDoc = {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        className: 'old',
        children: [
          {
            id: 'container',
            type: 'section',
            locked: true,
            children: [{ id: 'copy', type: 'text', attributes: { CLASS: 'old keep' } }],
          },
        ],
      },
      stylesheets: [{ id: 'theme', rules: '.old {}' }],
    }
    const scope = readClassRenameScope(snapshot.root, 'old')
    expect(scope.targets.map(({ path }) => path.map(({ id }) => id))).toEqual([
      ['page'],
      ['page', 'container', 'copy'],
    ])
    expect(scope.targets.map(({ locked }) => locked)).toEqual([false, true])
    expect(planClassRename(snapshot, scope, 'old', 'new', escape)).toEqual({ issue: 'locked' })
  })
})
