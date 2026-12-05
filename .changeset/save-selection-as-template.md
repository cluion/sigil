---
'@cluion/sigil-core': minor
'@cluion/sigil-store-json': minor
'@cluion/sigil-ui': minor
'@cluion/sigil-blocks': minor
'@cluion/sigil-app': minor
'@cluion/sigil': minor
---

Save a selected component and its children as a named, categorized template, then find it in the block library to insert an independent copy. Retry a failed library refresh without writing the template again.

Update an existing template from the selected component. Compare the saved and revised layouts before updating. Future inserts use the revision and existing copies stay independent. Template stores can implement `updateIfCurrent` to reject a conflicting write.

Browse saved components in the template gallery. Identify same-name templates by their text or photos, compare desktop and mobile thumbnails, and search by excerpt, image description, or filename before inserting a copy.
