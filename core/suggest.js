// The names offered while a box is typed in: those the catalog already uses,
// so a place, publisher or tag keeps one spelling. ui/suggest.js shows them.

import { normalizeForSearch } from './search.js';

const MOST_OFFERED = 6; // more would push the next box off a phone's screen
const COMMON_LANGUAGES = ['English', 'Latin', 'Greek', 'German', 'Hebrew', 'French'];

/**
 * The names in use, by what a box holds (its data-suggest). Places are listed
 * by level, "location0" (Place) to "location3" (Shelf).
 * @param {{ entries: object[], authorsById: Map<string, object>, worksById: Map<string, object> }} library
 * @returns {Record<string, string[]>} each list in alphabetical order
 */
export function namesInUse(library) {
  const names = { authors: [], publishers: [], places: [], series: [], sets: [], languages: [...COMMON_LANGUAGES], categories: [], tags: [] };
  for (let level = 0; level < 4; level++) names[`location${level}`] = [];
  // Several publishers are kept in one field ("Harvard University Press; William Heinemann").
  const parts = text => String(text || '').split(';').map(part => part.trim());
  for (const author of library.authorsById.values()) names.authors.push(author.name);
  for (const work of library.worksById.values()) {
    names.languages.push(work.originalLanguage);
    names.categories.push(work.category);
    names.tags.push(...work.tags);
  }
  for (const { edition, copies } of library.entries) {
    names.publishers.push(...parts(edition.publisher));
    names.places.push(...parts(edition.place));
    names.series.push(edition.series);
    names.sets.push(edition.set);
    names.languages.push(...edition.languages);
    for (const copy of copies) copy.location.slice(0, 4).forEach((part, level) => names[`location${level}`].push(part));
  }
  for (const list of Object.keys(names)) {
    names[list] = [...new Set(names[list].filter(Boolean))].sort((a, b) => a.localeCompare(b));
  }
  return names;
}

/**
 * The names to offer for what is typed so far: those starting with it first,
 * then those with a later word starting with it. A name spelled the same but
 * for capitals or accents is offered too ("living room" finds "Living Room").
 * An empty box offers its list only when the whole of it is short.
 * @param {string} typed
 * @param {string[]} names
 * @param {string} [separator] ";" or "," in a box holding several names: only the last is completed
 * @returns {string[]}
 */
export function suggestionsFor(typed, names, separator = '') {
  const parts = (separator ? typed.split(separator) : [typed]).map(part => part.trim());
  const current = parts.pop();
  const taken = new Set(parts.map(normalizeForSearch));
  const free = names.filter(name => name !== current && !taken.has(normalizeForSearch(name)));
  if (!current) return free.length <= MOST_OFFERED ? free : [];
  const wanted = normalizeForSearch(current);
  if (!wanted) return [];
  const starts = free.filter(name => normalizeForSearch(name).startsWith(wanted));
  const inside = free.filter(name => !starts.includes(name) && normalizeForSearch(name).includes(` ${wanted}`));
  return [...starts, ...inside].slice(0, MOST_OFFERED);
}

/**
 * A box's text once a name is chosen: the name in place of what was being
 * typed, after the names already given.
 */
export function withSuggestion(typed, name, separator = '') {
  const given = separator ? typed.slice(0, typed.lastIndexOf(separator) + 1).trim() : '';
  return given ? `${given} ${name}` : name;
}
