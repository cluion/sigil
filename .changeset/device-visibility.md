---
'@cluion/sigil-core': minor
'@cluion/sigil-ui': minor
'@cluion/sigil-app': minor
'@cluion/sigil': minor
'@cluion/sigil-store-json': patch
---

Choose which devices show a component in Studio and embedded editors. Device visibility survives saving and HTML export while preserving the component's Grid or Flex layout. Find hidden components by device in Layers. Hosts can read the optional `ComponentNode.hiddenOn` field or call `isHiddenOnDevice(node, device)` to check the node's own visibility setting.
