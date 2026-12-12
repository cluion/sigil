import {
  createApp,
  type AppOptions,
  type SigilApp,
  type EditorHooks as AppHooks,
} from '@cluion/sigil-app'
import { createEditor, type EditorOptions, type SigilEditor } from '@cluion/sigil'
import {
  createEngine,
  DATA_TABLE_READER_CSS,
  canUnwrapContainer,
  nativeListTag,
  canPlaceListChild,
  wouldNestForm,
  isFormSubmissionAction,
  findComponentPath,
  resolveComponentStructure,
  resolveHtmlIdConflicts,
  getHtmlAnchorInfo,
  listHtmlAnchorReferences,
  isHiddenOnDevice,
  renameHtmlAnchor,
  sameTemplateSnapshot,
  type HtmlAnchorInfo,
  type HtmlAnchorResult,
  type ComponentUpdate,
  createProjectPersistence,
  createDefaultPolicy,
  createRenderer,
  createCommandRegistry,
  defineCommand,
  runBeforeSave,
  runAfterSave,
  runOnSaveError,
  toHTML,
  toHTMLParts,
  SCHEMA_VERSION,
  type ComponentNode,
  type SigilDoc,
  type Engine,
  type HistoryEngine,
  type HistoryState,
  type EngineEvent,
  type SiblingMove,
  type ProjectStore,
  type AssetStore,
  type AssetItem,
  type TemplateStore,
  type TemplateDef,
  type EditorHooks,
  type SanitizeFn,
  type RichTextResolver,
  type ResponsiveDevice,
  type ShortcodeResolver,
  type CommandContext,
  type CommandCategory,
} from '@cluion/sigil-core'
import {
  collectPageImages,
  collectPageOverview,
  getTemplateSource,
  type PageImage,
  createBlocksPanel,
  createCanvas,
  createViewportWidthControl,
  type ViewportWidthControlOptions,
  startInsertDrag,
  createInspector,
  insertPhotoAlbum,
  createLayersPanel,
  createIncomingPageLinkFinder,
  type IncomingPageLink,
  createPageLinksPanel,
  createContentsHealthPanel,
  openContentsHealthDialog,
  scanTableOfContents,
  createPropsPanel,
  createSelectionPath,
  createSettingsCanvasPeek,
  createTemplateLibraryController,
  openMediaPicker,
  openHeadingLevelDialog,
  type HeadingLevelDialogOptions,
  openTableOfContentsDialog,
  openTableOfContentsUpdateDialog,
  findTableOfContentsForSelection,
  type TableOfContentsUpdateDialogOptions,
  type TableOfContentsDialogOptions,
  canInspectAnchorReferences,
  canEditDataTable,
  openDataTableDialog,
  createAnchorReferencesControl,
  type AnchorReferencesControlOptions,
  openAnchorReferencesDialog,
  canShareSectionLink,
  openSectionLinkDialog,
  type SectionLinkDialogOptions,
  openLinkRepairDialog,
  type LinkRepairDialogOptions,
  type MediaAlbumPhoto,
  openHistoryDialog,
  openCommandPalette,
  createCommandSearchHistory,
  workspaceCommandCategory,
  workspaceCommandPaletteState,
  openDeviceCompareDialog,
  createDeviceCompareControl,
  type DeviceCompareControlOptions,
  type DeviceCompareDialogOptions,
  type DeviceCompareReturnState,
  type CommandPaletteItem,
  type CommandPaletteOptions,
  openPageColorDialog,
  type PageColorDialogOptions,
  openPageImageAltDialog,
  openPageTextDialog,
  openSaveTemplateDialog,
  type SaveTemplateDialogOptions,
  type TemplateSaveResult,
  type AcceptsTypographyValue,
  type TypographyProperty,
  type HistoryDialogOptions,
  type PageLinksPanelOptions,
  type PageImageAltDialogOptions,
  type PageTextDialogOptions,
  type PageTextMatch,
  type PageTextResumePoint,
  type CanvasHandle,
  componentDisplayName,
  type ComponentDisplayNameOptions,
  type CanvasLayerMatches,
  type CanvasSelectionCommands,
  type CanvasStyleAction,
  type CanvasStyleTools,
  type CanvasViewportMethods,
  type LayerClipboard,
  type LayerClipboardSnapshot,
  type FAQEditingOptions,
  type SelectionPathHandle,
  type SelectionPathOptions,
  type RichTextAdapter,
  type RichTextSession,
  type BlocksInput as UIBlocksInput,
  type BlockPlacementPosition,
} from '@cluion/sigil-ui'
import {
  defineBlock,
  basicBlocks,
  basicBlockDefs,
  marketingBlockDefs,
  accordionFAQBlockDef,
  blockAccordionFAQ,
  blockDataTable,
  blockCheckboxField,
  checkboxFieldBlockDef,
  blockDropdownField,
  blockFAQItem,
  blockHeading,
  blockList,
  blockRegistrationForm,
  blockSection,
  blockText,
  blockTextField,
  blockShortcode,
  dropdownFieldBlockDef,
  registrationFormBlockDef,
  textFieldBlockDef,
  multilineFieldBlockDef,
  templateToBlockDef,
  type BlocksInput,
  type CheckboxFieldBlockOptions,
  type DropdownChoice,
  type DropdownFieldOptions,
  type RegistrationFormOptions,
  type TextFieldBlockOptions,
  type FAQItemOptions,
} from '@cluion/sigil-blocks'
import {
  defineShortcode,
  createShortcodeRegistry,
  createShortcodeResolver,
  type ShortcodeDefinition,
} from '@cluion/sigil-shortcode'
import {
  JsonProjectStore,
  MemoryAssetStore,
  MemoryTemplateStore,
  JsonTemplateStore,
} from '@cluion/sigil-store-json'
import '@cluion/sigil-app/tokens.css'

