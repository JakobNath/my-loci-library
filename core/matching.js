// Finding what the catalog already holds when a book is added: the same
// edition (a duplicate ISBN), and works that may be the same as the new
// book's (PLAN.md, "Batch add"). Nothing is ever linked automatically; these
// are only suggestions for a person to confirm.

import { normalizeForSearch } from './search.js';
import { surnameLast } from './contents.js';

// Titles compared without case, accents, punctuation or a leading article.
const titleKey = title => normalizeForSearch(title).replace(/^(the|a|an) /, '');

// The numbers in a title, Roman ones too: "Henry IV, Part 1" and "Part 2" are two works, however alike.
const numbersIn = title => normalizeForSearch(title).split(' ').filter(word => /^(\d+|[ivxlc]+)$/.test(word)).join(' ');

// How many letters must be added, dropped or changed to make one text the other.
function lettersApart(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

/**
 * Whether one title looks like the other corrected or written more fully
 * ("Alecestic" and "Alcestis"; "Phaedo" and "Phaedo, or On the Soul"), not
 * another work's: at most a quarter of the letters differ, or one begins the other.
 */
export function titlesAlike(a, b) {
  const [x, y] = [titleKey(a), titleKey(b)];
  if (!x || !y || numbersIn(a) !== numbersIn(b)) return false;
  if (`${x} `.startsWith(`${y} `) || `${y} `.startsWith(`${x} `)) return true;
  return lettersApart(x, y) <= Math.max(x.length, y.length) / 4;
}

/**
 * Editions already in the catalog with this ISBN, as their main ISBN or as
 * one of the others printed in them (a British ISBN beside the American).
 * @param {string} isbn 13 digits
 * @param {object[]} entries library entries (core/library.js)
 */
export function editionsWithIsbn(isbn, entries) {
  if (!isbn) return [];
  return entries.filter(entry => entry.edition.isbn === isbn || (entry.edition.otherIsbns || []).includes(isbn));
}

/**
 * Works that may be the same as a new book's: the same title (ignoring a
 * leading article), and, when both have authors, at least one author in
 * common under any form of their name.
 * @param {string} title
 * @param {string[]} authorNames names as found or typed
 * @param {{ worksById: Map, authorsById: Map }} library
 * @returns {object[]} work records
 */
export function suggestWorks(title, authorNames, library) {
  const key = titleKey(title);
  if (!key) return [];
  const names = new Set(authorNames.flatMap(name => [name, surnameLast(name)]).map(normalizeForSearch));
  const suggestions = [];
  for (const work of library.worksById.values()) {
    if (titleKey(work.title) !== key) continue;
    const forms = work.authors.flatMap(id => {
      const author = library.authorsById.get(id);
      return author ? [author.name, ...author.otherNames].map(normalizeForSearch) : [];
    });
    if (!names.size || !forms.length || forms.some(form => names.has(form))) suggestions.push(work);
  }
  return suggestions;
}

/**
 * "Possibly the same as…" (PLAN.md, "Anthologies"): works already in the
 * library that Wikidata names with the same item as a new work. They are only
 * offered: the new work's ID came from a search by its title, not from a
 * person, so nothing is joined until a person taps.
 * @param {Map<string, { wikidata: string }>} found Wikidata's answers, by the title asked
 * @param {Map<string, object>} worksById the library's works
 * @returns {Map<string, object>} the work already held, by the title asked
 */
export function sameWikidataWorks(found, worksById) {
  const held = new Map();
  for (const work of worksById.values()) if (work.wikidata && !work.trashed) held.set(work.wikidata, work);
  const same = new Map();
  for (const [title, answer] of found) if (answer && held.has(answer.wikidata)) same.set(title, held.get(answer.wikidata));
  return same;
}
