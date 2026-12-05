---
'@cluion/sigil-core': patch
'@cluion/sigil-ui': minor
'@cluion/sigil-app': minor
'@cluion/sigil': minor
---

Move a selected component between sections from the canvas or Layers menu. Keyboard and touch users can choose the destination and undo the move in a single step. The engine now preserves the document and history for invalid moves and keeps the rendered order in sync when reordering siblings.

Authors can search a sibling by its contents and switch between placing a move or copy before and after it. The preview shows the matching sibling on the chosen side, including when placing a group at the end of a section.
