// The shelf view: the locations we use, and for one shelf its books as
// spines in shelf order (docs/plan/DESIGN.md, "Drawn spines"), with Arrange
// to move a book along the shelf, and a form to rename, move or delete the
// shelf itself. Sizes come from core/sizes.js; nothing here reads an image.

import { escapeHtml } from '../core/html.js';
import { estimateSize } from '../core/sizes.js';
import { shownTitle, isInside } from '../core/library.js';
import { keysAfterMove } from '../core/shelf-order.js';
import { moveShelf, viewAfter } from '../core/lists.js';
import { withField } from '../core/records.js';
import { locationProblem } from '../core/entry.js';
import { iconHtml } from './icons.js';
import { fillImages } from './images.js';
import { fieldHtml } from './add-questions.js';
import { catalogNames, wireSuggestions } from './suggest.js';

const SHELF_HEIGHT = 200; // pixels for a 26 cm book, roughly; taller books are capped
const PIXELS_PER_MM = (SHELF_HEIGHT * 0.92) / 260;
const MIN_WIDTH = 16; // drawn spines stay wide enough to read

// Lettering is measured, so a title is shortened only when it truly does not fit.
const ruler = document.createElement('canvas').getContext('2d');
function fits(text, size, length) {
  ruler.font = `400 ${size}px ${getComputedStyle(document.documentElement).getPropertyValue('--font-display')}`;
  return ruler.measureText(text).width <= length;
}
function letteringHtml(text, width, length, maxSize, className) {
  for (let size = Math.min(maxSize, width - 4); size >= 8.5; size -= 0.5) {
    if (fits(text, size, length)) return `<span class="spine-text ${className}" style="font-size:${size}px">${escapeHtml(text)}</span>`;
  }
  let cut = text;
  while (cut.length > 1 && !fits(cut + '…', 8.5, length)) cut = cut.slice(0, -1);
  return `<span class="spine-text ${className}" style="font-size:8.5px">${escapeHtml(cut.trimEnd() + '…')}</span>`;
}

// arrange: while arranging, the book's place on the shelf and whether it is the one being moved.
function spineHtml(entry, copy, related, arrange) {
  const size = estimateSize(entry.edition, { binding: copy.binding, related });
  const height = Math.min(SHELF_HEIGHT, Math.round(size.height.mm * PIXELS_PER_MM));
  const width = Math.max(MIN_WIDTH, Math.round(size.thickness.mm * PIXELS_PER_MM));
  const cover = entry.edition.images.find(image => image.kind === 'cover' && image.color);
  const spine = entry.edition.images.find(image => image.kind === 'spine');
  const arrangeHtml = arrange ? ` data-index="${arrange.index}" aria-pressed="${arrange.isPicked}"` : '';
  const picked = arrange && arrange.isPicked ? ' is-picked' : '';
  if (spine) {
    // A spine photo: its own shape gives its width at the book's height.
    const photoWidth = Math.max(6, Math.round(height * (spine.ratio || size.thickness.mm / size.height.mm)));
    // The title stands behind the photo, and shows while it loads or when this phone does not have it.
    return `<a class="spine has-photo${picked}" href="#/book/${escapeHtml(entry.id)}"${arrangeHtml} title="${escapeHtml(shownTitle(entry.edition))}" style="width:${photoWidth}px;height:${height}px">`
      + `<span class="spine-box" style="top:5%;bottom:5%">${letteringHtml(entry.edition.title, photoWidth, height * 0.9 - 4, 11, '')}</span>`
      + `<img data-image="${escapeHtml(spine.id)}/thumb" alt=""></a>`;
  }
  const foot = entry.edition.volume || entry.edition.seriesNumber || (entry.authors[0] && entry.authors[0].name.split(' ').pop()) || '';
  const title = `${shownTitle(entry.edition)} · ${size.height.mm / 10} cm (${size.height.source}), ${size.thickness.mm} mm (${size.thickness.source})`;
  return `<a class="spine${cover ? ' has-color' : ''}${picked}" href="#/book/${escapeHtml(entry.id)}"${arrangeHtml} title="${escapeHtml(title)}" style="width:${width}px;height:${height}px${cover ? `;border-color:${escapeHtml(cover.color)}` : ''}">`
    + `<span class="spine-box" style="top:5%;bottom:${foot ? 26 : 5}%">${letteringHtml(entry.edition.title, width, height * (foot ? 0.69 : 0.9) - 4, 11, '')}</span>`
    + (foot ? `<span class="spine-box" style="bottom:5%;height:18%">${letteringHtml(String(foot), width, height * 0.18 - 4, 9.5, 'spine-foot')}</span>` : '')
    + '</a>';
}

