// "Works in this book" (#/edit/<edition id>/works): one page to give every
// work of a collection its author, original title and language, its date, category
// and tags, and its own translator in this book (PLAN.md, "Book detail page"). "Same for all" fills a field for
// every work whose own box is left empty, so the five dialogues of Plato I
// take "Greek" and "Philosophy" in one go, and works saved with no author
// take one ("Anonymous" keeps a work out of that). The works' order and the list
// itself are changed in the entry form; this page only fills in each work.
// Building the records is core's job (worksFromRows in core/entry.js).

import { escapeHtml } from '../core/html.js';
import { parseDating, formatYearRange, opinionsOf, revisedDating, workingDating } from '../core/dating.js';
import { worksFromRows, withEntryDetails } from '../core/entry.js';
import { typedNames } from '../core/contents.js';
import { toggleHelp } from './field-help.js';
import { iconHtml } from './icons.js';
import { workDateQuestion } from '../core/date-search.js';
import { dateRuleHtml, searchLinkHtml, refreshSearchLink, revisedHtml, useVersionChip } from './date-help.js';
import { suggestAttributesHtml, wireSuggestions, catalogNames } from './suggest.js';

const attr = value => escapeHtml(value ?? '');
const fieldHtml = (label, name, value, suggest = '', separator = '') => `<label class="field">${escapeHtml(label)}`
  + `<input name="${name}" value="${attr(value)}"${suggest ? suggestAttributesHtml(suggest, separator) : ''} autocomplete="off"></label>`;
const splitTags = text => String(text || '').split(',').map(tag => tag.trim()).filter(Boolean);

// A work with no author is pointed out, since a record often names none for a collection.
function authorHtml(names) {
  const missingHtml = names.length ? '' : `<div class="field-tools"><button type="button" class="chip" data-action="anonymous" aria-pressed="false">Anonymous</button>`
    + '<span class="preview">No author is given for this work.</span></div>';
  return `<div><label class="field${names.length ? '' : ' is-missing'}">Author (several: separate with ;)`
    + `<input name="author" value="${attr(names.join('; '))}"${suggestAttributesHtml('authors', ';')} autocomplete="off"></label>${missingHtml}</div>`;
}

// Whether "Anonymous" is chosen, and the author box emptied or outlined to match.
function setAnonymous(row, isAnonymous) {
  const chip = row.querySelector('[data-action="anonymous"]');
  const box = row.querySelector('[name="author"]');
  if (chip) {
    chip.classList.toggle('is-on', isAnonymous);
    chip.setAttribute('aria-pressed', String(isAnonymous));
  }
  if (isAnonymous) box.value = '';
  box.closest('.field').classList.toggle('is-missing', !isAnonymous && !box.value.trim());
}

function rowHtml(work, i, { ownNames, authorNames, translator, version }) {
  // A final revised edition is no second opinion: a work with one dating and a revision is not disputed.
  const opinions = opinionsOf(work);
  const disputed = opinions.length > 1;
  const dating = workingDating(work);
  const revised = revisedDating(work);
  // The search sits right under the date box, where it is looked for (docs/decisions/screens.md, 23 December 2026).
  const searchHtml = `<p class="search-line">${searchLinkHtml(workDateQuestion(work.title, authorNames))}</p>`;
  const dateHtml = disputed
    ? `<p class="preview">${escapeHtml(`${opinions.length} datings (working: ${dating.text}); changed in the entry form of a book holding only this work.`)}</p><input type="hidden" name="dating" value="">${searchHtml}`
    : `${dateRuleHtml()}<label class="field">Original date<input name="dating" value="${attr(dating ? dating.text : '')}" placeholder="c. 397, 4th c. BC" autocomplete="off"><span class="preview" data-preview></span></label>${searchHtml}`
      + revisedHtml({ first: dating ? dating.text : '', revised: revised ? revised.text : '', version });
  return `<fieldset data-row="${attr(work.id)}"><legend>${escapeHtml(`${i + 1}. ${work.title}`)}</legend>
      ${fieldHtml('Title', 'title', work.title)}
      ${authorHtml(ownNames)}
      <div class="field-row">${fieldHtml('Original title', 'originalTitle', work.originalTitle)}${fieldHtml('Original language', 'originalLanguage', work.originalLanguage, 'languages')}</div>
      ${dateHtml}
      ${fieldHtml('Translator of this work, if not the whole book\'s', 'translator', translator)}
      <div class="field-row">${fieldHtml('Category', 'category', work.category, 'categories')}${fieldHtml('Tags (separate with ,)', 'tags', work.tags.join(', '), 'tags', ',')}</div>
    </fieldset>`;
}

