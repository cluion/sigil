import { createId, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'
import {
  openHeadingLevelDialog,
  type HeadingLevelDialogOptions,
  type HeadingLevelReviewResume,
} from './heading-level-dialog.js'
import { inspectHeadingLevels } from './heading-level-review.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  openControlNameDialog,
  type LinkNameDialogOptions,
  type LinkNameReviewResume,
} from './link-name-dialog.js'
import { inspectControlNames, type ControlNameKind } from './link-name-review.js'
import { openLinkRepairDialog, type LinkRepairDialogOptions } from './link-repair-dialog.js'
import { inspectLinkRepairs, linkRepairSourceDevices } from './link-repair.js'
import {
  openPageIdReferenceDialog,
  type PageIdReferenceResume,
} from './page-id-reference-dialog.js'
import { inspectPageIdReferences } from './page-id-references.js'
import { openPageLinkBatchDialog } from './page-link-batch-dialog.js'
import {
  openPageImageAltDialog,
  type PageImageAltDialogOptions,
  type PageImageAltReviewResume,
} from './page-image-alt-dialog.js'
import { collectPageImageAlts, pageImageAltGroup } from './page-image-alt.js'
import {
  openPageTextContrastDialog,
  type PageTextContrastReviewResume,
} from './page-text-contrast-dialog.js'
import { pageQualityDialogStyles } from './page-quality-dialog-styles.js'
import { COMPARE_DEVICE_WIDTHS, isViewportWidth } from './viewport-width.js'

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
  takeImageResume?(): PageImageAltReviewResume | undefined
  takeLinkNameResume?(kind?: ControlNameKind): LinkNameReviewResume | undefined
}

