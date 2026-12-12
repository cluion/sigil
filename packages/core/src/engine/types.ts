import type {
  ComponentNode,
  ComponentUpdate,
  SigilDoc,
  SigilDocMeta,
  PageMetadataPatch,
  Attrs,
  Style,
  ShortcodeRef,
  ResponsiveStyles,
  ResponsiveDevice,
} from '../model/types.js'
import type { IdFactory } from '../model/id.js'
import type { LayerVisibilityEdit } from '../model/device-visibility.js'
import type { LinkOpeningMode } from '../model/link-opening.js'

export interface StyleLayerRestore {
  reference: Readonly<Style> | undefined
  properties: readonly string[]
  restoreOrder?: boolean
}

export type RestoreComponentChanges = Pick<ComponentUpdate, 'content' | 'name' | 'className'> & {
  styleLayers?: Partial<Record<ResponsiveDevice, StyleLayerRestore>>
}

/**
 * Patch — engine command 降階成的 DOM 操作，供 renderer 快速路徑
 */
export type Patch =
  | { type: 'insert'; parentId: string; beforeId: string | null; node: ComponentNode }
  | { type: 'remove'; id: string }
  | {
      type: 'update'
      id: string
      /** 更換原生元件的標籤。shortcode host 換標籤時使用 replace 重新掛載。 */
      tagName?: string
      attrs?: Attrs
      removeAttributes?: readonly string[]
      style?: Style
      responsiveStyles?: ResponsiveStyles
      appendStyleDeclarations?: boolean
      content?: string
      className?: string
      shortcode?: ShortcodeRef
      name?: string
      locked?: boolean
      hidden?: boolean
      hiddenOn?: ResponsiveDevice[]
    }
  | { type: 'move'; id: string; newParentId: string; beforeId: string | null }
  | { type: 'replace'; id: string; node: ComponentNode }

/** Relocate an existing direct child before a sibling, or to the end. */
export interface SiblingMove {
  readonly id: string
  readonly beforeId: string | null
}

/**
 * EngineEvent — subscribe 收到的事件
 *
 * patch 增量更新 tree 全量更新
 */
export type EngineEvent =
  | {
      type: 'tree'
      tree: ComponentNode
      /** Incremental text edits for a renderer that still displays the exact source tree. */
      textChanges?: {
        from: ComponentNode
        patches: readonly { type: 'update'; id: string; content: string }[]
      }
      /** Native attribute edits and any accompanying style changes. */
      attributeChanges?: {
        from: ComponentNode
        patches: readonly Pick<
          Extract<Patch, { type: 'update' }>,
          | 'type'
          | 'id'
          | 'attrs'
          | 'removeAttributes'
          | 'style'
          | 'responsiveStyles'
          | 'appendStyleDeclarations'
        >[]
      }
      /** Style-only updates for a renderer displaying the exact source tree. */
      styleChanges?: {
        from: ComponentNode
        patches: readonly ({ type: 'update'; id: string } & Pick<
          ComponentUpdate,
          'style' | 'responsiveStyles' | 'appendStyleDeclarations'
        >)[]
      }
      /** Device visibility edits on mounted components. */
      visibilityChanges?: {
        from: ComponentNode
        patches: readonly ({ type: 'update'; id: string } & Pick<
          ComponentUpdate,
          'hidden' | 'hiddenOn'
        >)[]
      }
      /** Metadata changes for the reviewed names of mounted siblings. */
      layerNameChanges?: {
        from: ComponentNode
        patches: readonly { type: 'update'; id: string; name: string }[]
      }
      /** Lock changes on mounted siblings. */
      layerLockChanges?: {
        from: ComponentNode
        patches: readonly { type: 'update'; id: string; locked: boolean }[]
      }
      /** Existing children now belong to this wrapper, in document order. */
      wrappedChildren?: {
        from: ComponentNode
        parentId: string
        wrapper: ComponentNode
        /** Mounted siblings between the first and last selected members, including both. */
        beforeIds?: readonly string[]
      }
      /** The former wrapper's children now occupy its place in the parent. */
      unwrappedChildren?: { from: ComponentNode; parentId: string; wrapper: ComponentNode }
      /** Reuse mounted siblings when the renderer still displays the source tree. */
      reorderedChildren?: { from: ComponentNode; parentId: string; moves: readonly SiblingMove[] }
      /** Apply an atomic sibling transfer to a renderer displaying the exact source tree. */
      childChanges?: {
        from: ComponentNode
        parentIds: readonly string[]
        patches: readonly Extract<Patch, { type: 'move' | 'insert' | 'remove' }>[]
      }
      /** Install or remove a navigation subtree and its destination IDs together. */
      linkedNavigationChanges?: {
        from: ComponentNode
        parentId: string
        structure: Extract<Patch, { type: 'insert' | 'remove' }>
        anchors: readonly Extract<Patch, { type: 'update' }>[]
      }
      /** Refresh an existing native navigation subtree and its linked destinations together. */
      linkedNavigationUpdate?: {
        from: ComponentNode
        structure: Extract<Patch, { type: 'replace' }>
        anchors: readonly Extract<Patch, { type: 'update' }>[]
      }
      /** A native list changed format, appended items or split a text item. Reuse its mounted children. */
      listChanges?: { from: ComponentNode; patches: readonly Patch[] }
    }
  | { type: 'patch'; patch: Patch }
  | { type: 'selection'; id: string | null }
  | { type: 'history'; canUndo: boolean; canRedo: boolean }
  | { type: 'metadata' }
  | { type: 'stylesheets' }

