// What sits by an original-date box on every screen that has one: the
// working-date rule as one line, with "Unusual case?" opening the cases it does
// not settle by itself, each with an example; "Revised later?" for a work's
// final edition and the text a book prints; and a "Search the web" link that
// opens the browser on a question about the date (PLAN.md, "Original dates").
// The browser does the search; the app sends nothing anywhere.

import { escapeHtml } from '../core/html.js';
import { webSearchUrl } from '../core/date-search.js';
import { revisionProblem } from '../core/dating.js';
import { helpHtml } from './field-help.js';

// The working-date rule (PLAN.md, "Which date is the working date") in one line, above every date box.
const WORKING_DATE_RULE = 'When it first came out. If it was never printed in the author\'s lifetime, when it was written.';

// The cases the line leaves open: the date to use, and a work with that date as it would be typed
// (after: what follows it in the example).
export const UNUSUAL_CASES = [
  { work: 'First printed after the author died', date: 'When it was written.', title: 'Sanditon', typed: '1817', after: ', not 1925' },
  { work: 'Came out in parts', date: 'The years of its first edition, from the first part to the last.', title: 'Grimm\'s tales', typed: '1812–15' },
  { work: 'Rewritten later', date: 'The first version. The final one goes in "Revised later?".', title: 'Calvin\'s Institutes', typed: '1536', after: ', revised 1559' },
  { work: 'A speech or sermon', date: 'When it was given.', title: 'Luther\'s Invocavit Sermons', typed: '1522' },
  { work: 'A play', date: 'When it was first performed, or when it was written if nobody knows.', title: 'Oedipus the King', typed: 'c. 429 BC' },
  { work: 'A letter', date: 'The date on it.', title: 'Bonhoeffer\'s letters from prison', typed: '1943–45', after: ', not 1951' },
  { work: 'Ancient or medieval', date: 'When it was written, as scholars date it.', title: 'Augustine\'s Confessions', typed: 'c. 397–400' },
  { work: 'Nobody knows exactly', date: 'A range of years or a century is enough.', title: 'The Iliad', typed: '8th c. BC' },
];

/** The rule line above a date box, with "Unusual case?" folding out the rest. */
export function dateRuleHtml() {
  const casesHtml = UNUSUAL_CASES.map(item => `<li><strong>${escapeHtml(item.work)}</strong><span>${escapeHtml(item.date)}</span>`
    + `<small><cite>${escapeHtml(item.title)}</cite>: ${escapeHtml(item.typed + (item.after || ''))}</small></li>`).join('');
  return `<div class="date-rule"><p class="preview">${escapeHtml(WORKING_DATE_RULE)}</p>`
    + `<details class="unusual"><summary>Unusual case?</summary><ul>${casesHtml}</ul></details></div>`;
}

/**
 * The line under a date box for a date later than the author's death
 * (core/people.js, laterPrintingNote), kept hidden while there is nothing to say.
 * @param {string} note
 */
export function dateNoteHtml(note) {
  return `<p class="help-text" data-date-note${note ? '' : ' hidden'}>${escapeHtml(note)}</p>`;
}

/** Change that line as the date is typed. @param {HTMLElement} area the step or card the box is in */
export function showDateNote(area, note) {
  const line = area.querySelector('[data-date-note]');
  line.textContent = note;
  line.hidden = !note;
}

/**
 * "Revised later?" under a date box (format 7): the final edition's date of a
 * work its author revised, and which text of it this book prints. Folded away
 * unless filled, so a plain book shows one line. A problem (a date that cannot
 * be read, or a revision with no first date) shows under the box.
 * @param {{ first?: string, revised?: string, version?: string }} values the first date as typed, and the two boxes
 * @param {{ revisedName?: string, versionName?: string, askVersion?: boolean }} [names] the boxes' names on the screen;
 *   askVersion: false where the book holds the work but the screen does not ask its text
 */
export function revisedHtml({ first = '', revised = '', version = '' }, { revisedName = 'revised', versionName = 'version', askVersion = true } = {}) {
  const problem = revised ? revisionProblem(first, revised) : '';
  const revisedHelp = helpHtml('revised');
  const versionHelp = helpHtml('version');
  const versionHtml = askVersion ? `<label class="field"><span class="field-label">This book prints${versionHelp.button}</span>`
    + `<input name="${versionName}" value="${escapeHtml(version)}" placeholder="final edition, 1857" autocomplete="off" data-version-box>${versionHelp.text}</label>`
    + `<div class="chips"><button type="button" class="chip" data-action="version-chip" data-value="first">The first text</button>`
    + `<button type="button" class="chip" data-action="version-chip" data-value="final">The final text</button></div>` : '';
  return `<details class="revised"${revised || version ? ' open' : ''}><summary>Revised later? Final edition's year</summary>`
    + `<label class="field"><span class="field-label">Final edition's year${revisedHelp.button}</span>`
    + `<input name="${revisedName}" value="${escapeHtml(revised)}" placeholder="1857" autocomplete="off" data-revised-box>${revisedHelp.text}`
    + `<span class="preview${problem ? ' is-problem' : ''}" data-revised-problem>${escapeHtml(problem)}</span></label>${versionHtml}</details>`;
}

/**
 * A tap on "The first text" or "The final text": the box beside them says
 * which, with the final edition's year when it is typed ("final edition, 1857").
 * The screen is not drawn again, so nothing typed is lost.
 * @param {HTMLElement} button the chip tapped
 */
export function useVersionChip(button) {
  const box = button.closest('.revised');
  const year = box.querySelector('[data-revised-box]').value.trim();
  box.querySelector('[data-version-box]').value = button.dataset.value === 'final' ? ['final edition', year].filter(Boolean).join(', ') : 'first edition';
}

/**
 * The link, in a new tab. Screens whose title or names can be retyped
 * refresh its address on click (refreshSearchLink), so it asks about what is
 * in the boxes at that moment.
 * @param {string} question from core/date-search.js
 * @param {string} kind "work" or "contents", for the screen's click handler
 * @param {string} label the link's words
 */
export function searchLinkHtml(question, kind = 'work', label = 'Search the web') {
  return `<a class="link search-web" data-search-web="${kind}" href="${escapeHtml(webSearchUrl(question))}" target="_blank" rel="noopener">${escapeHtml(label)}</a>`;
}

/** Point a link at a new question; called just before the browser follows it. */
export function refreshSearchLink(link, question) {
  link.href = webSearchUrl(question);
}
