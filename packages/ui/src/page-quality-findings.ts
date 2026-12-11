import type { ComponentNode, I18n, ResponsiveDevice, RichTextResolver } from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'
import { inspectHeadingLevels } from './heading-level-review.js'
import { uiText } from './i18n.js'
import { inspectControlNames } from './link-name-review.js'
import { inspectLinkRepairs, linkRepairSourceDevices } from './link-repair.js'
import { inspectPageIdReferences } from './page-id-references.js'
import { collectPageImageAlts, pageImageAltGroup } from './page-image-alt.js'

const details = {
  missingAlt: ['缺少替代文字', 'Missing alternative text'],
  blankAlt: ['替代文字只有空白', 'Alternative text contains only whitespace'],
  imageName: ['圖片需提供連結或按鈕名稱', 'The image needs to provide the link or button name'],
  heading: [
    'H{level} 跳級，建議 H{suggested}',
    'Heading level skips to H{level}, suggested H{suggested}',
  ],
  missingAnchor: ['找不到錨點 {anchor}', 'Anchor {anchor} was not found'],
  hiddenAnchor: [
    '錨點 {anchor} 在受影響裝置上無法顯示',
    'Anchor {anchor} is hidden on the affected devices',
  ],
  text: ['補上可見名稱', 'Add a visible name'],
  'aria-label': ['補上無障礙名稱', 'Add an accessible name'],
  locked: ['已鎖定', 'Locked'],
  partial: ['在畫布核對受影響裝置上的名稱', 'Check the name on the affected devices'],
  reference: ['檢查名稱參照', 'Review name references'],
  manual: ['在畫布核對', 'Review on canvas'],
  missing: ['{attribute} 找不到 ID「{token}」', '{attribute} refers to missing ID “{token}”'],
  ambiguous: [
    '{attribute} 指向重複的 ID「{token}」',
    '{attribute} refers to duplicate ID “{token}”',
  ],
  'not-labelable': ['{attribute} 無法標記 ID「{token}」', '{attribute} cannot label ID “{token}”'],
  duplicateId: ['ID「{token}」由 {count} 個元件共用', '{count} elements share ID “{token}”'],
  hiddenOnAll: ['所有裝置皆隱藏', 'Hidden on all devices'],
} as const

const names = { link: 'linkNames', button: 'buttonNames', field: 'fieldNames' } as const

export const pageQualityChecks = [
  'images',
  'headings',
  'links',
  'linkNames',
  'buttonNames',
  'fieldNames',
  'idReferences',
  'duplicateIds',
] as const
export type PageQualityCheck = (typeof pageQualityChecks)[number]

export interface PageQualityFinding {
  check: PageQualityCheck
  id: string
  subject?: string
  label: string
  context: string
  devices: readonly ResponsiveDevice[]
  locateOn?: readonly ResponsiveDevice[]
  action?: 'anchor'
  detail: string
  /** Language-independent values that distinguish a changed finding from a relabeled one. */
  reviewRevision?: readonly (string | number | boolean | undefined)[]
}

export function pageQualityFindingIdentity({ check, id, subject }: PageQualityFinding) {
  return JSON.stringify([check, id, subject])
}

function findingDevices(reference: readonly PageQualityFinding[]) {
  const present = new Map<string, Set<ResponsiveDevice>>()
  for (const finding of reference) {
    const key = pageQualityFindingIdentity(finding)
    const devices = present.get(key) ?? new Set<ResponsiveDevice>()
    for (const device of finding.devices) devices.add(device)
    present.set(key, devices)
  }
  return present
}

function filterFindingDevices(
  candidates: readonly PageQualityFinding[],
  reference: ReadonlyMap<string, Set<ResponsiveDevice>>,
  match: boolean,
) {
  const difference: PageQualityFinding[] = []
  for (const finding of candidates) {
    const existing = reference.get(pageQualityFindingIdentity(finding))
    const devices = finding.devices.filter((device) => (existing?.has(device) ?? false) === match)
    if (devices.length) difference.push({ ...finding, devices })
  }
  return difference
}

export function comparePageQualityFindings(
  baseline: readonly PageQualityFinding[],
  current: readonly PageQualityFinding[],
) {
  const existing = findingDevices(baseline)
  return {
    added: filterFindingDevices(current, existing, false),
    resolved: filterFindingDevices(baseline, findingDevices(current), false),
    remaining: filterFindingDevices(current, existing, true),
  }
}

export type PageQualityFindingChange = keyof ReturnType<typeof comparePageQualityFindings>

