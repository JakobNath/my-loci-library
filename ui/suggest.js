// Names already used, offered as buttons under the box being typed in. The
// browser's own suggestion list (<datalist>) is not used: on iPhones it can
// cover the box, so nothing else can be typed there
// (docs/decisions/screens.md, 23 December 2026).

import { escapeHtml } from '../core/html.js';
import { namesInUse, suggestionsFor, withSuggestion } from '../core/suggest.js';

const TEXT_BOX = 'input:not([type="checkbox"]):not([type="radio"]), textarea';

/**
 * A box's attributes for offering names.
 * @param {string} list a list of core/suggest.js, namesInUse
 * @param {string} [separator] ";" or "," when the box holds several names
 */
export function suggestAttributesHtml(list, separator = '') {
  return ` data-suggest="${escapeHtml(list)}"${separator ? ` data-separator="${escapeHtml(separator)}"` : ''}`;
}

/**
 * The names of a list as the catalog has them, gathered when a box first asks
 * and again only when the library has changed.
 * @param {{ library: object }} state
 * @returns {(list: string) => string[]}
 */
export function catalogNames(state) {
  let library = null;
  let names = {};
  return list => {
    if (state.library !== library) {
      library = state.library;
      names = namesInUse(library);
    }
    return names[list];
  };
}

/**
 * Offer names under every box of a form that asks for them. The buttons stay
 * until another box is typed in, not just until this one is left: taking them
 * away as a button below is tapped would move that button from under the finger.
 * @param {HTMLElement} container a form or area made new each time its screen is drawn
 * @param {(list: string) => string[]} namesFor the names of a list
 */
export function wireSuggestions(container, namesFor) {
  let shown = null;

  function showFor(box) {
    if (shown) shown.remove();
    shown = null;
    if (!box.dataset.suggest) return;
    const names = suggestionsFor(box.value, namesFor(box.dataset.suggest), box.dataset.separator);
    if (!names.length) return;
    const chipsHtml = names.map(name => `<button type="button" class="chip" data-suggestion="${escapeHtml(name)}">${escapeHtml(name)}</button>`).join('');
    shown = document.createElement('span');
    shown.className = 'chips suggestions';
    shown.innerHTML = `${chipsHtml}`;
    box.after(shown);
  }

  container.addEventListener('focusin', event => { if (event.target.matches(TEXT_BOX)) showFor(event.target); });
  container.addEventListener('input', event => { if (event.target.matches(TEXT_BOX)) showFor(event.target); });
  // The cursor stays in the box while a name is tapped, so a phone's keyboard does not close and open again.
  container.addEventListener('mousedown', event => { if (event.target.dataset.suggestion) event.preventDefault(); });
  container.addEventListener('click', event => {
    const name = event.target.dataset.suggestion;
    if (!name) return;
    event.preventDefault();
    const box = shown.previousElementSibling;
    box.value = withSuggestion(box.value, name, box.dataset.separator);
    box.focus();
    // As if typed: the screen notices the change, and the names are offered afresh.
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
