// Forms that stay open while a sync brings the other device's changes
// (ui/edit.js with core/merge.js, ontoCurrent). Drawn in the page, with a small
// catalog of its own; nothing is stored.

import { render } from '../ui/edit.js';
import { buildLibrary, withSearchText } from '../core/library.js';
import { newRecord, withField } from '../core/records.js';
import { ontoCurrent } from '../core/merge.js';
import { SHARED_DEFAULTS } from '../core/settings.js';
import { equal, same } from '../core/tests/check.js';

const T0 = '2026-12-24T12:00:00Z';
const T1 = '2026-12-24T12:30:00Z'; // the other phone's change
const T2 = '2026-12-24T13:00:00Z'; // Save here

// An anthology of three works, its form open; `type` fills it in, `arrive` is what a sync brings meanwhile.
async function saveWhileSyncing(type, arrive = {}) {
  const works = ['One', 'Two', 'Three'].map((title, i) => newRecord('work', `w${i + 1}`, T0, { title }));
  const contents = works.map(work => ({ work: work.id, piece: null, extent: 'complete', translator: null, version: null, pages: null, cite: false }));
  const edition = newRecord('edition', 'e1', T0, { title: 'Three works', contents });
  const copy = newRecord('copy', 'c1', T0, { edition: 'e1', added: '2026-12-24', status: 'owned' });
  const records = new Map([...works, edition, copy].map(record => [record.id, record]));
  const libraryNow = () => withSearchText(buildLibrary([...records.values()]));
  const state = { records, library: libraryNow(), settings: SHARED_DEFAULTS, device: {}, route: { name: 'edit', id: 'e1' } };
  let made = 0;
  const actions = {
    now: () => T2, today: () => '2026-12-24', newId: () => `new${++made}`, setDraft() {}, showNote() {}, leaveForm() {},
    imageUrl: async () => null,
    // As main.js saves them.
    async saveRecords(edited, { drawn = [] } = {}) {
      for (const record of ontoCurrent(edited, new Map(drawn.map(record => [record.id, record])), records)) records.set(record.id, record);
      return true;
    },
  };
  const box = document.createElement('div');
  document.body.append(box);
  try {
    render(box, state, actions);
    for (const [name, value] of Object.entries(arrive)) records.set('e1', withField(records.get('e1'), name, value, T1));
    state.library = libraryNow();
    type(box.querySelector('form'));
    await box.onsubmit({ preventDefault() {} });
  } finally {
    box.remove();
  }
  return records;
}

export const tests = [
  {
    name: 'a work taken off a book\'s contents goes to the trash, though a sync drew the library anew meanwhile',
    async fn() {
      const records = await saveWhileSyncing(form => { form.contents.value = 'One\nTwo'; });
      same(records.get('e1').contents.map(entry => entry.work), ['w1', 'w2']);
      same(['w1', 'w2', 'w3'].map(id => Boolean(records.get(id).trashed)), [false, false, true]);
    },
  },
  {
    name: 'saving an open form keeps what the other phone changed on the same book meanwhile',
    async fn() {
      const records = await saveWhileSyncing(form => { form.subtitle.value = 'Typed here'; }, { publisher: 'Typed there' });
      equal(records.get('e1').subtitle, 'Typed here');
      equal(records.get('e1').publisher, 'Typed there');
      const { changed } = records.get('e1');
      same([changed.publisher, changed.subtitle], [T1, T2]);
    },
  },
  {
    name: 'of a field both phones changed, the form saved last is kept',
    async fn() {
      const records = await saveWhileSyncing(form => { form.publisher.value = 'Typed here'; }, { publisher: 'Typed there' });
      equal(records.get('e1').publisher, 'Typed here');
    },
  },
];
