import type {
  AssetStore,
  Engine,
  I18n,
  PageLinkCatalog,
  PropSchema,
  ResponsiveDevice,
  RichTextResolver,
} from '@cluion/sigil-core'
import { findNode, type ComponentNode } from '@cluion/sigil-core'
import { createComponentHeading } from './component-heading.js'
import type { CanvasHandle } from './canvas.js'
import { mountQuickStylePanel } from './quick-style-panel.js'
import { createListFields } from './list-fields.js'
import { createSelectOptionsButton } from './select-option-editor.js'
import { createFormSubmissionButton } from './form-submission-settings.js'
import { createNativeInputSettingsButton } from './native-input-settings.js'
import { createRadioGroupSettingsButton } from './radio-group-settings.js'
import { createNavigationSettingsButton } from './navigation-settings.js'
import type { CreateEventAgendaItem } from './event-agenda-fields.js'
import type { CreateContactDetail } from './contact-fields.js'
import type { CreateQuotation } from './quotation-fields.js'
import { createFAQFields, createFAQTools, type FAQEditingOptions } from './faq-fields.js'
import { createColorField, type PageColorFieldAction } from './color-field.js'
import type { ColorPins } from './color-pins.js'
import { createTypographyFields, preserveTypographyFocus } from './typography-fields.js'
import { createSizeFields, preserveSizeFocus } from './size-fields.js'
import { createAuthoredVisibilityFields, createDisplayStyleField } from './display-style-field.js'
import {
  createDeviceVisibilityField,
  focusDeviceVisibility,
  preserveDeviceVisibilityFocus,
} from './device-visibility.js'
import type { AcceptsTypographyValue } from './typography.js'
import {
  bindBoxShorthand,
  createBoxSpacingField,
  preserveBoxSpacingFocus,
} from './box-spacing-field.js'
import { createAnchorField } from './anchor-field.js'
import { createComponentClassesField, type ClassUsageOrigin } from './component-classes-field.js'
import { createContentFieldFinder } from './content-field-finder.js'
import { createGridColumns, supportsGridColumns } from './grid-columns.js'
import { createGridItem } from './grid-item.js'
import { createFlexWrapField } from './flex-wrap-field.js'
import { createLayoutGapField, preserveLayoutFocus } from './layout-gap-field.js'
import { createImageFraming, supportsImageFraming } from './image-framing.js'
import { createImageFields, createImageReplacement, type ReplaceImage } from './image-fields.js'
import type { PreparePageImageLocation } from './page-images.js'
import { createFigureCaptionField } from './figure-caption-field.js'
import { createAlbumPhotoActions } from './album-order-dialog.js'
import type { FigureCaptionOptions } from './figure-caption.js'
import { createImageLinkField } from './image-link-field.js'
import { createLinkFields, supportsLinkSettings } from './link-fields.js'
import {
  createKeyboardFocusRingField,
  preserveKeyboardFocusRingField,
} from './keyboard-focus-ring-field.js'
import {
  createInteractionFeedbackField,
  preserveInteractionFeedbackFocus,
} from './interaction-feedback-field.js'
import type { LinkTargetVisit } from './link-target-visit.js'
import type { LinkTargetViewport } from './link-target-reveal.js'
import { createPropForm, type PropFormHandle } from './form.js'
import { subscribeLocale, uiText } from './i18n.js'
import { richTextSummary } from './rich-text.js'
import { mountTextFormat } from './text-format.js'
import { canEditPlainContent, createTextContent } from './text-content.js'
import {
  createStyleTransfer,
  type PrepareStyleBrush,
  type StylePresetCommands,
} from './style-transfer.js'
import type { StyleTransferSnapshot } from './style-transfer-targets.js'
import {
  createStyleSearchPreferences,
  mountStyleSearch,
  type StyleSearchField,
  type StyleSearchPreferences,
} from './style-search.js'
import type {
  DeclarationComparisonLaunch,
  DeclarationComparisonSession,
} from './device-declaration-comparison.js'
import {
  mountDeviceStyleDeclarations,
  type StyleDeclarationSearchOrigin,
} from './device-style-declarations.js'
import {
  decorateStyleControl,
  deviceLabel,
  getDeviceStyleValue,
  inheritanceLabel,
  updateDeviceStyle,
} from './style-device.js'

