// The add screen's "Each work" step, for a book holding several works (an
// anthology, a reader, collected works): one card per work, asked while the
// book is in hand (docs/decisions/screens.md, "Adding fills the record while
// the book is in hand"). Each card has the work's title and author, the
// language it was first written in, its original title and its original
// date, with one "Search the web" link at its top asking for all four, and
// "Revised later?" under the date. A card is ticked once its author, language
// and date are answered (core/add-check.js). Above the cards, one author can be
// given to every work without one, and one date or the author's lifetime to
// every work without a date.
//
// The cards are made from the contents step's lines, and saved as they stand
// (linesFromCards); written as lines again, they fill that step's box.
// ui/add.js puts the step after the language step and saves the book.

import { escapeHtml } from '../core/html.js';
import { normalizeForSearch } from '../core/search.js';
import { parseContentsLines, typedNames } from '../core/contents.js';
import { parseDating, formatYearRange } from '../core/dating.js';
import { workDetailsQuestion, collectionDateQuestion } from '../core/date-search.js';
import { laterPrintingNote } from '../core/people.js';
import { cardAnswered, lacksAuthor } from '../core/add-check.js';
import { dateRuleHtml, searchLinkHtml, revisedHtml, dateNoteHtml, showDateNote } from './date-help.js';
import { attr, navHtml, isEnglish, LANGUAGES } from './add-questions.js';
import { suggestAttributesHtml } from './suggest.js';

/**
 * The cards for the contents lines. A work already given a card keeps its
 * answers (matched by title), so going back to correct the list loses nothing.
 * @param {string} text the contents, one work per line
 * @param {object[]|null} previous the cards so far
 * @param {{ authors: string[], listed: (title: string) => ({ author?: string, originalLanguage?: string, originalTitle?: string }|null) }} defaults
 *   authors: the book's, for a line naming none: one is filled in; of two or more (Marx and Engels) none is,
 *   and the card offers each as a chip, since they seldom wrote every work together;
 *   listed: a known set's details for a title; a work it gives no author (the Didache) is anonymous
 */
export function cardsFromLines(text, previous, { authors = [], listed = () => null } = {}) {
  const author = authors.length === 1 ? authors[0] : '';
  // By title and author: Sappho's and Alcaeus's "Fragments" are two cards. The names are compared one
  // by one, so "Marx; Engels" corrected to "Marx and Engels" is still the same card.
  const keyOf = (title, name) => `${normalizeForSearch(title)}|${typedNames(name).map(normalizeForSearch).join(';')}`;
  const kept = new Map((previous || []).map(card => [keyOf(card.title, card.author), card]));
  return parseContentsLines(text).map(line => {
    const old = kept.get(keyOf(line.title, line.author || author)) || kept.get(keyOf(line.title, ''));
    if (old) {
      const anonymous = old.anonymous && !line.author;
      return { ...old, title: line.title, author: line.author || old.author || (anonymous ? '' : author), anonymous, date: line.date || '', translator: line.translator || '' };
    }
    const inSet = listed(line.title);
    const list = inSet || {};
    return {
      title: line.title, author: line.author || author, anonymous: !line.author && Boolean(inSet) && !list.author,
      language: list.originalLanguage || '', languageChosen: Boolean(list.originalLanguage),
      originalTitle: list.originalTitle || null, // null: not given yet, so Wikidata's is shown
      date: line.date || '', dateUnknown: false, translator: line.translator || '',
      revised: '', version: '', // a revised work's final edition, and which text this book prints (format 7)
    };
  });
}

/** The cards as contents lines, as core/contents.js reads them: "Author — Title — date — trans. Name". */
export function contentsFromCards(cards) {
  return cards.map(card => [card.author, card.title, card.date, card.translator ? `trans. ${card.translator}` : '']
    .map(part => String(part || '').trim()).filter(Boolean).join(' — ')).join('\n');
}

/**
 * The cards as contents already read, for saving. Written as lines and read again, a card for
 * Orwell's "1984" with no date would come back as a work called "George Orwell".
 */
export function linesFromCards(cards) {
  const part = text => String(text || '').trim() || null;
  return cards.map(card => ({ author: part(card.author), title: part(card.title), date: part(card.date), translator: part(card.translator) })).filter(line => line.title);
}

/** What each card says beyond its line, for core/entry.js (form.workDetails). */
export function workDetailsFromCards(cards) {
  return cards.map(card => ({
    title: card.title, author: card.author || '', originalLanguage: card.language || '', originalTitle: card.originalTitle || '',
    revised: card.revised || '', version: card.version || '',
  }));
}

/**
 * Give a date to every card that has none and is not marked "Don't know"
 * (a whole collection written about the same time, or its author's lifetime).
 * Each card stays editable. Returns how many cards it filled.
 */
