// Reading a Library of Congress catalog record (MARC 21, as MARC XML) into
// our fields. The record is fetched by the laptop tool loci-enrich; this file
// only reads the text, so it is tested with recorded answers. The meaning of
// each numbered field is in the Library of Congress's "MARC 21 Format for
// Bibliographic Data" (https://www.loc.gov/marc/bibliographic/).

import { isbn13 } from './entry.js';
import { emptyFound, contributorsFrom, authorsInStatement, cleanPages, sentenceToTitleCase, tidy, yearOf } from './lookup.js';
import { LANGUAGE_NAMES, languagesOf, isWorkTitle, isFacingPageSeries } from './book-data.js';

// Uniform titles that name a kind of collection, not an original title.
const COLLECTIVE_TITLES = new Set(['works', 'selections', 'selected works', 'novels', 'poems', 'plays', 'short stories', 'correspondence', 'letters', 'sermons']);

// A letter and its accent often come as two characters ("o&#x308;"); tidy joins them.
const decode = text => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (whole, code) => String.fromCodePoint(parseInt(code, 16))).replace(/&#(\d+);/g, (whole, code) => String.fromCodePoint(Number(code))).replace(/&amp;/g, '&');

/**
 * The records in a catalog answer, each a list of fields:
 * { tag, ind1, ind2, subfields: [[code, text], ...] } (control fields have `text` instead).
 */
export function marcRecords(xml) {
  const records = [];
  for (const [record] of String(xml || '').matchAll(/<record[\s>][\s\S]*?<\/record>/g)) {
    const fields = [];
    for (const [, tag, text] of record.matchAll(/<controlfield tag="(\d+)">([^<]*)<\/controlfield>/g)) fields.push({ tag, text: decode(text) });
    for (const [, tag, ind1, ind2, body] of record.matchAll(/<datafield tag="(\d+)" ind1="(.)" ind2="(.)">([\s\S]*?)<\/datafield>/g)) {
      const subfields = [...body.matchAll(/<subfield code="(.)">([^<]*)<\/subfield>/g)].map(([, code, text]) => [code, decode(text)]);
      fields.push({ tag, ind1, ind2, subfields });
    }
    records.push(fields);
  }
  return records;
}

const fieldsOf = (record, tag) => record.filter(field => field.tag === tag && field.subfields);
const subfield = (field, code) => (field && (field.subfields.find(([name]) => name === code) || [])[1]) || '';
const allSubfields = (field, code) => (field ? field.subfields.filter(([name]) => name === code).map(([, text]) => text) : []);

// Without catalogue punctuation at the end of a subfield (" /", " :", " ;",
// ",", "=") and square brackets (text a cataloguer supplied): "[Rev. ed.]."
// is "Rev. ed.". Places, publishers and edition statements keep their closing
// full stop, which there always ends an abbreviation ("Indianapolis, Ind.").
const plain = text => tidy(text).replace(/[[\]]/g, '').replace(/\s*[/:;,=]$/, '').trim().replace(/\.\.$/, '.');

// As plain, and without the full stop that closes a title, name or heading,
// unless it ends an initial or a usual abbreviation ("C. S.", "ed."). "Ion." is the play.
const ENDS_SHORTENED = /(?:(?<!\p{L})\p{L}|(?<!\p{L})(?:ed|rev|vol|no|pt|bk|jr|sr|st|co|inc|ltd|etc|al))\.$/iu;
function withoutStop(text) {
  const clean = plain(text);
  return /\.$/.test(clean) && !ENDS_SHORTENED.test(clean) ? clean.slice(0, -1) : clean;
}

// Words in a heading's $c that are a rank or a title, never part of the name.
const HONORIFICS = new Set(['saint', 'pope', 'king', 'queen', 'emperor', 'empress', 'bishop', 'archbishop', 'cardinal',
  'patriarch', 'abbot', 'abbess', 'prince', 'princess', 'duke', 'earl', 'count', 'countess', 'sir', 'dame', 'lord', 'lady',
  'blessed', 'brother', 'sister', 'mother', 'father', 'rabbi', 'mrs', 'mr', 'dr', 'jr', 'sr']);

// "Dostoyevsky, Fyodor," is Fyodor Dostoyevsky; "Plato." and "Augustine, of Hippo" read as they stand.
// A name entered under its forename (first indicator 0) keeps its byname from
// $c, but not a title: "Thomas, $c Aquinas, Saint" is Thomas Aquinas, and
// "Augustine, $c Saint, Bishop of Hippo" is Augustine. Its numbering ($b) stays
// too: "Gregory $b I, $c Pope" is Gregory I.
function personName(field) {
  const name = withoutStop(subfield(field, 'a'));
  const inverted = field.ind1 === '1' && name.includes(',');
  const whole = inverted ? `${name.slice(name.indexOf(',') + 1).trim()} ${name.slice(0, name.indexOf(','))}` : name;
  const numbered = field.ind1 === '0' && subfield(field, 'b') ? `${whole} ${withoutStop(subfield(field, 'b'))}` : whole;
  const byname = withoutStop(subfield(field, 'c')).split(',')[0].trim();
  const isByname = /^of\b/.test(byname)
    || (field.ind1 === '0' && /^\p{Lu}\p{Ll}+$/u.test(byname) && !HONORIFICS.has(byname.toLowerCase()));
  return isByname ? `${numbered} ${byname}` : numbered;
}

const RELATORS = { trl: 'translator', translator: 'translator', edt: 'editor', editor: 'editor', aui: 'introduction',
  'author of introduction': 'introduction', 'writer of introduction': 'introduction', ill: 'illustrator', illustrator: 'illustrator' };

// People named in 700 fields with a relator ("$e translator" or "$4 trl"), when the title statement did not name them.
function relatedPeople(record, known) {
  const people = [];
  for (const field of fieldsOf(record, '700')) {
    const relators = [...allSubfields(field, 'e'), ...allSubfields(field, '4')].map(text => withoutStop(text).toLowerCase());
    const role = relators.map(relator => RELATORS[relator]).find(Boolean);
    const name = personName(field);
    const surname = name.split(' ').pop().toLowerCase();
    if (role && !known.some(person => person.name.toLowerCase().endsWith(surname))) people.push({ name, role });
  }
  return people;
}

// The authors of a book whose record names no main author (no 100 field): the
// people of its 700 fields that carry a title ($t), since their works are in
// the book ("Engels, Friedrich. Works. Selections" in The Marx-Engels Reader).
// Someone named with a relator (the editor) is not an author.
function authorsOfWorks(record) {
  const names = fieldsOf(record, '700')
    .filter(field => subfield(field, 't') && !subfield(field, 'e') && !subfield(field, '4'))
    .map(personName);
  return [...new Set(names)];
}

// Every publisher of an imprint (260 or 264), each with the first place
// printed before it: "Cambridge, Mass. : Harvard University Press ; London :
// W. Heinemann" gives both, and "New York ; London : Norton" gives Norton with
// New York, as Chicago cites the first place. Joined with "; ", as the
// edition's fields keep several.
function imprintOf(field) {
  const publishers = [];
  const places = [];
  let place = '';
  let placeTaken = false;
  for (const [code, text] of (field ? field.subfields : [])) {
    if (code === 'a' && (placeTaken || !place)) { place = plain(text).replace(/^S\.\s?l\.?$/i, ''); placeTaken = false; }
    if (code !== 'b') continue;
    const publisher = plain(text).replace(/\bPub\.(?=\s|$)/, 'Publishing').replace(/^publisher not identified$/i, '');
    if (!publisher) continue;
    publishers.push(publisher);
    places.push(place);
    placeTaken = true;
  }
  if (!publishers.length) return { publisher: '', place: place };
  return { publisher: publishers.join('; '), place: places.some(Boolean) ? places.join('; ') : '' };
}

// "B358 .C3 1997", "891.73/3" (the slash only marks where a library may shorten it).
const callNumber = field => tidy(`${subfield(field, 'a')} ${subfield(field, 'b')}`);

function subjectHeading(field) {
  const main = field.subfields.filter(([code]) => !'vxyz0123456789'.includes(code)).map(([, text]) => text).join(' ');
  const parts = [main, ...field.subfields.filter(([code]) => 'vxyz'.includes(code)).map(([, text]) => text)];
  return parts.map(part => withoutStop(part).replace(/,$/, '')).filter(Boolean).join(' -- ');
}

// The separator a cataloguer ends each part with: " --", and in some records " ---".
const withoutSeparator = text => text.replace(/\s*-{2,}\s*$/, '');

// A part number the fuller form puts before a part's heading: "Part I.", "Pt. 2", "Book III".
const PART_MARKER = /^\s*(?:part|pt|book|bk|section)\.?\s+[\divxlc]+\.?\s*$/i;

// Who wrote a work, from the words after its title: "Sophocles ; translated by David Grene"
// is Sophocles; "translated by E.V. Rieu" names no author.
const authorIn = by => by.split(/\s*;\s*|,?\s+(?=(?:translated|edited)\b)/i)[0].replace(/^by\s+/i, '').replace(/^(?:translated|edited|selected)\b.*$/i, '');

// The contents note (505): "First Clement -- Second Clement -- ..." or, in its
// fuller form, titles ($t) with their authors ($r). In the fuller form a title
// right after a part number ($g "Part I.") is that part's heading ("The early
// Marx"), not a work, and is left out (The Marx-Engels Reader, 1978).
function contentsOf(record, caseTitle) {
  const contents = [];
  for (const field of fieldsOf(record, '505')) {
    const titles = allSubfields(field, 't');
    if (titles.length) {
      field.subfields.forEach(([code, text], i) => {
        if (code !== 't') return;
        const before = field.subfields[i - 1];
        if (before && before[0] === 'g' && PART_MARKER.test(before[1])) return;
        const next = field.subfields[i + 1];
        contents.push({ title: caseTitle(withoutStop(withoutSeparator(text))), author: next && next[0] === 'r' ? withoutStop(withoutSeparator(next[1])) : '' });
      });
    } else {
      for (const part of subfield(field, 'a').split(/\s*-{2,}\s*/)) {
        const [title, by = ''] = part.split(' / ');
        const author = authorIn(by);
        if (withoutStop(title)) contents.push({ title: caseTitle(withoutStop(title)), author: withoutStop(author) });
      }
    }
  }
  return contents.filter(entry => isWorkTitle(entry.title));
}

// A volume number or Roman numeral as a number, for comparing "2", "II" and "ii".
const ROMAN = { i: 1, v: 5, x: 10, l: 50, c: 100 };
function labelValue(label) {
  const text = String(label).toLowerCase();
  if (/^\d+$/.test(text)) return Number(text);
  if (!/^[ivxlc]+$/.test(text)) return null;
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const value = ROMAN[text[i]];
    total += value < (ROMAN[text[i + 1]] || 0) ? -value : value;
  }
  return total;
}