export interface EngineOptions {
  doc?: SigilDoc
  idFactory?: IdFactory
}

export type HistoryKind =
  | 'initial'
  | 'insert'
  | 'remove'
  | 'move'
  | 'reorder'
  | 'text'
  | 'replace-text'
  | 'wrap'
  | 'unwrap'
  | 'style'
  | 'visibility'
  | 'rename'
  | 'page-metadata'
  | 'hide'
  | 'show'
  | 'lock'
  | 'unlock'
  | 'update'
  | 'group'

export interface HistoryEntry {
  readonly id: number
  readonly kind: HistoryKind
  readonly target: string
  readonly detail?: string
}

export interface HistoryState {
  readonly entries: readonly HistoryEntry[]
  readonly currentId: number
}

export interface HistoryEngine extends Engine {
  updateTextContents(updates: ReadonlyMap<string, string>): void
  getHistory(): HistoryState
  /** Read a retained step without changing the document or history cursor. */
  getHistoryDocument?(id: number): SigilDoc | undefined
  goToHistory(id: number): boolean
  /** End a typing group at the captured document. An unfinished batch has no committed entry. */
  checkpointHistory(): number | undefined
}

export interface ImageSourceFocusEdits {
  device: ResponsiveDevice
  positions: ReadonlyMap<string, { x: number; y: number }>
}

export type ReviewedImageSource = readonly [id: string, attribute: string, source: string]

export interface PageFieldEdits {
  components: ReadonlyMap<string, RestoreComponentChanges>
  metadata?: PageMetadataPatch
  /** Replace the ordered stylesheets from the same reviewed snapshot. */
  stylesheets?: Readonly<NonNullable<SigilDoc['stylesheets']>>
}

export interface PageEdits extends PageFieldEdits {
  /** Ordered moves after field edits. Each index excludes the moving child. */
  moves?: readonly { sourceId: string; id: string; parentId: string; index: number }[]
  /** Remove the remaining subtrees after moving any children that must be retained. */
  removals?: readonly { parentId: string; id: string }[]
  /** Each index refers to the tree after moves, removals and preceding insertions. */
  insertions: readonly { parentId: string; index: number; node: ComponentNode }[]
}