/**
 * 建立 props 面板 — 顯示並編輯選取節點的屬性
 *
 * selection 或 tree 事件才重建 避免輸入失焦
 */
export interface PropsPanelOptions {
  preparePageImageLocation?: PreparePageImageLocation
  /** 同一引擎的編輯畫布，供預覽批次變更或直接刷樣式。 */
  canvasFrame?: HTMLIFrameElement
  canvasStyleTools?: CanvasHandle['styleTools']
  previewForm?: CanvasHandle['previewForm']
  previewInteractionFeedback?: CanvasHandle['previewInteractionFeedback']
  onInspectComponentFocus?: (id: string) => boolean
  acceptsStyleDeclaration?(property: string, value: string): boolean
  /** 開始刷樣式前暫時收起面板，可回傳在確認或取消後還原面板的函式。 */
  prepareStyleBrush?: PrepareStyleBrush
  /** 樣式預設的本機儲存範圍，false 僅保留在目前面板。 */
  stylePresetStorageKey?: string | false
  /** 樣式欄位釘選的本機儲存範圍。省略或設為 false 時保留於目前面板。 */
  styleFieldPinStorageKey?: string | false
  onStylePresetsChange?(): void
  /** 檢查文字樣式是否可在宿主儲存。 */
  acceptsTypographyValue?: AcceptsTypographyValue
  /** 檢查單邊間距是否可在宿主儲存。 */
  acceptsSpacingValue?: (value: string) => boolean
  /** 檢查色值是否可在宿主儲存。 */
  acceptsColorValue?: (value: string) => boolean
  pageColorAction?: PageColorFieldAction
  colorPins?: ColorPins
  /** 檢查通過瀏覽器語法驗證的自訂欄寬是否可在宿主儲存。 */
  acceptsCustomGridTracks?: (value: string) => boolean
  onRevealLinkTarget?: (visit: LinkTargetVisit) => void
  linkTargetViewport?: LinkTargetViewport
  linkPages?: PageLinkCatalog
  onInspectAnchorReferences?: (nodeId: string, trigger: HTMLButtonElement) => void
  onFindClassUsage?: (name: string, origin: ClassUsageOrigin) => boolean
  onFindStyleUsage?: (origin: StyleDeclarationSearchOrigin) => boolean
  onEditDocumentStylesheets?: (trigger: HTMLElement, className?: string) => boolean
  onRenameClass?: (trigger: HTMLElement, className: string) => boolean
  /** 格式切換會重載內嵌頁面時，在寫入前顯示確認。 */
  mayReloadListFrames?: (listId: string) => boolean
  /** 從清單內容欄選取項目或返回清單時，在畫布捲動至選取處。 */
  revealListSelection?: () => void
  createEventAgendaItem?: CreateEventAgendaItem
  createContactDetail?: CreateContactDetail
  createQuotation?: CreateQuotation
  faq?: FAQEditingOptions
  getShortcodeSchema?: (name: string) => PropSchema[] | undefined
  richText?: RichTextResolver
  assets?: AssetStore
  /** 檢查手機版圖片網址是否可由宿主儲存。 */
  acceptsImageAttribute?: (name: 'src' | 'alt', value: string) => boolean
  acceptsGalleryCaption?: FigureCaptionOptions['acceptsGalleryCaption']
  validateGalleryDocument?: FigureCaptionOptions['validateGalleryDocument']
  onAlbumPhotosAdded?(count: number): void
  i18n?: I18n
  device?: ResponsiveDevice
  /** 宿主切換畫布後，應同步呼叫面板的 setDevice。 */
  onStyleDeviceRequest?: (device: ResponsiveDevice) => void
  /** select optionsFrom 用的非同步能力 */
  fetchJSON?: (url: string, signal?: AbortSignal) => Promise<unknown>
}