// The volume an ISBN's note names: "(v. 1)", "v.2", "vol. III", "volume 1"; empty when it names none ("(hardcover)").
const volumeInNote = note => (String(note).match(/\bv(?:ol(?:ume)?)?\.?\s*(\d+|[ivxlc]+)\b/i) || ['', ''])[1];

// The digits of a catalogue number, for comparing "  2003032744 " and "(OCoLC)56058333" with typed ones.
const digitsOf = text => String(text || '').replace(/\D/g, '');

// The records listing the ISBN, each with the volume its ISBN note names. A
// book without an ISBN is found by its LCCN or OCLC number instead ({ lccn, oclc }).
function recordsListing(records, isbn) {
  const listing = [];
  if (typeof isbn === 'object' && isbn) {
    const lccn = digitsOf(isbn.lccn);
    const oclc = digitsOf(isbn.oclc);
    for (const fields of records) {
      const hasLccn = lccn && fieldsOf(fields, '010').some(field => digitsOf(subfield(field, 'a')) === lccn);
      const hasOclc = oclc && fieldsOf(fields, '035').some(field => /^\(OCoLC\)/.test(subfield(field, 'a')) && digitsOf(subfield(field, 'a')) === oclc);
      if (hasLccn || hasOclc) listing.push({ fields, volume: '' });
    }
    return listing;
  }
  for (const fields of records) {
    for (const field of fieldsOf(fields, '020')) {
      const [number, ...rest] = subfield(field, 'a').split(' ');
      if (isbn13(number) !== isbn) continue;
      listing.push({ fields, volume: volumeInNote([...rest, ...allSubfields(field, 'q')].join(' ')) });
      break;
    }
  }
  return listing;
}

