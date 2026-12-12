import {
  createId,
  findNode,
  readLinkOpening,
  type ComponentNode,
  type Engine,
  type HistoryEngine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { openContextMenu, type MenuActionItem } from './context-menu.js'
import type { CommandPaletteItem } from './command-palette.js'
import {
  normalizeSearchText as normalize,
  highlightSearchText as highlight,
  searchExcerpt as excerpt,
} from './search-excerpt.js'
import { attribute } from './link-destination.js'
import { componentClassNames, splitClassNames } from './component-class-names.js'
import {
  collectLayerStyleCatalog,
  layerStyleDeclarations,
  readStyleProperty,
  type LayerStyleDeclaration,
} from './layer-style-catalog.js'
import { openLayerStylePicker } from './layer-style-picker.js'
import {
  inheritedVisibilitySource,
  visibilityAlong,
  visibilityEffect,
  visibilityForChildren,
  type AncestorVisibility,
} from './device-visibility.js'
import { isOpaqueComponent } from './component-name.js'
import { indexEditableHeadingLevels, readMatchingHeadingLevels } from './heading-level-review.js'
import { readPhotoImage } from './album-order.js'
import { layerActionKeywords } from './layer-action-keywords.js'
import {
  handlePickShortcut,
  type LayerPickHistory,
  type PickDirection,
} from './layer-pick-history.js'
import {
  createLayerResultPicker,
  labelResultTool,
  resultTool,
  type LayerPickAction,
} from './layer-result-picker.js'
import { createLayerSearchReview, type LayerSearchReviewOptions } from './layer-search-review.js'
import { acceptsLayerBoxMode, openLayerBoxDialog, type LayerBoxMode } from './layer-box-dialog.js'
import { openLayerImageAltDialog } from './layer-image-alt-dialog.js'
import { editableLink, openLayerLinkDialog, type SelectedLink } from './layer-link-dialog.js'
import { openLayerLinkOpeningDialog } from './layer-link-opening-dialog.js'
import { openLayerLockDialog } from './layer-lock-dialog.js'
import { openLayerNamesDialog } from './layer-names-dialog.js'
import { openLayerClassesDialog } from './layer-classes-dialog.js'
import { openLayerVisibilityDialog } from './layer-visibility-dialog.js'
import { openLayerSelectionReview } from './layer-selection-review.js'
import { acceptsLayerTypography, openLayerTypographyDialog } from './layer-typography-dialog.js'
import { collectPageImageAlts } from './page-image-alt.js'
import { openHeadingLevelsDialog } from './section-heading-dialog.js'
import {
  documentTag,
  findComponentPath,
  hasDocumentChildren,
  pageDevices,
} from './component-path.js'
import { describeLayerScope, showLayerScopeName } from './layer-scope-name.js'
import { createLayerSearchPresets, MAX_LAYER_SEARCH_NAME_LENGTH } from './layer-search-presets.js'
import { samePinViewport, type SelectionPinViewport } from './selection-pins.js'
import { deviceLabel } from './style-device.js'
import { openStyleTransferDialog } from './style-transfer-dialog.js'
import type { StyleTransferSnapshot } from './style-transfer-targets.js'
import { createGalleryPhotos } from './template-gallery-photos.js'
import type { LayersPanelOptions } from './layers.js'
import type { LayerSearchGroup } from './sibling-transfer.js'
import {
  createLayerSectionMatcher,
  indexLayerSections,
  layerSectionTitles,
  type LayerSection,
} from './layer-section.js'
import {
  layerKind,
  layerKindLabel,
  layerKinds,
  layerResultKindLabel,
  type LayerKind,
} from './layer-kind.js'

const PAGE_SIZE = 30
const CLASS_PREFIX = 'class:'
const STYLE_PREFIX = 'style:'
const QUERY_WORDS = /style:[^\t\n\f\r ="]+="(?:\\[\s\S]|[^"\\])*"(?=$|[\t\n\f\r ])|[^\t\n\f\r ]+/gi

function layerQueryWords(query: string): string[] {
  return query.match(QUERY_WORDS) ?? []
}

function classFilterName(word: string): string | undefined {
  if (word.slice(0, CLASS_PREFIX.length).toLowerCase() === CLASS_PREFIX)
    return word.slice(CLASS_PREFIX.length) || undefined
}

function readStyleFilter(word: string): { property: string; value?: string } | undefined {
  if (word.slice(0, STYLE_PREFIX.length).toLowerCase() !== STYLE_PREFIX) return
  const expression = word.slice(STYLE_PREFIX.length)
  const equals = expression.indexOf('=')
  const name = equals < 0 ? expression : expression.slice(0, equals)
  const property = readStyleProperty(name)
  if (!property) return
  if (equals < 0) return { property }
  const token = expression.slice(equals + 1)
  if (token.startsWith('"')) {
    try {
      const value = (JSON.parse(token) as string).trim()
      if (value) return { property, value }
    } catch {
      return
    }
  } else if (token.trim() && !token.includes('"')) return { property, value: token.trim() }
}

function styleFilterToken(property: string, value?: string): string {
  const prefix = STYLE_PREFIX + property
  if (value === undefined) return prefix
  const token = /[\s"\\]/.test(value) ? JSON.stringify(value) : value
  return prefix + '=' + token
}

function readLayerQuery(query: string) {
  const text: string[] = []
  const classes = new Set<string>()
  const styles = new Map<string, Set<string | undefined>>()
  for (const word of layerQueryWords(query)) {
    const name = classFilterName(word)
    const style = readStyleFilter(word)
    if (name) classes.add(name)
    else if (style) {
      const values = styles.get(style.property)
      if (values) values.add(style.value)
      else styles.set(style.property, new Set([style.value]))
    } else text.push(word)
  }
  const folded = normalize(text.join(' '))
  return { terms: folded ? [...new Set(folded.split(' '))] : [], classes: [...classes], styles }
}

type LayerQuery = ReturnType<typeof readLayerQuery>

function matchingStyleDeclarations(
  node: ComponentNode,
  styles: LayerQuery['styles'],
): LayerStyleDeclaration[] | undefined {
  const declarations: LayerStyleDeclaration[] = []
  for (const declaration of layerStyleDeclarations(node, styles)) {
    const values = styles.get(declaration.property)
    if (values?.has(undefined) || values?.has(declaration.value)) declarations.push(declaration)
  }
  for (const [property, values] of styles) {
    for (const value of values) {
      if (
        !declarations.some(
          (entry) => entry.property === property && (value === undefined || value === entry.value),
        )
      )
        return
    }
  }
  return declarations
}

type KindFilter = LayerKind | 'all'

const stateLabels = {
  all: ['所有狀態', 'All states'],
  hidden: ['已隱藏', 'Hidden'],
  locked: ['已鎖定', 'Locked'],
  ancestorLocked: ['受上層鎖定', 'Locked by parent'],
  ancestorHidden: ['受上層隱藏', 'Hidden by parent'],
  device: ['依裝置隱藏', 'Hidden by device'],
  hiddenHere: ['在目前裝置隱藏', 'Hidden on this device'],
  onlyVisibleHere: ['只在目前裝置顯示', 'Only visible on this device'],
} as const
type StateFilter = keyof typeof stateLabels

function usesCanvasVisibility(state: StateFilter) {
  return state === 'ancestorHidden' || state === 'hiddenHere' || state === 'onlyVisibleHere'
}
type SearchCriteria = [query: string, kind: KindFilter, state: StateFilter, scope: string | null]
type SearchPreset = [...SearchCriteria, targets?: readonly string[]]
export type SavedLayerSearchCommand = CommandPaletteItem & { apply(): boolean }
export interface LayerSearchOrigin {
  componentId: string
  open(): boolean
}

export interface LayerStyleSearchOrigin extends LayerSearchOrigin {
  value?: string
}

export interface LayerSearchViewport {
  read(): SelectionPinViewport
  restore(viewport: SelectionPinViewport): boolean
}

const savedSearchLabels = {
  title: ['常用搜尋', 'Saved searches'],
  save: ['儲存目前搜尋', 'Save current search'],
  save_layers: ['儲存這批圖層', 'Save these layers'],
  fixed_count: ['固定 {count} 個圖層', '{count} saved layers'],
  fixed_scope: ['固定範圍 · {name}', 'Saved layers · {name}'],
  exit_fixed: ['離開固定範圍', 'Leave saved layers'],
  empty: ['尚未儲存圖層搜尋。', 'No saved layer searches.'],
  remove: ['移除搜尋「{name}」', 'Remove search “{name}”'],
  rename: ['重新命名搜尋「{name}」', 'Rename search “{name}”'],
  rename_short: ['改名', 'Rename'],
  name: ['搜尋名稱', 'Search name'],
  name_hint: ['清空名稱可恢復原本的顯示方式。', 'Clear the name to show the search criteria.'],
  save_name: ['儲存名稱', 'Save name'],
  cancel: ['取消', 'Cancel'],
  name_unavailable: ['目前無法儲存這筆搜尋的名稱。', 'The search name could not be saved.'],
  remember_size: ['記住畫布尺寸', 'Remember canvas size'],
  remember_named_size: ['記住「{name}」的畫布尺寸', 'Remember canvas size for “{name}”'],
  size_unavailable: [
    '目前無法更新這筆搜尋的畫布尺寸。',
    'The canvas size for this search could not be updated.',
  ],
  missing: ['原搜尋容器已移除', 'Search container is missing'],
  command: ['使用常用搜尋「{name}」', 'Run saved search “{name}”'],
  select_command: ['選取已儲存圖層「{name}」', 'Select saved layers “{name}”'],
} as const

export function layerDeviceSummary(node: ComponentNode, i18n?: I18n): string {
  const hiddenOn = node.hiddenOn
  if (!hiddenOn?.length) return ''
  const labels = { desktop: '桌面', tablet: '平板', mobile: '手機' }
  const devices = (['desktop', 'tablet', 'mobile'] as const)
    .filter((device) => hiddenOn.includes(device))
    .map((device) => uiText(i18n, 'device.' + device, labels[device]))
  return uiText(i18n, 'layers.hidden_on', '隱藏於{devices}').replace(
    '{devices}',
    devices.join(uiText(i18n, 'layers.device_separator', '、')),
  )
}

interface LayerSearchOptions {
  tree: HTMLElement
  collapsibleFilters?: boolean
  i18n?: I18n
  searchStorageKey?: string | false
  searchViewport?: LayerSearchViewport
  review?: LayerSearchReviewOptions
  getDevice?: () => ResponsiveDevice
  labelForNode: (node: ComponentNode, root: boolean) => string
  richText?: Pick<RichTextResolver, 'supports'>
  onActivate: (id: string) => void
  onRevealStateResult?: (id: string) => void
  onRevealConstraintSource?: (id: string) => void
  onPreviewLayer?: LayersPanelOptions['onPreviewLayer']
  onHighlightLayer?: LayersPanelOptions['onHighlightLayer']
  onPickLayerMatches?: LayersPanelOptions['onPickLayerMatches']
  onShowTree?: () => void
  onEscapeToTree?: (clearSearch: () => void) => boolean
  preserveSearchOnActivate?: () => boolean
  onSearchWithin?: (id: string) => boolean
  canEditMatches?: () => boolean
  canEditLinks?: boolean
  canEditImageDescriptions?: boolean
  canLockMatches?: boolean
  getCanvasDocument?: LayersPanelOptions['getCanvasDocument']
  acceptsSpacingValue?: LayersPanelOptions['acceptsSpacingValue']
  acceptsTypographyValue?: LayersPanelOptions['acceptsTypographyValue']
  acceptsStyleDeclaration?: LayersPanelOptions['acceptsStyleDeclaration']
  acceptsImageAttribute?: LayersPanelOptions['acceptsImageAttribute']
  colorPins?: LayersPanelOptions['colorPins']
  readCopiedStyles?: LayersPanelOptions['readCopiedStyles']
  batch?: {
    groups(
      ids: readonly string[],
      unlocking: boolean,
    ): { groups: readonly LayerSearchGroup[]; preferred: string | undefined } | undefined
    select(ids: readonly string[], key: string, trigger: HTMLButtonElement): void
    canSelectSaved(ids: readonly string[]): boolean
    selectSaved(ids: readonly string[]): boolean
    unlock(
      ids: readonly string[],
      key: string,
      trigger: HTMLButtonElement,
      onApplied: (count: number) => void,
    ): void
  }
}

interface LayerMatch {
  id: string
  name: string
  kind: LayerKind
  kindLabel: string
  path: string
  parentId?: string
  excerpt: string
  href: string
  styles?: LayerStyleDeclaration[]
  deviceVisibility: string
  hidden: boolean
  locked: boolean
  image?: { id: string; src: string }
  source?: LayerConstraintSource
  section?: LayerSection
  sectionTerms: string[]
  group?: ResultGroup
}

type EditableMatch = {
  node: ComponentNode
  path: string
  parentId: string
  native: boolean
  link?: SelectedLink
  imageId?: string
}
type StyleAction = LayerBoxMode | 'typography'
type MatchAction =
  | 'rename'
  | 'classes'
  | 'visibility'
  | 'destination'
  | 'opening'
  | 'image-alt'
  | 'heading-levels'
  | 'copied-styles'
  | 'lock'
  | 'unlock'
  | StyleAction

const styleActions = [
  ['spacing', '調整相符圖層的間距（{count}）', 'Adjust spacing for matches ({count})'],
  ['size', '調整相符圖層的尺寸（{count}）', 'Adjust size for matches ({count})'],
  ['appearance', '調整相符圖層的外觀（{count}）', 'Adjust appearance for matches ({count})'],
  ['typography', '套用相符圖層的文字排版（{count}）', 'Apply typography to matches ({count})'],
] as const

type LayerConstraintSource = { id: string; name: string; kind: 'locked' | 'hidden' }

interface ResultGroup {
  count: number
  firstByHeading: Map<string, LayerSection | null>
}

function recordResultGroup(
  groups: Map<string, ResultGroup>,
  kind: LayerKind,
  name: string,
  section: LayerSection | undefined,
  foldTitle: (title: string) => string,
  onPage: boolean,
): ResultGroup | undefined {
  const key = kind + '/' + normalize(name)
  let group = groups.get(key)
  if (!group) {
    // Track later matches only when they can disambiguate a result already on screen.
    if (!onPage) return
    group = { count: 0, firstByHeading: new Map() }
    groups.set(key, group)
  }
  group.count++
  if (section) {
    const leaf = foldTitle(section.title)
    const first = group.firstByHeading.get(leaf)
    if (first === undefined) group.firstByHeading.set(leaf, section)
    else if (first !== section) group.firstByHeading.set(leaf, null)
  }
  return group
}

function findLayers(
  root: ComponentNode,
  { sections, headingTitles }: ReturnType<typeof indexLayerSections>,
  { terms, classes, styles }: LayerQuery,
  { kind: selectedKind, state }: { kind: KindFilter; state: StateFilter },
  limit: number,
  options: LayerSearchOptions,
  area?: { path: readonly ComponentNode[]; members?: readonly ComponentNode[] },
  targets?: ReadonlySet<string>,
) {
  const matches: LayerMatch[] = []
  const matchingIds: string[] = []
  const reviewIds: string[] = []
  const editableMatches: EditableMatch[] = []
  let lockedMatches = 0
  const collectEditable = options.canEditMatches !== undefined
  const collectNativeEdits = options.canEditLinks || options.canEditImageDescriptions
  const unlocking = state === 'locked' && options.canLockMatches
  const counts = new Map<LayerKind, number>()
  const groups = new Map<string, ResultGroup>()
  const sourceLabels = new Map<string, LayerConstraintSource>()
  const device = options.getDevice?.() ?? 'desktop'
  const visibilityDevices = usesCanvasVisibility(state)
    ? state === 'onlyVisibleHere'
      ? [device, ...pageDevices.filter((entry) => entry !== device)]
      : [device]
    : []
  const hasQueryFilters = classes.length > 0 || styles.size > 0
  const checksSource =
    state === 'ancestorHidden' || state === 'ancestorLocked' || state === 'hiddenHere'
  const foldedTitles = new Map<string, string>()
  function foldTitle(title: string): string {
    let folded = foldedTitles.get(title)
    if (folded === undefined) {
      folded = normalize(title)
      foldedTitles.set(title, folded)
    }
    return folded
  }
  const inSection = createLayerSectionMatcher(foldTitle)
  function blocksNativeDescendants(
    node: ComponentNode,
    managed = isOpaqueComponent(node, options),
  ) {
    const tag = documentTag(node)
    return (
      managed ||
      tag.includes('-') ||
      attribute(node, 'is') !== undefined ||
      !hasDocumentChildren(tag)
    )
  }
  function editableImageId(node: ComponentNode): string | undefined {
    const tag = documentTag(node)
    if (attribute(node, 'is') !== undefined) return
    const image =
      tag === 'picture' ? readPhotoImage(node, options) : tag === 'img' ? node : undefined
    if (
      image &&
      !image.locked &&
      !image.children?.length &&
      attribute(image, 'is') === undefined &&
      Object.keys(image.attributes ?? {}).filter((key) => key.toLowerCase() === 'alt').length <= 1
    )
      return image.id
  }
  let total = 0
  let count = 0
  function visit(
    node: ComponentNode,
    path: string,
    foldedPath: string,
    parentId?: string,
    lockedParent?: ComponentNode,
    ancestors: readonly AncestorVisibility[] = [],
    blockedNativeParent = false,
  ): void {
    let targeted = !targets || targets.has(node.id)
    if (targeted && classes.length) {
      const classNames = componentClassNames(node)
      targeted = classes.every((name) => classNames.includes(name))
    }
    const declarations =
      targeted && styles.size && (node.style || node.responsiveStyles)
        ? matchingStyleDeclarations(node, styles)
        : undefined
    if (styles.size && !declarations) targeted = false
    if (!targeted && !node.children?.length) return
    const name = options.labelForNode(node, node === root)
    const current = ancestors[0]
    const effect = current && !current.blocked ? visibilityEffect(node, device) : undefined
    const nextVisibility = current
      ? ancestors.map((ancestor, index) => {
          if (ancestor.blocked) return ancestor
          const nextEffect =
            index === 0 ? effect : visibilityEffect(node, visibilityDevices[index]!)
          return visibilityForChildren(ancestor, node, nextEffect)
        })
      : ancestors
    const projected = nextVisibility[0]
    const sourceNode =
      state === 'ancestorLocked'
        ? lockedParent
        : checksSource && current
          ? inheritedVisibilitySource(current, effect)
          : undefined
    let source = sourceNode && sourceLabels.get(sourceNode.id)
    if (sourceNode && !source) {
      source = {
        id: sourceNode.id,
        name: options.labelForNode(sourceNode, sourceNode === root),
        kind: state === 'ancestorLocked' ? 'locked' : 'hidden',
      }
      sourceLabels.set(source.id, source)
    }
    const managed = isOpaqueComponent(node, options)
    const kind = layerKind(node, options.richText)
    const kindLabel = layerResultKindLabel(node, kind, options.i18n)
    const text = managed ? '' : (node.content ?? '')
    const headingText = headingTitles.get(node.id) ?? ''
    const alt = attribute(node, 'alt') ?? ''
    const aria = attribute(node, 'aria-label') ?? ''
    const id = attribute(node, 'id')
    const htmlId = id ? '#' + id : ''
    const href = kind === 'link' && !managed ? (attribute(node, 'href') ?? '') : ''
    const deviceVisibility = layerDeviceSummary(node, options.i18n)
    const searchable = terms.length
      ? normalize(
          [
            name,
            kindLabel,
            node.type,
            node.tagName,
            node.shortcode?.name,
            text,
            headingText,
            alt,
            aria,
            htmlId,
            href,
            deviceVisibility,
            source?.name,
            node.id,
          ].join(' '),
        )
      : ''
    // Paths and headings narrow matches to words found on the component or its source.
    const hiddenHere = !!(projected?.blocked || projected?.hidden)
    let matchesState: boolean
    switch (state) {
      case 'all':
        matchesState = true
        break
      case 'device':
        matchesState = !!node.hiddenOn?.length
        break
      case 'ancestorLocked':
      case 'ancestorHidden':
        matchesState = !!source
        break
      case 'hiddenHere':
        matchesState = hiddenHere
        break
      case 'onlyVisibleHere':
        matchesState =
          !hiddenHere &&
          nextVisibility.every(({ blocked, hidden }, index) => index === 0 || !!(blocked || hidden))
        break
      default:
        matchesState = !!node[state]
    }
    const matchesNode =
      targeted &&
      matchesState &&
      (!terms.length || hasQueryFilters || terms.some((term) => searchable.includes(term)))
    const section = sections.get(node.id)
    const sectionTerms = matchesNode
      ? terms.filter((term) => !searchable.includes(term) && !foldedPath.includes(term))
      : []
    if (matchesNode && sectionTerms.every((term) => inSection(section, term))) {
      total++
      counts.set(kind, (counts.get(kind) ?? 0) + 1)
      const include = selectedKind === 'all' || kind === selectedKind
      if (include) {
        count++
        if (options.review) reviewIds.push(node.id)
        if (options.batch && !area?.members && !checksSource) matchingIds.push(node.id)
        if (collectEditable && node !== root) {
          if (lockedParent || (node.locked && !unlocking)) lockedMatches++
          else {
            const native = !unlocking && !managed && !blockedNativeParent
            const link =
              native && options.canEditLinks && kind === 'link' ? editableLink(node) : undefined
            const imageId =
              native && options.canEditImageDescriptions && kind === 'image'
                ? editableImageId(node)
                : undefined
            editableMatches.push({
              node,
              path,
              parentId: parentId ?? root.id,
              native,
              link,
              imageId,
            })
          }
        }
      }
      const group =
        include && sections.size
          ? recordResultGroup(groups, kind, name, section, foldTitle, matches.length < limit)
          : undefined
      if (include && matches.length < limit) {
        const tag = kind === 'image' && !managed ? documentTag(node) : undefined
        const image =
          tag === 'picture' ? readPhotoImage(node, options) : tag === 'img' ? node : undefined
        const details = [href, headingText, text, alt, aria, htmlId, node.id]
        const best = details.find((value) => terms.some((term) => normalize(value).includes(term)))
        const snippet =
          best ||
          href ||
          headingText ||
          text ||
          alt ||
          aria ||
          htmlId ||
          (!managed &&
            node.children?.find(
              (child) => child.content?.trim() && !isOpaqueComponent(child, options),
            )?.content) ||
          node.id
        matches.push({
          id: node.id,
          name,
          kind,
          kindLabel,
          path,
          parentId: parentId === root.id ? undefined : parentId,
          excerpt:
            snippet === href || normalize(snippet) === normalize(name)
              ? ''
              : excerpt(snippet, terms),
          href: href === name ? '' : href,
          styles: declarations,
          deviceVisibility,
          hidden: !!node.hidden,
          locked: !!node.locked,
          image: image ? { id: image.id, src: attribute(image, 'src')?.trim() ?? '' } : undefined,
          source,
          section,
          sectionTerms,
          group,
        })
      }
    }
    if (!area?.members && node.children?.length) {
      const nextPath = path ? path + ' › ' + name : name
      const nextFoldedPath = foldedPath + ' ' + normalize(name)
      const nextLock =
        lockedParent ??
        (node.locked && (collectEditable || state === 'ancestorLocked') ? node : undefined)
      const nextNativeBlock =
        !!collectNativeEdits && (blockedNativeParent || blocksNativeDescendants(node, managed))
      for (const child of node.children)
        visit(child, nextPath, nextFoldedPath, node.id, nextLock, nextVisibility, nextNativeBlock)
    }
  }
  if (area) {
    const names = area.path.map((node) => options.labelForNode(node, node === root))
    const path = names.join(' › ')
    const foldedPath = names.map(normalize).join(' ')
    const locked =
      collectEditable || state === 'ancestorLocked'
        ? area.path.find((node) => node.locked)
        : undefined
    const ancestors = visibilityDevices.map((entry) => visibilityAlong(area.path, entry))
    const blockedNative =
      !!collectNativeEdits && area.path.some((node) => blocksNativeDescendants(node))
    const parent = area.path.at(-1)
    for (const child of area.members ?? parent?.children ?? [])
      visit(child, path, foldedPath, parent?.id, locked, ancestors, blockedNative)
  } else
    visit(
      root,
      '',
      '',
      undefined,
      undefined,
      visibilityDevices.map(() => ({})),
    )
  return { matches, count, total, counts, matchingIds, reviewIds, editableMatches, lockedMatches }
}

function resultSection(match: LayerMatch): string {
  const { section, sectionTerms, group } = match
  if (!section || (!sectionTerms.length && (!group || group.count < 2))) return ''
  const leaf = normalize(section.title)
  const needsParent =
    group?.firstByHeading.get(leaf) === null || sectionTerms.some((term) => !leaf.includes(term))
  const titles = needsParent ? layerSectionTitles(section) : [section.title]
  const existing = new Set([match.name, ...match.path.split(' › ')].map(normalize))
  return titles.filter((title) => !existing.has(normalize(title))).join(' › ')
}

const quickKindIcons: [LayerKind, string][] = [
  ['text', 'M4 7V4h16v3M12 4v16M8 20h8'],
  [
    'image',
    'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l5-5 4 4 4-5 5 5M14 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
  ],
  [
    'link',
    'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19',
  ],
]

function quickKindControls(doc: Document) {
  const group = doc.createElement('div')
  group.className = 'sigil-layer-quick-kinds'
  group.setAttribute('role', 'group')
  const buttons = new Map<LayerKind, HTMLButtonElement>()
  for (const [kind, icon] of quickKindIcons) {
    const button = doc.createElement('button')
    button.type = 'button'
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    const path = doc.createElementNS(svg.namespaceURI, 'path')
    path.setAttribute('d', icon)
    svg.append(path)
    button.append(svg)
    group.append(button)
    buttons.set(kind, button)
  }
  return { group, buttons }
}

export function createLayerSearch(engine: Engine, opts: LayerSearchOptions) {
  const doc = opts.tree.ownerDocument
  const el = doc.createElement('div')
  el.className = 'sigil-layer-search'
  el.style.overflowWrap = 'anywhere'
  const controls = doc.createElement('div')
  controls.className = 'sigil-layer-search-controls'
  controls.style.display = 'flex'
  const field = doc.createElement('div')
  field.className = 'sigil-layer-search-field'
  const input = doc.createElement('input')
  input.type = 'search'
  input.className = 'sigil-input sigil-layer-search-input'
  input.style.cssText = 'min-width:0;flex:1'
  const clear = doc.createElement('button')
  clear.type = 'button'
  clear.className = 'sigil-layer-search-clear'
  clear.textContent = '×'
  clear.hidden = true
  field.append(input, clear)
  const disclosure = doc.createElement('button')
  disclosure.type = 'button'
  disclosure.className = 'sigil-btn sigil-layer-search-disclosure'
  disclosure.hidden = true
  const quickKinds = opts.collapsibleFilters ? quickKindControls(doc) : undefined
  controls.append(field)
  if (quickKinds) controls.append(quickKinds.group)
  controls.append(disclosure)

  const filters = doc.createElement('div')
  filters.className = 'sigil-layer-search-filters'
  function filterControl(key: 'kind' | 'state') {
    const label = doc.createElement('label')
    label.className = 'sigil-layer-search-filter'
    const caption = doc.createElement('span')
    caption.className = 'sigil-layer-search-filter-label'
    caption.id = 'sigil-layer-' + key + '-' + createId()
    const select = doc.createElement('select')
    select.className = 'sigil-layer-search-' + key + '-filter'
    select.setAttribute('aria-labelledby', caption.id)
    label.append(caption, select)
    filters.append(label)
    return { caption, select }
  }
  const { caption, select: filter } = filterControl('kind')
  const { caption: stateCaption, select: stateFilter } = filterControl('state')
  const filterReset = doc.createElement('button')
  filterReset.type = 'button'
  filterReset.className = 'sigil-btn sigil-layer-search-reset-filters'
  filterReset.hidden = true
  const activeFilters = doc.createElement('div')
  activeFilters.className = 'sigil-layer-active-filters'
  activeFilters.hidden = true
  const queryFilters = doc.createElement('div')
  queryFilters.className = 'sigil-layer-active-filters'
  queryFilters.setAttribute('role', 'group')
  queryFilters.hidden = true
  function removableFilter(parent = activeFilters) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn'
    button.hidden = true
    const label = doc.createElement('span')
    const remove = doc.createElement('span')
    remove.textContent = '×'
    remove.setAttribute('aria-hidden', 'true')
    button.append(label, remove)
    parent.append(button)
    return { button, label }
  }
  const activeKind = removableFilter()
  const activeState = removableFilter()
  const kindOptions = new Map<KindFilter, HTMLOptionElement>()
  for (const kind of ['all', ...layerKinds] as const) {
    const option = doc.createElement('option')
    option.value = kind
    filter.append(option)
    kindOptions.set(kind, option)
  }
  const stateOptions = new Map<StateFilter, HTMLOptionElement>()
  for (const state of Object.keys(stateLabels) as StateFilter[]) {
    const option = doc.createElement('option')
    option.value = state
    stateFilter.append(option)
    stateOptions.set(state, option)
  }

  const scopeBar = doc.createElement('div')
  scopeBar.className = 'sigil-layer-search-scope'
  scopeBar.hidden = true
  const scopeName = doc.createElement('span')
  scopeName.className = 'sigil-layer-search-scope-name'
  scopeName.id = 'sigil-layer-scope-' + createId()
  const within = doc.createElement('button')
  within.type = 'button'
  within.className = 'sigil-btn sigil-layer-search-within'
  const parents = doc.createElement('button')
  parents.type = 'button'
  parents.className = 'sigil-btn sigil-layer-search-menu'
  parents.setAttribute('aria-haspopup', 'menu')
  parents.setAttribute('aria-expanded', 'false')
  parents.hidden = true
  const entirePage = doc.createElement('button')
  entirePage.type = 'button'
  entirePage.className = 'sigil-btn sigil-layer-search-page'
  scopeBar.append(scopeName, within, parents, entirePage)

  const savedPanel = doc.createElement('details')
  savedPanel.className = 'sigil-layer-saved-searches'
  const savedToggle = doc.createElement('summary')
  const saveSearch = doc.createElement('button')
  saveSearch.type = 'button'
  saveSearch.className = 'sigil-btn'
  const saveLayers = doc.createElement('button')
  saveLayers.type = 'button'
  saveLayers.className = 'sigil-btn'
  saveLayers.hidden = true
  const saveActions = doc.createElement('div')
  saveActions.className = 'sigil-layer-save-actions'
  saveActions.append(saveSearch, saveLayers)
  const savedList = doc.createElement('ul')
  savedList.className = 'sigil-layer-saved-list'
  const savedEmpty = doc.createElement('p')
  savedEmpty.hidden = true
  const savedRename = doc.createElement('form')
  savedRename.className = 'sigil-layer-saved-rename'
  const savedNameLabel = doc.createElement('label')
  const savedName = doc.createElement('input')
  savedName.id = savedNameLabel.htmlFor = 'sigil-layer-saved-name-' + createId()
  savedName.type = 'text'
  savedName.className = 'sigil-input'
  savedName.autocomplete = 'off'
  savedName.maxLength = MAX_LAYER_SEARCH_NAME_LENGTH
  const savedNameHint = doc.createElement('small')
  savedNameHint.id = savedName.id + '-hint'
  savedName.setAttribute('aria-describedby', savedNameHint.id)
  const savedNameActions = doc.createElement('div')
  const confirmName = doc.createElement('button')
  confirmName.type = 'submit'
  confirmName.className = 'sigil-btn'
  const cancelName = doc.createElement('button')
  cancelName.type = 'button'
  cancelName.className = 'sigil-btn'
  savedNameActions.append(confirmName, cancelName)
  savedRename.append(savedNameLabel, savedName, savedNameHint, savedNameActions)
  const savedNotice = doc.createElement('p')
  savedNotice.setAttribute('role', 'status')
  savedNotice.hidden = true
  savedPanel.append(savedToggle, saveActions, savedNotice, savedList, savedEmpty)

  const results = doc.createElement('div')
  results.className = 'sigil-layer-search-results'
  results.id = 'sigil-layer-results-' + createId()
  input.setAttribute('aria-controls', results.id)
  filter.setAttribute('aria-controls', results.id)
  stateFilter.setAttribute('aria-controls', results.id)
  results.hidden = true
  const status = doc.createElement('div')
  status.className = 'sigil-layer-search-status'
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const resultHeader = doc.createElement('div')
  resultHeader.className = 'sigil-layer-search-result-header'
  const resultOptions = doc.createElement('button')
  resultOptions.type = 'button'
  resultOptions.className = 'sigil-btn sigil-layer-result-options'
  resultOptions.dataset.layerResultOptions = ''
  resultOptions.hidden = true
  const groupToggle = resultTool(doc, 'group')
  resultHeader.append(status, groupToggle, resultOptions)
  const resultTools = doc.createElement('div')
  resultTools.id = results.id + '-actions'
  resultTools.hidden = true
  resultOptions.setAttribute('aria-controls', resultTools.id)
  const resultActions = doc.createElement('div')
  resultActions.className = 'sigil-layer-search-actions'
  resultActions.hidden = true
  const reviewResults = resultTool(doc, 'review')
  reviewResults.setAttribute('aria-haspopup', 'dialog')
  const stepResults = resultTool(doc, 'step')
  const matchMenu = resultTool(doc, 'batch')
  matchMenu.classList.add('sigil-layer-search-menu')
  matchMenu.setAttribute('aria-haspopup', 'menu')
  matchMenu.setAttribute('aria-expanded', 'false')
  const excludedResult = doc.createElement('span')
  excludedResult.id = results.id + '-batch-excluded'
  excludedResult.hidden = true
  const batchBar = doc.createElement('div')
  batchBar.className = 'sigil-layer-search-batch'
  batchBar.id = results.id + '-groups'
  groupToggle.setAttribute('aria-controls', batchBar.id)
  batchBar.hidden = true
  const batchScope = doc.createElement('span')
  batchScope.id = 'sigil-layer-search-batch-' + createId()
  const groupMatch = doc.createElement('span')
  groupMatch.id = batchScope.id + '-member'
  groupMatch.hidden = true
  const groupPicker = doc.createElement('label')
  groupPicker.className = 'sigil-layer-search-group'
  const groupCaption = doc.createElement('span')
  const groupSelect = doc.createElement('select')
  groupSelect.className = 'sigil-input'
  groupPicker.append(groupCaption, groupSelect)
  const selectMatches = doc.createElement('button')
  selectMatches.type = 'button'
  selectMatches.className = 'sigil-btn'
  selectMatches.setAttribute('aria-describedby', batchScope.id)
  const groupOnly = doc.createElement('button')
  groupOnly.type = 'button'
  groupOnly.className = 'sigil-btn sigil-layer-search-group-only'
  groupOnly.hidden = true
  groupOnly.setAttribute('aria-pressed', 'false')
  batchBar.append(groupPicker, batchScope, selectMatches, groupOnly, groupMatch)
  const list = doc.createElement('div')
  list.className = 'sigil-layer-search-list'
  list.id = results.id + '-list'
  const picker = createLayerResultPicker(doc, list, batchText)
  resultActions.append(stepResults, reviewResults, picker.toggle, matchMenu, excludedResult)
  groupOnly.setAttribute('aria-controls', list.id)
  const unavailable = doc.createElement('span')
  unavailable.className = 'sigil-layer-location-note'
  unavailable.id = 'sigil-layer-preview-note-' + createId()
  const more = doc.createElement('button')
  more.type = 'button'
  more.className = 'sigil-btn sigil-layer-search-more'
  resultTools.append(...(opts.batch ? [batchBar] : []), resultActions, picker.actions)
  const resultBar = doc.createElement('div')
  resultBar.className = 'sigil-layer-result-bar'
  resultBar.append(resultHeader, resultTools)
  results.append(resultBar, list, more)
  const searchOptions = doc.createElement('div')
  searchOptions.className = 'sigil-layer-search-options'
  searchOptions.id = 'sigil-layer-search-options-' + createId()
  disclosure.setAttribute('aria-controls', searchOptions.id)
  const searchSyntax = doc.createElement('p')
  searchSyntax.className = 'sigil-layer-search-syntax sigil-muted'
  const stylePicker = doc.createElement('button')
  stylePicker.type = 'button'
  stylePicker.className = 'sigil-btn sigil-layer-style-picker-trigger'
  stylePicker.setAttribute('aria-haspopup', 'dialog')
  const filterActions = doc.createElement('div')
  filterActions.className = 'sigil-layer-filter-actions'
  filterActions.append(filterReset, stylePicker)
  searchOptions.append(filters, filterActions, searchSyntax, savedPanel)
  const returnToSource = doc.createElement('button')
  returnToSource.type = 'button'
  returnToSource.className = 'sigil-btn sigil-layer-search-return'
  returnToSource.hidden = true
  const sameValue = doc.createElement('button')
  sameValue.type = 'button'
  sameValue.className = 'sigil-btn sigil-layer-style-value-filter'
  sameValue.hidden = true
  const sourceActions = doc.createElement('div')
  sourceActions.className = 'sigil-layer-search-source-actions'
  sourceActions.hidden = true
  sourceActions.append(returnToSource, sameValue)
  const sourceFeedback = doc.createElement('p')
  sourceFeedback.setAttribute('role', 'status')
  sourceFeedback.className = 'sigil-muted'
  sourceFeedback.hidden = true
  el.append(
    sourceActions,
    sourceFeedback,
    controls,
    activeFilters,
    queryFilters,
    scopeBar,
    searchOptions,
    results,
  )

  let composing = false
  let destroyed = false
  let visible = true
  let pendingRefresh = false
  let cssSearch:
    | {
        rootId: string
        kind: 'class' | 'style'
        origin: LayerSearchOrigin
        declaration?: { property: string; value: string }
        restoreSearch(): void
      }
    | undefined
  let restoredSearchScroll: number | undefined
  let limit = PAGE_SIZE
  let sectionCache:
    | {
        root: ComponentNode
        index: ReturnType<typeof indexLayerSections>
        headings?: ReturnType<typeof indexEditableHeadingLevels>
      }
    | undefined
  let buttons: HTMLButtonElement[] = []
  let matchingIds: readonly string[] = []
  let reviewIds: readonly string[] = []
  const review =
    opts.review &&
    createLayerSearchReview(
      engine,
      opts.review,
      opts.labelForNode,
      opts.i18n,
      opts.richText,
      (id) => {
        const index = reviewIds.indexOf(id)
        if (index >= buttons.length) {
          const page = PAGE_SIZE * (Math.floor(index / PAGE_SIZE) + 1)
          if (groupView) groupView.limit = Math.max(groupView.limit, page)
          else limit = Math.max(limit, page)
          refresh()
        }
        const target = buttons.find((button) => button.dataset.layerResult === id) ?? input
        target.focus({ preventScroll: true })
        target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      },
    )
  let matchSource:
    | {
        root: ComponentNode
        matches: EditableMatch[]
        selected: EditableMatch[]
        excluded: ReadonlySet<string>
        lockedCount: number
      }
    | undefined
  let matchSelection: { rootId: string; query: string; retained: ReadonlySet<string> } | undefined
  const history = engine as Partial<HistoryEngine>
  let lastMatchEdit:
    | { root: ComponentNode; query: string; count: number; action: MatchAction; entry?: number }
    | undefined
  let closeMatchDialog: (() => void) | undefined
  let closeSearchMenu: (() => void) | undefined
  let closeStylePicker: (() => void) | undefined
  let stylePickerRoot: ComponentNode | undefined
  let pickedGroup: { key: string; unlocking: boolean } | undefined
  let displayedGroups: { groups: readonly LayerSearchGroup[]; locale: string } | undefined
  let activeGroup: LayerSearchGroup | undefined
  let groupView: { key: string; rootId: string; limit: number } | undefined
  let selectedKind: KindFilter = 'all'
  let compactSearch = false
  let optionsOpen = false
  let desktopOpen = !opts.collapsibleFilters
  let resultToolsOpen = false
  let hasGroups = false
  let groupsOpen = false
  let selectedState: StateFilter = 'all'
  let previewId: string | null = null
  let previewUnavailable = false
  let activating = false
  let suspended = false
  let scope:
    | {
        id: string
        name: ReturnType<typeof describeLayerScope>
        root: ComponentNode
        path: ComponentNode[]
      }
    | undefined
  let displayedName: ReturnType<typeof describeLayerScope> | undefined
  let displayedTemplate = ''
  let fixedScope:
    | {
        rootId: string
        revision: string
        label: string
        criteria: SearchCriteria
        ids: ReadonlySet<string>
      }
    | undefined
  let candidate: { id: string; root: ComponentNode; path: ComponentNode[] } | undefined
  const events = new AbortController()
  const { signal } = events
  let photoGallery: ReturnType<typeof createGalleryPhotos> | undefined
  let photoFrame: HTMLIFrameElement | undefined
  const resultThumbnails: HTMLElement[] = []
  const localPresets = new Map<string, ReturnType<typeof createLayerSearchPresets>>()
  let persistentPresets:
    { rootId: string; store: ReturnType<typeof createLayerSearchPresets> } | undefined
  let drawnPresetRoot: ComponentNode | undefined
  let savedKeys: readonly string[] = []
  let editingPreset: { rootId: string; key: string; savedAt: number } | undefined
  let composingPresetName = false
  const renameButtons = new Map<string, HTMLButtonElement>()
  const savedControls = new WeakMap<
    HTMLButtonElement | HTMLInputElement,
    { key: string; action: 'apply' | 'rename' | 'remove' | 'viewport' }
  >()

  function savedText(key: keyof typeof savedSearchLabels) {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      opts.i18n,
      'layers.saved_search_' + key,
      savedSearchLabels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  function presetStore(rootId: string) {
    const key = opts.searchStorageKey
    if (key) {
      if (persistentPresets?.rootId !== rootId) {
        persistentPresets?.store.destroy()
        persistentPresets = {
          rootId,
          store: createLayerSearchPresets(doc.defaultView, key, rootId, () =>
            syncSavedSearches(true),
          ),
        }
      }
      return persistentPresets.store
    }
    let store = localPresets.get(rootId)
    if (!store) {
      store = createLayerSearchPresets(null, '', rootId, () => undefined)
      localPresets.set(rootId, store)
    }
    return store
  }

  function searchCriteria(): SearchCriteria | undefined {
    const query = input.value.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/gu, '')
    if (scope && !scope.path.length) return
    if (normalize(query) || selectedKind !== 'all' || selectedState !== 'all' || scope)
      return [query, selectedKind, selectedState, scope?.id ?? null]
  }

  function currentPreset(): string | undefined {
    const criteria = !fixedScope && searchCriteria()
    if (criteria) return JSON.stringify(criteria)
  }

  function fixedPreset(): string | undefined {
    const criteria = fixedScope?.criteria ?? searchCriteria()
    const source = matchSource
    if (!criteria || !source?.selected.length || source.root !== engine.getTree()) return
    return JSON.stringify([...criteria, source.selected.map(({ node }) => node.id).sort()])
  }

  function saveSelection(ids: readonly string[], name: string): boolean {
    const root = engine.getTree()
    const key = JSON.stringify(['', 'all', 'all', null, [...ids].sort()] satisfies SearchPreset)
    const saved = presetStore(root.id).save(key, name)
    syncSavedSearches(true)
    return saved
  }

  function decodePreset(key: string): SearchPreset | undefined {
    try {
      const value: unknown = JSON.parse(key)
      if (
        Array.isArray(value) &&
        (value.length === 4 || value.length === 5) &&
        typeof value[0] === 'string' &&
        kindOptions.has(value[1]) &&
        stateOptions.has(value[2]) &&
        (typeof value[3] === 'string' || value[3] === null)
      ) {
        const criteria: SearchCriteria = [value[0], value[1], value[2], value[3]]
        if (value.length === 4) return criteria
        const ids: unknown = value[4]
        if (Array.isArray(ids) && ids.length && ids.every((id) => typeof id === 'string' && id))
          return [...criteria, ids]
      }
    } catch {
      // Ignore damaged browser entries.
    }
  }

  function applyPreset(
    preset: SearchPreset,
    rootId: string,
    viewport?: SelectionPinViewport,
    name?: string,
  ): boolean {
    const [query, kind, state, container, targets] = preset
    let root = engine.getTree()
    const scopedContainer = targets ? null : container
    let path = scopedContainer ? findComponentPath(root, scopedContainer) : []
    if (root.id !== rootId || (scopedContainer && path.length < 2)) {
      syncSavedSearches(true)
      return false
    }
    preview(null)
    const controls = opts.searchViewport
    if (viewport && controls && !samePinViewport(controls.read(), viewport)) {
      if (!controls.restore(viewport) || destroyed) return false
      root = engine.getTree()
      path = scopedContainer ? findComponentPath(root, scopedContainer) : []
      if (root.id !== rootId || (scopedContainer && path.length < 2)) return false
    }
    const details = targets ? describePreset(preset, root) : undefined
    fixedScope = targets
      ? {
          rootId,
          revision: createId(),
          label: name || details?.criteria || fixedCount(targets.length),
          criteria: [query, kind, state, container],
          ids: new Set(targets),
        }
      : undefined
    matchSelection = undefined
    if (picker.active) picker.setScope()
    input.value = targets ? '' : query
    selectedKind = filter.value = targets ? 'all' : kind
    selectedState = stateFilter.value = targets && state !== 'locked' ? 'all' : state
    scope = scopedContainer
      ? { id: scopedContainer, name: describeLayerScope(path, opts.labelForNode), root, path }
      : undefined
    groupView = undefined
    limit = PAGE_SIZE
    finishPresetRename(false)
    savedPanel.open = false
    refresh()
    input.focus({ preventScroll: true })
    return true
  }

  function describePreset(
    preset: SearchPreset,
    root: ComponentNode,
    viewport?: SelectionPinViewport,
  ) {
    const [query, kind, state, container, targets] = preset
    const path = container ? findComponentPath(root, container) : []
    const criteria = [
      query,
      kind === 'all' ? '' : layerKindLabel(kind, opts.i18n),
      state === 'all' ? '' : stateText(state, stateLabels[state]),
    ]
      .filter(Boolean)
      .join(' · ')
    const disabled = !targets && !!container && path.length < 2
    const area = container
      ? disabled
        ? savedText('missing')
        : path.length > 1
          ? describeLayerScope(path, opts.labelForNode).title
          : ''
      : ''
    const size =
      viewport && opts.searchViewport
        ? [
            deviceLabel(viewport.device, opts.i18n),
            viewport.width === null ? '' : `${viewport.width} px`,
          ]
            .filter(Boolean)
            .join(' ')
        : ''
    const members = targets ? fixedCount(targets.length) : ''
    return { criteria, area, disabled, size, members }
  }

  function fixedCount(count: number): string {
    return savedText('fixed_count').replace('{count}', String(count))
  }

  function recallPreset(preset: SearchPreset, rootId: string, key: string, savedAt: number) {
    if (destroyed || engine.getTree().id !== rootId) return false
    const entry = presetStore(rootId)
      .list()
      .find((item) => item.key === key && item.savedAt === savedAt)
    return !!entry && applyPreset(preset, rootId, entry.viewport, entry.name)
  }

  function savedSearchCommands(): SavedLayerSearchCommand[] {
    if (destroyed) return []
    const root = engine.getTree()
    return presetStore(root.id)
      .list()
      .flatMap(({ key, savedAt, name, viewport }) => {
        const preset = decodePreset(key)
        if (!preset) return []
        const { criteria, area, disabled, size, members } = describePreset(preset, root, viewport)
        const description = [criteria, area, size, members].filter(Boolean).join(' · ')
        const displayName = name || criteria || area || members
        const commands: SavedLayerSearchCommand[] = [
          {
            id: 'saved-layer-search-' + createId(),
            label: savedText('command').replace('{name}', () => displayName),
            description,
            keywords: ['常用搜尋 圖層', 'saved layer search', description],
            searchOnly: true,
            pinnable: false,
            disabled,
            apply() {
              if (!recallPreset(preset, root.id, key, savedAt)) return false
              input.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
              return true
            },
          },
        ]
        const targets = preset[4]
        if (targets && opts.batch?.canSelectSaved(targets))
          commands.push({
            id: 'select-saved-layers-' + createId(),
            label: savedText('select_command').replace('{name}', () => displayName),
            description: members,
            keywords: ['多選 常用圖層', 'multi-select saved layers'],
            searchOnly: true,
            pinnable: false,
            apply() {
              return (
                !destroyed &&
                engine.getTree().id === root.id &&
                presetStore(root.id)
                  .list()
                  .some((item) => item.key === key && item.savedAt === savedAt) &&
                !!opts.batch?.selectSaved(targets)
              )
            },
          })
        return commands
      })
  }

  function finishPresetRename(restoreFocus = true) {
    const edited = editingPreset
    editingPreset = undefined
    composingPresetName = false
    savedRename.remove()
    savedNotice.hidden = true
    if (restoreFocus && edited) {
      const button = renameButtons.get(edited.key) ?? savedToggle
      button.focus({ preventScroll: true })
    }
  }

  function syncSavedSearches(redraw = false) {
    if (destroyed || !savedPanel.open) return
    const root = engine.getTree()
    if (redraw || drawnPresetRoot !== root) {
      drawnPresetRoot = root
      const entries = presetStore(root.id).list()
      savedKeys = entries.map(({ key }) => key)
      const focused = savedControls.get(doc.activeElement as HTMLButtonElement | HTMLInputElement)
      let nextFocus: HTMLElement | undefined
      renameButtons.clear()
      const items = doc.createDocumentFragment()
      for (const { key, savedAt, name, viewport } of entries) {
        const preset = decodePreset(key)
        if (!preset) continue
        const { criteria, area, disabled, size, members } = describePreset(preset, root, viewport)
        const item = doc.createElement('li')
        const apply = doc.createElement('button')
        apply.type = 'button'
        apply.className = 'sigil-btn'
        apply.textContent = name || criteria || area || members
        apply.disabled = disabled
        const contextLabel = [
          name ? criteria : '',
          (name || criteria) && area,
          size,
          (name || criteria || area) && members,
        ]
          .filter(Boolean)
          .join(' · ')
        if (contextLabel) {
          const context = doc.createElement('small')
          context.textContent = contextLabel
          apply.append(context)
        }
        apply.addEventListener('click', () => recallPreset(preset, root.id, key, savedAt))
        const label = name || [criteria, area, members].filter(Boolean).join(' · ')
        const rename = doc.createElement('button')
        rename.type = 'button'
        rename.className = 'sigil-btn'
        rename.textContent = savedText('rename_short')
        rename.setAttribute(
          'aria-label',
          savedText('rename').replace('{name}', () => label),
        )
        renameButtons.set(key, rename)
        rename.addEventListener('click', () => {
          editingPreset = { rootId: root.id, key, savedAt }
          composingPresetName = false
          savedNotice.hidden = true
          if (!savedRename.parentElement) savedPanel.insertBefore(savedRename, savedNotice)
          savedName.value = name ?? ''
          savedName.focus()
          savedName.select()
        })
        const remove = doc.createElement('button')
        remove.type = 'button'
        remove.className = 'sigil-btn'
        remove.textContent = '×'
        remove.setAttribute(
          'aria-label',
          savedText('remove').replace('{name}', () => label),
        )
        remove.addEventListener('click', () => {
          if (editingPreset?.key === key) finishPresetRename(false)
          presetStore(root.id).remove(key, savedAt)
          syncSavedSearches(true)
          ;(saveSearch.disabled ? savedToggle : saveSearch).focus({ preventScroll: true })
        })
        for (const [action, control] of [
          ['apply', apply],
          ['rename', rename],
          ['remove', remove],
        ] as const) {
          savedControls.set(control, { key, action })
          if (focused?.key === key && focused.action === action && !control.disabled)
            nextFocus = control
        }
        item.append(apply, rename, remove)
        const viewportControls = opts.searchViewport
        if (viewportControls) {
          const sizeLabel = doc.createElement('label')
          sizeLabel.className = 'sigil-layer-saved-size'
          const remember = doc.createElement('input')
          remember.type = 'checkbox'
          remember.checked = !!viewport
          remember.setAttribute(
            'aria-label',
            savedText('remember_named_size').replace('{name}', () => label),
          )
          remember.addEventListener('change', () => {
            const changed =
              engine.getTree().id === root.id &&
              presetStore(root.id).setViewport(
                key,
                savedAt,
                remember.checked ? viewportControls.read() : undefined,
              )
            savedNotice.textContent = changed ? '' : savedText('size_unavailable')
            savedNotice.hidden = changed
            syncSavedSearches(true)
          })
          savedControls.set(remember, { key, action: 'viewport' })
          if (focused?.key === key && focused.action === 'viewport') nextFocus = remember
          sizeLabel.append(remember, doc.createTextNode(savedText('remember_size')))
          item.append(sizeLabel)
        }
        items.append(item)
      }
      savedEmpty.hidden = items.childElementCount > 0
      savedList.replaceChildren(items)
      if (focused)
        (nextFocus ?? renameButtons.get(focused.key) ?? savedToggle).focus({ preventScroll: true })
      const edited = editingPreset
      if (
        edited &&
        (root.id !== edited.rootId ||
          !entries.some(({ key, savedAt }) => key === edited.key && savedAt === edited.savedAt))
      ) {
        const hadFocus = savedRename.contains(doc.activeElement)
        finishPresetRename(hadFocus)
        if (hadFocus) {
          savedNotice.textContent = savedText('name_unavailable')
          savedNotice.hidden = false
        }
      }
    }
    const current = currentPreset()
    saveSearch.hidden = !!fixedScope
    saveSearch.disabled = !current || savedKeys.includes(current)
    const fixed = fixedPreset()
    saveLayers.hidden = !fixed
    saveLayers.disabled = !!fixed && savedKeys.includes(fixed)
  }

  function candidatePath(id: string, root = engine.getTree()) {
    if (candidate?.root === root && candidate.id === id) return candidate.path
    const path = id === root.id ? [] : findComponentPath(root, id)
    if (!path.at(-1)?.children?.length) path.pop()
    if (path.length < 2) path.length = 0
    candidate = { id, root, path }
    return path
  }

  function syncScopeControls(root?: ComponentNode) {
    if (destroyed || !visible || suspended) return
    const id = opts.onSearchWithin ? engine.getSelection() : null
    const target = id && candidatePath(id, root).at(-1)
    within.hidden = !target || (target.id === scope?.id && !!scope.path.length)
    const focusOnParents =
      doc.activeElement === parents || parents.getAttribute('aria-expanded') === 'true'
    parents.hidden = !scope || scope.path.length < 3
    if (parents.hidden && focusOnParents) {
      closeSearchMenu?.()
      input.focus({ preventScroll: true })
    }
    entirePage.hidden = scopeName.hidden = !scope && !fixedScope
    scopeBar.hidden = !scope && !fixedScope && within.hidden
    entirePage.textContent = fixedScope
      ? savedText('exit_fixed')
      : uiText(opts.i18n, 'layers.search_page', '搜尋整頁')
    if (target && !within.hidden) {
      within.title = within.textContent + ' · ' + opts.labelForNode(target, false)
    }
    if (fixedScope) {
      const { label } = fixedScope
      const text = savedText('fixed_scope').replace('{name}', () => label)
      if (scopeName.textContent !== text) scopeName.textContent = text
      displayedName = undefined
      input.setAttribute('aria-describedby', scopeName.id)
    } else if (scope) {
      const template = uiText(opts.i18n, 'layers.search_scope', '搜尋範圍：{name}')
      if (displayedName !== scope.name || displayedTemplate !== template) {
        showLayerScopeName(scopeName, scope.name, template)
        displayedName = scope.name
        displayedTemplate = template
      }
      input.setAttribute('aria-describedby', scopeName.id)
    } else input.removeAttribute('aria-describedby')
  }

  function canSearchWithin(id: string) {
    return !destroyed && !!candidatePath(id).length
  }

  function syncScopePath(root: ComponentNode) {
    if (!scope?.path.length || root === scope.root) return
    // Once a container disappears, the same ID in another document cannot silently replace it.
    scope.path = root.id === scope.root.id ? findComponentPath(root, scope.id) : []
    if (scope.path.length) scope.name = describeLayerScope(scope.path, opts.labelForNode)
    scope.root = root
  }

  function searchWithin(id: string) {
    if (destroyed) return false
    const root = engine.getTree()
    const path = candidatePath(id, root)
    const node = path.at(-1)
    if (!node) return false
    preview(null)
    fixedScope = undefined
    scope = { id: node.id, name: describeLayerScope(path, opts.labelForNode), root, path }
    groupView = undefined
    limit = PAGE_SIZE
    refresh()
    input.focus({ preventScroll: true })
    return true
  }

  function searchPage() {
    preview(null)
    fixedScope = undefined
    scope = undefined
    groupView = undefined
    limit = PAGE_SIZE
    refresh()
    input.focus({ preventScroll: true })
  }

  function captureSearch() {
    const query = input.value
    const previousScope = scope
    const previousFixedScope = fixedScope
    const previousGroup = groupView
    const kind = selectedKind
    const state = selectedState
    const previousLimit = limit
    const previousOptions = optionsOpen
    const previousResultTools = resultToolsOpen
    const previousMatchSelection = matchSelection
    const scroll = results.scrollTop
    return () => {
      scope = previousScope
      fixedScope = previousFixedScope
      groupView = previousGroup
      selectedKind = kind
      filter.value = kind
      selectedState = state
      stateFilter.value = state
      limit = previousLimit
      optionsOpen = previousOptions
      resultToolsOpen = previousResultTools
      matchSelection = previousMatchSelection
      input.value = query
      restoredSearchScroll = scroll
      refresh()
    }
  }

  function syncSourceReturn(): void {
    sourceActions.hidden = returnToSource.hidden = !cssSearch
    if (!cssSearch) return
    const isClass = cssSearch.kind === 'class'
    returnToSource.classList.toggle('sigil-layer-class-return', isClass)
    returnToSource.textContent = isClass
      ? stateText('return_to_class', ['返回 CSS 類別', 'Back to CSS class'])
      : stateText('return_to_declaration', ['返回 CSS 宣告', 'Back to CSS declaration'])
  }

  function syncSameValue(styles: LayerQuery['styles']): void {
    const declaration = cssSearch?.declaration
    if (!declaration) {
      sameValue.hidden = true
      return
    }
    const values = styles.get(declaration.property)
    const exact = values?.has(declaration.value) ?? false
    sameValue.hidden = !values?.has(undefined) && !exact
    if (sameValue.hidden) return
    sameValue.title = declaration.value
    sameValue.textContent = stateText('same_style_value', ['只看相同值', 'Same value'])
    sameValue.setAttribute('aria-pressed', String(exact))
  }

  function searchCss(
    kind: 'class' | 'style',
    name: string,
    origin?: LayerStyleSearchOrigin,
  ): boolean {
    if (destroyed || composing || !visible || suspended) return false
    const property = kind === 'style' ? readStyleProperty(name) : undefined
    if (kind === 'class' ? splitClassNames(name)[0] !== name : !property) return false
    const rootId = engine.getTree().id
    if (origin) {
      const restoreSearch = cssSearch?.rootId === rootId ? cssSearch.restoreSearch : captureSearch()
      const value = origin.value?.trim()
      const declaration = property && value ? { property, value } : undefined
      cssSearch = { rootId, kind, origin, restoreSearch, declaration }
    }
    syncSourceReturn()
    sourceFeedback.hidden = true
    resultToolsOpen = false
    resetFilterValues()
    input.value = property ? styleFilterToken(property) : CLASS_PREFIX + name
    searchPage()
    return true
  }

  function preview(button: HTMLElement | null, action?: 'commit' | 'recheck'): void {
    const id = button?.dataset.layerResult ?? null
    if (id !== previewId || (id && action === 'recheck')) {
      previewId = id
      const shown =
        action === 'commit'
          ? opts.onPreviewLayer?.(id, { keepScroll: true })
          : opts.onPreviewLayer?.(id)
      previewUnavailable = id !== null && shown === false
    }
    const next = previewUnavailable ? button : null
    if (unavailable.parentElement === next) return
    const previous = unavailable.parentElement
    unavailable.remove()
    if (next) {
      next.firstElementChild?.after(unavailable)
      describeResult(next)
    }
    if (previous) describeResult(previous)
  }

  function describeResult(button: Element): void {
    const ids: string[] = []
    if (button.hasAttribute('data-layer-group-match')) ids.push(groupMatch.id)
    if (button.hasAttribute('data-layer-match-excluded')) ids.push(excludedResult.id)
    if (unavailable.parentElement === button) ids.push(unavailable.id)
    if (ids.length) button.setAttribute('aria-describedby', ids.join(' '))
    else button.removeAttribute('aria-describedby')
  }

  function previewFocus(recheck = false): void {
    if (!opts.onPreviewLayer || !visible || destroyed || activating) return
    const target = doc.activeElement as HTMLElement | null
    const result =
      target && list.contains(target) && target.matches(':focus-visible') ? target : null
    preview(result, recheck ? 'recheck' : undefined)
  }

  function stateText(key: string, labels: readonly [string, string]) {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(opts.i18n, 'layers.state_' + key, labels[/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function resultButton(match: LayerMatch, { terms, classes }: LayerQuery): HTMLButtonElement {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-layer-search-result'
    button.style.cssText =
      'display:grid;width:100%;min-width:0;text-align:start;overflow-wrap:anywhere'
    button.dataset.layerResult = match.id
    button.dataset.layerKind = match.kind
    let copy: HTMLElement = button
    if (match.image && photoGallery) {
      const thumb = doc.createElement('span')
      thumb.className = 'sigil-layer-search-thumb'
      thumb.setAttribute('aria-hidden', 'true')
      copy = doc.createElement('span')
      copy.className = 'sigil-layer-search-result-copy'
      button.classList.add('sigil-layer-search-result-with-thumb')
      button.append(thumb, copy)
      resultThumbnails.push(thumb)
      photoGallery.observe(thumb, match.image.src, match.image.id)
    }
    const heading = doc.createElement('span')
    heading.className = 'sigil-layer-search-heading'
    const name = doc.createElement('span')
    name.className = 'sigil-layer-search-name'
    highlight(name, match.name, terms)
    name.title = match.name
    heading.append(name)
    const kindLabel = normalize(match.kindLabel) === normalize(match.name) ? '' : match.kindLabel
    if (kindLabel) {
      const badge = doc.createElement('span')
      badge.className = 'sigil-layer-search-kind'
      highlight(badge, kindLabel, terms)
      heading.append(badge)
    }
    copy.append(heading)
    let classLabel = ''
    if (classes.length) {
      const caption = stateText('matched_classes', ['CSS 類別', 'CSS classes'])
      const line = doc.createElement('span')
      line.className = 'sigil-layer-search-excerpt'
      const names = doc.createElement('code')
      names.textContent = classes.join(' · ')
      line.append(caption, ' ', names)
      classLabel = caption + ' ' + names.textContent
      copy.append(line)
    }
    const styleLabels = match.styles?.map(({ device, property, value }) => {
      const deviceName = currentDeviceLabel(device)
      const declaration = property + ': ' + value
      const line = doc.createElement('span')
      line.className = 'sigil-layer-search-excerpt sigil-layer-search-declaration'
      const code = doc.createElement('code')
      code.textContent = declaration
      line.append(deviceName, ' · ', code)
      line.title = line.textContent
      copy.append(line)
      return line.textContent
    })
    const section = resultSection(match)
    let sectionLabel = ''
    if (section) {
      const line = doc.createElement('span')
      line.className = 'sigil-layer-search-section'
      const caption = doc.createElement('span')
      caption.className = 'sigil-layer-search-section-label'
      caption.textContent = uiText(opts.i18n, 'layers.search_section', '章節')
      line.append(caption, ' ')
      highlight(line, excerpt(section, terms, true), terms)
      line.title = section
      sectionLabel = caption.textContent + ' ' + section
      copy.append(line)
    }
    const source = match.source
    const sourceLabel =
      source &&
      (source.kind === 'locked'
        ? stateText('lock_source_note', ['由「{name}」鎖定', 'Locked by “{name}”'])
        : stateText('hidden_source_note', [
            '在{device}由「{name}」隱藏',
            'Hidden on {device} by “{name}”',
          ]).replace('{device}', currentDeviceLabel())
      ).replace('{name}', () => source.name)
    const hiddenOnCurrentDevice = selectedState === 'hiddenHere'
    const state = [
      match.hidden && stateText('hidden', stateLabels.hidden),
      match.locked && stateText('locked', stateLabels.locked),
      sourceLabel,
      hiddenOnCurrentDevice &&
        !source &&
        !match.hidden &&
        stateText('hidden_here_note', ['在{device}隱藏', 'Hidden on {device}']).replace(
          '{device}',
          currentDeviceLabel(),
        ),
    ]
      .filter(Boolean)
      .join(' · ')
    const deviceVisibility = hiddenOnCurrentDevice ? '' : match.deviceVisibility
    for (const [className, visible, full] of [
      ['path', match.path, match.path],
      ['excerpt', state, state],
      ['excerpt', deviceVisibility, deviceVisibility],
      ['excerpt', match.excerpt, match.excerpt],
      ['excerpt', match.href ? excerpt(match.href, terms, true) : '', match.href],
    ] as const) {
      if (!visible) continue
      const line = doc.createElement('span')
      line.className = 'sigil-layer-search-' + className
      highlight(line, visible, terms)
      line.title = full
      copy.append(line)
    }
    button.setAttribute(
      'aria-label',
      [
        match.name,
        kindLabel,
        classLabel,
        ...(styleLabels ?? []),
        sectionLabel,
        match.path,
        state,
        deviceVisibility,
        match.excerpt,
        match.href,
      ]
        .filter(Boolean)
        .join(' · '),
    )
    if (!picker.active && matchSource?.excluded.has(match.id)) {
      const badge = doc.createElement('small')
      badge.className = 'sigil-layer-search-batch-excluded'
      badge.textContent = excludedResult.textContent
      button.dataset.layerMatchExcluded = ''
      copy.append(badge)
      describeResult(button)
    }
    return button
  }

  function currentDeviceLabel(device = opts.getDevice?.() ?? 'desktop'): string {
    const zh = { desktop: '桌面', tablet: '平板', mobile: '手機' }
    const en = { desktop: 'Desktop', tablet: 'Tablet', mobile: 'Mobile' }
    return uiText(
      opts.i18n,
      'device.' + device,
      stateText('search_device_' + device, [zh[device], en[device]]),
    )
  }

  function sourceControl(match: LayerMatch, source: LayerConstraintSource): HTMLButtonElement {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-layer-search-source'
    button.dataset.layerSourceFor = match.id
    const locked = source.kind === 'locked'
    button.textContent = locked
      ? stateText('lock_source', ['鎖定來源', 'Lock source'])
      : stateText('hidden_source', ['隱藏來源', 'Visibility source'])
    button.setAttribute(
      'aria-label',
      (locked
        ? stateText('locate_lock_source', [
            '前往「{item}」的鎖定來源「{source}」',
            'Go to “{source}”, the lock source for “{item}”',
          ])
        : stateText('locate_hidden_source', [
            '前往「{item}」的隱藏來源「{source}」',
            'Go to “{source}”, the visibility source for “{item}”',
          ])
      )
        .replace('{item}', () => match.name)
        .replace('{source}', () => source.name),
    )
    button.addEventListener('click', () => {
      const path = findComponentPath(engine.getTree(), match.id)
      const parents = path.slice(0, -1)
      const device = opts.getDevice?.() ?? 'desktop'
      const target = path.at(-1)
      const current = locked
        ? parents.find((node) => node.locked)
        : target &&
          inheritedVisibilitySource(
            visibilityAlong(parents, device),
            visibilityEffect(target, device),
          )
      if (current?.id !== source.id) {
        refresh()
        input.focus()
        return
      }
      preview(null)
      opts.onRevealConstraintSource?.(current.id)
    })
    return button
  }

  function containerControl(match: LayerMatch, expectedRoot: ComponentNode) {
    const parentId = match.parentId
    if (!parentId || parentId === scope?.id || fixedScope || groupView) return
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-layer-search-container'
    button.dataset.layerContainerFor = match.id
    const label = stateText('search_result_container', [
      '搜尋「{item}」所在容器',
      'Search the container for “{item}”',
    ]).replace('{item}', () => match.name)
    button.title = label
    button.setAttribute(
      'aria-label',
      [label, resultSection(match), match.path].filter(Boolean).join(' · '),
    )
    button.addEventListener('click', () => {
      if (
        composing ||
        !visible ||
        suspended ||
        !list.contains(button) ||
        button.closest('[hidden],[inert]')
      )
        return
      if (engine.getTree() !== expectedRoot) {
        refresh()
        return
      }
      if (opts.onSearchWithin) opts.onSearchWithin(parentId)
      else searchWithin(parentId)
    })
    return button
  }

  function updateOptions(counts?: Map<LayerKind, number>, total = 0): void {
    const quickLabel = stateText('quick_kind', ['篩選「{name}」圖層', 'Filter by type “{name}”'])
    for (const [kind, option] of kindOptions) {
      const label =
        kind === 'all'
          ? uiText(opts.i18n, 'layers.kind_all', '全部類型')
          : layerKindLabel(kind, opts.i18n)
      const count = kind === 'all' ? total : (counts?.get(kind) ?? 0)
      const text = counts ? label + ' (' + count + ')' : label
      if (option.textContent !== text) option.textContent = text
      const shortcut = kind !== 'all' && quickKinds?.buttons.get(kind)
      if (shortcut) {
        const name = quickLabel.replace('{name}', () => label)
        shortcut.setAttribute('aria-label', name)
        shortcut.title = counts ? name + ' (' + count + ')' : name
      }
    }
  }

  function resultCount(count: number): string {
    if (scope && !scope.path.length) {
      return uiText(
        opts.i18n,
        'layers.scope_missing',
        '搜尋的容器已不存在。請選擇其他容器，或搜尋整頁。',
      )
    }
    if (scope && !scope.path.at(-1)?.children?.length)
      return uiText(opts.i18n, 'layers.scope_empty', '此容器還沒有子圖層')
    if (!count) return uiText(opts.i18n, 'layers.search_none', '找不到符合的圖層')
    return uiText(opts.i18n, 'layers.search_count', '找到 {count} 個圖層').replace(
      '{count}',
      String(count),
    )
  }

  function currentMatches(root: ComponentNode, query: LayerQuery, group?: LayerSearchGroup) {
    if (scope && !scope.path.at(-1)?.children?.length) {
      return {
        matches: [],
        count: 0,
        counts: new Map<LayerKind, number>(),
        total: 0,
        matchingIds: [],
        reviewIds: [],
        editableMatches: [],
        lockedMatches: 0,
      }
    }
    if (sectionCache?.root !== root) {
      sectionCache = { root, index: indexLayerSections(root, opts.richText) }
    }
    return findLayers(
      root,
      sectionCache.index,
      query,
      { kind: selectedKind, state: selectedState },
      group ? (groupView?.limit ?? PAGE_SIZE) : limit,
      opts,
      group ?? scope,
      fixedScope?.ids,
    )
  }

  function batchText(key: string, zh: string, en: string): string {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(opts.i18n, 'layers.match_batch_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }

  function markGroupResults(): void {
    const members = new Set(activeGroup?.members.map(({ id }) => id))
    groupMatch.textContent = batchText(
      'group_match',
      '包含在目前範圍',
      'Included in the current group',
    )
    for (const button of buttons) {
      button.toggleAttribute('data-layer-group-match', members.has(button.dataset.layerResult!))
      describeResult(button)
    }
  }

  function renderGroupPicker(groups: readonly LayerSearchGroup[]): void {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    if (displayedGroups?.groups === groups && displayedGroups.locale === locale) return
    displayedGroups = { groups, locale }
    groupCaption.textContent = batchText('group', '選取範圍', 'Selection group')
    const placeholder = doc.createElement('option')
    placeholder.disabled = true
    placeholder.value = ''
    placeholder.textContent = batchText('choose_group', '選擇同層範圍', 'Choose a sibling group')
    const root = engine.getTree()
    const titles = groups.map(({ path }) => {
      const nodes = path.length > 1 ? path.slice(1) : path
      return nodes.map((node) => opts.labelForNode(node, node === root)).join(' › ')
    })
    const totals = new Map<string, number>()
    for (const title of titles) totals.set(title, (totals.get(title) ?? 0) + 1)
    const seen = new Map<string, number>()
    const options = groups.map((group, index) => {
      const title = titles[index]!
      const total = totals.get(title)!
      const position = (seen.get(title) ?? 0) + 1
      seen.set(title, position)
      const option = doc.createElement('option')
      option.value = group.key
      const name = total > 1 ? '(' + position + '/' + total + ') ' + title : title
      option.textContent = name + ' · ' + group.members.length
      return option
    })
    groupSelect.replaceChildren(placeholder, ...options)
  }

  function syncBatchControls(): void {
    if (destroyed || !visible || suspended || !opts.batch) return
    const unlocking = selectedState === 'locked'
    const choices = opts.batch.groups(matchingIds, unlocking)
    const groups = choices?.groups
    const pickerFocused = doc.activeElement === groupSelect
    const actionFocused = doc.activeElement === selectMatches
    const viewFocused = doc.activeElement === groupOnly
    const multiple = (groups?.length ?? 0) > 1
    groupPicker.hidden = !multiple
    batchScope.hidden = multiple
    if (!multiple && displayedGroups) {
      displayedGroups = undefined
      groupSelect.replaceChildren()
    }
    hasGroups = !!groups?.length
    if (!hasGroups) groupsOpen = false
    activeGroup = undefined
    if (!groups?.length) {
      pickedGroup = undefined
      groupView = undefined
      groupOnly.hidden = true
      groupOnly.setAttribute('aria-pressed', 'false')
      if (actionFocused || pickerFocused || viewFocused) input.focus({ preventScroll: true })
      return
    }
    if (pickedGroup?.unlocking === unlocking)
      activeGroup = groups.find((group) => group.key === pickedGroup?.key)
    if (!activeGroup) {
      pickedGroup = undefined
      activeGroup = multiple ? groups.find((group) => group.key === choices?.preferred) : groups[0]
    }
    if (multiple) {
      renderGroupPicker(groups)
      groupSelect.value = activeGroup?.key ?? ''
    }
    const parent = activeGroup?.path.at(-1)
    const scope = batchText(
      unlocking ? 'unlock_scope' : 'group_scope',
      '位於「{name}」',
      'In “{name}”',
    )
    batchScope.textContent = parent
      ? scope.replace('{name}', () => opts.labelForNode(parent, parent === engine.getTree()))
      : ''
    const count = activeGroup?.members.length
    if (
      groupView &&
      (groupView.key !== activeGroup?.key || groupView.rootId !== engine.getTree().id)
    )
      groupView = undefined
    groupOnly.hidden = !count || (!groupView && count === matchingIds.length)
    groupOnly.setAttribute('aria-pressed', String(!!groupView))
    if (viewFocused && groupOnly.hidden) {
      const next = activeGroup ? selectMatches : groupSelect
      next.focus({ preventScroll: true })
    }
    const buttonText = unlocking
      ? count
        ? batchText('unlock', '解鎖同層相符（{count}）', 'Unlock matching siblings ({count})')
        : batchText('unlock_pending', '解鎖同層相符', 'Unlock matching siblings')
      : count
        ? batchText('select', '選取同層相符（{count}）', 'Select matching siblings ({count})')
        : batchText('select_pending', '選取同層相符', 'Select matching siblings')
    selectMatches.textContent = count ? buttonText.replace('{count}', String(count)) : buttonText
    selectMatches.disabled = !activeGroup
    if (pickerFocused && !multiple) selectMatches.focus({ preventScroll: true })
    if (actionFocused && !activeGroup) groupSelect.focus({ preventScroll: true })
    if (unlocking) selectMatches.setAttribute('aria-haspopup', 'dialog')
    else selectMatches.removeAttribute('aria-haspopup')
  }

  function refreshBatchSelection(): void {
    const view = groupView
    syncBatchControls()
    syncResultTools()
    if (view && !groupView) refresh()
    else if (opts.batch && visible && !suspended) markGroupResults()
  }

  function filtersExpanded(): boolean {
    return compactSearch ? optionsOpen : desktopOpen
  }

  function syncFilterDisclosure(): void {
    const kind = selectedKind === 'all' ? '' : layerKindLabel(selectedKind, opts.i18n)
    const state =
      selectedState === 'all' ? '' : stateText(selectedState, stateLabels[selectedState])
    const names = [kind, state].filter(Boolean)
    const label = stateText('search_options', ['篩選', 'Filters'])
    disclosure.textContent = names.length ? `${label} (${names.length})` : label
    disclosure.title = stateText('search_options_detail', [
      '篩選與常用搜尋',
      'Filters and saved searches',
    ])
    const open = filtersExpanded()
    disclosure.setAttribute('aria-expanded', String(open))
    disclosure.toggleAttribute('data-active-filters', names.length > 0)
    if (names.length) disclosure.setAttribute('aria-description', names.join(' · '))
    else disclosure.removeAttribute('aria-description')
    disclosure.hidden = !compactSearch && !opts.collapsibleFilters
    if (quickKinds) {
      quickKinds.group.hidden = compactSearch
      for (const [key, button] of quickKinds.buttons)
        button.setAttribute('aria-pressed', String(selectedKind === key))
    }
    searchOptions.hidden = !open
    activeFilters.hidden = !searchOptions.hidden || !names.length
    filterReset.hidden = selectedKind === 'all' && selectedState === 'all'
    updateActiveFilter(activeKind, kind, 'kind')
    updateActiveFilter(activeState, state, 'state')
  }

  function updateActiveFilter(control: typeof activeKind, value: string, filter: 'kind' | 'state') {
    control.button.hidden = !value
    if (!value) return
    if (control.label.textContent !== value) control.label.textContent = value
    const label =
      filter === 'kind'
        ? stateText('remove_kind_filter', [
            '移除元件類型篩選「{name}」',
            'Remove component type filter “{name}”',
          ])
        : stateText('remove_state_filter', [
            '移除圖層狀態篩選「{name}」',
            'Remove layer state filter “{name}”',
          ])
    control.button.setAttribute(
      'aria-label',
      label.replace('{name}', () => value),
    )
  }

  function showFilterOptions(open: boolean): void {
    const restore = (open ? activeFilters : searchOptions).contains(doc.activeElement)
    if (compactSearch) optionsOpen = open
    else desktopOpen = open
    syncFilterDisclosure()
    if (restore && !disclosure.hidden) disclosure.focus({ preventScroll: true })
  }

  function syncResultTools(): void {
    const available = !resultActions.hidden || hasGroups
    if (!available) resultToolsOpen = false
    const active = doc.activeElement
    resultBar.toggleAttribute('data-sticky', picker.active && !compactSearch)
    groupToggle.hidden = !hasGroups || compactSearch || !opts.collapsibleFilters || picker.active
    groupToggle.setAttribute('aria-expanded', String(groupsOpen))
    groupToggle.toggleAttribute('data-filtered', !!groupView)
    batchBar.hidden = !hasGroups || picker.active || (!groupToggle.hidden && !groupsOpen)
    resultOptions.hidden = !compactSearch || !available
    resultOptions.setAttribute('aria-expanded', String(resultToolsOpen))
    resultTools.hidden = !available || (compactSearch && !resultToolsOpen)
    if (active === groupToggle && groupToggle.hidden)
      (resultOptions.hidden ? input : resultOptions).focus({ preventScroll: true })
    else if (active === resultOptions && resultOptions.hidden) input.focus({ preventScroll: true })
    else if (batchBar.hidden && batchBar.contains(active))
      (groupToggle.hidden ? input : groupToggle).focus({ preventScroll: true })
    else if (resultTools.hidden && resultTools.contains(active))
      (resultOptions.hidden ? input : resultOptions).focus({ preventScroll: true })
  }

  function showResultTools(open: boolean): void {
    resultToolsOpen = open
    if (!open) closeSearchMenu?.()
    if (!open && picker.active) {
      picker.setScope()
      refresh()
      return
    }
    syncResultTools()
  }

  function syncQueryFilters({ classes, styles }: LayerQuery) {
    const empty = !classes.length && !styles.size
    if (empty && queryFilters.hidden) return
    const focused = (doc.activeElement as HTMLElement | null)?.dataset
    queryFilters.replaceChildren()
    queryFilters.hidden = empty
    queryFilters.setAttribute(
      'aria-label',
      styles.size
        ? stateText('query_filters', ['CSS 搜尋條件', 'CSS search filters'])
        : stateText('class_filters', ['CSS 類別篩選', 'CSS class filters']),
    )
    function addFilter(
      dataKey: 'classFilter' | 'styleFilter',
      key: string,
      caption: string,
      remove: string,
      omit: (word: string) => boolean,
    ) {
      const { button, label } = removableFilter(queryFilters)
      button.hidden = false
      button.dataset[dataKey] = key
      button.title = caption
      label.textContent = dataKey === 'styleFilter' ? excerpt(caption, []) : caption
      button.setAttribute('aria-label', remove)
      button.addEventListener('click', () => {
        if (destroyed || composing || !visible || suspended) return
        input.value = layerQueryWords(input.value)
          .filter((word) => !omit(word))
          .join(' ')
        input.focus({ preventScroll: true })
        restartResults()
      })
      if (focused?.[dataKey] === key) button.focus({ preventScroll: true })
    }
    const removeClass = stateText('remove_class_filter', [
      '移除 CSS 類別篩選 {name}',
      'Remove CSS class filter {name}',
    ])
    for (const name of classes) {
      addFilter(
        'classFilter',
        name,
        name,
        removeClass.replace('{name}', () => name),
        (word) => classFilterName(word) === name,
      )
    }
    const removeStyle = stateText('remove_style_filter', [
      '移除 CSS 屬性篩選 {name}',
      'Remove CSS property filter {name}',
    ])
    for (const [property, values] of styles) {
      for (const value of values) {
        const token = styleFilterToken(property, value)
        const key = token.slice(STYLE_PREFIX.length)
        addFilter(
          'styleFilter',
          key,
          token,
          removeStyle.replace('{name}', () => key),
          (word) => {
            const style = readStyleFilter(word)
            return style?.property === property && style.value === value
          },
        )
      }
    }
  }

  function matchQuery(includeDevice = true): string {
    return JSON.stringify([
      input.value,
      selectedKind,
      selectedState,
      scope?.id,
      groupView?.key,
      includeDevice && usesCanvasVisibility(selectedState) ? opts.getDevice?.() : undefined,
      fixedScope?.revision,
    ])
  }

  function showMatchActions(
    root?: ComponentNode,
    matches: EditableMatch[] = [],
    lockedCount = 0,
  ): void {
    closeSearchMenu?.()
    if (
      matchSelection &&
      (matchSelection.rootId !== root?.id || matchSelection.query !== matchQuery())
    )
      matchSelection = undefined
    const excluded = new Set<string>()
    const retained = matchSelection?.retained
    if (retained) for (const { node } of matches) if (!retained.has(node.id)) excluded.add(node.id)
    const selected = excluded.size ? matches.filter(({ node }) => !excluded.has(node.id)) : matches
    matchSource =
      root &&
      matches.length > 0 &&
      (matches.length > 1 || matchSelection || fixedScope) &&
      opts.canEditMatches?.()
        ? { root, matches, selected, excluded, lockedCount }
        : undefined
    const active = doc.activeElement
    stepResults.hidden = reviewIds.length < 2
    resultActions.hidden = !matchSource && stepResults.hidden
    reviewResults.hidden = !matchSource
    picker.sync(matchSource && { root: matchSource.root, query: matchQuery() }, matches)
    if (!picker.active) clearCanvasMatches()
    // Standard editors always offer rename or unlock. Resolve per-layer actions when the menu opens.
    const standardAction = selectedState === 'locked' ? opts.canLockMatches : engine.renameLayers
    const hasActions =
      !!matchSource?.selected.length && (!!standardAction || actionItems(matchSource).length > 0)
    matchMenu.hidden = !hasActions && !picker.active
    matchMenu.disabled = !hasActions
    syncResultTools()
    if (
      (active === picker.toggle && picker.toggle.hidden) ||
      (picker.actions.hidden && picker.actions.contains(active)) ||
      (active === reviewResults && reviewResults.hidden) ||
      (active === stepResults && stepResults.hidden) ||
      (active === matchMenu && matchMenu.disabled)
    )
      input.focus({ preventScroll: true })
  }

  let pickingOnCanvas = false
  function clearCanvasMatches() {
    if (!pickingOnCanvas) return
    pickingOnCanvas = false
    opts.onPickLayerMatches?.(null)
  }

  function finishPicking() {
    if (!picker.active || destroyed || composing || !visible || suspended) return
    picker.setScope()
    refresh()
    ;(picker.toggle.hidden ? input : picker.toggle).focus()
  }

  function canUndoMatchEdit(edit: NonNullable<typeof lastMatchEdit>) {
    return (
      edit === lastMatchEdit &&
      edit.entry !== undefined &&
      edit.query === matchQuery() &&
      edit.root === engine.getTree() &&
      history.getHistory?.().currentId === edit.entry &&
      engine.canUndo()
    )
  }

  function syncCanvasMatches(notice?: string, history?: LayerPickHistory) {
    if (!opts.onPickLayerMatches || !picker.active || !matchSource || !visible || suspended) return
    pickingOnCanvas = true
    const edit = lastMatchEdit
    opts.onPickLayerMatches({
      eligible: picker.eligible,
      excluded: matchSource.excluded,
      selectionHistory: history ?? picker.history(changeSelection),
      review(trigger) {
        if (pickingOnCanvas && !destroyed && !trigger.closest('[hidden],[inert]'))
          openMatchDialog(trigger, 'review')
      },
      actions: { disabled: matchMenu.disabled, open: toggleSearchMenu },
      notice,
      undo:
        notice && edit && canUndoMatchEdit(edit)
          ? () => {
              if (!pickingOnCanvas || composing || closeMatchDialog || !opts.canEditMatches?.())
                return
              if (canUndoMatchEdit(edit)) engine.undo()
              else refresh()
            }
          : undefined,
      toggle: (id, extend) => changeSelection({ id, extend }),
      selectOnly: (only) => changeSelection({ only }),
      hover(id) {
        for (const row of buttons)
          row.toggleAttribute('data-canvas-hover', row.dataset.layerResult === id)
      },
      previewBox(hits, mode) {
        for (const row of buttons) {
          if (hits.has(row.dataset.layerResult!)) row.dataset.canvasBoxHit = mode
          else row.removeAttribute('data-canvas-box-hit')
        }
      },
      previewSelection(retained) {
        for (const row of buttons) {
          const id = row.dataset.layerResult!
          const checked = row.getAttribute('aria-checked') === 'true'
          if (retained && picker.eligible.has(id) && retained.has(id) !== checked)
            row.dataset.canvasBoxHit = checked ? 'remove' : 'add'
          else row.removeAttribute('data-canvas-box-hit')
        }
      },
      finish: finishPicking,
    })
  }

  function paintSelection(notice?: string) {
    if (!picker.active || !matchSource) return
    picker.paint(buttons, matchSource.excluded)
    syncCanvasMatches(notice, picker.history(changeSelection))
    status.textContent = batchText(
      'choose_count',
      '已勾選 {count}/{total}',
      'Selected {count} of {total}',
    )
      .replace('{count}', String(matchSource.selected.length))
      .replace('{total}', String(matchSource.matches.length))
  }

  function changeSelection(action: LayerPickAction | PickDirection) {
    if (!picker.active || destroyed || !visible || suspended || composing || closeMatchDialog)
      return
    const source = matchSource
    if (!source || source.root !== engine.getTree() || !opts.canEditMatches?.()) {
      refresh()
      return
    }
    const next = picker.selection(action, source.excluded, matchSelection?.retained)
    if (!next) return
    lastMatchEdit = undefined
    matchSelection = next.retained
      ? { rootId: source.root.id, query: matchQuery(), retained: next.retained }
      : undefined
    showMatchActions(source.root, source.matches, source.lockedCount)
    paintSelection()
    syncSavedSearches()
  }

  function actionItems(
    source: NonNullable<typeof matchSource>,
    trigger = matchMenu,
  ): MenuActionItem[] {
    const items: MenuActionItem[] = []
    const count = source.selected.length
    if (!count) return items
    const query = matchQuery()
    function add(id: MatchAction, label: string, size = count) {
      items.push({
        id,
        label: label.replace('{count}', String(size)),
        keywords: layerActionKeywords[id],
        opensDialog: true,
        run() {
          if (matchSource === source && source.root === engine.getTree() && query === matchQuery())
            openMatchDialog(trigger, id)
        },
      })
    }
    if (selectedState === 'locked') {
      if (opts.canLockMatches)
        add(
          'unlock',
          batchText('unlock_matches', '解鎖相符圖層（{count}）', 'Unlock matches ({count})'),
        )
      return items
    }
    if (engine.renameLayers)
      add('rename', batchText('rename', '命名相符圖層（{count}）', 'Rename matches ({count})'))
    if (engine.restorePageFields)
      add('classes', batchText('classes', '編輯 CSS 類別（{count}）', 'Edit CSS classes ({count})'))
    if (engine.updateLayersVisibility)
      add(
        'visibility',
        batchText(
          'visibility',
          '設定相符圖層的裝置顯示（{count}）',
          'Set visibility for matches ({count})',
        ),
      )
    const links = source.selected.filter(({ link }) => link).length
    if (links && engine.updateLinkDestinations)
      add(
        'destination',
        batchText('destination', '更換連結目的地（{count}）', 'Change link destination ({count})'),
        links,
      )
    if (engine.updateLinkOpenings) {
      const editable = source.selected.filter(
        ({ node, link }) => link && readLinkOpening(node),
      ).length
      if (editable)
        add(
          'opening',
          batchText('opening', '設定連結開啟方式（{count}）', 'Change link opening ({count})'),
          editable,
        )
    }
    if (opts.canEditImageDescriptions) {
      const images = selectedImageIds(source).size
      if (images)
        add(
          'image-alt',
          batchText(
            'image_alt',
            '編輯圖片替代文字（{count}）',
            'Edit image descriptions ({count})',
          ),
          images,
        )
    }
    if (engine.updateStyles) {
      for (const [mode, zh, en] of styleActions) {
        const eligible = styleMatches(source.selected, mode).length
        if (eligible) add(mode, batchText(mode, zh, en), eligible)
      }
      const snapshot = opts.readCopiedStyles?.()
      const targets = snapshot && copiedStyleTargets(source.selected, snapshot)
      if (targets?.length)
        add(
          'copied-styles',
          batchText(
            'copied_styles',
            '套用已複製的樣式（{count}）',
            'Apply copied styles ({count})',
          ),
          targets.length,
        )
    }
    if (
      engine.updateHeadingLevels &&
      sectionCache?.root === source.root &&
      source.selected.some(({ node }) => /^h[1-6]$/i.test(node.tagName ?? ''))
    ) {
      const headings = (sectionCache.headings ??= indexEditableHeadingLevels(
        source.root,
        opts.richText,
      ))
      const eligible = source.selected.filter(({ node }) => headings.has(node.id)).length
      if (eligible)
        add(
          'heading-levels',
          batchText(
            'heading_levels',
            '調整相符標題層級（{count}）',
            'Set heading levels for matches ({count})',
          ),
          eligible,
        )
    }
    if (opts.canLockMatches)
      add('lock', batchText('lock_matches', '鎖定相符圖層（{count}）', 'Lock matches ({count})'))
    return items
  }

  function styleMatches(matches: EditableMatch[], mode: StyleAction): EditableMatch[] {
    return matches.filter(
      ({ node, native }) =>
        native &&
        (mode === 'typography'
          ? acceptsLayerTypography(node, opts.richText)
          : acceptsLayerBoxMode(node, mode, opts.richText)),
    )
  }

  function copiedStyleTargets(matches: EditableMatch[], snapshot: StyleTransferSnapshot): string[] {
    return matches
      .filter(({ native, node }) => native && node.id !== snapshot.id)
      .map(({ node }) => node.id)
  }

  function selectedImageIds(source: NonNullable<typeof matchSource>): ReadonlySet<string> {
    const ids = new Set<string>()
    for (const { imageId } of source.selected) {
      if (imageId && !source.excluded.has(imageId)) ids.add(imageId)
    }
    return ids
  }

  function resetResultPhotos(matches: readonly LayerMatch[] = []) {
    for (const thumbnail of resultThumbnails) photoGallery?.unobserve(thumbnail)
    resultThumbnails.length = 0
    const frame = matches.some((match) => match.image)
      ? opts.getCanvasDocument?.()?.defaultView?.frameElement
      : undefined
    const nextFrame = frame instanceof HTMLIFrameElement ? frame : undefined
    if (nextFrame === photoFrame) return
    photoGallery?.destroy()
    photoFrame = nextFrame
    photoGallery = nextFrame && createGalleryPhotos(nextFrame, 120)
  }

  function refresh(recheckPreview = false): void {
    if (destroyed || composing) return
    if (!visible || suspended) {
      pendingRefresh = true
      return
    }
    pendingRefresh = false
    if (closeStylePicker && stylePickerRoot !== engine.getTree()) closeStylePicker()
    if (cssSearch && cssSearch.rootId !== engine.getTree().id) {
      cssSearch = undefined
      syncSourceReturn()
      sourceFeedback.hidden = true
      scope = undefined
      fixedScope = undefined
      groupView = undefined
      input.value = ''
      resetFilterValues()
    }
    const scroll = restoredSearchScroll
    restoredSearchScroll = undefined
    review?.syncSearch(matchQuery(false))
    if (fixedScope && fixedScope.rootId !== engine.getTree().id) {
      fixedScope = undefined
      reset()
      return
    }
    syncFilterDisclosure()
    const query = readLayerQuery(input.value)
    syncSameValue(query.styles)
    syncQueryFilters(query)
    const filtered = selectedKind !== 'all' || selectedState !== 'all'
    const root =
      scope ||
      fixedScope ||
      query.terms.length ||
      query.classes.length ||
      query.styles.size ||
      filtered
        ? engine.getTree()
        : undefined
    if (scope && root) syncScopePath(root)
    syncScopeControls(root)
    if (!root && !input.value && results.hidden && clear.hidden) {
      syncSavedSearches()
      return
    }
    clear.hidden = !input.value
    if (!root) {
      sectionCache = undefined
      matchingIds = []
      reviewIds = []
      syncBatchControls()
      showMatchActions()
      syncSavedSearches()
      if (!results.hidden) {
        preview(null)
        updateOptions()
        opts.tree.hidden = false
        results.hidden = true
        resetResultPhotos()
        list.replaceChildren()
        status.textContent = ''
        buttons = []
        opts.onShowTree?.()
      }
      return
    }
    const focusedControl = doc.activeElement as HTMLButtonElement
    const focused = buttons.indexOf(focusedControl)
    const focusedId = buttons[focused]?.dataset.layerResult
    const focusedSourceFor = focusedControl?.dataset.layerSourceFor
    const focusedContainerFor = focusedControl?.dataset.layerContainerFor
    const moreFocused = doc.activeElement === more
    const all = currentMatches(root, query)
    matchingIds = all.matchingIds
    updateOptions(all.counts, all.total)
    syncBatchControls()
    const focusedGroup = groupView && activeGroup
    const effective = focusedGroup ? currentMatches(root, query, focusedGroup) : all
    const { matches, count } = effective
    reviewIds = effective.reviewIds
    showMatchActions(root, effective.editableMatches, effective.lockedMatches)
    syncSavedSearches()
    buttons = []
    resetResultPhotos(matches)
    let nextSourceFocus: HTMLButtonElement | undefined
    let nextContainerFocus: HTMLButtonElement | undefined
    const rows = matches.map((match) => {
      const result = resultButton(match, query)
      buttons.push(result)
      const source =
        match.source && opts.onRevealConstraintSource && sourceControl(match, match.source)
      const container = containerControl(match, root)
      if (!source && !container) return result
      const row = doc.createElement('div')
      row.className = 'sigil-layer-search-result-row'
      const actions = doc.createElement('div')
      actions.className = 'sigil-layer-search-result-actions'
      if (source) {
        if (focusedSourceFor === match.id) nextSourceFocus = source
        actions.append(source)
      }
      if (container) {
        if (focusedContainerFor === match.id) nextContainerFocus = container
        actions.append(container)
      }
      row.append(result, actions)
      return row
    })
    list.replaceChildren(...rows)
    opts.tree.hidden = true
    results.hidden = false
    if (scroll !== undefined) results.scrollTop = scroll
    const summary = focusedGroup
      ? batchText(
          'group_results',
          '此組有 {count} 個圖層，共 {total} 個符合搜尋。',
          '{count} layers in this group, {total} matches in all.',
        )
          .replace('{count}', String(count))
          .replace('{total}', String(all.count))
      : resultCount(count)
    let message = usesCanvasVisibility(selectedState)
      ? currentDeviceLabel() + ' · ' + summary
      : summary
    if (matchSource && matchSelection) {
      message +=
        ' · ' +
        batchText('review_scope', '批次範圍 {count}/{total}', 'Batch selection: {count} of {total}')
          .replace('{count}', String(matchSource.selected.length))
          .replace('{total}', String(matchSource.matches.length))
    }
    let notice: string | undefined
    if (lastMatchEdit) {
      if (lastMatchEdit.root === root && lastMatchEdit.query === matchQuery()) {
        const change = matchEditNotice(lastMatchEdit.action)
        notice = change.replace('{count}', String(lastMatchEdit.count))
        message += ' · ' + notice
      } else lastMatchEdit = undefined
    }
    if (picker.active) paintSelection(notice)
    else if (status.textContent !== message) status.textContent = message
    if (opts.batch) markGroupResults()
    more.hidden = count <= matches.length
    if (focused >= 0) {
      const next =
        buttons.find((b) => b.dataset.layerResult === focusedId) ??
        buttons[Math.min(focused, buttons.length - 1)] ??
        input
      next.focus({ preventScroll: true })
      previewFocus(recheckPreview && next.dataset.layerResult === focusedId)
    } else if (focusedSourceFor) (nextSourceFocus ?? input).focus({ preventScroll: true })
    else if (focusedContainerFor) {
      const next =
        nextContainerFocus ??
        buttons.find((button) => button.dataset.layerResult === focusedContainerFor) ??
        input
      next.focus({ preventScroll: true })
    } else if (moreFocused && more.hidden) (buttons.at(-1) ?? input).focus({ preventScroll: true })
  }

  function matchEditNotice(action: MatchAction): string {
    switch (action) {
      case 'rename':
        return batchText('renamed', '已命名 {count} 個圖層', 'Renamed layers: {count}')
      case 'visibility':
        return batchText(
          'visibility_updated',
          '已更新 {count} 個圖層的顯示',
          'Updated visibility for {count} layers',
        )
      case 'destination':
        return batchText(
          'destination_updated',
          '已更新 {count} 個連結的目的地',
          'Updated link destinations: {count}',
        )
      case 'opening':
        return batchText(
          'opening_updated',
          '已更新 {count} 個連結的開啟方式',
          'Updated link opening: {count}',
        )
      case 'image-alt':
        return batchText(
          'image_alt_updated',
          '已更新 {count} 張圖片的替代文字',
          'Updated image descriptions: {count}',
        )
      case 'spacing':
      case 'size':
      case 'appearance':
      case 'copied-styles':
        return batchText('styles_updated', '已更新 {count} 個圖層的樣式', 'Updated styles: {count}')
      case 'typography':
        return batchText(
          'typography_updated',
          '已更新 {count} 個圖層的排版',
          'Updated typography: {count}',
        )
      case 'heading-levels':
        return batchText(
          'heading_levels_updated',
          '已調整 {count} 個標題的層級',
          'Updated heading levels: {count}',
        )
      case 'classes':
        return batchText(
          'classes_updated',
          '已更新 {count} 個圖層的 CSS 類別',
          'Updated CSS classes: {count}',
        )
      case 'lock':
        return batchText('locked', '已鎖定 {count} 個圖層', 'Locked {count} layers')
      case 'unlock':
        return batchText('unlocked', '已解鎖 {count} 個圖層', 'Unlocked {count} layers')
    }
  }

  function resetFilterValues(): void {
    selectedKind = 'all'
    filter.value = 'all'
    selectedState = 'all'
    stateFilter.value = 'all'
  }

  function restartResults(): void {
    if (groupView) groupView.limit = PAGE_SIZE
    limit = PAGE_SIZE
    refresh()
  }

  function reset(): void {
    preview(null)
    input.value = ''
    resetFilterValues()
    groupView = undefined
    resultToolsOpen = false
    restartResults()
  }

  function suspendForTree() {
    suspended = true
    clearCanvasMatches()
    closeSearchMenu?.()
    closeStylePicker?.()
    closeMatchDialog?.()
    finishPresetRename(false)
    preview(null)
    el.hidden = true
    el.style.display = 'none'
    opts.tree.hidden = false
    opts.onShowTree?.()
  }

  function activate(button: HTMLButtonElement): void {
    const id = button.dataset.layerResult
    const root = engine.getTree()
    if (scope) syncScopePath(root)
    const parent = scope ? scope.path.at(-1) : root
    if (!id || !parent || (scope && id === parent.id) || !findNode(parent, id)) {
      refresh()
      return
    }
    preview(null, 'commit')
    activating = true
    try {
      if (selectedState !== 'all' && opts.onRevealStateResult) {
        button.focus({ preventScroll: true })
        opts.onRevealStateResult(id)
        return
      }
      const query = readLayerQuery(input.value)
      if (
        scope ||
        fixedScope ||
        query.classes.length ||
        query.styles.size ||
        opts.preserveSearchOnActivate?.()
      )
        button.focus({ preventScroll: true })
      else reset()
      opts.onActivate(id)
    } finally {
      activating = false
    }
  }

  function showMore(): void {
    const next = buttons.length
    if (groupView) groupView.limit += PAGE_SIZE
    else limit += PAGE_SIZE
    refresh()
    buttons[next]?.focus()
  }

  function refreshLocale(): void {
    if (destroyed) return
    review?.refresh()
    closeSearchMenu?.()
    sectionCache = undefined
    if (scope?.path.length) scope.name = describeLayerScope(scope.path, opts.labelForNode)
    const label = uiText(opts.i18n, 'layers.search', '搜尋圖層')
    syncSourceReturn()
    parents.textContent = stateText('search_parents', ['搜尋上層', 'Search parent'])
    unavailable.textContent = uiText(
      opts.i18n,
      'layers.preview_unavailable',
      '此元件目前無法在畫布上顯示。按 Enter 可選取圖層。',
    )
    caption.textContent = uiText(opts.i18n, 'layers.kind_filter', '元件類型')
    quickKinds?.group.setAttribute('aria-label', caption.textContent)
    stateCaption.textContent = stateText('filter', ['圖層狀態', 'Layer state'])
    for (const [key, option] of stateOptions) option.textContent = stateText(key, stateLabels[key])
    updateOptions()
    input.placeholder = label
    input.setAttribute('aria-label', label)
    stylePicker.textContent = stateText('style_picker', ['新增 CSS 篩選', 'Add CSS filter'])
    resultOptions.textContent = batchText('result_options', '結果操作', 'Result actions')
    labelResultTool(stepResults, batchText('step', '逐筆檢查', 'Step through matches'))
    labelResultTool(reviewResults, batchText('review', '核對相符圖層', 'Review matches'))
    labelResultTool(matchMenu, batchText('actions', '批次操作', 'Batch actions'))
    labelResultTool(groupToggle, batchText('groups', '同層範圍', 'Sibling groups'))
    picker.refreshLocale()
    const syntaxExample = doc.createElement('code')
    syntaxExample.textContent = 'style:padding'
    const [before = '', after = ''] = stateText('search_style_syntax', [
      '輸入 {example}，可查找各裝置的 CSS 屬性宣告。',
      'Use {example} to find CSS declarations on any device.',
    ]).split('{example}')
    const valueExample = doc.createElement('code')
    valueExample.textContent = 'style:padding="12px 24px"'
    const [valueBefore = '', valueAfter = ''] = stateText('search_style_value_syntax', [
      ' 用 {example} 比對完整宣告值。',
      ' Use {example} to match the full value.',
    ]).split('{example}')
    searchSyntax.replaceChildren(
      before,
      syntaxExample,
      after,
      valueBefore,
      valueExample,
      valueAfter,
    )
    const clearLabel = uiText(opts.i18n, 'layers.search_clear', '清除關鍵字')
    clear.title = clearLabel
    clear.setAttribute('aria-label', clearLabel)
    filterReset.textContent = stateText('reset_filters', ['清除篩選', 'Reset filters'])
    more.textContent = uiText(opts.i18n, 'layers.search_more', '顯示更多結果')
    groupOnly.textContent = batchText('group_only', '只看這組', 'Only this group')
    excludedResult.textContent = batchText(
      'excluded',
      '已從搜尋批次範圍排除',
      'Excluded from search batch',
    )
    within.textContent = uiText(opts.i18n, 'layers.search_within', '搜尋此容器')
    savedToggle.textContent = savedText('title')
    saveSearch.textContent = savedText('save')
    saveLayers.textContent = savedText('save_layers')
    savedEmpty.textContent = savedText('empty')
    savedNameLabel.textContent = savedText('name')
    savedNameHint.textContent = savedText('name_hint')
    confirmName.textContent = savedText('save_name')
    cancelName.textContent = savedText('cancel')
    syncSavedSearches(true)
    refresh()
  }

  sameValue.addEventListener(
    'click',
    () => {
      const declaration = cssSearch?.declaration
      if (destroyed || composing || !visible || suspended || sameValue.hidden || !declaration)
        return
      const { property, value } = declaration
      const exact = sameValue.getAttribute('aria-pressed') === 'true'
      const words = layerQueryWords(input.value).filter((word) => {
        const style = readStyleFilter(word)
        return style?.property !== property || (style.value !== undefined && style.value !== value)
      })
      words.push(styleFilterToken(property, exact ? undefined : value))
      input.value = words.join(' ')
      restartResults()
    },
    { signal },
  )

  returnToSource.addEventListener(
    'click',
    () => {
      const visit = cssSearch
      if (!visit) return
      const root = engine.getTree()
      if (root.id !== visit.rootId) return refresh()
      const present = !!findNode(root, visit.origin.componentId)
      const opened = present && visit.origin.open()
      if (cssSearch !== visit) return
      if (present && !opened) {
        sourceFeedback.textContent = stateText('class_return_failed', [
          '目前無法回到原元件。',
          'The original component could not be opened.',
        ])
        sourceFeedback.hidden = false
        return
      }
      cssSearch = undefined
      syncSourceReturn()
      sourceFeedback.hidden = true
      visit.restoreSearch()
      if (!present) {
        sourceFeedback.textContent = stateText('class_return_removed', [
          '原元件已移除，已還原搜尋。',
          'The original component was removed. The previous search was restored.',
        ])
        sourceFeedback.hidden = false
        input.focus()
      }
    },
    { signal },
  )

  savedPanel.addEventListener(
    'toggle',
    () => {
      if (savedPanel.open) syncSavedSearches(true)
      else finishPresetRename(false)
    },
    { signal },
  )
  savedName.addEventListener('compositionstart', () => (composingPresetName = true), { signal })
  savedName.addEventListener('compositionend', () => (composingPresetName = false), { signal })
  savedRename.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      const edited = editingPreset
      if (!edited || composingPresetName) return
      if (
        engine.getTree().id === edited.rootId &&
        presetStore(edited.rootId).rename(edited.key, edited.savedAt, savedName.value)
      ) {
        syncSavedSearches(true)
        finishPresetRename()
      } else {
        syncSavedSearches(true)
        savedNotice.textContent = savedText('name_unavailable')
        savedNotice.hidden = false
      }
    },
    { signal },
  )
  cancelName.addEventListener('click', () => finishPresetRename(), { signal })
  function savePreset(fixed: boolean): void {
    const root = engine.getTree()
    if (scope) syncScopePath(root)
    if (fixed && matchSource?.root !== root) refresh()
    const key = fixed ? fixedPreset() : currentPreset()
    if (!key || engine.getTree() !== root) return
    presetStore(root.id).save(key)
    syncSavedSearches(true)
    savedList.querySelector('button')?.focus({ preventScroll: true })
  }
  saveSearch.addEventListener('click', () => savePreset(false), { signal })
  saveLayers.addEventListener('click', () => savePreset(true), { signal })
  input.addEventListener(
    'compositionstart',
    () => {
      composing = true
    },
    { signal },
  )
  function applyKind(kind: KindFilter) {
    if (!kindOptions.has(kind)) return
    selectedKind = filter.value = kind
    restartResults()
  }
  function applyState(state: StateFilter) {
    if (!stateOptions.has(state)) return
    selectedState = stateFilter.value = state
    groupView = undefined
    restartResults()
  }
  filter.addEventListener('change', () => applyKind(filter.value as KindFilter), { signal })
  quickKinds?.buttons.forEach((button, kind) => {
    button.setAttribute('aria-controls', results.id)
    button.addEventListener('click', () => applyKind(selectedKind === kind ? 'all' : kind), {
      signal,
    })
  })
  stateFilter.addEventListener('change', () => applyState(stateFilter.value as StateFilter), {
    signal,
  })
  activeKind.button.addEventListener(
    'click',
    () => {
      ;(selectedState === 'all' ? disclosure : activeState.button).focus({ preventScroll: true })
      applyKind('all')
    },
    { signal },
  )
  activeState.button.addEventListener(
    'click',
    () => {
      ;(selectedKind === 'all' ? disclosure : activeKind.button).focus({ preventScroll: true })
      applyState('all')
    },
    { signal },
  )
  input.addEventListener(
    'compositionend',
    () => {
      composing = false
      restartResults()
    },
    { signal },
  )
  input.addEventListener('input', restartResults, { signal })
  clear.addEventListener(
    'click',
    () => {
      if (composing || !visible || suspended || clear.hidden) return
      input.value = ''
      restartResults()
      input.focus({ preventScroll: true })
    },
    { signal },
  )
  filterReset.addEventListener(
    'click',
    () => {
      if (composing || !visible || suspended || filterReset.closest('[hidden],[inert]')) return
      if (selectedState === 'locked') groupView = undefined
      resetFilterValues()
      restartResults()
      filter.focus()
    },
    { signal },
  )
  disclosure.addEventListener('click', () => showFilterOptions(!filtersExpanded()), { signal })
  stylePicker.addEventListener(
    'click',
    () => {
      if (composing || destroyed || !visible || suspended || closeStylePicker) return
      const root = engine.getTree()
      if (scope) syncScopePath(root)
      const group = groupView && activeGroup
      const nodes = group ? group.members : scope ? (scope.path.at(-1)?.children ?? []) : [root]
      const properties = collectLayerStyleCatalog(nodes, {
        ids: fixedScope?.ids,
        includeChildren: !group,
      })
      stylePickerRoot = root
      closeStylePicker = openLayerStylePicker({
        trigger: stylePicker,
        properties,
        i18n: opts.i18n,
        onClose() {
          closeStylePicker = undefined
          stylePickerRoot = undefined
        },
        apply(property, value) {
          if (destroyed || engine.getTree() !== root || !visible || suspended) return
          const words = layerQueryWords(input.value).filter(
            (word) => readStyleFilter(word)?.property !== property,
          )
          words.push(styleFilterToken(property, value))
          input.value = words.join(' ')
          if (!disclosure.hidden) showFilterOptions(false)
          input.focus({ preventScroll: true })
          restartResults()
        },
      })
    },
    { signal },
  )
  resultOptions.addEventListener(
    'click',
    () => {
      if (composing || !visible || suspended || resultOptions.hidden) return
      showResultTools(!resultToolsOpen)
    },
    { signal },
  )
  more.addEventListener('click', showMore, { signal })
  groupToggle.addEventListener(
    'click',
    () => {
      if (groupToggle.hidden || composing || !visible || suspended) return
      groupsOpen = !groupsOpen
      syncResultTools()
    },
    { signal },
  )
  picker.bind(signal, changeSelection)
  picker.toggle.addEventListener(
    'click',
    () => {
      if (!matchSource || composing || !visible || suspended || picker.toggle.hidden) return
      if (!picker.active) review?.end()
      picker.setScope(picker.active ? undefined : { root: matchSource.root, query: matchQuery() })
      refresh()
      picker.toggle.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    },
    { signal },
  )
  stepResults.addEventListener(
    'click',
    () => {
      if (!review || !visible || composing || suspended || stepResults.hidden) return
      if (picker.active) picker.setScope()
      refresh()
      if (reviewIds.length < 2) return
      const selected = engine.getSelection()
      const first = selected && reviewIds.includes(selected) ? selected : reviewIds[0]!
      preview(null, 'commit')
      review.start(engine.getTree(), reviewIds, matchQuery(false), first)
    },
    { signal },
  )
  groupSelect.addEventListener(
    'change',
    () => {
      pickedGroup = { key: groupSelect.value, unlocking: selectedState === 'locked' }
      if (groupView) {
        groupView = { ...groupView, key: groupSelect.value, limit: PAGE_SIZE }
        refresh()
      } else refreshBatchSelection()
    },
    { signal },
  )
  groupOnly.addEventListener(
    'click',
    () => {
      if (composing || !visible || suspended || groupOnly.hidden || !activeGroup) return
      const { key } = activeGroup
      pickedGroup = { key, unlocking: selectedState === 'locked' }
      groupView = groupView ? undefined : { key, rootId: engine.getTree().id, limit: PAGE_SIZE }
      refresh()
    },
    { signal },
  )
  selectMatches.addEventListener(
    'click',
    () => {
      if (composing || !visible || suspended || batchBar.hidden || !activeGroup) return
      if (selectedState === 'locked') {
        opts.batch?.unlock(matchingIds, activeGroup.key, selectMatches, (count) => {
          status.textContent = stateText('batch_unlocked', [
            '已解鎖 {count} 個圖層',
            'Unlocked {count} layers',
          ]).replace('{count}', String(count))
          input.focus({ preventScroll: true })
        })
      } else opts.batch?.select(matchingIds, activeGroup.key, selectMatches)
    },
    { signal },
  )
  function openMatchDialog(trigger: HTMLButtonElement, action: MatchAction | 'review'): void {
    if (composing || !visible || suspended || closeMatchDialog || trigger.hidden) return
    if (matchSource?.root !== engine.getTree()) refresh()
    const source = matchSource
    if (!source || trigger.hidden || !opts.canEditMatches?.()) return
    const query = matchQuery()
    preview(null)
    if (source.root !== engine.getTree() || query !== matchQuery()) {
      refresh()
      return
    }
    const isCurrent = () =>
      visible && !suspended && matchQuery() === query && opts.canEditMatches?.() === true
    const before = pickingOnCanvas ? history.getHistory?.().currentId : undefined
    function onApplied(count: number) {
      closeMatchDialog = undefined
      if (!count || action === 'review') return
      const state = before !== undefined ? history.getHistory?.() : undefined
      const index = state?.entries.findIndex((item) => item.id === state.currentId) ?? -1
      const entry =
        state && index > 0 && state.entries[index - 1]?.id === before ? state.currentId : undefined
      lastMatchEdit = { root: engine.getTree(), query: matchQuery(), count, action, entry }
      refresh()
      if (visible && !suspended && (trigger.disabled || trigger.closest('[hidden],[inert]')))
        input.focus({ preventScroll: true })
    }
    if (action === 'copied-styles') {
      const snapshot = opts.readCopiedStyles?.()
      if (!engine.updateStyles || !snapshot) return
      const ids = copiedStyleTargets(source.selected, snapshot)
      if (!ids.length || !isCurrent()) return
      const frame = opts.getCanvasDocument?.()?.defaultView?.frameElement
      let closed = false
      try {
        const handle = openStyleTransferDialog({
          engine,
          mount: trigger.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body,
          trigger,
          snapshot,
          targetScope: new Set(ids),
          device: opts.getDevice?.() ?? 'desktop',
          canvasFrame: frame instanceof HTMLIFrameElement ? frame : undefined,
          i18n: opts.i18n,
          richText: opts.richText,
          canApply: () => isCurrent() && engine.getTree() === source.root,
          onClose() {
            closed = true
            closeMatchDialog = undefined
          },
          onApplied: (count) => {
            onApplied(count)
            if (isCurrent() && !trigger.closest('[hidden],[inert]'))
              trigger.focus({ preventScroll: true })
          },
        })
        if (!closed) closeMatchDialog = handle.close
      } catch {
        status.textContent = batchText(
          'copied_styles_unavailable',
          '無法在目前範圍套用樣式，請重新開啟後再試。',
          'Could not open style application. Reopen the action and try again.',
        )
      }
      return
    }
    if (action === 'heading-levels') {
      const scope = readMatchingHeadingLevels(
        source.root,
        source.selected.map(({ node }) => node.id),
        opts.richText,
      )
      if (!scope || !engine.updateHeadingLevels || !isCurrent()) return
      closeMatchDialog = openHeadingLevelsDialog({
        engine,
        scope,
        trigger,
        i18n: opts.i18n,
        richText: opts.richText,
        search: {
          paths: new Map(source.selected.map(({ node, path }) => [node.id, path])),
          lockedCount: source.lockedCount,
          unsupportedCount: source.selected.length - scope.headings.length,
        },
        isCurrent,
        onClose(_applied, count) {
          onApplied(count)
        },
      })
      return
    }
    if (
      action === 'spacing' ||
      action === 'size' ||
      action === 'appearance' ||
      action === 'typography'
    ) {
      const matches = styleMatches(source.selected, action)
      if (!engine.updateStyles || !matches.length) return
      const currentDevice = () => opts.getDevice?.() ?? 'desktop'
      const device = currentDevice()
      const frame = opts.getCanvasDocument?.()?.defaultView?.frameElement
      const config = {
        engine,
        trigger,
        members: matches.map(({ node }) => node),
        search: {
          paths: new Map(matches.map(({ node, path }) => [node.id, path])),
          lockedCount: source.lockedCount,
          unsupportedCount: source.selected.length - matches.length,
        },
        device,
        canvasFrame: frame instanceof HTMLIFrameElement ? frame : undefined,
        i18n: opts.i18n,
        richText: opts.richText,
        isCurrent: () => isCurrent() && currentDevice() === device,
        onClose: onApplied,
      }
      closeMatchDialog =
        action === 'typography'
          ? openLayerTypographyDialog({
              ...config,
              accepts: opts.acceptsTypographyValue,
              acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
            })
          : openLayerBoxDialog({
              ...config,
              mode: action,
              acceptsSpacingValue: opts.acceptsSpacingValue,
              acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
              colorPins: opts.colorPins,
            })
      return
    }
    if (action === 'image-alt') {
      const images = selectedImageIds(source)
      const rows = collectPageImageAlts(source.root, {
        i18n: opts.i18n,
        richText: opts.richText,
      }).filter((row) => images.has(row.id) && !row.locked)
      if (source.root !== engine.getTree() || !rows.length || rows.length !== images.size) return
      const frame = opts.getCanvasDocument?.()?.defaultView?.frameElement
      closeMatchDialog = openLayerImageAltDialog({
        engine,
        expectedRoot: source.root,
        trigger,
        rows,
        canvasFrame: frame instanceof HTMLIFrameElement ? frame : undefined,
        i18n: opts.i18n,
        richText: opts.richText,
        acceptsImageAttribute: opts.acceptsImageAttribute,
        isCurrent,
        onClose: onApplied,
      })
      return
    }
    if (action === 'destination' || action === 'opening') {
      const links: SelectedLink[] = []
      const paths = new Map<string, string>()
      for (const { node, path, link } of source.selected) {
        if (!link) continue
        links.push(link)
        paths.set(node.id, [path, opts.labelForNode(node, false)].filter(Boolean).join(' › '))
      }
      if (!links.length) return
      const linkOptions = {
        engine,
        trigger,
        i18n: opts.i18n,
        richText: opts.richText,
        links,
        search: { paths, isCurrent },
        onClose: onApplied,
      }
      closeMatchDialog =
        action === 'opening'
          ? openLayerLinkOpeningDialog(linkOptions)
          : openLayerLinkDialog(linkOptions)
      return
    }
    const matches = action === 'review' ? source.matches : source.selected
    const members = matches.map(({ node }) => node)
    const paths = new Map(matches.map(({ node, path }) => [node.id, path]))
    if (action === 'review') {
      closeMatchDialog = openLayerSelectionReview({
        engine,
        members,
        trigger,
        i18n: opts.i18n,
        richText: opts.richText,
        matches: {
          paths,
          parentIds: new Map(matches.map(({ node, parentId }) => [node.id, parentId])),
          initialFilter:
            trigger === reviewResults ? 'all' : source.selected.length ? 'kept' : 'excluded',
          isCurrent,
          retained: matchSelection?.retained,
          getPreview() {
            const frame = opts.getCanvasDocument?.()?.defaultView?.frameElement
            return {
              device: opts.getDevice?.() ?? 'desktop',
              canvasFrame: frame instanceof HTMLIFrameElement ? frame : undefined,
            }
          },
        },
        onClose(retained) {
          closeMatchDialog = undefined
          if (!retained) return
          if (picker.active) return changeSelection({ only: retained, reviewed: true })
          lastMatchEdit = undefined
          matchSelection =
            retained.length === members.length
              ? undefined
              : { rootId: source.root.id, query, retained: new Set(retained) }
          refresh()
        },
      })
      return
    }
    if (action === 'lock' || action === 'unlock') {
      closeMatchDialog = openLayerLockDialog({
        engine,
        members,
        locked: action === 'lock',
        trigger,
        i18n: opts.i18n,
        richText: opts.richText,
        search: { paths, isCurrent },
        onClose: onApplied,
      })
      return
    }
    if (action === 'classes') {
      const frame = opts.getCanvasDocument?.()?.defaultView?.frameElement
      closeMatchDialog = openLayerClassesDialog({
        engine,
        members,
        paths,
        lockedCount: source.lockedCount,
        trigger,
        i18n: opts.i18n,
        richText: opts.richText,
        canvasFrame: frame instanceof HTMLIFrameElement ? frame : undefined,
        device: opts.getDevice?.() ?? 'desktop',
        isCurrent,
        onClose: onApplied,
      })
      return
    }
    const options = {
      engine,
      members,
      trigger,
      i18n: opts.i18n,
      search: {
        paths,
        lockedCount: source.lockedCount,
        isCurrent,
      },
      onClose: onApplied,
    }
    if (action === 'rename') {
      closeMatchDialog = openLayerNamesDialog({ ...options, richText: opts.richText })
    } else {
      const frame = opts.getCanvasDocument?.()?.defaultView?.frameElement
      closeMatchDialog = openLayerVisibilityDialog({
        ...options,
        preview:
          frame instanceof HTMLIFrameElement
            ? { canvasFrame: frame, device: opts.getDevice?.() ?? 'desktop' }
            : undefined,
      })
    }
  }
  reviewResults.addEventListener('click', () => openMatchDialog(reviewResults, 'review'), {
    signal,
  })
  function openSearchMenu(trigger: HTMLButtonElement, items: MenuActionItem[]) {
    const batch = trigger !== parents
    const fromCanvas = batch && trigger !== matchMenu
    trigger.setAttribute('aria-expanded', 'true')
    closeSearchMenu = openContextMenu({
      items,
      anchor: trigger,
      anchorArea: batch ? (trigger.parentElement ?? undefined) : undefined,
      align: fromCanvas ? 'right' : 'left',
      ariaLabel: trigger.getAttribute('aria-label') ?? trigger.textContent ?? undefined,
      search: batch
        ? {
            label: batchText('search_actions', '搜尋批次操作', 'Search batch actions'),
            clear: batchText(
              'clear_action_search',
              '清除批次操作搜尋',
              'Clear batch action search',
            ),
            empty: batchText(
              'no_matching_actions',
              '找不到相符的操作。請試試較短的關鍵字。',
              'No matching actions. Try a shorter search.',
            ),
          }
        : undefined,
      theme: trigger.closest('.sigil-theme-dark') ? 'dark' : 'light',
      onClose() {
        closeSearchMenu = undefined
        trigger.setAttribute('aria-expanded', 'false')
      },
    })
  }
  function toggleSearchMenu(trigger: HTMLButtonElement) {
    if (closeSearchMenu) return closeSearchMenu()
    if (destroyed || composing || !visible || suspended || closeMatchDialog || trigger.disabled)
      return
    if (trigger.closest('[hidden],[inert]')) return
    preview(null)
    if (trigger === parents) return openParentMenu()
    if (trigger !== matchMenu && !pickingOnCanvas) return
    if (matchSource?.root !== engine.getTree()) return refresh()
    if (!matchSource || !opts.canEditMatches?.()) return
    const matchActions = actionItems(matchSource, trigger)
    if (matchActions.length) openSearchMenu(trigger, matchActions)
  }
  function openParentMenu() {
    const root = engine.getTree()
    syncScopePath(root)
    const current = scope
    if (!current || current.path.length < 3) {
      refresh()
      return
    }
    const items = current.path.slice(1, -1).map((ancestor, index) => ({
      id: ancestor.id,
      label: current.name.titles.slice(0, index + 2).join(' › '),
      run() {
        if (scope !== current || engine.getTree() !== root) {
          refresh()
          return
        }
        if (opts.onSearchWithin) opts.onSearchWithin(ancestor.id)
        else searchWithin(ancestor.id)
      },
    }))
    openSearchMenu(parents, items.reverse())
  }
  function bindSearchMenu(trigger: HTMLButtonElement) {
    const toggle = () => toggleSearchMenu(trigger)
    trigger.addEventListener('click', toggle, { signal })
    trigger.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'ArrowDown' || closeSearchMenu) return
        event.preventDefault()
        toggle()
      },
      { signal },
    )
  }
  bindSearchMenu(matchMenu)
  bindSearchMenu(parents)
  within.addEventListener(
    'click',
    () => {
      const id = engine.getSelection()
      if (id) opts.onSearchWithin?.(id)
    },
    { signal },
  )
  entirePage.addEventListener('click', searchPage, { signal })
  if (opts.onHighlightLayer && opts.onPickLayerMatches) {
    list.addEventListener(
      'pointermove',
      (event) => {
        if (!pickingOnCanvas || event.buttons || event.pointerType === 'touch') return
        const row = (event.target as Element).closest<HTMLElement>('[data-layer-result]')
        opts.onHighlightLayer?.(row?.dataset.layerResult ?? null)
      },
      { signal },
    )
    list.addEventListener(
      'pointerleave',
      () => {
        if (pickingOnCanvas) opts.onHighlightLayer?.(null)
      },
      { signal },
    )
  }
  if (opts.onPreviewLayer) {
    list.addEventListener('focusin', () => previewFocus(), { signal })
    list.addEventListener(
      'focusout',
      (event) => {
        if (event.relatedTarget instanceof Node && list.contains(event.relatedTarget)) return
        // Removing the focused row during refresh can blur it before its replacement receives focus.
        if (!event.relatedTarget) queueMicrotask(previewFocus)
        else preview(null)
      },
      { signal },
    )
  }
  list.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element | null)?.closest?.<HTMLButtonElement>(
        '[data-layer-result]',
      )
      if (!button || !list.contains(button)) return
      if (picker.active)
        changeSelection({ id: button.dataset.layerResult!, extend: event.shiftKey })
      else activate(button)
    },
    { signal },
  )
  el.addEventListener(
    'keydown',
    (event) => {
      if (
        picker.active &&
        !composing &&
        event.target instanceof Element &&
        (resultBar.contains(event.target) ||
          list.contains(event.target) ||
          event.target === more) &&
        !event.target.closest('input,textarea,select,[contenteditable]') &&
        handlePickShortcut(event, changeSelection)
      )
        return
      if (
        composing ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return
      if (event.key === 'Escape' && savedPanel.open && savedPanel.contains(event.target as Node)) {
        event.preventDefault()
        event.stopPropagation()
        if (editingPreset) finishPresetRename()
        else {
          savedPanel.open = false
          savedToggle.focus({ preventScroll: true })
        }
        return
      }
      if (event.target === filter || event.target === stateFilter || event.target === groupSelect) {
        if (event.key === 'Escape') event.stopPropagation()
        return
      }
      if (event.key === 'Escape' && picker.active) {
        event.preventDefault()
        event.stopPropagation()
        finishPicking()
        return
      }
      if (
        event.key === 'Escape' &&
        !groupToggle.hidden &&
        groupsOpen &&
        (event.target === groupToggle || (!groupView && batchBar.contains(event.target as Node)))
      ) {
        event.preventDefault()
        event.stopPropagation()
        groupsOpen = false
        syncResultTools()
        groupToggle.focus()
        return
      }
      if (
        event.key === 'Escape' &&
        !disclosure.hidden &&
        filtersExpanded() &&
        (event.target === disclosure || searchOptions.contains(event.target as Node))
      ) {
        event.preventDefault()
        event.stopPropagation()
        showFilterOptions(false)
        disclosure.focus({ preventScroll: true })
        return
      }
      if (
        event.key === 'Escape' &&
        compactSearch &&
        resultToolsOpen &&
        (event.target === resultOptions || resultTools.contains(event.target as Node))
      ) {
        event.preventDefault()
        event.stopPropagation()
        showResultTools(false)
        resultOptions.focus({ preventScroll: true })
        return
      }
      const filtered = input.value || selectedKind !== 'all' || selectedState !== 'all'
      if (event.key === 'Escape' && groupView) {
        event.preventDefault()
        event.stopPropagation()
        groupView = undefined
        refresh()
        ;(batchBar.hidden && !groupToggle.hidden
          ? groupToggle
          : groupOnly.hidden
            ? input
            : groupOnly
        ).focus()
        return
      }
      if (
        event.key === 'Escape' &&
        !scope &&
        !fixedScope &&
        (event.target === input || buttons.includes(event.target as HTMLButtonElement)) &&
        opts.onEscapeToTree?.(reset)
      ) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      if (event.key === 'Escape' && (filtered || scope || fixedScope)) {
        event.preventDefault()
        event.stopPropagation()
        if (filtered) reset()
        else searchPage()
        input.focus()
        return
      }
      if (event.target === input && event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        if (picker.active) buttons[0]?.focus()
        else if (buttons[0]) activate(buttons[0])
        return
      }
      if (results.hidden || !buttons.length) return
      if (event.target === more && event.key === 'ArrowUp') {
        event.preventDefault()
        buttons.at(-1)?.focus()
        return
      }
      const index = buttons.indexOf(event.target as HTMLButtonElement)
      if (event.target !== input && index < 0) return
      if (picker.active && index >= 0 && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat)
          changeSelection({ id: buttons[index]!.dataset.layerResult!, extend: event.shiftKey })
        return
      }
      switch (event.key) {
        case 'ArrowDown':
          if (index === buttons.length - 1 && !more.hidden) more.focus()
          else buttons[Math.min(index + 1, buttons.length - 1)]?.focus()
          break
        case 'ArrowUp': {
          if (event.target === input) return
          const previous = buttons[index - 1] ?? input
          previous.focus()
          break
        }
        case 'Enter':
          activate(buttons[index]!)
          break
        default:
          return
      }
      event.preventDefault()
      event.stopPropagation()
    },
    { signal },
  )
  refreshLocale()
  return {
    el,
    input,
    reset,
    refresh,
    refreshTree() {
      if (scope && (!visible || composing || suspended)) syncScopePath(engine.getTree())
      refresh(true)
    },
    invalidateMatchEdit() {
      if (!lastMatchEdit) return
      lastMatchEdit = undefined
      refresh()
    },
    refreshLocale,
    setCompact(next: boolean) {
      if (compactSearch === next) return
      const active = doc.activeElement
      compactSearch = next
      if (compactSearch && picker.active) resultToolsOpen = true
      syncFilterDisclosure()
      syncResultTools()
      if (compactSearch && quickKinds?.group.contains(active))
        disclosure.focus({ preventScroll: true })
      else if (disclosure.hidden && (active === disclosure || activeFilters.contains(active)))
        input.focus({ preventScroll: true })
      else if (
        (searchOptions.hidden && searchOptions.contains(active)) ||
        (activeFilters.hidden && activeFilters.contains(active))
      )
        disclosure.focus({ preventScroll: true })
    },
    refreshDevice() {
      if (usesCanvasVisibility(selectedState)) refresh(true)
    },
    savedSearchCommands,
    saveSelection,
    canSearchWithin,
    searchWithin,
    searchCss,
    searchClass: (name: string, origin?: LayerSearchOrigin) => searchCss('class', name, origin),
    syncScopeControls,
    refreshBatchSelection,
    suspendForTree,
    showTreeForRename() {
      if (scope) suspendForTree()
      else reset()
    },
    resumeSearch() {
      if (!suspended) return false
      suspended = false
      el.hidden = false
      el.style.removeProperty('display')
      opts.tree.hidden = !results.hidden
      if (pendingRefresh) refresh()
      else {
        syncScopeControls()
        refreshBatchSelection()
        syncCanvasMatches()
      }
      return true
    },
    setVisible(next: boolean) {
      if (visible === next) return
      visible = next
      if (!visible) {
        clearCanvasMatches()
        closeSearchMenu?.()
        closeStylePicker?.()
        closeMatchDialog?.()
        sectionCache = undefined
        finishPresetRename(false)
        preview(null)
      } else {
        if (pendingRefresh) refresh()
        else {
          syncScopeControls()
          refreshBatchSelection()
          syncCanvasMatches()
        }
        previewFocus()
      }
    },
    destroy() {
      destroyed = true
      clearCanvasMatches()
      review?.destroy()
      resetResultPhotos()
      closeSearchMenu?.()
      closeStylePicker?.()
      closeMatchDialog?.()
      sectionCache = undefined
      persistentPresets?.store.destroy()
      localPresets.clear()
      preview(null)
      events.abort()
      opts.tree.hidden = false
      el.remove()
    },
  }
}
