// The entry and editing form: the book (edition), its work or its contents,
// and our copy. Typed dates are read as they are typed, with a preview.
// Names the catalog already holds are offered as they are typed (ui/suggest.js).
// Building the records is core's job (core/entry.js); this file only draws
// the form and reads it back.

import { escapeHtml } from '../core/html.js';
import { parseDating, formatYearRange, formatWorkDate, opinionsOf, revisedDating, workingDating } from '../core/dating.js';
import { contentsLine, parseContentsLines, typedNames } from '../core/contents.js';
import { recordsFromForm, formFromWish } from '../core/entry.js';
import { STATUSES, ROLES, withField } from '../core/records.js';
import { trashBook, trashRecord, restoreBook } from '../core/trash.js';
import { iconHtml } from './icons.js';
import { helpHtml, toggleHelp } from './field-help.js';
import { fillImages } from './images.js';
import { wireContentsBox, contentsReadHtml } from './paste-contents.js';
import { suggestAttributesHtml, wireSuggestions, catalogNames } from './suggest.js';
import { workDateQuestion, contentsQuestion, firstEditionQuestion, searchTitle } from '../core/date-search.js';
import { dateRuleHtml, searchLinkHtml, refreshSearchLink, revisedHtml, useVersionChip } from './date-help.js';
import { bindingChoicesHtml, toggleBindingChip, readBindingChoices } from './binding-choices.js';

const attr = value => escapeHtml(value ?? '');

// help: the field's name in FIELD_HELP (ui/field-help.js), for an "i" beside the label; decimal: a
// number that may have a fraction, so a phone's keypad has a point; suggest and separator: the names
// offered as the box is typed in.
function fieldHtml(label, name, value, { type = 'text', decimal = false, suggest = '', separator = '', wide = false, hint = '', help = false } = {}) {
  const helpParts = help ? helpHtml(name) : { button: '', text: '' };
  const labelHtml = help ? `<span class="field-label">${escapeHtml(label)}${helpParts.button}</span>` : escapeHtml(label);
  return `<label class="field"${wide ? ' style="grid-column:1/-1"' : ''}>${labelHtml}`
    + `<input name="${name}" type="${type}" value="${attr(value)}"${suggest ? suggestAttributesHtml(suggest, separator) : ''} autocomplete="off"${type === 'number' ? ` inputmode="${decimal ? 'decimal' : 'numeric'}"` : ''}>`
    + (hint ? `<span class="preview">${escapeHtml(hint)}</span>` : '') + `${helpParts.text}</label>`;
}

const WORK_DATES_SHOWN = 4; // a longer collection's dates are on "Works in this book"

// The year this book first came out in any edition. A collection's works have dates of their own,
// listed here because this box is where people look for them (docs/decisions/screens.md, 23 December 2026).
function firstPrintedHtml(edition, works, question, { style, worksHref }) {
  const isAnthology = works.length > 1;
  const dates = works.slice(0, WORK_DATES_SHOWN).map(work => `<li>${escapeHtml(`${work.title}: ${formatWorkDate(work, style) || 'no date yet'}`)}</li>`).join('');
  const more = works.length - WORK_DATES_SHOWN;
  const datesHtml = isAnthology ? `<div class="work-dates"><p class="preview">${escapeHtml(`One year only, for the collection. The ${works.length} works in it have their own dates:`)}</p>`
    + `<ul class="preview">${dates}${more > 0 ? `<li>and ${more} more</li>` : ''}</ul><a class="link" href="${attr(worksHref)}">Change the works' dates</a></div>` : '';
  return fieldHtml(isAnthology ? 'When this collection first came out' : 'First edition\'s year', 'firstPrinted', edition.firstPrinted, { type: 'number', help: true })
    + '<div class="field-tools"><button type="button" class="chip" data-action="same-printing">Same as this printing</button>'
    + `${searchLinkHtml(question, 'first-edition')}</div>${datesHtml}`;
}