// Package exports must reject these paths even when the distribution contains the files.
// @ts-expect-error Source files are not public package subpaths.
import { createEngine as sourceEngine } from '@cluion/sigil-core/src/index.js'
// @ts-expect-error The package root is the public distribution entry point.
import { createEngine as deepEngine } from '@cluion/sigil-core/dist/index.js'
void sourceEngine
void deepEngine

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Assert<T extends true> = T

export type ReturnContracts = [
  Assert<Equal<SigilDoc['version'], 1>>,
  Assert<Equal<typeof SCHEMA_VERSION, 1>>,
  Assert<Equal<ReturnType<SigilApp['toJSON']>, SigilDoc>>,
  Assert<Equal<ReturnType<SigilEditor['toJSON']>, SigilDoc>>,
  Assert<Equal<ReturnType<SigilApp['captureForSave']>, SigilDoc>>,
  Assert<Equal<ReturnType<SigilEditor['captureForSave']>, SigilDoc>>,
  Assert<Equal<ReturnType<SigilApp['save']>, Promise<SigilDoc>>>,
  Assert<Equal<ReturnType<SigilEditor['save']>, Promise<SigilDoc>>>,
  Assert<Equal<ReturnType<SigilApp['runCommand']>, Promise<boolean>>>,
  Assert<Equal<ReturnType<SigilEditor['runCommand']>, Promise<boolean>>>,
  Assert<Equal<ReturnType<SigilApp['isDirty']>, boolean>>,
  Assert<Equal<ReturnType<SigilEditor['isSaving']>, boolean>>,
  Assert<Equal<ReturnType<Engine['insert']>, string>>,
  Assert<Equal<ReturnType<typeof isHiddenOnDevice>, boolean>>,
  Assert<Equal<ReturnType<Engine['subscribe']>, () => void>>,
  Assert<Equal<ReturnType<HistoryEngine['goToHistory']>, boolean>>,
  Assert<Equal<ReturnType<HistoryEngine['getHistory']>, HistoryState>>,
  Assert<Equal<ReturnType<typeof createApp>['engine'], HistoryEngine>>,
  Assert<Equal<ReturnType<typeof createEditor>['engine'], HistoryEngine>>,
  Assert<Equal<ReturnType<RichTextAdapter['start']>, RichTextSession>>,
  Assert<Equal<ReturnType<SanitizeFn>, string>>,
]

export const doc: SigilDoc = {
  version: 1,
  root: {
    id: 'root',
    type: 'section',
    attributes: {},
    style: {},
    responsiveStyles: { mobile: { padding: '8px' } },
    hiddenOn: ['tablet'],
    children: [],
  },
  meta: { title: 'API contract', device: 'mobile', updatedAt: '2026-10-23T00:00:00Z' },
  stylesheets: [{ id: 'theme', rules: '.title { color: blue; }' }],
}

export const synchronousProjectStore: ProjectStore = {
  load: () => doc,
  save: (value) => {
    void value
  },
}
export const asynchronousProjectStore: ProjectStore = {
  load: async () => null,
  save: async (value) => {
    void value
  },
}
export const synchronousAssets: AssetStore = {
  list: () => [],
  upload: (file) => ({ id: file.name, url: '/public/image.png' }),
}
export const asynchronousAssets: AssetStore = {
  list: async () => [],
  upload: async (file) => ({ id: file.name, url: '/public/image.png' }),
  uploadAccept: 'image/png',
  describeUploadError: (error) =>
    error instanceof RangeError
      ? { message: 'Choose a smaller image.', retryable: false }
      : undefined,
}
export const readOnlyAssets: AssetStore = { list: () => [] }
export const synchronousTemplates: TemplateStore = {
  list: () => [],
  save: (value) => {
    void value
  },
}
export const asynchronousTemplates: TemplateStore = {
  list: async () => [],
  save: async (value) => {
    void value
  },
  remove: async (id) => {
    void id
  },
}

