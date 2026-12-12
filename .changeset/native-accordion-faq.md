---
'@cluion/sigil-blocks': minor
'@cluion/sigil-ui': minor
'@cluion/sigil-app': minor
'@cluion/sigil': minor
---

Add the accordion FAQ to the marketing block library. Authors can add questions and edit their answers in the inspector. Preview and downloaded HTML use native `details` and `summary` elements that readers can open with a pointer or keyboard.

Hosts can build a group with `blockAccordionFAQ()` or insert one question with `blockFAQItem()`. The existing `blockFAQ()` still exports the fully visible definition list.

Paste question and answer columns from a spreadsheet or paste a plain-text FAQ draft. Authors can review the pairs, correct incomplete rows, and append the batch in one undoable edit. Multiline questions and answers retain their line breaks in the editor and exported page.

Search existing questions and answers, distinguish identical titles by their answer excerpts, and step through the original matches while editing. Returning to the list restores the search. Undoing a single FAQ text edit preserves open answers on the canvas.

Move the selected question to a numbered position or find another question by its answer and place it before or after that question. The preview shows the neighbouring answers. The move keeps the question selected and can be undone in one step.
