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
  display:grid; align-content:start; gap:14px; padding:12px 14px; }
.sigil-quality-filters {display:flex;align-items:center;flex-wrap:wrap;gap:0 14px;}
.sigil-quality-device {display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;min-inline-size:0;}
.sigil-quality-device select {box-sizing:border-box;min-block-size:44px;min-inline-size:0;
  max-inline-size:100%;padding:6px 10px;border:1px solid var(--sigil-color-border-strong,#94a3b8);
  border-radius:8px;color:inherit;background:var(--sigil-color-surface,#fff);font:inherit;}
.sigil-theme-dark .sigil-quality-device select {background:var(--sigil-color-surface,#1e293b);}
.sigil-quality-filter {display:flex;min-block-size:44px;align-items:center;gap:8px;cursor:pointer;}
.sigil-quality-filter input {margin:0;inline-size:1rem;block-size:1rem;accent-color:var(--sigil-color-accent,#4f46e5);}
@media(max-width:420px) {
  .sigil-quality-device {inline-size:100%;}
  .sigil-quality-device select {flex:1;font-size:16px;}
}
.sigil-quality-body h3 {font-size:.92rem;margin:0 0 6px;}
.sigil-quality-body ul:not([hidden]) { display:grid; gap:8px; margin:0; padding:0; list-style:none; }
.sigil-quality-empty {margin:0;color:var(--sigil-color-muted,#475569);}
.sigil-theme-dark .sigil-quality-empty {color:var(--sigil-color-muted,#b6c2d3);}
.sigil-page-quality button { min-block-size:44px; padding:6px 10px; color:inherit; background:transparent;
  border:1px solid var(--sigil-color-border-strong,#94a3b8); border-radius:8px; font:inherit; cursor:pointer; }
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