export interface PageQualityReportRow {
  finding: PageQualityFinding
  change?: PageQualityFindingChange
}

/** Use the child reviewers' issue rules for both the overview and the downloaded findings. */
export function collectPageQualityFindings(
  root: ComponentNode,
  options: { language: 0 | 1; i18n?: I18n; richText?: Pick<RichTextResolver, 'supports'> },
): PageQualityFinding[] {
  const { i18n, language, richText } = options
  function t(key: keyof typeof details, values: Record<string, string | number> = {}) {
    return uiText(i18n, `page_quality.finding_${key}`, details[key][language]).replace(
      /\{(\w+)\}/g,
      (match, key: string) => (Object.hasOwn(values, key) ? String(values[key]) : match),
    )
  }
  const withLock = (message: string, locked: boolean) =>
    locked ? `${message} · ${t('locked')}` : message
  const findings: PageQualityFinding[] = []
  for (const image of collectPageImageAlts(root, { richText, i18n })) {
    if (pageImageAltGroup(image) !== 'missing') continue
    const issue =
      image.status === 'needs-name'
        ? 'imageName'
        : image.status === 'blank'
          ? 'blankAlt'
          : 'missingAlt'
    findings.push({
      check: 'images',
      id: image.id,
      subject: issue === 'imageName' ? 'control-name' : 'alt',
      label: image.name,
      context: image.path,
      devices: image.visibleOn ?? pageDevices,
      detail: withLock(t(issue), image.locked),
      reviewRevision: [
        issue,
        image.locked,
        image.src,
        image.srcset,
        image.sizes,
        ...image.pictureSources.flatMap(({ srcset, media, sizes, type }) => [
          srcset,
          media,
          sizes,
          type,
        ]),
      ],
    })
  }

  const headings = new Map<string, PageQualityFinding & { devices: ResponsiveDevice[] }>()
  for (const device of pageDevices) {
    for (const issue of inspectHeadingLevels(root, device, richText).issues) {
      const { id, level, title, section, suggestedLevel, editable } = issue
      const key = JSON.stringify([id, level, title, section, suggestedLevel, editable])
      const match = headings.get(key)
      if (match) match.devices.push(device)
      else {
        const message = t('heading', { level, suggested: suggestedLevel })
        headings.set(key, {
          check: 'headings',
          id,
          label: title,
          context: section ?? '',
          devices: [device],
          detail: editable ? message : `${message} · ${t('manual')}`,
          reviewRevision: [level, suggestedLevel, editable],
        })
      }
    }
  }
  for (const finding of headings.values()) findings.push(finding)

  for (const group of inspectLinkRepairs(root, richText).groups) {
    const detail = t(group.reason === 'missing' ? 'missingAnchor' : 'hiddenAnchor', {
      anchor: `#${group.fragment}`,
    })
    for (const source of group.sources) {
      const { id, label, context, locked } = source
      findings.push({
        check: 'links',
        id,
        subject: group.fragment,
        label,
        context,
        devices: linkRepairSourceDevices(group, source),
        detail: withLock(detail, locked),
        reviewRevision: [group.reason, locked],
      })
    }
  }

  const controls = inspectControlNames(root, richText)
  for (const kind of ['link', 'button', 'field'] as const) {
    for (const { id, name, context, devices, repair } of controls[kind])
      findings.push({
        check: names[kind],
        id,
        label: name,
        context,
        devices,
        detail: t(repair),
        reviewRevision: [repair],
      })
  }
  const idReport = inspectPageIdReferences(root, { richText, i18n })
  for (const {
    source,
    label,
    path,
    devices,
    reason,
    attribute,
    key,
    token,
    locked,
  } of idReport.issues) {
    findings.push({
      check: 'idReferences',
      id: source.id,
      subject: JSON.stringify([key, token]),
      label,
      context: path,
      devices,
      detail: withLock(t(reason, { attribute, token }), locked),
      reviewRevision: [reason, locked],
    })
  }
  for (const entries of idReport.duplicateTargets) {
    for (const target of entries) {
      const detail = t('duplicateId', { token: target.id, count: entries.length })
      findings.push({
        check: 'duplicateIds',
        id: target.node.id,
        subject: target.id,
        label: target.label,
        context: target.path,
        devices: pageDevices,
        locateOn: target.visibleOn,
        reviewRevision: [entries.length, target.locked, ...target.visibleOn],
        ...(!target.locked && { action: 'anchor' }),
        detail: withLock(
          target.visibleOn.length ? detail : `${detail} · ${t('hiddenOnAll')}`,
          target.locked,
        ),
      })
    }
  }
  return findings
}