/**
 * The record to read for an ISBN: one for that book alone if there is one,
 * else a record for a whole set naming the ISBN's volume ("Plato in twelve
 * volumes", ISBN "(v. 1)"). Null when no record lists the ISBN, or when
 * records of different books share it (Great Books of the Western World
 * prints one ISBN on every volume): then nothing can be told about the book.
 * Two titles are one book catalogued two ways (Loeb's Plato I is "Plato" in
 * one library and "Euthyphro, Apology, Crito, Phaedo, Phaedrus" in others):
 * the title most records give is read, not whichever came first.
 */
function chooseRecord(records, isbn) {
  const listing = recordsListing(records, isbn);
  const own = listing.filter(item => !item.volume);
  // Titles compared by their letters only: "Euthyphro, Apology…" and "Euthyphro ; Apology…" are one book.
  const titleOf = item => subfield(fieldsOf(item.fields, '245')[0], 'a').toLowerCase().replace(/[^\p{L}]/gu, '');
  const counts = new Map();
  for (const item of own) counts.set(titleOf(item), (counts.get(titleOf(item)) || 0) + 1);
  if (counts.size > 2) return null;
  const most = Math.max(...counts.values());
  return own.find(item => counts.get(titleOf(item)) === most) || listing[0] || null;
}

// Whether a record describes a book in English, or names no language: the
// language code at positions 35 to 37 of its fixed-length data (008).
function isEnglish(record) {
  const code = ((record.find(item => item.tag === '008') || {}).text || '').slice(35, 38);
  return !/^[a-z]{3}$/.test(code) || code === 'eng' || code === 'und';
}

