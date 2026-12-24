// Tests of one sync on a device (sync-run.js), with a storage and a GitHub
// kept in memory. They cover what happens when a person saves again while a
// sync is still sending. Run with `node --test`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSync } from '../sync-run.js';
import { buildLibrary } from '../core/library.js';
import { SHARED_DEFAULTS } from '../core/settings.js';
import { newRecord, withField } from '../core/records.js';

const T0 = '2026-11-13T10:00:00Z';
const T1 = '2026-11-13T10:00:05Z';

// The few storage functions a sync uses (edges/storage.js), in memory.
function memoryStorage() {
  const outbox = new Map();
  const meta = new Map();
  return {
    outboxIds: () => [...outbox.keys()],
    queue: record => outbox.set(record.id, { id: record.id, type: record.type }),
    async outbox() { return [...outbox.values()]; },
    async clearOutbox(ids) { for (const id of ids) outbox.delete(id); },
    async saveRecords() {},
    async meta(key) { return meta.get(key); },
    async saveMeta(key, value) { meta.set(key, value); },
    async clearImageOutbox(ids) { meta.set('imageOutbox', (meta.get('imageOutbox') || []).filter(id => !ids.includes(id))); },
    pictures: new Map(),
    async image(key) { return this.pictures.get(key) || null; },
  };
}

// A GitHub that has nothing new, and runs `duringPush` while a push is on its way.
function quietGitHub(duringPush = () => {}) {
  const pushed = [];
  const pictures = []; // the paths of the pictures sent
  return {
    pushed,
    pictures,
    async pull({ known }) { return { records: [], known, commit: 'c1', settings: null, backupStatus: null, unreadable: [], paths: new Set(pictures) }; },
    async push({ records, images }) {
      pushed.push(records);
      pictures.push(...images.map(image => image.path));
      await duringPush();
      return { known: new Map(), commit: 'c2' };
    },
  };
}

function appWith(records, storage) {
  const state = { records: new Map(records.map(record => [record.id, record])), library: buildLibrary([]), settings: SHARED_DEFAULTS, route: { name: '', id: '' }, syncStatus: '' };
  for (const record of records) storage.queue(record);
  const drawn = [];
  const notes = [];
  return { state, storage, drawn, notes, render: () => drawn.push(1), showNote: text => notes.push(text), showUnsent() {} };
}

const copyRecord = (id, values = {}) => newRecord('copy', id, T0, { edition: 't00000000900', added: '2026-11-13', ...values });

test('a record changed while the sync is sending stays queued, and one that was sent leaves the queue', async () => {
  const storage = memoryStorage();
  const first = copyRecord('t00000000001');
  const second = copyRecord('t00000000002');
  const app = appWith([first, second], storage);
  const github = quietGitHub(() => {
    // The person changes the first book's notes while it is being sent.
    const edited = withField(first, 'notes', 'A gift', T1);
    app.state.records.set(edited.id, edited);
    storage.queue(edited);
  });
  assert.equal(await runSync(app, github, true), true);
  assert.deepEqual(storage.outboxIds(), [first.id], 'the changed record waits for the next sync');
});

test('a picture added while the sync is sending stays queued', async () => {
  const storage = memoryStorage();
  const app = appWith([copyRecord('t00000000003')], storage);
  await storage.saveMeta('imageOutbox', ['pictureA']);
  const github = quietGitHub(async () => {
    await storage.saveMeta('imageOutbox', [...(await storage.meta('imageOutbox')), 'pictureB']);
  });
  await runSync(app, github, true);
  assert.deepEqual(await storage.meta('imageOutbox'), ['pictureB']);
});

test('a picture that was never queued, and that GitHub lacks, is sent from the device that holds it', async () => {
  const storage = memoryStorage();
  const app = appWith([], storage);
  const images = ['pictureC', 'pictureD', 'pictureE'].map(id => ({ id, kind: 'contents', source: 'photo', color: null, ratio: 1, master: true, waiting: null }));
  const edition = newRecord('edition', 't00000000008', T0, { title: 'A Treatise of Human Nature', images });
  app.state.records.set(edition.id, edition);
  // This phone took C and D; E was taken on the other phone, which has not sent it yet.
  for (const id of ['pictureC', 'pictureD']) for (const size of ['thumb', 'detail', 'master']) storage.pictures.set(`${id}/${size}`, new Blob(['x']));
  const github = quietGitHub();
  github.pictures.push('images/thumb/pictureC.jpg', 'images/detail/pictureC.jpg', 'images/master/pictureC.jpg');
  await runSync(app, github, true);
  assert.deepEqual(github.pictures.slice(3), ['images/thumb/pictureD.jpg', 'images/detail/pictureD.jpg', 'images/master/pictureD.jpg']);
  await runSync(app, github, true);
  assert.equal(github.pushed.length, 1, 'sent once, then nothing is left to send');
});

