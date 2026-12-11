import { describe, expect, it } from 'vitest'
import { createI18n, type ComponentNode } from '@cluion/sigil-core'
import {
  componentReportLocation,
  repeatedComponentLocations,
  reportLocationText,
} from '../src/component-report-location.js'
import {
  compareTextWrapping,
  renderTextWrapReport,
  type TextWrapPane,
} from '../src/device-compare-wrap-report.js'
import {
  createLayoutIssueMarks,
  layoutIssueReviewLabels,
} from '../src/device-compare-issue-marks.js'
import { parseViewportSearch } from '../src/device-compare-viewport-search.js'
import { indexLayerSections } from '../src/layer-section.js'
import { createPageTextLocations } from '../src/page-text-locations.js'
import { searchPageText } from '../src/page-text-search.js'

describe('component paths in layout reports', () => {
  it('combines authored ancestors and heading context, and separates identical siblings across previews', () => {
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [
        {
          id: 'section',
          name: 'Register',
          type: 'section',
          children: [
            { id: 'heading', type: 'text', tagName: 'h2', content: 'Evening workshop' },
            { id: 'one', type: 'button', content: 'Join' },
            { id: 'two', type: 'button', content: 'Join' },
            { id: 'info', type: 'text', tagName: 'a', attributes: { id: 'workshop-info' } },
          ],
        },
      ],
    }
    const sections = indexLayerSections(root).sections
    const model = new Map<
      string,
      { node: ComponentNode; parentId?: string; siblingIndex: number }
    >()
    function index(node: ComponentNode, siblingIndex = 0, parentId?: string) {
      model.set(node.id, { node, siblingIndex, parentId })
      node.children?.forEach((child, position) => index(child, position, node.id))
    }
    index(root)
    function location(id: string) {
      return componentReportLocation(id, (key) => model.get(key), sections.get(id))
    }
    const one = { id: 'one', name: 'Join', location: location('one') }
    const two = { id: 'two', name: 'Join', location: location('two') }
    const position = (number: string) => `Layer position ${number}`
    expect(reportLocationText(one, repeatedComponentLocations([one, one]), position)).toBe(
      'Register › Evening workshop',
    )
    const repeated = repeatedComponentLocations([one, two, one, two])
    expect(reportLocationText(one, repeated, position)).toBe(
      'Register › Evening workshop · Layer position 1.2',
    )
    expect(reportLocationText(two, repeated, position)).toBe(
      'Register › Evening workshop · Layer position 1.3',
    )
    expect(location('info').path).toBe('Register › Evening workshop › #workshop-info')
  })

  it('filters wrapping by section and includes a matching path in the recheck and TSV', () => {
    const copy = [
      {
        id: 'morning',
        name: 'Schedule',
        text: 'Dates',
        location: { path: 'Morning', position: '1' },
      },
      {
        id: 'evening',
        name: 'Schedule',
        text: 'Dates',
        location: { path: 'Evening', position: '2' },
      },
    ]
    const first = {
      label: 'Mobile · 375 × 350 px',
      device: 'Mobile',
      width: 375,
      height: 350,
      fixedHeight: 350,
      measurements: copy.map((entry) => ({ ...entry, lines: 2 })),
    }
    const second = {
      label: 'Mobile · 375 × 650 px',
      device: 'Mobile',
      width: 375,
      height: 650,
      fixedHeight: 650,
      measurements: copy.map((entry) => ({ ...entry, lines: 3 })),
    }
    const mount = document.createElement('div')
    const report = renderTextWrapReport({
      mount,
      i18n: createI18n({ zh: {}, en: {} }, 'en'),
      searchTerms: parseViewportSearch('３７５ × ６５０ px 375x350 evening'),
      comparison: compareTextWrapping([first, second]),
      review: { id: 'evening', name: 'Schedule', panes: [] },
    })
    expect(mount.querySelector('tbody')?.textContent).toContain('Evening')
    expect(mount.querySelector('tbody')?.textContent).not.toContain('Morning')
    expect(report.firstResult?.getAttribute('aria-description')).toBe('Evening')
    expect(report.reviewFocus?.textContent).toContain('Evening')
    const rows = report.download?.().split(/\r?\n/u) ?? []
    expect(rows[0]).toMatch(
      /\tComponent path\tFirst viewport height \(px\)\tSecond viewport height \(px\)$/,
    )
    expect(rows.filter((row) => row.endsWith('\tEvening\t350\t650'))).toHaveLength(2)
  })

  it('keeps text review progress across auto-height changes and reopens changed text', () => {
    const marks = createLayoutIssueMarks()
    const mount = document.createElement('div')
    const first: TextWrapPane = {
      label: 'Desktop · 1024 px',
      device: 'Desktop',
      width: 1024,
      height: 659,
      measurements: [{ id: 'guide', name: 'Guide', text: 'Meeting at ten', lines: 1 }],
    }
    const second: TextWrapPane = {
      label: 'Mobile · 375 px',
      device: 'Mobile',
      width: 375,
      height: 659,
      measurements: [{ id: 'guide', name: 'Guide', text: 'Meeting at ten', lines: 2 }],
    }
    const render = (panes: readonly TextWrapPane[]) =>
      renderTextWrapReport({
        mount,
        i18n: createI18n({ zh: {}, en: {} }, 'en'),
        searchTerms: parseViewportSearch(''),
        comparison: compareTextWrapping(panes),
        reviewProgress: {
          marks,
          filter: 'all',
          label: (key) => layoutIssueReviewLabels[key][1],
          onToggle() {},
        },
      })
    render([first, second])
    const mark = mount.querySelector<HTMLButtonElement>('button[aria-label="Mark Guide reviewed"]')
    expect(mark).not.toBeNull()
    mark?.click()
    const resized = render([{ ...second, height: 660 }, first])
    expect(resized.reviewCounts).toEqual({ all: 1, pending: 0, reviewed: 1 })
    expect(resized.download?.()).toContain('Meeting at ten')
    expect(resized.copyText?.('')).toContain('Reviewed')
    expect(render([{ ...second, fixedHeight: 660 }, first]).reviewCounts?.reviewed).toBe(0)

    const changed = {
      ...second,
      measurements: second.measurements.map((item) => ({ ...item, text: 'Meeting at noon' })),
    }
    expect(render([first, changed]).reviewCounts).toEqual({ all: 1, pending: 1, reviewed: 0 })
  })
})