// A record describing a set: "12 v.", "2 volumes", or "v." for an open set.
const describesSet = record => /^\s*(?:\d+\s*)?v\.|\bvolumes\b/i.test(subfield(fieldsOf(record, '300')[0], 'a'));

// A 505 section's leading volume label: "1. ", "[v. 1] ", "I. ", "V-VI. ", "v. 2. ", "[v.] 1. ", "Volume 1. ".
const SECTION_VOLUME = /^\s*(?:\[?v(?:ol(?:ume)?)?s?\.?\]?\s*)?\[?(\d+|[IVXLC]+)(?:\s*-\s*(\d+|[IVXLC]+))?\s*[.\]]\s+/i;

// One section of a set's contents, read as works: "I Clement. II Clement. Ignatius."
// is three works when every piece is a short title; otherwise the section is one work.
function sectionWorks(section, caseTitle) {
  const text = section.replace(/\[[^\]]*\]/g, '').trim();
  const pieces = text.split(/\.\s+(?=\S)/).map(piece => withoutStop(piece)).filter(Boolean);
  const titles = pieces.length > 1 && pieces.every(piece => /^[A-Z0-9]/.test(piece) && piece.split(' ').length <= 8) ? pieces : [withoutStop(text)];
  return titles.map(title => {
    const [name, author = ''] = title.split(' / ');
    return { title: caseTitle(withoutStop(name)), author: withoutStop(author) };
  });
}

// The works of one volume, from a set record's contents note. Sections are
// split by " -- "; a section starting with a volume label begins that
// volume, and those after it belong to it until the next label.
function volumeContents(record, volume, caseTitle) {
  const wanted = labelValue(volume);
  const contents = [];
  let current = null;
  for (const field of fieldsOf(record, '505')) {
    for (const section of subfield(field, 'a').split(/\s*--\s*/)) {
      const label = section.match(SECTION_VOLUME);
      if (label) current = [labelValue(label[1]), labelValue(label[2] || label[1])];
      if (current && wanted !== null && wanted >= current[0] && wanted <= current[1]) contents.push(...sectionWorks(label ? section.slice(label[0].length) : section, caseTitle));
    }
  }
  return contents.filter(entry => entry.title && isWorkTitle(entry.title));
}

