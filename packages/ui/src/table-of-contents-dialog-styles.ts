export const contentsDialogStyles = `
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) {
  --tc-bg:var(--sigil-color-surface,#fff);--tc-ink:var(--sigil-color-text,#172033);--tc-muted:var(--sigil-color-muted,#475569);--tc-line:var(--sigil-color-border,#cbd5e1);--tc-fill:var(--sigil-color-surface-2,#f3f5f8);--tc-accent:var(--sigil-color-accent,#4338ca);--tc-on-accent:white;
  box-sizing:border-box;inline-size:min(34rem,calc(100% - 24px));max-inline-size:100%;max-block-size:calc(100dvh - 24px);margin:auto;padding:0;overflow:hidden;border:1px solid var(--tc-line);border-radius:12px;background:var(--tc-bg);color:var(--tc-ink);font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 48px #0f172a48;
}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog).sigil-theme-dark {color-scheme:dark;--tc-bg:var(--sigil-color-surface,#1e293b);--tc-ink:var(--sigil-color-text,#f1f5f9);--tc-muted:var(--sigil-color-muted,#cbd5e1);--tc-line:var(--sigil-color-border,#64748b);--tc-fill:var(--sigil-color-surface-2,#263349);--tc-accent:var(--sigil-color-accent,#a5b4fc);--tc-on-accent:var(--sigil-color-bg,#101827);}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog)[open] {display:flex;flex-direction:column;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog)::backdrop {background:#0f172a70;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) :is(header,footer) {display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none;padding:8px 14px;flex-wrap:wrap;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) header {border-bottom:1px solid var(--tc-line);}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) footer {border-top:1px solid var(--tc-line);}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) :is(h2,h3,p,ul,ol) {margin:0;overflow-wrap:anywhere;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) h2 {font-size:1.15rem;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) h3 {font-size:1.04rem;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) :is(button,select,input:not([type=checkbox])) {box-sizing:border-box;min-inline-size:0;min-block-size:44px;border:1px solid var(--tc-line);border-radius:6px;padding:6px 10px;color:inherit;background:var(--tc-bg);font:inherit;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) :is(input[type=search],input[type=text],select) {width:100%;font-size:1rem;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) button {cursor:pointer;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) button:disabled {opacity:.55;cursor:default;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) button:is([data-toc-action=preview],[data-toc-action=insert],[data-toc-action=refresh]) {margin-inline-start:auto;background:var(--tc-accent);color:var(--tc-on-accent);border-color:transparent;font-weight:650;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) :is(input,select,button,summary):focus-visible,.sigil-toc-row:has(input:focus-visible) {outline:2px solid var(--sigil-color-focus,var(--tc-accent));outline-offset:-2px;}
.sigil-toc-body {min-height:0;overflow:auto;overscroll-behavior:contain;display:grid;gap:12px;align-content:start;padding:12px 14px;}
.sigil-toc-edit,.sigil-toc-review,.sigil-toc-field {display:grid;gap:5px;min-width:0;}
.sigil-toc-edit,.sigil-toc-review {gap:10px;}
.sigil-toc-options {display:grid;gap:8px;grid-template-columns:repeat(2,minmax(0,1fr));}
.sigil-toc-checklist,.sigil-toc-preview {padding:0;list-style:none;}
.sigil-toc-row {box-sizing:border-box;display:flex;align-items:center;gap:9px;min-height:44px;padding:6px;border-radius:4px;cursor:pointer;}
.sigil-toc-row:hover {background:var(--tc-fill);}
.sigil-toc-row:has(input:disabled) {cursor:default;color:var(--tc-muted);}
.sigil-toc-row input {margin:0;flex:none;width:18px;height:18px;accent-color:var(--tc-accent);}
.sigil-toc-row span {min-width:0;overflow-wrap:anywhere;}
.sigil-toc-checklist li,.sigil-toc-preview li {border-top:1px solid var(--tc-line);}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) small {display:block;color:var(--tc-muted);font-size:.86rem;overflow-wrap:anywhere;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) mark {background:#fff0ad;color:#332800;}
.sigil-toc-preview li {padding-block:7px;padding-inline-end:6px;overflow-wrap:anywhere;}
.sigil-toc-preview strong {color:var(--tc-accent);}
.sigil-toc-preview code {font-size:.85em;overflow-wrap:anywhere;}
.sigil-toc-preview details {color:var(--tc-muted);}
.sigil-toc-preview summary {min-height:44px;box-sizing:border-box;padding-block:12px;cursor:pointer;}
.sigil-toc-line {display:flex;align-items:center;gap:8px;justify-content:space-between;}
.sigil-toc-line > div {min-width:0;}
.sigil-toc-line button {flex:none;padding-inline:8px;color:var(--tc-accent);font-size:.9em;}
.sigil-toc-label-editor {display:grid;gap:6px;margin-block:6px;}
.sigil-toc-label-actions {display:flex;flex-wrap:wrap;gap:6px;}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) [data-toc-summary] {color:var(--tc-muted);}
:is(.sigil-toc-dialog,.sigil-toc-update-dialog) [hidden] {display:none;}
@media(max-width:480px){.sigil-toc-options {grid-template-columns:minmax(0,1fr);} :is(.sigil-toc-dialog,.sigil-toc-update-dialog) :is(header,footer),.sigil-toc-body{padding-inline:10px;}}
`