export function fillUndatedCards(cards, date) {
  const undated = cards.filter(card => !card.date && !card.dateUnknown && !card.unknown);
  for (const card of undated) card.date = date;
  return undated.length;
}

/**
 * Give an author to every card that has none and is not marked "Anonymous".
 * Each card stays editable. Returns how many cards it filled.
 */
export function fillAuthorlessCards(cards, author) {
  const authorless = cards.filter(lacksAuthor);
  for (const card of authorless) card.author = author;
  return authorless.length;
}

/** "Don't know the rest": every work still unanswered, except one whose date cannot be read, which is a slip to correct. */
export function answerRestUnknown(cards) {
  for (const card of cards) if (!cardAnswered(card) && (!card.date || parseDating(card.date).ok)) card.unknown = true;
}

/**
 * The authors a card offers with one tap: for a book of two or more authors,
 * each of them and "Both" (or "All"); the authors Wikidata gives for the work
 * ("Friedrich Engels (Wikidata)"), never filled in without a tap; and
 * "Anonymous", for a card with no author or a book of several. An author the
 * card already has is not offered alone.
 */
function authorChoices(card, bookAuthors, known) {
  const choices = [];
  if (bookAuthors.length > 1) {
    choices.push(...bookAuthors.map(name => ({ text: name, label: name })));
    choices.push({ text: bookAuthors.join(' and '), label: bookAuthors.length === 2 ? 'Both' : 'All' });
  }
  const fromWikidata = known && known.authors ? known.authors.join(' and ') : '';
  if (fromWikidata && !choices.some(item => item.text === fromWikidata)) choices.push({ text: fromWikidata, label: `${fromWikidata} (Wikidata)` });
  else if (fromWikidata) choices.find(item => item.text === fromWikidata).label += ' (Wikidata)';
  const offered = choices.length === 1 && choices[0].text === card.author ? [] : choices;
  return bookAuthors.length > 1 || !card.author ? [...offered, { text: '', label: 'Anonymous' }] : offered;
}

/** The original title a card shows: its own, else Wikidata's until the person types one. */
const shownOriginalTitle = (card, known) => card.originalTitle ?? (known && known.originalTitle) ?? '';

const answeredText = cards => `${cards.filter(cardAnswered).length} of ${cards.length} answered`;

/**
 * One card.
 * @param {{ wikidataOf: (title: string) => object|null, listDateOf: (title: string) => string, missing: Set<number>, deaths: { name: string, died: number }[] }} about
 *   wikidataOf: what Wikidata said about the work; listDateOf: an unchecked known list's date; missing: cards to outline;
 *   deaths: when the authors died, as far as the lookups know
 */