test('a sync that brings nothing new leaves the screen as it is', async () => {
  const storage = memoryStorage();
  const app = appWith([copyRecord('t00000000004')], storage);
  await runSync(app, quietGitHub(), true);
  assert.equal(app.drawn.length, 0, 'nothing was redrawn');
  assert.match(app.state.syncStatus, /^Synced at/);
});

test('a sync redraws Settings to show its time, but never the lists there, where a name may be half changed', async () => {
  const app = appWith([], memoryStorage());
  app.state.route = { name: 'settings', id: '' };
  await runSync(app, quietGitHub(), true);
  assert.equal(app.drawn.length, 1);
  app.state.route = { name: 'settings', id: 'lists/place' };
  const github = quietGitHub();
  github.pull = async ({ known }) => ({ records: [copyRecord('t00000000007')], known, commit: 'c1', settings: null, backupStatus: null, unreadable: [] });
  await runSync(app, github, true);
  assert.equal(app.drawn.length, 1, 'not drawn again, though a record arrived');
});

test('when other devices save first three times running, the sync says the changes are still waiting', async () => {
  const storage = memoryStorage();
  const app = appWith([copyRecord('t00000000005')], storage);
  const github = quietGitHub();
  github.push = async () => { throw Object.assign(new Error('conflict'), { conflict: true }); };
  assert.equal(await runSync(app, github, true), false);
  assert.match(app.state.syncStatus, /still waiting/);
  assert.equal(storage.outboxIds().length, 1, 'the change is kept');
});

test('a file the download skipped is named in the sync line every time, and as a note once', async () => {
  const storage = memoryStorage();
  const app = appWith([], storage);
  const github = quietGitHub();
  github.pull = async ({ known }) => ({ records: [], known, commit: 'c1', settings: null, backupStatus: null, unreadable: ['copies/t00000000006.json'] });
  assert.equal(await runSync(app, github, true), true, 'the rest synced');
  assert.match(app.state.syncStatus, /^Synced at .*could not be read.*copies\/t00000000006\.json/);
  await runSync(app, github, true);
  assert.match(app.state.syncStatus, /copies\/t00000000006\.json/);
  assert.equal(app.notes.length, 1, 'a quiet sync does not repeat the note');
});

test('a value saved while the same book is downloading is kept beside what the other phone wrote, and stays queued', async () => {
  const storage = memoryStorage();
  const app = appWith([], storage);
  const drawn = copyRecord('t00000000009');
  app.state.records.set(drawn.id, drawn);
  const github = quietGitHub();
  const pull = github.pull;
  github.pull = async device => {
    // The other phone's note is on its way when a value is typed here.
    const edited = withField(app.state.records.get(drawn.id), 'value', 45, T1);
    app.state.records.set(edited.id, edited);
    storage.queue(edited);
    return { ...(await pull(device)), records: [withField(drawn, 'notes', 'From the other phone', T0)] };
  };
  await runSync(app, github, true);
  const { notes, value } = app.state.records.get(drawn.id);
  assert.deepEqual([notes, value, storage.outboxIds()], ['From the other phone', 45, [drawn.id]]);
});

test('settings changed while a sync brings settings are kept, and still wait to be sent', async () => {
  const storage = memoryStorage();
  const app = appWith([], storage);
  const github = quietGitHub();
  const pull = github.pull;
  github.pull = async device => {
    app.state.settings = { ...app.state.settings, currency: '€' };
    await storage.saveMeta('settingsUnsent', true);
    return { ...(await pull(device)), settings: { ...SHARED_DEFAULTS, dateStyle: 'CE' } };
  };
  await runSync(app, github, true);
  assert.equal(app.state.settings.currency, '€');
});
