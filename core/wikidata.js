// Asking Wikidata when works were written (PLAN.md, "Original dates"): the
// question for one book, as a SPARQL query, and the reading of its answer.
// The question is sent by edges/lookup-wikidata.js. Only standard SPARQL 1.1
// is used, with every prefix written out and no label service, because the
// Wikidata Query Service is moving to a backend without them (SOURCES.md).
// A date found here is only offered: a person accepts it with one tap. A date
// after the author's death is a posthumous first printing, which the
// working-date rule does not use (PLAN.md, "Which date is the working date"),
// so it is marked and never offered for one tap.

import { normalizeForSearch } from './search.js';
import { sentenceToTitleCase } from './lookup.js';


// A title as Wikidata's label may give it: as it stands, without a leading
// article, and with or without "On" before "the" (Luther's "On the Bondage of the
// Will" is often printed "The Bondage of the Will"). Labels are matched letter for
// letter, so "The brothers Karamazov" and "War And Peace" are asked in usual capitals too.
function labelsFor(title) {
  const typed = String(title || '').trim().normalize('NFC');
  return [...new Set([typed, sentenceToTitleCase(typed)].flatMap(formsOf))].filter(Boolean);
}

function formsOf(clean) {
  const bare = clean.replace(/^(the|a|an)\s+/i, '');
  const withOn = /^the\s/i.test(clean) ? `On t${clean.slice(1)}` : '';
  const withoutOn = /^on\s+the\s/i.test(clean) ? clean.replace(/^on\s+t/i, 'T') : '';
  return [clean, bare, bare.charAt(0).toUpperCase() + bare.slice(1), withOn, withoutOn];
}