interface LayoutControl {
  el: HTMLElement
  destroy(): void
  searchFields?: StyleSearchField[]
}

export interface PropsPanelHandle {
  setDevice(device: ResponsiveDevice): void
  stylePresetCommands?: StylePresetCommands
  readCopiedStyles?: () => StyleTransferSnapshot | undefined
  replaceImage?: ReplaceImage
  canAddAlbumPhotos?: () => boolean
  addAlbumPhotos?: (trigger?: HTMLElement) => void
  /** Reveal a CSS property in the currently displayed device styles. */
  revealStyleField?: (property: string) => void
  openContentFinder?: () => boolean
  revealClasses?: (id: string) => HTMLInputElement | undefined
  openStyleUsageOrigin?(origin: StyleDeclarationSearchOrigin): boolean
  openDeclarationComparison?(trigger: HTMLButtonElement): void
  openDeclarationComparison?(
    trigger: HTMLButtonElement,
    launch: DeclarationComparisonLaunch,
  ): boolean | void
  revealDeviceVisibility?: () => void
  destroy(): void
}

export function createPropsPanel(
  engine: Engine,
  container: HTMLElement,
  opts?: PropsPanelOptions,
): PropsPanelHandle {
  let device: ResponsiveDevice = opts?.device ?? 'desktop'
  const declarationComparison: DeclarationComparisonSession = {}
  const title = document.createElement('h3')
  title.style.overflowWrap = 'anywhere'
  const heading = createComponentHeading(title, engine, opts, true)
  const contentFieldFinder = createContentFieldFinder(container.ownerDocument, opts?.i18n)

  let form: PropFormHandle | undefined
  let imageFields: ReturnType<typeof createImageFields> | undefined
  let imageLink: ReturnType<typeof createImageLinkField> | undefined
  const imageReplacement = createImageReplacement(engine, opts, () => device)
  const figureCaption = createFigureCaptionField(engine, opts)
  const albumActions = createAlbumPhotoActions(engine, container, opts)
  const list = createListFields(engine, { ...opts, getDevice: () => device })
  const faqTools = createFAQTools(engine, container, opts)
  let faq: ReturnType<typeof createFAQFields>
  let format: ReturnType<typeof mountTextFormat>
  let disposeText: (() => void) | undefined
  let framing: ReturnType<typeof createImageFraming> | undefined
  let styles: ReturnType<typeof appendStyleField> | undefined
  const expandedSpacing = new Set<string>(['quick-style-closed'])
  const styleSearchPreferences = createStyleSearchPreferences(
    container.ownerDocument.defaultView,
    opts?.styleFieldPinStorageKey,
  )
  const gridControls: LayoutControl[] = []
  let link: ReturnType<typeof createLinkFields> | undefined
  let focusRing: ReturnType<typeof createKeyboardFocusRingField>
  let interaction: ReturnType<typeof createInteractionFeedbackField>
  let anchor: ReturnType<typeof createAnchorField> | undefined
  let formControl: ReturnType<typeof createFormSubmissionButton>
  const transfer = createStyleTransfer(engine, opts, render)
  const componentClasses = createComponentClassesField(
    container.ownerDocument,
    engine,
    opts?.i18n,
    {
      compact: true,
      findUses: opts?.onFindClassUsage,
      editCss: opts?.onEditDocumentStylesheets,
      renameClass: opts?.onRenameClass,
      canvas: opts?.canvasFrame && { frame: opts.canvasFrame, getDevice: () => device },
    },
  )

  function render(keepMedia = false): void {
    const restoreFinderFocus = contentFieldFinder.hasFocus()
    const refocusCaption = figureCaption.preserveFocus()
    const refocusFAQ = faqTools.review.preserveFocus(container)
    const refocusStyle =
      preserveInteractionFeedbackFocus(container, engine.getSelection()) ??
      preserveKeyboardFocusRingField(container, engine.getSelection()) ??
      preserveTypographyFocus(container, engine.getSelection()) ??
      preserveSizeFocus(container, engine.getSelection()) ??
      preserveBoxSpacingFocus(container, engine.getSelection()) ??
      preserveLayoutFocus(container, engine.getSelection()) ??
      preserveDeviceVisibilityFocus(container, engine.getSelection())
    const active = document.activeElement
    const focusedImageLink =
      keepMedia && active instanceof HTMLElement && imageLink?.el.contains(active) ? active : null
    const restoreFormat =
      active instanceof HTMLSelectElement &&
      container.contains(active) &&
      active.dataset.textFormat === engine.getSelection()
    list.detach()
    formControl?.destroy()
    formControl = undefined
    format?.destroy()
    format = undefined
    disposeText?.()
    disposeText = undefined
    styles?.destroy()
    styles = undefined
    for (const control of gridControls.splice(0)) control.destroy()
    anchor?.destroy()
    anchor = undefined
    link?.destroy()
    link = undefined
    focusRing?.destroy()
    focusRing = undefined
    interaction?.destroy()
    interaction = undefined
    framing?.destroy()
    framing = undefined
    faq?.destroy()
    faq = undefined
    transfer.detach()
    if (!keepMedia) {
      form?.destroy()
      form = undefined
      imageFields?.destroy()
      imageFields = undefined
      imageLink?.destroy()
      imageLink = undefined
    }
    const id = engine.getSelection()
    const root = engine.getTree()
    styleSearchPreferences.updateTarget(root.id, id)
    const node = id ? findNode(root, id) : null
    if (!node) contentFieldFinder.detach()
    figureCaption.bind(node)
    albumActions.bind(node)
    container.replaceChildren()
    if (!id) {
      heading.show(null)
      const p = document.createElement('p')
      p.textContent = uiText(opts?.i18n, 'props.empty', '未選取節點')
      container.appendChild(p)
      return
    }
    if (!node) return

    heading.show(node)
    container.appendChild(title)

    const richText = opts?.richText?.supports(node) ? opts.richText : undefined
    if (!richText)
      formControl =
        createFormSubmissionButton(
          engine,
          node,
          container,
          opts?.i18n,
          opts?.canvasFrame,
          opts?.richText,
          opts?.previewForm,
        ) ??
        createSelectOptionsButton(engine, node, container, opts?.i18n) ??
        createRadioGroupSettingsButton(engine, node, container, opts?.i18n) ??
        createNavigationSettingsButton(engine, node, container, opts) ??
        createNativeInputSettingsButton(engine, node, container, opts?.i18n)
    if (!richText) faq = createFAQFields(container, engine, node, faqTools, opts?.faq, opts?.i18n)
    if (!faq && !list.mount(container, node)) {
      disposeText = appendContentField(
        container,
        engine,
        node,
        richText,
        opts?.i18n,
        opts?.canvasFrame,
      )
      format = mountTextFormat(container, engine, node, opts?.richText, opts?.i18n)
      if (restoreFormat)
        container
          .querySelector<HTMLSelectElement>('[data-text-format]')
          ?.focus({ preventScroll: true })
    }
    if (supportsLinkSettings(engine.getTree(), node, opts)) {
      link = createLinkFields(engine, node, opts)
      container.append(link.el)
    }
    focusRing = createKeyboardFocusRingField(
      engine,
      node,
      container.ownerDocument,
      opts?.i18n,
      opts?.onInspectComponentFocus,
    )
    if (focusRing) container.append(focusRing.el)
    interaction = createInteractionFeedbackField(
      engine,
      node,
      container.ownerDocument,
      opts?.i18n,
      opts?.previewInteractionFeedback,
    )
    if (interaction) container.append(interaction.el)
    if (supportsImageFraming(node) && !richText) {
      imageFields ??= createImageFields(engine, node, imageReplacement.replaceImage, opts, [
        figureCaption.el,
        ...albumActions.elements,
      ])
      imageLink ??= createImageLinkField(engine, node, opts?.i18n, opts?.richText, opts)
      container.append(...imageFields.elements, imageLink.el)
      if (keepMedia) {
        imageFields.refreshLocale()
        imageLink.refreshLocale()
        focusedImageLink?.focus({ preventScroll: true })
      }
    }
    if (supportsImageFraming(node)) {
      framing = createImageFraming(engine, node, device, opts?.i18n, opts?.canvasFrame)
      container.appendChild(framing.el)
    }
    componentClasses.bind(node.id)
    container.append(componentClasses.element)
    if (!node.shortcode) {
      anchor = createAnchorField(engine, node, opts?.i18n, opts?.onInspectAnchorReferences)
      container.append(anchor.el)
    }
    form = appendShortcodePropsField(container, engine, node, opts, form)
    contentFieldFinder.mount(
      title,
      JSON.stringify([root.id, node.id]),
      Array.from(container.children).filter(
        (element) =>
          element !== title &&
          element !== componentClasses.element &&
          element !== anchor?.el &&
          element !== framing?.el,
      ),
      restoreFinderFocus,
    )
    if (node.id !== engine.getTree().id)
      gridControls.push(createGridItem(engine, node, device, opts?.i18n, opts?.richText))
    if (!richText && supportsGridColumns(node)) {
      const wrapping = createFlexWrapField(engine, node, device, opts?.i18n)
      wrapping.el.dataset.layoutNode = node.id
      gridControls.push(
        createGridColumns(engine, node, device, opts?.i18n, opts?.acceptsCustomGridTracks),
        wrapping,
        createLayoutGapField(
          engine,
          node,
          device,
          expandedSpacing,
          opts?.i18n,
          opts?.acceptsSpacingValue,
        ),
      )
    }
    styles = appendStyleField(
      container,
      componentClasses.element,
      engine,
      node,
      device,
      transfer,
      gridControls,
      expandedSpacing,
      styleSearchPreferences,
      declarationComparison,
      opts,
      opts?.onStyleDeviceRequest &&
        ((target, property) => {
          if (device !== target) opts.onStyleDeviceRequest?.(target)
          if (device === target && engine.getSelection() === node.id) styles?.reveal(property)
        }),
    )
    refocusStyle?.()
    refocusCaption?.()
    refocusFAQ?.()
  }

  const unsub = engine.subscribe((ev) => {
    if (ev.type === 'selection' && ev.id !== declarationComparison.current?.nodeId)
      declarationComparison.current = undefined
    if (ev.type === 'selection' || ev.type === 'tree') render()
    else if (ev.type === 'patch') {
      const selection = engine.getSelection()
      if (ev.patch.type === 'replace' && selection && findNode(ev.patch.node, selection)) render()
      else if (
        ev.patch.type === 'update' &&
        ev.patch.id === selection &&
        ev.patch.tagName &&
        (link ||
          interaction ||
          formControl ||
          [
            'a',
            'button',
            'fieldset',
            'form',
            'input',
            'label',
            'legend',
            'select',
            'span',
            'textarea',
          ].includes(ev.patch.tagName.toLowerCase()))
      )
        render()
      else heading.refresh(ev.patch)
    }
  })
  const unsubLocale = subscribeLocale(opts?.i18n, () => render(true))
  render()
  return {
    replaceImage: imageReplacement.replaceImage,
    stylePresetCommands: transfer.presetCommands(container.ownerDocument),
    readCopiedStyles: transfer.readCopiedStyles,
    canAddAlbumPhotos: albumActions.canAdd,
    addAlbumPhotos: albumActions.addPhotos,
    revealStyleField: (property) => styles?.reveal(property),
    openContentFinder: contentFieldFinder.open,
    revealClasses: (id) => componentClasses.reveal(id),
    openStyleUsageOrigin: (origin) => styles?.focusUsage(origin) ?? false,
    openDeclarationComparison: (trigger: HTMLButtonElement, launch?: DeclarationComparisonLaunch) =>
      styles?.openComparison(trigger, launch),
    revealDeviceVisibility: () => focusDeviceVisibility(container, device),
    setDevice(next) {
      if (device === next) return
      device = next
      render()
    },
    destroy() {
      contentFieldFinder.detach()
      faqTools.destroy()
      componentClasses.destroy()
      list.destroy()
      formControl?.destroy()
      disposeText?.()
      format?.destroy()
      styles?.destroy()
      styleSearchPreferences.pinned.destroy()
      for (const control of gridControls.splice(0)) control.destroy()
      anchor?.destroy()
      link?.destroy()
      focusRing?.destroy()
      interaction?.destroy()
      framing?.destroy()
      faq?.destroy()
      transfer.destroy()
      form?.destroy()
      imageFields?.destroy()
      imageLink?.destroy()
      imageReplacement.destroy()
      figureCaption.destroy()
      albumActions.destroy()
      unsub()
      unsubLocale()
    },
  }
}