export function cardHtml(card, i, about) {
  const known = about.wikidataOf(card.title);
  const done = cardAnswered(card);
  // The language chips: the usual six, Wikidata's if it is another, and the card's own.
  const offered = [...new Set([...LANGUAGES, ...(known && known.originalLanguage ? [known.originalLanguage] : []), ...(card.language ? [card.language] : [])])];
  const chipsHtml = offered.map(language => {
    const label = known && known.originalLanguage === language && language !== card.language ? `${language} (Wikidata)` : language;
    return `<button type="button" class="chip${card.language === language ? ' is-on' : ''}" data-action="card-language" data-value="${attr(language)}" aria-pressed="${card.language === language}">${escapeHtml(label)}</button>`;
  }).join('');
  const foreign = card.language && !isEnglish(card.language);
  const originalHtml = foreign ? `<label class="field">Original title<input name="cardOriginalTitle" value="${attr(shownOriginalTitle(card, known))}" autocomplete="off">`
    + `${card.originalTitle === null && known && known.originalTitle ? '<span class="preview">From Wikidata; correct it if it is wrong.</span>' : ''}</label>` : '';
  // A date to tap: Wikidata's, unless it was printed after the author died (then the working date is when it was written).
  const suggestions = [];
  if (known && known.date && !known.posthumous && known.date !== card.date) suggestions.push({ text: known.date, label: `${known.date} (Wikidata)` });
  const listDate = about.listDateOf(card.title);
  if (listDate && listDate !== card.date) suggestions.push({ text: listDate, label: `${listDate} (the list, not yet checked)` });
  const suggestionsHtml = suggestions.map(item => `<button type="button" class="chip" data-action="card-date" data-value="${attr(item.text)}">${escapeHtml(item.label)}</button>`).join('');
  const posthumousHtml = known && known.date && known.posthumous
    ? `<p class="preview">${escapeHtml(`Wikidata: first printed ${known.date}, after the author died. The working date is when it was written.`)}</p>` : '';
  const read = card.date ? parseDating(card.date) : null;
  const previewText = !read ? '' : read.ok ? `Read as ${formatYearRange(read.dating.earliest, read.dating.latest)} (${read.dating.certainty})` : read.problem;
  const authorChipsHtml = authorChoices(card, about.bookAuthors || [], known).map(item => {
    const on = item.text === card.author && !lacksAuthor(card);
    return `<button type="button" class="chip${on ? ' is-on' : ''}" data-action="card-author" data-value="${attr(item.text)}" aria-pressed="${on}">${escapeHtml(item.label)}</button>`;
  }).join('');
  return `<fieldset class="work-card${about.missing.has(i) && !done ? ' is-missing' : ''}" data-card="${i}">
      <legend>${escapeHtml(`${done ? '✓ ' : ''}${i + 1}. ${card.title}`)}</legend>
      <p class="search-line">${searchLinkHtml(workDetailsQuestion(card.title, about.found || {}), 'card-details', 'Search the web: author, language, title and date')}</p>
      <label class="field">Title<input name="cardTitle" value="${attr(card.title)}" autocomplete="off"></label>
      <label class="field${lacksAuthor(card) ? ' is-missing' : ''}">Author (several: separate with ;)<input name="cardAuthor" value="${attr(card.author)}"${suggestAttributesHtml('authors', ';')} autocomplete="off"></label>
      ${authorChipsHtml ? `<div class="chips">${authorChipsHtml}</div>` : ''}
      <div class="field">First written in<div class="chips">${chipsHtml}</div></div>
      <label class="field">Another language<input name="cardLanguage" value="" autocomplete="off"></label>
      ${originalHtml}
      ${dateRuleHtml()}
      <label class="field">Original date<input name="cardDate" value="${attr(card.date)}" placeholder="c. 397, 1843, early 2nd c." autocomplete="off"><span class="preview" data-preview>${escapeHtml(previewText)}</span></label>
      ${dateNoteHtml(laterPrintingNote(card.date, typedNames(card.author), about.deaths))}
      <div class="chips">${suggestionsHtml}<button type="button" class="chip${card.dateUnknown && !card.date ? ' is-on' : ''}" data-action="card-unknown" aria-pressed="${card.dateUnknown && !card.date}">Don't know</button></div>
      ${posthumousHtml}
      ${revisedHtml({ first: card.date, revised: card.revised || '', version: card.version || '' }, { revisedName: 'cardRevised', versionName: 'cardVersion' })}
      <p><button type="button" class="link" data-action="card-remove">Not a work (a heading): remove</button></p>
    </fieldset>`;
}

/**
 * The step's screen.
 * @param {object} book the book being added; book.cards holds the cards
 * @param {object} about as for cardHtml, and wikidataHtml: the line about what Wikidata said, or is still asked;
 *   sameHtml: the "Possibly the same as…" line; nudged: whether Next was tapped with works unanswered;
 *   found: the book as found; lifetime: the author's lifetime, { name, text }, when the lookups know it
 */
export function worksStepHtml(book, about) {
  const cards = book.cards || [];
  const cardsHtml = cards.map((card, i) => cardHtml(card, i, about)).join('');
  const nudgeHtml = about.nudged && cards.some(card => !cardAnswered(card))
    ? `<p class="step-hint is-missing">${escapeHtml('Answer each outlined work, or tap "Don\'t know".')} <button type="button" class="chip" data-action="cards-unknown">Don't know the rest</button></p>` : '';
  return `<h2 class="step-title">The works in this book</h2>
    <p class="step-hint">Check each work against the book: its title and author, the language it was first written in, and when it was written. A work is ticked once its author, language and date are answered.</p>
    <p class="step-hint" data-works-count>${escapeHtml(answeredText(cards))}</p>
    ${about.wikidataHtml || ''}${about.sameHtml || ''}${nudgeHtml}
    <form class="form">${sameAuthorHtml(book)}${sameDateHtml(book, about)}${cardsHtml}${navHtml()}</form>`;
}

// Works with no author, as when a record names no one for a collection (Sanditon's 27 pieces): one author for all of them.
function sameAuthorHtml(book) {
  const count = book.cards.filter(lacksAuthor).length;
  if (!count) return '';
  return `<fieldset class="work-card"><legend>${escapeHtml(count === 1 ? 'One work has no author' : `${count} works have no author`)}</legend>
      <p class="preview">If an author is not known at all, tap "Anonymous" on that work.</p>
      <label class="field">One author for every work without one<input name="allAuthor" value="${attr(book.allAuthor || '')}"${suggestAttributesHtml('authors', ';')} autocomplete="off"></label>
      <div class="chips"><button type="button" class="chip" data-action="cards-all-author">Use for every work without an author</button></div>
    </fieldset>`;
}

