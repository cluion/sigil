---
'@cluion/sigil-core': minor
'@cluion/sigil-ui': minor
'@cluion/sigil-app': minor
'@cluion/sigil': minor
---

Name and copy page anchors from the editor. Renaming an anchor updates local links and structured HTML and ARIA references in one undo step. SDK hosts can inspect and rename anchors or remove authored HTML attributes through the engine.

Copy a section link from the selected component. Authors can reuse an existing anchor or name a new one, preview the exact address, and copy it manually when clipboard access is unavailable. Hosts can provide a reader-facing page URL to enable copying the full address.

Inspect the links and HTML or ARIA attributes that refer to a selected anchor. Search by source or section and jump to the exact component, including links inside collapsed disclosures and device-specific content.
