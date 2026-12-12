import {
  createId,
  isPageDirection,
  isPageLanguageTag,
  isPageMetadataText,
  PAGE_METADATA_LIMITS,
  readPageMetadataUrl,
  type AssetItem,
  type AssetStore,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type PageMetadataPatch,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { openMediaPicker } from './media-picker.js'
import { createPageIconField } from './page-icon-field.js'
import { collectPageImages } from './page-images.js'
import { applyPageReading } from './page-reading.js'

export interface PageMetadataDialogOptions {
  mount: HTMLElement
  engine: Engine
  i18n?: I18n
  trigger?: HTMLElement
  fallbackTitle?: string
  assets?: Pick<AssetStore, 'list'>
  richText?: Pick<RichTextResolver, 'supports'>
  section?: 'reading'
  onClose?(reason: 'done' | 'dismiss', applied: boolean): void
}

const copy = {
  title: ['頁面標題與摘要', 'Page title and description'],
  readingTitle: ['頁面語言與閱讀方向', 'Page language and reading direction'],
  readingHelp: [
    '套用到畫布、裝置比較和下載的完整 HTML。',
    'Applies to the canvas, device comparison, and standalone HTML.',
  ],
  language: ['內容語言', 'Content language'],
  languageHint: [
    '輸入語言標籤，例如 zh-Hant、en 或 ar。留空代表未指定。',
    'Enter a language tag such as zh-Hant, en, or ar, or leave it blank.',
  ],
  languageInvalid: [
    '請輸入有效的語言標籤，最多 255 個字元。',
    'Enter a well-formed language tag of up to 255 characters.',
  ],
  direction: ['閱讀方向', 'Reading direction'],
  defaultDirection: ['預設', 'Default'],
  leftToRight: ['由左至右', 'Left to right'],
  rightToLeft: ['由右至左', 'Right to left'],
  readingPreview: ['閱讀方向預覽', 'Reading direction preview'],
  help: [
    '這些欄位會隨頁面儲存，並寫入完整 HTML 的頁首。',
    'These details are saved with the page and included in the head of the standalone HTML.',
  ],
  seoTitle: ['分頁標題', 'Browser tab title'],
  description: ['頁面摘要', 'Page description'],
  icon: ['分頁圖示', 'Browser tab icon'],
  iconChoose: ['選擇 PNG', 'Choose PNG'],
  iconHint: [
    'PNG，最多 1 MB，最長邊 1024 px。',
    'PNG, up to 1 MB and 1024 px on the longest side.',
  ],
  iconReading: ['正在處理分頁圖示…', 'Preparing the tab icon…'],
  iconInvalid: [
    '無法讀取這張 PNG。請改選圖片或取消這次選擇。',
    'Could not read this PNG. Choose another file or cancel this selection.',
  ],
  iconClear: ['移除圖示', 'Remove icon'],
  iconCancel: ['取消這次選擇', 'Cancel image selection'],
  fallback: ['預設分頁標題', 'Default page title'],
  preview: ['標題與摘要預覽', 'Title and description preview'],
  empty: ['未設定頁面摘要', 'No page description'],
  sharing: ['網址與分享卡片', 'URL and share card'],
  canonicalUrl: ['正式頁面網址', 'Canonical URL'],
  shareImageUrl: ['分享圖片網址', 'Share image URL'],
  shareImageAlt: ['分享圖片描述', 'Share image description'],
  canonicalHint: ['使用發布後的完整網址。', 'Use the full URL of the published page.'],
  imageHint: ['使用可公開讀取的圖片網址。', 'Use a publicly accessible image URL.'],
  chooseShareImage: ['挑選分享圖片', 'Choose share image'],
  shareFieldsNeeded: [
    '填入正式頁面網址及分享圖片網址後，匯出會加入分享卡片標記。',
    'Add both the canonical URL and an image URL to include share card metadata.',
  ],
  sharePreview: ['分享卡片預覽', 'Share card preview'],
  loadShareImage: ['查看分享圖片', 'Preview share image'],
  loadingShareImage: ['正在載入分享圖片…', 'Loading share image…'],
  shareImageError: ['未能載入圖片，請核對圖片網址。', 'Could not load the image. Check its URL.'],
  shareImageView: ['圖片檢視', 'Image view'],
  shareWide: ['寬版裁切', 'Landscape crop'],
  shareSquare: ['方形裁切', 'Square crop'],
  shareOriginal: ['完整圖片', 'Full image'],
  shareImageDimensions: ['原圖 {width} × {height} px', 'Original {width} × {height} px'],
  urlInvalid: [
    '請輸入不含錨點的完整 HTTP 或 HTTPS 網址。',
    'Enter a complete HTTP or HTTPS URL without a fragment.',
  ],
  count: ['{count} / {limit} 字元', '{count} of {limit} characters'],
  invalid: [
    '請縮短文字或移除不支援的控制字元。',
    'Shorten the text or remove unsupported control characters.',
  ],
  stale: [
    '其他操作已修改頁面資料。請關閉後重新開啟。',
    'The page details changed. Close and reopen this dialog.',
  ],
  failed: ['未能套用。請關閉後重新檢查。', 'Unable to apply. Close this dialog and try again.'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用', 'Apply'],
} as const

const styles = `
.sigil-page-metadata-dialog {
  color-scheme:light; box-sizing:border-box; width:min(32rem,calc(100% - 24px));
  max-height:calc(100dvh - 24px); padding:0; color:var(--sigil-color-text,#172033);
  background:var(--sigil-color-surface,#fff); border:1px solid var(--sigil-color-border,#cbd5e1);
  border-radius:12px; font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
  box-shadow:0 16px 56px #0f172a35; overflow:hidden;
}
.sigil-theme-dark .sigil-page-metadata-dialog {
  color-scheme:dark; color:var(--sigil-color-text,#f1f5f9); background:var(--sigil-color-surface,#1e293b);
}
.sigil-page-metadata-dialog::backdrop { background:#0f172a70; }
.sigil-page-metadata-dialog form { display:flex; flex-direction:column; max-height:calc(100dvh - 26px); }
.sigil-page-metadata-dialog :is(header,footer) { padding:12px 16px; flex:none; }
.sigil-page-metadata-dialog header { border-bottom:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-page-metadata-dialog :is(h2,h3,p) { margin:0; overflow-wrap:anywhere; }
.sigil-page-metadata-dialog h2 { font-size:1.125rem; }
.sigil-page-metadata-dialog h3 { font-size:.85rem; margin-bottom:4px; }
.sigil-page-metadata-body { overflow:auto; overscroll-behavior:contain; padding:14px 16px; display:grid; gap:12px; }
.sigil-page-metadata-field { min-width:0; display:grid; gap:4px; }
.sigil-page-metadata-field label { font-weight:600; }
.sigil-page-metadata-field small { color:var(--sigil-color-muted,#475569); justify-self:end; }
.sigil-page-metadata-field:has(input[list]) small { justify-self:start; }
.sigil-page-metadata-field:has(.sigil-page-icon-file) small { justify-self:start; }
.sigil-page-icon-caption { font-weight:600; }
.sigil-page-icon-actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.sigil-page-metadata-dialog .sigil-page-icon-file { position:absolute; inline-size:1px; block-size:1px; min-height:0; padding:0; border:0; clip-path:inset(50%); }
.sigil-page-icon-actions label { display:flex; align-items:center; min-height:36px; box-sizing:border-box; padding:5px 8px;
  border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px; cursor:pointer; font-weight:inherit; }
.sigil-page-icon-file:focus-visible + label { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
.sigil-page-icon-file[aria-invalid=true] + label { border-color:var(--sigil-color-danger,#b91c1c); }
.sigil-page-icon-preview { inline-size:24px; block-size:24px; flex:none; }
.sigil-page-icon-preview[hidden],.sigil-page-icon-clear[hidden] { display:none; }
.sigil-page-tab-preview { display:flex; align-items:center; gap:8px; margin-block-end:4px; }
.sigil-page-metadata-dialog :is(input,select,textarea,button) {
  min-width:0; box-sizing:border-box; min-height:36px; padding:5px 8px; font:inherit; color:inherit;
  background:transparent; border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
}
.sigil-page-metadata-dialog textarea { min-height:64px; resize:vertical; }
.sigil-page-metadata-dialog :is(input,select,textarea,button):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px;
}
.sigil-page-metadata-dialog [aria-invalid=true] { border-color:var(--sigil-color-danger,#b91c1c); }
.sigil-page-metadata-preview {
  padding:9px 10px; border-radius:6px; background:var(--sigil-color-surface-sunken,#f1f5f9);
}
.sigil-theme-dark .sigil-page-metadata-preview { background:var(--sigil-color-surface-sunken,#0f172a); }
.sigil-page-metadata-preview p + p { margin-top:4px; }
.sigil-page-metadata-preview [data-page-metadata-title] { font-size:1.05em; font-weight:650; }
.sigil-page-metadata-preview [data-page-metadata-description] { white-space:pre-line; }
.sigil-page-metadata-preview [data-page-reading-example] {
  text-align:start; border-inline-start:3px solid var(--sigil-color-accent,#4338ca);
  padding-inline-start:10px; padding-block:6px; font-size:1.05em; font-weight:650;
}
.sigil-page-metadata-preview [data-empty] { color:var(--sigil-color-muted,#475569); }
.sigil-page-sharing { border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:6px; }
.sigil-page-sharing > summary { padding:10px; cursor:pointer; font-weight:600; }
.sigil-page-sharing > summary:focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:-2px; }
.sigil-page-sharing-fields { display:grid; gap:10px; padding:2px 10px 10px; }
.sigil-page-sharing-fields small { justify-self:start; }
.sigil-page-sharing .sigil-page-share-image {
  display:block; inline-size:min(100%,26.74rem); max-block-size:14rem; margin:6px auto;
  aspect-ratio:1.91; object-fit:cover; border-radius:4px;
}
.sigil-page-share-image[data-view='square'] { inline-size:min(100%,14rem); aspect-ratio:1; }
.sigil-page-share-image[data-view='original'] { inline-size:100%; aspect-ratio:auto; object-fit:contain; }
.sigil-page-sharing img[hidden] { display:none; }
.sigil-page-share-view:not([hidden]) { display:grid; gap:4px; margin-block:6px; }
.sigil-page-share-view label { display:grid; gap:4px; font-weight:600; }
.sigil-page-share-view small { color:var(--sigil-color-muted,#475569); }
.sigil-page-sharing [data-share-url] { direction:ltr; display:block; overflow-wrap:anywhere; }
.sigil-page-sharing .sigil-page-metadata-preview button { margin-block-start:6px; }
.sigil-page-share-picker { justify-self:start; }
.sigil-page-metadata-dialog footer {
  display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px;
  border-top:1px solid var(--sigil-color-border,#cbd5e1);
}
.sigil-page-metadata-dialog button[type=submit]:not(:disabled) {
  background:var(--sigil-color-accent,#4338ca); border-color:transparent; color:var(--sigil-color-on-accent,#fff);
}
.sigil-theme-dark .sigil-page-metadata-dialog button[type=submit]:not(:disabled) {
  background:var(--sigil-color-accent,#a5b4fc); color:var(--sigil-color-on-accent,#111827);
}
.sigil-page-metadata-dialog button:disabled { opacity:.55; }
@media (pointer:coarse),(max-width:480px) {
  .sigil-page-metadata-dialog :is(input,select,textarea,button),.sigil-page-icon-actions label { min-height:44px; }
}
`

export function openPageMetadataDialog(options: PageMetadataDialogOptions): { close(): void } {
  const { mount, engine, i18n } = options
  const doc = mount.ownerDocument
  const reading = options.section === 'reading'
  const snapshot = engine.toJSON()
  const expected = snapshot.meta
  const fallback = options.fallbackTitle || expected?.title?.trim() || snapshot.root.name?.trim()
  const id = 'sigil-page-metadata-' + createId()
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-page-metadata-dialog'
  dialog.setAttribute('aria-labelledby', id)
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = id
  header.append(title)
  const body = doc.createElement('div')
  body.className = 'sigil-page-metadata-body'
  const help = doc.createElement('p')
  help.id = id + '-help'
  dialog.setAttribute('aria-describedby', help.id)
  body.append(help)
  function field<
    K extends keyof PageMetadataPatch,
    T extends HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  >(key: K, input: T, container = body) {
    input.id = id + '-' + key
    input.value = expected?.[key] ?? ''
    const wrap = doc.createElement('div')
    wrap.className = 'sigil-page-metadata-field'
    const label = doc.createElement('label')
    label.htmlFor = input.id
    const detail = doc.createElement('small')
    detail.id = input.id + '-detail'
    input.setAttribute('aria-describedby', detail.id)
    wrap.append(label, input, detail)
    container.append(wrap)
    return { key, input, label, detail, wrap }
  }
  const preview = doc.createElement('section')
  preview.className = 'sigil-page-metadata-preview'
  const previewTitle = doc.createElement('h3')
  previewTitle.id = id + '-preview'
  preview.setAttribute('aria-labelledby', previewTitle.id)
  preview.append(previewTitle)

  function sharingFields() {
    const details = doc.createElement('details')
    details.className = 'sigil-page-sharing'
    details.open = !!(expected?.canonicalUrl || expected?.shareImageUrl || expected?.shareImageAlt)
    const caption = doc.createElement('summary')
    const wrap = doc.createElement('div')
    wrap.className = 'sigil-page-sharing-fields'
    const canonical = field('canonicalUrl', doc.createElement('input'), wrap)
    const image = field('shareImageUrl', doc.createElement('input'), wrap)
    const alt = field('shareImageAlt', doc.createElement('input'), wrap)
    const urls = [canonical, image]
    const fields = [...urls, alt]
    for (const { input } of urls) {
      input.inputMode = 'url'
      input.dir = 'ltr'
      input.spellcheck = false
      input.autocomplete = 'off'
      input.autocapitalize = 'none'
    }
    canonical.input.placeholder = 'https://example.com/workshop'
    image.input.placeholder = 'https://example.com/cover.jpg'
    const browse = doc.createElement('button')
    browse.type = 'button'
    browse.className = 'sigil-page-share-picker'
    browse.setAttribute('aria-haspopup', 'dialog')
    image.wrap.append(browse)
    const assets = options.assets
    let closePicker: (() => void) | undefined

    function shareableImages<T extends AssetItem>(items: readonly T[]): T[] {
      const base = /^https?:\/\//i.test(doc.baseURI) ? doc.baseURI : undefined
      return items.flatMap((item) => {
        const src = item.url.trim()
        const resolved = base && /^\/(?!\/)[^\s\\<>"']*$/u.test(src) ? new URL(src, base).href : src
        const url = readPageMetadataUrl(resolved)
        return url ? [{ ...item, url }] : []
      })
    }
    const pageImages = shareableImages(collectPageImages(snapshot.root, options.richText))
    browse.hidden = !assets && pageImages.length === 0
    const note = doc.createElement('p')
    const sample = doc.createElement('section')
    sample.className = 'sigil-page-metadata-preview'
    const sampleTitle = doc.createElement('h3')
    sampleTitle.id = id + '-share-preview'
    sample.setAttribute('aria-labelledby', sampleTitle.id)
    const photo = doc.createElement('img')
    photo.className = 'sigil-page-share-image'
    photo.referrerPolicy = 'no-referrer'
    photo.hidden = true
    const view = doc.createElement('div')
    view.className = 'sigil-page-share-view'
    view.hidden = true
    const viewField = doc.createElement('label')
    const viewLabel = doc.createElement('span')
    const imageView = doc.createElement('select')
    const viewOptions = [
      ['wide', 'shareWide'],
      ['square', 'shareSquare'],
      ['original', 'shareOriginal'],
    ] as const
    const choices = viewOptions.map(([value, key]) => {
      const choice = doc.createElement('option')
      choice.value = value
      imageView.append(choice)
      return { choice, key }
    })
    const dimensions = doc.createElement('small')
    dimensions.id = id + '-share-image-dimensions'
    imageView.setAttribute('aria-describedby', dimensions.id)
    viewField.append(viewLabel, imageView)
    view.append(viewField, dimensions)
    imageView.addEventListener('change', () => {
      photo.dataset.view = imageView.value
      if (!photo.hidden) photo.scrollIntoView({ block: 'nearest' })
    })
    const cardTitle = doc.createElement('strong')
    const cardDescription = doc.createElement('p')
    const cardUrl = doc.createElement('bdi')
    cardUrl.dataset.shareUrl = ''
    const load = doc.createElement('button')
    load.type = 'button'
    const imageStatus = doc.createElement('p')
    imageStatus.setAttribute('aria-live', 'polite')
    sample.append(sampleTitle, view, photo, cardTitle, cardDescription, cardUrl, load, imageStatus)
    wrap.append(note, sample)
    details.append(caption, wrap)
    body.append(details)
    let requested: string | undefined
    let imageIssue: 'loadingShareImage' | 'shareImageError' | undefined
    function paintImage() {
      const visible = !photo.hidden
      const hasUrl = !!readPageMetadataUrl(image.input.value.trim())
      const restore = doc.activeElement === load && visible
      view.hidden = !visible
      dimensions.textContent = visible
        ? text('shareImageDimensions')
            .replace('{width}', String(photo.naturalWidth))
            .replace('{height}', String(photo.naturalHeight))
        : ''
      load.hidden = visible || !hasUrl
      load.setAttribute('aria-disabled', String(imageIssue === 'loadingShareImage'))
      imageStatus.textContent = imageIssue ? text(imageIssue) : ''
      imageStatus.hidden = !imageIssue
      if (restore) {
        imageView.focus({ preventScroll: true })
        photo.scrollIntoView({ block: 'nearest' })
      }
    }
    function requestImage() {
      const url = readPageMetadataUrl(image.input.value.trim())
      if (!url || (requested === url && imageIssue !== 'shareImageError')) return
      requested = url
      imageIssue = 'loadingShareImage'
      paintImage()
      photo.src = url
    }
    load.addEventListener('click', requestImage)
    browse.addEventListener('click', () => {
      if (closePicker || browse.hidden) return
      browse.focus({ preventScroll: true })
      closePicker = openMediaPicker({
        modalMount: mount,
        title: () => text('chooseShareImage'),
        i18n,
        assets: assets && { list: async () => shareableImages(await assets.list()) },
        pageImages: pageImages.length ? () => pageImages : undefined,
        currentUrl: readPageMetadataUrl(image.input.value.trim()),
        onPick(item) {
          image.input.value = item.url
          if (!alt.input.value.trim()) {
            const descriptions = new Set(
              pageImages.flatMap((entry) =>
                entry.url === item.url
                  ? (entry.locations ?? []).map((location) => location.alt).filter(Boolean)
                  : [],
              ),
            )
            const [description] = descriptions
            if (descriptions.size === 1 && isPageMetadataText('shareImageAlt', description))
              alt.input.value = description
          }
          paint()
          requestImage()
        },
        onClose() {
          closePicker = undefined
        },
      })
    })
    photo.addEventListener('load', () => {
      if (!requested || photo.src !== requested || !photo.naturalWidth) return
      photo.hidden = false
      imageIssue = undefined
      paintImage()
    })
    photo.addEventListener('error', () => {
      if (!requested || photo.src !== requested) return
      photo.hidden = true
      imageIssue = 'shareImageError'
      photo.removeAttribute('src')
      paintImage()
    })
    return {
      controls: fields.map(({ input }) => input),
      destroy() {
        closePicker?.()
        requested = undefined
        photo.removeAttribute('src')
      },
      translate() {
        caption.textContent = text('sharing')
        canonical.detail.textContent = text('canonicalHint')
        image.detail.textContent = text('imageHint')
        for (const field of fields) field.label.textContent = text(field.key)
        note.textContent = text('shareFieldsNeeded')
        sampleTitle.textContent = text('sharePreview')
        load.textContent = text('loadShareImage')
        browse.textContent = text('chooseShareImage')
        viewLabel.textContent = text('shareImageView')
        for (const { choice, key } of choices) choice.textContent = text(key)
      },
      draft(): PageMetadataPatch {
        const patch: PageMetadataPatch = {}
        for (const { key, input } of fields) {
          if (input.value.trim() !== (expected?.[key] ?? '')) patch[key] = input.value
        }
        return patch
      },
      paint(title: string, description: string): keyof typeof copy | undefined {
        let valid = true
        for (const { input } of urls) {
          const url = input.value.trim()
          const supported = !url || !!readPageMetadataUrl(url)
          input.setAttribute('aria-invalid', String(!supported))
          valid &&= supported
        }
        const publicUrl = readPageMetadataUrl(canonical.input.value.trim())
        const imageUrl = readPageMetadataUrl(image.input.value.trim())
        const altValid = isPageMetadataText('shareImageAlt', alt.input.value)
        alt.input.setAttribute('aria-invalid', String(!altValid))
        alt.detail.textContent = text('count')
          .replace('{count}', String([...alt.input.value].length))
          .replace('{limit}', String(PAGE_METADATA_LIMITS.shareImageAlt))
        note.hidden = !!publicUrl && !!imageUrl
        cardTitle.textContent = title
        cardDescription.textContent = description
        cardDescription.hidden = !description
        cardUrl.textContent = publicUrl ?? ''
        cardUrl.hidden = !publicUrl
        if (requested !== imageUrl) {
          requested = undefined
          imageIssue = undefined
          photo.hidden = true
          photo.removeAttribute('src')
        }
        photo.alt = alt.input.value.trim()
        paintImage()
        if (!valid) return 'urlInvalid'
        if (!altValid) return 'invalid'
      },
    }
  }

  function titleFields() {
    const name = field('seoTitle', doc.createElement('input'))
    const description = field('description', doc.createElement('textarea'))
    description.input.rows = 3
    const icon = createPageIconField(doc, id + '-icon', expected?.icon, paint)
    body.append(icon.el)
    const fields = [name, description]
    const tabTitle = doc.createElement('p')
    tabTitle.dataset.pageMetadataTitle = ''
    tabTitle.dir = 'auto'
    const summary = doc.createElement('p')
    summary.dataset.pageMetadataDescription = ''
    summary.dir = 'auto'
    const tab = doc.createElement('div')
    tab.className = 'sigil-page-tab-preview'
    tab.append(icon.preview, tabTitle)
    preview.append(tab, summary)
    const share = sharingFields()
    return {
      first: name.input,
      destroy() {
        icon.destroy()
        share.destroy()
      },
      controls: [...fields.map(({ input }) => input), ...share.controls],
      translate() {
        name.input.placeholder = fallback || text('fallback')
        for (const control of fields) control.label.textContent = text(control.key)
        share.translate()
      },
      draft(): PageMetadataPatch {
        const patch: PageMetadataPatch = {}
        for (const { key, input } of fields)
          if (input.value.trim() !== (expected?.[key]?.trim() ?? '')) patch[key] = input.value
        if (icon.value !== expected?.icon) patch.icon = icon.value
        return { ...patch, ...share.draft() }
      },
      paint(): keyof typeof copy | undefined {
        let valid = true
        for (const { key, input, detail } of fields) {
          const allowed = isPageMetadataText(key, input.value)
          valid &&= allowed
          input.setAttribute('aria-invalid', String(!allowed))
          detail.textContent = text('count')
            .replace('{count}', String([...input.value].length))
            .replace('{limit}', String(PAGE_METADATA_LIMITS[key]))
        }
        tabTitle.textContent = name.input.value.trim() || fallback || text('fallback')
        summary.textContent = description.input.value.trim() || text('empty')
        summary.toggleAttribute('data-empty', !description.input.value.trim())
        icon.translate(text)
        const sharingIssue = share.paint(tabTitle.textContent, description.input.value.trim())
        return icon.issue ?? sharingIssue ?? (valid ? undefined : 'invalid')
      },
    }
  }

  function readingFields() {
    const language = field('language', doc.createElement('input'))
    language.input.dir = 'ltr'
    language.input.spellcheck = false
    language.input.autocapitalize = 'none'
    language.input.autocomplete = 'off'
    language.input.placeholder = 'zh-Hant'
    const suggestions = doc.createElement('datalist')
    suggestions.id = language.input.id + '-suggestions'
    for (const [tag, label] of [
      ['zh-Hant', '繁體中文'],
      ['zh-Hans', '简体中文'],
      ['en', 'English'],
      ['ja', '日本語'],
      ['ko', '한국어'],
      ['es', 'Español'],
      ['fr', 'Français'],
      ['ar', 'العربية'],
      ['he', 'עברית'],
    ] as const) {
      const option = doc.createElement('option')
      option.value = tag
      option.label = label
      suggestions.append(option)
    }
    language.input.setAttribute('list', suggestions.id)
    body.append(suggestions)
    const direction = field('direction', doc.createElement('select'))
    direction.detail.hidden = true
    direction.input.removeAttribute('aria-describedby')
    const directions = [
      ['', 'defaultDirection'],
      ['ltr', 'leftToRight'],
      ['rtl', 'rightToLeft'],
    ] as const
    const choices = directions.map(([value]) => {
      const option = doc.createElement('option')
      option.value = value
      return option
    })
    direction.input.append(...choices)
    direction.input.value = expected?.direction ?? ''
    const sample = doc.createElement('p')
    sample.dataset.pageReadingExample = ''
    preview.append(sample)
    return {
      first: language.input,
      destroy() {},
      controls: [language.input, direction.input],
      translate() {
        language.label.textContent = text('language')
        language.detail.textContent = text('languageHint')
        direction.label.textContent = text('direction')
        directions.forEach(([, key], index) => {
          choices[index]!.textContent = text(key)
        })
      },
      draft(): PageMetadataPatch {
        const patch: PageMetadataPatch = {}
        const tag = language.input.value.trim()
        if (tag !== (expected?.language ?? '')) patch.language = tag
        const dir = direction.input.value
        if (dir !== (expected?.direction ?? ''))
          patch.direction = isPageDirection(dir) ? dir : undefined
        return patch
      },
      paint(): keyof typeof copy | undefined {
        const tag = language.input.value.trim()
        const valid = !tag || isPageLanguageTag(tag)
        language.input.setAttribute('aria-invalid', String(!valid))
        sample.textContent = expected?.seoTitle || fallback || text('fallback')
        applyPageReading(sample, { language: tag, direction: direction.input.value })
        return valid ? undefined : 'languageInvalid'
      },
    }
  }
  const content = reading ? readingFields() : titleFields()
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  body.append(preview, status)
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  footer.append(cancel, apply)
  form.append(header, body, footer)
  dialog.append(style, form)

  let closed = false
  let applying = false
  let blocked: 'stale' | 'failed' | undefined
  function text(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const [zh, en] = copy[key]
    return uiText(i18n, 'page_metadata.' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  function paint() {
    const validation = content.paint()
    const localIssue = validation === 'iconReading' || validation === 'iconInvalid'
    const message = blocked ? text(blocked) : validation && !localIssue ? text(validation) : ''
    if (status.textContent !== message) status.textContent = message
    status.hidden = !message
    apply.disabled =
      !!blocked ||
      !!validation ||
      !Object.keys(content.draft()).length ||
      !engine.updatePageMetadata
  }
  function translate() {
    title.textContent = text(reading ? 'readingTitle' : 'title')
    help.textContent = text(reading ? 'readingHelp' : 'help')
    previewTitle.textContent = text(reading ? 'readingPreview' : 'preview')
    content.translate()
    cancel.textContent = text('cancel')
    apply.textContent = text('apply')
    paint()
  }
  function checkCurrent() {
    if (engine.toJSON().meta === expected) return true
    blocked = 'stale'
    paint()
    return false
  }
  const unsubscribe = engine.subscribe(({ type }) => {
    if (type === 'metadata' && !applying) checkCurrent()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(reason: 'done' | 'dismiss', applied = false) {
    if (closed) return
    closed = true
    content.destroy()
    unsubscribe()
    stopLocale()
    dialog.close()
    dialog.remove()
    const trigger = options.trigger
    if (reason === 'done' && trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose?.(reason, applied)
  }
  for (const control of content.controls) {
    control.addEventListener(control.tagName === 'SELECT' ? 'change' : 'input', paint)
  }
  cancel.addEventListener('click', () => finish('done'))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish('done')
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled || applying || !checkCurrent()) return
    applying = true
    let result: boolean
    try {
      result = engine.updatePageMetadata?.(expected, content.draft()) === true
    } catch {
      blocked = 'failed'
      paint()
      return
    } finally {
      applying = false
    }
    if (result) finish('done', true)
    else {
      blocked = 'failed'
      paint()
    }
  })
  translate()
  mount.append(dialog)
  dialog.showModal()
  content.first.focus({ preventScroll: true })
  return { close: () => finish('dismiss') }
}