// "All written about the same time?": one date, or the author's lifetime, for every work without one.
function sameDateHtml(book, about) {
  const lifetimeHtml = about.lifetime
    ? `<button type="button" class="chip" data-action="cards-lifetime" data-value="${attr(about.lifetime.text)}">${escapeHtml(`${about.lifetime.name}'s lifetime, ${about.lifetime.text}`)}</button>` : '';
  const read = book.allDate ? parseDating(book.allDate) : null;
  const problemHtml = read && !read.ok ? `<span class="preview is-problem">${escapeHtml(read.problem)}</span>` : '';
  return `<fieldset class="work-card"><legend>All written about the same time?</legend>
      <label class="field">One date for every work without a date<input name="allDate" value="${attr(book.allDate || '')}" placeholder="c. 100, 1843–48" autocomplete="off">${problemHtml}</label>
      <p class="search-line">${searchLinkHtml(collectionDateQuestion(about.found || {}), 'collection')}</p>
      <div class="chips"><button type="button" class="chip" data-action="cards-all-date">Use for every work without a date</button>${lifetimeHtml}</div>
    </fieldset>`;
}

/**
 * Read every card's boxes into book.cards. A language typed in "Another
 * language" wins over a chip.
 * @param {HTMLElement} stepArea the step on screen
 */
export function readCards(book, stepArea) {
  for (const box of stepArea.querySelectorAll('[data-card]')) {
    const card = book.cards[Number(box.dataset.card)];
    if (!card) continue;
    const value = name => (box.querySelector(`[name="${name}"]`) || { value: '' }).value.trim();
    card.title = value('cardTitle') || card.title;
    card.author = value('cardAuthor');
    if (card.author) card.anonymous = false;
    if (value('cardLanguage')) Object.assign(card, { language: value('cardLanguage'), languageChosen: true });
    // An empty box is "not given" (null), so Wikidata's title, which is kept anyway when the work is saved, still shows.
    if (box.querySelector('[name="cardOriginalTitle"]')) card.originalTitle = value('cardOriginalTitle') || null;
    card.date = value('cardDate');
    if (card.date) card.dateUnknown = false;
    card.revised = value('cardRevised');
    card.version = value('cardVersion');
  }
}

/**
 * A tap on a card: its language, author or "Anonymous", a date suggestion, "Don't know", or removing
 * it. Returns true when the whole step must be drawn again (a card was removed).
 */
export function cardAction(book, action, value, index) {
  const card = book.cards[index];
  if (!card) return false;
  if (action === 'card-language') Object.assign(card, { language: value, languageChosen: true });
  if (action === 'card-author') Object.assign(card, { author: value, anonymous: !value });
  if (action === 'card-date') Object.assign(card, { date: value, dateUnknown: false });
  if (action === 'card-unknown') Object.assign(card, { date: '', dateUnknown: !card.dateUnknown, revised: '' });
  if (action === 'card-remove') { book.cards.splice(index, 1); return true; }
  return false;
}

/** Draw one card again in place, and the count above, so a long list does not jump. */
export function redrawCard(stepArea, book, index, about) {
  const box = stepArea.querySelector(`[data-card="${index}"]`);
  if (box) box.outerHTML = cardHtml(book.cards[index], index, about);
  showCount(stepArea, book);
}

/** The count of answered works, and a card's tick and author box, after typing in it. */
export function showCount(stepArea, book, index = null) {
  const count = stepArea.querySelector('[data-works-count]');
  if (count) count.textContent = answeredText(book.cards || []);
  const card = index === null ? null : book.cards[index];
  const legend = card && stepArea.querySelector(`[data-card="${index}"] legend`);
  if (!legend) return;
  legend.textContent = `${cardAnswered(card) ? '✓ ' : ''}${index + 1}. ${card.title}`;
  stepArea.querySelector(`[data-card="${index}"] [name="cardAuthor"]`).closest('.field').classList.toggle('is-missing', lacksAuthor(card));
}

/**
 * How a card's typed date is read, under its box, and whether it is later than the author's death.
 * @param {{ name: string, died: number }[]} deaths as for cardHtml
 */
export function showCardPreview(stepArea, book, index, deaths) {
  const box = stepArea.querySelector(`[data-card="${index}"]`);
  const { date, author } = book.cards[index];
  const read = date ? parseDating(date) : null;
  box.querySelector('[data-preview]').textContent = !read ? '' : read.ok ? `Read as ${formatYearRange(read.dating.earliest, read.dating.latest)} (${read.dating.certainty})` : read.problem;
  showDateNote(box, laterPrintingNote(date, typedNames(author), deaths));
}