export const memoryAdapters: [ProjectStore, AssetStore, TemplateStore, TemplateStore] = [
  new JsonProjectStore(),
  new MemoryAssetStore(),
  new MemoryTemplateStore(),
  new JsonTemplateStore(),
]
export const asset: AssetItem = { id: 'image', url: '/image.png', name: 'Image' }
export const template: TemplateDef = { id: 'template', label: 'Template', node: blockSection() }
export const insertable: ComponentNode = resolveHtmlIdConflicts(template.node, doc.root)
export const reusableSource: ComponentNode | null = getTemplateSource(doc.root, template.node.id)
export const gallerySource: ComponentNode | undefined = templateToBlockDef(template).templateSource
const structure = resolveComponentStructure(findComponentPath(doc.root, template.node.id))
export const copySelection: ComponentNode | undefined = structure?.selectionIn(insertable)
export const recordBlocks: BlocksInput = basicBlocks
export const sectionHeading: ComponentNode = blockHeading('Workshop details', 2)
export const checklist = blockList(['Register', 'Check in'], 'ol')
export const checklistTag: 'ul' | 'ol' | undefined = nativeListTag(checklist)
export const acceptsItem: boolean = canPlaceListChild(checklist, { tagName: 'li' })
const sessionChoice: DropdownChoice = { label: 'Morning workshop', value: 'morning' }
const dropdownOptions: DropdownFieldOptions = {
  label: 'Workshop session',
  choices: [sessionChoice],
}
export const dropdown: ComponentNode = blockDropdownField(dropdownOptions)
const registrationOptions: RegistrationFormOptions = {
  session: dropdownOptions,
  action: '/register',
}
export const registration: ComponentNode = blockRegistrationForm(registrationOptions)
export const nestedRegistration: boolean = wouldNestForm([registration], registration)
export const registrationActionIsValid: boolean = isFormSubmissionAction(registrationOptions.action)
const notesOptions: TextFieldBlockOptions = { kind: 'textarea', name: 'notes', label: 'Notes' }
export const notes: ComponentNode = blockTextField(notesOptions)
const checkboxOptions: CheckboxFieldBlockOptions = { label: 'Receive updates', name: 'updates' }
export const notificationConsent: ComponentNode = blockCheckboxField(checkboxOptions)
const faqItem: FAQItemOptions = { question: '何時報到？', answer: '下午兩點。' }
export const faqEntry: ComponentNode = blockFAQItem(faqItem)
export const faqEditing: FAQEditingOptions = { createItem: blockFAQItem }
export const faqSection: ComponentNode = blockAccordionFAQ({ items: [faqItem] })
export const faqBlocks: BlocksInput = [accordionFAQBlockDef]
export const definitionBlocks: UIBlocksInput = [
  ...basicBlockDefs,
  ...marketingBlockDefs,
  dropdownFieldBlockDef,
  registrationFormBlockDef,
  textFieldBlockDef,
  multilineFieldBlockDef,
  checkboxFieldBlockDef,
  defineBlock({
    id: 'custom',
    label: 'Custom',
    preview: () => blockText('Counter'),
    create: () => blockShortcode('counter'),
  }),
  templateToBlockDef(template),
]

export const hooks: EditorHooks & AppHooks = {
  onSelect(id, context) {
    context.engine.select(id)
  },
  beforeSave: async (snapshot, context) => {
    const engine: Engine = context.engine
    void engine
    return { ...snapshot, meta: { ...snapshot.meta, title: 'Saved title' } }
  },
  afterSave: async (snapshot, context) => {
    void snapshot
    void context.engine
  },
  onSaveError: async (error, context) => {
    const unknownError: unknown = error
    const captured: SigilDoc = context.doc
    void unknownError
    void captured
  },
  afterLoad: async (snapshot) => {
    void snapshot
  },
  beforeDestroy(context) {
    void context.engine
  },
}

export const richTextResolver: RichTextResolver = {
  supports: (node) => node.type === 'rich-text',
  read: (node) => node.content ?? '',
}
export const richText: RichTextAdapter = {
  resolver: richTextResolver,
  start(context) {
    const node: ComponentNode = context.node
    const document: Document = context.document
    const commit: () => void = context.requestCommit
    const cancel: () => void = context.requestCancel
    void node
    void document
    void commit
    void cancel
    return { focus: () => context.element.focus(), getValue: () => context.value, destroy() {} }
  },
}

export const shortcode: ShortcodeDefinition = defineShortcode<{ count: number }>({
  name: 'counter',
  props: { count: 0 },
  template: '<span></span>',
  render: (props, context) => context.escape(String(props.count)),
  bind(element, context) {
    const count: number = context.props.count
    const signal: AbortSignal = context.abort
    const request: Promise<unknown> = context.fetchJSON('/data', signal)
    void count
    void request
    return context.effect(() => {
      element.textContent = String(context.props.count)
    })
  },
})

