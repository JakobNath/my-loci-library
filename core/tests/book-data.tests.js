// Reading the Library of Congress, Open Library's edition record and Google
// Books' volume record, and merging them (PLAN.md, "Book data"), against the
// answers recorded in core/tests/answers/ on 10 November 2026.

import { fromLibraryOfCongress, fromHathiTrust, heightInMm } from '../marc.js';
import { fromOpenLibraryEdition, fromGoogleBooksVolume, mergeFound, withLibraryContents, withLibraryAuthors, isWorkTitle, bindingFromFormat, sizesFromDimensions, googleKeyVerdict } from '../book-data.js';
import { seriesFromSubtitle, isYearTooEarly, categoriesFromSubjects, isFacingPageSeries, startingBookLanguages, bookLanguageChoices, loebStyleTitle } from '../book-data.js';
import { fromOpenLibrary, fromGoogleBooks, contributorsFrom, cleanPages, emptyFound } from '../lookup.js';
import { equal, same, ok } from './check.js';
import * as confessions from './answers/9780199537822.js';
import * as crime from './answers/9780140449136.js';
import * as chemnitz from './answers/9780758615473.js';
import * as plato from './answers/9780872203495.js';
import * as lewis from './answers/9780060652920.js';
import * as loeb from './answers/9780674990401.js';
import * as anna from './answers/9781857150582.js';
import * as na28 from './answers/9783438051400.js';
import * as holmes from './answers/9780801031083.js';
import * as fathers from './answers/9780674996076.js';
import * as iliad from './answers/9780674995796.js';
import * as oct from './answers/9780198145288.js';
import * as greatBooks from './answers/9780852291634.js';
import * as poe from './answers/9780940450189.js';
import * as wikidata from './answers/wikidata.js';
import { worksQuery, worksFromWikidata, wikidataDateText, idsQuery, readIdChecks } from '../wikidata.js';
import { parseDating } from '../dating.js';

const json = text => (text === null ? null : JSON.parse(text));

// Every source's reading of one recorded book, best first, as the app and loci-enrich merge them.
function readAll(book) {
  return [
    fromLibraryOfCongress(book.libraryOfCongress, book.isbn),
    fromOpenLibraryEdition(json(book.openLibraryEdition), book.isbn),
    fromOpenLibrary(json(book.openLibraryData), book.isbn, ''),
    fromGoogleBooksVolume(json(book.googleBooksVolume), book.isbn),
  ];
}
const merged = book => mergeFound(readAll(book));
const names = found => found.contributors.map(person => `${person.name} (${person.role})`);

