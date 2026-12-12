---
'@cluion/sigil-ui': minor
---

Show the dragged component and exact destination beside the pointer for canvas moves and block-library drags. Keep scrolling at the canvas edge while the pointer rests there. Cancel drags with Escape and clear visual guides when the interaction ends.

On touch devices, drag selected components from the toolbar handle, tap it for the destination picker, and swipe the canvas to scroll.

Drag layer names directly in the desktop tree to reorder them or place them inside a container. The tree scrolls while dragging at its edge and reveals the moved layer after drop.

Move existing components directly between the desktop canvas and Layers. Drop cues follow the pointer across both surfaces, and the destination keeps focus after the move.

Drag a new block from the library directly to a layer or container. Studio temporarily shows Layers next to the canvas during the drag and focuses the inserted layer after drop.

Select multiple sibling layers directly in the tree, then drag the group or choose a destination with the Move selected command. The group keeps document order and moves as one undoable action.

Duplicate selected layers in place with one action, or copy them to a destination. The new group stays selected and links between the copied layers follow their new anchors.
