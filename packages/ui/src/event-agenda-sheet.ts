const styles = `
.sigil-agenda-sheet { --agenda-border:var(--sigil-color-border-strong,#94a3b8);
  --agenda-paper:var(--sigil-color-surface,#fff); --agenda-text:var(--sigil-color-text,#172033);
  --agenda-muted:var(--sigil-color-muted,#475569); --agenda-accent:var(--sigil-color-accent,#4f46e5);
  --agenda-on-accent:#fff; --agenda-error:var(--sigil-color-danger,#a1251b);
  position:fixed; inset:0 auto 0 var(--agenda-center,50%); transform:translateX(-50%); margin:auto 0;
  inline-size:min(34rem,calc(100% - 20px),var(--agenda-width,100%)); max-inline-size:100%;
  max-block-size:calc(100dvh - 20px); box-sizing:border-box; padding:0; overflow:hidden;
  background:var(--agenda-paper); color:var(--agenda-text); border:1px solid var(--agenda-border);
  border-radius:12px; box-shadow:0 14px 48px #0f172a40; font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); }
.sigil-agenda-sheet.sigil-theme-dark { color-scheme:dark;
  --agenda-paper:var(--sigil-color-surface,#1e293b); --agenda-text:var(--sigil-color-text,#f1f5f9);
  --agenda-muted:var(--sigil-color-muted,#cbd5e1); --agenda-accent:var(--sigil-color-accent,#a5b4fc);
  --agenda-on-accent:#101827; --agenda-error:#fda4af; }
.sigil-agenda-sheet::backdrop { background:#0f172a70; }
.sigil-agenda-sheet[open] { display:flex; flex-direction:column; }
.sigil-agenda-sheet [hidden] { display:none; }
.sigil-agenda-sheet :is(h2,h3,p,ol) { margin:0; }
.sigil-agenda-sheet h2 { padding:12px 14px 8px; font-size:1.15rem; }
.sigil-agenda-sheet h3 { font:inherit; font-weight:650; }
.sigil-agenda-sheet-body { padding:8px 14px 12px; display:grid; gap:8px; overflow:auto; min-block-size:0; overscroll-behavior:contain; }
.sigil-agenda-sheet p { overflow-wrap:anywhere; color:var(--agenda-muted); }
.sigil-agenda-sheet [role=status]:empty { display:none; }
.sigil-agenda-sheet .sigil-agenda-import-error { color:var(--agenda-error); }
.sigil-agenda-sheet :is(input,textarea,button) { color:inherit; background:var(--agenda-paper);
  font:inherit; box-sizing:border-box; border:1px solid var(--agenda-border); border-radius:6px; }
.sigil-agenda-sheet textarea { inline-size:100%; min-block-size:72px; padding:8px; resize:vertical; font-size:16px; }
.sigil-agenda-sheet textarea[aria-invalid=true] { border-color:var(--agenda-error); }
.sigil-agenda-sheet :is(button,input,textarea):focus-visible { outline:2px solid var(--agenda-accent); outline-offset:1px; }
.sigil-agenda-sheet button { min-block-size:44px; padding:6px 10px; cursor:pointer; }
.sigil-agenda-sheet button:disabled { opacity:.55; cursor:default; }
.sigil-agenda-sheet .sigil-agenda-sheet-primary { background:var(--agenda-accent); color:var(--agenda-on-accent); border-color:transparent; }
.sigil-agenda-sheet-checkbox,.sigil-agenda-import-pages label { display:flex; align-items:center; gap:7px; min-block-size:44px; }
.sigil-agenda-sheet ol { padding-inline-start:1.6rem; }
.sigil-agenda-sheet li { padding:6px 0; border-block-end:1px solid var(--agenda-border); overflow-wrap:anywhere; white-space:pre-wrap; }
.sigil-agenda-sheet li p { margin-block-start:3px; }
.sigil-agenda-import-pages,.sigil-agenda-sheet footer { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
.sigil-agenda-import-pages { justify-content:space-between; }
.sigil-agenda-import-pages input { inline-size:3.2em; min-block-size:44px; text-align:center; font-size:16px; }
.sigil-agenda-sheet footer { padding:8px 14px; border-block-start:1px solid var(--agenda-border); justify-content:flex-end; }
`

export function mountAgendaSheet(
  dialog: HTMLDialogElement,
  trigger: HTMLElement,
  signal: AbortSignal,
) {
  const doc = trigger.ownerDocument
  const host = trigger.closest<HTMLElement>('.sigil-app,.sigil-sdk')
  const style = doc.createElement('style')
  style.textContent = styles
  dialog.classList.add('sigil-agenda-sheet')
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  dialog.prepend(style)
  ;(host ?? doc.body).append(dialog)
  function fit() {
    if (!host) return
    const rect = host.getBoundingClientRect()
    const left = Math.max(0, rect.left)
    const right = Math.min(
      doc.documentElement.clientWidth || doc.defaultView!.innerWidth,
      rect.right,
    )
    if (right <= left) return
    dialog.style.setProperty('--agenda-width', Math.max(1, right - left - 20) + 'px')
    dialog.style.setProperty('--agenda-center', (left + right) / 2 + 'px')
  }
  const observer = host && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null
  if (host) observer?.observe(host)
  doc.defaultView?.addEventListener('resize', fit, { signal })
  fit()
  signal.addEventListener('abort', () => observer?.disconnect(), { once: true })
}
