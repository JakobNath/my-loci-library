// The contents box (Add and Edit book), one work per line. A printed contents
// page pasted into it is tidied as it goes in (core/contents.js), so page numbers
// and dotted leaders never have to be deleted by hand. Each paste goes on its
// own lines, so a list running over several pages is pasted a page at a time.
// A line under the box says how it was read, so an author or a date taken for
// part of a title is seen before saving.

import { escapeHtml } from '../core/html.js';
import { contentsSummary, tidyPastedContents } from '../core/contents.js';

/** The line under a contents box, inside the box's label. */
export function contentsReadHtml(text) {
  return `<span class="preview" data-contents-read>${escapeHtml(contentsSummary(text))}</span>`;
}

/**
 * Look after any `textarea[data-tidy-paste]` inside the element.
 * @param {HTMLElement} container
 */
export function wireContentsBox(container) {
  container.addEventListener('input', event => {
    if (!event.target.matches('textarea[data-tidy-paste]')) return;
    const line = event.target.closest('label').querySelector('[data-contents-read]');
    if (line) line.textContent = contentsSummary(event.target.value);
  });
  container.addEventListener('paste', event => {
    const box = event.target;
    if (!box.matches || !box.matches('textarea[data-tidy-paste]')) return;
    const text = event.clipboardData ? event.clipboardData.getData('text/plain') : '';
    if (!text) return; // nothing readable: the browser pastes as it would
    event.preventDefault();
    const before = box.value.slice(0, box.selectionStart);
    const glue = before && !before.endsWith('\n') ? '\n' : '';
    // A line pasted above another stays a line of its own, unless it only begins that one ("Plato" before " — Crito").
    const after = box.value.slice(box.selectionEnd);
    const below = (!before || glue || before.endsWith('\n')) && after && !/^[\s—–|-]/.test(after) ? '\n' : '';
    box.setRangeText(glue + tidyPastedContents(text) + below, box.selectionStart, box.selectionEnd, 'end');
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
