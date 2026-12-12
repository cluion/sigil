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
.sigil-data-table-dialog footer:has(.sigil-dt-history:not([hidden])) {flex-wrap:wrap;}
.sigil-dt-history {display:flex;flex-wrap:wrap;gap:6px;margin-inline-end:auto;}
.sigil-dt-history-status {position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;}
.sigil-data-table-dialog :is(button,textarea,select,input) {min-width:0;min-height:44px;border:1px solid var(--dt-edge);border-radius:6px;padding:8px 10px;font:inherit;color:inherit;background:var(--dt-paper);}
.sigil-data-table-dialog button {cursor:pointer;}
.sigil-data-table-dialog button:disabled {cursor:default;opacity:.55;}
.sigil-data-table-dialog :is(button,textarea,select,input):focus-visible,.sigil-data-table-dialog [tabindex="-1"]:focus-visible {outline:2px solid var(--sigil-color-focus,var(--dt-accent));outline-offset:-2px;}
.sigil-data-table-dialog :is([data-data-table-action=apply],[data-data-table-action=use-paste],[data-data-table-action=copy-tsv],[data-data-table-action=sort-draft],[data-data-table-action=duplicate-draft],[data-data-table-action=fill-draft],[data-data-table-action=stage-replace],[data-data-table-action=address-go]) {background:var(--dt-accent);color:var(--dt-on-accent);border-color:transparent;font-weight:650;}
.sigil-data-table-dialog [data-data-table-action=copy-tsv][aria-disabled=true]:not(:disabled) {opacity:.65;cursor:progress;}
.sigil-dt-toolbar {min-inline-size:0;}
.sigil-dt-transfer {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;min-width:0;}
.sigil-dt-transfer button {overflow-wrap:anywhere;}
.sigil-data-table-dialog[data-compact-tools] header {position:relative;z-index:1;}
.sigil-data-table-dialog [data-data-table-action=tools] {display:flex;align-items:center;gap:8px;font-weight:650;}
.sigil-data-table-dialog [data-data-table-action=tools]::after {
  content:'';flex:none;inline-size:7px;block-size:7px;margin-block-start:-3px;
  border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);
}
.sigil-data-table-dialog [data-data-table-action=tools][aria-expanded=true] {background:var(--dt-fill);border-color:var(--dt-accent);}
.sigil-data-table-dialog [data-data-table-action=tools][aria-expanded=true]::after {margin-block-start:3px;transform:rotate(225deg);}
.sigil-data-table-dialog[data-compact-tools] .sigil-dt-transfer {
  position:absolute;inset-block-start:calc(100% + 4px);inset-inline-end:10px;inline-size:min(23rem,calc(100% - 20px));
  display:grid;grid-template-columns:repeat(2,minmax(0,1fr));max-block-size:58dvh;
  overflow:auto;overscroll-behavior:contain;scroll-padding:8px;padding:8px;
  border:1px solid var(--dt-edge);border-radius:10px;background:var(--dt-paper);box-shadow:0 8px 24px #0f172a45;
}
.sigil-dt-transfer > .sigil-dt-keyboard-hint {grid-column:1/-1;padding:4px 2px 1px;}
.sigil-dt-cell-review {display:flex;flex:none;justify-content:space-between;flex-wrap:wrap;gap:6px;padding:6px 10px;background:var(--dt-fill);border-block-end:1px solid var(--dt-line);}
.sigil-dt-cell-review button {flex:1 1 auto;overflow-wrap:anywhere;}
.sigil-dt-cell-review:has([data-data-table-action=next-match]:not([hidden])) {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));}
.sigil-dt-cell-review :is([data-data-table-action=back-to-matches],[data-data-table-action=previous-match],[data-data-table-action=next-match]) {padding-inline:4px;}
.sigil-dt-body {min-height:0;padding:14px 16px;overflow:auto;overscroll-behavior:contain;scroll-padding-block:8px;}
.sigil-dt-grid-view,.sigil-dt-paste-view,.sigil-dt-copy-view,.sigil-dt-find,.sigil-dt-fill {display:grid;min-width:0;align-content:start;gap:10px;}
.sigil-dt-grid-view {gap:14px;}
.sigil-dt-address {display:grid;gap:8px;max-inline-size:min(100%,32rem);}
.sigil-dt-address label span {font-weight:650;}
.sigil-dt-address p[role=status]:empty {display:none;}
.sigil-dt-address:has(input[aria-invalid=true]) p[role=status] {color:var(--dt-error);}
.sigil-data-table-dialog [data-data-table-action=address-back] {margin-inline-end:auto;}
.sigil-dt-layout,.sigil-dt-layout-controls {display:grid;gap:10px;min-width:0;}
.sigil-dt-layout-controls {grid-template-columns:auto minmax(0,1fr);align-items:start;justify-items:start;}
.sigil-dt-layout-controls > div {display:flex;flex-wrap:wrap;gap:4px;min-width:0;}
.sigil-dt-layout-controls > .sigil-dt-layout-settings {grid-column:1/-1;align-items:end;gap:8px 12px;}
.sigil-dt-column-width {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:end;gap:8px;padding:10px;border:1px solid var(--dt-line);border-radius:8px;min-width:0;}
.sigil-dt-column-width > label {min-width:0;}
.sigil-dt-column-width > label :is(input,select) {width:100%;}
.sigil-dt-column-width > :is(div,p) {grid-column:1/-1;}
.sigil-dt-column-width > div {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-dt-column-width p:empty {display:none;}
.sigil-dt-layout-controls button[aria-pressed=true] {
  background:var(--dt-fill);border-color:var(--dt-accent);box-shadow:inset 0 -2px var(--dt-accent);
}
.sigil-dt-layout-frame {min-width:0;--sigil-block-preview-height:clamp(180px,55dvh,500px);}
.sigil-dt-layout-frame [tabindex="0"]:focus-visible {outline:2px solid var(--dt-accent);outline-offset:2px;}
.sigil-data-table-dialog [data-data-table-action=layout-back] {margin-inline-end:auto;}
.sigil-data-table-dialog label {min-width:0;display:grid;align-content:start;gap:4px;}
.sigil-data-table-dialog textarea {resize:vertical;width:100%;}
.sigil-dt-grid-view textarea {field-sizing:content;max-block-size:11rem;}
.sigil-dt-semantics {padding:0 10px 8px;background:var(--dt-fill);border:1px solid var(--dt-line);border-radius:8px;}
.sigil-data-table-dialog .sigil-dt-row-headers {display:flex;align-items:center;gap:9px;min-height:44px;cursor:pointer;font-weight:650;}
.sigil-dt-row-headers input[type=checkbox] {flex:none;min-height:0;width:1.1rem;height:1.1rem;padding:0;margin:0;accent-color:var(--dt-accent);}
.sigil-dt-row-headers input[type=checkbox]:focus-visible {outline-offset:3px;}
.sigil-dt-row-headers:has(:disabled) {cursor:default;}
.sigil-dt-semantics p {margin-inline-start:calc(1.1rem + 9px);}
.sigil-dt-grid {display:grid;gap:8px;min-width:0;}
.sigil-dt-grid fieldset {display:grid;grid-template-columns:repeat(var(--dt-columns),minmax(0,1fr));align-items:start;gap:8px;margin:0;min-inline-size:0;padding:7px 10px 10px;border:1px solid var(--dt-line);border-radius:8px;}
.sigil-dt-grid fieldset:first-child {background:var(--dt-fill);}
.sigil-dt-grid legend {max-width:100%;padding-inline:4px;color:var(--dt-muted);font-weight:650;overflow-wrap:anywhere;}
.sigil-dt-grid legend:has(.sigil-dt-row-label) {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sigil-dt-row-label {color:var(--dt-text);}
.sigil-dt-cell-name {display:block;font-size:.85em;color:var(--dt-muted);overflow-wrap:anywhere;}
.sigil-dt-pages,.sigil-dt-shape,.sigil-dt-remove,.sigil-dt-notice {display:flex;align-items:center;flex-wrap:wrap;gap:8px;}
.sigil-dt-row-label-field {flex:0 1 14rem;}
.sigil-dt-row-label-field select {inline-size:100%;max-inline-size:100%;text-overflow:ellipsis;}
@media(max-width:520px) {.sigil-dt-row-label-field {flex-basis:100%;}}
.sigil-dt-shape {border-top:1px solid var(--dt-line);padding-top:12px;}
.sigil-data-table-dialog .sigil-dt-error {color:var(--dt-error);font-weight:600;overflow-wrap:anywhere;}
.sigil-dt-preview {overflow:auto;border:1px solid var(--dt-line);border-radius:7px;}
.sigil-dt-preview table {width:100%;border-collapse:collapse;table-layout:fixed;}
.sigil-dt-preview :is(th,td) {padding:6px 8px;text-align:start;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--dt-line);}
.sigil-dt-preview th {background:var(--dt-fill);}
.sigil-dt-preview thead td:first-child {width:4rem;}
.sigil-dt-dim,.sigil-dt-hint {font-size:.92em;color:var(--dt-muted);}
.sigil-dt-spreadsheet-modes {display:flex;flex-wrap:wrap;gap:4px;justify-self:start;max-inline-size:100%;padding:3px;border-radius:9px;background:var(--dt-fill);}
.sigil-data-table-dialog .sigil-dt-spreadsheet-modes button {border-color:transparent;background:transparent;}
.sigil-data-table-dialog .sigil-dt-spreadsheet-modes button[aria-pressed=true] {background:var(--dt-paper);border-color:var(--dt-edge);font-weight:650;}
.sigil-dt-paste-destination {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:8px;}
.sigil-dt-paste-destination[data-paste-mode=mapped] {grid-template-columns:minmax(0,18rem) minmax(0,12rem);}
.sigil-dt-paste-destination select {width:100%;text-overflow:ellipsis;}
.sigil-dt-paste-mapping {min-inline-size:0;border:1px solid var(--dt-line);border-radius:8px;background:var(--dt-fill);}
.sigil-dt-paste-mapping summary {padding:11px 12px;cursor:pointer;font-weight:650;border-radius:8px;}
.sigil-dt-paste-mapping summary:focus-visible {outline:2px solid var(--sigil-color-focus,var(--dt-accent));outline-offset:-2px;}
.sigil-dt-paste-mapping > div {display:grid;gap:6px;padding:0 12px 12px;}
.sigil-dt-paste-mapping label {grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:8px;}
.sigil-dt-paste-mapping label span {overflow-wrap:anywhere;}
.sigil-dt-paste-mapping select {width:100%;text-overflow:ellipsis;}
.sigil-dt-key-review ul {margin:0;padding:0;list-style:none;}
.sigil-dt-key-review li {display:grid;gap:2px;padding:8px 0;border-block-start:1px solid var(--dt-line);overflow-wrap:anywhere;}
.sigil-dt-key-review li span {color:var(--dt-muted);}
.sigil-dt-import-controls {display:grid;grid-template-columns:minmax(0,16rem) auto;justify-content:start;align-items:end;gap:6px 8px;}
.sigil-dt-import-controls p {grid-column:1/-1;}
.sigil-dt-import-controls select {width:100%;}
.sigil-dt-copy-bounds {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-dt-copy-bounds select {width:100%;text-overflow:ellipsis;}
.sigil-dt-copy-bounds p,.sigil-dt-paste-destination p {grid-column:1/-1;}
.sigil-data-table-dialog :is(.sigil-dt-copy-include,.sigil-dt-paste-check) {display:flex;flex-direction:row-reverse;justify-content:flex-end;align-items:center;gap:8px;min-height:44px;cursor:pointer;}
:is(.sigil-dt-copy-include,.sigil-dt-paste-check) input[type=checkbox] {margin:0;min-height:0;width:1.1rem;height:1.1rem;padding:0;accent-color:var(--dt-accent);}
:is(.sigil-dt-paste-view,.sigil-dt-copy-view) :is([role=status],.sigil-dt-error):empty {display:none;}
:is(.sigil-dt-paste-view,.sigil-dt-copy-view) :is(input,select,textarea)[aria-invalid=true] {border-color:var(--dt-error);}
.sigil-dt-preview caption {padding:6px 8px;text-align:start;font-size:.92em;color:var(--dt-muted);}
.sigil-dt-preview em {color:var(--dt-muted);}
.sigil-data-table-dialog :is([data-data-table-action=back],[data-data-table-action=copy-back],[data-data-table-action=sort-back],[data-data-table-action=duplicate-back],[data-data-table-action=fill-back],[data-data-table-action=find-back],[data-data-table-action=replace-back]) {margin-inline-end:auto;}
.sigil-dt-fill > p:first-child {font-weight:650;}
.sigil-dt-fill :is(input,select) {width:100%;}
.sigil-dt-fill input[aria-invalid=true] {border-color:var(--dt-error);}
.sigil-dt-fill details {background:var(--dt-fill);border:1px solid var(--dt-line);border-radius:8px;padding-inline:10px;}
.sigil-dt-fill summary {cursor:pointer;min-height:44px;padding-block:10px;font-weight:600;}
.sigil-dt-fill summary:focus-visible {outline:2px solid var(--dt-accent);outline-offset:-2px;}
.sigil-dt-fill details p {padding-block-end:10px;}
.sigil-dt-fill-groups {display:grid;gap:6px;padding:0 0 10px;margin:0;list-style:none;}
.sigil-dt-fill-groups li {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;padding:6px 8px;border-block-start:1px solid var(--dt-line);overflow-wrap:anywhere;}
.sigil-dt-fill-groups li > span {grid-column:1/-1;white-space:pre-wrap;}
.sigil-dt-fill-groups small {color:var(--dt-muted);}
.sigil-dt-fill-groups li[data-fill-change] {grid-template-columns:minmax(0,1fr);gap:6px;}
.sigil-dt-fill-comparison {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:0;}
.sigil-dt-fill-comparison div {min-inline-size:0;padding:6px 8px;border-radius:6px;background:var(--dt-paper);}
.sigil-dt-fill-comparison dt {color:var(--dt-muted);font-size:.86em;}
.sigil-dt-fill-comparison dd {margin:0;white-space:pre-wrap;}
.sigil-dt-fill-comparison dd > small {display:block;margin-block-start:4px;}
.sigil-data-table-dialog [data-data-table-action=arrange] {margin-inline-end:auto;}
.sigil-dt-arrange {display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);align-items:start;gap:12px 18px;}
.sigil-dt-arrange-toolbar,.sigil-dt-arrange-status {grid-column:1/-1;}
.sigil-dt-arrange-toolbar {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;}
.sigil-dt-arrange-tools {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-dt-arrange-axes {display:flex;gap:4px;justify-self:start;padding:3px;border-radius:9px;background:var(--dt-fill);}
.sigil-data-table-dialog :is([data-table-order-action=multi-select],[data-table-order-action=show-selected])[aria-pressed=true] {
  border-color:var(--dt-accent);background:var(--dt-fill);box-shadow:inset 0 -2px var(--dt-accent);
}
.sigil-dt-arrange-browser > [data-table-order-action=show-selected] {justify-self:start;}
.sigil-data-table-dialog .sigil-dt-arrange-axes button {padding-inline:16px;border-color:transparent;background:transparent;}
.sigil-data-table-dialog .sigil-dt-arrange-axes button[aria-pressed=true] {background:var(--dt-paper);border-color:var(--dt-edge);font-weight:650;}
.sigil-dt-arrange-browser {display:grid;min-width:0;gap:8px;}
.sigil-dt-arrange-browser {grid-column:1;}
.sigil-dt-arrange-context {font-weight:650;}
.sigil-dt-arrange-search {font-weight:600;}
.sigil-dt-arrange-search input {width:100%;font-weight:400;}
.sigil-dt-arrange-results,.sigil-dt-find-results {display:grid;gap:4px;margin:0;padding:0;list-style:none;}
.sigil-dt-arrange-results:empty {display:none;}
.sigil-data-table-dialog :is(.sigil-dt-arrange-results,.sigil-dt-find-results) button {display:grid;gap:2px;width:100%;text-align:start;overflow-wrap:anywhere;}
.sigil-data-table-dialog .sigil-dt-arrange-results button[aria-pressed=true] {border-color:var(--dt-accent);box-shadow:inset 3px 0 var(--dt-accent);background:var(--dt-fill);}
.sigil-dt-arrange-results button span,.sigil-dt-arrange-choice > span > span,.sigil-dt-find-results button span,.sigil-dt-arrange-summary-text {color:var(--dt-muted);font-size:.92em;overflow-wrap:anywhere;}
.sigil-data-table-dialog .sigil-dt-arrange-choice {display:flex;align-items:center;gap:8px;min-block-size:44px;padding:8px 10px;
  border:1px solid var(--dt-edge);border-radius:6px;background:var(--dt-paper);cursor:pointer;}
.sigil-dt-arrange-choice:has(input:checked) {border-color:var(--dt-accent);box-shadow:inset 3px 0 var(--dt-accent);}
.sigil-dt-arrange-choice > span {display:grid;min-inline-size:0;gap:2px;overflow-wrap:anywhere;}
.sigil-data-table-dialog .sigil-dt-arrange-choice input {flex:none;inline-size:1.1rem;block-size:1.1rem;min-block-size:0;margin:0;accent-color:var(--dt-accent);}
.sigil-dt-arrange-paging {display:flex;align-items:center;gap:8px;color:var(--dt-muted);font-size:.92em;}
.sigil-dt-arrange-paging p {flex:1;text-align:center;}
.sigil-dt-arrange-paging button {min-width:44px;font-size:1.2rem;}
.sigil-dt-arrange-summary {display:grid;min-width:0;gap:6px;padding:12px;border:1px solid var(--dt-line);border-radius:9px;background:var(--dt-fill);}
.sigil-dt-arrange-browser[hidden]+.sigil-dt-arrange-summary {grid-column:1/-1;}
.sigil-dt-arrange-summary h3 {margin:0;color:var(--dt-muted);font-size:.85em;font-weight:600;}
.sigil-dt-arrange-destination {display:grid;gap:4px;margin-top:4px;padding-top:8px;border-top:1px solid var(--dt-line);}
.sigil-dt-arrange-item-name {font-weight:650;}
.sigil-dt-arrange-actions {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:6px;}
.sigil-data-table-dialog .sigil-dt-arrange-actions :is([data-table-order-action=remove],[data-table-order-action=confirm-remove]) {color:var(--dt-error);}
.sigil-dt-arrange-status:empty {margin-block-start:-12px;}
.sigil-dt-sort {display:grid;gap:10px;min-width:0;}
.sigil-dt-sort-fields {display:grid;grid-template-columns:minmax(0,2fr) repeat(2,minmax(0,1fr));gap:8px;font-weight:600;}
.sigil-dt-sort-fields select {width:100%;font-weight:400;text-overflow:ellipsis;}
.sigil-dt-duplicates {display:grid;gap:10px;min-width:0;}
.sigil-dt-duplicate-fields {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));gap:8px;}
.sigil-dt-duplicate-fields select {width:100%;text-overflow:ellipsis;}
.sigil-dt-duplicate-summary {display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;}
.sigil-dt-show-referenced {justify-self:start;}
.sigil-dt-duplicate-results {display:grid;gap:6px;margin:0;padding:0;list-style:none;}
.sigil-dt-duplicate-results li {min-width:0;border:1px solid var(--dt-line);border-radius:8px;overflow-wrap:anywhere;}
.sigil-data-table-dialog .sigil-dt-duplicate-results label {
  grid-template-columns:auto minmax(0,1fr);align-items:center;min-block-size:44px;padding:6px 10px;gap:8px;cursor:pointer;
}
.sigil-dt-duplicate-results input[type=checkbox] {min-height:0;width:1.1rem;height:1.1rem;margin:0;accent-color:var(--dt-accent);}
.sigil-dt-duplicate-results small {display:block;color:var(--dt-muted);}
.sigil-dt-duplicate-results details {padding-inline:10px;border-block-start:1px solid var(--dt-line);}
.sigil-dt-duplicate-results summary {cursor:pointer;min-block-size:44px;padding-block:10px;color:var(--dt-muted);}
.sigil-dt-duplicate-results summary:focus-visible {outline:2px solid var(--dt-accent);}
.sigil-dt-duplicate-results dl {margin:0 0 10px;}
.sigil-dt-duplicate-results dt {font-weight:600;margin-block-start:6px;}
.sigil-dt-duplicate-results dd {margin:0;white-space:pre-wrap;}
.sigil-dt-sort-results {margin:0;padding:0;list-style:none;border:1px solid var(--dt-line);border-radius:8px;}
.sigil-dt-sort-results li {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:8px;padding:7px 10px;overflow-wrap:anywhere;}
.sigil-dt-sort-results li+li {border-top:1px solid var(--dt-line);}
.sigil-dt-sort-results li:nth-child(odd) {background:var(--dt-fill);}
.sigil-dt-sort-results li span {color:var(--dt-muted);}
.sigil-dt-find-filters {display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:10px;font-weight:600;}
.sigil-dt-find-filters:has(> label[hidden]) {grid-template-columns:minmax(0,1fr);}
.sigil-dt-find-filters select {width:100%;text-overflow:ellipsis;font-weight:400;}
.sigil-dt-find-actions {display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
.sigil-data-table-dialog .sigil-dt-find-blanks {display:flex;align-items:center;gap:6px;min-block-size:44px;cursor:pointer;}
.sigil-dt-find-blanks input[type=checkbox] {margin:0;min-block-size:0;padding:0;inline-size:1.1rem;block-size:1.1rem;accent-color:var(--dt-accent);}
.sigil-dt-find-more {justify-self:start;}
.sigil-dt-review {display:grid;gap:12px;min-inline-size:0;}
.sigil-dt-review-summary {font-weight:650;}
.sigil-dt-review > label {justify-self:start;}
.sigil-dt-review-results {display:grid;gap:8px;list-style:none;padding:0;margin:0;}
.sigil-dt-review-results li {display:grid;gap:6px;min-inline-size:0;padding:10px;border:1px solid var(--dt-line);border-radius:8px;overflow-wrap:anywhere;}
.sigil-dt-review-results dl {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:0;}
.sigil-dt-review-results dl > div {background:var(--dt-fill);border-radius:6px;padding:6px 8px;}
.sigil-dt-review-results dt {font-weight:600;color:var(--dt-muted);}
.sigil-dt-review-results dd {margin:2px 0 0;white-space:pre-wrap;}
.sigil-dt-review-actions,.sigil-dt-review-paging {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-dt-review-paging {justify-content:space-between;}
.sigil-data-table-dialog [data-data-table-action=review-back] {margin-inline-end:auto;}
.sigil-dt-find p:empty {display:none;}
.sigil-dt-find-results {max-height:min(46dvh,28rem);overflow:auto;overscroll-behavior:contain;scroll-padding-block:2px;}
.sigil-dt-find-results mark {background:#fff0af;color:#4b3500;}
.sigil-theme-dark .sigil-dt-find-results mark {background:#675227;color:#fff5c2;}
.sigil-dt-replace,.sigil-dt-replace-fields {display:grid;min-width:0;gap:8px;}
.sigil-dt-replace-fields {padding:10px;border:1px solid var(--dt-line);border-radius:8px;background:var(--dt-fill);}
.sigil-dt-replace-fields button {justify-self:start;}
.sigil-dt-replace-controls {display:flex;gap:6px;flex-wrap:wrap;}
.sigil-dt-replace-results {display:grid;gap:6px;max-height:min(54dvh,32rem);margin:0;padding:2px;overflow:auto;overscroll-behavior:contain;list-style:none;}
.sigil-dt-replace-results li {border:1px solid var(--dt-line);border-radius:8px;min-width:0;}
.sigil-dt-replace-results li label {display:flex;align-items:center;gap:8px;min-height:44px;padding:6px 10px;cursor:pointer;overflow-wrap:anywhere;}
.sigil-dt-replace-results input[type=checkbox] {flex:none;width:1.1rem;height:1.1rem;min-height:0;margin:0;accent-color:var(--dt-accent);}
.sigil-dt-replace-results dl {display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 8px;margin:0;padding:0 10px 8px;}
.sigil-dt-replace-results dt {color:var(--dt-muted);font-size:.9em;}
.sigil-dt-replace-results label small {color:var(--dt-muted);font-weight:400;}
.sigil-dt-replace-results dd {min-width:0;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;}
@media(max-width:620px) {
  .sigil-dt-grid-view {gap:8px;}
  .sigil-dt-address input {font-size:16px;}
  .sigil-dt-layout-controls {grid-template-columns:minmax(0,1fr);gap:6px;}
  .sigil-dt-grid fieldset {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-dt-arrange {grid-template-columns:minmax(0,1fr);}
  .sigil-dt-arrange-results {max-height:11.5rem;overflow:auto;overscroll-behavior:contain;scroll-padding-block:2px;}
  .sigil-dt-sort-fields {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-dt-sort-fields label:first-child {grid-column:1/-1;}
}
@media(max-width:400px) {
  .sigil-data-table-dialog {width:calc(100% - 12px);max-height:calc(100dvh - 12px);}
  .sigil-data-table-dialog :is(header,footer),.sigil-dt-body {padding:8px 10px;}
  .sigil-data-table-dialog .sigil-dt-arrange-toolbar:has([data-table-order-action=multi-select][aria-pressed=true]) .sigil-dt-arrange-axes button {padding-inline:11px;}
  .sigil-data-table-dialog footer:has([data-data-table-action=suspend]:not([hidden])) {
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));
  }
  .sigil-data-table-dialog footer:has([data-data-table-action=suspend]:not([hidden])) button {margin:0;overflow-wrap:anywhere;}
  .sigil-dt-history {display:grid;grid-column:1/-1;grid-template-columns:repeat(2,minmax(0,1fr));margin:0;}
  .sigil-dt-grid fieldset {grid-template-columns:minmax(0,1fr);}
  .sigil-dt-grid fieldset:first-child {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-dt-find-filters {grid-template-columns:1fr;}
  .sigil-data-table-dialog :is(textarea,input) {font-size:16px;}
  .sigil-dt-shape {display:grid;grid-template-columns:1fr 1fr;}
  .sigil-dt-import-controls {grid-template-columns:minmax(0,1fr) minmax(0,auto);}
  :is(.sigil-dt-import-controls,.sigil-dt-paste-mapping,.sigil-dt-paste-destination) select {font-size:16px;}
  .sigil-dt-paste-destination[data-paste-mode=mapped] {grid-template-columns:minmax(0,1fr);}
  .sigil-dt-paste-mapping label {grid-template-columns:minmax(0,4fr) minmax(0,6fr);}
  .sigil-dt-preview :is(th,td) {padding-inline:6px;}
  .sigil-dt-preview thead td:first-child {width:3.25rem;}
  .sigil-data-table-dialog footer:has([data-data-table-action=download-csv]:not([hidden])) {
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));
  }
  .sigil-data-table-dialog footer:has([data-data-table-action=download-csv]:not([hidden])) button {margin:0;}
}
`