/**
 * content 編輯欄位
 */
function appendContentField(
  container: HTMLElement,
  engine: Engine,
  node: ComponentNode,
  richText?: RichTextResolver,
  i18n?: I18n,
  canvasFrame?: HTMLIFrameElement,
): (() => void) | undefined {
  if (richText) {
    const wrap = document.createElement('div')
    wrap.className = 'sigil-rich-text-field'
    const label = document.createElement('strong')
    label.textContent = uiText(i18n, 'rich_text.summary', '富文字摘要')
    const summary = document.createElement('p')
    summary.className = 'sigil-rich-text-summary'
    summary.textContent =
      richTextSummary(richText.read(node)) || uiText(i18n, 'rich_text.empty', '空白富文字')
    const hint = document.createElement('p')
    hint.className = 'sigil-muted sigil-rich-text-hint'
    hint.textContent = uiText(i18n, 'rich_text.canvas_hint', '請在畫布編輯富文字')
    wrap.append(label, summary, hint)
    container.appendChild(wrap)
    return
  }
  if (!canEditPlainContent(node)) return
  const label = document.createElement('label')
  const content = createTextContent(
    engine,
    node,
    i18n,
    () => uiText(i18n, 'props.content', '內容') + uiText(i18n, 'form.label_separator', '：'),
    undefined,
    canvasFrame,
  )
  label.append(content.caption, content.input)
  container.appendChild(label)
  container.appendChild(document.createElement('br'))
  return content.destroy
}