export interface Engine {
  getTree(): ComponentNode
  toJSON(): SigilDoc
  /** Replace the ordered document stylesheets in a single history step. */
  updateStylesheets?(
    expected: SigilDoc['stylesheets'],
    next: Readonly<NonNullable<SigilDoc['stylesheets']>>,
  ): boolean
  /** Change the reader metadata in one step while the reviewed metadata is current. */
  updatePageMetadata?(
    expected: Readonly<SigilDocMeta> | undefined,
    patch: PageMetadataPatch,
  ): boolean
  getSelection(): string | null
  insert(parentId: string, node: ComponentNode, index?: number): string
  remove(id: string): void
  update(id: string, patch: ComponentUpdate): void
  /** Restore selected authored fields on an unlocked component while the reviewed tree is current. */
  restoreComponentFields?(
    expectedRoot: ComponentNode,
    id: string,
    fields: Pick<ComponentUpdate, 'content' | 'name'>,
  ): boolean
  /** Restore reviewed text, declarations and declaration order in a single history step. */
  restoreComponentChanges?(
    expectedRoot: ComponentNode,
    id: string,
    changes: RestoreComponentChanges,
  ): boolean
  /** Apply every reviewed edit in one history step while its source is current. */
  restorePageFields?(
    expected: Pick<SigilDoc, 'root' | 'meta' | 'stylesheets'>,
    changes: PageFieldEdits,
  ): boolean
  /** Project the same reviewed edits without changing the document or its history. */
  previewPageFields?(
    expected: Pick<SigilDoc, 'root' | 'meta' | 'stylesheets'>,
    changes: PageFieldEdits,
  ): SigilDoc | undefined
  /** Project field and block changes together while the reviewed document is current. */
  previewPageEdits?(
    expected: Pick<SigilDoc, 'root' | 'meta' | 'stylesheets'>,
    changes: PageEdits,
  ): SigilDoc | undefined
  /** Apply the same field and block changes in a single history step. */
  applyPageEdits?(
    expected: Pick<SigilDoc, 'root' | 'meta' | 'stylesheets'>,
    changes: PageEdits,
  ): boolean
  /** Apply native text changes to unlocked subtrees in a single history step. */
  updateTextContents?(updates: ReadonlyMap<string, string>): void
  /** Retag reviewed native headings together while the captured tree is current. */
  updateHeadingLevels?(expectedRoot: ComponentNode, levels: ReadonlyMap<string, number>): boolean
  /** Write the named href or HTML ID attributes atomically while the captured tree is current. */
  updateLinkAttributes?(
    expectedRoot: ComponentNode,
    updates: ReadonlyMap<string, { name: string; value: string }>,
  ): boolean
  /** Write reviewed alt descriptions for native images together. An explicit empty string marks a decorative image. */
  updateImageAltTexts?(expectedRoot: ComponentNode, updates: ReadonlyMap<string, string>): boolean
  /** Update existing native link destinations together while the reviewed tree is current. */
  updateLinkDestinations?(
    expectedRoot: ComponentNode,
    updates: ReadonlyMap<string, { name: string; value: string }>,
  ): boolean
  /** Change how reviewed native links open while their captured tree is current. */
  updateLinkOpenings?(
    expectedRoot: ComponentNode,
    ids: ReadonlySet<string>,
    mode: LinkOpeningMode,
  ): boolean
  /** Apply the reviewed submission names and required states as one native form edit. */
  updateFormFieldSettings?(
    expectedRoot: ComponentNode,
    updates: ReadonlyMap<string, { name?: string; required?: boolean }>,
  ): boolean
  /** Replace reviewed native image sources atomically while the captured tree is current. */
  replaceImageSources?(
    expectedRoot: ComponentNode,
    source: string,
    replacement: string,
    targets: ReadonlyMap<string, string>,
    focus?: ImageSourceFocusEdits,
  ): boolean
  /** Exchange two reviewed native image source values in a single history step. */
  swapImageSources?(
    expectedRoot: ComponentNode,
    first: ReviewedImageSource,
    second: ReviewedImageSource,
  ): boolean
  /** Exchange two reviewed sources and update their image focus in the same history step. */
  swapImageSourcesWithFocus?(
    expectedRoot: ComponentNode,
    first: ReviewedImageSource,
    second: ReviewedImageSource,
    focus: ImageSourceFocusEdits,
  ): boolean
  /** Replace one source and update its image's reviewed alternative text in the same history step. */
  replaceImageSourceWithAlt?(
    expectedRoot: ComponentNode,
    source: string,
    replacement: string,
    target: readonly [id: string, attribute: string],
    alt: { imageId: string; value: string },
    focus?: ImageSourceFocusEdits,
  ): boolean
  /** Insert a navigation subtree and assign IDs to its targets in one undoable edit. */
  insertLinkedNavigation?(
    expectedRoot: ComponentNode,
    parentId: string,
    index: number,
    nav: ComponentNode,
    anchors: ReadonlyMap<string, { name: string; value: string }>,
  ): boolean
  /** Replace a reviewed native navigation subtree and write its destination IDs in one edit. */
  updateLinkedNavigation?(
    expectedRoot: ComponentNode,
    nav: ComponentNode,
    anchors: ReadonlyMap<string, { name: string; value: string }>,
  ): boolean
  /** Append declarations to one device layer of unlocked components in a single edit. */
  updateStyles?(updates: ReadonlyMap<string, Style>, device: ResponsiveDevice): number
  /** Apply base and responsive declarations together while the reviewed tree is current. Empty values remove declarations. */
  updateStyleLayers?(
    expectedRoot: ComponentNode,
    updates: ReadonlyMap<string, Pick<ComponentUpdate, 'style' | 'responsiveStyles'>>,
  ): boolean
  /** Apply only the supplied device choices to reviewed siblings in a single history step. */
  updateDeviceVisibility?(
    expectedRoot: ComponentNode,
    parentId: string,
    ids: readonly string[],
    visible: Partial<Record<ResponsiveDevice, boolean>>,
  ): number
  /** Edit the overall override and optional device choices for reviewed siblings in one step. */
  updateLayerVisibility?(
    expectedRoot: ComponentNode,
    parentId: string,
    ids: readonly string[],
    edit: LayerVisibilityEdit,
  ): number
  /** Update reviewed layers across containers in one history step. Returns the count that changed. */
  updateLayersVisibility?(
    expectedRoot: ComponentNode,
    ids: readonly string[],
    edit: LayerVisibilityEdit,
  ): number
  /** Rename reviewed direct children in a single history step. Returns the count that changed. */
  renameChildren?(
    expectedRoot: ComponentNode,
    parentId: string,
    names: ReadonlyMap<string, string>,
  ): number
  /** Rename reviewed layers across containers in a single history step. Returns the count that changed. */
  renameLayers?(expectedRoot: ComponentNode, names: ReadonlyMap<string, string>): number
  /** Change the lock state of reviewed direct children in a single history step. */
  setChildrenLocked?(
    expectedRoot: ComponentNode,
    parentId: string,
    ids: readonly string[],
    locked: boolean,
  ): number
  /** Change reviewed layers across containers in one history step. */
  setLayersLocked?(expectedRoot: ComponentNode, ids: readonly string[], locked: boolean): number
  /** 以來源移除後的目的子項索引搬移，省略 index 時排在最後。 */
  move(id: string, newParentId: string, index?: number): void
  /** Move direct children together, in document order. The index excludes the moved children. */
  moveChildren?(
    sourceParentId: string,
    ids: readonly string[],
    targetParentId: string,
    index: number,
  ): boolean
  /** Insert fresh subtrees together at a destination index in one history step. */
  insertChildren?(parentId: string, nodes: readonly ComponentNode[], index: number): boolean
  /** Remove unlocked child subtrees together if the reviewed tree is still current. */
  removeChildren?(expectedRoot: ComponentNode, parentId: string, ids: readonly string[]): boolean
  /** Reorder direct children in one edit if their current order matches. Locked children divide movable ranges. */
  reorderChildren?(
    parentId: string,
    expectedIds: readonly string[],
    orderedIds: readonly string[],
  ): boolean
  /** Wrap adjacent children in one edit. Supply their IDs in document order and a new empty container. */
  wrapChildren?(parentId: string, ids: readonly string[], wrapper: ComponentNode): void
  /** Gather reviewed siblings in document order at the first selected child's position. */
  wrapSelectedChildren?(
    expectedRoot: ComponentNode,
    parentId: string,
    ids: readonly string[],
    wrapper: ComponentNode,
  ): void
  /** Promote a container's children if their IDs still match the expected order. */
  unwrapChildren?(parentId: string, wrapperId: string, expectedIds: readonly string[]): void
  batch(fn: () => void): void
  select(id: string | null): void
  undo(): void
  redo(): void
  canUndo(): boolean
  canRedo(): boolean
  subscribe(listener: (e: EngineEvent) => void): () => void
  /** 解除目前訂閱；持有引擎的呼叫端仍可編輯、讀取歷程及重新訂閱。 */
  destroy(): void
}
