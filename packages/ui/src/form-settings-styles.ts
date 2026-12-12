export const formSettingsStyles = `
.sigil-form-settings-dialog {
  box-sizing:border-box; inline-size:min(30rem,calc(100% - 24px)); max-block-size:calc(100dvh - 24px);
  padding:clamp(12px,3vw,20px); overflow:auto; overscroll-behavior:contain;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1)); border-radius:12px;
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));
  color:var(--sigil-color-text,var(--chrome-text,#172033));
  box-shadow:0 16px 56px #0f172a40; font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-form-settings-dialog {
  color-scheme:dark; --form-submission-on-accent:var(--chrome-on-accent,#0f172a);
}
.sigil-form-settings-dialog::backdrop { background:#0f172a70; }
.sigil-form-settings-dialog :is(h2,p) { margin:0; overflow-wrap:anywhere; }
.sigil-form-settings-dialog h2 { font-size:1.16rem; }
.sigil-form-settings-dialog :is(form,label,section):not([hidden]) { display:grid; gap:8px; min-inline-size:0; }
.sigil-form-settings-dialog label:not([hidden]) { gap:4px; }
.sigil-form-settings-dialog label:has(input[type=checkbox]) {
  display:flex; gap:8px; align-items:center; min-block-size:44px;
}
.sigil-form-settings-dialog :is(input:not([type=checkbox]),select,button) {
  box-sizing:border-box; min-inline-size:0; min-block-size:44px; padding:5px 10px;
  border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
  color:inherit; background:var(--sigil-color-surface,var(--chrome-surface,#fff)); font:inherit;
}
.sigil-form-settings-dialog :is(input:not([type=checkbox]),select) { inline-size:100%; font-size:1rem; }
.sigil-form-settings-dialog :is(input,select,button):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:2px;
}
.sigil-form-settings-dialog footer { display:flex; flex-wrap:wrap; gap:8px; justify-content:flex-end; }
.sigil-form-settings-dialog button[type=submit]:not(:disabled) {
  background:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
  color:var(--sigil-color-on-accent,var(--form-submission-on-accent,#fff)); border-color:transparent;
}
.sigil-form-settings-dialog button:disabled { opacity:.55; }
.sigil-form-settings-dialog [role=status]:empty { display:none; }
`
