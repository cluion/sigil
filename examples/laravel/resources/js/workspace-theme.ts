/** Keep the host header in sync when the editor mounts, changes theme, or is removed. */
export function observeWorkspaceTheme(mount: HTMLElement): void {
  const workspace = mount.closest('.host-workspace')
  if (!workspace) return
  let editor: Element | null = null
  function refresh() {
    workspace?.classList.toggle('host-theme-dark', !!editor?.classList.contains('sigil-theme-dark'))
  }
  const classes = new MutationObserver(refresh)
  function watchEditor() {
    classes.disconnect()
    editor = mount.querySelector(':scope > .sigil-app')
    if (editor) classes.observe(editor, { attributes: true, attributeFilter: ['class'] })
    refresh()
  }
  new MutationObserver(watchEditor).observe(mount, { childList: true })
  watchEditor()
}