/**
 * shortcode props 編輯欄位
 *
 * 有 PropSchema → 用 createPropForm 生成型別控制項;
 * 無 schema → fallback 通用 key/value
 */
function appendShortcodePropsField(
  container: HTMLElement,
  engine: Engine,
  node: ComponentNode,
  opts?: PropsPanelOptions,
  form?: PropFormHandle,
): PropFormHandle | undefined {
  if (!node.shortcode) return
  const heading = document.createElement('h4')
  heading.textContent = 'shortcode props'
  container.appendChild(heading)

  const schema = opts?.getShortcodeSchema?.(node.shortcode.name)
  if (schema && schema.length > 0) {
    const handle =
      form ??
      createPropForm({
        engine,
        node,
        schema,
        assets: opts?.assets,
        richText: opts?.richText,
        fetchJSON: opts?.fetchJSON,
        i18n: opts?.i18n,
      })
    container.appendChild(handle.el)
    return handle
  }

  // 無 schema 時使用 key value 欄位
  for (const [k, v] of Object.entries(node.shortcode.props)) {
    const label = document.createElement('label')
    label.textContent = `${k}${uiText(opts?.i18n, 'form.label_separator', '：')}`
    const input = document.createElement('input')
    input.type = typeof v === 'number' ? 'number' : 'text'
    input.value = String(v ?? '')
    input.addEventListener('input', () => {
      const next = input.type === 'number' ? Number(input.value) : input.value
      engine.update(node.id, {
        shortcode: {
          name: node.shortcode!.name,
          props: { ...node.shortcode!.props, [k]: next },
        },
      })
    })
    label.appendChild(input)
    container.appendChild(label)
    container.appendChild(document.createElement('br'))
  }
}

