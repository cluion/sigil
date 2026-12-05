---
'@cluion/sigil-core': minor
'@cluion/sigil-ui': minor
'@cluion/sigil-app': minor
'@cluion/sigil': minor
---

Copy a component directly into a chosen section and position. Studio and the embedded editor select the new copy for editing and preserve links between elements inside the copied component. Undo removes the copy in one step.

Select multiple siblings to move or copy in document order with one undo step. Links between the selected components follow their copies. Custom editors can use the optional engine methods `moveChildren` and `insertChildren` for atomic transfers.

Search sibling cards by their authored headings or excerpts, select matching components across the whole list, and review the selection to exclude individual cards before confirming.

Find a destination by its own heading and search its children to insert before a particular card. The placement preview shows the destination and the neighboring components in their proposed document order.