// Compile-only consumer: these declarations are never executed by the contract runner.
export function composePublicAPIs(mount: HTMLElement, sanitize: SanitizeFn): void {
  const acceptsCustomGridTracks = (value: string) => value.length <= 256
  const acceptsColorValue = (value: string) => !value.includes('var(')
  const acceptsSpacingValue = (value: string) => value.length <= 256
  const acceptsTypographyValue: AcceptsTypographyValue = (property: TypographyProperty, value) =>
    property !== 'letter-spacing' || !value.includes('var(')
  let copiedLayers: LayerClipboardSnapshot | null = null
  const layerClipboard: LayerClipboard = {
    read: () => copiedLayers,
    write(snapshot) {
      copiedLayers = snapshot
    },
  }
  const options: AppOptions = {
    mount,
    doc,
    layerClipboard,
    store: asynchronousProjectStore,
    getExportTitle: (snapshot) => snapshot.meta?.title,
    prepareDownload: async (snapshot, signal) => {
      signal.throwIfAborted()
      return snapshot
    },
    renderPageNavigation: () => document.createElement('nav'),
    assets: asynchronousAssets,
    acceptsImageAttribute: (name, value) => name === 'alt' || value.startsWith('/'),
    acceptsGalleryCaption: (caption) => caption.length <= 1000,
    validateGalleryDocument: (snapshot, operation) =>
      operation === 'edit-caption' && snapshot.root.locked ? 'Page is locked' : undefined,
    templates: asynchronousTemplates,
    blocks: definitionBlocks,
    publicPageUrl: 'https://example.org/workshop',
    validateTableOfContentsDocument: (candidate) =>
      candidate.root.id ? undefined : 'Invalid document',
    blockPinStorageKey: 'workshop-editor',
    stylePresetStorageKey: 'workshop-styles',
    blockRecentStorageKey: 'workshop-recents',
    acceptsTypographyValue,
    acceptsSpacingValue,
    acceptsColorValue,
    acceptsCustomGridTracks,
    shortcodes: [shortcode],
    richText,
    sanitize,
    hooks,
    locale: 'zh',
    theme: 'auto',
    fetchJSON: async (_url, signal) => ({ aborted: signal?.aborted }),
  }
  const editorOptions: EditorOptions = {
    mount,
    doc,
    layerClipboard,
    publicPageUrl: options.publicPageUrl,
    validateTableOfContentsDocument: options.validateTableOfContentsDocument,
    assets: synchronousAssets,
    store: synchronousProjectStore,
    acceptsGalleryCaption: options.acceptsGalleryCaption,
    validateGalleryDocument: options.validateGalleryDocument,
    templates: synchronousTemplates,
    blocks: recordBlocks,
    blockPinStorageKey: false,
    stylePresetStorageKey: false,
    blockRecentStorageKey: false,
    acceptsTypographyValue,
    acceptsSpacingValue,
    acceptsColorValue,
    acceptsCustomGridTracks,
    shortcodes: [shortcode],
    richText,
    sanitize,
    hooks,
  }
  const app: SigilApp = createApp(options)
  app.setDocumentTitle('Workshop')
  const editor: SigilEditor = createEditor(editorOptions)
  const engine = createEngine({ doc })
  const history = engine.getHistory()
  engine.goToHistory(history.currentId)
  const historyOptions: HistoryDialogOptions = { mount: document.body, engine }
  const compareOptions: DeviceCompareDialogOptions = {
    mount,
    engine,
    canvasFrame: document.createElement('iframe'),
    richText: richText.resolver,
    onEditComponent(id, device) {
      if (canvas.editComparedComponent(id, device)) inspector.openStyles?.(id)
    },
  }
  openDeviceCompareDialog(compareOptions).close()
  let returnState: DeviceCompareReturnState | undefined
  const openComparison = () =>
    openDeviceCompareDialog({
      ...compareOptions,
      returnState,
      onEditComponent(id, device, destination) {
        const width = destination.panes[destination.editedPane].viewportWidth
        if (canvas.editComparedComponent(id, device, width)) returnState = destination
      },
      onClose(destination) {
        if (destination) returnState = destination
      },
    })
  openComparison().close()
  const historyDialog = openHistoryDialog(historyOptions)
  historyDialog.close()
  const category: CommandCategory = workspaceCommandCategory('edit-history')
  const entries: CommandPaletteItem[] = [
    { id: 'edit-history', label: 'History', category },
    { id: 'host-edit', label: 'Edit item', disabled: true, unavailableReason: 'Select an item.' },
  ]
  const paletteOptions: CommandPaletteOptions = {
    mount: document.body,
    getCommands: () => entries,
    searchHistory: createCommandSearchHistory(),
    run(id) {
      void app.runCommand(id)
    },
  }
  const palette = openCommandPalette(paletteOptions)
  palette.refresh()
  palette.close()
  engine.updateTextContents(new Map([['title', 'Winter workshop']]))
  const styled: number | undefined = engine.updateStyles?.(
    new Map([['title', { color: 'navy', 'border-radius': '6px' }]]),
    'mobile',
  )
  void styled
  engine.wrapChildren?.('page', ['title'], { id: 'panel', type: 'section', tagName: 'div' })
  const group = engine.getTree().children?.find((child) => child.id === 'panel')
  if (group && canUnwrapContainer(group)) engine.unwrapChildren?.('page', group.id, ['title'])
  engine.wrapSelectedChildren?.(engine.getTree(), 'page', ['title', 'details'], {
    id: 'selected-panel',
    type: 'section',
    tagName: 'div',
  })
  const childIds = engine.getTree().children?.map((node) => node.id) ?? []
  engine.reorderChildren?.(engine.getTree().id, childIds, [...childIds].reverse())
  engine.insertChildren?.('page', [{ id: 'destination', type: 'section' }], 0)
  engine.moveChildren?.('page', ['title'], 'destination', 0)
  const visibilityCount: number | undefined = engine.updateDeviceVisibility?.(
    engine.getTree(),
    'destination',
    ['title'],
    { mobile: false },
  )
  void visibilityCount
  const renamedCount: number | undefined = engine.renameChildren?.(
    engine.getTree(),
    'destination',
    new Map([['title', 'Session 1']]),
  )
  void renamedCount
  const unsubscribeText = engine.subscribe((event) => {
    if (event.type === 'tree') {
      event.textChanges?.patches.forEach((patch) => void patch.content)
      event.styleChanges?.patches.forEach((patch) => void patch.responsiveStyles?.mobile)
      event.visibilityChanges?.patches.forEach((patch) => void patch.hiddenOn?.includes('mobile'))
      event.layerNameChanges?.patches.forEach((patch) => void patch.name)
      event.childChanges?.patches.forEach((patch) => {
        if (patch.type === 'move') void patch.newParentId
      })
    }
  })
  unsubscribeText()
  const altOptions: PageImageAltDialogOptions = {
    mount: document.body,
    engine,
    richText: richTextResolver,
    acceptsImageAttribute: options.acceptsImageAttribute,
    onReveal: (id) => engine.select(id),
  }
  openPageImageAltDialog(altOptions).close()
  const colorOptions: PageColorDialogOptions = {
    mount: document.body,
    engine,
    device: 'mobile',
    initialColor: '#243e83',
    canvasFrame: document.createElement('iframe'),
    acceptsStyleDeclaration: options.acceptsStyleDeclaration,
    richText: richTextResolver,
    acceptsColorValue: options.acceptsColorValue,
    onClose(count) {
      void count
    },
  }
  openPageColorDialog(colorOptions).close()
  const overview = collectPageOverview(engine.getTree(), 'desktop', richTextResolver)
  const usage: number | undefined = overview.colors[0]?.declarations
  void [usage, overview.headings.length]
  const closeMedia = openMediaPicker({
    onInsertGallery(photos: readonly MediaAlbumPhoto[]) {
      return photos.every(
        ({ item, alt, caption }) =>
          !!item.url && typeof alt === 'string' && typeof caption === 'string',
      )
    },
    pageImages: (): readonly PageImage[] => collectPageImages(engine.getTree(), richTextResolver),
    onPick: (item: AssetItem) => void item.url,
    acceptsImageAttribute: options.acceptsImageAttribute,
    onInsertUrl: (url: string, alt: string) =>
      engine.insert(doc.root.id, {
        id: 'new-image',
        type: 'image',
        attributes: { src: url, alt },
      }),
    onClose() {},
  })
  closeMedia()
  openMediaPicker({
    galleryDestination: {
      albumName: 'Workshop',
      photoLabel: 'Proof',
      hasChanged: () => false,
      confirmChange: () => ({ albumName: 'Workshop', photoLabel: 'Second proof' }),
    },
    onInsertGallery: () => true,
    onClose() {},
  })()
  const albumResult: boolean | string = insertPhotoAlbum(engine, [], {
    name: 'Workshop',
    canInsert: () => false,
  })
  void albumResult
  const headingReview: HeadingLevelDialogOptions = {
    mount,
    engine,
    device: 'mobile',
    richText: richTextResolver,
  }
  openHeadingLevelDialog(headingReview).close()
  const contentsOptions: TableOfContentsDialogOptions = {
    mount,
    engine,
    richText: richTextResolver,
    validateDocument: options.validateTableOfContentsDocument,
  }
  openTableOfContentsDialog(contentsOptions).close()
  const { menus } = scanTableOfContents(doc.root, { richText: richTextResolver })
  const reviewPanel = createContentsHealthPanel(mount, {
    ...contentsOptions,
    root: doc.root,
    onReview(nodeId, trigger) {
      openTableOfContentsUpdateDialog({ ...contentsOptions, nodeId, trigger })
    },
  })
  reviewPanel.refresh(engine.getTree())
  if (menus[0]) reviewPanel.focusMenu(menus[0].navId)
  reviewPanel.destroy()
  openContentsHealthDialog(contentsOptions).close()
  const contents = findTableOfContentsForSelection(engine.getTree(), 'workshop')
  if (contents) {
    const update: TableOfContentsUpdateDialogOptions = { ...contentsOptions, nodeId: contents.id }
    openTableOfContentsUpdateDialog(update).close()
    engine.updateLinkedNavigation?.(engine.getTree(), contents, new Map())
  }
  engine.insertLinkedNavigation?.(
    engine.getTree(),
    doc.root.id,
    0,
    { id: 'contents', type: 'section', tagName: 'nav' },
    new Map([['title', { name: 'id', value: 'workshop' }]]),
  )
  const shareSection: SectionLinkDialogOptions = {
    mount,
    engine,
    nodeId: 'workshop',
    publicPageUrl: options.publicPageUrl,
  }
  if (canShareSectionLink(engine.getTree(), shareSection.nodeId)) {
    openSectionLinkDialog(shareSection).close()
  }
  const repairOptions: LinkRepairDialogOptions = { mount, engine, richText: richTextResolver }
  openLinkRepairDialog(repairOptions).close()
  engine.updateLinkAttributes?.(
    engine.getTree(),
    new Map([['registration', { name: 'href', value: '#schedule' }]]),
  )
  const linkOptions: PageLinksPanelOptions = {
    richText: richTextResolver,
    onEdit(id) {
      if (links.hasSource(engine.getTree(), id)) engine.select(id)
    },
  }
  const links = createPageLinksPanel(doc.root, linkOptions)
  mount.append(links.el)
  links.refreshLocale()
  links.destroy()
  const incomingLinks: IncomingPageLink[] =
    createIncomingPageLinkFinder(doc)?.(engine.toJSON()) ?? []
  void incomingLinks
  const tableReaderCss: string = DATA_TABLE_READER_CSS
  void tableReaderCss
  const schedule = blockDataTable({
    caption: 'Opening hours',
    headers: ['Day', 'Hours'],
    rows: [['Saturday', '9–12']],
  })
  engine.insert(doc.root.id, schedule)
  if (canEditDataTable(engine.getTree(), schedule.id)) {
    engine.select(schedule.id)
    openDataTableDialog({ mount, engine, nodeId: schedule.id }).close()
  }
  const report = listHtmlAnchorReferences(engine.getTree(), doc.root.id)
  if (report?.references.length && canInspectAnchorReferences(engine.getTree(), doc.root.id)) {
    openAnchorReferencesDialog({
      mount,
      engine,
      nodeId: doc.root.id,
      onReveal(id) {
        engine.select(id)
      },
    }).close()
    void report.references[0]?.attribute
  }
  let anchorDevice: ResponsiveDevice = 'desktop'
  const anchorControlOptions: AnchorReferencesControlOptions = {
    mount,
    engine,
    getDevice: () => anchorDevice,
    prepare: () => true,
    onReveal(id, device) {
      anchorDevice = device ?? anchorDevice
      engine.select(id)
    },
    onOpen() {},
    onClose() {},
    onError() {},
  }
  const anchorControl = createAnchorReferencesControl(anchorControlOptions)
  const anchorTrigger = document.createElement('button')
  mount.append(anchorTrigger, anchorControl.returnButton)
  const selectedAnchor = engine.getSelection()
  if (selectedAnchor) anchorControl.open(selectedAnchor, anchorTrigger)
  anchorControl.clear()
  anchorControl.destroy()
  const anchor: HtmlAnchorInfo | undefined = getHtmlAnchorInfo(engine.getTree(), doc.root.id)
  if (anchor && !anchor.name) {
    const result: HtmlAnchorResult = renameHtmlAnchor(engine, doc.root.id, 'workshop')
    if (result.ok) {
      const change: ComponentUpdate = { removeAttributes: ['title'] }
      engine.update(doc.root.id, change)
    }
  }
  const layers = createLayersPanel(engine, mount, {
    layerClipboard,
    searchable: true,
    headingOutline: true,
    preserveSearchOnActivate: () => true,
    onPreviewLayer: (id, options) => canvas.previewLayer?.(id, options),
  })
  layers.setSearchVisible(false)
  layers.setSearchVisible(true)
  layers.focus()
  layers.focus('search')
  layers.startRenaming('title')
  const policy = createDefaultPolicy({ sanitize, trustedTypesPolicyName: 'host' })
  const resolver: ShortcodeResolver = createShortcodeResolver({
    registry: createShortcodeRegistry([shortcode]),
    policy,
  })
  const renderer = createRenderer({ htmlPolicy: policy, shortcodeResolver: resolver })
  const eventListener = (event: EngineEvent): void => {
    if (event.type === 'tree' && event.reorderedChildren) {
      const { parentId, moves } = event.reorderedChildren
      const changes: readonly SiblingMove[] = moves
      renderer.applyReorder?.(parentId, changes)
    }
    if (event.type === 'tree' && event.wrappedChildren) {
      const { parentId, wrapper, beforeIds } = event.wrappedChildren
      renderer.applyWrap?.(parentId, wrapper, beforeIds)
    }
    if (event.type === 'patch' && event.patch.type === 'update') {
      const tag: string | undefined = event.patch.tagName
      void tag
    }
  }
  const unsubscribe = engine.subscribe(eventListener)
  const selectionCommands: CanvasSelectionCommands = {
    registry: createCommandRegistry(),
    context: () => context,
  }
  let captureVisit: SelectionPathOptions['captureVisit'] = undefined
  const pathOptions: SelectionPathOptions = {
    compact: false,
    onActivate: () => canvas.revealSelection?.(),
    captureVisit: (id) => captureVisit?.(id),
    onNavigate(_id, _heading, restore) {
      if (!restore?.()) canvas.revealSelection?.()
    },
  }
  const selectionPath: SelectionPathHandle = createSelectionPath(engine, mount, pathOptions)
  const displayOptions: ComponentDisplayNameOptions = { root: true, richText: richText.resolver }
  const displayName: string = componentDisplayName(engine.getTree(), displayOptions)
  void displayName
  const canvas = createCanvas(engine, mount, {
    onOpenLayerActions: layers.revealSelection,
    onModeChange: (mode) => selectionPath.setVisible(mode === 'edit'),
    onPreviewPickingChange: (active) => mount.toggleAttribute('data-picking', active),
    onPreviewPick: (id) => {
      mount.dataset.pickedId = id
    },
    selectionToolbarContainer: document.createElement('div'),
    layerSelectionToggleContainer: document.createElement('div'),
    rendererOptions: { htmlPolicy: policy },
    richText,
    selectionCommands,
    imageFileDrop: {
      available: () => true,
      open: () => false,
      replace: (id, trigger, source, file) => inspector.replaceImage?.(id, trigger, source, file),
    },
    onInsertBlock(id, trigger) {
      blocksPanel.beginInsertAt?.(id, (inserted) => {
        if (inserted) canvas.revealSelection?.()
        else trigger.focus()
      })
      return () => blocksPanel.cancelInsertion?.()
    },
    onInsertAt(id, trigger, position) {
      const initialPosition: BlockPlacementPosition = position
      blocksPanel.beginInsertAt?.(
        id,
        (inserted) => {
          if (inserted) canvas.revealSelection?.({ focusToolbar: true })
          else trigger.focus()
        },
        initialPosition,
      )
      return () => blocksPanel.cancelInsertion?.()
    },
    onEditLink: (id) => inspector.openLinkSettings?.(id),
    onEditImageLink: (id) => inspector.openImageLink?.(id),
    onEditTypography: (id) => inspector.openTypography?.(id),
    onEditLeadingText: (id) => inspector.openLeadingText?.(id),
    onComponentCopied: (copyId, sourceId) => void [copyId, sourceId],
    onComponentsGrouped: (id) => void id,
    onComponentsUngrouped: (firstChildId, containerId) => void [firstChildId, containerId],
    onEditingDirtyChange: (dirty) => {
      void dirty
    },
  })
  captureVisit = canvas.captureSelectionVisit
  canvas.setLayerSelection(layers.canvasSelection)
  const layerMatches: CanvasLayerMatches = {
    eligible: new Set(['card']),
    excluded: new Set(),
    toggle() {},
    selectOnly() {},
    hover() {},
    finish() {},
  }
  canvas.setLayerMatches?.(layerMatches)
  canvas.setLayerMatches?.(null)
  canvas.openPreviewSections(document.createElement('button'))
  const frame: HTMLIFrameElement = canvas.iframe
  const canvasStyleTools: CanvasStyleTools | undefined = canvas.styleTools
  const styleAction: CanvasStyleAction = 'adjust-radius'
  canvasStyleTools?.inspect('card', 'desktop')?.available(styleAction)
  const peek = createSettingsCanvasPeek({ engine, fields: mount, scroller: () => mount })
  if (peek.start()) peek.take()?.(mount, true)
  peek.destroy()
  const inspector = createInspector(engine, mount, {
    canvasStyleTools,
    stylePresetStorageKey: 'studio-styles',
    acceptsGalleryCaption: options.acceptsGalleryCaption,
    validateGalleryDocument: options.validateGalleryDocument,
    canvasFrame: canvas.iframe,
    prepareStyleBrush: () => (returnToPanel) => {
      if (returnToPanel) mount.focus()
    },
    acceptsTypographyValue,
    acceptsSpacingValue,
    acceptsColorValue,
    acceptsCustomGridTracks,
    faq: faqEditing,
    mayReloadListFrames: (id) => canvas.mayReloadListFrames?.(id) ?? false,
    onRevealLinkTarget: () => canvas.revealSelection?.({ focusToolbar: true }),
  })
  if (inspector.canAddAlbumPhotos?.()) inspector.addAlbumPhotos?.(mount)
  createPropsPanel(engine, mount, {
    canvasStyleTools,
    stylePresetStorageKey: false,
    acceptsGalleryCaption: options.acceptsGalleryCaption,
    validateGalleryDocument: options.validateGalleryDocument,
    canvasFrame: canvas.iframe,
    acceptsTypographyValue,
    faq: faqEditing,
    mayReloadListFrames: (id) => canvas.mayReloadListFrames?.(id) ?? false,
    acceptsSpacingValue,
    acceptsCustomGridTracks,
    acceptsColorValue,
  }).destroy()
  const controlOptions: DeviceCompareControlOptions = {
    mount,
    engine,
    canvas,
    onEdit: (id) => inspector.openStyles?.(id),
    onError: () => mount.setAttribute('role', 'alert'),
  }
  const compareControl = createDeviceCompareControl(controlOptions)
  mount.append(compareControl.returnButton)
  compareControl.setMode('preview')
  compareControl.open(mount)
  compareControl.destroy()
  startInsertDrag({
    engine,
    iframe: frame,
    pointerId: 1,
    node: () => (engine.getSelection() ? blockHeading() : null),
    canInsert: (target) => target.parentId === engine.getTree().id,
  }).cancel()
  const blocksPanel = createBlocksPanel(engine, mount, frame, definitionBlocks, {
    blockPinStorageKey: 'custom-library',
    blockRecentStorageKey: false,
    previewMount: mount,
    richText: richText.resolver,
  })
  blocksPanel.closePreview?.()
  blocksPanel.revealBlock?.('template:' + template.id)
  blocksPanel.destroy()
  void frame
  const viewport: CanvasViewportMethods = canvas
  const widthOptions: ViewportWidthControlOptions = {
    mount,
    getViewportWidth: viewport.getViewportWidth,
    getCurrentWidth: () => canvas.iframe.clientWidth,
    setViewportWidth: viewport.setViewportWidth,
    resetViewportWidth: () => canvas.setDevice(canvas.getDevice()),
  }
  const widthControl = createViewportWidthControl(widthOptions)
  mount.append(widthControl.button)
  const unsubscribeWidth = canvas.subscribeViewportWidth(widthControl.refresh)
  canvas.setViewportWidth(600)
  const findOptions: PageTextDialogOptions = {
    mount: document.body,
    engine,
    richText: richTextResolver,
    device: 'mobile',
    initialQuery: 'workshop',
    canEditMatch: (match: PageTextMatch) => canvas.canEditTextMatch?.(match) ?? false,
    onEditMatch: canvas.editTextMatch,
    onResume: (resume: PageTextResumePoint) => openPageTextDialog({ ...findOptions, resume }),
    onReveal: (id) => engine.select(id),
  }
  openPageTextDialog(findOptions).close()
  const compatibleCanvas: CanvasHandle = canvas
  canvas.setMode('preview')
  canvas.setPreviewPicking(!canvas.getPreviewPicking())
  compatibleCanvas.setPreviewPicking?.(false)
  canvas.setMode('edit')
  const customWidth: number | null | undefined = compatibleCanvas.getViewportWidth?.()
  void customWidth
  unsubscribeWidth()
  widthControl.destroy()
  canvas.setDevice('mobile')
  selectionPath.setCompact(true)
  if (canvas.canMoveSelection?.()) canvas.moveSelection?.(mount)
  if (canvas.canMoveSelection?.()) canvas.copySelectionTo?.(mount)
  if (canvas.canGroupSelection?.()) canvas.groupSelection?.(mount)
  if (canvas.canReorderChildren?.()) canvas.reorderChildren?.(mount)
  if (canvas.canReorderAlbumPhotos?.()) canvas.reorderAlbumPhotos?.(mount)
  if (canvas.canUngroupSelection?.()) canvas.ungroupSelection?.(mount)
  if (canvas.canAdjustPadding?.()) canvas.adjustPadding?.(mount)
  if (canvas.canResizeImage?.()) canvas.resizeImage?.(mount)
  canvas.commitEditing({ forSave: true })
  canvas.setMode('preview')
  inspector.destroy()
  selectionPath.destroy()
  const persistence = createProjectPersistence({ engine, store: synchronousProjectStore, hooks })
  const save: Promise<SigilDoc> = persistence.save()
  const transformed: Promise<SigilDoc> = runBeforeSave(hooks, doc, engine)
  const notification: Promise<void> = runAfterSave(hooks, doc, engine)
  const errorNotification: Promise<void> = runOnSaveError(hooks, new Error('failure'), doc, engine)
  const command = defineCommand({
    id: 'host-save',
    paletteCategory: 'page',
    paletteUnavailableReason: ({ save }) => (save ? undefined : 'Open a writable project.'),
    run: (context) => context.save?.(),
  })
  const context: CommandContext = {
    engine,
    getDoc: () => doc,
    save: async () => {
      await app.save()
    },
    clipboard: {
      get: () => null,
      set: (value) => {
        void value
      },
    },
  }
  const executed: Promise<boolean> = createCommandRegistry([command]).run(command.id, context)
  void workspaceCommandPaletteState(command, context, { hostCommand: true })
  const html: string = toHTML(doc, { mode: 'static', richTextResolver, sanitize })
  const parts: { styles: string; html: string } = toHTMLParts(doc, { mode: 'hydrated' })
  void save
  void transformed
  void notification
  void errorNotification
  void executed
  void html
  void parts
  const library = createTemplateLibraryController({
    store: asynchronousTemplates,
    panel: { destroy() {}, reload() {}, setStatus() {} },
    mapTemplate: templateToBlockDef,
  })
  const reloaded: Promise<boolean> = library.reload()
  void reloaded
  const written: Promise<TemplateSaveResult> = library.saveWithResult(template)
  const choices: Promise<TemplateDef[]> = library.listForUpdate()
  const updated: Promise<TemplateSaveResult | 'stale'> = library.updateWithResult(
    template,
    doc.root,
  )
  const same: boolean = sameTemplateSnapshot(template, { ...template, node: doc.root })
  const listed: Promise<boolean> = library.reloadSaved(template.id)
  const saveOptions: SaveTemplateDialogOptions = {
    mount: document.body,
    engine,
    library,
    canvasFrame: canvas.iframe,
    device: 'tablet',
  }
  const saveTemplateDialog = openSaveTemplateDialog(saveOptions)
  const settled: Promise<void> = saveTemplateDialog.settled
  saveTemplateDialog.close()
  void written
  void choices
  void updated
  void same
  void listed
  void settled

  // @ts-expect-error Remote loading belongs to the host/ProjectStore, not App.
  app.load()
  // @ts-expect-error Engine does not own a persistence adapter.
  engine.save()
  // @ts-expect-error The currently supported document version is exactly 1.
  const unsupported: SigilDoc = { ...doc, version: 2 }
  void unsupported
  unsubscribe()
  library.destroy()
  persistence.destroy()
  canvas.destroy()
  layers.destroy()
  renderer.destroy()
  app.destroy()
  editor.destroy()
  engine.destroy()
}