export const tests = [
  {
    name: 'Complete Works reads as its title page: Plato; edited by John M. Cooper; xxx, 1808 pages; 24 cm; Hackett, 1997',
    fn() {
      const found = merged(plato);
      same([found.title, found.authors], ['Complete Works', ['Plato']]);
      same(names(found), ['John M. Cooper (editor)', 'D.S. Hutchinson (other)'], 'the associate editor is not the editor');
      same([found.pages, found.height, found.publisher, found.place, found.year], ['xxx, 1808', 240, 'Hackett Publishing', 'Indianapolis, Ind.', '1997']);
      equal(found.originalLanguage, 'Greek');
      equal(found.originalTitle, '', '"Works" names a kind of collection, not an original title');
      same(found.identifiers, { lccn: '96053280', oclc: '', lcc: 'B358 .C3 1997', ddc: '184', openLibrary: 'OL49233743M', hathiTrust: '' });
      same(found.subjects, ['Socrates', 'Philosophy, Ancient']);
    },
  },
  {
    name: 'sizes that cannot be one book\'s are not used (Hackett\'s Plato 16.1 cm thick and 9.5 cm wide; a boxed set)',
    fn() {
      equal(fromGoogleBooksVolume(json(plato.googleBooksVolume), plato.isbn).thickness, null);
      same([merged(plato).height, merged(plato).thickness], [240, null], 'the Library of Congress still gives the height');
      same(sizesFromDimensions('14.1', '10', '8.5', 'inches'), { height: null, thickness: null }, 'the Ante-Nicene Fathers in their box');
      same(sizesFromDimensions('20', '13', '3', 'cm'), { height: 200, thickness: 30 });
      same(sizesFromDimensions('8.4', '5.4', '1.8', 'inches'), { height: 213, thickness: 46 });
    },
  },
  {
    name: 'Confessions: the translator, pages as printed, the series, Latin, and its catalogue numbers',
    fn() {
      const found = merged(confessions);
      same(names(found), ['Henry Chadwick (translator)']);
      same([found.pages, found.series, found.originalLanguage, found.height, found.thickness], ['xxviii, 311', "Oxford World's Classics", 'Latin', 200, 17]);
      same(found.identifiers, { lccn: '2008491261', oclc: '228195188', lcc: 'BR65.A6 E5 2008', ddc: '270.2092', openLibrary: 'OL23154103M', hathiTrust: '' });
    },
  },
  {
    name: 'Crime and Punishment: catalogue punctuation removed, the revised edition, and the original title in Russian',
    fn() {
      const found = merged(crime);
      same([found.title, found.editionStatement, found.place, found.publisher], ['Crime and Punishment', 'Rev. ed.', 'London', 'Penguin']);
      same(names(found), ['David McDuff (translator)'], 'the introduction is part of the translator\'s work');
      same([found.originalTitle, found.originalLanguage], ['Prestuplenie i nakazanie', 'Russian']);
      equal(found.identifiers.ddc, '891.733', 'the slash in a Dewey number is left out');
    },
  },
  {
    name: 'Loci Theologici, one ISBN of a set: no pages from a description of volumes, and the series with its numbers',
    fn() {
      const lc = fromLibraryOfCongress(chemnitz.libraryOfCongress, chemnitz.isbn);
      equal(lc.pages, '', '"v. <1-3>" is not a page count');
      same([lc.series, lc.seriesNumber, lc.height], ["Chemnitz's Works", '7, 8', 240]);
      same([lc.publisher, lc.place, lc.originalTitle], ['Concordia Publishing House', 'St. Louis, MO', ''], 'an original title the same as the title adds nothing');
      equal(cleanPages('v. <1-2> ;'), '');
      equal(cleanPages('2 v.'), '', 'a count of volumes');
      equal(cleanPages('xxv, 583 p.'), 'xxv, 583', 'roman numerals ending in v stay');
    },
  },
  {
    name: 'Mere Christianity: the subtitle in title case, the binding, and the top level of Open Library\'s contents',
    fn() {
      const found = merged(lewis);
      ok(found.subtitle.startsWith('A Revised and Amplified Edition, with a New Introduction'), found.subtitle);
      same([found.editionStatement, found.pages, found.height, found.binding], ['1st HarperCollins ed.', 'xx, 227', 220, 'Paperback']);
      same(found.contents.map(entry => entry.title), ['Right and Wrong as a Clue to the Meaning of the Universe', 'What Christians Believe',
        'Christian Behaviour', 'Beyond Personality: Or First Steps in the Doctrine of the Trinity']);
    },
  },
  {
    name: 'The Apostolic Fathers: contents from the Library of Congress, and one person as translator and editor',
    fn() {
      const found = merged(holmes);
      same(names(found), ['Michael W. Holmes (translator)', 'Michael W. Holmes (editor)']);
      same(found.contents.slice(0, 3).map(entry => entry.title), ['First Clement', 'Second Clement', 'The Letters of Ignatius']);
      equal(found.contents.length, 21);
      same([found.editionStatement, found.height, found.originalLanguage], ['3rd ed.', 230, 'Greek']);
    },
  },
  {
    name: 'a book the Library of Congress does not know (the Loeb Plato) is filled from Open Library and Google Books',
    fn() {
      equal(fromLibraryOfCongress(loeb.libraryOfCongress, loeb.isbn), null);
      const found = merged(loeb);
      same([found.publisher, found.pages, found.height], ['Harvard University Press', '608', 170]);
      equal(found.identifiers.oclc, '44991830');
    },
  },
  {
    name: 'Anna Karenina: roles from Open Library\'s contributions, sizes in inches, and a hardcover',
    fn() {
      const found = merged(anna);
      same(names(found), ['John Bayley (introduction)', 'Louise Maude (translator)', 'Aylmer Maude (translator)']);
      same([found.height, found.thickness, found.binding], [213, 46, 'Hardcover']);
    },
  },
  {
    name: 'a value is taken only from a record that lists the book\'s own ISBN',
    fn() {
      equal(fromLibraryOfCongress(plato.libraryOfCongress, confessions.isbn), null);
      equal(fromOpenLibraryEdition(json(plato.openLibraryEdition), confessions.isbn), null);
      equal(fromGoogleBooksVolume(json(plato.googleBooksVolume), confessions.isbn), null);
      equal(fromGoogleBooks(json(anna.googleBooksSearch), anna.isbn).title, 'Anna Karenina', 'not Democracy in America, which carries the same ISBN');
      ok(fromGoogleBooks(json(loeb.googleBooksSearch), loeb.isbn).title.startsWith('Euthyphro'), 'library scans without an ISBN are passed over');
    },
  },
  {
    name: 'the Library of Congress comes first for bibliographic facts, and pages as printed beat a page count',
    fn() {
      const [lc, edition, , volume] = readAll(plato);
      same([edition.year, edition.pages, volume.pages], ['2009', '1838', '1808']);
      const found = mergeFound([lc, edition, volume]);
      same([found.year, found.pages], ['1997', 'xxx, 1808']);
      equal(mergeFound([volume, { ...lc, pages: 'xxx, 1808' }]).pages, 'xxx, 1808', 'printed pages win even from a later source');
      equal(mergeFound([null, null]), null);
    },
  },
  {
    name: 'a record\'s other ISBNs are offered, each once, without a mistyped one, and no source gives a first printing',
    fn() {
      // Open Library's record for Chemnitz's Loci (9780758615473) also lists 9780758615466, and an
      // ISBN-10 whose digits are swapped (0785615477), which is left out. Read as a one-book record:
      const oneBook = { ...json(chemnitz.openLibraryEdition), pagination: '' };
      same(fromOpenLibraryEdition(oneBook, chemnitz.isbn).otherIsbns, ['9780758615466']);
      // As recorded it describes two volumes ("v. <1-2>"), so which ISBN is which book's cannot be told: none is offered.
      same(fromOpenLibraryEdition(json(chemnitz.openLibraryEdition), chemnitz.isbn).otherIsbns, []);
      same(fromGoogleBooksVolume(json(chemnitz.googleBooksVolume), chemnitz.isbn).otherIsbns, [], 'Google Books lists only this one');
      same(mergeFound([{ ...emptyFound('openlibrary'), isbn: '9780758615473', otherIsbns: ['9780758615466'] }, { ...emptyFound('googlebooks'), otherIsbns: [] }]).otherIsbns,
        ['9780758615466'], 'joined from every source');
      for (const book of [confessions, crime, chemnitz, plato, lewis, loeb, anna, na28, holmes]) equal(merged(book).firstPrinted, '', book.isbn);
      same(mergeFound([{ ...emptyFound('openlibrary'), isbn: '9780674990128', otherIsbns: ['9780434990122'] }, { ...emptyFound('googlebooks'), otherIsbns: ['9780434990122', '9780674990128'] }]).otherIsbns,
        ['9780434990122'], 'never the ISBN itself');
    },
  },
  {
    name: 'no source ever produces an original date, and a Bible is read like any book',
    fn() {
      for (const book of [confessions, crime, chemnitz, plato, lewis, loeb, anna, na28, holmes]) {
        const found = merged(book);
        ok(!('datings' in found) && !('originalDate' in found), `${book.isbn} has a date field`);
      }
      equal(merged(na28).binding, 'Paperback');
    },
  },
  {
    name: 'by lines name translators, editors and introductions as a person reads them',
    fn() {
      same(contributorsFrom('edited by Robert Kolb and Timothy J. Wengert ; translated by Charles Arand ... [et al.].'),
        [{ name: 'Robert Kolb', role: 'editor' }, { name: 'Timothy J. Wengert', role: 'editor' }, { name: 'Charles Arand', role: 'translator' }]);
      same(contributorsFrom('Leo Tolstoy ; introduction by John Sutherland ; illustrated by Roman Pisarev.'),
        [{ name: 'John Sutherland', role: 'introduction' }, { name: 'Roman Pisarev', role: 'illustrator' }]);
      same(contributorsFrom('C.S. Lewis'), []);
    },
  },
  {
    name: 'bindings and heights as records write them',
    fn() {
      same(['Hardcover', 'paperback', 'Mass Market Paperback', 'Leather Bound', 'Bonded Leather', 'Library Binding', 'Audio CD'].map(bindingFromFormat),
        ['Hardcover', 'Paperback', 'Mass-market paperback', 'Leather', 'Bonded leather', 'Library binding', '']);
      same([heightInMm('24 cm.'), heightInMm('24 x 30 cm'), heightInMm('maps ;')], [240, 240, null]);
    },
  },
  {
    name: 'a contents note ending each title in "---" gives clean titles, and a part\'s heading after "Part I." is not a work',
    fn() {
      // Shortened from HathiTrust's record of The Marx-Engels Reader, 2d ed. (Norton, 1978), asked on 14 November 2026.
      const t = text => `<subfield code="t">${text}</subfield>`;
      const reader = '<record xmlns="http://www.loc.gov/MARC21/slim"><datafield tag="020" ind1=" " ind2=" "><subfield code="a">0393090400</subfield></datafield>'
        + '<datafield tag="245" ind1="1" ind2="4"><subfield code="a">The Marx-Engels reader /</subfield></datafield>'
        + '<datafield tag="505" ind1="0" ind2="0"><subfield code="g">Part I.</subfield>' + t('The early Marx.') + t('Discovering Hegel (Marx to his father) ---')
        + t('On the Jewish question ---') + t('Theses on Feuerbach ---') + '<subfield code="g">Part II.</subfield>' + t('The critique of capitalism.')
        + t('Wage labour and capital ---') + '</datafield></record>';
      same(fromLibraryOfCongress(reader, '9780393090406').contents.map(entry => entry.title),
        ['Discovering Hegel (Marx to His Father)', 'On the Jewish Question', 'Theses on Feuerbach', 'Wage Labour and Capital']);
    },
  },
  {
    name: 'volumes, parts and front matter are not offered as works, and a bookseller\'s "New Ed edition" reads "New ed."',
    fn() {
      const set = '<record xmlns="http://www.loc.gov/MARC21/slim"><datafield tag="020" ind1=" " ind2=" "><subfield code="a">9780758615404</subfield></datafield>'
        + '<datafield tag="245" ind1="1" ind2="0"><subfield code="a">Examination of the Council of Trent.</subfield></datafield>'
        + '<datafield tag="505" ind1="0" ind2=" "><subfield code="a">V. 1. Part I -- v. 2. Part II -- Introduction -- Index.</subfield></datafield></record>';
      same(fromLibraryOfCongress(set, '9780758615404').contents, []);
      equal(fromOpenLibraryEdition({ title: 'Anna Karenina', isbn_13: [anna.isbn], edition_name: 'New Ed edition' }, anna.isbn).editionStatement, 'New ed.');
      equal(merged(holmes).contents.length, 21, 'the works of a real anthology stay');
    },
  },
  {
    name: '"Test the key" says plainly whether a Google Books key works, and why not',
    fn() {
      equal(googleKeyVerdict(200, { items: [] }).works, true);
      // Google's answer to a key it does not know, as sent on 10 November 2026.
      const invalid = { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT',
        errors: [{ reason: 'badRequest' }], details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }] } };
      ok(googleKeyVerdict(400, invalid).message.includes('copied whole'), 'an unknown key');
      ok(googleKeyVerdict(403, { error: { code: 403, details: [{ reason: 'SERVICE_DISABLED' }] } }).message.includes('Enable'), 'the Books API is off');
      ok(googleKeyVerdict(403, { error: { code: 403, details: [{ reason: 'API_KEY_SERVICE_BLOCKED' }] } }).message.includes('Books API'), 'restricted to other services');
      ok(googleKeyVerdict(429, null).message.includes('limit'), 'the daily limit');
      equal(googleKeyVerdict(500, null).message, 'Google Books refused the key (500).');
    },
  },
  // HathiTrust and set records (phase 15, step 3), against answers recorded on 11 November 2026.
  {
    name: 'HathiTrust gives the five dialogues of Loeb Plato I, each by Plato, from a title that lists them',
    fn() {
      const found = fromHathiTrust(loeb.hathiTrust, loeb.isbn);
      equal(found.source, 'hathitrust');
      same(found.contents.map(entry => `${entry.author} — ${entry.title}`), ['Plato — Euthyphro', 'Plato — Apology', 'Plato — Crito', 'Plato — Phaedo', 'Plato — Phaedrus']);
      same([found.series, found.seriesNumber, found.pages], ['Loeb Classical Library', '36', 'xxv, 583']);
      equal(found.set, '', 'a record for this volume alone, not the set');
    },
  },
  {
    name: 'a set record gives the set, the ISBN\'s volume and only that volume\'s works, in HathiTrust and the Library of Congress alike',
    fn() {
      for (const found of [fromHathiTrust(fathers.hathiTrust, fathers.isbn), fromLibraryOfCongress(fathers.libraryOfCongress, fathers.isbn)]) {
        same([found.title, found.set, found.volume, found.pages], ['', 'The Apostolic Fathers', '1', ''], `${found.source}: the set, not its title or "2 v."`);
        same(found.contents.map(entry => entry.title), ['I Clement', 'II Clement', 'Ignatius', 'Polycarp', 'Didache'], `${found.source}: volume 1 only`);
      }
    },
  },
  {
    name: 'a volume holding part of one work (the Iliad, books 1-12) offers no contents',
    fn() {
      const found = fromHathiTrust(iliad.hathiTrust, iliad.isbn);
      same([found.set, found.volume, found.contents.length, found.originalLanguage], ['Iliad', '1', 0, 'Greek']);
    },
  },
  {
    name: 'records of different books sharing one ISBN (Great Books of the Western World) give nothing rather than one of them at random',
    fn() {
      equal(fromHathiTrust(greatBooks.hathiTrust, greatBooks.isbn), null);
      equal(fromHathiTrust(poe.hathiTrust, poe.isbn), null, 'a book HathiTrust does not hold');
      equal(fromHathiTrust('not an answer', poe.isbn), null, 'an answer that is not JSON');
    },
  },
  {
    name: 'when only a set\'s record knew the book, it is called by the set and its volume; another source\'s title comes first',
    fn() {
      const homer = fromHathiTrust(oct.hathiTrust, oct.isbn);
      equal(mergeFound([homer]).title, 'Opera, vol. 1');
      equal(mergeFound([homer, { ...homer, source: 'openlibrary', title: 'Homeri Opera I', set: '', volume: '' }]).title, 'Homeri Opera I');
      equal(mergeFound([homer]).set, 'Opera');
    },
  },
  {
    name: 'on the phone Open Library\'s facts come first, but the works inside come from a library record that lists them',
    fn() {
      const openLibrary = { ...fromHathiTrust(loeb.hathiTrust, loeb.isbn), source: 'openlibrary', year: '2005', contents: [{ title: 'Introduction', author: '' }, { title: 'Euthyphro', author: '' }] };
      const hathi = fromHathiTrust(loeb.hathiTrust, loeb.isbn);
      const found = withLibraryContents(mergeFound([openLibrary, hathi]), [openLibrary, hathi]);
      equal(found.year, '2005', 'the printing in hand');
      equal(found.contents.length, 5, 'the five dialogues');
      equal(withLibraryContents(null, [hathi]), null);
    },
  },
  {
    name: 'a book without an ISBN is found by its LCCN or OCLC number, as typed or as catalogued',
    fn() {
      const byLccn = fromHathiTrust(fathers.hathiTrust, { lccn: '2003032744' });
      same([byLccn.title, byLccn.isbn, byLccn.identifiers.lccn], ['The Apostolic Fathers', '', '2003032744']);
      equal(fromLibraryOfCongress(fathers.libraryOfCongress, { lccn: '2002032744' }).title, 'The Apostolic Fathers', 'the Library of Congress gives its own LCCN');
      equal(fromHathiTrust(fathers.hathiTrust, { oclc: '(OCoLC)56058333' }).title, 'The Apostolic Fathers', 'by OCLC number, as catalogued');
      equal(fromHathiTrust(fathers.hathiTrust, { lccn: '1234567' }), null, 'a number no record has');
    },
  },
  // Wikidata (phase 15, step 7), against answers recorded on 12 November 2026.
  {
    name: 'Wikidata dates the five dialogues of Loeb Plato I and gives their Greek titles and standard abbreviations',
    fn() {
      const found = worksFromWikidata(JSON.parse(wikidata.plato.answer), wikidata.plato.titles);
      same([...found.keys()], ['Euthyphro', 'Apology', 'Crito', 'Phaedo', 'Phaedrus']);
      same(['wikidata', 'date', 'originalTitle'].map(key => found.get('Phaedo')[key]), ['Q244161', 'c. 360 BC', 'Φαίδων']);
      ok(found.get('Phaedo').otherTitles.includes('Plat. Phaedo'), 'the standard abbreviation');
      equal(found.get('Crito').wikidata, 'Q267634', 'of the two items called "Crito", only the dated dialogue');
      for (const [title, work] of found) ok(parseDating(work.date).ok, `${title}: "${work.date}" reads as a date`);
    },
  },
  {
    name: 'Wikidata dates Poe\'s tales by when they were written or first published, not by later editions',
    fn() {
      const found = worksFromWikidata(JSON.parse(wikidata.poe.answer), wikidata.poe.titles);
      same(['The Raven', 'The Fall of the House of Usher', 'The Cask of Amontillado', 'Ligeia'].map(title => found.get(title).date), ['1845', '1839', '1846', '1838']);
      equal(found.get('The Raven').originalTitle, '', 'an English work has no other original title');
    },
  },
  {
    name: 'of two dated items with one title, Wikidata\'s well-described, long-known one is taken; two alike are left out',
    fn() {
      // Shortened from Wikidata's answer of 14 November 2026 for "Pride and Prejudice" by Austen.
      const row = (id, time, extra = {}) => ({ work: { value: `http://www.wikidata.org/entity/${id}` }, title: { value: 'Pride and Prejudice' },
        time: { value: time }, precision: { value: '11' }, ...extra });
      const answer = { results: { bindings: [row('Q108809625', '2015-01-01T00:00:00Z'), row('Q170583', '1813-01-28T00:00:00Z', { other: { value: 'First Impressions' } })] } };
      equal(worksFromWikidata(answer, ['Pride and Prejudice']).get('Pride and Prejudice').date, '1813');
      const alike = { results: { bindings: [row('Q500', '1813-01-28T00:00:00Z'), row('Q900', '2015-01-01T00:00:00Z')] } };
      equal(worksFromWikidata(alike, ['Pride and Prejudice']).size, 0, 'neither stands out');
    },
  },
  // Recorded on 16 November 2026, with the query that tells first publication (P577) from writing (P571).
  {
    name: 'Wikidata offers the first publication in the author\'s lifetime, not when it was written: Pride and Prejudice 1813, Frankenstein 1818',
    fn() {
      const austen = worksFromWikidata(JSON.parse(wikidata.austen.answer), wikidata.austen.titles).get('Pride and Prejudice');
      same([austen.date, austen.dateKind], ['1813', 'published'], 'and says which kind of date it is');
      equal(worksFromWikidata(JSON.parse(wikidata.shelley.answer), wikidata.shelley.titles).get(wikidata.shelley.titles[0]).date, '1818');
      ok(worksQuery(['Emma'], 'Jane Austen').includes('?kind'), 'the query tells the kinds apart');
    },
  },
  {
    name: 'a work first printed after its author died is dated when it was written, and only a printing is marked posthumous',
    fn() {
      const row = (kind, time) => ({ work: { value: 'http://www.wikidata.org/entity/Q1' }, title: { value: 'Pensées' }, kind: { value: `http://www.wikidata.org/prop/${kind}` },
        time: { value: time }, precision: { value: '9' }, died: { value: '1662-08-19T00:00:00Z' } });
      const written = worksFromWikidata({ results: { bindings: [row('P577', '1670-01-01T00:00:00Z'), row('P571', '1657-01-01T00:00:00Z')] } }, ['Pensées']).get('Pensées');
      same([written.date, written.dateKind, written.posthumous], ['1657', 'written', false]);
      const printed = worksFromWikidata({ results: { bindings: [row('P577', '1670-01-01T00:00:00Z')] } }, ['Pensées']).get('Pensées');
      same([printed.date, printed.posthumous], ['1670', true]);
    },
  },
  {
    name: '"The Bondage of the Will" finds Wikidata\'s "On the Bondage of the Will"',
    fn() {
      ok(worksQuery(wikidata.luther.titles, wikidata.luther.author).includes('"On the Bondage of the Will"@en'), 'asked with "On"');
      ok(worksQuery(['On the Trinity'], 'Augustine').includes('"The Trinity"@en'), 'and without it');
      const found = worksFromWikidata(JSON.parse(wikidata.luther.answer), wikidata.luther.titles).get('The Bondage of the Will');
      same([found.wikidata, found.date, found.originalTitle], ['Q1180745', '1525', 'De Servo Arbitrio']);
    },
  },
  // Recorded on 17 November 2026, with the query that also asks each work's own language.
  {
    name: 'a work with titles in many languages takes the one in its own language: the City of God in Latin, Werther in German, Frankenstein in none',
    fn() {
      const read = (answer, title) => {
        const work = worksFromWikidata(JSON.parse(answer.answer), answer.titles).get(title);
        return [work.originalTitle, work.originalLanguage];
      };
      same(read(wikidata.cityOfGod, 'The City of God'), ['De civitate Dei contra paganos', 'Latin'], 'not its Japanese title');
      same(read(wikidata.rhetoric, 'Rhetoric'), ['Ῥητορική', 'Greek']);
      same(read(wikidata.werther, 'The Sorrows of Young Werther'), ['Die Leiden des jungen Werthers', 'German'], 'not its Polish title');
      same(read(wikidata.frankensteinTitles, 'Frankenstein; or, The Modern Prometheus'), ['', 'English'], 'an English work has no other original title');
      same(read(wikidata.sense, 'Sense and Sensibility'), ['', 'English'], 'not one of its French titles');
    },
  },
  {
    name: 'with several titles and no word on the work\'s language, no original title is guessed; a single title is still taken',
    fn() {
      const row = (title, lang) => ({ work: { value: 'http://www.wikidata.org/entity/Q1' }, title: { value: 'Faust' }, anyTitle: { value: title, 'xml:lang': lang } });
      const several = worksFromWikidata({ results: { bindings: [row('Faust', 'de'), row('ファウスト', 'ja')] } }, ['Faust']).get('Faust');
      same([several.originalTitle, several.originalLanguage], ['', '']);
      const one = worksFromWikidata({ results: { bindings: [row('Faust. Eine Tragödie', 'de')] } }, ['Faust']).get('Faust');
      same([one.originalTitle, one.originalLanguage], ['Faust. Eine Tragödie', 'German']);
    },
  },
  {
    name: 'a work is found by its author\'s Wikidata ID however the name is spelt: Dostoevsky, Virgil',
    fn() {
      ok(worksQuery(wikidata.dostoevsky.titles, wikidata.dostoevsky.author, '', ['Q991']).includes('?author = wd:Q991'), 'asked by ID');
      ok(!worksQuery(['Emma'], 'Jane Austen', '', ['Q1; DROP']).includes('DROP'), 'only real IDs are asked');
      equal(worksFromWikidata(JSON.parse(wikidata.dostoevsky.answer), wikidata.dostoevsky.titles).get('The Brothers Karamazov').date, '1880');
      equal(worksFromWikidata(JSON.parse(wikidata.virgil.answer), wikidata.virgil.titles).get('The Aeneid').wikidata, 'Q60220');
    },
  },
  {
    name: 'Wikidata names each work\'s authors, so a reader\'s card can offer Engels for a work of his',
    fn() {
      const row = (author, title) => ({ work: { value: 'http://www.wikidata.org/entity/Q1145929' }, title: { value: title },
        authorName: { value: author }, time: { value: '1845-01-01T00:00:00Z' }, precision: { value: '9' } });
      const answer = { results: { bindings: [row('Friedrich Engels', 'The Condition of the Working Class in England')] } };
      same(worksFromWikidata(answer, ['The Condition of the Working Class in England']).get('The Condition of the Working Class in England').authors, ['Friedrich Engels']);
      ok(worksQuery(['The German Ideology'], ['Karl Marx', 'Friedrich Engels']).includes('SELECT ?title ?work ?authorName '), 'the query asks for the names');
    },
  },
  {
    name: 'Wikidata says when each author died, for a date typed later than that; an unknown death gives none',
    fn() {
      same(worksFromWikidata(JSON.parse(wikidata.austen.answer), wikidata.austen.titles).get('Pride and Prejudice').deaths, [{ name: 'Jane Austen', died: 1817 }]);
      const row = (author, died) => ({ work: { value: 'http://www.wikidata.org/entity/Q1' }, title: { value: 'Capital' }, authorName: { value: author },
        time: { value: '1867-01-01T00:00:00Z' }, precision: { value: '9' }, ...(died ? { died: { value: died } } : {}) });
      const read = (...rows) => worksFromWikidata({ results: { bindings: rows } }, ['Capital']).get('Capital');
      same(read(row('Karl Marx', '1883-03-14T00:00:00Z'), row('Friedrich Engels', '1895-08-05T00:00:00Z')).deaths,
        [{ name: 'Karl Marx', died: 1883 }, { name: 'Friedrich Engels', died: 1895 }]);
      same(read(row('Plato', '-0347-01-01T00:00:00Z'), row('Plato', '-0346-01-01T00:00:00Z')).deaths, [{ name: 'Plato', died: -347 }], 'of two dates given, the later');
      same(read(row('Karl Marx')).deaths, []);
      // Wikidata writes "died, but when is not known" as an address, not a date.
      const unknown = read(row('Karl Marx', 'http://www.wikidata.org/.well-known/genid/8f2a'));
      same([unknown.deaths, unknown.posthumous], [[], false], 'not the year 0, which would make every work posthumous');
    },
  },
  {
    name: "Wikidata gives each original title's language, and marks a date after the author's death as posthumous",
    fn() {
      equal(worksFromWikidata(JSON.parse(wikidata.plato.answer), wikidata.plato.titles).get('Phaedo').originalLanguage, 'Greek');
      // Shortened from Wikidata's answers of 14 November 2026 (The Marx-Engels Reader): Marx died in 1883.
      const row = (id, title, time, original, lang) => ({ work: { value: `http://www.wikidata.org/entity/${id}` }, title: { value: title },
        time: { value: time }, precision: { value: '9' }, original: { value: original, 'xml:lang': lang }, died: { value: '1883-03-14T00:00:00Z' } });
      const answer = { results: { bindings: [row('Q295347', 'Economic and Philosophic Manuscripts of 1844', '1932-01-01T00:00:00Z', 'Ökonomisch-philosophische Manuskripte', 'de'),
        row('Q1167658', 'The Poverty of Philosophy', '1847-01-01T00:00:00Z', 'Misère de la philosophie', 'fr')] } };
      const found = worksFromWikidata(answer, ['Economic and Philosophic Manuscripts of 1844', 'The Poverty of Philosophy']);
      same(['date', 'posthumous', 'originalLanguage'].map(key => found.get('Economic and Philosophic Manuscripts of 1844')[key]), ['1932', true, 'German']);
      same(['date', 'posthumous', 'originalLanguage'].map(key => found.get('The Poverty of Philosophy')[key]), ['1847', false, 'French']);
      ok(worksQuery(['Capital'], 'Karl Marx').includes('wdt:P570'), "the author's death is asked in the same query");
      const both = worksQuery(['Anti-Dühring', 'Capital'], ['Karl Marx', 'Friedrich Engels', '']);
      ok(both.includes('"marx"') && both.includes('"engels"'), 'a reader of two authors is asked about both at once');
    },
  },
  // Recorded on 23 December 2026, with the query that also asks labels for every language and other titles.
  {
    name: 'an author whose only label is the one for every language is still found: Jane Austen; an English one comes first',
    fn() {
      const found = worksFromWikidata(JSON.parse(wikidata.austenShared.answer), wikidata.austenShared.titles);
      same(['Pride and Prejudice', 'Emma'].map(title => [found.get(title).date, found.get(title).authors.join()]), [['1813', 'Jane Austen'], ['1815', 'Jane Austen']]);
      const query = worksQuery(['Emma'], 'Jane Austen');
      ok(query.includes('"Emma"@en "Emma"@mul'), 'titles are asked under both labels');
      ok(query.includes('COALESCE(?englishName, ?sharedName)'), 'Plato, not Πλάτων');
    },
  },
  {
    name: 'a work that only goes by the title is taken when none of the author\'s lifetime is titled so: Frankenstein 1818; never by a translation\'s date',
    fn() {
      const novel = worksFromWikidata(JSON.parse(wikidata.frankensteinShort.answer), ['Frankenstein']).get('Frankenstein');
      same([novel.wikidata, novel.date], ['Q150827', '1818'], 'not the empty item, nor a Czech printing of 2015');
      equal(worksFromWikidata(JSON.parse(wikidata.oedipus.answer), ['Oedipus Rex']).size, 0, 'not the translation of 1883');
      const row = (id, named, time) => ({ work: { value: `http://www.wikidata.org/entity/${id}` }, title: { value: 'Capital' }, named: { value: named },
        time: { value: time }, precision: { value: '9' }, died: { value: '1883-03-14T00:00:00Z' } });
      const label = 'http://www.w3.org/2000/01/rdf-schema#label';
      const other = 'http://www.w3.org/2004/02/skos/core#altLabel';
      const read = rows => worksFromWikidata({ results: { bindings: rows } }, ['Capital']).get('Capital');
      equal(read([row('Q900', label, '1867-01-01T00:00:00Z'), row('Q5', other, '1859-01-01T00:00:00Z')]).wikidata, 'Q900', 'its own title counts first');
      equal(read([row('Q5', other, '1867-01-01T00:00:00Z')]).wikidata, 'Q5');
      equal(read([row('Q5', other, '1867-01-01T00:00:00Z'), row('Q5', label, '1867-01-01T00:00:00Z')]).wikidata, 'Q5', 'one item by both names is one work');
    },
  },
  {
    name: 'a century or decade is posthumous only when all of it follows the death: Church Dogmatics, "20th century", by Barth, who died in 1968',
    fn() {
      const read = (time, precision, died) => worksFromWikidata({ results: { bindings: [{ work: { value: 'http://www.wikidata.org/entity/Q1' }, title: { value: 'A' },
        time: { value: time }, precision: { value: precision }, died: { value: died } }] } }, ['A']).get('A').posthumous;
      const barth = '1968-12-10T00:00:00Z';
      same([read('2000-01-01T00:00:00Z', '7', barth), read('2001-01-01T00:00:00Z', '7', barth), read('2000-01-01T00:00:00Z', '9', barth)], [false, true, true]);
      same([read('1960-01-01T00:00:00Z', '8', barth), read('1970-01-01T00:00:00Z', '8', barth)], [false, true]);
      const sophocles = '-0405-01-01T00:00:00Z';
      same([read('-0401-01-01T00:00:00Z', '8', sophocles), read('-0399-01-01T00:00:00Z', '8', sophocles), read('-0400-01-01T00:00:00Z', '7', sophocles)], [false, true, true]);
    },
  },
  {
    name: 'a Wikidata date is written as a person types one, so the date parser reads it',
    fn() {
      same([wikidataDateText('-0360-01-01T00:00:00Z', 8), wikidataDateText('-0400-01-01T00:00:00Z', 7), wikidataDateText('+1845-01-29T00:00:00Z', 11), wikidataDateText('+1900-01-01T00:00:00Z', 7), wikidataDateText('+2000-01-01T00:00:00Z', 6)],
        ['c. 360 BC', '4th c. BC', '1845', '19th c.', '']);
    },
  },
  {
    name: 'the Wikidata query uses only standard SPARQL, asks all of a book\'s titles at once, and asks nothing without an author',
    fn() {
      const query = worksQuery(['The Raven', 'Say "hello"'], 'Edgar Allan Poe');
      ok(!query.includes('wikibase:label') && !query.includes('mwapi'), 'no label service');
      ok(query.includes('"The Raven"@en') && query.includes('"Raven"@en'), 'with and without the article');
      ok(query.includes('"Say \\"hello\\""@en'), 'quotes escaped');
      ok(query.includes('"poe"'), 'by the author\'s surname');
      equal(worksQuery(['Didache'], ''), '', 'an anonymous work is not asked by title alone');
    },
  },
  {
    name: 'stored Wikidata IDs are checked again: a merged item gives its new ID, a deleted one is named, a live one is left alone',
    fn() {
      ok(idsQuery(['Q68', 'not an id']).includes('wd:Q68') && !idsQuery(['Q68', 'not an id']).includes('not an id'));
      equal(idsQuery([]), '');
      const changes = readIdChecks(wikidata.idChecks, ['Q68', 'Q21697683', 'Q999999999999']);
      same([...changes], [['Q21697683', { mergedInto: 'Q68' }], ['Q999999999999', { missing: true }]]);
    },
  },
  // Testing day, batch 3 (14 November 2026): Loeb Euripides IV, ISBN 9780674990135. Open Library's
  // record came from a bookseller: "Loeb Classical #012 (Works)" as the subtitle and 1920 as the year;
  // HathiTrust's record says 1980, the printing in hand.
  {
    name: 'a bookseller\'s subtitle "Loeb Classical #012 (Works)" is the series Loeb Classical Library, number 12',
    fn() {
      same(seriesFromSubtitle('Loeb Classical #012 (Works)'), { series: 'Loeb Classical Library', seriesNumber: '12' });
      equal(seriesFromSubtitle('Vol. 30: Blaise Pascal'), null, 'a real subtitle stays');
      equal(seriesFromSubtitle('The Gospels as Eyewitness Testimony'), null);
    },
  },
  {
    name: 'merging Euripides IV: no subtitle, the series and number from it, and the 1980 year instead of 1920',
    fn() {
      const openLibrary = { ...emptyFound('openlibrary'), title: 'Euripides: Ion-Hippolytus-Medea-Alcestis', subtitle: 'Loeb Classical #012 (Works)', year: '1920', isbn: '9780674990135' };
      const hathiTrust = { ...emptyFound('hathitrust'), year: '1980', series: 'Loeb Classical Library', isbn: '9780674990135' };
      const merged = mergeFound([openLibrary, hathiTrust]);
      same([merged.subtitle, merged.series, merged.seriesNumber, merged.year], ['', 'Loeb Classical Library', '12', '1980']);
      equal(openLibrary.year, '1920', 'the answers themselves are not changed');
    },
  },
  {
    name: 'a book with an ISBN was printed in 1966 or later; a book without one may be older',
    fn() {
      ok(isYearTooEarly({ isbn: '9780674990135', year: '1920' }), '1920 is an older printing\'s year');
      ok(!isYearTooEarly({ isbn: '9780674990135', year: '1980' }));
      ok(!isYearTooEarly({ isbn: '', year: '1920' }), 'a book found by LCCN or OCLC number');
      equal(mergeFound([{ ...emptyFound('openlibrary'), year: '1920', isbn: '9780674990135' }]).year, '', 'left empty, to be asked');
    },
  },
  {
    name: 'Open Library\'s series split in two, ["Everyman\'s library ;", "259"], keeps its number',
    fn() {
      const found = fromOpenLibraryEdition({ title: 'Essays', isbn_13: ['9781857150582'], series: ["Everyman's library ;", '259'] }, '9781857150582');
      same([found.series, found.seriesNumber], ["Everyman's Library", '259']);
      const loebs = fromOpenLibraryEdition({ title: 'Lucretius', isbn_13: ['9781857150582'], series: ['Loeb classical library -- 24-25.'] }, '9781857150582');
      equal(loebs.seriesNumber, '24-25', 'no full stop after the number');
    },
  },
  {
    name: 'a bookseller\'s subject "Plays / Drama" offers the category Drama; a library heading offers none',
    fn() {
      same(categoriesFromSubjects(['Ancient, Classical & Medieval', 'Plays / Drama']), ['Drama']);
      same(categoriesFromSubjects(['FICTION / Classics', 'Fiction / General']), ['Fiction']);
      same(categoriesFromSubjects(['Christian saints -- Algeria -- Hippo (Extinct city) -- Biography']), []);
    },
  },
  {
    name: 'a Loeb, I Tatti or Dumbarton Oaks book is in its original and English; others start from the record',
    fn() {
      ok(isFacingPageSeries('Loeb Classical Library'));
      ok(isFacingPageSeries('The Loeb classical library [Latin authors]'));
      ok(isFacingPageSeries('I Tatti Renaissance Library') && isFacingPageSeries('Dumbarton Oaks Medieval Library'));
      ok(isFacingPageSeries('Murty Classical Library') && isFacingPageSeries('Clay Sanskrit Library'));
      ok(!isFacingPageSeries("Oxford World's Classics") && !isFacingPageSeries(''));
      equal(startingBookLanguages({ found: ['English'], series: 'Loeb Classical Library', original: 'Ancient Greek' }), 'Ancient Greek, English');
      equal(startingBookLanguages({ found: [], series: 'Penguin Classics', original: 'Latin' }), 'English');
      equal(startingBookLanguages({ found: ['German'], series: '', original: 'German' }), 'German');
    },
  },
  {
    name: '"This book is in" offers English, the original with English, and the original only',
    fn() {
      same(bookLanguageChoices('Latin').map(choice => choice.text), ['English', 'Latin, English', 'Latin']);
      same(bookLanguageChoices('Latin').map(choice => choice.label), ['English', 'Latin, English (facing pages)', 'Latin only']);
      same(bookLanguageChoices('English'), [], 'nothing to choose for a work written in English');
    },
  },
  {
    name: 'a Loeb volume is offered Loeb\'s own title: "Euripides IV: Ion. Hippolytus. Medea. Alcestis"',
    fn() {
      const works = ['Ion', 'Hippolytus', 'Medea', 'Alcestis'].map(title => ({ title, author: 'Euripides' }));
      const found = { ...emptyFound('hathitrust'), title: 'Euripides: Ion-Hippolytus-Medea-Alcestis', authors: ['Euripides'], series: 'Loeb Classical Library', set: 'Euripides in Four Volumes', volume: '4', contents: works };
      equal(loebStyleTitle(found), 'Euripides IV: Ion. Hippolytus. Medea. Alcestis');
      equal(loebStyleTitle({ ...found, volume: '29' }).split(':')[0], 'Euripides XXIX');
      equal(loebStyleTitle({ ...found, volume: '' }), '', 'no volume number, no offer');
      equal(loebStyleTitle({ ...found, series: 'Penguin Classics' }), '', 'only Loebs');
      equal(loebStyleTitle({ ...found, title: 'Euripides IV: Ion. Hippolytus. Medea. Alcestis' }), '', 'already so titled');
    },
  },
  {
    name: 'an exact BC year is Wikidata\'s own: its query service counts a year 0, and 44 BC comes as -0043',
    fn() {
      equal(wikidataDateText('-0043-01-01T00:00:00Z', 9), '44 BC');
      equal(wikidataDateText('0000-01-01T00:00:00Z', 9), '1 BC');
      equal(wikidataDateText('-0360-01-01T00:00:00Z', 8), 'c. 360 BC', 'a decade comes as it is');
    },
  },
  {
    name: 'Wikidata is asked for a play\'s first performance, which counts as its publication',
    fn() {
      ok(worksQuery(['Hamlet'], 'William Shakespeare').includes('(p:P1191 psv:P1191)'), 'the query');
      const row = { work: { value: 'http://www.wikidata.org/entity/Q1415903' }, title: { value: 'Philoctetes' }, authorName: { value: 'Sophocles' },
        kind: { value: 'http://www.wikidata.org/prop/P1191' }, time: { value: '-0408-01-01T00:00:00Z' }, precision: { value: '9' } };
      const play = worksFromWikidata({ results: { bindings: [row] } }, ['Philoctetes']).get('Philoctetes');
      same([play.date, play.dateKind], ['409 BC', 'published']);
    },
  },
  {
    name: 'Wikidata is asked in usual capitals, and for a surname with its accents',
    fn() {
      ok(worksQuery(['The brothers Karamazov'], 'Fyodor Dostoevsky').includes('"The Brothers Karamazov"@en'), 'capitals added');
      ok(worksQuery(['War And Peace'], 'Leo Tolstoy').includes('"War and Peace"@en'), 'capitals taken off');
      const query = worksQuery(['Wuthering Heights'], 'Emily Bronte\u0308');
      ok(query.includes('"bronte"') && query.includes('"brontë"'), 'both spellings');
    },
  },
  {
    name: 'notes "from" and an introduction "to" something are works; an introduction to the second edition is not',
    fn() {
      const works = ['Notes from the Underground', 'Introduction to the Devout Life', 'Notes on the State of Virginia'];
      const notWorks = ['Notes', 'Introduction to the second edition', 'Notes on the text', 'Notes on contributors', 'Preface to the English translation', 'Introduction by John Bayley'];
      same([...works, ...notWorks].filter(isWorkTitle), works);
    },
  },
  {
    name: 'a bookseller\'s record: the series leaves the title, a distributor and "S.l." are left out, each publisher is named once',
    fn() {
      const read = fields => mergeFound([fromOpenLibraryEdition({ title: 'X', isbn_13: ['9780679443650'], ...fields }, '9780679443650')]);
      const tom = read({ title: 'Uncle Tom\'s Cabin (Everyman\'s Library Classics)' });
      same([tom.title, tom.series], ['Uncle Tom\'s Cabin', 'Everyman\'s Library Classics']);
      const people = read({ publishers: ['St.Vladimir\'s Seminary Press', 'St. Vladimir\'s Seminary Press', 'Distributed by Random House'], publish_places: ['S.l'] });
      same([people.publisher, people.place], ['St.Vladimir\'s Seminary Press', '']);
      equal(read({ edition_name: 'First Scribner Paperback Fiction Edition (4)' }).editionStatement, 'First Scribner Paperback Fiction Edition');
      same(read({ languages: [{ key: '/languages/grc' }, { key: '/languages/mul' }] }).languages, ['Greek']);
    },
  },
  {
    name: 'Open Library\'s record of a whole set gives way to a library\'s record of the volume: Wright\'s Jesus and the Victory of God',
    fn() {
      const set = { ...emptyFound('openlibrary'), title: 'Christian Origins and the Question of God', year: '1992', describesSet: true };
      const volume = { ...emptyFound('hathitrust'), title: 'Jesus and the Victory of God', year: '1996', pages: 'xxi, 741' };
      const { title, year } = mergeFound([set, volume]);
      same([title, year], ['Jesus and the Victory of God', '1996']);
    },
  },
  {
    name: 'a second author the title page names is added, whom the record\'s author field leaves out',
    fn() {
      const found = { ...emptyFound(''), authors: ['Floyd L. Moreland'] };
      const answers = statementAuthors => [{ ...emptyFound('openlibrary'), authors: found.authors, statementAuthors }];
      same(withLibraryAuthors(found, answers(['Floyd L. Moreland', 'Rita M. Fleischer'])).authors, ['Floyd L. Moreland', 'Rita M. Fleischer']);
      same(withLibraryAuthors(found, answers(['Someone Else', 'Rita M. Fleischer'])).authors, ['Floyd L. Moreland'], 'a statement about other people is not used');
    },
  },
];