describe('text search locations', () => {
  it('groups matching headings and text under the heading on their reveal device', () => {
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [
        { id: 'main', type: 'text', tagName: 'h2', content: '場次', hiddenOn: ['mobile'] },
        {
          id: 'narrow',
          type: 'text',
          tagName: 'h2',
          content: '手機場次',
          hiddenOn: ['desktop', 'tablet'],
        },
        { id: 'shared', type: 'button', content: '查看場次' },
        { id: 'mobile-only', type: 'button', content: '手機場次', hiddenOn: ['desktop', 'tablet'] },
      ],
    }
    const locate = createPageTextLocations(root)
    const matches = searchPageText(root, '場次', { devices: ['desktop', 'tablet', 'mobile'] })
    const desktop = locate(matches, 'desktop')
    expect(desktop.chapterFor('main')).toBe('main')
    expect(desktop.chapterFor('shared')).toBe('main')
    expect(desktop.chapterFor('narrow')).toBe('narrow')
    expect(desktop.chapterFor('mobile-only')).toBe('narrow')
    expect(desktop.componentPath('shared', String)).toBe('場次')
    const mobile = locate(matches, 'mobile')
    expect(mobile.chapterFor('shared')).toBe('narrow')
    expect(mobile.componentPath('shared', String)).toBe('手機場次')
    expect(mobile.chapterFor('main')).toBe('main')
  })
})
