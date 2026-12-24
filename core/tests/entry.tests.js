// The entry form's records: sample books entered from scratch, editing
// that stamps only what changed, and ISBNs.

import { otherIsbnsFromText, firstPrintedFromText, hasValidCheckDigit, publisherRows, publishersFromRows } from '../entry.js';
import { editionsWithIsbn, titlesAlike } from '../matching.js';
import { newRecord } from '../records.js';
import { buildLibrary, searchEntries } from '../library.js';
import { recordsFromForm, isbn13, anotherCopy, isBookBarcode, wishFromForm, formFromWish, isbnInText, volumesFromLines, nextVolumeLabel, withSetFacts, worksFromRows, withEntryDetails, locationProblem } from '../entry.js';
import { emptyFound } from '../lookup.js';
import { sameWikidataWorks } from '../matching.js';
import { validateRecord } from '../validate.js';
import { parseDating } from '../dating.js';
import { confessions, chadwick } from './samples.js';
import { equal, same, ok } from './check.js';

let counter = 0;
const context = (authors = []) => ({ newId: () => `t${String(++counter).padStart(11, '0')}`.replace(/[ilou]/g, 'x'), now: '2026-11-09T12:00:00Z', today: '2026-11-09', authors });

function blankForm(values) {
  return {
    title: '', subtitle: '', authors: [], contributors: [], publisher: '', place: '', year: '', editionStatement: '',
    series: '', seriesNumber: '', set: '', volume: '', isbn: '', pages: '', languages: [],
    medium: 'physical', logosId: '', contents: null,
    work: { title: '', originalTitle: '', originalLanguage: '', category: '', tags: [], datings: [] },
    copy: { binding: '', location: ['', '', '', ''], acquired: '', price: '', value: '', status: 'owned', markings: false, notes: '' },
    ...values,
  };
}

// "Same for all" on "Works in this book", left empty.
const NOTHING_SHARED = { author: '', originalLanguage: '', category: '', tags: [] };