/** Draw the page for one collection. */
export function render(container, state, actions) {
  const editionId = state.route.id.split('/')[0];
  const entry = state.library.entries.find(item => item.id === editionId);
  if (!entry) {
    container.innerHTML = '<p class="empty">This book is not in the catalog (it may be in the trash).</p>';
    return;
  }
  // The works as this page shows them; a sync while it is open makes the library anew.
  const drawnWorks = state.library.worksById;
  const works = entry.edition.contents.map(piece => entry.works.find(work => work.id === piece.work)).filter(Boolean);
  // Each work's own authors, or the book's when it names none.
  const namesOf = work => work.authors.map(id => (state.library.authorsById.get(id) || {}).name).filter(Boolean);
  const authorsOf = work => (namesOf(work).length ? namesOf(work) : entry.authors.map(author => author.name));
  const entryOf = work => entry.edition.contents.find(item => item.work === work.id) || {};
  const rowsHtml = works.map((work, i) => rowHtml(work, i, { ownNames: namesOf(work), authorNames: authorsOf(work), translator: entryOf(work).translator || '', version: entryOf(work).version || '' })).join('');
  const authorless = works.filter(work => !namesOf(work).length).length;
  const authorlessHtml = authorless ? `<p class="step-hint is-missing">${escapeHtml(`${authorless === works.length ? 'None of the works has an author' : authorless === 1 ? 'One work has no author' : `${authorless} works have no author`}. Type one here for all of them, or give each its own below ("Anonymous" if nobody knows).`)}</p>` : '';
  container.innerHTML = `<a class="back" href="#/book/${escapeHtml(entry.id)}">${iconHtml('back')} Back to the book</a>
    <div class="page-head"><h1 class="page-title">Works in this book</h1>
      <p class="page-meta">${escapeHtml(`${entry.edition.title}: ${works.length} works. Fill in what you know; everything can wait. Each work is shared by every book that holds it.`)}</p></div>
    <form class="form" id="works-form" novalidate>
      <div class="problems" hidden></div>
      <fieldset><legend>Same for all</legend>
        <p class="preview">Fills every work below whose own box is left empty.</p>
        ${authorlessHtml}${fieldHtml('One author for every work without one', 'sameAuthor', '', 'authors', ';')}
        <div class="field-row">${fieldHtml('Original language', 'sameLanguage', '', 'languages')}${fieldHtml('Category', 'sameCategory', '', 'categories')}</div>
        ${fieldHtml('Tags (separate with ,)', 'sameTags', '', 'tags', ',')}
      </fieldset>
      ${rowsHtml}
      <div class="actions"><a class="btn" href="#/edit/${escapeHtml(entry.id)}">Change the list of works</a></div>
    </form>
    <div class="form-save"><button class="btn btn-primary btn-big" type="submit" form="works-form">Save the works</button></div>`;

  const form = container.querySelector('form');
  wireSuggestions(form, catalogNames(state));
  form.querySelectorAll('[name="dating"]').forEach(showPreview);
  container.oninput = event => {
    // Once something is typed, leaving the page asks first (main.js).
    actions.setDraft('What you typed for these works is not saved yet.');
    if (event.target.name === 'dating') showPreview(event.target);
    if (event.target.name === 'author') setAnonymous(event.target.closest('[data-row]'), false);
  };
  // The search asks about the title and author as typed now.
  container.onclick = event => {
    if (event.target.dataset.help) { toggleHelp(container, event.target); return; }
    if (event.target.dataset.action === 'anonymous') {
      actions.setDraft('What you typed for these works is not saved yet.');
      setAnonymous(event.target.closest('[data-row]'), event.target.getAttribute('aria-pressed') !== 'true');
      return;
    }
    if (event.target.dataset.action === 'version-chip') { actions.setDraft('What you typed for these works is not saved yet.'); useVersionChip(event.target); return; }
    if (!event.target.dataset.searchWeb) return;
    const row = event.target.closest('[data-row]');
    const work = works.find(item => item.id === row.dataset.row);
    // The author as typed now: the work's own, else the one typed for all, else as saved.
    const typed = [row.querySelector('[name="author"]'), form.elements.sameAuthor].map(box => typedNames(box.value)).find(names => names.length);
    refreshSearchLink(event.target, workDateQuestion(row.querySelector('[name="title"]').value, typed || authorsOf(work)));
  };
  container.onsubmit = async event => {
    event.preventDefault();
    const value = (scope, name) => (scope.querySelector(`[name="${name}"]`) || { value: '' }).value;
    // A disputed work's row has no "Revised later?" box, so its revision stays as it is (undefined).
    const boxValue = (scope, name) => { const box = scope.querySelector(`[name="${name}"]`); return box ? box.value : undefined; };
    const rows = [...form.querySelectorAll('[data-row]')].map(row => ({
      id: row.dataset.row, title: value(row, 'title'), author: value(row, 'author'), isAnonymous: Boolean(row.querySelector('[data-action="anonymous"][aria-pressed="true"]')), originalTitle: value(row, 'originalTitle'), originalLanguage: value(row, 'originalLanguage'),
      dating: value(row, 'dating'), revised: boxValue(row, 'revised'),
      category: value(row, 'category'), tags: splitTags(value(row, 'tags')),
    }));
    const same = { author: value(form, 'sameAuthor'), originalLanguage: value(form, 'sameLanguage'), category: value(form, 'sameCategory'), tags: splitTags(value(form, 'sameTags')) };
    const result = worksFromRows(rows, same, drawnWorks, { newId: actions.newId, now: actions.now(), authors: [...state.library.authorsById.values()] });
    // Translators and the text each work is printed in are kept on the book's contents, so the edition changes with them.
    const details = [...form.querySelectorAll('[data-row]')].map(row => ({ id: row.dataset.row, translator: value(row, 'translator'), version: boxValue(row, 'version') }));
    const edition = withEntryDetails(entry.edition, details, actions.now());
    if (edition !== entry.edition && !result.problems.length) result.records.push(edition);
    const problems = form.querySelector('.problems');
    if (result.problems.length) {
      problems.textContent = result.problems.join(' ');
      problems.hidden = false;
      problems.scrollIntoView({ block: 'center' });
      return;
    }
    if (!result.records.length || await actions.saveRecords(result.records, { drawn: [entry.edition, ...works] })) {
      actions.setDraft('');
      const saved = result.records.filter(record => record.type === 'work').length;
      const note = [saved ? `${saved} ${saved === 1 ? 'work' : 'works'}` : '', edition !== entry.edition ? 'the translators and texts' : ''].filter(Boolean).join(' and ');
      actions.showNote(note ? `Saved ${note}` : 'Nothing was changed');
      actions.leaveForm(`#/book/${entry.id}`);
    }
  };
}

// How a typed date was read, under its box, as in the entry form.
function showPreview(input) {
  const preview = input.parentElement.querySelector('[data-preview]');
  if (!preview) return;
  if (!input.value.trim()) { preview.textContent = ''; return; }
  const read = parseDating(input.value);
  preview.classList.toggle('is-problem', !read.ok);
  preview.innerHTML = read.ok ? `Read as <strong>${escapeHtml(formatYearRange(read.dating.earliest, read.dating.latest))}</strong>` : escapeHtml(read.problem);
}