// A set volume's own number in its series, from the set's list of numbers.
// Plutarch's Lives in the Loeb Classical Library lists "46-47; 65; 80; 87;
// 98-103": written out, eleven numbers for "11 volumes", so volume 2 is 47.
// Only when the count matches the volumes is a number given; otherwise the
// list cannot say which is this volume's ("142, 144, 461, 476" for five
// volumes of Greek Lyric), and it is left empty. One number is kept as it is.
function numberOfVolume(numbers, description, volume) {
  if (!/[,;–-]/.test(numbers)) return numbers;
  const written = [];
  for (const part of numbers.split(/\s*[,;]\s*/)) {
    const [from, to = from] = part.split(/\s*[–-]\s*/).map(Number);
    if (!Number.isInteger(from) || !Number.isInteger(to) || to < from || to - from > 100) return '';
    for (let n = from; n <= to; n++) written.push(String(n));
  }
  const volumes = Number((String(description).match(/^\s*(\d+)\s*(?:v\b|vol)/i) || [])[1]);
  const index = labelValue(volume);
  return volumes === written.length && index >= 1 && index <= volumes ? written[index - 1] : '';
}

// A book whose title is a list of short titles ("Euthyphro, Apology, Crito, Phaedo, Phaedrus") holds those works.
function contentsInTitle(title) {
  const parts = title.split(/\s*[,;]\s*/).filter(Boolean);
  return parts.length >= 3 && parts.every(part => /^[A-Z]/.test(part) && part.split(' ').length <= 4 && !/\band\b/.test(part))
    ? parts.map(part => ({ title: part, author: '' })) : [];
}

/**
 * Read a Library of Congress answer (SRU, MARC XML) for one ISBN. Only a
 * record that lists the book's own ISBN is read: the catalog sometimes
 * answers with other books too. Original dates are never read.
 * @param {string} xml the whole answer
 * @param {string|{ lccn?: string, oclc?: string }} isbn 13 digits; or, for a book without one, its LCCN or OCLC number
 * @returns {import('./lookup.js').Found|null} null when no record lists the ISBN
 */
export function fromLibraryOfCongress(xml, isbn) {
  return fromMarc(xml, isbn, 'libraryofcongress');
}

/**
 * Read HathiTrust's answer (its Bibliographic API, "full", as JSON holding
 * each record's MARC XML) for one ISBN, as for the Library of Congress. Its
 * records come from university libraries, many copied from the Library of
 * Congress; it holds only books those libraries have scanned (SOURCES.md).
 * @param {string} text the whole answer
 * @param {string|{ lccn?: string, oclc?: string }} isbn 13 digits, or an LCCN or OCLC number (as for fromLibraryOfCongress)
 * @returns {import('./lookup.js').Found|null}
 */
export function fromHathiTrust(text, isbn) {
  let answer;
  try { answer = JSON.parse(text); } catch { return null; }
  const xml = Object.values((answer && answer.records) || {}).map(record => record['marc-xml'] || '').join('');
  return fromMarc(xml, isbn, 'hathitrust');
}

/**
 * One book's fields from MARC records. A record for a whole set gives the
 * set's title as `set`, the ISBN's volume as `volume`, and that volume's
 * works only; its title and pages describe the set, so they are left empty
 * for another source (or mergeFound) to give.
 */
