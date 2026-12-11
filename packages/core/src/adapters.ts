import type { ComponentNode, SigilDoc } from './model/types.js'

/**
 * ProjectStore — 頁面文件存取
 */
export interface ProjectStore {
  load(): SigilDoc | null | Promise<SigilDoc | null>
  save(doc: SigilDoc): void | Promise<void>
}

/** 可供作者連結的頁面與已存在的 HTML 錨點。 */
export interface LinkPage {
  title: string
  url: string
  sections?: readonly { anchor: string; title: string }[]
  /** Optional read-only snapshot for the editor's destination preview. */
  loadPreview?(signal: AbortSignal): SigilDoc | null | Promise<SigilDoc | null>
}

export interface PageLinkCatalog {
  list(signal: AbortSignal): readonly LinkPage[] | Promise<readonly LinkPage[]>
}

/**
 * 媒體資產
 */
export interface AssetItem {
  id: string
  url: string
  name?: string
  mimeType?: string
  thumbUrl?: string
  /** Original image dimensions in pixels, when known to the store. */
  width?: number
  height?: number
}

/**
 * AssetStore — 媒體列表／上傳
 *
 * UI 以 list 選圖 upload 由宿主選配
 */
export interface AssetStore {
  list(): AssetItem[] | Promise<AssetItem[]>
  /** Browser storage scope for pinned assets with stable IDs. By default pins stay with this store instance. */
  pinStorageKey?: string
  /** Browser storage scope for recently chosen assets. Omit to keep recents with this store instance. */
  recentStorageKey?: string
  upload?(file: File): AssetItem | Promise<AssetItem>
  /** Native file chooser accept value. The upload handler validates the file. */
  uploadAccept?: string
  /** User-facing feedback for recognized upload errors. */
  describeUploadError?(error: unknown): { message: string; retryable: boolean } | undefined
}

/**
 * 範本定義 — 預存的節點子樹，插入時 cloneWithNewIds
 */
export interface TemplateDef {
  /** 範本自身 id（與內部節點 id 無關） */
  id: string
  label: string
  /** 面板分類，預設「範本」 */
  category?: string
  icon?: string
  /** 預存子樹 */
  node: ComponentNode
}

/**
 * TemplateStore — 範本存取 adapter
 *
 * 對齊 ProjectStore／AssetStore 模式，宿主可換 HTTP／Laravel
 */
export interface TemplateStore {
  list(): TemplateDef[] | Promise<TemplateDef[]>
  save(template: TemplateDef): void | Promise<void>
  /** Replace an existing snapshot. Return false if the target changed or the source is no longer current. */
  updateIfCurrent?(
    expected: TemplateDef,
    next: TemplateDef,
    canWrite?: () => boolean,
  ): boolean | Promise<boolean>
  /** 刪除範本；若宿主不支援可不實作 */
  remove?(id: string): void | Promise<void>
}
