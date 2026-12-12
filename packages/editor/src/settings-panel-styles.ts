/** Defaults for hosts that mount the editor without Studio's stylesheet. */
export const settingsPanelStyles = `
.sigil-sdk .sigil-sdk-settings {
  min-inline-size:0;min-block-size:0;
  background:var(--chrome-surface);color:var(--chrome-text);color-scheme:light;
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-sdk.sigil-theme-dark .sigil-sdk-settings {color-scheme:dark;}
.sigil-sdk-panels:not([data-compact]) > .sigil-sdk-settings {
  padding:8px;border-inline-start:1px solid var(--chrome-line);
}
.sigil-sdk-layer-head,.sigil-sdk-props-head {
  display:flex;flex:none;align-items:center;flex-wrap:wrap;gap:4px;
}
.sigil-sdk-layer-head > h4,.sigil-sdk-props-title {
  margin:0;color:var(--chrome-text);font-size:14px;font-weight:650;
}
.sigil-sdk-panels:not([data-compact]) .sigil-sdk-layer-head > h4 {
  flex-basis:100%;margin-block-end:2px;
}
.sigil-sdk-panels:not([data-compact]) .sigil-sdk-layer-head > button {
  flex:1 1 6rem;min-inline-size:0;
}
.sigil-sdk-panels:not([data-compact]) .sigil-sdk-props-head {
  border-block-start:1px solid var(--chrome-line);padding-block-start:8px;
}
.sigil-sdk-settings :where(.sigil-btn,.sigil-layer-views > button,.sigil-layer-reveal-back) {
  box-sizing:border-box;max-inline-size:100%;min-block-size:32px;padding:4px 8px;
  border:1px solid var(--chrome-line);border-radius:5px;
  background:var(--chrome-surface);color:var(--chrome-text);font:inherit;
  font-size:12px;line-height:1.35;white-space:normal;overflow-wrap:anywhere;
}
.sigil-sdk-settings :where(button):not(:disabled) {cursor:pointer;}
.sigil-sdk-settings :where(.sigil-btn,.sigil-layer-views > button,.sigil-layer-reveal-back):hover:not(:disabled) {
  background:var(--chrome-tint);
}
.sigil-sdk-settings :where(button):disabled {opacity:.62;}
.sigil-sdk-settings :where(.sigil-btn,.sigil-layer-views > button)[aria-pressed=true] {
  border-color:var(--chrome-accent);background:var(--chrome-tint);color:var(--chrome-accent);
}
.sigil-sdk-settings :where(button,input,select,textarea,summary,.sigil-layer-row,.sigil-sdk-props-title,.sigil-sdk-layer-head > h4):focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--chrome-accent));outline-offset:-2px;
}
.sigil-sdk-settings :where(input,textarea)::placeholder {
  color:var(--chrome-muted);opacity:1;
}
.sigil-sdk-settings .sigil-link-name-field > summary {padding:12px 4px;cursor:pointer;font-weight:600;}
.sigil-sdk-settings .sigil-link-name-field[open] > div {display:grid;gap:8px;padding-block-end:8px;}
.sigil-sdk-settings .sigil-link-name-field p {margin:0;color:var(--chrome-muted);font-size:12px;overflow-wrap:anywhere;}
.sigil-sdk-layers {
  height:200px;min-inline-size:0;border:1px solid var(--chrome-line);border-radius:6px;
  background:var(--chrome-surface);overscroll-behavior:contain;
  --sigil-layer-selection-bg:var(--chrome-tint);
  --sigil-layer-selection-fg:var(--chrome-accent);
}
.sigil-sdk-panels:not([data-compact]) > .sigil-sdk-settings > .sigil-sdk-layers {
  box-sizing:border-box;flex:0 0 clamp(8rem,34%,17rem);
}
.sigil-sdk-panels:not([data-compact]) > .sigil-sdk-settings > .sigil-sdk-layers:has(.sigil-layer-tree-view:not([hidden]) .sigil-layer-search) {
  flex-basis:clamp(10rem,45%,22.5rem);
}
.sigil-sdk-panels:not([data-compact]) > .sigil-sdk-settings > .sigil-sdk-layers:has(.sigil-layer-tree-view:not([hidden]) .sigil-layer-search-results:not([hidden]) [data-layer-result]) {
  flex-basis:auto;block-size:auto;max-block-size:clamp(10rem,82%,42rem);
}
.sigil-sdk-settings .sigil-layer-views {display:flex;flex-wrap:wrap;gap:4px;padding:6px;}
.sigil-sdk-panels:not([data-compact]) .sigil-layer-views {
  display:grid;grid-template-columns:1fr 1.45fr 1fr;
  gap:0;padding:0;border-block-end:1px solid var(--chrome-line);
}
.sigil-sdk-panels:not([data-compact]) .sigil-layer-views > :is([data-layer-view],.sigil-layer-rename-picker) {
  min-inline-size:0;padding-inline:4px;border:0;border-radius:0;text-wrap:balance;
}
.sigil-sdk-panels:not([data-compact]) .sigil-layer-views > [aria-pressed=true] {
  box-shadow:inset 0 -2px currentColor;
}
.sigil-sdk-panels:not([data-compact]) .sigil-layer-search-disclosure {
  min-block-size:var(--layer-search-control-size);
}
.sigil-sdk-settings .sigil-layer-row {
  min-block-size:32px;min-inline-size:0;gap:4px;padding-inline-end:4px;
}
.sigil-sdk-settings .sigil-layer-row:hover:not([aria-selected=true]) {background:var(--chrome-tint);}
.sigil-sdk-settings .sigil-layer-row .sigil-layer-leaf {flex:0 0 24px;}
.sigil-sdk-settings .sigil-layer-label {
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.sigil-sdk-settings .sigil-layer-row:is([aria-selected=true],:focus-within):not([data-layer-revealed]) .sigil-layer-label {
  display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;white-space:normal;overflow-wrap:anywhere;
}
.sigil-sdk-settings .sigil-layer-row .sigil-layer-actions {display:flex;flex:none;gap:2px;}
.sigil-sdk-settings .sigil-layer-row [data-layer-action] {
  box-sizing:border-box;min-block-size:26px;padding:2px 4px;border:1px solid transparent;border-radius:4px;
  background:transparent;color:inherit;font:500 11px/1.3 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-sdk-settings .sigil-layer-row [data-layer-action=toggle] {
  flex:0 0 24px;font-size:14px;
}
.sigil-sdk-settings .sigil-layer-row :is([data-layer-action=visibility],[data-layer-action=lock]) {
  inline-size:28px;padding:0;font-size:0;
}
.sigil-sdk-settings .sigil-layer-row [data-layer-action]:hover:not(:disabled) {
  border-color:var(--chrome-line);background:var(--chrome-surface);
}
.sigil-sdk-settings .sigil-layer-row [data-layer-action][aria-pressed=true] {
  border-color:var(--chrome-accent);background:var(--chrome-tint);color:var(--chrome-accent);
}
.sigil-sdk-settings .sigil-layer-row--hidden .sigil-layer-label {text-decoration:line-through;}
.sigil-sdk-settings .sigil-layer-device-summary {
  display:block;overflow:hidden;text-overflow:ellipsis;font-size:11px;color:var(--chrome-muted);
}
.sigil-sdk-panels:not([data-compact]) > .sigil-sdk-settings > .sigil-sdk-props {
  flex:1 1 0;min-block-size:7rem;overflow-y:auto;overscroll-behavior:contain;
  padding:2px 2px 8px;scroll-padding-block:6px;
}
.sigil-sdk-props {min-inline-size:0;}
.sigil-sdk-props > :where(h3,.sigil-props-style-heading) {margin:0 0 8px;font-size:15px;}
.sigil-sdk-props > .sigil-props-style-heading {
  margin-block-start:12px;padding-block-start:8px;border-block-start:1px solid var(--chrome-line);
}
.sigil-sdk-props > :where(p,.sigil-responsive-style-context) {
  margin:0 0 8px;color:var(--chrome-muted);overflow-wrap:anywhere;
}
.sigil-sdk-props > br {display:none;}
.sigil-sdk-props > :is(label,.sigil-text-format):not([hidden]) {
  display:grid;gap:4px;min-inline-size:0;margin-block-end:8px;
}
.sigil-sdk-props .sigil-typography-fields {display:grid;min-inline-size:0;margin-block:8px;}
.sigil-sdk-props .sigil-typography-fields > .sigil-field {
  display:grid;gap:4px;min-inline-size:0;margin-block-end:8px;
}
.sigil-sdk-props .sigil-typography-fields .sigil-input {inline-size:100%;}
.sigil-sdk-props .sigil-typography-fields .sigil-style-control-row {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px;
}
.sigil-sdk-props .sigil-typography-fields .sigil-style-control-row > .sigil-input {grid-column:1/-1;}
.sigil-sdk-props .sigil-typography-fields .sigil-style-source {color:var(--chrome-muted);overflow-wrap:anywhere;}
.sigil-sdk-props .sigil-typography-fields .sigil-typography-error {margin:0;overflow-wrap:anywhere;}
.sigil-sdk-props :where(
  .sigil-input:not([type=checkbox],[type=radio],[type=range],[type=color]),
  .sigil-text-format > select
),
.sigil-sdk-props > label > :where(input:not([type=checkbox],[type=radio],[type=range],[type=color])) {
  box-sizing:border-box;min-inline-size:0;max-inline-size:100%;min-block-size:32px;
  border:1px solid var(--chrome-line);border-radius:5px;background:var(--chrome-surface);
  color:var(--chrome-text);font:inherit;padding:4px 6px;
}
.sigil-sdk-props > label > :where(input:not([type=checkbox],[type=radio],[type=range],[type=color])),
.sigil-sdk-props > .sigil-text-format > select {inline-size:100%;}
.sigil-sdk-props textarea.sigil-text-content {inline-size:100%;resize:vertical;}
.sigil-sdk-settings :where(input[type=checkbox],input[type=radio],input[type=range]) {
  accent-color:var(--chrome-accent);
}
@media (pointer:coarse) {
  .sigil-sdk-settings :where(.sigil-btn,.sigil-layer-views > button,.sigil-layer-reveal-back) {
    min-block-size:44px;
  }
  .sigil-sdk-settings .sigil-layer-row :is([data-layer-action=visibility],[data-layer-action=lock]) {
    min-inline-size:44px;min-block-size:44px;
  }
}
`
