// The book page: every field of the edition, its works and their datings,
// anthology contents with dates, other editions of the same work, the
// anthologies that contain it, and each copy with its value history.

import { escapeHtml } from '../core/html.js';
import { formatDating, formatWorkDate, workingDating, opinionsOf, revisedDating } from '../core/dating.js';
import { countPages } from '../core/pages.js';
import { missingDetails } from '../core/library.js';
import { bindingText } from '../core/bindings.js';
import { coverHtml, dateLineHtml, badgesHtml, amountsHtml, moneyText, backHtml, COVER_RATIO } from './pieces.js';
import { iconHtml } from './icons.js';
import { fillImages } from './images.js';

function factsHtml(pairs) {
  const filled = pairs.filter(([, value]) => value !== null && value !== undefined && value !== '');
  if (!filled.length) return '';
  return `<dl class="facts">${filled.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`).join('')}</dl>`;
}

// Each opinion of the work's date; the working one carries the final revised edition, "1812–15; rev. 1857".
function datingsHtml(work, style) {
  const opinions = opinionsOf(work);
  if (!opinions.length) return '<span class="date-chip is-missing">Needs original date</span>';
  const working = workingDating(work);
  const revised = revisedDating(work);
  return opinions.map(dating => {
    const shown = dating === working && revised ? `${formatDating(dating, style)}; rev. ${formatDating(revised, style)}` : formatDating(dating, style);
    const note = dating.note ? ` <span class="muted">${escapeHtml(dating.note)}</span>` : '';
    return `<span class="date-chip">${escapeHtml(shown)}</span>${dating === working && opinions.length > 1 ? ' <span class="muted">working date</span>' : ''}${note}`;
  }).join(' ');
}

function contentsHtml(entry, style) {
  const pieces = entry.edition.contents.map((piece, i) => {
    // A piece (a poem, hymn or sermon kept inside the book) shows its title and date as given; its author is the book's.
    if (piece.piece) return `<li class="piece"><span class="piece-title">${escapeHtml(piece.piece.title)}</span><span class="piece-date">${escapeHtml(piece.piece.date || '')}</span></li>`;
    const work = entry.works.find(w => w.id === piece.work);
    if (!work) return '';
    const dating = workingDating(work);
    const date = dating ? escapeHtml(formatWorkDate(work, style)) : 'needs date';
    const meta = [piece.extent !== 'complete' ? piece.extent : '', piece.translator ? `trans. ${piece.translator}` : '', piece.version ? `text: ${piece.version}` : '', piece.pages ? `pp. ${piece.pages}` : ''].filter(Boolean).join(' · ');
    return `<li class="piece"><span class="piece-title">${escapeHtml(work.title)}</span><span class="piece-date${dating ? '' : ' is-missing'}">${date}</span>`
      + `<span class="piece-meta">${escapeHtml(meta)}</span></li>`;
  });
  const dates = dateLineHtml(entry, style);
  return `<section class="block"><h2 class="block-title">Contents${dates ? ` · ${dates}` : ''}</h2><ol class="contents">${pieces.join('')}</ol><a class="link" href="#/edit/${escapeHtml(entry.id)}/works">Edit the works</a></section>`;
}

function copiesHtml(entry, currency) {
  // A volume of a set with its own value or price is counted with the set (core/value.js, copyValueOf).
  // What was paid for the volume alone still shows, since it is a fact about this copy.
  const { set } = entry;
  const worthOf = copy => (set && set.value !== null && (set.valueAsSet || copy.value === null) ? 'With the set' : copy.value !== null ? moneyText(currency, copy.value) : 'No value yet');
  const paidFor = copy => (copy.price !== null ? moneyText(currency, copy.price) : set && set.price !== null ? 'With the set' : 'No price');
  // The page's Edit button edits the first copy; each other copy has its own form (#/edit/<edition id>/<copy id>).
  const editLink = copy => (entry.copies.length > 1 ? `<a class="link" href="#/edit/${escapeHtml(entry.id)}/${escapeHtml(copy.id)}">Edit this copy</a>` : '');
  return entry.copies.map(copy => {
    const history = copy.valueHistory.length > 1 ? copy.valueHistory.map(point => `${point.date}: ${moneyText(currency, point.value)}`).join(', ') : '';
    const head = `<div class="copy-head">${escapeHtml(bindingText(copy) || (entry.isDigital ? 'Logos' : 'Copy'))}</div>`
      + amountsHtml([['Price paid', paidFor(copy)], ['Worth now', worthOf(copy)]]);
    return `<div class="copy">${head}${factsHtml([
      ['Location', copy.location.join(' › ')],
      ['Status', copy.status === 'owned' ? '' : copy.status],
      ['Acquired', copy.acquired],
      ['Added', copy.added],
      ['Value history', history],
      ['Markings', copy.markings ? 'Writing or markings when acquired' : ''],
    ])}${editLink(copy)}</div>`;
  }).join('');
}

/** Draw the book page for state.route.id. */
export function render(container, state, actions) {
  const entry = state.library.entries.find(item => item.id === state.route.id);
  if (!entry) {
    container.innerHTML = `${backHtml(state, '#/', 'Library')}<p class="empty">This book is not in the catalog on this device.</p>`;
    return;
  }
  const { edition } = entry;
  const style = state.settings.dateStyle;
  const work = entry.works.length === 1 ? entry.works[0] : null;
  const seriesHtml = escapeHtml([edition.series && `${edition.series} ${edition.seriesNumber || ''}`.trim(), edition.set && `${edition.set}, vol. ${edition.volume || '?'}`].filter(Boolean).join(' · '));
  const notes = entry.copies.map(copy => copy.notes).filter(Boolean);
  const notesHtml = notes.length ? `<div class="notes"><p>${escapeHtml(notes.join('\n\n'))}</p></div>` : '';
  const citeHtml = entry.isDigital ? `<label class="toggle"><input type="checkbox" data-action="cite"${edition.cite ? ' checked' : ''}> Cite: send to Zotero</label>` : '';
  const goneHtml = entry.owned ? '' : '<p class="banner">No longer in library</p>';
  // An anthology whose contents are to come is not asked for a date; "Still missing" below asks for its contents.
  const datesHtml = work && edition.contentsToCome && !opinionsOf(work).length ? '' : work ? datingsHtml(work, style) : entry.range ? `<span class="date-chip">${dateLineHtml(entry, style)}</span>` : '';
  // Which text of a revised work this book prints (format 7).
  const version = work ? (edition.contents.find(item => item.work === work.id) || {}).version : null;
  const editionHtml = factsHtml([
    ['Original title', work && work.originalTitle],
    ['Text in this book', version],
    ['Contributors', edition.contributors.map(person => `${person.name} (${person.role})`).join('; ')],
    ['Translators', edition.variousTranslators ? 'Various translators' : ''],
    ['Publisher', [edition.publisher, edition.place].filter(Boolean).join(', ')],
    ['Year of this edition or printing', edition.year],
    ['First edition\'s year', edition.firstPrinted],
    ['Edition', edition.editionStatement],
    ['ISBN', edition.isbn],
    ['Other ISBNs', (edition.otherIsbns || []).join('; ')],
    ['Languages', edition.languages.join(', ')],
    ['Pages', edition.pages && `${edition.pages}${countPages(edition.pages) && String(countPages(edition.pages)) !== edition.pages ? ` (${countPages(edition.pages)} pages)` : ''}`],
    ['Format', entry.isDigital ? `Logos${edition.logosId ? ` (${edition.logosId})` : ''}` : 'Physical'],
    ['Category', work && work.category],
    ['Tags', work && work.tags.join(', ')],
  ]);
  // What only a library's catalog needs is folded away, so the facts a reader looks for stand alone.
  const catalogFactsHtml = factsHtml([
    ['Subjects', edition.subjects.join('; ')],
    ['Call number', edition.identifiers.lcc],
    ['Dewey number', edition.identifiers.ddc],
    ['Library of Congress number', edition.identifiers.lccn],
    ['OCLC number', edition.identifiers.oclc],
  ]);
  const catalogHtml = catalogFactsHtml ? `<details class="more"><summary>Subjects and catalog numbers</summary>${catalogFactsHtml}</details>` : '';
  // The spine beside the cover, when there is a spine photo (PLAN.md, "Taking photos").
  const spine = edition.images.find(image => image.kind === 'spine');
  const cover = edition.images.find(image => image.kind === 'cover' && !image.waiting);
  // As tall as the cover, its width from the spine's shape: the cover box has the
  // cover picture's shape (2 : 3 without one), so the spine is (spine ratio ÷ cover
  // ratio) times the cover's width; flex shares the room that way.
  const coverRatio = Number(cover && cover.ratio) || COVER_RATIO;
  const spineShare = Math.round((Number(spine && spine.ratio) || 0.1) / coverRatio * 1000) / 1000;
  const spineHtml = spine ? `<div class="spine-photo" style="flex:${spineShare} 1 0"><img data-image="${escapeHtml(spine.id)}/detail" alt="Spine"></div>` : '';
  // On a phone the cover is small; tapping it shows the cover and spine full size (interface review).
  const viewerHtml = cover || spine ? `<dialog class="viewer" aria-label="Pictures"><div class="viewer-pictures">${cover ? `<img data-image="${escapeHtml(cover.id)}/detail" alt="Cover">` : ''}`
    + `${spine ? `<img class="viewer-spine" data-image="${escapeHtml(spine.id)}/detail" alt="Spine">` : ''}</div><p class="page-meta">Tap to close</p></dialog>` : '';
  const coverLabelHtml = cover || spine ? ' role="button" tabindex="0" aria-label="Show the pictures full size" data-action="enlarge"' : '';
  // Counted by what the book lists, not by its works: one work beside seventeen short pieces has contents too.
  const piecesHtml = edition.contents.length > 1 ? contentsHtml(entry, style) : '';
  const copiesTitleHtml = entry.copies.length > 1 ? 'Copies' : 'Copy';
  // Where the book stands, beside the cover, opening its shelf (the reason most people open a book's page).
  const place = (entry.copies.find(copy => copy.status === 'owned' && copy.location.length) || { location: [] }).location.join(' › ');
  // What adding left for the lookups and the laptop to fill ("Needs details").
  const missing = entry.owned ? missingDetails(entry) : [];
  const missingHtml = missing.length ? `<p class="muted">Still missing: ${escapeHtml(missing.join(', '))} · <a class="link" href="#/edit/${escapeHtml(edition.id)}">Edit</a></p>` : '';
  const whereHtml = place ? `<a class="detail-where" href="#/shelf/${encodeURIComponent(place)}">${iconHtml('shelf')}<span>${escapeHtml(place)}</span></a>` : '';
  container.innerHTML = `
    ${backHtml(state, '#/', 'Library')}
    <article class="detail">
      <div class="detail-cover"${coverLabelHtml}>${coverHtml(entry, 'l')}${spineHtml}</div>
      <div class="detail-body">
        ${goneHtml}
        <p class="detail-series">${seriesHtml}</p>
        <h1 class="detail-title">${escapeHtml(edition.title)}</h1>
        <p class="detail-subtitle">${escapeHtml(edition.subtitle || '')}</p>
        <p class="detail-author">${escapeHtml(entry.authorLine)} ${badgesHtml(entry)}</p>
        <div class="dates">${datesHtml}</div>
        ${missingHtml}
        ${whereHtml}
        ${citeHtml}
        <div class="actions"><a class="btn" href="#/edit/${escapeHtml(edition.id)}">Edit</a></div>
      </div>
    </article>
    ${notesHtml}
    ${piecesHtml}
    <section class="block"><h2 class="block-title">Edition</h2>${editionHtml}${catalogHtml}</section>
    <section class="block"><h2 class="block-title">${copiesTitleHtml}</h2>${copiesHtml(entry, state.settings.currency)}</section>
    <div data-more></div>
    ${viewerHtml}`;
  fillImages(container, actions.imageUrl);
  // Other editions and the free-scan link, a moment later (ui/book-more.js).
  import('./book-more.js').then(more => more.fillMore(container.querySelector('[data-more]'), entry, state.library, actions)).catch(() => {});
  const viewer = container.querySelector('.viewer');
  // The view's styles load with the later screens' stylesheet, first.
  const enlarge = async () => { if (viewer && viewer.showModal) { await actions.loadScreenStyles(); viewer.showModal(); } };
  container.onclick = event => {
    if (event.target.closest('[data-action="enlarge"]')) enlarge();
    else if (viewer && viewer.open && event.target.closest('.viewer')) viewer.close();
  };
  container.onkeydown = event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-action="enlarge"]')) { event.preventDefault(); enlarge(); }
  };
  container.onchange = event => {
    if (event.target.dataset.action === 'cite') actions.saveEdition(edition.id, { cite: event.target.checked });
  };
}
