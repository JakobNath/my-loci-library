// The parts of adding a book that are drawn as text and need no page: a
// collection's cards (ui/add-works.js), the questions asked once for a whole
// book (ui/add-questions.js) and the help beside every date box (ui/date-help.js). Runs in Node too (tests/core.test.mjs).

import { cardsFromLines, contentsFromCards, linesFromCards, workDetailsFromCards, fillAuthorlessCards, answerRestUnknown, cardAction, cardHtml, worksStepHtml } from '../ui/add-works.js';
import { fieldHtml, languageStepHtml, subjectsStepHtml } from '../ui/add-questions.js';
import { dateRuleHtml, UNUSUAL_CASES } from '../ui/date-help.js';
import { parseDating } from '../core/dating.js';
import { checkRows } from '../core/add-check.js';
import { tidyPastedContents } from '../core/contents.js';
import { equal, same, ok } from '../core/tests/check.js';

const about = (more = {}) => ({ wikidataOf: () => null, listDateOf: () => '', missing: new Set(), bookAuthors: [], deaths: [], ...more });

export const tests = [
  {
    name: 'a book whose record names no author: every card without one is pointed out, and one author fills them all',
    fn() {
      const cards = cardsFromLines('Sanditon — 1817\nThe Watsons\nJames Edward Austen-Leigh — A Memoir of Jane Austen\nPrayers', null);
      same(cards.map(card => [card.author, card.anonymous]), [['', false], ['', false], ['James Edward Austen-Leigh', false], ['', false]]);
      ok(cardHtml(cards[0], 0, about()).includes('field is-missing'), 'the empty author box is outlined');
      ok(cardHtml(cards[0], 0, about()).includes('>Anonymous</button>'), 'and "Anonymous" is offered');
      ok(!cardHtml(cards[2], 2, about()).includes('Anonymous'), 'not where an author is named');
      ok(worksStepHtml({ cards, allAuthor: '' }, about()).includes('One author for every work without one'));
      cardAction({ cards }, 'card-author', '', 3);
      equal(cards[3].anonymous, true);
      equal(fillAuthorlessCards(cards, 'Jane Austen'), 2);
      same(cards.map(card => card.author), ['Jane Austen', 'Jane Austen', 'James Edward Austen-Leigh', ''], 'an anonymous work and a named author are left');
      ok(!worksStepHtml({ cards, allAuthor: '' }, about()).includes('One author for every work without one'), 'nothing left to fill');
      equal(contentsFromCards(cards).split('\n')[0], 'Jane Austen — Sanditon — 1817');
    },
  },
  {
    name: 'a book\'s one author is on every card; of several, each card asks; a known set\'s work without an author is anonymous',
    fn() {
      same(cardsFromLines('Emma\nPersuasion', null, { authors: ['Jane Austen'] }).map(card => card.author), ['Jane Austen', 'Jane Austen']);
      const [ideology] = cardsFromLines('The German Ideology', null, { authors: ['Karl Marx', 'Friedrich Engels'] });
      same([ideology.author, ideology.anonymous], ['', false]);
      const listed = title => (title === 'Didache' ? { title: 'Didache', author: '', originalLanguage: 'Greek' } : null);
      same(cardsFromLines('Didache\nA work not in the list', null, { listed }).map(card => card.anonymous), [true, false]);
    },
  },
  {
    name: 'a card keeps "Anonymous" and its answers when the list of works is corrected',
    fn() {
      const cards = cardsFromLines('Didache\nPolycarp', null);
      cardAction({ cards }, 'card-author', '', 0);
      Object.assign(cards[0], { language: 'Greek', languageChosen: true });
      const [didache, polycarp, added] = cardsFromLines('Didache\nPolycarp\nDiognetus', cards);
      same([didache.anonymous, didache.language, polycarp.anonymous, added.anonymous], [true, 'Greek', false, false]);
    },
  },
  {
    name: '"Don\'t know the rest" answers a work with a date but no author, and not one whose date cannot be read',
    fn() {
      const cards = cardsFromLines('Sanditon — 1817\nThe Watsons\nPrayers', null);
      cards[2].date = 'soon';
      answerRestUnknown(cards);
      same(cards.map(card => Boolean(card.unknown)), [true, true, false]);
    },
  },
  {
    name: 'a card says when its date is later than its author\'s death',
    fn() {
      const [card] = cardsFromLines('Jane Austen — Sanditon — 1925', null);
      ok(cardHtml(card, 0, about({ deaths: [{ name: 'Jane Austen', died: 1817 }] })).includes('Jane Austen died in 1817, so 1925 is a later printing.'));
      ok(!cardHtml(card, 0, about()).includes('later printing'), 'nothing known, nothing said');
    },
  },
  {
    name: 'nothing beside a date box asks what kind of work it is, and a new date is saved with no kind',
    fn() {
      const [card] = cardsFromLines('Sophocles — Antigone — c. 441 BC', null);
      ok(!/What kind of work|date-kind|card-kind/.test(cardHtml(card, 0, about()) + dateRuleHtml()));
      ok(!('datingKind' in workDetailsFromCards([card])[0]));
    },
  },
  {
    name: 'the date help says the rule in one line, and every date it gives as an example can be typed as it stands',
    fn() {
      const html = dateRuleHtml();
      ok(html.includes('When it first came out. If it was never printed in the author&#39;s lifetime, when it was written.'), html);
      ok(html.includes('Unusual case?'));
      equal(UNUSUAL_CASES.length, 8);
      for (const item of UNUSUAL_CASES) {
        ok(item.work && item.date && item.title && html.includes(item.typed), item.work);
        ok(parseDating(item.typed).ok, `${item.work}: "${item.typed}"`);
      }
      same(parseDating(UNUSUAL_CASES[0].typed).dating.earliest, 1817, 'Sanditon, not the printing of 1925');
    },
  },
  {
    name: 'a collection to be listed later is asked its language and category for all its works, and no original title',
    fn() {
      const book = { contents: null, language: 'Greek', originalTitle: '', category: '', tags: [], work: null, found: { title: 'The Greek Plays', authors: [] } };
      const later = languageStepHtml(book, true);
      ok(later.includes('What language were most of these works first written in?') && later.includes('once it is listed'), later);
      ok(!later.includes('name="originalTitle"') && languageStepHtml(book).includes('name="originalTitle"'), 'only a single work has one');
      ok(subjectsStepHtml(book, { categories: [], tags: [] }, [], true).includes('For every work in this book'));
    },
  },
  {
    name: 'a collection\'s cards are saved as they stand, and a work called "1984" is not read as a date',
    fn() {
      const [card] = cardsFromLines('George Orwell — 1984 — 1949', null);
      same(linesFromCards([{ ...card, date: '' }]), [{ author: 'George Orwell', title: '1984', date: null, translator: null }]);
    },
  },
  {
    name: 'a book joined to a work already held shows that work\'s details on the check, and none is called missing',
    fn() {
      const book = { found: { title: 'The Republic', authors: ['Plato'] }, language: '', category: '', tags: [], copy: {}, unknown: new Set() };
      const linkedWork = { originalLanguage: 'Greek', originalTitle: 'Πολιτεία', category: 'Philosophy', tags: ['Justice'] };
      const rows = checkRows(book, { linkedWork, linkedDating: 'c. 375 BC' })[1].rows;
      same(rows.map(row => [row.value.split(' (')[0], row.state]), [['Greek', 'filled'], ['Πολιτεία', 'filled'], ['c. 375 BC', 'filled'], ['Philosophy', 'filled'], ['Justice', 'filled']]);
    },
  },
  {
    name: 'a price or height box takes cents, and a pasted list keeps years written as the app writes them',
    fn() {
      ok(fieldHtml('Price paid', 'price', '', { type: 'number' }).includes('step="any"'));
      same(tidyPastedContents('Augustine — Confessions — 397\nAnselm — Proslogion — c. 1077\nAquinas — Summa Theologiae — c. 1265').split('\n').map(line => line.split(' — ')[2]), ['397', 'c. 1077', 'c. 1265']);
      same(tidyPastedContents('Romans 1\nGalatians 57\nEphesians 101'), 'Romans\nGalatians\nEphesians', 'a page column still goes');
      const sevastopol = 'Sevastopol in December 1854\nSevastopol in May 1855\nSevastopol in August 1855';
      equal(tidyPastedContents(sevastopol), sevastopol, 'years in titles stay');
    },
  },
];