const shown = location => location.join(' › ');
const booksText = count => `${count} ${count === 1 ? 'book' : 'books'}`;

// Place, Room, Case and Shelf together, so a case and shelf entered the wrong way round are put right in one go.
function moveFormHtml(from, hasShelvesInside) {
  const partsHtml = ['Place', 'Room', 'Case', 'Shelf'].map((label, i) => fieldHtml(label, 'where', from[i], { suggest: `location${i}` })).join('');
  const insideHtml = hasShelvesInside ? '<p class="page-meta">Only the books shown below move, not those on the shelves inside this place. '
    + 'To rename the place with everything in it, use <a class="link" href="#/settings/lists/place">Rename, merge or delete</a>.</p>' : '';
  return `<form class="form shelf-form" data-move-form>${insideHtml}<div class="field-row">${partsHtml}</div>
      <p class="preview" data-move-preview role="status"></p>
      <div class="actions"><button class="btn btn-primary" type="submit">Save</button><button class="btn" type="button" data-action="cancelMove">Cancel</button></div></form>`;
}

/** The list of shelves, or one shelf when the route names it. */
export function render(container, state, actions) {
  const path = state.route.id ? decodeURIComponent(state.route.id) : '';
  if (!path) {
    const copies = state.library.entries.flatMap(entry => entry.copies).filter(copy => copy.status === 'owned' && copy.location.length);
    const counts = new Map();
    for (const copy of copies) counts.set(copy.location.join(' › '), (counts.get(copy.location.join(' › ')) || 0) + 1);
    const shelvesHtml = [...counts].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([name, count]) => `<a class="row" href="#/shelf/${encodeURIComponent(name)}"><span>${iconHtml('shelf')}</span>`
      + `<span class="row-main"><span class="row-title">${escapeHtml(name)}</span></span><span class="row-date">${count}</span></a>`).join('');
    container.innerHTML = `<a class="back" href="#/">${iconHtml('back')} Library</a><div class="page-head"><h1 class="page-title">Shelves</h1></div>`
      + `<div class="list shelf-names">${shelvesHtml || '<p class="empty">No books have a location yet.</p>'}</div>`
      + (shelvesHtml ? '<p class="page-meta">Open a shelf to rename, move or delete it. <a class="link" href="#/settings/lists/place">Rename a room or a whole place</a></p>' : '');
    return;
  }
  // Arrange: tap a book, then the gap where it now stands. Only the moved
  // copy's shelf order changes (core/shelf-order.js, keysAfterMove).
  let arranging = false;
  let picked = null; // the index of the book being moved
  let moving = false; // the form to rename or move the shelf is open

  const standingAt = location => copiesOnShelf(state.library.entries, shown(location)).length;
  const hasShelvesInside = location => state.library.entries.some(entry => entry.copies.some(copy => copy.location.length > location.length && isInside(copy.location, location)));

  // Move the shelf's books to another location ([] for no place), then open `nextAddress`.
  async function moveTo(from, to, note, nextAddress) {
    if (!(await actions.saveRecords(moveShelf(state.records.values(), from, to, actions.now())))) return;
    if (shown(state.batchLocation.filter(Boolean)) === shown(from)) actions.setBatchLocation(to);
    // A filter on a place that still has shelves inside it goes on showing them.
    if (!hasShelvesInside(from)) await actions.followInViews(view => viewAfter(view, 'place', from, to));
    actions.showNote(note);
    actions.leaveForm(nextAddress);
  }

  function wireMoveForm(form, from) {
    const boxes = () => [...form.querySelectorAll('[name="where"]')].map(input => input.value.trim());
    const typed = () => boxes().filter(Boolean);
    const preview = form.querySelector('[data-move-preview]');
    const showPreview = () => {
      const to = typed();
      const there = shown(to) === shown(from) ? 0 : standingAt(to);
      preview.textContent = locationProblem(boxes()) ? locationProblem(boxes()) : !to.length ? 'Type at least a place.' : shown(to) === shown(from) ? ''
        : `${booksText(standingAt(from))} will stand in “${shown(to)}”${there ? `, after the ${booksText(there)} already there` : ''}.`;
    };
    wireSuggestions(form, catalogNames(state));
    form.oninput = showPreview;
    form.onsubmit = event => {
      event.preventDefault();
      const to = typed();
      if (!to.length || locationProblem(boxes())) { showPreview(); return; }
      if (shown(to) === shown(from)) { moving = false; draw(); return; }
      moveTo(from, to, `Now “${shown(to)}”.`, `#/shelf/${encodeURIComponent(shown(to))}`);
    };
  }

  function deleteShelf(from) {
    const above = from.slice(0, -1);
    const insideText = hasShelvesInside(from) ? ' The shelves inside it stay as they are.' : '';
    const booksGo = `${booksText(standingAt(from))} will then ${above.length ? `stand in “${shown(above)}”` : 'have no place yet'}`;
    if (!confirm(`Delete “${shown(from)}”?\n\n${booksGo}. No book is deleted.${insideText}`)) return;
    moveTo(from, above, `Deleted “${shown(from)}”.`, '#/shelves');
  }

  function draw() {
    const here = copiesOnShelf(state.library.entries, path);
    const editions = state.library.entries.map(entry => entry.edition);
    const gapHtml = i => (picked === null ? '' : `<button type="button" class="shelf-gap" data-action="gap" data-value="${i}" aria-label="Put it here"></button>`);
    const spinesHtml = here.map(({ entry, copy }, i) => gapHtml(i) + spineHtml(entry, copy, editions, arranging ? { index: i, isPicked: i === picked } : null)).join('') + gapHtml(here.length);
    const hint = !arranging ? '' : picked === null ? 'Tap the book to move.' : `Now tap the gap where ${here[picked].entry.edition.title} stands.`;
    const from = here.length ? here[0].copy.location : [];
    const buttonsHtml = arranging ? '<button type="button" class="btn btn-primary" data-action="done">Done</button>'
      : `<button type="button" class="btn" data-action="arrange">Arrange</button><button type="button" class="btn" data-action="move">Rename or move this shelf</button>
        <button type="button" class="btn" data-action="delete">Delete this shelf</button>`;
    // An address kept from before a shelf was renamed leads to an empty shelf, where there is nothing to do.
    const toolsHtml = !here.length ? '' : moving ? moveFormHtml(from, hasShelvesInside(from))
      : `<div class="shelf-tools">${buttonsHtml}<p class="page-meta" role="status">${escapeHtml(hint)}</p></div>`;
    container.innerHTML = `<a class="back" href="#/shelves">${iconHtml('back')} Shelves</a>`
      + `<div class="page-head"><h1 class="page-title">${escapeHtml(path)}</h1><p class="page-meta">${escapeHtml(booksText(here.length))}</p></div>`
      + toolsHtml
      + `<div class="shelf${arranging ? ' is-arranging' : ''}">${spinesHtml}</div>`;
    fillImages(container, actions.imageUrl);
    if (moving && here.length) wireMoveForm(container.querySelector('[data-move-form]'), from);
    container.onclick = async event => {
      const target = event.target.closest('[data-action], [data-index]');
      if (!target) return;
      if (target.dataset.index !== undefined) {
        event.preventDefault();
        picked = Number(target.dataset.index) === picked ? null : Number(target.dataset.index);
      } else if (target.dataset.action === 'arrange') arranging = true;
      else if (target.dataset.action === 'done') { arranging = false; picked = null; }
      else if (target.dataset.action === 'move') moving = true;
      else if (target.dataset.action === 'cancelMove') moving = false;
      else if (target.dataset.action === 'delete') { deleteShelf(from); return; }
      else if (target.dataset.action === 'gap') {
        const moved = keysAfterMove(here.map(({ copy }) => copy.shelfOrder || null), picked, Number(target.dataset.value));
        const records = [...moved].map(([i, key]) => withField(here[i].copy, 'shelfOrder', key, actions.now()));
        picked = null;
        if (records.length && !(await actions.saveRecords(records))) return;
      }
      draw();
    };
  }
  draw();
}

// The owned copies on one shelf, in shelf order; copies without one follow
// in title order (DATA_FORMAT.md, "Shelf order").
function copiesOnShelf(entries, path) {
  const here = [];
  for (const entry of entries) {
    for (const copy of entry.copies) if (copy.status === 'owned' && copy.location.join(' › ') === path) here.push({ entry, copy });
  }
  return here.sort((a, b) => (a.copy.shelfOrder && b.copy.shelfOrder ? (a.copy.shelfOrder < b.copy.shelfOrder ? -1 : a.copy.shelfOrder > b.copy.shelfOrder ? 1 : 0)
    : a.copy.shelfOrder ? -1 : b.copy.shelfOrder ? 1 : a.entry.edition.title.localeCompare(b.entry.edition.title)));
}
