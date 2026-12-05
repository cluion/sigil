export const dataTableDialogStyles = `
.sigil-data-table-dialog {
  --dt-paper:var(--sigil-color-surface,#fff);--dt-text:var(--sigil-color-text,#172033);
  --dt-fill:var(--sigil-color-surface-2,#f4f6fa);--dt-muted:var(--sigil-color-muted,#475569);
  --dt-line:var(--sigil-color-border,#cbd5e1);--dt-edge:var(--sigil-color-border-strong,#94a3b8);
  --dt-accent:var(--sigil-color-accent,#4f46e5);--dt-on-accent:white;--dt-error:var(--sigil-color-danger,#a32518);
  box-sizing:border-box;width:min(54rem,calc(100% - 24px));max-width:100%;max-height:calc(100dvh - 24px);
  margin:auto;padding:0;overflow:hidden;color:var(--dt-text);background:var(--dt-paper);
  border:1px solid var(--dt-edge);border-radius:12px;box-shadow:0 16px 48px #0f172a40;
  color-scheme:light;font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-data-table-dialog.sigil-theme-dark {color-scheme:dark;--dt-paper:var(--sigil-color-surface,#1e293b);--dt-text:var(--sigil-color-text,#f1f5f9);--dt-fill:var(--sigil-color-surface-2,#263349);--dt-muted:var(--sigil-color-muted,#cbd5e1);--dt-line:var(--sigil-color-border,#475569);--dt-edge:var(--sigil-color-border-strong,#64748b);--dt-accent:var(--sigil-color-accent,#a5b4fc);--dt-on-accent:var(--sigil-color-bg,#101827);--dt-error:#fda4af;}
.sigil-data-table-dialog[open] {display:flex;flex-direction:column;}
.sigil-data-table-dialog::backdrop {background:#0f172a70;}
.sigil-data-table-dialog *, .sigil-data-table-dialog *::before {box-sizing:border-box;}
.sigil-data-table-dialog [hidden] {display:none!important;}
.sigil-data-table-dialog :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-data-table-dialog h2 {font-size:1.15rem;}
.sigil-data-table-dialog :is(header,footer) {display:flex;align-items:center;justify-content:space-between;flex:none;gap:8px;padding:10px 16px;}
.sigil-data-table-dialog header {border-bottom:1px solid var(--dt-line);}
.sigil-data-table-dialog footer {justify-content:flex-end;border-top:1px solid var(--dt-line);}
.sigil-data-table-dialog :is(button,textarea,select,input) {min-width:0;min-height:44px;border:1px solid var(--dt-edge);border-radius:6px;padding:8px 10px;font:inherit;color:inherit;background:var(--dt-paper);}
.sigil-data-table-dialog button {cursor:pointer;}
.sigil-data-table-dialog button:disabled {cursor:default;opacity:.55;}
.sigil-data-table-dialog :is(button,textarea,select,input):focus-visible,.sigil-data-table-dialog [tabindex="-1"]:focus-visible {outline:2px solid var(--sigil-color-focus,var(--dt-accent));outline-offset:-2px;}
.sigil-data-table-dialog :is([data-data-table-action=apply],[data-data-table-action=use-paste],[data-data-table-action=copy-tsv],[data-data-table-action=sort-draft]) {background:var(--dt-accent);color:var(--dt-on-accent);border-color:transparent;font-weight:650;}
.sigil-data-table-dialog [data-data-table-action=copy-tsv][aria-disabled=true]:not(:disabled) {opacity:.65;cursor:progress;}
.sigil-dt-transfer {display:flex;gap:6px;min-width:0;}
.sigil-dt-body {min-height:0;padding:14px 16px;overflow:auto;overscroll-behavior:contain;scroll-padding-block:8px;}
.sigil-dt-grid-view,.sigil-dt-paste-view,.sigil-dt-copy-view {display:grid;min-width:0;align-content:start;gap:10px;}
.sigil-dt-grid-view {gap:14px;}
.sigil-data-table-dialog label {min-width:0;display:grid;align-content:start;gap:4px;}
.sigil-data-table-dialog textarea {resize:vertical;width:100%;}
.sigil-dt-grid-view textarea {field-sizing:content;max-block-size:11rem;}
.sigil-dt-grid {display:grid;gap:8px;min-width:0;}
.sigil-dt-grid fieldset {display:grid;grid-template-columns:repeat(var(--dt-columns),minmax(0,1fr));align-items:start;gap:8px;margin:0;min-inline-size:0;padding:7px 10px 10px;border:1px solid var(--dt-line);border-radius:8px;}
.sigil-dt-grid fieldset:first-child {background:var(--dt-fill);}
.sigil-dt-grid legend {max-width:100%;padding-inline:4px;color:var(--dt-muted);font-weight:650;overflow-wrap:anywhere;}
.sigil-dt-cell-name {display:block;font-size:.85em;color:var(--dt-muted);overflow-wrap:anywhere;}
.sigil-dt-pages,.sigil-dt-shape,.sigil-dt-remove,.sigil-dt-notice {display:flex;align-items:center;flex-wrap:wrap;gap:8px;}
.sigil-dt-shape {border-top:1px solid var(--dt-line);padding-top:12px;}
.sigil-data-table-dialog .sigil-dt-error {color:var(--dt-error);font-weight:600;overflow-wrap:anywhere;}
.sigil-dt-preview {overflow:auto;border:1px solid var(--dt-line);border-radius:7px;}
.sigil-dt-preview table {width:100%;border-collapse:collapse;table-layout:fixed;}
.sigil-dt-preview :is(th,td) {padding:6px 8px;text-align:start;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--dt-line);}
.sigil-dt-preview th {background:var(--dt-fill);}
.sigil-dt-dim,.sigil-dt-hint {font-size:.92em;color:var(--dt-muted);}
.sigil-dt-spreadsheet-modes {display:flex;gap:4px;justify-self:start;padding:3px;border-radius:9px;background:var(--dt-fill);}
.sigil-data-table-dialog .sigil-dt-spreadsheet-modes button {border-color:transparent;background:transparent;}
.sigil-data-table-dialog .sigil-dt-spreadsheet-modes button[aria-pressed=true] {background:var(--dt-paper);border-color:var(--dt-edge);font-weight:650;}
.sigil-dt-paste-destination {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:8px;}
.sigil-dt-copy-bounds {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-dt-copy-bounds select {width:100%;text-overflow:ellipsis;}
.sigil-dt-copy-bounds p,.sigil-dt-paste-destination p {grid-column:1/-1;}
.sigil-data-table-dialog .sigil-dt-copy-include {display:flex;flex-direction:row-reverse;justify-content:flex-end;align-items:center;gap:8px;min-height:44px;cursor:pointer;}
.sigil-dt-copy-include input[type=checkbox] {margin:0;min-height:0;width:1.1rem;height:1.1rem;padding:0;accent-color:var(--dt-accent);}
:is(.sigil-dt-paste-view,.sigil-dt-copy-view) :is([role=status],.sigil-dt-error):empty {display:none;}
:is(.sigil-dt-paste-view,.sigil-dt-copy-view) :is(input,select,textarea)[aria-invalid=true] {border-color:var(--dt-error);}
.sigil-dt-preview caption {padding:6px 8px;text-align:start;font-size:.92em;color:var(--dt-muted);}
.sigil-dt-preview em {color:var(--dt-muted);}
.sigil-data-table-dialog :is([data-data-table-action=back],[data-data-table-action=copy-back],[data-data-table-action=sort-back]) {margin-inline-end:auto;}
.sigil-data-table-dialog [data-data-table-action=arrange] {margin-inline-end:auto;}
.sigil-dt-arrange {display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);align-items:start;gap:12px 18px;}
.sigil-dt-arrange-toolbar,.sigil-dt-arrange-status {grid-column:1/-1;}
.sigil-dt-arrange-toolbar {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;}
.sigil-dt-arrange-axes {display:flex;gap:4px;justify-self:start;padding:3px;border-radius:9px;background:var(--dt-fill);}
.sigil-data-table-dialog .sigil-dt-arrange-axes button {padding-inline:16px;border-color:transparent;background:transparent;}
.sigil-data-table-dialog .sigil-dt-arrange-axes button[aria-pressed=true] {background:var(--dt-paper);border-color:var(--dt-edge);font-weight:650;}
.sigil-dt-arrange-browser {display:grid;min-width:0;gap:8px;}
.sigil-dt-arrange-browser {grid-column:1;}
.sigil-dt-arrange-context {font-weight:650;}
.sigil-dt-arrange-search {font-weight:600;}
.sigil-dt-arrange-search input {width:100%;font-weight:400;}
.sigil-dt-arrange-results {display:grid;gap:4px;margin:0;padding:0;list-style:none;}
.sigil-dt-arrange-results:empty {display:none;}
.sigil-data-table-dialog .sigil-dt-arrange-results button {display:grid;gap:2px;width:100%;text-align:start;overflow-wrap:anywhere;}
.sigil-data-table-dialog .sigil-dt-arrange-results button[aria-pressed=true] {border-color:var(--dt-accent);box-shadow:inset 3px 0 var(--dt-accent);background:var(--dt-fill);}
.sigil-dt-arrange-results button span,.sigil-dt-arrange-summary-text {color:var(--dt-muted);font-size:.92em;overflow-wrap:anywhere;}
.sigil-dt-arrange-paging {display:flex;align-items:center;gap:8px;color:var(--dt-muted);font-size:.92em;}
.sigil-dt-arrange-paging p {flex:1;text-align:center;}
.sigil-dt-arrange-paging button {min-width:44px;font-size:1.2rem;}
.sigil-dt-arrange-summary {display:grid;min-width:0;gap:6px;padding:12px;border:1px solid var(--dt-line);border-radius:9px;background:var(--dt-fill);}
.sigil-dt-arrange-browser[hidden]+.sigil-dt-arrange-summary {grid-column:1/-1;}
.sigil-dt-arrange-summary h3 {margin:0;color:var(--dt-muted);font-size:.85em;font-weight:600;}
.sigil-dt-arrange-destination {display:grid;gap:4px;margin-top:4px;padding-top:8px;border-top:1px solid var(--dt-line);}
.sigil-dt-arrange-item-name {font-weight:650;}
.sigil-dt-arrange-actions {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:6px;}
.sigil-data-table-dialog .sigil-dt-arrange-actions [data-table-order-action=remove] {grid-column:1/-1;justify-self:start;}
.sigil-data-table-dialog .sigil-dt-arrange-actions :is([data-table-order-action=remove],[data-table-order-action=confirm-remove]) {color:var(--dt-error);}
.sigil-dt-arrange-status:empty {margin-block-start:-12px;}
.sigil-dt-sort {display:grid;gap:10px;min-width:0;}
.sigil-dt-sort-fields {display:grid;grid-template-columns:minmax(0,2fr) repeat(2,minmax(0,1fr));gap:8px;font-weight:600;}
.sigil-dt-sort-fields select {width:100%;font-weight:400;text-overflow:ellipsis;}
.sigil-dt-sort-results {margin:0;padding:0;list-style:none;border:1px solid var(--dt-line);border-radius:8px;}
.sigil-dt-sort-results li {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:8px;padding:7px 10px;overflow-wrap:anywhere;}
.sigil-dt-sort-results li+li {border-top:1px solid var(--dt-line);}
.sigil-dt-sort-results li:nth-child(odd) {background:var(--dt-fill);}
.sigil-dt-sort-results li span {color:var(--dt-muted);}
@media(max-width:620px) {
  .sigil-dt-grid fieldset {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-dt-arrange {grid-template-columns:minmax(0,1fr);}
  .sigil-dt-arrange-results {max-height:11.5rem;overflow:auto;overscroll-behavior:contain;scroll-padding-block:2px;}
  .sigil-dt-sort-fields {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-dt-sort-fields label:first-child {grid-column:1/-1;}
}
@media(max-width:400px) {
  .sigil-data-table-dialog {width:calc(100% - 12px);max-height:calc(100dvh - 12px);}
  .sigil-data-table-dialog :is(header,footer),.sigil-dt-body {padding:8px 10px;}
  .sigil-dt-grid fieldset {grid-template-columns:minmax(0,1fr);}
  .sigil-data-table-dialog header:has(.sigil-dt-transfer:not([hidden])) {display:grid;gap:8px;}
  .sigil-dt-transfer button {flex:1;}
  .sigil-data-table-dialog :is(textarea,input) {font-size:16px;}
  .sigil-dt-shape {display:grid;grid-template-columns:1fr 1fr;}
}
`