const copy = {
  title: ['檢查頁面', 'Review page'],
  reviewDevice: ['檢查裝置', 'Review device'],
  allDevices: ['所有裝置', 'All devices'],
  results: ['檢查結果', 'Check results'],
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

function countByDevice(items: Iterable<readonly ResponsiveDevice[]>): Record<ReviewDevice, number> {
  const counts = { all: 0, desktop: 0, tablet: 0, mobile: 0 }
  for (const devices of items) {
    counts.all++
    for (const device of devices) counts[device]++
  }
  return counts
}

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
  filters.append(deviceField, hideClearField)
  const results = doc.createElement('section')
  const resultsTitle = doc.createElement('h3')
  const rows = doc.createElement('ul')
  rows.id = uid + '-results'
  hideClear.setAttribute('aria-controls', rows.id)
  const empty = doc.createElement('p')
  empty.className = 'sigil-quality-empty'
  empty.setAttribute('role', 'status')
  results.append(resultsTitle, rows, empty)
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

  let root: ReturnType<typeof engine.getTree> | undefined
  let images = countByDevice([])
  let links = countByDevice([])
  let unnamed = countByDevice([])
  let unnamedButtons = countByDevice([])
  let unnamedFields = countByDevice([])
  let idReferences = countByDevice([])
  const headings = new Map<ResponsiveDevice, number>()
  let child: { close(): void } | undefined
  let closed = false
  let scheduled = false

  function makeRow(
    key:
      | 'images'
      | 'headings'
      | 'links'
      | 'linkBatch'
      | 'linkNames'
      | 'buttonNames'
      | 'fieldNames'
      | 'idReferences'
      | 'contrast'
      | 'layout'
      | 'touchTargets',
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
      initialFilter: images[device ?? 'all'] ? 'missing' : 'all',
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
      (headings.get(current)
        ? current
        : (pageDevices.find((item) => headings.get(item)) ?? current))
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
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const language = /^en(?:-|$)/i.test(locale) ? 1 : 0
    const t = (key: keyof typeof copy) => uiText(i18n, `page_quality.${key}`, copy[key][language])
    const deviceText = (device: ResponsiveDevice) => uiText(i18n, `device.${device}`, t(device))
    const device = selectedDevice()
    const scope = device ?? 'all'
    title.textContent = t('title')
    closeButton.textContent = uiText(i18n, 'app.close', t('close'))
    deviceCaption.textContent = t('reviewDevice')
    hideClearCaption.textContent = t('hideClear')
    resultsTitle.textContent = t('results')
    toolsTitle.textContent = t('tools')
    for (const { device, option } of deviceOptions)
      option.textContent = device === 'all' ? t('allDevices') : deviceText(device)
    imageRow.label.textContent = uiText(i18n, 'page_image_alt.title', t('images'))
    imageRow.description.textContent = t('missing').replace('{n}', String(images[scope]))
    headingRow.label.textContent = t('headings')
    headingDetails.textContent = device
      ? t('headingCount').replace('{n}', String(headings.get(device) ?? 0))
      : t('skipped')
    headingCounts.textContent = device
      ? ''
      : pageDevices.map((item) => `${deviceText(item)} ${headings.get(item) ?? 0}`).join(' · ')
    linkRow.label.textContent = t('links')
    linkRow.description.textContent = t('broken').replace('{n}', String(links[scope]))
    if (linkBatchRow) {
      linkBatchRow.label.textContent = t('linkBatch')
      linkBatchRow.description.textContent = t('linkBatchDescription')
    }
    linkNameRow.label.textContent = t('linkNames')
    linkNameRow.description.textContent = t('unnamed').replace('{n}', String(unnamed[scope]))
    buttonNameRow.label.textContent = t('buttonNames')
    buttonNameRow.description.textContent = t('unnamedButtons').replace(
      '{n}',
      String(unnamedButtons[scope]),
    )
    fieldNameRow.label.textContent = t('fieldNames')
    fieldNameRow.description.textContent = t('unnamedFields').replace(
      '{n}',
      String(unnamedFields[scope]),
    )
    idReferenceRow.label.textContent = t('idReferences')
    idReferenceRow.description.textContent = t('brokenIdReferences').replace(
      '{n}',
      String(idReferences[scope]),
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
      [imageRow, images[scope]],
      [headingRow, device ? (headings.get(device) ?? 0) : [...headings.values()].some(Boolean)],
      [linkRow, links[scope]],
      [linkNameRow, unnamed[scope]],
      [buttonNameRow, unnamedButtons[scope]],
      [fieldNameRow, unnamedFields[scope]],
      [idReferenceRow, idReferences[scope]],
    ] as const
    for (const [check, findings] of checks) check.row.hidden = hideClear.checked && !findings
    const hasRows = checks.some(([check]) => !check.row.hidden)
    rows.hidden = !hasRows
    const message = hasRows ? '' : t('empty')
    if (empty.textContent !== message) empty.textContent = message
    if (checks.some(([check]) => check.row.hidden && check.row.contains(active))) hideClear.focus()
  }

  function refresh() {
    const current = engine.getTree()
    if (closed || current === root) return
    images = countByDevice(
      collectPageImageAlts(current, { richText })
        .filter((row) => pageImageAltGroup(row) === 'missing')
        .map((row) => row.visibleOn ?? pageDevices),
    )
    for (const device of pageDevices)
      headings.set(device, inspectHeadingLevels(current, device, richText).issues.length)
    links = countByDevice(
      inspectLinkRepairs(current, richText).groups.flatMap((group) =>
        group.sources.map((source) => linkRepairSourceDevices(group, source)),
      ),
    )
    const names = inspectControlNames(current, richText)
    unnamed = countByDevice(names.link.map(({ devices }) => devices))
    unnamedButtons = countByDevice(names.button.map(({ devices }) => devices))
    unnamedFields = countByDevice(names.field.map(({ devices }) => devices))
    idReferences = countByDevice(
      inspectPageIdReferences(current, { richText }).issues.map(({ devices }) => devices),
    )
    root = current
    translate()
  }
  refresh()
  const stop = engine.subscribe((event) => {
    if (child || scheduled || (event.type !== 'tree' && event.type !== 'patch')) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (!child) refresh()
    })
  })
  const stopLocale = subscribeLocale(i18n, translate)
  deviceSelect.addEventListener('change', () => {
    translate()
    opts.onReviewDeviceChange?.(selectedDevice())
  })
  hideClear.addEventListener('change', () => {
    translate()
    opts.onHideClearChecksChange?.(hideClear.checked)
  })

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
    close('done')
  })
  dialog.addEventListener('close', () => close('done'))
  mount.append(dialog)
  dialog.showModal()
  if (opts.headingResume) openHeadings(headingRow.button, opts.headingResume)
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