// Wikidata is moving names that are alike in many languages from their English label to one for
// every language ("mul"): in December 2026 Jane Austen had only that one. So both are asked.
const literals = text => {
  const quoted = `"${String(text).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  return `${quoted}@en ${quoted}@mul`;
};

/**
 * The query for one book: every work title, by its author, at once (Wikidata
 * refuses many quick queries, so a book is never asked work by work). Editions
 * and translations, which have their own items, are left out.
 * @param {string[]} titles the works' English titles
 * @param {string|string[]} author the author's name, as the book gives it ("Plato", "Edgar Allan Poe"), or
 *   several (a reader of Marx and Engels): a work by any of them is found
 * @param {string} [prefixes] the PREFIX lines naming Wikidata's vocabularies, which the query service needs
 *   written out; they name Wikidata's address, so they are kept in edges/lookup-wikidata.js
 * @param {string[]} [authorIds] authors' Wikidata IDs, when known ("Q991"): a work by one of them is found
 *   however the name is spelt ("Fiódor Dostoievski" for Wikidata's "Fyodor Dostoyevsky")
 * @returns {string} the query, or '' when there is nothing to ask (no author: a title alone matches too much)
 */
export function worksQuery(titles, author, prefixes = '', authorIds = []) {
  const names = Array.isArray(author) ? author : [author];
  // With its accents and without: Wikidata writes "Emily Brontë", and is searched letter for letter.
  const withAccents = name => String(name || '').normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).pop();
  const surnames = [...new Set(names.flatMap(name => [normalizeForSearch(name || '').split(' ').pop(), withAccents(name)]).filter(Boolean))];
  const ids = [...new Set(authorIds)].filter(id => /^Q\d+$/.test(id));
  const labels = [...new Set(titles.flatMap(labelsFor))];
  if (!(surnames.length || ids.length) || !labels.length) return '';
  const byName = [...surnames.map(surname => `CONTAINS(LCASE(?authorName), ${JSON.stringify(surname)})`), ...ids.map(id => `?author = wd:${id}`)].join(' || ');
  // ?named tells a work's own title from another it goes by, which counts for less (theWorkMeant).
  // An author's English name comes before the one for every language, which for Plato is in Greek.
  // ?kind tells a first publication (P577), or a play's first performance (P1191), from when the work was written (P571), which the working-date rule treats apart.
  return `${prefixes}
SELECT ?title ?work ?authorName ?named ?kind ?time ?precision ?original ?languageCode ?anyTitle ?other ?died WHERE {
  VALUES ?title { ${labels.map(literals).join(' ')} }
  VALUES ?named { rdfs:label skos:altLabel }
  ?work ?named ?title ; wdt:P50 ?author .
  OPTIONAL { ?author rdfs:label ?englishName . FILTER(LANG(?englishName) = "en") }
  OPTIONAL { ?author rdfs:label ?sharedName . FILTER(LANG(?sharedName) = "mul") }
  BIND(COALESCE(?englishName, ?sharedName) AS ?authorName)
  FILTER(${byName})
  FILTER NOT EXISTS { ?work wdt:P629 ?editionOf }
  OPTIONAL {
    VALUES (?kind ?valueOf) { (p:P571 psv:P571) (p:P577 psv:P577) (p:P1191 psv:P1191) }
    ?work ?kind ?statement . ?statement ?valueOf ?value . ?value wikibase:timeValue ?time ; wikibase:timePrecision ?precision .
  }
  # Only the titles in the work's own language (P407), since one in every language it was
  # translated into (Frankenstein has 40) would multiply the rows; every title only for a
  # work whose language Wikidata does not give.
  OPTIONAL {
    ?work wdt:P407 ?language . ?language wdt:P424 ?languageCode . ?work wdt:P1476 ?original .
    FILTER(LANG(?original) = ?languageCode)
  }
  OPTIONAL { ?work wdt:P1476 ?anyTitle . FILTER NOT EXISTS { ?work wdt:P407 ?anyLanguage } }
  OPTIONAL { ?work skos:altLabel ?other . FILTER(LANG(?other) = "en") }
  OPTIONAL { ?author wdt:P570 ?died }
}`;
}

// The year of a Wikidata time, BC years negative. The query service counts a year 0 for a date exact to the
// year: 44 BC comes as -0043 and 1 BC as 0000. A decade or a century comes as stored: "-0360-…" is the 360s BC.
function yearOf(time, precision = 9) {
  const [, sign, digits] = String(time).match(/^([+-]?)(\d+)-/) || ['', '', '0'];
  const year = (sign === '-' ? -1 : 1) * Number(digits);
  return precision >= 9 && year <= 0 ? year - 1 : year;
}

// The first year a date can mean. Wikidata gives a century or a decade as one year in it ("20th
// century" as 2000), which must not make a work of the author's lifetime look posthumous.
function firstYearOf({ time, precision }) {
  const year = yearOf(time, precision);
  const span = precision === 7 ? 100 : precision === 8 ? 10 : 1;
  if (span === 1) return year;
  // Centuries run from 1901 to 2000 and from 400 to 301 BC; decades from 1840 to 1849 and from 369 to 360 BC.
  if (span === 100) return year < 0 ? -Math.ceil(-year / 100) * 100 : (Math.ceil(year / 100) - 1) * 100 + 1;
  return year < 0 ? -(Math.floor(-year / 10) * 10 + 9) : Math.floor(year / 10) * 10;
}

const ordinal = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

/**
 * A Wikidata date as a person would type it, so the date parser reads it:
 * a year ("1845", "369 BC"), a decade as "c." ("c. 360 BC"), a century
 * ("4th c. BC"). Years before Christ are written without a minus.
 * @param {string} time "-0360-01-01T00:00:00Z" (yearOf says how BC years come)
 * @param {number} precision Wikidata's: 7 century, 8 decade, 9 year, 10 month, 11 day
 * @returns {string} '' when the precision is coarser than a century
 */
export function wikidataDateText(time, precision) {
  const match = String(time).match(/^([+-]?)0*(\d+)-/);
  if (!match || precision < 7) return '';
  const signed = yearOf(time, precision);
  const year = Math.abs(signed);
  const bc = signed < 0 ? ' BC' : '';
  if (precision === 7) return `${ordinal(Math.ceil(year / 100))} c.${bc}`;
  if (precision === 8) return `c. ${year}${bc}`;
  return `${year}${bc}`;
}

// The language of an original title, from the code Wikidata tags it with, in
// the names this catalog uses ("Greek" for both ancient and modern, as the add
// screen's chips do). A code not listed gives no language.
const LANGUAGES_BY_CODE = {
  en: 'English', la: 'Latin', grc: 'Greek', el: 'Greek', he: 'Hebrew', hbo: 'Hebrew', de: 'German', fr: 'French',
  it: 'Italian', es: 'Spanish', pt: 'Portuguese', nl: 'Dutch', da: 'Danish', sv: 'Swedish', nb: 'Norwegian', no: 'Norwegian',
  ru: 'Russian', pl: 'Polish', cs: 'Czech', fi: 'Finnish', hu: 'Hungarian', is: 'Icelandic', ar: 'Arabic', fa: 'Persian',
  arc: 'Aramaic', syc: 'Syriac', cop: 'Coptic', sa: 'Sanskrit', zh: 'Chinese', ja: 'Japanese', ang: 'Old English',
};

/**
 * A work's original title and its language, from the titles Wikidata gives it.
 * Many works carry a title in each language they were translated into
 * (Frankenstein has 41, from Japanese to Uzbek; the City of God has its Latin,
 * Japanese and English), and the answer lists them in no fixed order, so with
 * several titles the one in the work's own language (P407) is taken; with
 * none in it, none is taken rather than a translation's. A title in English
 * means an English work, which has no other original title.
 * @param {Map<string, string>} titles each title with its language code
 * @param {Set<string>} languageCodes the codes of the work's own languages
 */
function originalOf(titles, languageCodes) {
  const all = [...titles];
  const inOwnLanguage = all.filter(([, code]) => languageCodes.has(code));
  const chosen = all.length === 1 ? all[0] : inOwnLanguage[0];
  if (!chosen) return { originalTitle: '', originalLanguage: '' };
  const [text, code] = chosen;
  return { originalTitle: code === 'en' ? '' : text, originalLanguage: LANGUAGES_BY_CODE[code] || '' };
}

// An item's number: Q170583 is 170583. Long-known works got low numbers early on.
const itemNumber = work => Number(work.wikidata.slice(1));

/**
 * Of several dated items with one title and author, the work itself when it
 * clearly stands out, else null. Jane Austen's "Pride and Prejudice" (Q170583,
 * with its original title and other names) beside a 2015 item of the same
 * name (Q108809625): the one with an original title or other names, if it is
 * the only one; otherwise one whose number is under a tenth of every other's.
 */
function clearlyTheWork(dated) {
  const described = dated.filter(work => work.originalTitle || work.otherTitles.size);
  if (described.length === 1) return described[0];
  const [first, ...rest] = [...dated].sort((a, b) => itemNumber(a) - itemNumber(b));
  return rest.every(other => itemNumber(first) * 10 < itemNumber(other)) ? first : null;
}

/**
 * Of a work's dates, the one the working-date rule picks (PLAN.md, "Which date
 * is the working date"): the first publication when it was in the author's
 * lifetime (Pride and Prejudice 1813, though written c. 1800; Frankenstein
 * 1818, though written 1816); otherwise when it was written (Augustine's
 * Confessions); otherwise the earliest date, which is then a posthumous
 * printing. A date of unknown kind counts as written, as answers asked
 * before the kinds were told apart had it.
 */
function workingDate(work) {
  const dates = work.dates.map(date => ({ ...date, year: yearOf(date.time, date.precision) }));
  const earliest = list => [...list].sort((a, b) => a.year - b.year)[0];
  const inLifetime = date => work.died === null || firstYearOf(date) <= work.died;
  return earliest(dates.filter(date => date.kind === 'published' && inLifetime(date)))
    || earliest(dates.filter(date => date.kind !== 'published'))
    || earliest(dates);
}

// Whether the date the working-date rule picks is after the author died.
function isPosthumous(work) {
  const chosen = workingDate(work);
  return Boolean(chosen && work.died !== null && firstYearOf(chosen) > work.died);
}

/**
 * Of the works one title found, the one meant, else null. First, a work with
 * that title as its own and a date from the author's lifetime. Without one, a
 * work so dated that also goes by the title, when it clearly stands out from
 * those titled so: the novel Frankenstein is titled "Frankenstein; or, The
 * Modern Prometheus", while an empty item and two Czech printings are titled
 * "Frankenstein". Last, what has the title as its own: a posthumous date, or
 * none. A posthumous date never counts for a work only also called so, since
 * translations are (an "Oedipus Rex" of 1883).
 */
function theWorkMeant(works) {
  const only = list => (list.length > 1 ? clearlyTheWork(list) : list[0] || null);
  const titled = works.filter(work => work.titled);
  const inLifetime = works.filter(work => work.dates.length && !isPosthumous(work));
  const own = inLifetime.filter(work => work.titled);
  if (own.length) return only(own);
  const alsoCalled = inLifetime.filter(work => !work.titled);
  const standsOut = alsoCalled.length ? only([...titled, ...alsoCalled]) : null;
  if (standsOut) return standsOut;
  const dated = titled.filter(work => work.dates.length);
  return dated.length ? only(dated) : titled.length === 1 ? titled[0] : null;
}

/**
 * What Wikidata's answer says about each title asked: its item, the date the
 * working-date rule picks (workingDate), its original title and that
 * title's language, its other English titles, and its authors as Wikidata
 * names them (those whose names matched the query). posthumous: the date is
 * after the author died (the 1844 Manuscripts, first printed 1932). A title
 * matching more than one dated work is left out, since Wikidata cannot tell
 * which is meant, unless one clearly stands out (theWorkMeant).
 * @param {object} answer the query's JSON answer
 * @param {string[]} titles the titles asked (as in worksQuery)
 * dateKind: 'published', 'written', or '' when Wikidata did not say.
 * deaths: the year each of those authors died, where Wikidata gives one.
 * @returns {Map<string, { wikidata: string, date: string, dateKind: string, posthumous: boolean, originalTitle: string, originalLanguage: string, otherTitles: string[], authors: string[], deaths: { name: string, died: number }[] }>} by the asked title
 */
export function worksFromWikidata(answer, titles) {
  const byLabel = new Map();
  for (const row of (answer && answer.results && answer.results.bindings) || []) {
    const label = row.title.value;
    const id = row.work.value.split('/').pop();
    const works = byLabel.get(label) || new Map();
    const work = works.get(id) || { wikidata: id, titled: false, dates: [], titles: new Map(), languageCodes: new Set(), otherTitles: new Set(), authors: new Set(), deaths: new Map(), died: null };
    if (!row.named || row.named.value.endsWith('#label')) work.titled = true;
    if (row.authorName) work.authors.add(row.authorName.value);
    if (row.time) {
      const kind = !row.kind ? '' : /P(?:577|1191)$/.test(row.kind.value) ? 'published' : 'written';
      work.dates.push({ time: row.time.value, precision: Number(row.precision.value), kind });
    }
    for (const title of [row.original, row.anyTitle].filter(Boolean)) work.titles.set(title.value, String(title['xml:lang'] || '').toLowerCase());
    if (row.languageCode) work.languageCodes.add(row.languageCode.value.toLowerCase());
    // With two authors, the later death: a work printed while either lived was printed in an author's lifetime.
    // An author known to have died, but not when, has an address there instead of a date.
    if (row.died && /^[+-]?\d+-/.test(row.died.value)) {
      const died = yearOf(row.died.value);
      work.died = Math.max(work.died ?? -Infinity, died);
      if (row.authorName) work.deaths.set(row.authorName.value, Math.max(work.deaths.get(row.authorName.value) ?? -Infinity, died));
    }
    if (row.other) work.otherTitles.add(row.other.value);
    works.set(id, work);
    byLabel.set(label, works);
  }
  for (const works of byLabel.values()) {
    for (const work of works.values()) Object.assign(work, originalOf(work.titles, work.languageCodes));
  }
  const found = new Map();
  for (const title of titles) {
    // One item may answer to several forms of the title ("Aeneid" its own, "The Aeneid" another): it counts once.
    const candidates = new Map();
    for (const work of labelsFor(title).flatMap(label => [...(byLabel.get(label) || new Map()).values()])) {
      if (work.titled || !candidates.has(work.wikidata)) candidates.set(work.wikidata, work);
    }
    const work = theWorkMeant([...candidates.values()]);
    if (!work) continue;
    const chosen = workingDate(work);
    found.set(title, {
      wikidata: work.wikidata,
      date: chosen ? wikidataDateText(chosen.time, chosen.precision) : '',
      dateKind: chosen ? chosen.kind : '',
      posthumous: isPosthumous(work),
      originalTitle: work.originalTitle && work.originalTitle !== title ? work.originalTitle : '',
      originalLanguage: work.originalLanguage,
      otherTitles: [...work.otherTitles].filter(other => other !== title).slice(0, 5),
      authors: [...work.authors],
      deaths: [...work.deaths].map(([name, died]) => ({ name, died })),
    });
  }
  return found;
}

// An item's ID, the last part of its address ("…/entity/Q68").
const itemId = address => (String(address).match(/Q\d+$/) || [''])[0];

/**
 * The query that checks stored Wikidata IDs (the laptop's loci-enrich, from
 * time to time): Wikidata merges items, and a merged item points to the one
 * it became; a deleted item answers nothing.
 * @param {string[]} ids "Q1059449"
 * @param {string} [prefixes] the PREFIX lines for owl, wd and wikibase
 */
export function idsQuery(ids, prefixes = '') {
  const valid = ids.filter(id => /^Q\d+$/.test(id));
  if (!valid.length) return '';
  return `${prefixes}
SELECT ?item ?target ?sitelinks WHERE {
  VALUES ?item { ${valid.map(id => `wd:${id}`).join(' ')} }
  OPTIONAL { ?item owl:sameAs ?target }
  OPTIONAL { ?item wikibase:sitelinks ?sitelinks }
}`;
}

/**
 * Read the answer to idsQuery: only the IDs that changed.
 * @returns {Map<string, { mergedInto: string } | { missing: true }>} by the ID asked
 */
export function readIdChecks(json, ids) {
  const seen = new Map();
  for (const row of (json && json.results && json.results.bindings) || []) {
    const id = itemId(row.item.value);
    if (row.target) seen.set(id, { mergedInto: itemId(row.target.value) });
    else if (row.sitelinks && !seen.has(id)) seen.set(id, null);
  }
  const changes = new Map();
  for (const id of ids) {
    const seenAs = seen.get(id);
    if (seenAs) changes.set(id, seenAs);
    else if (seenAs === undefined) changes.set(id, { missing: true });
  }
  return changes;
}
