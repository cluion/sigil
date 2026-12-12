---
'@cluion/sigil-ui': minor
'@cluion/sigil-app': minor
'@cluion/sigil': minor
---

Reuse images already on the page when choosing a native or shortcode image. Search by layer name, alternative text, or filename and see how often each source appears. The app also supports inserting an image at the end of the page on mobile. Custom editors can supply an optional asset store alongside page images.

Inspect full-size photos from the media library or page search results before choosing one. Browse matching photos, compare a candidate with the current image, or inspect its original pixels. Returning to the results restores focus to the photo you last inspected. Undoing a native image source change keeps open disclosures on the canvas expanded.

Select or drop multiple photos to upload them to the media library in order. Review individual results, retry a failed file, or stop waiting files while keeping completed uploads. Browse the photos from this upload before applying one to the page.

Create a responsive photo album at the end of a Studio page. Select photos across sources or start with a batch of uploads, arrange their order, and add individual captions and alternative text before inserting the album in one undoable edit. Custom media pickers can enable the same workflow with `onInsertGallery`.

Add, edit, or remove a native figure’s caption from the selected photo’s settings in Studio and the embedded editor. The field preserves multiline drafts when the host rejects a change and checks for concurrent edits before applying it.

Reorder a saved photo album from the selected image in Studio or the embedded editor. Search captions, alternative text and filenames, recognize photos by their canvas thumbnails, and move whole figures in one undoable edit with the selection still on the photo. Hosts can open this workflow with `reorder-album-photos`.

Add photos after a selected album photo in Studio or the embedded editor. Review the destination, captions and order before applying the batch in one undoable edit. If the source image changes, review the updated position without re-entering the new captions.
