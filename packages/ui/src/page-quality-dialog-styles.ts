export const pageQualityDialogStyles = `
.sigil-page-quality { box-sizing:border-box; inline-size:min(31rem,calc(100% - 24px));
  max-inline-size:100%; max-block-size:calc(100dvh - 24px); margin:auto; padding:0;
  overflow:hidden; border:1px solid var(--sigil-color-border-strong,#94a3b8);
  border-radius:12px; color:var(--sigil-color-text,#172033); background:var(--sigil-color-surface,#fff);
  box-shadow:0 14px 48px #0f172a40; font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif); }
.sigil-page-quality.sigil-theme-dark { color-scheme:dark; color:var(--sigil-color-text,#f1f5f9);
  background:var(--sigil-color-surface,#1e293b); }
.sigil-page-quality[open] {display:flex;flex-direction:column;}
.sigil-page-quality::backdrop { background:#0f172a70; }
.sigil-page-quality > header { display:flex; align-items:center; justify-content:space-between;
  flex:none; gap:8px; padding:8px 14px; border-block-end:1px solid var(--sigil-color-border,#e2e8f0); }
.sigil-page-quality h2 { margin:0; font-size:1.15rem; }
.sigil-quality-body { min-block-size:0; overflow:auto; overscroll-behavior:contain;
  display:grid; grid-template-columns:minmax(0,1fr); align-content:start; gap:14px; padding:12px 14px; }
.sigil-quality-filters {display:flex;align-items:center;flex-wrap:wrap;gap:0 14px;}
.sigil-page-quality [hidden] {display:none;}
.sigil-quality-device {display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;min-inline-size:0;}
.sigil-quality-device select {box-sizing:border-box;min-block-size:44px;min-inline-size:0;
  max-inline-size:100%;padding:6px 10px;border:1px solid var(--sigil-color-border-strong,#94a3b8);
  border-radius:8px;color:inherit;background:var(--sigil-color-surface,#fff);font:inherit;}
.sigil-theme-dark .sigil-quality-device select {background:var(--sigil-color-surface,#1e293b);}
.sigil-quality-filter {display:flex;min-block-size:44px;align-items:center;gap:8px;cursor:pointer;}
.sigil-quality-filter input {margin:0;inline-size:1rem;block-size:1rem;accent-color:var(--sigil-color-accent,#4f46e5);}
@media(max-width:420px) {
  .sigil-quality-filters {column-gap:8px;}
  .sigil-quality-device {inline-size:100%;}
  .sigil-quality-device select {flex:1;font-size:16px;}
}
.sigil-quality-findings:not([hidden]) {display:grid;grid-template-columns:minmax(0,1fr);
  align-content:start;gap:8px;min-inline-size:0;}
.sigil-quality-findings :is(input,select) {box-sizing:border-box;min-block-size:44px;width:100%;min-inline-size:0;
  padding:6px 10px;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:8px;
  color:inherit;background:var(--sigil-color-surface,#fff);font:inherit;font-size:16px;}
.sigil-theme-dark .sigil-quality-findings :is(input,select) {background:var(--sigil-color-surface,#1e293b);}
.sigil-quality-finding-controls {display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px;}
.sigil-quality-findings .sigil-quality-finding-controls select {flex:1 1 8rem;width:auto;max-width:100%;}
.sigil-quality-findings .sigil-quality-finding-controls .sigil-quality-check-filter {flex-basis:13rem;}
.sigil-quality-finding-filters {display:contents;}
.sigil-quality-finding-filters:has(.sigil-quality-section-filter:not([hidden])) {
  display:grid;flex:1 1 100%;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:8px;}
.sigil-quality-finding-filters select {min-inline-size:0;}
.sigil-quality-finding-note {padding:8px 10px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:8px;}
.sigil-quality-finding-with-actions {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:stretch;}
.sigil-quality-finding-actions {display:flex;flex-direction:column;align-items:stretch;gap:4px;justify-content:center;}
.sigil-quality-finding-actions .sigil-quality-preview-trigger {max-inline-size:8rem;text-align:center;overflow-wrap:anywhere;}
.sigil-quality-review-mark {box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:5px;
  min-block-size:44px;padding:4px 7px;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:8px;cursor:pointer;}
.sigil-quality-review-mark:has(input:is(:checked,:indeterminate)) {
  background:var(--sigil-color-accent-soft,#eef2ff);
}
.sigil-theme-dark .sigil-quality-review-mark:has(input:is(:checked,:indeterminate)) {
  background:var(--sigil-color-accent-soft,#343557);
}
.sigil-quality-findings .sigil-quality-review-mark input {
  flex:none;inline-size:1rem;block-size:1rem;min-block-size:1rem;margin:0;padding:0;
  accent-color:var(--sigil-color-accent,#4f46e5);
}
.sigil-quality-review-mark:has(input:focus-visible) {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
.sigil-quality-findings .sigil-quality-review-mark input:focus-visible {outline:none;}
.sigil-quality-preview-short {display:none;}
@media(max-width:420px) {
  .sigil-quality-finding-filters:has(.sigil-quality-section-filter:not([hidden])) {grid-template-columns:minmax(0,1fr);}
  .sigil-quality-finding-actions .sigil-quality-preview-trigger {min-inline-size:44px;max-inline-size:6rem;}
  .sigil-quality-preview-full {display:none;}
  .sigil-quality-preview-short {display:inline;}
}
.sigil-quality-findings .sigil-quality-finding-with-actions .sigil-quality-row {height:100%;}
.sigil-quality-findings p {margin:0;color:var(--sigil-color-muted,#475569);}
.sigil-quality-findings .sigil-quality-results-header {margin-block-end:0;gap:6px;}
.sigil-quality-findings .sigil-quality-results-header button {padding-inline:8px;}
.sigil-theme-dark .sigil-quality-findings p {color:var(--sigil-color-muted,#b6c2d3);}
.sigil-quality-findings li {min-inline-size:0;overflow-wrap:anywhere;}
.sigil-quality-findings > button {justify-self:start;}
.sigil-quality-body h3 {font-size:.92rem;margin:0 0 6px;}
.sigil-quality-results-header {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 10px;margin-block-end:6px;}
.sigil-quality-results-header h3 {margin:0;}
.sigil-quality-download-status {margin:0;color:var(--sigil-color-muted,#475569);overflow-wrap:anywhere;}
.sigil-quality-download-status:not(:empty) {margin-block-end:6px;}
.sigil-theme-dark .sigil-quality-download-status {color:var(--sigil-color-muted,#b6c2d3);}
.sigil-quality-body ul:not([hidden]) { display:grid; gap:8px; margin:0; padding:0; list-style:none; }
.sigil-quality-empty {margin:0;color:var(--sigil-color-muted,#475569);}
.sigil-theme-dark .sigil-quality-empty {color:var(--sigil-color-muted,#b6c2d3);}
.sigil-page-quality button { min-block-size:44px; padding:6px 10px; color:inherit; background:transparent;
  border:1px solid var(--sigil-color-border-strong,#94a3b8); border-radius:8px; font:inherit; cursor:pointer; }
.sigil-page-quality button:disabled {opacity:.55;cursor:default;}
.sigil-page-quality :is(button,select,input):focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:2px; }
.sigil-page-quality .sigil-quality-row { display:grid; grid-template-columns:minmax(0,1fr) 14px; gap:8px; align-items:center;
  inline-size:100%; padding:10px 12px; text-align:start; }
.sigil-page-quality .sigil-quality-row:hover { background:var(--sigil-color-accent-soft,#eef2ff); }
.sigil-page-quality.sigil-theme-dark .sigil-quality-row:hover { background:var(--sigil-color-accent-soft,#343557); }
.sigil-quality-row::after { content:''; inline-size:7px; block-size:7px; margin-inline-start:1px;
  border:solid currentColor; border-width:1.5px 1.5px 0 0; transform:rotate(45deg); }
.sigil-quality-row:dir(rtl)::after { transform:rotate(-135deg); }
.sigil-quality-row strong,.sigil-quality-description > span { display:block; overflow-wrap:anywhere; }
.sigil-quality-description { display:block; margin-block-start:3px; font-size:.9em;
  color:var(--sigil-color-muted,#475569); }
.sigil-theme-dark .sigil-quality-description { color:var(--sigil-color-muted,#b6c2d3); }
.sigil-quality-devices { font-variant-numeric:tabular-nums; }
@media (max-height:640px) {
  .sigil-page-quality > header {padding:6px 12px;}
  .sigil-quality-body {gap:8px;padding:8px 12px;}
  .sigil-quality-body ul {gap:4px;}
  .sigil-page-quality .sigil-quality-row {padding:3px 10px;}
  .sigil-quality-description {margin-block-start:2px;}
}
@media (max-width:420px) and (max-height:640px) {
  .sigil-page-quality[data-measurement-pair] .sigil-quality-tools ul {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-page-quality[data-measurement-pair] .sigil-quality-tools li:not([data-measurement]) {grid-column:1/-1;}
  .sigil-page-quality[data-measurement-pair] li[data-measurement] .sigil-quality-row {
    block-size:100%;grid-template-columns:minmax(0,1fr);align-items:start;
  }
  .sigil-page-quality[data-measurement-pair] li[data-measurement] .sigil-quality-row::after {display:none;}
}
`