function fromMarc(xml, isbn, source) {
  const chosen = chooseRecord(marcRecords(xml), isbn);
  if (!chosen) return null;
  const record = chosen.fields;
  const isSet = Boolean(chosen.volume) && describesSet(record);
  const found = emptyFound(source);
  const field = tag => fieldsOf(record, tag)[0];
  const titleField = field('245');
  // Title case is English: a German or Latin title keeps the cataloguer's capitals ("Der Brief an die Römer").
  const caseTitle = isEnglish(record) ? sentenceToTitleCase : title => title;
  found.isbn = typeof isbn === 'string' ? isbn : '';
  found.title = caseTitle(withoutStop([subfield(titleField, 'a'), ...allSubfields(titleField, 'n'), ...allSubfields(titleField, 'p')].join(' ')));
  found.subtitle = caseTitle(withoutStop(subfield(titleField, 'b')));
  found.authors = fieldsOf(record, '100').map(personName);
  if (!found.authors.length) found.authors = authorsOfWorks(record);
  found.contributors = contributorsFrom(subfield(titleField, 'c'));
  found.contributors.push(...relatedPeople(record, found.contributors));
  const imprint = fieldsOf(record, '264').find(item => item.ind2 === '1') || field('260');
  Object.assign(found, imprintOf(imprint));
  found.year = yearOf(subfield(imprint, 'c'));
  found.editionStatement = plain(subfield(field('250'), 'a'));
  // Of several series, a facing-page one is taken: it says which languages the book prints.
  const seriesField = [...fieldsOf(record, '490'), ...fieldsOf(record, '440')].find(item => isFacingPageSeries(subfield(item, 'a'))) || field('490') || field('440') || field('830');
  found.series = caseTitle(withoutStop(subfield(seriesField, 'a')));
  found.seriesNumber = plain(subfield(seriesField, 'v')).replace(/^(?:v|vol|no|nr|bd|t)\.?\s*/i, '');
  const description = field('300');
  // A record for a whole set gives its number of volumes ("2 v."), not pages.
  found.pages = describesSet(record) ? '' : cleanPages(subfield(description, 'a'));
  found.height = heightInMm(subfield(description, 'c'));
  const uniform = withoutStop(subfield(field('240'), 'a'));
  const isCollective = COLLECTIVE_TITLES.has(uniform.toLowerCase());
  // "Rough Riders" on The Rough Riders is only the filing title, not another one.
  const bare = title => title.toLowerCase().replace(/^(?:the|a|an) /, '');
  found.originalTitle = uniform && !isCollective && bare(uniform) !== bare(found.title) ? uniform : '';
  const languages = field('041');
  // The languages printed in the book: each a code of three letters, in old records run together ("grceng"); else the record's one language (008).
  const printed = languages ? allSubfields(languages, 'a').join('').match(/[a-z]{3}/g) || [] : [];
  found.languages = languagesOf(printed.length ? printed : [((record.find(item => item.tag === '008') || {}).text || '').slice(35, 38)]);
  found.statementAuthors = authorsInStatement(subfield(titleField, 'c'));
  const original = languages && languages.ind1 === '1' ? subfield(languages, 'h') : '';
  found.originalLanguage = /^[a-z]{3}$/.test(original) ? LANGUAGE_NAMES[original] || original : ''; // "latfre" is two languages: neither is the work's
  found.contents = isSet ? volumeContents(record, chosen.volume, caseTitle) : contentsOf(record, caseTitle);
  if (!isSet && !found.contents.length) found.contents = contentsInTitle(found.title);
  // A work listed without its author is by the book's author, when it has one (Plato's dialogues).
  if (found.authors.length === 1) found.contents = found.contents.map(entry => ({ ...entry, author: entry.author || found.authors[0] }));
  if (isSet) {
    found.set = found.title;
    found.volume = chosen.volume;
    found.title = '';
    // A volume the contents note gives one title ("v. 1. Apocalyptic literature and testaments") is titled by it.
    found.subtitle = found.contents.length === 1 ? found.contents[0].title : '';
    if (found.contents.length === 1) found.contents = [];
    found.seriesNumber = numberOfVolume(found.seriesNumber, subfield(description, 'a'), chosen.volume);
  }
  found.subjects = [...new Set(record.filter(item => /^6(00|10|11|30|50|51)$/.test(item.tag) && item.ind2 === '0').map(subjectHeading))];
  found.identifiers = {
    lccn: tidy(subfield(field('010'), 'a')),
    oclc: ((fieldsOf(record, '035').map(item => subfield(item, 'a')).find(text => text.startsWith('(OCoLC)')) || '').match(/\d+/) || [''])[0],
    lcc: field('050') ? callNumber(field('050')) : '',
    ddc: subfield(field('082'), 'a').replace(/\//g, ''),
    openLibrary: '',
    // HathiTrust's own record number is the record's control number (001); it gives the link to a free scan.
    hathiTrust: source === 'hathitrust' ? tidy((record.find(item => item.tag === '001') || {}).text) : '',
  };
  return found;
}

/**
 * A height in millimeters from a catalog's physical description: "24 cm."
 * is 240. Library heights are whole centimeters, rounded up; "24 x 30 cm" is
 * height first.
 * @returns {number|null}
 */
export function heightInMm(text) {
  const match = String(text || '').match(/(\d+(?:\.\d+)?)\s*(?:x\s*\d+(?:\.\d+)?\s*)?cm/);
  return match ? Math.round(Number(match[1]) * 10) : null;
}
