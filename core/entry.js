// Turning what a person typed in the entry form into records: new authors
// and works where needed, the edition, and its copy. For an existing book,
// only the fields that changed are stamped, so merging stays precise.

import { newRecord, withField } from './records.js';
import { parseDating, isRevised, opinionsOf, revisedDating, workingDating, revisionProblem, NEEDS_FIRST_DATE } from './dating.js';
import { parseContentsLines, contentsLine, typedNames, surnameLast } from './contents.js';
import { normalizeForSearch } from './search.js';
import { trashRecord } from './trash.js';
import { titlesAlike } from './matching.js';

/**
 * An ISBN as 13 digits, from what was typed or scanned (ISBN-10 is converted).
 * @returns {string|null} null when there is no valid ISBN in the text
 */
export function isbn13(text) {
  const plain = String(text ?? '').toUpperCase().replace(/[^0-9X]/g, '');
  if (/^\d{13}$/.test(plain)) return plain;
  if (!/^\d{9}[\dX]$/.test(plain)) return null;
  const body = '978' + plain.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(body[i]) * (i % 2 ? 3 : 1);
  return body + ((10 - (sum % 10)) % 10);
}

/**
 * An ISBN found in what was typed or pasted: an ISBN itself, or a link to a
 * printed book on Amazon, whose address carries the ISBN-10 ("/dp/0199540144").
 * Nothing is fetched: the link is only read. Kindle links ("/dp/B0...") and
 * short links (a.co/...) carry no ISBN.
 * @returns {string|null} 13 digits, or null
 */
