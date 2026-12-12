export const cssDeclarationDialogStyles = `
.sigil-css-declaration-dialog {
  --st-bg:var(--sigil-color-surface,#fff);--st-text:var(--sigil-color-text,#0f172a);
  --st-soft:var(--sigil-color-surface-2,#f1f5f9);--st-accent:var(--sigil-color-accent,#4338ca);
  --st-muted:var(--sigil-color-muted,#475569);--st-line:var(--sigil-color-border,#cbd5e1);
  box-sizing:border-box;inline-size:min(34rem,calc(100% - 20px));max-block-size:calc(100dvh - 20px);
  color:var(--st-text);background:var(--st-bg);border:1px solid var(--st-line);border-radius:12px;
  padding:14px;overflow:auto;font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-css-declaration-dialog.sigil-theme-dark {color-scheme:dark;--st-bg:var(--sigil-color-surface,#1e293b);--st-text:var(--sigil-color-text,#f8fafc);--st-line:var(--sigil-color-border,#475569);--st-muted:var(--sigil-color-muted,#cbd5e1);--st-soft:var(--sigil-color-surface-2,#334155);--st-accent:var(--sigil-color-accent,#a5b4fc);}
.sigil-css-declaration-dialog::backdrop {background:#0f172a70;}
.sigil-css-declaration-dialog [hidden] {display:none!important;}
.sigil-css-declaration-dialog :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-css-declaration-dialog h2 {font-size:1.125rem;}
.sigil-css-declaration-dialog label {display:grid;gap:4px;font-weight:600;min-inline-size:0;}
.sigil-css-declaration-dialog :is(textarea,input,select) {box-sizing:border-box;inline-size:100%;min-inline-size:0;padding:8px;color:inherit;background:var(--st-soft);border:1px solid var(--st-line);border-radius:7px;font:16px/1.5 var(--sigil-font-mono,monospace);}
.sigil-css-declaration-dialog textarea {min-block-size:9rem;resize:vertical;}
.sigil-css-declaration-dialog [data-css-dialog-scope] {color:var(--st-muted);margin-block-end:12px;}
.sigil-css-declaration-dialog [role=alert] {color:var(--sigil-color-danger,#b42318);margin-block-start:8px;}
.sigil-css-declaration-dialog.sigil-theme-dark [role=alert] {color:#fda4af;}
.sigil-css-declaration-dialog footer {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;margin-block-start:10px;}
.sigil-css-declaration-dialog button {box-sizing:border-box;min-block-size:44px;padding:6px 10px;color:inherit;background:var(--st-bg);border:1px solid var(--st-line);border-radius:6px;font:inherit;cursor:pointer;}
.sigil-css-declaration-dialog button:disabled,.sigil-css-declaration-dialog button[aria-disabled=true] {opacity:.5;cursor:default;}
.sigil-css-declaration-dialog [data-css-dialog-primary] {background:var(--st-accent);color:var(--sigil-color-on-accent,#fff);font-weight:650;}
.sigil-css-declaration-dialog.sigil-theme-dark [data-css-dialog-primary] {color:#111827;}
.sigil-css-declaration-dialog :is(button,textarea,input,select):focus-visible {outline:2px solid var(--sigil-color-focus,var(--st-accent));outline-offset:-2px;}
`
