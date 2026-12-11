import { createId, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'
import { componentDisplayName } from './component-name.js'
import {
  openHeadingLevelDialog,
  type HeadingLevelDialogOptions,
  type HeadingLevelReviewResume,
} from './heading-level-dialog.js'
import { subscribeLocale, uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { headingRank, hiddenHeadingContent } from './layer-section.js'
import {
  openControlNameDialog,
  type LinkNameDialogOptions,
  type LinkNameReviewResume,
} from './link-name-dialog.js'
import type { ControlNameKind } from './link-name-review.js'
import { openLinkRepairDialog, type LinkRepairDialogOptions } from './link-repair-dialog.js'
import {
  openPageIdReferenceDialog,
  type PageIdReferenceResume,
} from './page-id-reference-dialog.js'
import { openPageLinkBatchDialog } from './page-link-batch-dialog.js'
import {
  openPageImageAltDialog,
  type PageImageAltDialogOptions,
  type PageImageAltReviewResume,
} from './page-image-alt-dialog.js'
import {
  openPageTextContrastDialog,
  type PageTextContrastReviewResume,
} from './page-text-contrast-dialog.js'
import { pageQualityDialogStyles } from './page-quality-dialog-styles.js'
import { openPageQualityFindingPreview } from './page-quality-finding-preview.js'
import {
  createPageQualityFindingsPanel,
  matchPageQualityFinding,
  pageQualityFindingKey,
  type PageQualityFindingsPoint,
  type PageQualityPreviewEntry,
} from './page-quality-findings-panel.js'
import {
  collectPageQualityFindings,
  comparePageQualityFindings,
  pageQualityFindingIdentity,
  type PageQualityCheck,
  type PageQualityFinding,
  type PageQualityReportRow,
} from './page-quality-findings.js'
import { indexPageQualitySections } from './page-quality-sections.js'
import { pageQualityReviewState } from './page-quality-review-state.js'
import { downloadSpreadsheetText, writeTsvRows } from './spreadsheet-tsv.js'
import { COMPARE_DEVICE_WIDTHS, isViewportWidth } from './viewport-width.js'

export interface PageQualityFindingLocation {
  id: string
  label: string
  device: ResponsiveDevice
  action?: PageQualityFinding['action']
  point: PageQualityFindingsPoint
}

export interface PageQualityFindingNavigation {
  index: number
  labels: readonly string[]
  locate(index: number, device: ResponsiveDevice): PageQualityFindingLocation | undefined
}

export interface PageQualityDialogOptions
  extends
    Omit<LinkRepairDialogOptions, 'onClose'>,
    Pick<
      PageImageAltDialogOptions,
      'acceptsImageAttribute' | 'onReveal' | 'onVisit' | 'onEditSource' | 'onClose'
    > {
  onRevealHeading?: HeadingLevelDialogOptions['onReveal']
  onRevealLinkName?: LinkNameDialogOptions['onReveal']
  onVisitLinkName?: LinkNameDialogOptions['onVisit']
  onVisitIdReference?(id: string, device: ResponsiveDevice, resume: PageIdReferenceResume): void
  onRevealContrast?(
    id: string,
    device: ResponsiveDevice,
    width: number | undefined,
    resume: PageTextContrastReviewResume,
  ): void
  onEditContrastColor?: PageQualityDialogOptions['onRevealContrast']
  getViewportWidth?(): number | null
  onReviewTouchTargets?(widths: readonly [number, number]): void
  onReviewLayout?(widths: readonly [number, number]): void
  focusTouchTargets?: boolean
  focusLayoutReview?: 'overflow' | 'touch'
  initialReviewDevice?: ResponsiveDevice
  onReviewDeviceChange?(device: ResponsiveDevice | undefined): void
  initialHideClearChecks?: boolean
  onHideClearChecksChange?(hide: boolean): void
  headingResume?: HeadingLevelReviewResume
  imageResume?: PageImageAltReviewResume
  contrastResume?: PageTextContrastReviewResume
  linkNameResume?: LinkNameReviewResume
  idReferenceResume?: PageIdReferenceResume
  findingsResume?: PageQualityFindingsPoint
  onVisitFinding?(
    id: string,
    device: ResponsiveDevice,
    point: PageQualityFindingsPoint,
    action?: PageQualityFinding['action'],
    width?: number,
    navigation?: PageQualityFindingNavigation,
  ): void
  takeImageResume?(): PageImageAltReviewResume | undefined
  takeLinkNameResume?(kind?: ControlNameKind): LinkNameReviewResume | undefined
}

const copy = {
  title: ['檢查頁面', 'Review page'],
  reviewDevice: ['檢查裝置', 'Review device'],
  allDevices: ['所有裝置', 'All devices'],
  results: ['檢查結果', 'Check results'],
  findings: ['問題明細', 'Findings'],
  backToSummary: ['返回總覽', 'Back to overview'],
  download: ['下載結果 TSV', 'Download findings TSV'],
  downloaded: ['已開始下載 {n} 筆檢查結果。', 'Download started. Findings: {n}.'],
  downloadFailed: ['無法下載檢查結果，請再試一次。', 'Could not download the findings. Try again.'],
  columnCheck: ['檢查項目', 'Check'],
  columnElement: ['元件', 'Element'],
  columnContext: ['所在區段', 'Location'],
  columnDevices: ['受影響裝置', 'Affected devices'],
  columnDetail: ['問題', 'Finding'],
  columnId: ['元件 ID', 'Component ID'],
  columnChange: ['修正狀態', 'Change status'],
  added: ['新增問題', 'New'],
  resolved: ['已排除', 'Resolved'],
  remaining: ['仍存在', 'Still present'],
  tools: ['量測與工具', 'Measurements and tools'],
  hideClear: ['隱藏 0 筆項目', 'Hide checks with no findings'],
  empty: ['這個範圍沒有已偵測到的問題。', 'No findings for this scope.'],
  close: ['關閉', 'Close'],
  images: ['圖片替代文字', 'Image alternative text'],
  headings: ['標題層級', 'Heading levels'],
  links: ['頁內連結', 'Page links'],
  linkBatch: ['批次更換連結網址', 'Replace link addresses'],
  linkBatchDescription: [
    '按網址或網站來源選擇要更新的連結',
    'Choose links to update by full address or website origin',
  ],
  linkNames: ['連結名稱', 'Link names'],
  buttonNames: ['按鈕名稱', 'Button names'],
  fieldNames: ['表單欄位標籤', 'Form field labels'],
  idReferences: ['標籤與描述參照', 'Label and description references'],
  brokenIdReferences: ['{n} 筆參照待檢查', 'References to review: {n}'],
  duplicateIds: ['重複 HTML ID', 'Duplicate HTML IDs'],
  duplicateIdCount: ['{n} 個元件使用重複的 ID', 'Elements with duplicate IDs: {n}'],
  contrast: ['文字對比', 'Text contrast'],
  layout: ['檢查版面', 'Check layout'],
  touchTargets: ['觸控尺寸', 'Touch targets'],
  touchWidths: ['量測 {first} / {second} px', 'Measure at {first} / {second} px'],
  layoutWidths: ['量測 {first} / {second} px', 'Measure at {first} / {second} px'],
  contrastDescription: ['以畫布寬度或裝置預設量測', 'Use canvas width or a device preset'],
  deviceContrast: [
    '量測 {device}（{width} px）的可見文字',
    'Measure visible text on {device} ({width} px)',
  ],
  missing: ['{n} 張圖片待補描述', 'Images that need a description: {n}'],
  skipped: ['各裝置待檢查的標題', 'Headings to review by device'],
  headingCount: ['{n} 個標題待檢查', 'Headings to review: {n}'],
  broken: ['{n} 處可修復的失效連結', 'Broken links available to repair: {n}'],
  unnamed: ['{n} 個連結待補名稱', 'Links that need a name: {n}'],
  unnamedButtons: ['{n} 個按鈕待補名稱', 'Buttons that need a name: {n}'],
  unnamedFields: ['{n} 個表單欄位待補標籤', 'Form fields that need a label: {n}'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
} as const

type ReviewDevice = ResponsiveDevice | 'all'

/** Summarize the same findings the editor can open and address from this dialog. */
export function openPageQualityDialog(opts: PageQualityDialogOptions): { close(): void } {
  const { mount, engine, i18n, richText } = opts
  const doc = mount.ownerDocument
  const trigger = opts.trigger ?? doc.activeElement
  const uid = `sigil-page-quality-${createId()}`
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-page-quality'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = pageQualityDialogStyles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.tabIndex = -1
  title.id = uid
  dialog.setAttribute('aria-labelledby', uid)
  const closeButton = doc.createElement('button')
  closeButton.type = 'button'
  header.append(title, closeButton)
  const body = doc.createElement('div')
  body.className = 'sigil-quality-body'
  body.tabIndex = -1
  const filters = doc.createElement('div')
  filters.className = 'sigil-quality-filters'
  const deviceField = doc.createElement('label')
  deviceField.className = 'sigil-quality-device'
  const deviceCaption = doc.createElement('span')
  const deviceSelect = doc.createElement('select')
  const deviceOptions = (['all', ...pageDevices] as const).map((device) => {
    const option = doc.createElement('option')
    option.value = device
    deviceSelect.append(option)
    return { device, option }
  })
  deviceSelect.value = pageDevices.find((device) => device === opts.initialReviewDevice) ?? 'all'
  deviceField.append(deviceCaption, deviceSelect)
  const hideClearField = doc.createElement('label')
  hideClearField.className = 'sigil-quality-filter'
  const hideClear = doc.createElement('input')
  hideClear.type = 'checkbox'
  hideClear.checked = opts.initialHideClearChecks ?? false
  const hideClearCaption = doc.createElement('span')
  hideClearField.append(hideClear, hideClearCaption)
  const openFindings = doc.createElement('button')
  openFindings.type = 'button'
  const backToSummary = doc.createElement('button')
  backToSummary.type = 'button'
  backToSummary.hidden = true
  filters.append(deviceField, hideClearField, openFindings, backToSummary)
  const results = doc.createElement('section')
  const resultsTitle = doc.createElement('h3')
  const resultsHeader = doc.createElement('div')
  resultsHeader.className = 'sigil-quality-results-header'
  const download = doc.createElement('button')
  download.type = 'button'
  const downloadStatus = doc.createElement('p')
  downloadStatus.className = 'sigil-quality-download-status'
  downloadStatus.setAttribute('aria-live', 'polite')
  resultsHeader.append(resultsTitle, download)
  const rows = doc.createElement('ul')
  rows.id = uid + '-results'
  hideClear.setAttribute('aria-controls', rows.id)
  const empty = doc.createElement('p')
  empty.className = 'sigil-quality-empty'
  empty.setAttribute('role', 'status')
  results.append(resultsHeader, downloadStatus, rows, empty)
  const tools = doc.createElement('section')
  tools.className = 'sigil-quality-tools'
  const toolsTitle = doc.createElement('h3')
  const toolRows = doc.createElement('ul')
  tools.append(toolsTitle, toolRows)
  body.append(filters, results, tools)
  dialog.append(style, header, body)

  function selectedDevice() {
    return pageDevices.find((device) => device === deviceSelect.value)
  }

  function locale() {
    return (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  }
  function language(): 0 | 1 {
    return /^en(?:-|$)/i.test(locale()) ? 1 : 0
  }
  function t(key: keyof typeof copy) {
    return uiText(i18n, `page_quality.${key}`, copy[key][language()])
  }
  const deviceText = (device: ResponsiveDevice) => uiText(i18n, `device.${device}`, t(device))
  function checkLabel(check: PageQualityCheck) {
    return check === 'images' ? uiText(i18n, 'page_image_alt.title', t(check)) : t(check)
  }

  let root: ReturnType<typeof engine.getTree> | undefined
  let findings: readonly PageQualityFinding[] = []
  const counts = new Map<PageQualityCheck, Record<ReviewDevice, number>>()
  const count = (check: PageQualityCheck, device: ReviewDevice = 'all') =>
    counts.get(check)?.[device] ?? 0
  let child: { close(): void } | undefined
  let closed = false
  let scheduled = false

  function scopedFindings() {
    const device = selectedDevice()
    return device ? findings.filter(({ devices }) => devices.includes(device)) : findings
  }

  const findingsPanel = createPageQualityFindingsPanel({
    doc,
    text: (key, labels) => uiText(i18n, `page_quality.${key}`, labels[language()]),
    checkLabel,
    deviceLabel: deviceText,
    sectionLabel(node) {
      const named =
        node.name?.trim() || attribute(node, 'aria-label')?.trim() || attribute(node, 'id')?.trim()
      const heading =
        !named && node.children?.find((child) => headingRank(child) && !hiddenHeadingContent(child))
      return named || componentDisplayName(heading || node, { i18n, richText })
    },
    richText,
    readRoot: () => engine.getTree(),
    inspect: (tree) => collectPageQualityFindings(tree, { richText, i18n, language: language() }),
    reviewState: () => pageQualityReviewState(engine),
    download(rows, comparison) {
      if (closed || child || !dialog.open || mount.closest('[hidden],[inert]')) return false
      const device = selectedDevice() ?? 'all'
      const report = comparison ? 'comparison' : 'detail'
      return downloadFindings(rows, `sigil-page-findings-${report}-${device}.tsv`)
    },
    resume: opts.findingsResume,
    visit: opts.onVisitFinding && visitFinding,
    preview:
      opts.canvasFrame &&
      ((entries, selected, candidates) => {
        const canvasFrame = opts.canvasFrame
        if (!canvasFrame || closed || child || !dialog.open || mount.closest('[hidden],[inert]'))
          return
        const canvasDevice = opts.getDevice?.()
        child = openPageQualityFindingPreview({
          mount,
          engine,
          canvasFrame,
          i18n,
          entries,
          selected,
          preferredDevice: selectedDevice() ?? canvasDevice,
          canvasDevice,
          canvasWidth: opts.getViewportWidth?.(),
          deviceLabel: deviceText,
          canEdit: !!opts.onVisitFinding,
          onClose(entry, device, width) {
            child = undefined
            if (
              closed ||
              (device && visitFinding(entry.finding, entry.point, candidates, device, width))
            )
              return
            refresh()
            findingsPanel.focusPreview(entry.point)
          },
        })
      }),
  })
  function visitFinding(
    finding: PageQualityFinding,
    point: PageQualityFindingsPoint,
    candidates: readonly PageQualityPreviewEntry[],
    preferred?: ResponsiveDevice,
    width?: number,
  ): boolean {
    if (
      !opts.onVisitFinding ||
      closed ||
      child ||
      !dialog.open ||
      mount.closest('[hidden],[inert]')
    )
      return false
    refresh()
    const current = opts.getDevice?.()
    const scope = selectedDevice()
    const location = findLocation(
      { finding, point },
      indexFindings(findings),
      preferred ?? scope ?? current,
      current,
      preferred ? undefined : scope,
    )
    if (!location) return false
    const index = candidates.findIndex((candidate) => candidate.point.active === point.active)
    const navigation =
      index < 0 || candidates.length < 2
        ? undefined
        : createFindingNavigation(candidates, index, scope)
    close('reveal')
    opts.onVisitFinding(
      location.id,
      location.device,
      point,
      location.action,
      location.device === preferred ? width : undefined,
      navigation,
    )
    return true
  }

  function indexFindings(rows: readonly PageQualityFinding[]) {
    const indexed = new Map<string, PageQualityFinding[]>()
    for (const row of rows) {
      const id = pageQualityFindingIdentity(row)
      const peers = indexed.get(id)
      if (peers) peers.push(row)
      else indexed.set(id, [row])
    }
    return indexed
  }

  function findLocation(
    { finding, point }: PageQualityPreviewEntry,
    indexed: ReturnType<typeof indexFindings>,
    preferred?: ResponsiveDevice,
    current?: ResponsiveDevice,
    scope?: ResponsiveDevice,
  ): PageQualityFindingLocation | undefined {
    const peers = indexed.get(pageQualityFindingIdentity(finding))
    if (!peers) return
    for (const affected of new Set([preferred, current, ...finding.devices])) {
      if (!affected || (scope && affected !== scope) || !finding.devices.includes(affected))
        continue
      const live = peers.find((row) => row.devices.includes(affected))
      if (!live) continue
      const locations = live.locateOn ?? live.devices
      const device =
        [preferred, affected, current, ...locations].find(
          (device) => device && locations.includes(device),
        ) ?? (live.action ? affected : undefined)
      if (!device) continue
      return {
        id: live.id,
        label: live.label || live.id,
        device,
        action: live.action,
        point: {
          ...point,
          active: pageQualityFindingKey(live),
        },
      }
    }
  }

  function createFindingNavigation(
    candidates: readonly PageQualityPreviewEntry[],
    index: number,
    scope: ResponsiveDevice | undefined,
  ): PageQualityFindingNavigation {
    const { query, section, view, baseline, reviewFilter } = candidates[index]!.point
    const matches = matchPageQualityFinding(query, checkLabel, deviceText)
    let cachedTree = engine.getTree()
    let cachedLocale = locale()
    let indexed = indexFindings(candidates.map(({ finding }) => finding))
    let baselineFindings: readonly PageQualityFinding[] | undefined
    return {
      index,
      labels: candidates.map(({ finding }) => finding.label || finding.id),
      locate(position, preferred) {
        const candidate = candidates[position]
        if (!candidate) return
        const tree = engine.getTree()
        if (tree.id !== cachedTree.id) return
        const languageTag = locale()
        if (tree !== cachedTree || languageTag !== cachedLocale) {
          let rows = collectPageQualityFindings(tree, { richText, i18n, language: language() })
          const review = pageQualityReviewState(engine)
          review.reconcile(rows)
          if (view === 'added' && baseline) {
            if (!baselineFindings || languageTag !== cachedLocale)
              baselineFindings = collectPageQualityFindings(baseline, {
                richText,
                i18n,
                language: language(),
              })
            rows = comparePageQualityFindings(baselineFindings, rows).added
          }
          if (section) {
            const sections = indexPageQualitySections(tree, richText)
            rows = rows.filter((row) => sections.includes(section, row.id))
          }
          indexed = indexFindings(
            rows.filter((row) => matches(row) && review.matches(row, reviewFilter, scope)),
          )
          cachedTree = tree
          cachedLocale = languageTag
        }
        return findLocation(candidate, indexed, preferred, preferred, scope)
      },
    }
  }
  findingsPanel.element.id = uid + '-findings'
  openFindings.setAttribute('aria-controls', findingsPanel.element.id)
  body.append(findingsPanel.element)
  let findingsOpener: HTMLElement = openFindings

  function refreshFindings() {
    findingsPanel.setFindings(findings, selectedDevice(), locale())
  }

  function showFindings(show: boolean, active?: string) {
    findingsPanel.element.hidden = !show
    openFindings.hidden = show
    hideClearField.hidden = show
    backToSummary.hidden = !show
    results.hidden = show
    tools.hidden = show || !toolRows.childElementCount
    body.scrollTop = 0
    if (show) {
      refreshFindings()
      findingsPanel.focus(active)
    } else {
      const opener = findingsOpener.closest('[hidden]') ? openFindings : findingsOpener
      opener.focus()
    }
  }

  function makeRow(
    key: PageQualityCheck | 'linkBatch' | 'contrast' | 'layout' | 'touchTargets',
    onOpen: (button: HTMLElement) => void,
    list = rows,
  ) {
    const row = doc.createElement('li')
    row.toggleAttribute('data-measurement', key === 'contrast' || key === 'touchTargets')
    const button = doc.createElement('button')
    button.className = 'sigil-quality-row'
    button.type = 'button'
    button.setAttribute('aria-haspopup', 'dialog')
    const text = doc.createElement('span')
    const label = doc.createElement('strong')
    label.id = `${uid}-${key}`
    const description = doc.createElement('span')
    description.className = 'sigil-quality-description'
    description.id = `${label.id}-description`
    button.setAttribute('aria-labelledby', label.id)
    button.setAttribute('aria-describedby', description.id)
    text.append(label, description)
    button.append(text)
    row.append(button)
    list.append(row)
    button.addEventListener('click', () => {
      if (closed || child || !dialog.open || mount.closest('[hidden],[inert]')) return
      refresh()
      onOpen(button)
    })
    return { row, button, label, description }
  }

  function childOptions(button: HTMLElement) {
    return {
      mount,
      engine,
      i18n,
      richText,
      trigger: button.closest('[hidden]') ? hideClear : button,
      onClose(reason: 'done' | 'dismiss' | 'reveal') {
        child = undefined
        if (closed) return
        if (reason === 'reveal') close('reveal')
        else {
          refresh()
          if (button.closest('[hidden]') && !dialog.contains(doc.activeElement)) hideClear.focus()
        }
      },
    }
  }

  const imageRow = makeRow('images', (button) => openImages(button, opts.takeImageResume?.()))
  function openImages(button: HTMLElement, resume?: PageImageAltReviewResume) {
    const device = selectedDevice()
    child = openPageImageAltDialog({
      ...childOptions(button),
      initialFilter: count('images', device) ? 'missing' : 'all',
      initialDevice: device,
      acceptsImageAttribute: opts.acceptsImageAttribute,
      onReveal: opts.onReveal,
      onVisit: opts.onVisit,
      onEditSource: opts.onEditSource,
      resume,
    })
  }
  const headingRow = makeRow('headings', (button) => openHeadings(button))
  function openHeadings(button: HTMLElement, resume?: HeadingLevelReviewResume) {
    const current = opts.getDevice?.() ?? 'desktop'
    const device =
      selectedDevice() ??
      (count('headings', current)
        ? current
        : (pageDevices.find((item) => count('headings', item)) ?? current))
    child = openHeadingLevelDialog({
      ...childOptions(button),
      device,
      onReveal: opts.onRevealHeading,
      resume,
    })
  }
  const linkRow = makeRow('links', (button) => {
    child = openLinkRepairDialog({
      ...childOptions(button),
      linkPages: opts.linkPages,
      canvasFrame: opts.canvasFrame,
      getDevice: opts.getDevice,
      initialGroupQuery: opts.initialGroupQuery,
      initialGroupDevice: selectedDevice() ?? opts.initialGroupDevice,
    })
  })
  const linkBatchRow =
    engine.updateLinkDestinations &&
    makeRow(
      'linkBatch',
      (button) => {
        child = openPageLinkBatchDialog({
          ...childOptions(button),
          initialDevice: selectedDevice(),
          canvasFrame: opts.canvasFrame,
          getDevice: opts.getDevice,
        })
      },
      toolRows,
    )
  const linkNameRow = makeRow('linkNames', (button) =>
    openControlNames(button, 'link', opts.takeLinkNameResume?.('link')),
  )
  const buttonNameRow = makeRow('buttonNames', (button) =>
    openControlNames(button, 'button', opts.takeLinkNameResume?.('button')),
  )
  const fieldNameRow = makeRow('fieldNames', (button) =>
    openControlNames(button, 'field', opts.takeLinkNameResume?.('field')),
  )
  const idReferenceRow = makeRow('idReferences', (button) => openIdReferences(button))
  const duplicateIdRow = makeRow('duplicateIds', (button) => {
    findingsOpener = button
    findingsPanel.setCheck('duplicateIds', true)
    showFindings(true)
  })
  duplicateIdRow.button.removeAttribute('aria-haspopup')
  duplicateIdRow.button.setAttribute('aria-controls', findingsPanel.element.id)
  function openIdReferences(button: HTMLElement, resume?: PageIdReferenceResume) {
    child = openPageIdReferenceDialog({
      ...childOptions(button),
      device: selectedDevice(),
      getDevice: opts.getDevice,
      onReveal: opts.onVisitIdReference,
      resume,
    })
  }
  function openControlNames(
    button: HTMLElement,
    kind: ControlNameKind,
    resume?: LinkNameReviewResume,
  ) {
    child = openControlNameDialog(
      {
        ...childOptions(button),
        getDevice: opts.getDevice,
        initialDevice: selectedDevice(),
        onReveal: opts.onRevealLinkName,
        onVisit: opts.onVisitLinkName,
        resume: (resume?.kind ?? 'link') === kind ? resume : undefined,
      },
      kind,
    )
  }
  const { canvasFrame, onRevealContrast } = opts
  const contrastRow = canvasFrame && onRevealContrast && makeRow('contrast', openContrast, toolRows)
  function openContrast(button: HTMLElement, resume?: PageTextContrastReviewResume) {
    if (!canvasFrame || !onRevealContrast) return
    child = openPageTextContrastDialog({
      ...childOptions(button),
      canvasFrame,
      getDevice: opts.getDevice,
      initialDevice: selectedDevice(),
      onReveal: onRevealContrast,
      onEditColor: opts.onEditContrastColor,
      resume,
    })
  }
  function makeLayoutRow(
    key: 'layout' | 'touchTargets',
    open: PageQualityDialogOptions['onReviewLayout'],
  ) {
    if (!open) return
    return makeRow(
      key,
      () => {
        const widths = layoutWidths()
        close('reveal')
        open(widths)
      },
      toolRows,
    )
  }
  const touchRow = makeLayoutRow('touchTargets', opts.onReviewTouchTargets)
  const layoutRow = makeLayoutRow('layout', opts.onReviewLayout)
  dialog.toggleAttribute('data-measurement-pair', !!contrastRow && !!touchRow)
  tools.hidden = !toolRows.childElementCount

  function layoutWidths(): readonly [number, number] {
    const device = selectedDevice()
    const currentWidth = opts.getViewportWidth?.()
    const first =
      device &&
      device === opts.getDevice?.() &&
      typeof currentWidth === 'number' &&
      isViewportWidth(currentWidth)
        ? currentWidth
        : COMPARE_DEVICE_WIDTHS[device ?? 'mobile']
    const second = COMPARE_DEVICE_WIDTHS[device && device !== 'mobile' ? 'mobile' : 'tablet']
    return [first, second]
  }
  const headingDetails = doc.createElement('span')
  const headingCounts = doc.createElement('span')
  headingCounts.className = 'sigil-quality-devices'
  headingRow.description.append(headingDetails, headingCounts)

  function translate() {
    const device = selectedDevice()
    const scope = device ?? 'all'
    title.textContent = t('title')
    closeButton.textContent = uiText(i18n, 'app.close', t('close'))
    deviceCaption.textContent = t('reviewDevice')
    hideClearCaption.textContent = t('hideClear')
    openFindings.textContent = t('findings')
    backToSummary.textContent = t('backToSummary')
    resultsTitle.textContent = t('results')
    download.textContent = t('download')
    toolsTitle.textContent = t('tools')
    for (const { device, option } of deviceOptions)
      option.textContent = device === 'all' ? t('allDevices') : deviceText(device)
    imageRow.label.textContent = checkLabel('images')
    imageRow.description.textContent = t('missing').replace('{n}', String(count('images', scope)))
    headingRow.label.textContent = t('headings')
    headingDetails.textContent = device
      ? t('headingCount').replace('{n}', String(count('headings', device)))
      : t('skipped')
    headingCounts.textContent = device
      ? ''
      : pageDevices.map((item) => `${deviceText(item)} ${count('headings', item)}`).join(' · ')
    linkRow.label.textContent = t('links')
    linkRow.description.textContent = t('broken').replace('{n}', String(count('links', scope)))
    if (linkBatchRow) {
      linkBatchRow.label.textContent = t('linkBatch')
      linkBatchRow.description.textContent = t('linkBatchDescription')
    }
    linkNameRow.label.textContent = t('linkNames')
    linkNameRow.description.textContent = t('unnamed').replace(
      '{n}',
      String(count('linkNames', scope)),
    )
    buttonNameRow.label.textContent = t('buttonNames')
    buttonNameRow.description.textContent = t('unnamedButtons').replace(
      '{n}',
      String(count('buttonNames', scope)),
    )
    fieldNameRow.label.textContent = t('fieldNames')
    fieldNameRow.description.textContent = t('unnamedFields').replace(
      '{n}',
      String(count('fieldNames', scope)),
    )
    idReferenceRow.label.textContent = t('idReferences')
    idReferenceRow.description.textContent = t('brokenIdReferences').replace(
      '{n}',
      String(count('idReferences', scope)),
    )
    duplicateIdRow.label.textContent = t('duplicateIds')
    duplicateIdRow.description.textContent = t('duplicateIdCount').replace(
      '{n}',
      String(count('duplicateIds', scope)),
    )
    if (contrastRow) {
      contrastRow.label.textContent = t('contrast')
      contrastRow.description.textContent = device
        ? t('deviceContrast')
            .replace('{device}', () => deviceText(device))
            .replace('{width}', String(COMPARE_DEVICE_WIDTHS[device]))
        : t('contrastDescription')
    }
    if (touchRow || layoutRow) {
      const [first, second] = layoutWidths()
      if (touchRow) {
        touchRow.label.textContent = t('touchTargets')
        touchRow.description.textContent = t('touchWidths')
          .replace('{first}', String(first))
          .replace('{second}', String(second))
      }
      if (layoutRow) {
        layoutRow.label.textContent = t('layout')
        layoutRow.description.textContent = t('layoutWidths')
          .replace('{first}', String(first))
          .replace('{second}', String(second))
      }
    }
    const active = doc.activeElement
    const checks = [
      [imageRow, count('images', scope)],
      [headingRow, count('headings', scope)],
      [linkRow, count('links', scope)],
      [linkNameRow, count('linkNames', scope)],
      [buttonNameRow, count('buttonNames', scope)],
      [fieldNameRow, count('fieldNames', scope)],
      [idReferenceRow, count('idReferences', scope)],
      [duplicateIdRow, count('duplicateIds', scope)],
    ] as const
    download.disabled = !checks.some(([, findings]) => findings > 0)
    if (download.disabled && active === download) deviceSelect.focus({ preventScroll: true })
    for (const [check, findings] of checks) check.row.hidden = hideClear.checked && !findings
    const hasRows = checks.some(([check]) => !check.row.hidden)
    rows.hidden = !hasRows
    const message = hasRows ? '' : t('empty')
    if (empty.textContent !== message) empty.textContent = message
    if (checks.some(([check]) => check.row.hidden && check.row.contains(active))) hideClear.focus()
    if (!findingsPanel.element.hidden) refreshFindings()
  }

  function refresh(force = false) {
    const current = engine.getTree()
    if (closed || (!force && current === root)) return
    findings = collectPageQualityFindings(current, { richText, i18n, language: language() })
    counts.clear()
    for (const { check, devices } of findings) {
      const byDevice = counts.get(check) ?? { all: 0, desktop: 0, tablet: 0, mobile: 0 }
      byDevice.all++
      for (const device of devices) byDevice[device]++
      counts.set(check, byDevice)
    }
    root = current
    downloadStatus.textContent = ''
    translate()
  }
  function downloadFindings(rows: readonly PageQualityReportRow[], filename: string) {
    const comparison = rows.some(({ change }) => change !== undefined)
    const header = [
      t('columnCheck'),
      t('columnElement'),
      t('columnContext'),
      t('columnDevices'),
      t('columnDetail'),
      t('columnId'),
    ]
    if (comparison) header.unshift(t('columnChange'))
    const data = rows.map(({ finding, change }) => {
      const cells = [
        checkLabel(finding.check),
        finding.label || finding.id,
        finding.context,
        finding.devices.map(deviceText).join(' / '),
        finding.detail,
        finding.id,
      ]
      if (comparison) cells.unshift(change ? t(change) : '')
      return cells
    })
    return downloadSpreadsheetText(dialog, writeTsvRows([header, ...data]), filename)
  }
  download.addEventListener('click', () => {
    if (closed || child || !dialog.open || mount.closest('[hidden],[inert]')) return
    refresh()
    const device = selectedDevice()
    const selected = scopedFindings()
    if (!selected.length) return
    const started = downloadFindings(
      selected.map((finding) => ({ finding })),
      `sigil-page-findings-${device ?? 'all'}.tsv`,
    )
    downloadStatus.textContent = started
      ? t('downloaded').replace('{n}', String(selected.length))
      : t('downloadFailed')
  })
  refresh()
  const stop = engine.subscribe((event) => {
    if (child || scheduled || (event.type !== 'tree' && event.type !== 'patch')) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (!child) refresh()
    })
  })
  const stopLocale = subscribeLocale(i18n, () => refresh(true))
  deviceSelect.addEventListener('change', () => {
    downloadStatus.textContent = ''
    translate()
    opts.onReviewDeviceChange?.(selectedDevice())
  })
  hideClear.addEventListener('change', () => {
    translate()
    opts.onHideClearChecksChange?.(hideClear.checked)
  })
  openFindings.addEventListener('click', () => {
    findingsOpener = openFindings
    findingsPanel.setCheck()
    showFindings(true)
  })
  backToSummary.addEventListener('click', () => showFindings(false))

  function close(reason: 'done' | 'dismiss' | 'reveal') {
    if (closed) return
    closed = true
    stop()
    stopLocale()
    child?.close()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (
      reason !== 'reveal' &&
      trigger instanceof HTMLElement &&
      trigger.isConnected &&
      !trigger.closest('[inert],[hidden]')
    )
      trigger.focus({ preventScroll: true })
    opts.onClose?.(reason)
  }
  closeButton.addEventListener('click', () => close('done'))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!findingsPanel.element.hidden) showFindings(false)
    else close('done')
  })
  dialog.addEventListener('close', () => close('done'))
  mount.append(dialog)
  dialog.showModal()
  if (opts.findingsResume) showFindings(true, opts.findingsResume.active)
  else if (opts.headingResume) openHeadings(headingRow.button, opts.headingResume)
  else if (opts.imageResume) openImages(imageRow.button, opts.imageResume)
  else if (opts.contrastResume && contrastRow) openContrast(contrastRow.button, opts.contrastResume)
  else if (opts.idReferenceResume) openIdReferences(idReferenceRow.button, opts.idReferenceResume)
  else if (opts.linkNameResume) {
    const kind = opts.linkNameResume.kind ?? 'link'
    const row = kind === 'field' ? fieldNameRow : kind === 'button' ? buttonNameRow : linkNameRow
    openControlNames(row.button, kind, opts.linkNameResume)
  } else {
    const report = opts.focusLayoutReview ?? (opts.focusTouchTargets ? 'touch' : undefined)
    const row = report === 'overflow' ? layoutRow : report === 'touch' ? touchRow : undefined
    ;(row?.button ?? title).focus()
  }
  return { close: () => close('dismiss') }
}
