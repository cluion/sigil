/**
 * ComponentNode — 頁面樹的節點
 *
 * 不可變 JSON 結構，所有操作產新節點，未變子樹共享
 */
export interface ComponentNode {
  id: string
  type: string
  tagName?: string
  attributes?: Record<string, string>
  /** Desktop 基礎樣式 舊文件相容 */
  style?: Record<string, string>
  /** Tablet 與 mobile 差異覆寫 */
  responsiveStyles?: ResponsiveStyles
  className?: string
  content?: string
  children?: ComponentNode[]
  shortcode?: ShortcodeRef
  /** 圖層名稱 */
  name?: string
  /** 鎖定節點操作 */
  locked?: boolean
  /** 隱藏畫布與輸出 */
  hidden?: boolean
  /** 在指定裝置隱藏，不影響其他裝置或原有排版。 */
  hiddenOn?: ResponsiveDevice[]
  /** Last reviewed heading and reader text for this table-of-contents link. */
  contentsSource?: {
    headingId: string
    labels: Partial<Record<ResponsiveDevice, string>>
    custom?: boolean
    fragment?: string
    indent?: number
  }
}

/**
 * ShortcodeRef — type 為 shortcode 時必填
 */
export interface ShortcodeRef {
  name: string
  props: Record<string, unknown>
}

/**
 * Doc 級樣式表
 */
export interface StyleSheet {
  id: string
  rules: string
}

/**
 * SigilDoc — 序列化格式，version 走 migration 串
 */
export interface SigilDoc {
  version: 1
  root: ComponentNode
  stylesheets?: StyleSheet[]
  meta?: SigilDocMeta
}

export interface SigilDocMeta {
  title?: string
  /** Author-supplied title for readers and standalone export. */
  seoTitle?: string
  /** Plain-text summary for the standalone page head. */
  description?: string
  /** Preferred public URL of the page. */
  canonicalUrl?: string
  /** Public image URL and its optional description for the page's share card. */
  shareImageUrl?: string
  shareImageAlt?: string
  /** Embedded PNG favicon for standalone export. */
  icon?: string
  /** Primary language tag for the document content. */
  language?: string
  /** Base reading direction for page content. */
  direction?: 'ltr' | 'rtl'
  device?: ResponsiveDevice
  updatedAt?: string
}

export type PageMetadataPatch = Pick<
  SigilDocMeta,
  | 'seoTitle'
  | 'description'
  | 'icon'
  | 'language'
  | 'direction'
  | 'canonicalUrl'
  | 'shareImageUrl'
  | 'shareImageAlt'
>

export type Attrs = Record<string, string>
export interface ComponentUpdate extends Partial<ComponentNode> {
  /** Place the supplied style declarations last in each edited breakpoint's CSS cascade. */
  appendStyleDeclarations?: boolean
  /** Remove these HTML attributes after merging attributes, ignoring ASCII case. */
  removeAttributes?: readonly string[]
}
export type Style = Record<string, string>
export type ResponsiveDevice = 'desktop' | 'tablet' | 'mobile'
export type ResponsiveBreakpoint = Exclude<ResponsiveDevice, 'desktop'>
export type ResponsiveStyles = Partial<Record<ResponsiveBreakpoint, Style>>