export const tests = [
  {
    name: 'contents from a known set take each work\'s original title, language and translator; a piece stays inside the book; a changed line is saved as typed',
    fn() {
      const knownWorks = { set: 'Great Books of the Western World', works: [
        { author: 'Plato', title: 'Phaedo', originalTitle: 'Φαίδων', originalLanguage: 'Greek', date: 'c. 360 BC', translator: 'Benjamin Jowett', pages: '', piece: false },
        { author: 'Plato', title: 'Crito', originalTitle: 'Κρίτων', originalLanguage: 'Greek', date: 'c. 399 BC', translator: 'Benjamin Jowett', pages: '', piece: false },
        { author: 'Edgar Allan Poe', title: 'The Raven', originalTitle: '', originalLanguage: 'English', date: '1845', translator: '', pages: '', piece: true },
      ] };
      const form = blankForm({ title: 'Plato', contents: 'Plato — Phaedo — c. 360 BC\nPlato — Crito — 4th c. BC\nEdgar Allan Poe — The Raven — 1845', knownWorks });
      const result = recordsFromForm(form, null, context());
      same(result.problems, []);
      const works = result.records.filter(record => record.type === 'work');
      same(works.map(work => [work.title, work.originalTitle, work.originalLanguage, work.datings[0].note]),
        [['Phaedo', 'Φαίδων', 'Greek', 'from the Great Books of the Western World list'], ['Crito', 'Κρίτων', 'Greek', '']], 'a date typed over the list\'s has no list note');
      const edition = result.records.find(record => record.type === 'edition');
      same(edition.contents.map(entry => entry.translator), ['Benjamin Jowett', 'Benjamin Jowett', null]);
      same(edition.contents[2].piece, { title: 'The Raven', author: 'Edgar Allan Poe', originalTitle: null, date: '1845' });
      equal(edition.contents[2].work, null);
      for (const record of result.records) same(validateRecord(record), [], record.type);
    },
  },
  {
    name: 'a work the list puts in two volumes stays one work: the second volume links to the first volume\'s work',
    fn() {
      const knownWorks = { set: 'Great Books of the Western World', works: [
        { author: 'Edward Gibbon', title: 'The Decline and Fall of the Roman Empire', originalTitle: '', originalLanguage: 'English', date: '1776–1789', translator: '', pages: '', piece: false },
      ] };
      const lines = 'Edward Gibbon — The Decline and Fall of the Roman Empire — 1776–1789';
      const first = recordsFromForm(blankForm({ title: 'Gibbon I', contents: lines, knownWorks }), null, context());
      const work = first.records.find(record => record.type === 'work');
      const second = recordsFromForm(blankForm({ title: 'Gibbon II', contents: lines, knownWorks }), null, { ...context(first.records.filter(record => record.type === 'author')), setWorks: [work] });
      equal(second.records.filter(record => record.type === 'work').length, 0, 'no second work');
      equal(second.records.find(record => record.type === 'edition').contents[0].work, work.id);
    },
  },
  {
    name: 'a later volume of a known set does not join a work to one of the same title by another author',
    fn() {
      const play = author => ({ author, title: 'Electra', originalTitle: '', originalLanguage: 'Greek', date: '', translator: '', pages: '', piece: false });
      const first = recordsFromForm(blankForm({ title: 'Sophocles II', contents: 'Sophocles — Electra', knownWorks: { set: 'The Complete Greek Tragedies', works: [play('Sophocles')] } }), null, context());
      const sophocles = first.records.find(record => record.type === 'work');
      const second = recordsFromForm(blankForm({ title: 'Euripides V', contents: 'Euripides — Electra', knownWorks: { set: 'The Complete Greek Tragedies', works: [play('Euripides')] } }), null,
        { ...context(first.records.filter(record => record.type === 'author')), setWorks: [sophocles] });
      const euripides = second.records.find(record => record.type === 'work');
      ok(euripides && euripides.id !== sophocles.id, 'Euripides\' Electra is its own work');
    },
  },
  {
    name: 'volumes of a set pasted one per line give each its label and title',
    fn() {
      same(volumesFromLines('7 Plato\n8 Aristotle I\n\n  I/1 The Doctrine of the Word of God\n31\nIV – Church Dogmatics', 'Great Books'), [
        { volume: '7', title: 'Plato' },
        { volume: '8', title: 'Aristotle I' },
        { volume: 'I/1', title: 'The Doctrine of the Word of God' },
        { volume: '31', title: 'Great Books, vol. 31' },
        { volume: 'IV', title: 'Church Dogmatics' },
      ]);
      same(volumesFromLines('Aristotle I', 'Great Books'), [{ volume: '', title: 'Aristotle I' }], 'no label first: all title');
    },
  },
  {
    name: 'the next volume label counts on from the last number',
    fn() {
      equal(nextVolumeLabel('31'), '32');
      equal(nextVolumeLabel('I/1'), 'I/2');
      equal(nextVolumeLabel('9'), '10');
      equal(nextVolumeLabel('IV'), '', 'Roman numerals are left to the person');
      equal(nextVolumeLabel(''), '');
    },
  },
  {
    name: 'a scanned volume of Luther\'s Works takes the set\'s facts and keeps its own year',
    fn() {
      const set = { title: 'Luther\'s Works', publisher: 'Fortress Press', year: '1955', editionStatement: 'American edition', editors: ['Jaroslav Pelikan', 'Helmut T. Lehmann'], binding: 'Hardcover' };
      const found = { ...emptyFound('Open Library'), isbn: '9780800603311', title: 'Career of the Reformer I', publisher: 'Muhlenberg', year: 1957, contributors: [{ name: 'Helmut T. Lehmann', role: 'editor' }] };
      const volume = withSetFacts(found, set, '31');
      equal(volume.set, 'Luther\'s Works');
      equal(volume.volume, '31');
      equal(volume.publisher, 'Fortress Press', 'the set\'s publisher');
      equal(volume.year, 1957, 'the volume\'s own year');
      equal(volume.binding, 'Hardcover');
      same(volume.contributors.map(person => person.name), ['Helmut T. Lehmann', 'Jaroslav Pelikan'], 'each editor once');
      equal(withSetFacts({ ...found, year: null }, set, '32').year, '1955', 'the set\'s year when none was found');
      equal(found.set, '', 'the input is unchanged (an empty set, as emptyFound gives)');
    },
  },
  {
    name: 'the custom Imitation of Christ (#20) is entered from scratch, with no ISBN or publisher',
    fn() {
      const form = blankForm({
        title: 'The Imitation of Christ', authors: ['Thomas à Kempis'],
        work: { title: '', originalTitle: 'De Imitatione Christi', originalLanguage: 'Latin', category: '', tags: [], datings: [{ text: 'c. 1418–27', note: '', working: true }] },
        copy: { binding: 'Hand-bound leather', location: ['Home', '', '', ''], acquired: '', price: '', value: '120', status: 'owned', markings: false, notes: 'Custom made.' },
      });
      const result = recordsFromForm(form, null, context());
      same(result.problems, []);
      same(result.records.map(record => record.type), ['author', 'work', 'edition', 'copy']);
      for (const record of result.records) same(validateRecord(record), [], record.type);
      const work = result.records[1];
      same([work.datings[0].earliest, work.datings[0].latest, work.datings[0].certainty], [1418, 1427, 'circa']);
      same(result.records[3].valueHistory, [{ date: '2026-11-09', value: 120 }]);
      same(result.records[3].location, ['Home']);
    },
  },
  {
    name: 'NA28 (#6) is entered by pasting its contents, one work per line',
    fn() {
      const form = blankForm({ title: 'Novum Testamentum Graece', isbn: '978-3-438-05140-0', languages: ['Greek'], contents: 'Matthew — c. 80–90\nMark — c. 65–70\nRomans — c. 57' });
      const result = recordsFromForm(form, null, context());
      same(result.problems, []);
      const edition = result.records.find(record => record.type === 'edition');
      equal(edition.contents.length, 3);
      equal(edition.isbn, '9783438051400');
    },
  },
  {
    name: 'editing changes and stamps only the fields that changed, and reuses existing authors',
    fn() {
      const first = recordsFromForm(blankForm({ title: 'Confessions', authors: ['Augustine'] }), null, context());
      const author = first.records.find(record => record.type === 'author');
      const existing = {
        edition: first.records.find(record => record.type === 'edition'),
        copy: first.records.find(record => record.type === 'copy'),
        works: first.records.filter(record => record.type === 'work'),
      };
      const again = recordsFromForm(blankForm({ title: 'Confessions', authors: ['augustine'], copy: { ...blankForm({}).copy, value: '30' } }), existing, context([author]));
      same(again.records.map(record => record.type), ['copy'], 'only the copy changed');
      same(Object.keys(again.records[0].changed).sort(), ['value', 'valueHistory']);
    },
  },
  {
    name: 'changing only the shelf of a known set\'s volume changes only the copy: its pieces, translators and dating notes stay',
    fn() {
      const knownWorks = { set: 'Great Books of the Western World', works: [
        { author: 'Hippocrates', title: 'The Oath', originalTitle: '', originalLanguage: 'Greek', date: '', translator: 'Francis Adams', pages: '', piece: true },
        { author: 'Galen', title: 'On the Natural Faculties', originalTitle: '', originalLanguage: 'Greek', date: 'c. 170', translator: 'Arthur John Brock', pages: '163-215', piece: false },
        { author: 'Hippocrates', title: 'Aphorisms', originalTitle: '', originalLanguage: 'Greek', date: '', translator: 'Francis Adams', pages: '', piece: true },
      ] };
      const contents = 'Hippocrates — The Oath\nGalen — On the Natural Faculties — c. 170\nHippocrates — Aphorisms';
      const first = recordsFromForm(blankForm({ title: 'Hippocrates. Galen', contents, knownWorks }), null, context());
      const existing = { edition: first.records.find(r => r.type === 'edition'), copy: first.records.find(r => r.type === 'copy'), works: first.records.filter(r => r.type === 'work') };
      equal(existing.works[0].datings[0].note, 'from the Great Books of the Western World list');
      // The edit form shows only the works, and the one-work form when there is one.
      const copy = { ...blankForm({}).copy, location: ['Home', 'Study', 'A', '2'] };
      const again = recordsFromForm(blankForm({ title: 'Hippocrates. Galen', authors: ['Galen'], copy, work: { ...blankForm({}).work, originalLanguage: 'Greek', datings: [{ text: 'c. 170', note: 'from the Great Books of the Western World list', working: true }] } }), existing, context(first.records.filter(r => r.type === 'author')));
      same(again.records.map(r => r.type), ['copy'], 'only the copy changed');
      const asCollection = recordsFromForm(blankForm({ title: 'Hippocrates. Galen', contents: 'Galen — On the Natural Faculties — c. 170', copy }), existing, context(first.records.filter(r => r.type === 'author')));
      same(asCollection.records.map(r => r.type), ['copy'], 'the same through the contents box');
    },
  },
  {
    name: 'editing a collection keeps each work\'s second dating and notes, and changes only the working date that was retyped',
    fn() {
      const first = recordsFromForm(blankForm({ title: 'The Apostolic Fathers', contents: 'Didache — c. 100–120\nI Clement — c. 96' }), null, context());
      const works = first.records.filter(r => r.type === 'work');
      const didache = { ...works[0], datings: [{ ...works[0].datings[0], note: 'majority view' }, { ...works[0].datings[0], text: 'c. 50–70', note: 'early view', working: false }] };
      const existing = { edition: first.records.find(r => r.type === 'edition'), copy: first.records.find(r => r.type === 'copy'), works: [didache, works[1]] };
      const untouched = recordsFromForm(blankForm({ title: 'The Apostolic Fathers', contents: 'Didache — c. 100–120\nI Clement — c. 96' }), existing, context());
      equal(untouched.records.length, 0, 'nothing changed');
      const retyped = recordsFromForm(blankForm({ title: 'The Apostolic Fathers', contents: 'Didache — c. 110\nI Clement — c. 96' }), existing, context());
      const changed = retyped.records.find(r => r.type === 'work');
      same(changed.datings.map(d => [d.text, d.note, d.working]), [['c. 110', 'majority view', true], ['c. 50–70', 'early view', false]]);
    },
  },
  {
    name: 'two works with one title and different authors stay two works when their book is edited',
    fn() {
      const contents = 'Sophocles — Electra\nEuripides — Electra';
      const first = recordsFromForm(blankForm({ title: 'Greek Tragedies', contents }), null, context());
      const works = first.records.filter(r => r.type === 'work');
      const existing = { edition: first.records.find(r => r.type === 'edition'), copy: first.records.find(r => r.type === 'copy'), works };
      const again = recordsFromForm(blankForm({ title: 'Greek Tragedies', subtitle: 'II', contents }), existing, { ...context(first.records.filter(r => r.type === 'author')), usedElsewhere: () => false });
      same(again.records.map(r => r.type), ['edition'], 'only the subtitle changed');
      same(again.records[0].contents.map(entry => entry.work), works.map(work => work.id));
    },
  },
  {
    name: 'editing a book leaves its work\'s own title alone, and a work named like its book follows the book\'s new title',
    fn() {
      const first = recordsFromForm(blankForm({ title: 'The Confessions of St. Augustine', authors: ['Augustine'], work: { ...blankForm({}).work, title: 'Confessions' } }), null, context());
      const authors = first.records.filter(r => r.type === 'author');
      const existing = { edition: first.records.find(r => r.type === 'edition'), copy: first.records.find(r => r.type === 'copy'), works: first.records.filter(r => r.type === 'work') };
      const again = recordsFromForm(blankForm({ title: 'The Confessions of Saint Augustine', authors: ['Augustine'] }), existing, context(authors));
      same(again.records.map(r => r.type), ['edition'], 'the work keeps "Confessions"');
      const plain = recordsFromForm(blankForm({ title: 'Confesions', authors: ['Augustine'] }), null, context(authors));
      const typo = { edition: plain.records.find(r => r.type === 'edition'), copy: plain.records.find(r => r.type === 'copy'), works: plain.records.filter(r => r.type === 'work') };
      const fixed = recordsFromForm(blankForm({ title: 'Confessions', authors: ['Augustine'] }), typo, context(authors));
      equal(fixed.records.find(r => r.type === 'work').title, 'Confessions', 'a corrected title reaches the work');
    },
  },
  {
    name: 'a bad date or ISBN is refused with a plain message, and nothing is saved',
    fn() {
      const result = recordsFromForm(blankForm({ title: 'Test', isbn: '12345', work: { ...blankForm({}).work, datings: [{ text: 'sometime', working: true }] } }), null, context());
      equal(result.records.length, 0);
      ok(result.problems.some(problem => problem.includes('not an ISBN')), 'ISBN');
      ok(result.problems.some(problem => problem.includes('Could not read')), 'date');
    },
  },
  {
    name: 'a typed ISBN whose last digit does not fit is refused; one already saved on the book is let be',
    fn() {
      const slip = recordsFromForm(blankForm({ title: 'Confessions', isbn: '9780199537823' }), null, context());
      ok(slip.problems.some(problem => problem.includes('last digit')), 'a slip in typing');
      ok(recordsFromForm(blankForm({ title: 'Confessions', isbn: '0-19-953782-8' }), null, context()).problems.length === 0, 'a right ISBN-10');
      const first = recordsFromForm(blankForm({ title: 'Confessions', isbn: '9780199537822' }), null, context());
      const stored = { ...first.records.find(r => r.type === 'edition'), isbn: '9780199537823' };
      const existing = { edition: stored, copy: first.records.find(r => r.type === 'copy'), works: first.records.filter(r => r.type === 'work') };
      same(recordsFromForm(blankForm({ title: 'Confessions', isbn: '9780199537823', year: '2008' }), existing, context()).problems, [], 'saved before the check');
    },
  },
  {
    name: 'an ISBN-10 becomes an ISBN-13',
    fn() {
      equal(isbn13('0-19-953782-6'), '9780199537822');
      equal(isbn13('9780199537822'), '9780199537822');
      equal(isbn13('not an isbn'), null);
    },
  },
  {
    name: 'a book confirmed as the same work links to it and adds no new work (#13 joins #12)',
    fn() {
      const first = recordsFromForm(blankForm({ title: 'Confessions', authors: ['Augustine'] }), null, context());
      const work = first.records.find(record => record.type === 'work');
      const second = recordsFromForm(blankForm({ title: 'Confessions', workId: work.id, work: { ...blankForm({}).work, datings: [{ text: 'c. 397–400', working: true }] } }),
        null, { ...context(), works: new Map([[work.id, work]]) });
      same(second.problems, []);
      const types = second.records.map(record => record.type);
      ok(!types.includes('author'), 'no new author');
      same(types, ['work', 'edition', 'copy'], 'the work only gains its missing dating');
      equal(second.records[1].contents[0].work, work.id);
    },
  },
  {
    name: '"Possibly the same as…": a work Wikidata names with the same item is offered, and joined only when a person chose it',
    fn() {
      const phaedo = { ...recordsFromForm(blankForm({ title: 'Phaedo', authors: ['Plato'] }), null, context()).records.find(record => record.type === 'work'), wikidata: 'Q1059449' };
      const worksById = new Map([[phaedo.id, phaedo]]);
      const found = new Map([['Phaedo', { wikidata: 'Q1059449' }], ['Crito', { wikidata: 'Q1131620' }]]);
      same([...sameWikidataWorks(found, worksById)].map(([title, work]) => [title, work.id]), [['Phaedo', phaedo.id]], 'only the work with the same item');
      const lines = 'Plato — Crito\nPlato — Phaedo';
      const apart = recordsFromForm(blankForm({ title: 'Five Dialogues', contents: lines }), null, { ...context(), works: worksById });
      equal(apart.records.filter(record => record.type === 'work').length, 2, 'not joined on its own');
      const joined = recordsFromForm(blankForm({ title: 'Five Dialogues', contents: lines, sameWorks: { phaedo: phaedo.id } }), null, { ...context(), works: worksById });
      equal(joined.records.filter(record => record.type === 'work').length, 1, 'only Crito is new');
      equal(joined.records.find(record => record.type === 'edition').contents[1].work, phaedo.id);
    },
  },
  {
    name: 'each work of a collection takes the language and original title given on its own card, the rest the one answer',
    fn() {
      const lines = 'Lucretius — On the Nature of Things\nEpictetus — Discourses\nMarcus Aurelius — Meditations';
      const form = blankForm({
        title: 'Hellenistic Philosophy', contents: lines,
        work: { title: '', originalTitle: '', originalLanguage: 'Greek', category: '', tags: [], datings: [] },
        workDetails: [{ title: 'On the nature of things', originalLanguage: 'Latin', originalTitle: 'De rerum natura' }, { title: 'Discourses', originalLanguage: 'Greek', originalTitle: '' }],
      });
      const works = recordsFromForm(form, null, context()).records.filter(record => record.type === 'work');
      same(works.map(work => [work.title, work.originalLanguage, work.originalTitle]),
        [['On the Nature of Things', 'Latin', 'De rerum natura'], ['Discourses', 'Greek', null], ['Meditations', 'Greek', null]]);
      // Loeb Greek Lyric I: two works called "Fragments", told apart by their authors.
      const lyric = blankForm({
        title: 'Greek Lyric I', contents: 'Sappho — Fragments\nAlcaeus — Fragments',
        workDetails: [{ title: 'Fragments', author: 'Sappho', originalLanguage: 'Greek', originalTitle: '' }, { title: 'Fragments', author: 'Alcaeus', originalLanguage: 'Latin', originalTitle: '' }],
      });
      same(recordsFromForm(lyric, null, context()).records.filter(record => record.type === 'work').map(work => work.originalLanguage), ['Greek', 'Latin']);
    },
  },
  {
    name: 'another copy of an edition is one new copy record (#16)',
    fn() {
      const copy = anotherCopy('n2a8ed7v1kcx', { binding: 'Leather-like', location: ['Home', 'Bedroom', '', ''], shelfOrder: 'g', notes: '' }, context());
      same([copy.type, copy.edition, copy.binding, copy.shelfOrder], ['copy', 'n2a8ed7v1kcx', 'Leather-like', 'g']);
      same(copy.location, ['Home', 'Bedroom']);
    },
  },
  {
    name: 'only a valid ISBN barcode is taken as a book',
    fn() {
      ok(isBookBarcode('9780199537822'), 'a real ISBN');
      ok(!isBookBarcode('9780199537823'), 'a wrong check digit');
      ok(!isBookBarcode('4006381333931'), 'a product barcode, not a book');
    },
  },
  {
    name: 'a wishlist item is made from its small form, edited field by field, and fills the entry form when bought',
    fn() {
      equal(wishFromForm({ title: ' ' }, null, context()).problems.length, 1, 'a title is needed');
      const { record } = wishFromForm({ title: 'Theological Commonplaces', authors: 'Johann Gerhard', translator: 'Richard J. Dinda', publisher: 'Concordia Publishing House', isbn: '', notes: 'Any volume; about $45 new.' }, null, context());
      same(validateRecord(record), []);
      same(record.contributors, [{ name: 'Richard J. Dinda', role: 'translator' }]);
      const edited = wishFromForm({ title: 'Theological Commonplaces', authors: 'Johann Gerhard', translator: 'Richard J. Dinda', publisher: 'Concordia Publishing House', notes: 'Volume 1 first.' }, record, { ...context(), now: '2026-11-10T09:00:00Z' }).record;
      same(Object.keys(edited.changed), ['notes'], 'only the note changed');
      const start = formFromWish(edited);
      equal(start.edition.title, 'Theological Commonplaces');
      equal(start.authorsText, 'Johann Gerhard');
      equal(start.notes, 'Volume 1 first.', 'the note goes to the new copy');
    },
  },
  {
    name: 'an ISBN is read from what was typed or from an Amazon link, and nothing else is taken for one',
    fn() {
      equal(isbnInText('https://www.amazon.com/Birth-Tragedy-Oxford-Worlds-Classics/dp/0199540144/ref=sr_1_1?keywords=birth'), '9780199540143');
      equal(isbnInText('https://www.amazon.com/gp/product/0199540144'), '9780199540143');
      equal(isbnInText('978-0-19-954014-3'), '9780199540143');
      equal(isbnInText('https://www.amazon.com/dp/B07XYZ1234'), null, 'a Kindle link has no ISBN');
      equal(isbnInText('https://a.co/d/abc123'), null, 'a short link has no ISBN');
      equal(isbnInText('The Birth of Tragedy 1872'), null, 'a title with a year is a title');
    },
  },
  // Collections made easy (phase 15, step 5).
  {
    name: 'a book turned into a collection sends its first work to the trash, unless another book holds it',
    fn() {
      const first = recordsFromForm(blankForm({ title: 'The Complete Works', authors: ['Michel de Montaigne'] }), null, context());
      const existing = { edition: first.records.find(r => r.type === 'edition'), copy: first.records.find(r => r.type === 'copy'), works: first.records.filter(r => r.type === 'work') };
      const authors = first.records.filter(r => r.type === 'author');
      const contents = 'Michel de Montaigne — Essays\nMichel de Montaigne — Travel Journal\nMichel de Montaigne — Letters';
      const alone = recordsFromForm(blankForm({ title: 'The Complete Works', contents }), existing, { ...context(authors), usedElsewhere: () => false });
      same(alone.records.filter(r => r.trashed).map(r => r.id), [existing.works[0].id], 'the old single work');
      const shared = recordsFromForm(blankForm({ title: 'The Complete Works', contents }), existing, { ...context(authors), usedElsewhere: () => true });
      equal(shared.records.filter(r => r.trashed).length, 0, 'held by another book: kept');
      const unknown = recordsFromForm(blankForm({ title: 'The Complete Works', contents }), existing, context(authors));
      equal(unknown.records.filter(r => r.trashed).length, 0, 'without knowing, nothing is trashed');
    },
  },
  {
    name: 'a collection whose contents are left blank is saved as one book; a list that held several works may not be emptied',
    fn() {
      const fresh = recordsFromForm(blankForm({ title: 'The Greek Plays', authors: ['Mary Lefkowitz'], contents: ' \n' }), null, context());
      same(fresh.problems, []);
      same(fresh.records.filter(r => r.type === 'work').map(r => r.title), ['The Greek Plays']);
      equal(fresh.records.find(r => r.type === 'edition').contentsToCome, true, 'and remembered as waiting for its contents');
      const single = { edition: fresh.records.find(r => r.type === 'edition'), copy: fresh.records.find(r => r.type === 'copy'), works: fresh.records.filter(r => r.type === 'work') };
      const authors = fresh.records.filter(r => r.type === 'author');
      const again = recordsFromForm(blankForm({ title: 'The Greek Plays', authors: ['Mary Lefkowitz'], publisher: 'Modern Library', contents: '' }), single, context(authors));
      same(again.problems, []);
      same(again.records.map(r => r.type), ['edition'], 'only the publisher changed; the work and its author are kept');
      const several = recordsFromForm(blankForm({ title: 'Plato I', contents: 'Plato — Euthyphro\nPlato — Apology' }), null, context());
      const held = { edition: several.records.find(r => r.type === 'edition'), copy: several.records.find(r => r.type === 'copy'), works: several.records.filter(r => r.type === 'work') };
      const emptied = recordsFromForm(blankForm({ title: 'Plato I', contents: '' }), held, context());
      ok(emptied.problems[0].includes('2 works'), emptied.problems[0]);
      same(emptied.records, []);
    },
  },
  {
    name: 'a height typed in Edit book is saved as measured; one left as it was keeps where it came from',
    fn() {
      const cataloged = { edition: { ...chadwick, height: 196, heightSource: 'catalog' }, copy: null, works: [confessions] };
      const heightAfter = values => {
        const result = recordsFromForm(blankForm({ title: chadwick.title, ...values }), cataloged, context());
        const edition = result.records.find(r => r.type === 'edition') || cataloged.edition;
        return result.problems.length ? result.problems : [edition.height, edition.heightSource];
      };
      same(heightAfter({ heightCm: '19.6' }), [196, 'catalog'], 'unchanged');
      same(heightAfter({}), [196, 'catalog'], 'a form without the box');
      same(heightAfter({ heightCm: '20.3' }), [203, 'measured']);
      same(heightAfter({ heightCm: '20,3' }), [203, 'measured'], 'a decimal comma');
      same(heightAfter({ heightCm: '' }), [null, null], 'cleared');
      ok(heightAfter({ heightCm: '203' })[0].includes('centimeters'), 'millimeters typed by mistake');
    },
  },
  {
    name: 'a line taken out of a collection\'s contents sends that work to the trash; the others are kept as they were',
    fn() {
      const first = recordsFromForm(blankForm({ title: 'Plato I', contents: 'Plato — Euthyphro\nPlato — Apology\nPlato — Crito' }), null, context());
      const works = first.records.filter(r => r.type === 'work');
      const existing = { edition: first.records.find(r => r.type === 'edition'), copy: first.records.find(r => r.type === 'copy'), works };
      const again = recordsFromForm(blankForm({ title: 'Plato I', contents: 'Plato — Euthyphro\nPlato — Apology' }), existing, { ...context(first.records.filter(r => r.type === 'author')), usedElsewhere: () => false });
      same(again.records.filter(r => r.trashed).map(r => r.title), ['Crito']);
      equal(again.records.find(r => r.type === 'edition').contents.length, 2);
    },
  },
  {
    name: 'a contents line naming "Karl Marx; Friedrich Engels" gives the work two authors, as "and" does',
    fn() {
      const result = recordsFromForm(blankForm({ title: 'The Marx-Engels Reader', contents: 'Karl Marx; Friedrich Engels — The German Ideology\nKarl Marx and Friedrich Engels — Manifesto of the Communist Party' }), null, context());
      same(result.records.filter(r => r.type === 'author').map(r => r.name), ['Karl Marx', 'Friedrich Engels']);
      const works = result.records.filter(r => r.type === 'work');
      same(works.map(w => w.authors.length), [2, 2]);
      same(works[0].authors, works[1].authors);
    },
  },
  {
    name: 'the new works of a collection take the language, category and tags asked once for the whole book',
    fn() {
      const work = { ...blankForm({}).work, originalLanguage: 'Greek', category: 'Patristics', tags: ['Church order'] };
      const result = recordsFromForm(blankForm({ title: 'The Apostolic Fathers I', contents: 'I Clement\nDidache', work }), null, context());
      const works = result.records.filter(r => r.type === 'work');
      same(works.map(w => [w.title, w.originalLanguage, w.category, w.tags.join()]), [['I Clement', 'Greek', 'Patristics', 'Church order'], ['Didache', 'Greek', 'Patristics', 'Church order']]);
      same(works.map(w => w.originalTitle), [null, null], 'no shared original title');
    },
  },
  {
    name: '"Works in this book" saves each work\'s fields, fills empty ones from "same for all", and keeps a disputed work\'s datings',
    fn() {
      const made = recordsFromForm(blankForm({ title: 'The Apostolic Fathers I', contents: 'I Clement — c. 96\nDidache\nPolycarp' }), null, context());
      const works = new Map(made.records.filter(r => r.type === 'work').map(w => [w.id, w]));
      const [clement, didache, polycarp] = [...works.values()];
      const disputed = { ...didache, datings: [{ text: 'c. 50–70', earliest: 50, latest: 70, certainty: 'circa', kind: null, note: 'early dating', working: false }, { text: 'c. 100–120', earliest: 100, latest: 120, certainty: 'circa', kind: null, note: 'majority view', working: true }] };
      works.set(didache.id, disputed);
      const row = (work, values) => ({ id: work.id, title: work.title, originalTitle: '', originalLanguage: '', dating: work.datings[0] ? work.datings[0].text : '', category: '', tags: [], ...values });
      const result = worksFromRows([
        row(clement, { originalTitle: 'Πρὸς Κορινθίους', category: 'Patristics' }),
        row(disputed, { dating: 'c. 50–70' }),
        row(polycarp, { dating: 'c. 110–140' }),
      ], { originalLanguage: 'Greek', category: 'Apostolic Fathers', tags: ['Early church'] }, works, context());
      same(result.problems, []);
      const after = new Map(result.records.map(w => [w.id, w]));
      same([after.get(clement.id).originalTitle, after.get(clement.id).category, after.get(clement.id).originalLanguage], ['Πρὸς Κορινθίους', 'Patristics', 'Greek'], 'its own category wins; the language comes from same for all');
      equal(after.get(clement.id).datings[0].text, 'c. 96', 'an unchanged date stays');
      equal(after.get(didache.id).datings.length, 2, 'a disputed work keeps both datings');
      same([after.get(polycarp.id).datings[0].earliest, after.get(polycarp.id).category], [110, 'Apostolic Fathers']);
      same(Object.keys(after.get(clement.id).changed).sort(), ['category', 'originalLanguage', 'originalTitle', 'tags'], 'only what changed is stamped');
      equal(worksFromRows([row(clement, { title: ' ' })], { originalLanguage: '', category: '', tags: [] }, works, context()).problems.length, 1, 'a work needs a title');
      equal(worksFromRows([row(polycarp, { dating: 'sometime' })], { originalLanguage: '', category: '', tags: [] }, works, context()).records.length, 0, 'an unreadable date saves nothing');
    },
  },
  {
    name: 'a kind already saved on a date is kept when the work is edited, and a new date has none',
    fn() {
      const [made] = recordsFromForm(blankForm({ title: 'Reader', contents: 'Friedrich Engels — Speech at the Graveside of Karl Marx — 1883' }), null, context()).records.filter(record => record.type === 'work');
      equal(made.datings[0].kind, null, 'a new date');
      // "delivered" was saved by the kind-of-work buttons of versions 1.25 to 1.29.
      const speech = { ...made, datings: [{ ...made.datings[0], kind: 'delivered' }] };
      const byId = new Map([[speech.id, speech]]);
      const row = values => ({ id: speech.id, title: speech.title, originalTitle: '', originalLanguage: 'English', dating: '1883', category: '', tags: [], ...values });
      equal(worksFromRows([row({ dating: '1883–84' })], NOTHING_SHARED, byId, context()).records[0].datings[0].kind, 'delivered', 'another date typed');
      equal(worksFromRows([row({ originalLanguage: 'German' })], NOTHING_SHARED, byId, context()).records[0].datings[0].kind, 'delivered', 'another field changed');
      equal(worksFromRows([row({ originalLanguage: '' })], NOTHING_SHARED, byId, context()).records.length, 0, 'nothing changed');
    },
  },
  {
    name: 'one author fills every work without one: Sanditon\'s pieces, saved with no author, become Jane Austen\'s in one go',
    fn() {
      const first = recordsFromForm(blankForm({ title: 'Emma', authors: ['Jane Austen'] }), null, context());
      const austen = first.records.find(record => record.type === 'author');
      const made = recordsFromForm(blankForm({ title: 'Sanditon', contents: 'Sanditon — 1817\nThe Watsons — 1804\nJane Austen: A Memoir\nPrayers' }), null, context());
      const works = made.records.filter(record => record.type === 'work');
      same(works.map(work => work.authors), [[], [], [], []], 'the record named no author');
      const byId = new Map(works.map(work => [work.id, work]));
      const row = (work, values) => ({ id: work.id, title: work.title, author: '', isAnonymous: false, originalTitle: '', originalLanguage: '', dating: work.datings[0] ? work.datings[0].text : '', category: '', tags: [], ...values });
      const rows = [row(works[0]), row(works[1]), row(works[2], { author: 'James Edward Austen-Leigh' }), row(works[3], { isAnonymous: true })];
      const result = worksFromRows(rows, { ...NOTHING_SHARED, author: 'jane austen' }, byId, context([austen]));
      same(result.problems, []);
      const after = new Map(result.records.filter(record => record.type === 'work').map(work => [work.title, work.authors]));
      same([after.get('Sanditon'), after.get('The Watsons')], [[austen.id], [austen.id]], 'the author already in the catalog, whatever the capitals');
      const added = result.records.filter(record => record.type === 'author');
      same(added.map(author => author.name), ['James Edward Austen-Leigh'], 'only a new name makes a new author');
      same(after.get('Jane Austen: A Memoir'), [added[0].id], 'its own author wins');
      ok(!after.has('Prayers'), 'a work answered "Anonymous" is left without one');
      same(Object.keys(result.records.find(record => record.title === 'Sanditon').changed), ['authors'], 'only the author is stamped');
      for (const record of result.records) same(validateRecord(record), [], record.type);
    },
  },
  {
    name: 'a work\'s authors are changed on "Works in this book" only when other names are typed',
    fn() {
      const made = recordsFromForm(blankForm({ title: 'The Marx-Engels Reader', contents: 'Karl Marx; Friedrich Engels — The German Ideology' }), null, context());
      const [marx, engels] = made.records.filter(record => record.type === 'author');
      const work = made.records.find(record => record.type === 'work');
      const byId = new Map([[work.id, work]]);
      const row = author => [{ id: work.id, title: work.title, author, isAnonymous: false, originalTitle: '', originalLanguage: '', dating: '', category: '', tags: [] }];
      // A second author record of the same name, as two phones could each make one.
      const twin = { ...marx, id: 'twin00000001' };
      const authors = [marx, engels, twin];
      const saved = (author, shared = NOTHING_SHARED) => worksFromRows(row(author), shared, byId, context(authors)).records;
      equal(saved('Karl Marx; Friedrich Engels').length, 0, 'left as it was, whichever record the name finds');
      equal(saved('Karl Marx and Friedrich Engels', { ...NOTHING_SHARED, author: 'Plato' }).length, 0, 'a work with authors is not filled');
      same(saved('Friedrich Engels')[0].authors, [engels.id]);
      same(saved('')[0].authors, [], 'an emptied box takes them away');
      equal(worksFromRows([{ ...row('')[0], author: undefined }], NOTHING_SHARED, byId, context(authors)).records.length, 0, 'a row without the box leaves them');
    },
  },
  {
    name: 'each work of Luther\'s Works 14 keeps its own translator: chosen while adding, typed on its line, or kept through an edit',
    fn() {
      const contents = 'Martin Luther — Psalm 117 — 1530 — trans. Edward Sittler\nMartin Luther — Psalm 118 — 1530\nMartin Luther — Psalms 1 and 2 — 1519 — trans. Someone';
      // The step "Who translated each work?" wins over a line; a row left at "Not known" means none.
      const workTranslators = [{ title: 'Psalm 118', translator: 'George Beto' }, { title: 'Psalms 1 and 2', translator: '' }];
      const first = recordsFromForm(blankForm({ title: 'Selected Psalms III', contents, workTranslators }), null, context());
      same(first.problems, []);
      const edition = first.records.find(record => record.type === 'edition');
      same(edition.contents.map(entry => entry.translator), ['Edward Sittler', 'George Beto', null]);
      const existing = { edition, copy: first.records.find(r => r.type === 'copy'), works: first.records.filter(r => r.type === 'work') };
      const edited = recordsFromForm(blankForm({ title: 'Selected Psalms III', contents: 'Martin Luther — Psalm 117 — 1530\nMartin Luther — Psalm 118 — 1530 — trans. G. Beto\nMartin Luther — Psalms 1 and 2 — 1519' }), existing, context(first.records.filter(r => r.type === 'author')));
      same(edited.records.find(r => r.type === 'edition').contents.map(entry => entry.translator), ['Edward Sittler', 'G. Beto', null], 'a line without one keeps it; a line naming one changes it');
    },
  },
  {
    name: '"Works in this book" changes a work\'s translator on the book\'s contents, and nothing when none changed',
    fn() {
      const first = recordsFromForm(blankForm({ title: 'Selected Psalms III', contents: 'Martin Luther — Psalm 117 — trans. Edward Sittler\nMartin Luther — Psalm 147' }), null, context());
      const edition = first.records.find(record => record.type === 'edition');
      const [psalm117, psalm147] = edition.contents.map(entry => entry.work);
      equal(withEntryDetails(edition, [{ id: psalm117, translator: 'Edward Sittler' }, { id: psalm147, translator: ' ' }], 'x'), edition, 'unchanged');
      const changed = withEntryDetails(edition, [{ id: psalm117, translator: '' }, { id: psalm147, translator: 'Edward Sittler' }], '2026-11-14T12:00:00Z');
      same(changed.contents.map(entry => entry.translator), [null, 'Edward Sittler']);
      equal(changed.changed.contents, '2026-11-14T12:00:00Z');
      same(validateRecord(changed), []);
    },
  },
  {
    name: 'the form reads other ISBNs as 13 digits, each once and never the ISBN itself, and names one that is not an ISBN',
    fn() {
      // Loeb Euripides IV prints the American ISBN and the British one (0 434 99012 4).
      same(otherIsbnsFromText('0 434 99012 4; 978-0-434-99012-2, 0674990129', '9780674990128'), { isbns: ['9780434990122'], problems: [] });
      same(otherIsbnsFromText('', null), { isbns: [], problems: [] });
      ok(otherIsbnsFromText('Heinemann', null).problems[0].includes('"Heinemann" is not an ISBN'));
      ok(otherIsbnsFromText('0 434 99012 5', null).problems[0].includes('last digit'), 'a slip in typing');
      ok(hasValidCheckDigit('0758615477') && !hasValidCheckDigit('0785615477') && hasValidCheckDigit('9780758615466'));
    },
  },
  {
    name: 'the form saves the first printing and the other ISBNs; a form without their boxes leaves them as they are',
    fn() {
      same(firstPrintedFromText(' 1912 '), { year: 1912, problem: null });
      same(firstPrintedFromText(''), { year: null, problem: null });
      ok(firstPrintedFromText('1912?').problem.includes('not a year'));
      const form = blankForm({ title: 'Euripides IV', authors: ['Euripides'], year: '1980', firstPrinted: '1912', isbn: '0674990129', otherIsbns: '0434990124' });
      const result = recordsFromForm(form, null, context());
      same(result.problems, []);
      const edition = result.records.find(record => record.type === 'edition');
      same([edition.year, edition.firstPrinted, edition.isbn, edition.otherIsbns], [1980, 1912, '9780674990128', ['9780434990122']]);
      same(validateRecord(edition), []);
      const existing = { edition, copy: result.records.find(record => record.type === 'copy'), works: result.records.filter(record => record.type === 'work') };
      const { firstPrinted, otherIsbns, ...withoutBoxes } = form;
      const again = recordsFromForm({ ...withoutBoxes, pages: 'xii, 478' }, existing, context(result.records.filter(record => record.type === 'author')));
      const edited = again.records.find(record => record.type === 'edition');
      same([edited.firstPrinted, edited.otherIsbns, edited.pages], [1912, ['9780434990122'], 'xii, 478']);
      ok(!('firstPrinted' in edited.changed), 'nothing stamped');
      equal(recordsFromForm({ ...form, firstPrinted: 'about 1912' }, null, context()).problems.length, 1, 'a year that cannot be read is asked again');
    },
  },
  {
    name: 'two publishers are two rows on the copyright page step, and are joined back in the same order with "; "',
    fn() {
      // As the catalog held Loeb Euripides IV and a Concordia book in November 2026.
      const loeb = publisherRows('Harvard University Press; William Heinemann', 'Cambridge, MA; London');
      same(loeb, [{ publisher: 'Harvard University Press', place: 'Cambridge, MA' }, { publisher: 'William Heinemann', place: 'London' }]);
      same(publishersFromRows(loeb), { publisher: 'Harvard University Press; William Heinemann', place: 'Cambridge, MA; London' });
      same(publisherRows(null, null), [{ publisher: '', place: '' }], 'one empty row to fill');
      same(publisherRows('Concordia Publishing House; Fortress Press', 'St. Louis'), [{ publisher: 'Concordia Publishing House', place: 'St. Louis' }, { publisher: 'Fortress Press', place: '' }]);
      same(publishersFromRows([{ publisher: 'Oxford University Press', place: '' }, { publisher: ' ', place: 'London' }, { publisher: '', place: '' }]),
        { publisher: 'Oxford University Press', place: 'London' }, 'empty rows and boxes leave no stray "; "');
    },
  },
  {
    name: 'scanning or searching a British ISBN finds the edition held under the American one',
    fn() {
      const form = blankForm({ title: 'Euripides IV', authors: ['Euripides'], isbn: '9780674990128', otherIsbns: '0434990124' });
      const library = buildLibrary(recordsFromForm(form, null, context()).records);
      same(editionsWithIsbn('9780434990122', library.entries).map(entry => entry.edition.title), ['Euripides IV']);
      same(editionsWithIsbn('9780674990128', library.entries).length, 1, 'the main ISBN as before');
      same(editionsWithIsbn('9780000000002', library.entries), []);
      same(searchEntries(library, '9780434990122').map(entry => entry.edition.title), ['Euripides IV']);
    },
  },
  {
    name: 'adding a revised work keeps its first date as the working dating and its final edition beside it, with the text this book prints',
    fn() {
      const form = blankForm({
        title: 'The Complete Grimm\'s Fairy Tales', authors: ['Jacob Grimm'], version: 'final edition, 1857',
        work: { title: '', originalTitle: '', originalLanguage: 'German', category: '', tags: [], datings: [{ text: '1812–15', note: '', working: true }], revised: '1857' },
      });
      const result = recordsFromForm(form, null, context());
      same(result.problems, []);
      const work = result.records.find(record => record.type === 'work');
      same(work.datings.map(dating => [dating.text, dating.kind, dating.working]), [['1812–15', null, true], ['1857', 'revised', false]]);
      const edition = result.records.find(record => record.type === 'edition');
      equal(edition.contents[0].version, 'final edition, 1857');
      equal(edition.variousTranslators, false, 'not chosen');
      for (const record of result.records) same(validateRecord(record), [], record.type);
      const alone = blankForm({ title: 'Tales', work: { ...form.work, datings: [], revised: '1857' } });
      ok(recordsFromForm(alone, null, context()).problems[0].includes('first edition\'s date'), 'a revision alone is asked to have a first date');
    },
  },
  {
    name: 'editing a book keeps its revision, version and "various translators" when the form has no box for them, and changes them when it does',
    fn() {
      const form = blankForm({
        title: 'Tales', authors: ['Jacob Grimm'], version: 'final edition, 1857', variousTranslators: true,
        work: { title: '', originalTitle: '', originalLanguage: 'German', category: '', tags: [], datings: [{ text: '1812–15', note: '', working: true }], revised: '1857' },
      });
      const added = recordsFromForm(form, null, context());
      const existing = {
        edition: added.records.find(record => record.type === 'edition'), copy: added.records.find(record => record.type === 'copy'),
        works: added.records.filter(record => record.type === 'work'),
      };
      equal(existing.edition.variousTranslators, true);
      const noBoxes = { ...form, version: undefined, variousTranslators: undefined, work: { ...form.work, revised: undefined } };
      const authors = added.records.filter(record => record.type === 'author');
      const kept = recordsFromForm(noBoxes, existing, context(authors));
      same(kept.problems, []);
      equal(kept.records.length, 0, 'nothing changed, nothing saved');
      const changed = recordsFromForm({ ...form, version: '', variousTranslators: false, work: { ...form.work, revised: '' } }, existing, context(authors));
      const work = changed.records.find(record => record.type === 'work');
      same(work.datings.map(dating => dating.text), ['1812–15'], 'an emptied box takes the revision away');
      const edition = changed.records.find(record => record.type === 'edition');
      same([edition.contents[0].version, edition.variousTranslators], [null, false]);
    },
  },
  {
    name: 'a card\'s final edition and version go to its work and its contents entry',
    fn() {
      const form = blankForm({
        title: 'Plutarch\'s Lives', contents: 'Plutarch — Themistocles — c. 100\nJohn Calvin — Institutes of the Christian Religion — 1536',
        workDetails: [{ title: 'Institutes of the Christian Religion', author: 'John Calvin', originalLanguage: 'Latin', originalTitle: '', datingKind: null, revised: '1559', version: 'final edition, 1559' }],
      });
      const result = recordsFromForm(form, null, context());
      same(result.problems, []);
      const institutes = result.records.find(record => record.type === 'work' && record.title.startsWith('Institutes'));
      same(institutes.datings.map(dating => [dating.text, dating.kind]), [['1536', null], ['1559', 'revised']]);
      const edition = result.records.find(record => record.type === 'edition');
      same(edition.contents.map(entry => entry.version), [null, 'final edition, 1559']);
    },
  },
  {
    name: '"Works in this book" keeps a work with a revision editable, as one dating and its revision, and sets each work\'s version',
    fn() {
      const first = { ...parseDating('1536').dating, kind: null, note: '', working: true };
      const revised = { ...parseDating('1559').dating, kind: 'revised', note: '', working: false };
      const institutes = { ...confessions, id: '1nst1tutes01', title: 'Institutes', datings: [first, revised] };
      const works = new Map([[institutes.id, institutes]]);
      const same0 = { originalLanguage: '', category: '', tags: [] };
      const row = values => ({ id: institutes.id, title: 'Institutes', originalTitle: institutes.originalTitle || '', originalLanguage: institutes.originalLanguage || '', dating: '1536', category: institutes.category || '', tags: institutes.tags, ...values });
      equal(worksFromRows([row({})], same0, works, context()).records.length, 0, 'the revision is kept when its box is not given');
      equal(worksFromRows([row({ revised: '1559' })], same0, works, context()).records.length, 0, 'or unchanged');
      const later = worksFromRows([row({ dating: '1536–39', revised: '1560' })], same0, works, context()).records[0];
      same(later.datings.map(dating => [dating.text, dating.kind, dating.working]), [['1536–39', null, true], ['1560', 'revised', false]], 'a work with a revision is not disputed: both change');
      same(worksFromRows([row({ revised: '' })], same0, works, context()).records[0].datings.map(dating => dating.text), ['1536']);
      const edition = { ...chadwick, contents: [{ work: institutes.id, piece: null, extent: 'complete', translator: null, version: null, pages: null, cite: false }] };
      const withVersion = withEntryDetails(edition, [{ id: institutes.id, translator: '', version: 'final edition, 1559' }], '2026-11-15T12:00:00Z');
      equal(withVersion.contents[0].version, 'final edition, 1559');
      equal(withEntryDetails(withVersion, [{ id: institutes.id, translator: '' }], 'x'), withVersion, 'a row without a version keeps it');
    },
  },
  {
    name: 'a book said to hold several works waits for its contents until two are listed or the box is unticked',
    fn() {
      const typed = { title: 'Candide and Other Stories', authors: ['Voltaire'], work: { title: '', originalTitle: '', originalLanguage: 'French', category: 'Fiction', tags: ['Satire'], datings: [] } };
      const added = recordsFromForm(blankForm({ ...typed, contents: '' }), null, context());
      const pick = (records, type) => records.filter(record => record.type === type);
      const held = { edition: pick(added.records, 'edition')[0], copy: pick(added.records, 'copy')[0], works: pick(added.records, 'work') };
      const authors = pick(added.records, 'author');
      const save = (form, existing = held) => recordsFromForm(blankForm({ ...typed, ...form }), existing, { ...context(authors), usedElsewhere: () => false });
      const editionOf = result => pick(result.records, 'edition')[0];
      equal(held.edition.contentsToCome, true);
      same(added.records.flatMap(validateRecord), []);
      same(save({ contents: '' }).records, [], 'saved again with nothing changed, nothing is written');
      equal(editionOf(save({ contents: '', publisher: 'Oxford' })).contentsToCome, true, 'an edit elsewhere leaves it waiting');
      const unticked = editionOf(save({ contents: null }));
      same([unticked.contentsToCome, unticked.contents], [false, held.edition.contents], 'one work after all');
      ok(unticked.changed.contentsToCome, 'the change is stamped for merging');
      const one = save({ contents: 'Voltaire — Candide — 1759' });
      equal(editionOf(one).contentsToCome, true, 'one work listed so far');
      const two = save({ contents: 'Voltaire — Candide — 1759\nVoltaire — Zadig — 1747' });
      equal(editionOf(two).contentsToCome, false);
      same(pick(two.records, 'work').filter(work => !work.trashed).map(work => [work.title, work.originalLanguage, work.category, work.tags]),
        [['Candide', 'French', 'Fiction', ['Satire']], ['Zadig', 'French', 'Fiction', ['Satire']]], 'its works take the language, category and tags given meanwhile');
      same(pick(two.records, 'work').filter(work => work.trashed).map(work => work.title), ['Candide and Other Stories'], 'the work that stood for the whole book goes to the trash');
      equal(editionOf(recordsFromForm(blankForm({ title: 'Candide', authors: ['Voltaire'] }), null, context())).contentsToCome, false, 'a single work never waits');
    },
  },
  {
    name: 'works listed without an author take the book\'s one author, and a line that names one keeps its own',
    fn() {
      const waiting = names => {
        const { records } = recordsFromForm(blankForm({ title: 'Sanditon', authors: names, contents: '' }), null, context());
        const pick = type => records.filter(record => record.type === type);
        return { existing: { edition: pick('edition')[0], copy: pick('copy')[0], works: pick('work') }, authors: pick('author') };
      };
      const listed = (names, form) => {
        const { existing, authors } = waiting(names);
        const result = recordsFromForm(blankForm({ title: 'Sanditon', authors: names, ...form }), existing, context(authors));
        const nameOf = new Map([...authors, ...result.records.filter(record => record.type === 'author')].map(author => [author.id, author.name]));
        const works = new Map([...existing.works, ...result.records.filter(record => record.type === 'work')].map(work => [work.id, work]));
        return result.records.find(record => record.type === 'edition').contents.map(entry => [works.get(entry.work).title, works.get(entry.work).authors.map(id => nameOf.get(id))]);
      };
      const contents = 'Sanditon\nThe Watsons\nJames Edward Austen-Leigh — A Memoir of Jane Austen';
      same(listed(['Jane Austen'], { contents, authorForWorks: 'Jane Austen' }),
        [['Sanditon', ['Jane Austen']], ['The Watsons', ['Jane Austen']], ['A Memoir of Jane Austen', ['James Edward Austen-Leigh']]]);
      // Of two authors none is guessed; the work already in the book keeps both.
      same(listed(['Jane Austen', 'Another Lady'], { contents: 'Sanditon\nThe Watsons', authorForWorks: '' }),
        [['Sanditon', ['Jane Austen', 'Another Lady']], ['The Watsons', []]]);
    },
  },
  {
    name: 'the one work listed so far takes a language, category and tags typed for all the works',
    fn() {
      const first = recordsFromForm(blankForm({ title: 'Tales', authors: ['Voltaire'], contents: 'Voltaire — Candide — 1759' }), null, context());
      const pick = type => first.records.filter(record => record.type === type);
      const existing = { edition: pick('edition')[0], copy: pick('copy')[0], works: pick('work') };
      equal(existing.edition.contentsToCome, true);
      const form = blankForm({ title: 'Tales', authors: ['Voltaire'], contents: 'Voltaire — Candide — 1759', work: { title: '', originalTitle: '', originalLanguage: 'French', category: 'Fiction', tags: ['Satire'], datings: [] } });
      const { records } = recordsFromForm(form, existing, context(pick('author')));
      same(records.map(record => [record.id, record.originalLanguage, record.category, record.tags]), [[existing.works[0].id, 'French', 'Fiction', ['Satire']]]);
    },
  },
  {
    name: 'an unchanged contents line stands for its work, even one called "1984", and a corrected title keeps the work',
    fn() {
      const typed = { title: 'Animal Farm and 1984', contents: 'x', contentsLines: [{ author: 'George Orwell', title: 'Animal Farm', date: '1945', translator: null }, { author: 'George Orwell', title: '1984', date: null, translator: null }] };
      const added = recordsFromForm(blankForm(typed), null, context());
      const pick = (records, type) => records.filter(record => record.type === type);
      same(pick(added.records, 'work').map(work => work.title), ['Animal Farm', '1984'], 'each card is saved as it stands');
      const existing = { edition: pick(added.records, 'edition')[0], copy: pick(added.records, 'copy')[0], works: pick(added.records, 'work').map(work => ({ ...work, tags: ['Politics'], originalLanguage: 'English' })) };
      const save = contents => recordsFromForm(blankForm({ title: typed.title, contents }), existing, { ...context(pick(added.records, 'author')), usedElsewhere: () => false });
      same(save('George Orwell — Animal Farm — 1945\nGeorge Orwell — 1984').records, [], 'saved with nothing changed, nothing is written');
      const [corrected, ...others] = pick(save('George Orwell — Animal Farm: A Fairy Story — 1945\nGeorge Orwell — 1984').records, 'work');
      same([corrected.id, corrected.title, corrected.tags, corrected.originalLanguage, others.length], [existing.works[0].id, 'Animal Farm: A Fairy Story', ['Politics'], 'English', 0]);
      const replaced = pick(save('George Orwell — Burmese Days — 1934\nGeorge Orwell — 1984').records, 'work');
      same(replaced.map(work => [work.title, Boolean(work.trashed), work.tags.length]), [['Burmese Days', false, 0], ['Animal Farm', true, 1]], 'another title is another work');
    },
  },
  {
    name: 'a title is another work\'s when its number differs, and the same work\'s when a letter or an ending does',
    fn() {
      ok(titlesAlike('Alecestic', 'Alcestis'));
      ok(titlesAlike('Phaedo', 'Phaedo, or On the Soul'));
      ok(!titlesAlike('Henry IV, Part 1', 'Henry IV, Part 2'));
      ok(!titlesAlike('Genesis I', 'Genesis II'));
      ok(!titlesAlike('Emma', 'Persuasion'));
    },
  },
  {
    name: 'an author\'s name spelled better on a book of theirs is corrected everywhere, and "Tolstoy, Leo" is the Leo Tolstoy held',
    fn() {
      const added = recordsFromForm(blankForm({ title: 'Fear and Trembling', authors: ['Soren Kierkegaard'] }), null, context());
      const pick = type => added.records.filter(record => record.type === type);
      const existing = { edition: pick('edition')[0], copy: pick('copy')[0], works: pick('work') };
      const again = recordsFromForm(blankForm({ title: 'Fear and Trembling', authors: ['Søren Kierkegaard'] }), existing, context(pick('author')));
      same(again.records.map(record => [record.type, record.name]), [['author', 'Søren Kierkegaard']]);
      const other = recordsFromForm(blankForm({ title: 'Either/Or', authors: ['Kierkegaard, Soren'] }), null, context(pick('author')));
      same(other.records.filter(record => record.type === 'author'), [], 'no second author');
    },
  },
  {
    name: 'two names in one box are two people, in Edit book too, and one saved that way before is let be',
    fn() {
      const people = [{ name: 'Richard Pevear and Larissa Volokhonsky', role: 'translator' }];
      const added = recordsFromForm(blankForm({ title: 'The Communist Manifesto', authors: ['Karl Marx and Friedrich Engels'], contributors: people }), null, context());
      const pick = type => added.records.filter(record => record.type === type);
      same(pick('author').map(author => author.name), ['Karl Marx', 'Friedrich Engels']);
      same(pick('edition')[0].contributors.map(person => person.name), ['Richard Pevear', 'Larissa Volokhonsky']);
      const old = { ...pick('edition')[0], contributors: [{ name: 'Simon and Schuster', role: 'other' }] };
      const again = recordsFromForm(blankForm({ title: old.title, authors: ['Karl Marx', 'Friedrich Engels'], contributors: old.contributors }), { edition: old, copy: pick('copy')[0], works: pick('work') }, context(pick('author')));
      same(again.records, []);
    },
  },
  {
    name: 'a place with an empty box before a filled one is asked about, and a copy put on another shelf goes last there',
    fn() {
      ok(locationProblem(['Home', '', 'Case 7', '']).startsWith('Room is empty while Case is filled in'));
      same([locationProblem(['Home', 'Study', '', '']), locationProblem(['', '', '', ''])], [null, null]);
      const copy = { ...blankForm({}).copy, location: ['Home', 'Study', 'Case 1', '2'], shelfOrder: 'm' };
      const added = recordsFromForm(blankForm({ title: 'Emma', authors: ['Jane Austen'], copy }), null, context());
      const pick = type => added.records.filter(record => record.type === type);
      const existing = { edition: pick('edition')[0], copy: pick('copy')[0], works: pick('work') };
      const save = location => recordsFromForm(blankForm({ title: 'Emma', authors: ['Jane Austen'], copy: { ...copy, location, shelfOrder: undefined } }), existing, context(pick('author')));
      same(save(['Home', 'Study', 'Case 1', '2']).records, []);
      equal(save(['Home', 'Study', 'Case 2', '1']).records[0].shelfOrder, null);
      ok(save(['Home', '', 'Case 2', '1']).problems.length, 'nothing is saved one level too high');
    },
  },
  {
    name: 'a set title typed in Edit book joins the set of that name, and a volume whose list has one work is complete',
    fn() {
      const set = newRecord('set', 's00000000001', '2026-12-24T12:00:00Z', { title: "Luther's Works" });
      const added = recordsFromForm(blankForm({ title: 'Lectures on Genesis' }), null, context());
      const pick = type => added.records.filter(record => record.type === type);
      const existing = { edition: pick('edition')[0], copy: pick('copy')[0], works: pick('work') };
      const joined = recordsFromForm(blankForm({ title: 'Lectures on Genesis', set: 'Luther’s works', volume: '1' }), existing, { ...context(), sets: [set] });
      equal(joined.records.find(record => record.type === 'edition').setRecord, set.id);
      const knownWorks = { set: "Luther's Works", works: [{ author: 'Martin Luther', title: 'Lectures on Genesis: Chapters 1-5', originalTitle: '', originalLanguage: 'Latin', date: '', translator: '', pages: '', piece: false }] };
      const listed = recordsFromForm(blankForm({ title: 'Lectures on Genesis', contents: 'Martin Luther — Lectures on Genesis: Chapters 1-5', knownWorks }), null, context());
      equal(listed.records.find(record => record.type === 'edition').contentsToCome, false);
    },
  },
  {
    name: 'a year with a slip in it is refused, and one saved before is let be',
    fn() {
      ok(recordsFromForm(blankForm({ title: 'Emma', year: '20003' }), null, context()).problems[0].includes('is not a year'));
      ok(!recordsFromForm(blankForm({ title: 'Emma', year: '2003' }), null, context()).problems.length);
    },
  },
  {
    name: 'pasted volumes keep a Roman label and "Vol."',
    fn() {
      same(volumesFromLines('I. Genesis\nVol. 2 Exodus\nVolume III Leviticus\nIn Praise of Folly', 'Works').map(line => [line.volume, line.title]),
        [['I', 'Genesis'], ['2', 'Exodus'], ['III', 'Leviticus'], ['', 'In Praise of Folly']]);
    },
  },
];
