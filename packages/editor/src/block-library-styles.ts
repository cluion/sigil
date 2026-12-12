/** Standalone SDK hosts may not load the Studio stylesheet. */
export const blockLibraryStyles = `
.sigil-sdk-blocks.sigil-blocks-panel {
  --library-width:clamp(185px,19%,260px);
  --library-paper:var(--sigil-color-surface,#fff);--library-card:var(--sigil-color-surface-2,#f6f8fb);
  --library-text:var(--sigil-color-text,#172033);--library-muted:var(--sigil-color-muted,#475569);
  --library-line:var(--sigil-color-border,#cbd5e1);--library-accent:var(--sigil-color-accent,#4338ca);
  --library-active:var(--sigil-color-accent-soft,#eef2ff);
  container:sigil-block-library / inline-size;box-sizing:border-box;min-width:0;min-height:0;padding:8px;
  border-inline-end:1px solid var(--library-line);background:var(--library-paper);color:var(--library-text);
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);color-scheme:light;
}
.sigil-sdk-blocks.sigil-blocks-panel:not([hidden]) {display:flex;flex-direction:column;}
.sigil-sdk-blocks > :not(.sigil-blocks-list) {flex:none;}
.sigil-sdk-blocks > .sigil-blocks-list {flex:1 1 auto;min-height:64px;overflow-y:auto;overscroll-behavior:contain;}
.sigil-sdk.sigil-theme-dark .sigil-sdk-blocks.sigil-blocks-panel {
  --library-paper:var(--sigil-color-surface,#1e293b);--library-card:var(--sigil-color-surface-2,#283548);
  --library-text:var(--sigil-color-text,#f1f5f9);--library-muted:var(--sigil-color-muted,#cbd5e1);
  --library-line:var(--sigil-color-border,#516178);--library-accent:var(--sigil-color-accent,#b3baff);
  --library-active:var(--sigil-color-accent-soft,#343d61);color-scheme:dark;
}
.sigil-sdk-blocks :is(button,input[type=search],select) {
  box-sizing:border-box;max-width:100%;min-height:44px;border:1px solid var(--library-line);
  border-radius:5px;color:var(--library-text);background:var(--library-paper);font:inherit;
}
.sigil-sdk-blocks button {min-width:44px;cursor:pointer;overflow-wrap:anywhere;}
.sigil-sdk-blocks button:disabled {cursor:default;}
.sigil-sdk-blocks button:enabled:hover {background:var(--library-active);}
.sigil-sdk-blocks :is(button,select,input):focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--library-accent));outline-offset:-2px;
}
.sigil-sdk-block-library-header {
  display:grid;grid-template-columns:repeat(auto-fit,minmax(min(134px,100%),1fr));column-gap:4px;
}
.sigil-sdk-block-library-header > button:not([hidden]) {margin-block-end:6px;}
.sigil-sdk-block-library-toggle:not([hidden]) {
  color:var(--library-accent);
}
.sigil-sdk-blocks:has(.sigil-blocks-placement):not(:has(.sigil-blocks-list:is([data-gallery],[data-illustrated])))
  .sigil-sdk-block-library-toggle:not([hidden]) {display:none;}
.sigil-sdk-blocks .sigil-blocks-placement-repeat:not([hidden]) {
  display:flex;grid-column:1/-1;grid-row:3;align-items:center;gap:8px;min-height:44px;cursor:pointer;
}
.sigil-sdk-blocks .sigil-blocks-placement-repeat input {margin:0;accent-color:var(--library-accent);}
.sigil-sdk-blocks .sigil-blocks-placement-image {grid-column:1/-1;justify-self:start;}
.sigil-sdk-panels[data-compact][data-block-library-expanded] > .sigil-sdk-blocks {
  grid-column:1/-1;grid-row:2;scroll-padding-block-start:52px;
}
.sigil-sdk-panels[data-compact][data-block-library-expanded] > .sigil-sdk-settings {display:none;}
.sigil-sdk-panels[data-block-library-expanded] .sigil-sdk-block-library-header {
  position:sticky;inset-block-start:0;z-index:1;background:var(--library-paper);
}
.sigil-sdk-panels[data-compact][data-block-library-expanded]:has(
  > .sigil-sdk-blocks:not([hidden]) .sigil-blocks-list:is([data-gallery],[data-illustrated])
) {
  > .sigil-sdk-blocks {position:absolute;inset:0;grid-area:auto;z-index:7;}
  > :is(.sigil-sdk-canvas-column,.sigil-sdk-compact-divider) {visibility:hidden;}
}
.sigil-sdk-blocks .sigil-blocks-filter-row {display:flex;flex-wrap:wrap;align-items:center;gap:4px;}
.sigil-sdk-blocks .sigil-blocks-filter-row button {padding:4px 7px;font-size:13px;}
.sigil-sdk-blocks .sigil-blocks-pin-filter {display:inline-flex;align-items:center;justify-content:center;gap:4px;}
.sigil-sdk-blocks .sigil-blocks-filter-row button[aria-pressed=true] {
  border-color:var(--library-accent);background:var(--library-active);color:var(--library-accent);font-weight:600;
}
.sigil-sdk-blocks .sigil-blocks-pin-count {font-variant-numeric:tabular-nums;}
.sigil-sdk-blocks .sigil-blocks-results {color:var(--library-muted);font-size:12px;}
.sigil-sdk-blocks input[type=search] {width:100%;margin-block:6px;padding-inline:8px;font-size:16px;}
.sigil-sdk-blocks input[type=search]::placeholder {color:var(--library-muted);opacity:1;}
.sigil-sdk-blocks .sigil-block-search-help {color:var(--library-muted);font-size:12px;}
.sigil-sdk-blocks .sigil-blocks-category {margin-block:10px 4px;font-size:12px;font-weight:600;color:var(--library-muted);}
.sigil-sdk-blocks .sigil-block-row {
  display:grid;grid-auto-flow:column;grid-template-columns:minmax(0,1fr);grid-auto-columns:44px;
  min-width:0;background:var(--library-card);border:1px solid var(--library-line);border-radius:6px;margin-block-end:4px;
}
.sigil-sdk-blocks .sigil-block-row button {border-color:transparent;background:transparent;}
.sigil-sdk-blocks .sigil-block-row button:hover {background:var(--library-active);}
.sigil-sdk-blocks .sigil-block-item {
  display:flex;align-items:center;gap:4px;min-width:0;text-align:start;padding:4px 6px;
}
.sigil-sdk-blocks .sigil-block-recent-copy {display:grid;min-width:0;gap:2px;}
.sigil-sdk-blocks .sigil-block-recent-category {color:var(--library-muted);font-size:12px;}
.sigil-sdk-blocks :is(.sigil-block-preview,.sigil-block-pin,.sigil-block-actions-trigger) {
  display:grid;place-items:center;padding:0;color:var(--library-muted);
}
.sigil-sdk-blocks .sigil-block-pin[aria-pressed=true] {color:var(--library-accent);}
@container sigil-block-library (max-width:194px) {
  .sigil-sdk-blocks .sigil-block-row {
    grid-auto-flow:row;grid-template-columns:repeat(auto-fit,minmax(min(44px,100%),1fr));
  }
  .sigil-sdk-blocks .sigil-block-item {grid-column:1/-1;}
}
`