function datingRowHtml(dating, i) {
  return `<div class="field-row dating-row"><label class="field">Original date${i ? ` (dating ${i + 1})` : ''}`
    + `<input name="datingText" value="${attr(dating.text)}" placeholder="c. 397, 1530–59, early 2nd c." autocomplete="off"><span class="preview" data-preview></span></label>`
    + `<label class="field">Note<input name="datingNote" value="${attr(dating.note)}" placeholder="majority view"></label>`
    + `<label class="check"><input type="radio" name="working" value="${i}"${dating.working || (!i && !dating.text) ? ' checked' : ''}> Working date</label>`
    // The dating's kind has no box, and is kept as it was.
    + `<input type="hidden" name="datingKind" value="${attr(dating.kind || '')}"></div>`;
}

function contributorRowHtml(person) {
  // "other" (an assistant editor, a foreword's author) goes to Zotero as a contributor, which Chicago does not print.
  const label = role => (role === 'other' ? 'other (not cited)' : role);
  const options = ROLES.map(role => `<option value="${role}"${role === person.role ? ' selected' : ''}>${label(role)}</option>`).join('');
  return `<div class="field-row"><label class="field">Role<select name="contributorRole">${options}</select></label>`
    + `<label class="field">Name<input name="contributorName" value="${attr(person.name)}"></label></div>`;
}

/**
 * Draw the form for a book bought from the wishlist (#/new/<wishlist item id>),
 * or an existing one (#/edit/<edition id>, its first copy;
 * #/edit/<edition id>/<copy id>, another copy). Any other book is entered on the
 * add screen, by hand too, so #/new alone goes there.
 * "Works in this book" (#/edit/<edition id>/works) is its own page, ui/works.js,
 * reached through this screen so the app's start-up code does not grow.
 */
