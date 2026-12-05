---
'@cluion/sigil-core': minor
'@cluion/sigil-ui': minor
'@cluion/sigil-app': minor
'@cluion/sigil': minor
---

Navigate from a selected component to any enclosing section using the editor's component path. Compact layouts provide a touch-friendly path picker. Custom shells can mount the same navigation with `createSelectionPath` and synchronize it with canvas preview using `onModeChange`.

Authors can also move back and forward between recently selected components from the path or the command palette. The canvas, layers, and inspector follow each selection. A command may return false when an operation cannot finish, including when text composition is still in progress.

The Recent selections picker lets authors search previously visited components by name, parent path, or section heading, including components visited before starting a new navigation branch.
