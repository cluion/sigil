/** Base layout for hosts that mount the picker without the app stylesheet. */
export const mediaPickerStyles = `
:where(.sigil-media-backdrop) {
  --media-paper:var(--sigil-color-surface,#fff);--media-fill:var(--sigil-color-surface-2,#f1f5f9);
  --media-ink:var(--sigil-color-text,#172033);--media-muted:var(--sigil-color-muted,#475569);
  --media-edge:var(--sigil-color-border-strong,#94a3b8);--media-accent:var(--sigil-color-accent,#4f46e5);
  position:fixed;inset:0;z-index:1000;display:grid;place-items:center;background:#0f172a70;
  color:var(--media-ink);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
:where(.sigil-media-backdrop.sigil-theme-dark) {
  color-scheme:dark;--media-paper:var(--sigil-color-surface,#1e293b);--media-fill:var(--sigil-color-surface-2,#27364a);
  --media-ink:var(--sigil-color-text,#f1f5f9);--media-muted:var(--sigil-color-muted,#cbd5e1);
  --media-edge:var(--sigil-color-border-strong,#64748b);--media-accent:var(--sigil-color-accent,#a5b4fc);
}
.sigil-media-modal {
  inline-size:100%;block-size:100%;max-inline-size:none;max-block-size:none;
  margin:0;padding:0;border:0;overflow:visible;
}
.sigil-media-modal::backdrop {background:transparent;}
:where(.sigil-media-backdrop *, .sigil-media-backdrop) {box-sizing:border-box;}
:where(.sigil-media-panel) {
  inline-size:min(39rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);overflow:auto;
  display:flex;flex-direction:column;gap:10px;padding:14px;background:var(--media-paper);
  border:1px solid var(--media-edge);border-radius:10px;box-shadow:0 12px 40px #0f172a38;
}
:where(.sigil-media-head,.sigil-media-tools,.sigil-media-sources,.sigil-media-feedback) {display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
.sigil-media-reference-summary {display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
.sigil-media-reference-summary p {margin:0;flex:1 1 10rem;min-width:0;overflow-wrap:anywhere;}
.sigil-media-reference-summary button {min-height:44px;}
.sigil-media-candidate-tray:not([hidden]) {display:grid;gap:6px;min-inline-size:0;padding:8px;border:1px solid var(--media-edge);border-radius:8px;}
.sigil-media-candidate-tray > button {justify-self:start;white-space:normal;min-block-size:44px;}
.sigil-media-candidate-tray ul {display:flex;flex-wrap:wrap;gap:4px 6px;margin:0;padding:0;list-style:none;}
.sigil-media-candidate-tray li {display:flex;align-items:center;gap:6px;max-inline-size:100%;padding-inline-start:5px;background:var(--media-fill);border-radius:6px;}
.sigil-media-candidate-tray img {inline-size:28px;block-size:28px;flex:none;border-radius:3px;object-fit:cover;}
.sigil-media-candidate-tray span {min-inline-size:0;overflow-wrap:anywhere;}
.sigil-media-candidate-tray li button {flex:none;min-inline-size:44px;min-block-size:44px;padding:4px;}
:where(.sigil-media-head) {justify-content:space-between;}
:where(.sigil-media-head h3,.sigil-media-panel p) {margin:0;}
:where(.sigil-media-placement) {display:grid;gap:6px;min-inline-size:0;padding:8px;border:1px solid var(--media-edge);border-radius:6px;overflow-wrap:anywhere;}
:where(.sigil-media-placement p) {color:var(--media-muted);}
:where(.sigil-media-placement select) {background:var(--media-paper);color:inherit;}
:where(.sigil-media-panel button,.sigil-media-panel input) {
  min-inline-size:0;min-block-size:36px;border-radius:6px;border:1px solid var(--media-edge);
  padding:6px 10px;background:var(--media-paper);color:inherit;font:inherit;
}
:where(.sigil-media-panel button:enabled) {cursor:pointer;}
:where(.sigil-media-panel button:disabled) {opacity:.55;}
:where(.sigil-media-panel :is(button,input):focus-visible) {outline:2px solid var(--media-accent);outline-offset:-2px;}
:where(.sigil-media-sources [aria-selected=true]) {border-color:var(--media-accent);color:var(--media-accent);font-weight:650;}
:where(.sigil-media-source-panel,.sigil-media-panel .sigil-image-url-form) {min-block-size:0;display:grid;grid-template-columns:minmax(0,1fr);gap:8px;}
:where(.sigil-media-drop-hint) {padding:5px 10px;border:1px dashed var(--media-edge);border-radius:6px;color:var(--media-muted);font-size:.875em;line-height:1.4;}
.sigil-media-dropped-intake:not([hidden]) {display:grid;gap:8px;padding:10px;flex:none;border:1px solid var(--media-edge);
  border-radius:8px;background:var(--media-fill);min-inline-size:0;overflow-wrap:anywhere;}
.sigil-media-dropped-intake :is(h4,p,ol) {margin:0;}
.sigil-media-dropped-intake p {color:var(--media-muted);}
.sigil-media-dropped-intake ol {padding-inline:1.75em 4px;max-block-size:min(32dvh,12rem);
  overflow:auto;overscroll-behavior:contain;scroll-padding-block:4px;}
.sigil-media-dropped-intake li {padding-block:4px;}
.sigil-media-dropped-intake li + li {border-block-start:1px solid var(--media-edge);}
.sigil-media-dropped-intake li::marker {color:var(--media-muted);font-variant-numeric:tabular-nums;}
.sigil-media-dropped-row {display:grid;grid-template-columns:52px minmax(0,1fr) auto;gap:8px;align-items:center;}
.sigil-media-dropped-row canvas {display:block;inline-size:52px;block-size:44px;border-radius:4px;
  background:var(--media-paper);border:1px solid var(--media-edge);}
.sigil-media-dropped-row small {display:block;color:var(--media-muted);}
.sigil-media-dropped-row small[hidden] {display:none;}
.sigil-media-dropped-actions {display:flex;gap:4px;flex-wrap:wrap;}
.sigil-media-dropped-actions button {min-inline-size:44px;padding-inline:6px;}
.sigil-media-dropped-intake button {justify-self:start;min-block-size:44px;}
.sigil-media-dropped-intake > button {background:var(--media-accent);border-color:var(--media-accent);
  color:var(--media-paper);font-weight:650;}
.sigil-media-dropped-intake > button:focus-visible {outline-color:var(--media-paper);}
.sigil-media-dropped-announcement {position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);}
@media (max-width:480px) {
  .sigil-media-dropped-row {grid-template-columns:52px minmax(0,1fr);}
  .sigil-media-dropped-actions {grid-column:2;}
}
:where(.sigil-media-source-panel[data-media-file-drag]) {outline:2px dashed var(--media-accent);outline-offset:3px;border-radius:6px;}
:where(.sigil-media-source-panel[data-media-file-drag] .sigil-media-drop-hint) {color:var(--media-accent);background:var(--media-fill);}
:where(.sigil-media-batch) {display:grid;min-inline-size:0;border:1px solid var(--media-edge);border-radius:8px;background:var(--media-paper);}
:where(.sigil-media-source-panel:has(.sigil-media-batch:not([hidden]))) {flex-shrink:0;}
:where(.sigil-media-batch-head,.sigil-media-batch-row) {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:8px;padding:6px 10px;}
:where(.sigil-media-batch-head) {background:var(--media-fill);border-start-start-radius:inherit;border-start-end-radius:inherit;}
:where(.sigil-media-batch-head h4) {margin:0;font:inherit;font-weight:650;}
:where(.sigil-media-batch-head p) {grid-column:1;font-size:.875em;color:var(--media-muted);overflow-wrap:anywhere;}
:where(.sigil-media-batch-head button) {grid-column:2;grid-row:1 / span 2;}
:where(.sigil-media-batch-notice) {padding:4px 10px;border-block-start:1px solid var(--sigil-color-border,var(--media-edge));color:var(--media-muted);font-size:.875em;}
.sigil-media-panel .sigil-media-batch-retry-failed {justify-self:start;margin:6px 10px;min-block-size:44px;white-space:normal;}
:where(.sigil-media-batch-list) {list-style:none;margin:0;padding:0;max-block-size:clamp(8rem,28dvh,16rem);overflow:auto;overscroll-behavior:contain;scroll-padding-block:4px;}
:where(.sigil-media-batch-row) {border-block-start:1px solid var(--sigil-color-border,var(--media-edge));}
:where(.sigil-media-batch-details) {display:grid;gap:2px;min-inline-size:0;overflow-wrap:anywhere;}
:where(.sigil-media-batch-name) {font-weight:600;}
:where(.sigil-media-batch-state) {color:var(--media-muted);font-size:.875em;}
:where(.sigil-media-batch-row[data-upload-state=failed] .sigil-media-batch-state) {color:#a32a21;}
:where(.sigil-theme-dark .sigil-media-batch-row[data-upload-state=failed] .sigil-media-batch-state) {color:#ffb4ab;}
:where(.sigil-media-batch-action) {color:var(--media-accent);}
:where(.sigil-media-panel .sigil-image-url-form label) {display:block;}
:where(.sigil-media-panel .sigil-image-url-row) {display:flex;gap:6px;}
:where(.sigil-media-panel .sigil-image-url-actions) {display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px;}
:where(.sigil-media-panel .sigil-image-url-row input,.sigil-media-search) {flex:1;}
:where(.sigil-media-filters) {display:flex;flex-wrap:wrap;gap:6px;min-inline-size:0;}
:where(.sigil-media-filters:has(.sigil-media-page-usage:not([hidden]) + .sigil-media-filter:not([hidden]) + .sigil-media-order:not([hidden]))) {
  --media-filter-columns:minmax(0,1fr);--media-filter-select-area:2/1;--media-filter-gap:2px;
  flex:1 1 100%;
}
:where(.sigil-media-filter) {
  display:grid;grid-template-columns:var(--media-filter-columns,auto minmax(0,1fr));
  align-items:center;gap:var(--media-filter-gap,6px) 6px;
  min-inline-size:0;max-inline-size:100%;color:var(--media-muted);
}
:where(.sigil-media-filter select) {
  -webkit-appearance:none;appearance:none;grid-area:var(--media-filter-select-area,1/2);width:100%;min-inline-size:0;
  min-block-size:36px;padding:6px 25px 6px 8px;border:1px solid var(--media-edge);
  border-radius:6px;background:var(--media-paper);color:var(--media-ink);font:inherit;
}
:where(.sigil-media-filter)::after {
  content:'';grid-area:var(--media-filter-select-area,1/2);place-self:center end;margin-inline-end:10px;
  inline-size:6px;block-size:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;
  transform:translateY(-2px) rotate(45deg);pointer-events:none;
}
:where(.sigil-media-filter select:focus-visible) {outline:2px solid var(--media-accent);outline-offset:1px;}
.sigil-media-size-toggle {align-self:end;max-inline-size:100%;overflow-wrap:anywhere;}
.sigil-media-size-toggle[data-active] {color:var(--media-accent);border-color:var(--media-accent);}
.sigil-media-size-filter {
  display:grid;gap:8px;min-inline-size:0;padding:10px;border:1px solid var(--media-edge);
  border-radius:8px;background:var(--media-fill);
}
.sigil-media-size-fields {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-media-file-size-fields {display:grid;grid-template-columns:minmax(0,11rem) minmax(0,1fr);align-items:end;gap:8px;}
.sigil-media-size-fields:not([hidden]) ~ .sigil-media-file-size-fields {padding-block-start:8px;border-block-start:1px solid var(--media-edge);}
.sigil-media-size-fields label,.sigil-media-file-size-fields > label:first-child {display:grid;align-content:start;gap:4px;overflow-wrap:anywhere;}
.sigil-media-size-fields input,.sigil-media-file-size-fields input[type=number] {inline-size:100%;}
.sigil-media-coverage-filter {justify-self:start;max-inline-size:100%;}
.sigil-media-panel .sigil-media-coverage-filter select {min-block-size:44px;}
.sigil-media-size-unknown {display:flex;align-items:center;gap:8px;min-block-size:44px;}
.sigil-media-size-unknown input {inline-size:18px;block-size:18px;min-block-size:0;margin:0;accent-color:var(--media-accent);}
.sigil-media-size-filter [role=alert] {color:var(--media-ink);}
.sigil-media-size-actions {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-media-size-actions button[type=submit] {
  margin-inline-start:auto;color:var(--media-accent);border-color:var(--media-accent);
}
:where(.sigil-media-usage-reset) {justify-self:start;}
.sigil-media-panel :is(.sigil-media-pinned-filter,.sigil-media-recent-filter)[aria-pressed=true] {
  color:var(--media-accent);border-color:var(--media-accent);
  background:var(--sigil-color-accent-soft,var(--media-fill));
}
:where(.sigil-media-panel .sigil-image-url-photo img) {display:block;width:100%;height:clamp(80px,22dvh,180px);object-fit:contain;}
:where(.sigil-media-grid) {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(130px,100%),1fr));align-content:start;gap:8px;max-height:52dvh;overflow:auto;}
:where(.sigil-media-grid:empty,.sigil-media-panel [role=status]:empty) {display:none;}
:where(.sigil-media-keys) {
  position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);
  color:var(--media-muted);font-size:.875em;
}
@media (width > 480px) and (pointer:fine) {
  .sigil-media-source-panel:has(.sigil-media-search:focus-visible,.sigil-media-card:focus-visible) .sigil-media-keys {
    position:static;inline-size:auto;block-size:auto;overflow:visible;clip-path:none;
  }
}
:where(.sigil-media-tile) {min-width:0;display:grid;grid-template-rows:1fr auto;}
:where(.sigil-media-tile-actions) {display:grid;gap:2px;}
.sigil-media-tile-actions:has(.sigil-media-shortlist-toggle:not([hidden])) {
  grid-template-columns:repeat(2,minmax(0,1fr));
}
.sigil-media-tile-actions:has(.sigil-media-shortlist-toggle:not([hidden])) button {
  padding-inline:4px;font-size:.875em;line-height:1.25;white-space:normal;overflow-wrap:anywhere;
}
.sigil-media-tile-actions [data-media-usage-index] {grid-column:1/-1;}
button.sigil-media-shortlist-toggle {scroll-margin-block:4px;}
button.sigil-media-shortlist-toggle::before {content:'+' / '';display:inline-block;min-inline-size:1em;margin-inline-end:2px;}
button.sigil-media-shortlist-toggle[aria-pressed=true] {
  color:var(--media-accent);border-color:var(--media-accent);font-weight:650;
  background:var(--sigil-color-accent-soft,var(--media-fill));
}
button.sigil-media-shortlist-toggle[aria-pressed=true]::before {content:'✓' / '';}
button.sigil-media-shortlist-toggle[aria-disabled=true] {opacity:.55;cursor:default;}
:where(.sigil-media-card) {display:flex;position:relative;flex-direction:column;overflow:hidden;padding:0;background:var(--media-fill);text-align:start;}
:where(.sigil-media-card img) {display:block;width:100%;aspect-ratio:3/2;object-fit:cover;}
:where(.sigil-media-name,.sigil-media-filename,.sigil-media-dimensions,.sigil-media-uses) {max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:2px 8px;}
:where(.sigil-media-name) {font-weight:600;}
:where(.sigil-media-filename,.sigil-media-dimensions,.sigil-media-uses) {font-size:.875em;color:var(--media-muted);}
:where(.sigil-media-metadata) {display:flex;flex-wrap:wrap;gap:2px 6px;max-width:100%;padding:2px 8px;color:var(--media-muted);font-size:.875em;}
:where(.sigil-media-metadata .sigil-media-dimensions) {padding:0;font-size:inherit;}
:where(.sigil-media-frame-coverage) {padding:2px 8px;font-size:.875em;color:var(--media-muted);overflow-wrap:anywhere;}
:where(.sigil-media-current) {position:absolute;top:4px;inset-inline-end:4px;padding:2px 6px;border-radius:5px;background:var(--media-paper);}
:where(.sigil-media-card--active,.sigil-media-card:hover,.sigil-media-open-preview:hover) {border-color:var(--media-accent);}
:where(.sigil-media-backdrop .sigil-media-open-preview) {min-height:36px;color:var(--media-accent);}
.sigil-media-panel[data-previewing] {inline-size:min(52rem,calc(100% - 24px));}
.sigil-media-panel[data-arranging-album] {inline-size:min(47rem,calc(100% - 24px));}
.sigil-media-album-action {margin-inline-start:auto;}
.sigil-media-head[data-album-choosing] [data-media-album-open] {margin-inline-start:0;}
.sigil-media-head [data-media-album-open]:enabled {background:var(--media-accent);border-color:var(--media-accent);color:var(--media-paper);}
.sigil-media-album-selection {display:flex;flex-wrap:wrap;gap:6px;min-inline-size:0;}
.sigil-media-album-selection button {white-space:normal;min-block-size:44px;}
.sigil-media-panel [data-media-album-destination] {flex:1 0 100%;min-inline-size:0;max-inline-size:100%;color:var(--media-muted);overflow-wrap:anywhere;}
.sigil-media-panel [data-media-album-destination] summary {cursor:pointer;color:var(--media-ink);min-block-size:36px;align-content:center;}
.sigil-media-panel [data-media-album-destination] details p {max-block-size:clamp(44px,16dvh,8rem);overflow:auto;overscroll-behavior:contain;padding:4px 6px;border-inline-start:2px solid var(--media-edge);}
.sigil-media-panel [data-media-album-destination] :is(summary,p):focus-visible {outline:2px solid var(--media-accent);outline-offset:-2px;}
.sigil-media-card[aria-pressed]::after {content:'';position:absolute;inset-block-start:6px;inset-inline-end:6px;width:20px;height:20px;border:1px solid var(--media-edge);border-radius:5px;background:var(--media-paper);box-sizing:border-box;}
.sigil-media-card[aria-pressed=true] {outline:2px solid var(--media-accent);outline-offset:-2px;}
.sigil-media-card[aria-pressed=true]::after {content:'✓';display:grid;place-items:center;background:var(--media-accent);color:var(--media-paper);font:700 14px/1 system-ui;}
.sigil-media-card[aria-pressed]:focus-visible {outline:3px double var(--media-ink);outline-offset:-3px;}
.sigil-media-batch-add-album {justify-self:start;margin:6px 10px;}
.sigil-media-backdrop [hidden] {display:none;}
@media (pointer:coarse), (max-width:480px) {
  :where(.sigil-media-panel button,.sigil-media-panel input,.sigil-media-panel .sigil-media-open-preview) {min-block-size:44px;}
  :where(.sigil-media-panel input) {font-size:16px;}
  :where(.sigil-media-filter select) {min-block-size:44px;font-size:16px;}
  .sigil-media-source-panel:has(.sigil-media-batch:not([hidden])) .sigil-media-grid {max-block-size:24dvh;}
  :where(.sigil-media-batch-list) {max-block-size:32dvh;}
  .sigil-media-batch-head [data-batch-action=stop] {max-inline-size:8rem;white-space:normal;line-height:1.25;text-wrap:balance;}
}
@media (max-width:480px) {
  .sigil-media-candidate-tray ul {flex-wrap:nowrap;overflow-x:auto;}
  .sigil-media-candidate-tray li {flex:none;}
  :where(.sigil-media-filters) {flex:1 1 100%;}
  :where(.sigil-media-filter) {flex:1 1 8rem;}
  :where(.sigil-media-filters:has(> .sigil-media-recent-filter:not([hidden])) > .sigil-media-order) {
    flex-basis:100%;
  }
  .sigil-media-size-actions {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-media-file-size-fields {grid-template-columns:minmax(0,1fr);gap:4px;}
  .sigil-media-coverage-filter {
    --media-filter-columns:minmax(0,1fr);--media-filter-select-area:2/1;--media-filter-gap:2px;justify-self:stretch;
  }
  .sigil-media-size-actions button {min-inline-size:0;padding-inline:6px;overflow-wrap:anywhere;}
  .sigil-media-size-actions button[type=submit] {margin-inline-start:0;}
  .sigil-media-size-actions [data-media-use-frame-size] {grid-column:1/-1;justify-self:start;}
  :where(.sigil-media-filters:has(.sigil-media-filter:not([hidden]) ~ .sigil-media-filter:not([hidden]))) {
    --media-filter-columns:minmax(0,1fr);--media-filter-select-area:2/1;--media-filter-gap:2px;
  }
  .sigil-media-head[data-album-choosing]:not([hidden]) {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;}
  .sigil-media-head[data-album-choosing] h3 {grid-column:1;grid-row:1;margin:0;}
  .sigil-media-head[data-album-choosing] [data-media-album-start] {grid-column:1;grid-row:2;justify-self:start;margin:0;}
  .sigil-media-head[data-album-choosing] [data-media-album-open] {grid-column:2;grid-row:2;justify-self:end;}
  .sigil-media-head[data-album-choosing] button:last-child {grid-column:2;grid-row:1;justify-self:end;}
  .sigil-media-panel[data-adding-photos] .sigil-media-head .sigil-btn--ghost {grid-column:2;grid-row:1;justify-self:end;}
  .sigil-media-panel[data-adding-photos] .sigil-media-head [data-media-album-destination] {grid-column:1/-1;grid-row:2;}
  .sigil-media-panel[data-adding-photos] .sigil-media-head [data-media-album-open] {grid-column:1/-1;grid-row:3;justify-self:stretch;}
  .sigil-media-panel [data-media-album-destination] summary {min-block-size:44px;}
}
`