/**
 * 裝置感知樣式欄位
 */
function appendStyleField(
  container: HTMLElement,
  classField: HTMLElement,
  engine: Engine,
  node: ComponentNode,
  device: ResponsiveDevice,
  transfer: ReturnType<typeof createStyleTransfer>,
  gridControls: LayoutControl[],
  expandedSpacing: Set<string>,
  styleSearchPreferences: StyleSearchPreferences,
  declarationComparison: DeclarationComparisonSession,
  options?: PropsPanelOptions,
  onRevealDeclaration?: (device: ResponsiveDevice, property: string) => void,
) {
  const { i18n, acceptsColorValue, acceptsSpacingValue, acceptsTypographyValue, pageColorAction } =
    options ?? {}
  const events = new AbortController()
  const { signal } = events
  if (options?.canvasStyleTools)
    mountQuickStylePanel(
      container,
      engine,
      node.id,
      device,
      options.canvasStyleTools,
      expandedSpacing,
      signal,
      i18n,
      { beforeFields: classField },
    )
  const fields: ReturnType<typeof createBoxSpacingField>[] = []
  const refreshers: ((current: ComponentNode) => void)[] = []
  const heading = document.createElement('h4')
  heading.className = 'sigil-props-style-heading'
  heading.tabIndex = -1
  heading.textContent = `${uiText(i18n, 'style.title', '樣式')} · ${deviceLabel(device, i18n)}`
  container.appendChild(heading)

  const context = document.createElement('p')
  context.className = 'sigil-responsive-style-context'
  context.dataset.styleDevice = device
  context.textContent = inheritanceLabel(device, i18n)
  container.appendChild(context)
  const visibility = createDeviceVisibilityField(engine, node, i18n)
  container.appendChild(visibility.el)
  transfer.mount(container, node, device)
  container.append(...gridControls.map((control) => control.el))
  const display = createDisplayStyleField(
    engine,
    node,
    device,
    signal,
    i18n,
    options?.acceptsStyleDeclaration,
  )
  container.append(display.el)
  refreshers.push(display.refresh)
  for (const field of createAuthoredVisibilityFields(
    engine,
    node,
    device,
    signal,
    i18n,
    options?.acceptsStyleDeclaration,
  )) {
    container.append(field.el)
    refreshers.push(field.refresh)
  }
  const sizes = createSizeFields({
    engine,
    node,
    device,
    signal,
    expanded: expandedSpacing,
    i18n,
    accepts: options?.acceptsStyleDeclaration,
  })
  container.append(sizes.el)
  refreshers.push(sizes.refresh)

  const textFields = ['margin', 'padding'] as const
  for (const prop of textFields) {
    const label = document.createElement('label')
    label.textContent = `${prop}${uiText(i18n, 'form.label_separator', '：')}`
    const input = document.createElement('input')
    input.type = 'text'
    input.dataset.styleProperty = prop
    const value = getDeviceStyleValue(node, device, prop)
    input.value = value.override ?? ''
    const spacing = bindBoxShorthand(
      input,
      engine,
      node,
      device,
      prop,
      signal,
      i18n,
      acceptsSpacingValue,
    )
    label.appendChild(
      decorateStyleControl(
        input,
        engine,
        node,
        device,
        prop,
        value,
        i18n,
        (describe) => {
          function refresh(current: ComponentNode) {
            const latest = getDeviceStyleValue(current, device, prop)
            input.disabled = !!current.locked
            spacing.sync(latest.override ?? '', input.disabled)
            describe(latest)
          }
          refresh(node)
          refreshers.push(refresh)
        },
        signal,
      ),
    )
    container.appendChild(label)
    spacing.appendError(container)
    container.appendChild(document.createElement('br'))
    const field = createBoxSpacingField(
      engine,
      node,
      device,
      prop,
      expandedSpacing,
      i18n,
      acceptsSpacingValue,
    )
    container.append(field.el)
    fields.push(field)
    refreshers.push(field.refresh)
  }

  const typeFields = createTypographyFields(
    engine,
    node,
    device,
    signal,
    i18n,
    acceptsTypographyValue,
    options?.acceptsStyleDeclaration,
    options?.canvasFrame,
  )
  container.append(typeFields.el)
  refreshers.push(typeFields.refresh)

  const colors = (['color', 'background-color'] as const).map((property) => {
    const label = uiText(
      i18n,
      'style.property.' + property,
      property === 'color' ? '文字顏色' : '背景顏色',
    )
    return createColorField(
      engine,
      node,
      device,
      property,
      label,
      i18n,
      acceptsColorValue,
      pageColorAction,
      options?.colorPins,
    )
  })
  container.append(...colors.map((color) => color.el))

  const selectFields: Record<string, string[]> = {
    'text-align': ['left', 'center', 'right'],
  }
  for (const [prop, options] of Object.entries(selectFields)) {
    const label = document.createElement('label')
    label.textContent = `${prop}${uiText(i18n, 'form.label_separator', '：')}`
    const sel = document.createElement('select')
    sel.dataset.styleProperty = prop
    const empty = document.createElement('option')
    empty.value = ''
    const value = getDeviceStyleValue(node, device, prop)
    sel.appendChild(empty)
    for (const opt of options) {
      const o = document.createElement('option')
      o.value = opt
      o.textContent = opt
      sel.appendChild(o)
    }
    sel.addEventListener('change', () => {
      updateDeviceStyle(engine, node.id, device, prop, sel.value)
    })
    label.appendChild(
      decorateStyleControl(
        sel,
        engine,
        node,
        device,
        prop,
        value,
        i18n,
        (describe) => {
          const refresh = (current: ComponentNode) => {
            const latest = getDeviceStyleValue(current, device, prop)
            empty.textContent =
              latest.inherited && latest.effective
                ? `(${uiText(i18n, 'style.inherit', '繼承')} ${latest.effective})`
                : `(${uiText(i18n, 'style.unset_short', '未設')})`
            sel.value = latest.override ?? ''
            describe(latest)
          }
          refresh(node)
          refreshers.push(refresh)
        },
        signal,
      ),
    )
    container.appendChild(label)
    container.appendChild(document.createElement('br'))
  }

  const styleSearch = mountStyleSearch(
    context,
    new Map([[container, heading]]),
    [...gridControls, ...fields, sizes].flatMap((field) => field.searchFields ?? []),
    styleSearchPreferences,
    signal,
    device,
    i18n,
  )
  const declarations = mountDeviceStyleDeclarations(
    context,
    engine,
    node,
    device,
    expandedSpacing,
    styleSearch.findField,
    {
      signal,
      i18n,
      canvasFrame: options?.canvasFrame,
      onReveal: onRevealDeclaration,
      onFindUsage: options?.onFindStyleUsage,
      comparison: declarationComparison,
      acceptsStyleDeclaration: options?.acceptsStyleDeclaration,
    },
  )
  declarations.refresh(node)
  refreshers.push(declarations.refresh)

  container.appendChild(declarations.clearStyles)
  const unsubscribe = engine.subscribe((event) => {
    if (event.type !== 'patch' || event.patch.type !== 'update' || event.patch.id !== node.id)
      return
    if (!event.patch.style && !event.patch.responsiveStyles && event.patch.locked === undefined)
      return
    const latest = findNode(engine.getTree(), node.id)
    if (latest) for (const refresh of refreshers) refresh(latest)
    styleSearch.refresh()
  })
  return {
    reveal: declarations.reveal,
    focusUsage: declarations.focusUsage,
    openComparison: declarations.openComparison,
    destroy() {
      events.abort()
      visibility.destroy()
      unsubscribe()
      for (const field of fields) field.destroy()
      for (const color of colors) color.destroy()
    },
  }
}