export function render(container, state, actions) {
  const [routeId, part] = state.route.id.split('/');
  if (state.route.name === 'edit' && part === 'works') {
    import('./works.js').then(module => module.render(container, state, actions))
      .catch(error => actions.showNote(`This page could not be loaded (${error.message}). Check the connection once; after that it works offline.`));
    return;
  }
  const entry = state.route.name === 'edit' ? state.library.entries.find(item => item.id === routeId) : null;
  const wishRecord = state.route.name === 'new' ? state.records.get(state.route.id) : null;
  const wish = wishRecord && wishRecord.type === 'wishlist' ? formFromWish(wishRecord) : null;
  if (state.route.name === 'new' && !wish) { location.replace('#/add'); return; }
  if (!entry && !wish) {
    container.innerHTML = '<p class="empty">This book is not in the catalog (it may be in the trash).</p>';
    return;
  }
  const edition = entry ? entry.edition : wish.edition;
  // #/edit/<edition id> edits the first copy; #/edit/<edition id>/<copy id> another one (its link is on the book page).
  const chosenCopy = entry ? (part ? entry.copies.find(item => item.id === part) : entry.copies[0]) || null : null;
  if (entry && part && !chosenCopy) {
    container.innerHTML = `<a class="back" href="#/book/${escapeHtml(entry.id)}">${iconHtml('back')} Back to the book</a><p class="empty">This copy is not in the catalog on this device.</p>`;
    return;
  }
  const copy = chosenCopy || { binding: null, material: null, extras: [], location: [], acquired: '', price: null, value: null, markings: false, notes: entry ? '' : wish.notes, status: 'owned' };
  const copyLegend = entry && entry.copies.length > 1 ? `Our copy (${entry.copies.indexOf(chosenCopy) + 1} of ${entry.copies.length})` : 'Our copy';
  const isAnthology = entry ? entry.works.length > 1 : false;
  // An anthology saved before its works were typed in (DATA_FORMAT.md, "contentsToCome").
  const isAwaited = Boolean(edition.contentsToCome);
  const isSeveral = isAnthology || isAwaited;
  const work = entry && entry.works.length === 1 ? entry.works[0] : { title: '', originalTitle: '', originalLanguage: '', datings: [], category: '', tags: [] };
  const authorsText = !entry ? wish.authorsText : isAnthology ? '' : entry.authors.map(author => author.name).join('; ');
  // Each line carries the work's own translator in this book, so saving the form keeps it.
  const translatorIn = w => (edition.contents.find(item => item.work === w.id) || {}).translator || null;
  // Of an awaited one, a work already listed is shown; the work that only stands for the book, under its title, is not.
  const listedWorks = isAnthology || (isAwaited && work.title !== edition.title) ? entry.works : [];
  const contentsText = listedWorks.map(w => contentsLine(w, w.authors.map(id => state.library.authorsById.get(id)?.name || ''), translatorIn(w))).join('\n');
  // A final revised edition has its own box ("Revised later?"), so the dating rows hold only the opinions.
  const datingsHtml = [...opinionsOf(work), { text: '', note: '', working: false }].map(datingRowHtml).join('');
  const version = entry && !isAnthology ? (edition.contents.find(item => item.work === work.id) || {}).version || '' : '';
  const revisedBoxHtml = revisedHtml({ first: (workingDating(work) || {}).text || '', revised: (revisedDating(work) || {}).text || '', version });
  const contributorsHtml = [...edition.contributors, { name: '', role: 'translator' }].map(contributorRowHtml).join('');
  const statusHtml = STATUSES.map(status => `<option${status === copy.status ? ' selected' : ''}>${status}</option>`).join('');
  const locationHtml = ['Place', 'Room', 'Case', 'Shelf'].map((label, i) => fieldHtml(label, 'location', copy.location[i], { suggest: `location${i}` })).join('');
  const backHtml = entry ? `<a class="back" href="#/book/${attr(entry.id)}">${iconHtml('back')} Back to the book</a>`
    : `<a class="back" href="#/wishlist">${iconHtml('back')} Wishlist</a>`;
  const titleHtml = entry ? 'Edit book' : 'Add the book you bought';
  const historyRowsHtml = (copy.valueHistory || []).map(point => `<label class="check"><input type="checkbox" name="dropHistory" value="${attr(point.date)}"> Delete ${escapeHtml(`${point.date}: ${point.value}`)}</label>`).join('');
  const historyHtml = historyRowsHtml ? `<details class="small"><summary>Value history</summary>${historyRowsHtml}</details>` : '';
  // Photos of the contents pages, taken while adding, shown above the box they are typed into.
  const contentsPhotos = (edition.images || []).filter(image => image.kind === 'contents');
  const contentsPhotoHtml = contentsPhotos.map(photo => `<img class="contents-photo" data-image="${attr(photo.id)}/detail" alt="A contents page">`).join('');
  const photoHintHtml = contentsPhotos.length && !isSeveral ? '<p class="page-meta">Photos of the contents pages are kept with this book. Tick "This book holds several works" to type them beside it.</p>' : '';
  // Works a library catalog lists inside a book entered as one work (found by the laptop, DATA_FORMAT.md "foundContents").
  const found = (edition.foundContents || []).map(piece => (piece.author ? `${piece.author} — ${piece.title}` : piece.title));
  const foundHtml = entry && found.length ? `<div class="found-contents"><p>${escapeHtml(`A library catalog lists ${found.length} works inside this book: ${found.slice(0, 4).join('; ')}${found.length > 4 ? '; …' : ''}`)}</p>
    <div class="actions"><button class="btn" type="button" data-action="use-found">Use these works</button><button class="btn" type="button" data-action="decline-found">Not these</button></div></div>` : '';
  const worksLinkHtml = isAnthology ? `<a class="link" href="#/edit/${attr(entry.id)}/works">Give each work its author, original title, language, date, category and tags</a>` : '';
  // Pieces (the short items of a known set's volume) have no box here; saving keeps them as they are.
  const pieceCount = (edition.contents || []).filter(item => item.piece).length;
  const piecesHtml = pieceCount ? `<p class="page-meta">${pieceCount === 1 ? 'One shorter piece' : `${pieceCount} shorter pieces`} from the set's list ${pieceCount === 1 ? 'is' : 'are'} also in this book and kept as ${pieceCount === 1 ? 'it is' : 'they are'}.</p>` : '';
  // The book as first drawn, for the search links' first questions; a click asks about what is typed then.
  const named = role => edition.contributors.filter(person => person.role === role).map(person => person.name);
  const drawn = { ...edition, authors: isAnthology ? contentsAuthors(contentsText) : typedNames(authorsText), translators: named('translator'), editors: named('editor') };
  const firstEditionHtml = firstPrintedHtml(edition, entry ? entry.works : [], QUESTIONS['first-edition'](drawn), { style: state.settings.dateStyle, worksHref: entry ? `#/edit/${entry.id}/works` : '' });
  const trashLabel = entry && entry.copies.length > 1 ? `Move the book and its ${entry.copies.length} copies to the trash` : 'Move to trash';
  const trashHtml = entry ? `<button class="btn" type="button" data-action="trash">${escapeHtml(trashLabel)}</button>` : '';
  // A volume of a set with its own value (core/value.js): say how this copy's value is counted.
  const set = entry && entry.set && entry.set.value !== null ? entry.set : null;
  const valueHint = !set ? '' : set.valueAsSet ? `Not counted: ${set.title} is valued as a whole set` : `Leave empty if bought with ${set.title}`;
  container.innerHTML = `${backHtml}
    <div class="page-head"><h1 class="page-title">${titleHtml}</h1><p class="page-meta">Fill in what you know; everything but the title can wait.</p></div>
    <form class="form" id="book-form" novalidate>
      <div class="problems" hidden></div>
      <fieldset><legend>Book</legend>
        ${fieldHtml('Title', 'title', edition.title, { wide: true })}
        ${fieldHtml('Subtitle', 'subtitle', edition.subtitle, { wide: true })}
        ${foundHtml}
        <label class="check"><input type="checkbox" name="several"${isSeveral ? ' checked' : ''}> This book holds several works (an anthology)</label>${photoHintHtml}
        <div data-authors${isAnthology ? ' hidden' : ''}>${fieldHtml('Authors (separate with ;)', 'authors', authorsText, { suggest: 'authors', separator: ';', wide: true })}
          <p class="preview" data-several${isSeveral ? '' : ' hidden'}>If one author is given here, each work listed below without an author gets this one.</p></div>
        <div data-several${isSeveral ? '' : ' hidden'}><label class="field">Contents: one work per line, as "Author — Title — date" (author and date optional). Type -- for the long dash. A table of contents can be pasted here.
          ${contentsPhotoHtml}<textarea name="contents" rows="8" data-tidy-paste>${escapeHtml(contentsText)}</textarea>${contentsReadHtml(contentsText)}</label>
          <div class="field-tools">${searchLinkHtml(QUESTIONS.contents(drawn), 'contents', 'Search the web for the contents')}</div></div>
        ${worksLinkHtml}${piecesHtml}
        ${contributorsHtml}<button type="button" class="link" data-action="contributor">Add another contributor</button>
        <label class="check"><input type="checkbox" name="variousTranslators"${edition.variousTranslators ? ' checked' : ''}> <span class="field-label">Various translators${helpHtml('variousTranslators').button}</span></label>${helpHtml('variousTranslators').text}
      </fieldset>
      <fieldset data-work${isAnthology ? ' hidden' : ''}><legend>${isSeveral ? 'For all the works' : 'The work'}</legend>
        <div data-single${isSeveral ? ' hidden' : ''}>${dateRuleHtml()}${datingsHtml}<p class="search-line">${searchLinkHtml(QUESTIONS.work(drawn))}</p>${revisedBoxHtml}<button type="button" class="link" data-action="dating">Add another dating</button>
        <div class="field-row">${fieldHtml('Original title', 'originalTitle', work.originalTitle, { help: true })}</div></div>
        <div class="field-row">${fieldHtml('Original language', 'originalLanguage', work.originalLanguage, { suggest: 'languages', help: true })}${fieldHtml('Category', 'category', work.category, { suggest: 'categories', help: true })}</div>
        <div class="field-row">${fieldHtml('Tags (separate with ,)', 'tags', work.tags.join(', '), { suggest: 'tags', separator: ',', help: true })}</div>
      </fieldset>
      <fieldset><legend>Edition</legend>
        <div class="field-row">${fieldHtml('Publisher', 'publisher', edition.publisher, { suggest: 'publishers', separator: ';' })}${fieldHtml('Place', 'place', edition.place, { suggest: 'places', separator: ';' })}</div>
        <div class="field-row">${fieldHtml('Year of this edition or printing', 'year', edition.year, { type: 'number' })}${fieldHtml('Edition', 'editionStatement', edition.editionStatement, { help: true })}</div>
        <div>${firstEditionHtml}</div>
        <div class="field-row">${fieldHtml('Series', 'series', edition.series, { suggest: 'series', help: true })}${fieldHtml('Number', 'seriesNumber', edition.seriesNumber)}</div>
        <div class="field-row">${fieldHtml('Set', 'set', edition.set, { suggest: 'sets', help: true })}${fieldHtml('Volume', 'volume', edition.volume)}</div>
        <div class="field-row">${fieldHtml('ISBN', 'isbn', edition.isbn)}${fieldHtml('Other ISBNs (separate with ;)', 'otherIsbns', edition.otherIsbns.join('; '), { help: true })}</div>
        <div class="field-row">${fieldHtml('Pages, as printed', 'pages', edition.pages, { help: true })}${fieldHtml('Height in cm', 'heightCm', edition.height ? edition.height / 10 : '', { type: 'number', decimal: true, hint: edition.height && edition.heightSource === 'catalog' ? 'From a library record. A height you type replaces it.' : '' })}</div>
        <div class="field-row">${fieldHtml('Languages (separate with ,)', 'languages', edition.languages.join(', '), { suggest: 'languages', separator: ',', help: true })}</div>
        <div class="field-row"><label class="field">Format<select name="medium"><option value="physical">Physical</option><option value="logos"${edition.medium === 'logos' ? ' selected' : ''}>Logos</option></select></label>${fieldHtml('Logos resource ID', 'logosId', edition.logosId)}</div>
      </fieldset>
      <fieldset><legend>${escapeHtml(copyLegend)}</legend>
        ${bindingChoicesHtml(copy, state.settings)}
        <div class="field-row">${fieldHtml('Acquired', 'acquired', copy.acquired, { hint: '"2019", "before 2015", or blank' })}</div>
        <div class="field-row">${locationHtml}</div>
        <div class="field-row">${fieldHtml('Price paid', 'price', copy.price, { type: 'number', decimal: true })}${fieldHtml('Estimated value', 'value', copy.value, { type: 'number', decimal: true, hint: valueHint })}
          <label class="field">Status<select name="status">${statusHtml}</select></label></div>
        ${historyHtml}
        <label class="check"><input type="checkbox" name="markings"${copy.markings ? ' checked' : ''}> Writing or markings when acquired</label>
        <label class="field">Notes<textarea name="notes" rows="4">${escapeHtml(copy.notes)}</textarea></label>
      </fieldset>
      ${trashHtml ? `<div class="actions">${trashHtml}</div>` : ''}
    </form>
    <div class="form-save"><button class="btn btn-primary btn-big" type="submit" form="book-form">Save</button></div>`;

  const form = container.querySelector('form');
  wireContentsBox(form);
  wireSuggestions(form, catalogNames(state));
  fillImages(container, actions.imageUrl);
  let foundAccepted = false;
  form.querySelectorAll('[name="datingText"]').forEach(showPreview);
  container.oninput = event => {
    // Once something is typed, leaving the form asks first (main.js).
    actions.setDraft('This form has changes that are not saved.');
    if (event.target.name === 'datingText') showPreview(event.target);
  };
  container.onchange = event => {
    if (event.target.name !== 'several') return;
    const several = event.target.checked;
    form.querySelectorAll('[data-single]').forEach(part => { part.hidden = several; });
    form.querySelectorAll('[data-several]').forEach(part => { part.hidden = !several; });
    // A collection not listed yet keeps its authors here, and is asked its language, category and tags
    // once, for all its works; one already listed has them on each work, under "Edit the works".
    form.querySelector('[data-authors]').hidden = several && isAnthology;
    const workPart = form.querySelector('[data-work]');
    workPart.hidden = several && isAnthology;
    workPart.querySelector('legend').textContent = several ? 'For all the works' : 'The work';
  };
  container.onclick = event => {
    if (event.target.dataset.help) { toggleHelp(container, event.target); return; }
    const searchKind = event.target.dataset.searchWeb;
    if (searchKind) refreshSearchLink(event.target, QUESTIONS[searchKind](bookAsTyped(form)));
    const action = event.target.dataset.action;
    if (['binding-part', 'version-chip', 'same-printing', 'use-found'].includes(action)) actions.setDraft('This form has changes that are not saved.');
    if (action === 'binding-part') toggleBindingChip(event.target);
    if (action === 'version-chip') useVersionChip(event.target);
    if (action === 'same-printing') {
      form.firstPrinted.value = form.year.value;
      form.firstPrinted.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (action === 'dating') event.target.insertAdjacentHTML('beforebegin', datingRowHtml({ text: '', note: '' }, form.querySelectorAll('.dating-row').length));
    if (action === 'trash') moveToTrash(entry, state, actions);
    if (action === 'contributor') event.target.insertAdjacentHTML('beforebegin', contributorRowHtml({ name: '', role: 'translator' }));
    // The found works go into the contents box, to be checked and saved; declining forgets them.
    if (action === 'use-found') {
      const several = form.querySelector('[name="several"]');
      several.checked = true;
      several.dispatchEvent(new Event('change', { bubbles: true }));
      // Added below any works already listed, leaving out titles already there.
      const box = form.querySelector('[name="contents"]');
      const have = box.value.trim();
      box.value = [have, ...found.filter(line => !have.includes(line.split(' — ').pop()))].filter(Boolean).join('\n');
      foundAccepted = true;
      event.target.closest('.found-contents').innerHTML = '<p>Check the list in the contents box below, then Save.</p>';
    }
    // Saved on its own, without drawing the form again, which would empty what is typed in it.
    if (action === 'decline-found') {
      const current = state.records.get(entry.id);
      actions.saveRecords([withField(current, 'foundContents', [], actions.now())]);
      event.target.closest('.found-contents').remove();
    }
  };
  container.onsubmit = async event => {
    event.preventDefault();
    const existing = entry ? { edition: entry.edition, copy: chosenCopy, works: entry.works } : null;
    // A work this book no longer lists is trashed only when no other book holds it.
    // Told apart by ID: a sync while the form is open makes the library's entries anew.
    const usedElsewhere = workId => state.library.entries.some(other => other.id !== existing.edition.id && other.edition.contents.some(piece => piece.work === workId));
    const typed = readForm(form);
    if (isAnthology && typed.contents === null && !confirm(`This book lists ${entry.works.length} works. Saved as one work, it loses them: any no other book holds go to the trash.\n\nSave it as one work?`)) return;
    const result = recordsFromForm(typed, existing, { newId: actions.newId, now: actions.now(), today: actions.today(), authors: [...state.library.authorsById.values()], sets: [...state.library.setsById.values()], usedElsewhere });
    const problems = form.querySelector('.problems');
    // A number box holding anything else ("1987-88") reads as empty, which would clear what was saved.
    const unread = [...form.querySelectorAll('input[type="number"]')].filter(input => input.validity.badInput);
    result.problems.unshift(...unread.map(input => `${input.closest('label').firstChild.textContent.trim()}: type a number only.`));
    if (result.problems.length) {
      problems.textContent = result.problems.join(' ');
      problems.hidden = false;
      problems.scrollIntoView({ block: 'center' });
      return;
    }
    // A wishlist item just bought leaves the wishlist (to the trash, so nothing is lost),
    // and its cover becomes the new book's cover: the same picture files, under the same ID.
    // Found works once used are no longer waiting.
    if (foundAccepted) {
      const edited = result.records.find(record => record.type === 'edition') || entry.edition;
      result.records = [...result.records.filter(record => record !== edited), withField(edited, 'foundContents', [], actions.now())];
    }
    if (wish) {
      result.records = result.records.map(record => (record.type === 'edition' ? { ...record, images: wishRecord.images } : record));
      result.records.push(trashRecord(wishRecord, actions.today(), actions.now()));
    }
    const drawn = existing ? [existing.edition, existing.copy, ...existing.works].filter(Boolean) : [];
    if (await actions.saveRecords(result.records, { drawn })) {
      actions.setDraft('');
      // Ticked as several works and not listed yet: said so, with where to find the book again.
      const { contentsToCome, medium } = result.records.find(record => record.type === 'edition') || edition;
      const waitsText = contentsToCome && medium === 'physical' ? '. It waits under "Needs details" in the Library until its contents are typed in' : '';
      actions.showNote((wish ? 'Added to the library, and taken off the wishlist' : 'Saved') + waitsText);
      actions.leaveForm(`#/book/${result.editionId}`);
    }
  };
}

// Deleting moves the book to the trash (PLAN.md, "Status"); Settings › Trash restores it.
async function moveToTrash(entry, state, actions) {
  if (await actions.saveRecords(trashBook(state.records, entry.id, actions.today(), actions.now()))) {
    actions.setDraft('');
    actions.showNote('Moved to the trash.', 'Undo', async () => {
      if (await actions.saveRecords(restoreBook(state.records, entry.id, actions.now()))) actions.go(`#/book/${entry.id}`);
    }, { passing: true });
    actions.leaveForm('#/');
  }
}

function showPreview(input) {
  const preview = input.parentElement.querySelector('[data-preview]');
  if (!input.value.trim()) { preview.textContent = ''; return; }
  const read = parseDating(input.value);
  preview.classList.toggle('is-problem', !read.ok);
  if (!read.ok) { preview.textContent = read.problem; return; }
  const { earliest, latest, certainty } = read.dating;
  preview.innerHTML = `Read as <strong>${escapeHtml(formatYearRange(earliest, latest))}</strong> (${escapeHtml(certainty)})`;
}

// What each "Search the web" link asks about a book, by the link's kind.
const QUESTIONS = {
  work: book => workDateQuestion(searchTitle(book), book.authors),
  contents: book => contentsQuestion(book, book),
  'first-edition': book => firstEditionQuestion(book, book),
};

// A collection's authors are the ones its lines name.
const contentsAuthors = text => [...new Set(parseContentsLines(text).flatMap(line => typedNames(line.author)))];

// The book as typed now, for the search questions.
function bookAsTyped(form) {
  const { title, subtitle, set, volume, series, publisher, year, authors, contributors, contents } = readForm(form);
  const named = role => contributors.filter(person => person.role === role && person.name).map(person => person.name);
  const listed = contents === null ? [] : contentsAuthors(contents);
  return {
    title, subtitle, set, volume, series, publisher, year, authors: listed.length ? listed : authors,
    translators: named('translator'), editors: named('editor'),
  };
}

// The form's values in the shape core/entry.js expects.
function readForm(form) {
  const data = new FormData(form);
  const text = name => (data.get(name) || '').toString().trim();
  const list = (name, separator) => text(name).split(separator).map(part => part.trim()).filter(Boolean);
  const roles = data.getAll('contributorRole');
  const working = Number(data.get('working') || 0);
  const kinds = data.getAll('datingKind').map(String);
  // The Authors box is empty for a collection already listed, whose authors are on its lines.
  const bookAuthors = typedNames(text('authors'));
  return {
    title: text('title'), subtitle: text('subtitle'), authors: list('authors', ';'),
    contributors: data.getAll('contributorName').map((name, i) => ({ name: name.toString().trim(), role: roles[i] })),
    publisher: text('publisher'), place: text('place'), year: text('year'), firstPrinted: text('firstPrinted'), editionStatement: text('editionStatement'),
    series: text('series'), seriesNumber: text('seriesNumber'),
    set: text('set'), volume: text('volume'), isbn: text('isbn'), otherIsbns: text('otherIsbns'), pages: text('pages'), heightCm: text('heightCm'), languages: list('languages', ','),
    medium: text('medium') || 'physical', logosId: text('logosId'),
    contents: data.get('several') ? text('contents') : null,
    authorForWorks: bookAuthors.length === 1 ? bookAuthors[0] : '',
    variousTranslators: Boolean(data.get('variousTranslators')),
    version: text('version'),
    work: {
      title: '', originalTitle: text('originalTitle'), originalLanguage: text('originalLanguage'), category: text('category'), tags: list('tags', ','),
      datings: data.getAll('datingText').map((value, i) => ({ text: value.toString(), note: (data.getAll('datingNote')[i] || '').toString().trim(), kind: kinds[i] || null, working: i === working })),
      revised: text('revised'),
    },
    copy: {
      ...readBindingChoices(form), location: data.getAll('location').map(part => part.toString().trim()), acquired: text('acquired'),
      price: text('price'), value: text('value'), status: text('status') || 'owned', markings: !!data.get('markings'), notes: (data.get('notes') || '').toString(),
      dropHistory: data.getAll('dropHistory').map(String),
    },
  };
}