export function isbnInText(text) {
  const link = String(text ?? '').match(/\/(?:dp|gp\/product|product)\/([0-9]{9}[0-9X])(?=[/?#]|$)/i);
  if (link) return isbn13(link[1]);
  return /^[\d\sX-]+$/i.test(String(text ?? '').trim()) ? isbn13(text) : null;
}

/**
 * The other ISBNs typed for an edition ("0 434 99012 4; 978…"): separated by
 * ";" or ",", each as 13 digits, without repeats or the edition's own ISBN.
 * @param {string} text
 * @param {string|null} isbn the edition's own ISBN, 13 digits
 * @returns {{ isbns: string[], problems: string[] }}
 */
export function otherIsbnsFromText(text, isbn) {
  const isbns = [];
  const problems = [];
  for (const part of String(text ?? '').split(/[;,]/).map(item => item.trim()).filter(Boolean)) {
    const read = isbn13(part);
    if (!read) problems.push(`"${part}" is not an ISBN (10 or 13 digits).`);
    else if (!hasValidCheckDigit(part)) problems.push(`"${part}" is not an ISBN: its last digit does not fit. Check it against the book.`);
    else if (read !== isbn && !isbns.includes(read)) isbns.push(read);
  }
  return { isbns, problems };
}

/**
 * Whether an ISBN's last digit fits the others, which catches most slips in
 * typing or in a catalog ("0785615477" for "0758615477" on an Open Library record).
 * @param {string} text 10 or 13 digits, with or without spaces and hyphens
 */
export function hasValidCheckDigit(text) {
  const plain = String(text ?? '').toUpperCase().replace(/[^0-9X]/g, '');
  let sum = 0;
  if (/^\d{13}$/.test(plain)) {
    for (let i = 0; i < 13; i++) sum += Number(plain[i]) * (i % 2 ? 3 : 1);
    return sum % 10 === 0;
  }
  if (!/^\d{9}[\dX]$/.test(plain)) return false;
  for (let i = 0; i < 10; i++) sum += (plain[i] === 'X' ? 10 : Number(plain[i])) * (10 - i);
  return sum % 11 === 0;
}

/**
 * The year an edition was first printed, as typed ("1912"; the copyright
 * page's "First published 1912").
 * @returns {{ year: number|null, problem: string|null }}
 */
export function firstPrintedFromText(text) {
  const plain = String(text ?? '').trim();
  if (!plain) return { year: null, problem: null };
  // A printed book's year: four digits from the age of printing on.
  if (!/^\d{4}$/.test(plain)) return { year: null, problem: `"${plain}" is not a year for "First edition's year" (such as 1912).` };
  return { year: Number(plain), problem: null };
}

/**
 * What is wrong with the year typed for an edition or printing: a slip such
 * as "20003" would otherwise be saved as it stands.
 * @param {string|number|null} text
 * @returns {string|null} null when it is empty or a year of four digits
 */
export function editionYearProblem(text) {
  const plain = String(text ?? '').trim();
  return !plain || /^\d{4}$/.test(plain) ? null : `"${plain}" is not a year for "Year of this edition or printing" (such as 1991).`;
}

/**
 * A height typed in centimeters, as the millimeters the catalog keeps.
 * @param {string} text "24.5"; a decimal comma is read too
 * @returns {{ mm: number|null, problem: string|null }} both null when the box is empty
 */
export function heightFromCm(text) {
  const plain = String(text ?? '').trim();
  if (!plain) return { mm: null, problem: null };
  const mm = Math.round(Number(plain.replace(',', '.')) * 10);
  // No book here is a meter tall: a larger number is millimeters typed by mistake.
  if (!(mm > 0 && mm < 1000)) return { mm: null, problem: `"${plain}" is not a height in centimeters (such as 24.5).` };
  return { mm, problem: null };
}

/**
 * An edition's publishers and places as rows, one per publisher, for the
 * "Title page and copyright page" step. Several publishers are kept in the
 * one text field, in order, with "; " between them ("Harvard University
 * Press; William Heinemann" with "Cambridge, MA; London").
 * @param {string|null} publisher
 * @param {string|null} place
 * @returns {{ publisher: string, place: string }[]} at least one row
 */
export function publisherRows(publisher, place) {
  const split = text => String(text ?? '').split(';').map(part => part.trim());
  const publishers = split(publisher);
  const places = split(place);
  const count = Math.max(publishers.length, places.length);
  return Array.from({ length: count }, (_, i) => ({ publisher: publishers[i] || '', place: places[i] || '' }));
}

/**
 * The rows joined back into the edition's two fields, in the same order. A
 * row without a place gives none, so "; London" is never written.
 * @param {{ publisher: string, place: string }[]} rows
 * @returns {{ publisher: string, place: string }}
 */
export function publishersFromRows(rows) {
  const join = values => values.map(value => value.trim()).filter(Boolean).join('; ');
  return { publisher: join(rows.map(row => row.publisher)), place: join(rows.map(row => row.place)) };
}

const key = text => normalizeForSearch(text);
const textOrNull = text => String(text ?? '').trim() || null;

/**
 * Datings from the form's rows, read with the date parser.
 * @returns {{ datings: object[], problems: string[] }}
 */
export function datingsFromRows(rows) {
  const datings = [];
  const problems = [];
  for (const row of rows) {
    if (!row.text.trim()) continue;
    const read = parseDating(row.text);
    if (!read.ok) { problems.push(read.problem); continue; }
    // A final revised edition (kind "revised", format 7) is never the working dating.
    datings.push({ ...read.dating, kind: row.kind || null, note: row.note || '', working: row.kind === 'revised' ? false : !!row.working });
  }
  const opinions = datings.filter(dating => !isRevised(dating));
  if (opinions.length && opinions.filter(dating => dating.working).length !== 1) {
    opinions.forEach((dating, i) => { dating.working = i === 0; });
  }
  if (datings.length && !opinions.length) problems.push(NEEDS_FIRST_DATE);
  return { datings, problems };
}

/**
 * A work's datings with its final revised edition as typed in the "Revised
 * later?" box: added, changed, or (an empty box) taken away. The other
 * datings are kept. Undefined (a form with no such box) keeps the revision as it is.
 * @param {object[]} datings the work's other datings, as they will be saved
 * @param {string|undefined} text the final edition's date as typed
 * @param {object|null} old the revision the work had, kept with its note when the text is unchanged
 * @returns {{ datings: object[], problems: string[] }}
 */
export function withRevision(datings, text, old) {
  const others = datings.filter(dating => !isRevised(dating));
  // Without a first date a revision means nothing, so clearing the date takes it too.
  if (text === undefined) return { datings: old && others.length ? [...others, old] : others, problems: [] };
  const typed = String(text).trim();
  if (!typed) return { datings: others, problems: [] };
  if (!others.length) return { datings: others, problems: [NEEDS_FIRST_DATE] };
  if (old && old.text === typed) return { datings: [...others, old], problems: [] };
  const read = parseDating(typed);
  if (!read.ok) return { datings: others, problems: [revisionProblem(others[0].text, typed)] };
  return { datings: [...others, { ...read.dating, kind: 'revised', note: '', working: false }], problems: [] };
}

// Change a record field by field, stamping only what differs.
function update(record, values, now) {
  let result = record;
  for (const [name, value] of Object.entries(values)) {
    if (JSON.stringify(result[name]) !== JSON.stringify(value)) result = withField(result, name, value, now);
  }
  return result;
}

// The people named in a form, as author records: one already in the catalog
// with that name or name form, or a new one, added to `records` when first named.
function authorMatcher(authors, records, { newId, now }) {
  const known = new Map();
  for (const author of authors) for (const name of [author.name, ...author.otherNames]) known.set(key(name), author.id);
  // "Tolstoy, Leo" is the Leo Tolstoy already held; one not held is kept as typed.
  const idOf = name => known.get(key(name)) ?? known.get(key(surnameLast(name)));
  const authorIds = names => names.map(name => name.trim()).filter(Boolean).map(name => {
    if (!idOf(name)) {
      const author = newRecord('author', newId(), now, { name });
      records.push(author);
      known.set(key(name), author.id);
    }
    return idOf(name);
  });
  // An author's own name spelled another way ("Søren" for "Soren", "J. R. R." for "J.R.R.") on a book
  // of theirs is a correction, and corrects the author everywhere; typed all in small letters it is only quick typing.
  const respell = (names, heldIds) => {
    for (const name of names.map(text => text.trim())) {
      const author = authors.find(record => heldIds.includes(record.id) && record.name !== name && name !== name.toLowerCase() && key(record.name) === key(name));
      if (author && !records.some(record => record.id === author.id)) records.push(withField(author, 'name', name, now));
    }
  };
  // The names of a box: "Karl Marx and Friedrich Engels" is two, unless an author of that whole name is held.
  const namesIn = names => names.flatMap(name => (idOf(name) ? [name] : typedNames(name)));
  return { idOf, authorIds, respell, namesIn };
}

/**
 * What is wrong with a place typed in its four boxes: one left empty before a
 * filled one, which would move the later ones up (a Case saved as the Room).
 * @param {string[]} parts place, room, case and shelf as typed
 * @returns {string|null}
 */
export function locationProblem(parts) {
  const names = ['Place', 'Room', 'Case', 'Shelf'];
  const typed = parts.map(part => String(part ?? '').trim());
  const last = typed.findLastIndex(Boolean);
  const gap = typed.findIndex((part, i) => !part && i < last);
  return gap === -1 ? null : `${names[gap]} is empty while ${names[last]} is filled in. Fill in ${names[gap]} too (any name will do), or empty the boxes after it.`;
}

// A contents box read back, one work per line. A line left as the form wrote it
// (contentsLine) stands for the work it was written for and is not read again:
// "George Orwell — 1984" would read as a work called "George Orwell".
function linesOfBox(text, works, written) {
  const free = new Set(works);
  return text.split(/\r?\n/).flatMap(line => {
    const work = [...free].find(item => written(item) === line.trim());
    if (!work) return parseContentsLines(line);
    free.delete(work);
    return [{ author: null, title: work.title, date: null, translator: null, work }];
  });
}

// Which of a book's works each contents line stands for, when the book is
// edited. Title and authors together come first, so two works with one title
// (Sophocles' and Euripides' Electra) stay apart; a line whose author was
// changed is then found by its title, and one whose title was corrected by its
// likeness to the old one, so the work keeps its date, language and tags. Each work is taken once.
// `standsFor`: the one work a book held stood for the whole of it, so no line is that work corrected.
function worksForLines(lines, works, sameAuthors, standsFor) {
  const free = new Set(works.filter(work => !lines.some(line => line.work === work)));
  const take = test => {
    const work = [...free].find(test);
    if (work) free.delete(work);
    return work;
  };
  const exact = lines.map(line => line.work || take(work => key(work.title) === key(line.title) && sameAuthors(work, line)));
  const titled = lines.map((line, i) => exact[i] || take(work => key(work.title) === key(line.title)));
  return standsFor ? titled : lines.map((line, i) => titled[i] || take(work => titlesAlike(work.title, line.title)));
}

// The form has no box for pieces (the short items of a known set's volume),
// so an edit carries them through where they stood: before the first work, or
// after the work they followed. A piece the lines made again is not repeated.
function withOldPieces(contents, oldContents) {
  const made = new Set(contents.filter(entry => entry.piece).map(entry => key(entry.piece.title)));
  const after = new Map();
  let anchor = null;
  for (const entry of oldContents) {
    if (entry.work) { anchor = entry.work; continue; }
    if (!entry.piece || made.has(key(entry.piece.title))) continue;
    after.set(anchor, [...(after.get(anchor) || []), entry]);
  }
  if (!after.size) return contents;
  const result = [...(after.get(null) || [])];
  after.delete(null);
  for (const entry of contents) {
    result.push(entry);
    if (entry.work && after.has(entry.work)) {
      result.push(...after.get(entry.work));
      after.delete(entry.work);
    }
  }
  for (const pieces of after.values()) result.push(...pieces);
  return result;
}

// A work's datings with its working dating changed to the date typed on its
// contents line. The dating's note and kind, and any other datings, are kept.
function withWorkingDate(work, text, problems) {
  const working = workingDating(work);
  if (working && working.text === text) return work.datings;
  const reading = datingsFromRows([{ text, working: true, note: working ? working.note : '', kind: working ? working.kind : null }]);
  problems.push(...reading.problems);
  if (!reading.datings.length) return work.datings;
  return working ? work.datings.map(dating => (dating === working ? reading.datings[0] : dating)) : reading.datings;
}

/** A copy's value history without the entries of the given dates. */
export function valueHistoryWithout(history, dates) {
  return history.filter(point => !dates.includes(point.date));
}

/**
 * A wishlist item from its small form (PLAN.md, "Wishlist"): new, or the
 * existing item with only what changed stamped.
 * @param {{ title: string, subtitle?: string, authors?: string, translator?: string, publisher?: string, isbn?: string, notes?: string }} form
 *   authors: names separated by ";"
 * @param {object|null} existing
 * @returns {{ record: object|null, problems: string[] }}
 */
export function wishFromForm(form, existing, { newId, now }) {
  const text = value => String(value ?? '').trim();
  if (!text(form.title)) return { record: null, problems: ['A wishlist item needs a title.'] };
  const values = {
    title: text(form.title),
    subtitle: text(form.subtitle) || null,
    authors: text(form.authors).split(';').map(name => name.trim()).filter(Boolean),
    contributors: typedNames(form.translator).map(name => ({ name, role: 'translator' })),
    publisher: text(form.publisher) || null,
    isbn: isbn13(form.isbn) || text(form.isbn) || null,
    notes: text(form.notes),
  };
  if (existing) {
    // Other contributors (an editor, say) are kept; only the translator comes from the form.
    values.contributors = [...existing.contributors.filter(person => person.role !== 'translator'), ...values.contributors];
    return { record: update(existing, values, now), problems: [] };
  }
  return { record: newRecord('wishlist', newId(), now, values), problems: [] };
}

/**
 * The entry form's starting values for a wishlist item just bought: its
 * details, and its note on the new copy (PLAN.md, "Wishlist").
 */
export function formFromWish(wish) {
  return {
    edition: { title: wish.title, subtitle: wish.subtitle, contributors: wish.contributors, publisher: wish.publisher, isbn: wish.isbn, otherIsbns: [], languages: [], medium: 'physical', images: wish.images },
    authorsText: wish.authors.join('; '),
    notes: wish.notes,
  };
}

// The people named for a book: two names in one box ("Pevear and Volokhonsky") are two people; one saved as it stands is let be.
function contributorsOf(people, old) {
  return people.filter(person => person.name.trim()).flatMap(person => (old.some(other => other.name === person.name)
    ? [person] : typedNames(person.name).map(name => ({ ...person, name }))));
}

/**
 * Build the records for one book from the form.
 * @param {object} form the values typed (see ui/edit.js for its shape); contentsLines, from the add
 *   screen's cards, gives the contents already read: { author, title, date, translator } for each work
 * @param {{ edition: object, copy: object|null, works: object[] }|null} existing the book being edited, or null for a new one
 * @param {{ newId: () => string, now: string, today: string, authors: object[], works?: Map<string, object>, setWorks?: object[], usedElsewhere?: (workId: string) => boolean }} context
 *   works: every work by ID, needed when form.workId or form.sameWorks links the book to existing works;
 *   setWorks: the works of our other volumes of the same known set (form.knownWorks), so a work
 *   spanning volumes stays one work;
 *   sets: every set's own record, so a set title typed links the book to it;
 *   usedElsewhere: whether another book holds a work, so a work this book no longer lists is
 *   trashed only when nothing else holds it (without it, nothing is trashed)
 * @returns {{ records: object[], editionId: string|null, problems: string[] }}
 */
export function recordsFromForm(form, existing, context) {
  const { newId, now, today, authors } = context;
  const problems = [];
  const records = [];
  if (!form.title.trim()) problems.push('A title is needed.');
  const isbn = form.isbn.trim() ? isbn13(form.isbn) : null;
  if (form.isbn.trim() && !isbn) problems.push(`"${form.isbn}" is not an ISBN (10 or 13 digits).`);
  // An ISBN already saved on the book is let be, so a book stored before this
  // check can still be edited.
  const isUnchanged = Boolean(existing) && isbn === existing.edition.isbn;
  if (isbn && !isUnchanged && !hasValidCheckDigit(form.isbn)) problems.push(`"${form.isbn}" is not an ISBN: its last digit does not fit. Check it against the book.`);
  // A year already saved is let be, like the ISBN.
  const yearProblem = existing && String(form.year) === String(existing.edition.year ?? '') ? null : editionYearProblem(form.year);
  if (yearProblem) problems.push(yearProblem);
  // The first printing, the other ISBNs (format 6) and the height. A form without their boxes
  // (undefined) leaves them as they are, so an edit elsewhere never clears them.
  const printing = {};
  if (form.firstPrinted !== undefined) {
    const read = firstPrintedFromText(form.firstPrinted);
    if (read.problem) problems.push(read.problem);
    printing.firstPrinted = read.year;
  }
  if (form.otherIsbns !== undefined) {
    const read = otherIsbnsFromText(form.otherIsbns, isbn);
    problems.push(...read.problems);
    printing.otherIsbns = read.isbns;
  }
  // A height a person typed is a measure; one left as it was shown keeps its source.
  if (form.heightCm !== undefined) {
    const read = heightFromCm(form.heightCm);
    if (read.problem) problems.push(read.problem);
    if (read.mm !== (existing ? existing.edition.height : null)) {
      Object.assign(printing, { height: read.mm, heightSource: read.mm ? 'measured' : null });
    }
  }

  const { idOf, authorIds, respell, namesIn } = authorMatcher(authors, records, { newId, now });
  const bookAuthors = namesIn(form.authors);

  // Works: one for a single book, or one per contents line for an anthology.
  const oldWorks = existing ? existing.works : [];
  const oldContents = existing ? existing.edition.contents : [];
  // The contents entry a work already has keeps its translator, pages and extent through an edit.
  const entryFor = (workId, fresh) => oldContents.find(entry => entry.work === workId) || fresh;
  let contents;
  // Ticked as holding several works but not listed yet: saved as one book that
  // waits for its contents (contentsToCome, below), so an edit made for another
  // reason is never held up by a missing list.
  // The add screen gives each work's parts as they stand on its card (form.contentsLines).
  const nameOf = new Map(authors.map(author => [author.id, author.name]));
  const written = work => contentsLine(work, work.authors.map(id => nameOf.get(id) || ''), (oldContents.find(entry => entry.work === work.id) || {}).translator || null);
  const lines = form.contents === null ? [] : form.contentsLines || linesOfBox(form.contents, oldWorks.length > 1 ? oldWorks : [], written);
  if (lines.length || (form.contents !== null && oldWorks.length > 1)) {
    contents = [];
    // A line naming no author takes the book's one author, from the form with a box for it above the
    // list (form.authorForWorks); the add screen has none, since it asks on each work's card.
    const namesOn = line => typedNames(line.author || form.authorForWorks);
    // A book holding one work and nothing else had that work's authors, language, category and tags in
    // the form's own boxes, so they are taken from there.
    const heldOne = oldContents.length === 1;
    const heldValues = heldOne ? { originalLanguage: form.work.originalLanguage || null, category: form.work.category || null, tags: form.work.tags } : {};
    const sameAuthors = (work, line) => {
      const ids = namesOn(line).map(idOf);
      return ids.length === work.authors.length && ids.every(id => work.authors.includes(id));
    };
    const matches = worksForLines(lines, oldWorks, sameAuthors, heldOne && oldWorks.some(work => work.title === existing.edition.title));
    // The works of a known set's volume (core/known-sets.js), when the contents came from its list.
    const knownSet = form.knownWorks || { set: '', works: [] };
    // A work's own translator: chosen for it while adding (form.workTranslators, where a row left at
    // "Not known" means none), else typed on its line ("— trans. Edward Sittler"), else the known set's list's.
    const translatorOf = (line, listed) => {
      const chosen = (form.workTranslators || []).find(row => key(row.title) === key(line.title) && (row.author === undefined || key(row.author) === key(line.author || '')));
      if (chosen) return chosen.translator || null;
      return line.translator || (listed && listed.translator) || null;
    };
    // A work already held takes the date given now only when it has none yet; its own is never replaced here.
    const noteOf = (line, listed) => (listed && line.date === listed.date ? `from the ${knownSet.set} list` : '');
    const dateIfNone = (work, line, listed) => {
      if (work.datings.length || !line.date) return;
      const reading = datingsFromRows([{ text: line.date, working: true, note: noteOf(line, listed) }]);
      problems.push(...reading.problems);
      if (reading.datings.length) records.push(withField(work, 'datings', reading.datings, now));
    };
    for (const [i, line] of lines.entries()) {
      const match = matches[i];
      if (line.work) { contents.push(entryFor(line.work.id)); continue; }
      // What was given for this work alone (its card while adding). Matched by title and, when the row
      // names one, author: Sappho's and Alcaeus's "Fragments" are two works.
      const own = (form.workDetails || []).find(row => key(row.title) === key(line.title) && (row.author === undefined || key(row.author) === key(line.author || ''))) || {};
      // A line still as the list gives it takes the list's details; a line a person changed is saved as typed.
      const listed = knownSet.works.find(item => key(item.title) === key(line.title) && key(item.author) === key(line.author || ''));
      if (listed && listed.piece) {
        const piece = { title: line.title, author: line.author || null, originalTitle: listed.originalTitle || null, date: line.date || null };
        contents.push({ work: null, piece, extent: 'complete', translator: translatorOf(line, listed), version: null, pages: listed.pages || null, cite: false });
        continue;
      }
      // A work the list puts in several volumes (Gibbon, the Summa) is one work: a later volume links to the
      // work an earlier volume of the same set made, and leaves its datings as they are.
      const inSet = listed && !match
        && (context.setWorks || []).find(work => key(work.title) === key(line.title) && sameAuthors(work, line));
      if (inSet) {
        dateIfNone(inSet, line, listed);
        contents.push({ work: inSet.id, piece: null, extent: 'complete', translator: translatorOf(line, listed), version: textOrNull(own.version), pages: listed.pages || null, cite: false });
        continue;
      }
      // A line a person joined to a work already held ("Possibly the same as…", form.sameWorks:
      // work IDs by the line's title) links to that work and leaves it as it is.
      const joined = form.sameWorks && !match
        && context.works && context.works.get(form.sameWorks[key(line.title)]);
      if (joined) {
        dateIfNone(joined, line, listed);
        contents.push({ work: joined.id, piece: null, extent: 'complete', translator: translatorOf(line, listed), version: textOrNull(own.version), pages: (listed && listed.pages) || null, cite: false });
        continue;
      }
      const ids = authorIds(namesOn(line));
      const note = noteOf(line, listed);
      const fresh = { work: null, piece: null, extent: 'complete', translator: translatorOf(line, listed), version: null, pages: (listed && listed.pages) || null, cite: false };
      if (match) {
        // A work the book already holds: only what the line changed is changed.
        respell(namesOn(line), match.authors);
        const datings = line.date ? withWorkingDate(match, line.date, problems) : match.datings;
        const work = update(match, { title: line.title, authors: heldOne && !line.author ? authorIds(bookAuthors) : ids, datings, ...heldValues }, now);
        if (work !== match) records.push(work);
        // A translator the line names replaces the old one; a line without one keeps it
        // (it is cleared on "Works in this book", so an edit never loses one by accident).
        const old = entryFor(work.id, { ...fresh, work: work.id });
        contents.push(listed ? { ...fresh, work: work.id } : { ...old, translator: fresh.translator || old.translator });
        continue;
      }
      // A new work in a collection takes the language, category and tags asked once for the whole book,
      // and from a known set's list its own original title and language. What was given for this work
      // alone (its card while adding, form.workDetails) comes first.
      const reading = line.date ? datingsFromRows([{ text: line.date, working: true, note }]) : { datings: [], problems: [] };
      // The final revised edition given on the card, beside the first (format 7).
      const revision = own.revised ? withRevision(reading.datings, own.revised, null) : { datings: reading.datings, problems: [] };
      problems.push(...reading.problems, ...revision.problems.map(problem => `${line.title}: ${problem}`));
      const values = { title: line.title, authors: ids, ...(revision.datings.length ? { datings: revision.datings } : {}) };
      const originalTitle = (own.originalTitle || '').trim() || (listed && listed.originalTitle) || '';
      const shared = {
        originalLanguage: own.originalLanguage || (listed && listed.originalLanguage) || form.work.originalLanguage || null,
        category: form.work.category || null, tags: form.work.tags,
        ...(originalTitle ? { originalTitle } : {}),
      };
      const work = newRecord('work', newId(), now, { ...values, ...shared });
      records.push(work);
      contents.push({ ...fresh, work: work.id, version: textOrNull(own.version) });
    }
    if (!contents.length) problems.push(`The contents box is empty, which would take this book's ${oldWorks.length} works out of the catalog. List them again, one per line.`);
    contents = withOldPieces(contents, oldContents);
  } else if (form.workId && context.works) {
    // A person confirmed "same work as ...": link to it, and give it a
    // dating only if it has none yet (an existing dating is never replaced here).
    const work = context.works.get(form.workId);
    if (!work) problems.push('The work chosen to link to is no longer in the catalog.');
    else {
      const reading = datingsFromRows(form.work.datings);
      const revision = withRevision(reading.datings, form.work.revised, null);
      problems.push(...reading.problems, ...revision.problems);
      if (!work.datings.length && revision.datings.length) records.push(withField(work, 'datings', revision.datings, now));
      contents = [{ work: work.id, piece: null, extent: 'complete', translator: null, version: textOrNull(form.version), pages: null, cite: false }];
    }
  } else if (existing && !oldWorks.length && oldContents.some(entry => entry.piece)) {
    // A volume of pieces only has no work to edit; its contents stay as they are.
    contents = oldContents;
  } else {
    const reading = datingsFromRows(form.work.datings);
    const old = oldWorks.length === 1 ? oldWorks[0] : null;
    // The final revised edition has its own box; a form without it (undefined) keeps the work's.
    const revision = withRevision(reading.datings, form.work.revised, old ? revisedDating(old) : null);
    problems.push(...reading.problems, ...revision.problems);
    // The form has no box for the work's own title. It follows the book's title while the two
    // were the same; a work with its own title ("Confessions", shared by two books) keeps it.
    const isShared = Boolean(old && context.usedElsewhere && context.usedElsewhere(old.id));
    const ownTitle = old && (isShared || old.title !== existing.edition.title) ? old.title : '';
    if (old) respell(bookAuthors, old.authors);
    const values = {
      title: form.work.title || ownTitle || form.title.trim(), authors: authorIds(bookAuthors),
      originalTitle: form.work.originalTitle || null, originalLanguage: form.work.originalLanguage || null,
      datings: revision.datings, category: form.work.category || null, tags: form.work.tags,
    };
    const work = old ? update(old, values, now) : newRecord('work', newId(), now, values);
    if (work !== old) records.push(work);
    const entry = entryFor(work.id, { work: work.id, piece: null, extent: 'complete', translator: null, version: null, pages: null, cite: false });
    // Which text of the work this book prints (format 7); a form without the box keeps it.
    contents = withOldPieces([form.version === undefined ? entry : { ...entry, version: textOrNull(form.version) }], oldContents);
  }
  if (problems.length) return { records: [], editionId: null, problems };
  // A work this book no longer lists goes to the trash, unless another book holds it too
  // (turning a book into a collection used to leave its first work behind, unused).
  const usedElsewhere = context.usedElsewhere || (() => true);
  const listed = new Set(contents.map(entry => entry.work));
  for (const work of oldWorks) {
    if (!listed.has(work.id) && !work.trashed && !usedElsewhere(work.id)) records.push(trashRecord(work, today, now));
  }

  const editionValues = {
    title: form.title.trim(), subtitle: form.subtitle || null, contents,
    // Said to hold several works, until two are listed or the box is unticked (format 8).
    // A volume its set's own list gives one work (Luther's Works 1) is listed in full.
    contentsToCome: form.contents !== null && contents.length < 2 && !(contents.length && form.knownWorks && form.knownWorks.works.length === 1),
    contributors: contributorsOf(form.contributors, existing ? existing.edition.contributors : []),
    publisher: form.publisher || null, place: form.place || null, year: form.year ? Number(form.year) : null,
    editionStatement: form.editionStatement || null,
    series: form.series || null, seriesNumber: form.seriesNumber || null, set: form.set || null, volume: form.volume || null,
    isbn, languages: form.languages, pages: form.pages || null, medium: form.medium, logosId: form.logosId || null,
    ...printing,
    // "Various translators" (format 7); a form without the choice leaves it as it is.
    ...(form.variousTranslators !== undefined ? { variousTranslators: Boolean(form.variousTranslators) } : {}),
  };
  // The link to a set's own record: given when adding a volume of a set with
  // one, kept when editing, and dropped when the set's title is changed to
  // another set's, since the volume then belongs elsewhere.
  if (form.setRecord !== undefined) editionValues.setRecord = form.setRecord || null;
  else if (existing && (form.set || null) !== existing.edition.set) {
    const set = form.set && (context.sets || []).find(record => key(record.title) === key(form.set));
    editionValues.setRecord = set ? set.id : null;
  }
  const edition = existing ? update(existing.edition, editionValues, now) : newRecord('edition', newId(), now, editionValues);
  if (!existing || edition !== existing.edition) records.push(edition);

  const copyForm = form.copy;
  const placeProblem = locationProblem(copyForm.location);
  if (placeProblem) return { records: [], editionId: null, problems: [placeProblem] };
  const value = copyForm.value === '' ? null : Number(copyForm.value);
  const oldCopy = existing && existing.copy;
  // Entries ticked for deletion in the form go first (PLAN.md: "history can be deleted").
  let history = valueHistoryWithout(oldCopy ? oldCopy.valueHistory : [], copyForm.dropHistory || []);
  if (value !== null && (!oldCopy || oldCopy.value !== value)) {
    // One value per day: a second change today replaces today's entry.
    history = [...history.filter(point => point.date !== today), { date: today, value }];
  }
  const copyValues = {
    binding: copyForm.binding || null, material: copyForm.material || null, extras: copyForm.extras || [],
    location: copyForm.location.filter(Boolean), acquired: copyForm.acquired || null,
    price: copyForm.price === '' ? null : Number(copyForm.price), value, valueHistory: history,
    markings: copyForm.markings, notes: copyForm.notes, status: copyForm.status,
    ...(copyForm.shelfOrder !== undefined ? { shelfOrder: copyForm.shelfOrder || null } : {}),
  };
  // Shelf orders of two shelves say nothing about each other: a copy put elsewhere goes last there.
  if (oldCopy && copyForm.shelfOrder === undefined && copyValues.location.join('\n') !== oldCopy.location.join('\n')) copyValues.shelfOrder = null;
  const copy = oldCopy ? update(oldCopy, copyValues, now) : newRecord('copy', newId(), now, { ...copyValues, edition: edition.id, added: today });
  if (copy !== oldCopy) records.push(copy);
  return { records, editionId: edition.id, problems };
}

/**
 * Another copy of an edition already in the catalog ("You already have this
 * edition. Add another copy?").
 * @returns {object} the new copy record
 */
export function anotherCopy(editionId, copyForm, { newId, now, today }) {
  return newRecord('copy', newId(), now, {
    edition: editionId, added: today, binding: copyForm.binding || null, material: copyForm.material || null, extras: copyForm.extras || [],
    location: copyForm.location.filter(Boolean),
    shelfOrder: copyForm.shelfOrder || null, acquired: copyForm.acquired || null, notes: copyForm.notes || '', status: 'owned',
  });
}

// A volume label written in Roman numerals ("IV"), as on many older sets.
const ROMAN_LABEL = /^[IVXLC]+$/;

/**
 * The volumes of a set, pasted one per line ("Adding a set"): "7 Plato",
 * "8 Aristotle I", "I/1 The Doctrine of the Word of God". The first word is
 * the volume label when it holds a digit or is a Roman numeral; a line with
 * no such word is a title without a label.
 * @param {string} text
 * @param {string} setTitle the title for a line that is only a label ("31": "Luther's Works, vol. 31")
 * @returns {{ volume: string, title: string }[]}
 */
export function volumesFromLines(text, setTitle) {
  return String(text ?? '').split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    // "Vol. 1 Plato" as "1 Plato".
    const [first, ...rest] = line.replace(/^vol(?:ume|\.)?\s+(?=[\dIVXLC])/i, '').split(/\s+/);
    const volume = first.replace(/[.:,]$/, '');
    if (!/\d/.test(volume) && !ROMAN_LABEL.test(volume)) return { volume: '', title: line };
    const title = rest.join(' ').replace(/^[-–—:]\s*/, '');
    return { volume, title: title || `${setTitle}, vol. ${volume}` };
  });
}

/**
 * The volume label likely to come next: "31" gives "32", "I/1" gives "I/2".
 * @returns {string} empty when there is no number at the end to count on from
 */
export function nextVolumeLabel(label) {
  const match = String(label ?? '').match(/^(.*?)(\d+)$/);
  return match ? match[1] + (Number(match[2]) + 1) : '';
}

/**
 * A volume's looked-up details with its set's shared facts, given once when
 * "Adding a set". The set's title, publisher, edition, binding, material and
 * extras apply to every volume, and its general editors are added once each.
 * The year found for the volume is kept, since a set's volumes often appear
 * over decades; the set's year fills in only when none was found.
 * @param {object} found what the lookups found (core/lookup.js, emptyFound)
 * @param {{ title: string, publisher: string, year: string, editionStatement: string, editors: string[], binding: string, material?: string, extras?: string[] }} set
 * @param {string} volume the volume label
 * @returns {object} a new found object, with `material` and `extras` when the set gives them; the input is not changed
 */
export function withSetFacts(found, set, volume) {
  const named = new Set(found.contributors.map(person => key(person.name)));
  const editors = set.editors.filter(name => !named.has(key(name))).map(name => ({ name, role: 'editor' }));
  return {
    ...found,
    set: set.title,
    volume,
    publisher: set.publisher || found.publisher,
    editionStatement: set.editionStatement || found.editionStatement,
    year: found.year || set.year,
    binding: set.binding || found.binding,
    material: set.material || found.material || '',
    extras: set.extras && set.extras.length ? set.extras : found.extras || [],
    contributors: [...found.contributors, ...editors],
  };
}

/** Whether a scanned code is a book's ISBN: 13 digits, starting 978 or 979, with a correct check digit. */
export function isBookBarcode(code) {
  if (!/^97[89]\d{10}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(code[i]) * (i % 2 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(code[12]);
}

/**
 * The works of a collection, from the rows of "Works in this book" (PLAN.md,
 * "Book detail page"): each work's title, author, original title and language,
 * date, category and tags. A box in "same for all" fills that field for every
 * work whose own box was left empty; its author leaves out a work answered
 * "Anonymous". Only fields that changed are stamped, and a dating keeps its
 * note and kind when another date is typed. A work
 * with several datings (a disputed work) keeps them: its date is changed on its
 * own, in the entry form of a book holding only it. A final revised edition is
 * no second opinion, so a work with one dating and a revision is not disputed.
 * @param {{ id: string, title: string, author?: string, isAnonymous?: boolean, originalTitle: string, originalLanguage: string, dating: string, revised?: string, category: string, tags: string[] }[]} rows
 *   author: names separated by ";"; left out, the authors stay as they are;
 *   revised: the final edition's date as typed (empty takes it away); left out, the old revision stays
 * @param {{ author?: string, originalLanguage: string, category: string, tags: string[] }} same the "same for all" boxes
 * @param {Map<string, object>} works the works, by ID
 * @param {{ newId: () => string, now: string, authors: object[] }} context authors: every author in the catalog
 * @returns {{ records: object[], problems: string[] }} the changed works and any new authors, or what to correct
 */
export function worksFromRows(rows, same, works, { newId, now, authors }) {
  const records = [];
  const { authorIds, respell } = authorMatcher(authors, records, { newId, now });
  const nameOf = new Map(authors.map(author => [author.id, author.name]));
  const sharedAuthor = typedNames(same.author);
  const problems = [];
  for (const row of rows) {
    const work = works.get(row.id);
    if (!work) continue;
    const title = row.title.trim();
    if (!title) { problems.push(`A work needs a title (it was "${work.title}").`); continue; }
    const values = {
      title,
      originalTitle: row.originalTitle.trim() || null,
      originalLanguage: row.originalLanguage.trim() || same.originalLanguage.trim() || null,
      category: row.category.trim() || same.category.trim() || null,
      tags: row.tags.length ? row.tags : same.tags,
    };
    if (row.author !== undefined) {
      const typed = typedNames(row.author);
      // The names are compared, not the records they find: two records of one name must not swap on a save.
      const held = typedNames(work.authors.map(id => nameOf.get(id) || '').join(';'));
      if (!typed.length && !row.isAnonymous && sharedAuthor.length) values.authors = authorIds(sharedAuthor);
      else if (typed.map(key).join(';') !== held.map(key).join(';')) values.authors = authorIds(typed);
      else respell(typed, work.authors);
    }
    const opinions = opinionsOf(work);
    if (opinions.length <= 1) {
      const current = opinions[0];
      const text = row.dating.trim();
      let first = current ? [current] : [];
      if (!text) first = [];
      else if (!current || current.text !== text) {
        const reading = datingsFromRows([{ text, note: current ? current.note : '', kind: current ? current.kind : null, working: true }]);
        if (reading.problems.length) { problems.push(`${title}: ${reading.problems[0]}`); continue; }
        first = reading.datings;
      }
      const revision = withRevision(first, row.revised, revisedDating(work));
      if (revision.problems.length) { problems.push(`${title}: ${revision.problems[0]}`); continue; }
      values.datings = revision.datings;
    }
    const changed = update(work, values, now);
    if (changed !== work) records.push(changed);
  }
  return { records: problems.length ? [] : records, problems };
}

/**
 * Each work's own translator in this book, and which text of it the book
 * prints (its version, format 7), from the rows of "Works in this book". Both
 * belong to the book's contents entry, not to the work, since another book may
 * hold the same work in another translation or text. An empty translator box
 * means the work has no translator of its own (the book's translators stand).
 * @param {object} edition
 * @param {{ id: string, translator: string, version?: string }[]} rows work IDs and what was typed for each;
 *   a row without a version leaves it as it is
 * @param {string} now timestamp for the changed field
 * @returns {object} the edition, a new record only if something changed
 */
export function withEntryDetails(edition, rows, now) {
  const byWork = new Map(rows.map(row => [row.id, row]));
  const contents = edition.contents.map(entry => {
    const row = entry.work && byWork.get(entry.work);
    if (!row) return entry;
    const translator = textOrNull(row.translator);
    const version = row.version === undefined ? entry.version ?? null : textOrNull(row.version);
    return translator === (entry.translator ?? null) && version === (entry.version ?? null) ? entry : { ...entry, translator, version };
  });
  return contents.some((entry, i) => entry !== edition.contents[i]) ? withField(edition, 'contents', contents, now) : edition;
}
