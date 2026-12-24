// Sync tests (BUILD_PLAN.md phase 7), against a fake GitHub kept in memory
// (tests/fake-github.js). Run with `node --test`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectToGitHub, blobSha, recordPath } from '../edges/sync-github.js';
import { newRecord, withField, recordToFileText, FORMAT_VERSION } from '../core/records.js';
import { fakeGitHub } from './fake-github.js';

const T0 = '2026-11-10T10:00:00Z';
const ids = n => `t${String(n).padStart(11, '0')}`.replace(/[ilou]/g, 'x');
const copy = (n, values = {}) => newRecord('copy', ids(n), T0, { edition: ids(900), added: '2026-11-10', ...values });

// A device: what it holds, and one sync (pull, then send its outbox, retrying once after a merge).
function device(github) {
  const state = { known: new Map(), local: new Map(), outbox: new Set(), commit: null };
  const sync = connectToGitHub({ repo: 'test/data', key: 'test-key', fetchFn: github.fetchFn });
  async function pull() {
    const result = await sync.pull(state);
    for (const record of result.records) state.local.set(record.id, record);
    state.known = result.known;
    state.commit = result.commit;
    return result;
  }
  return {
    state,
    pull,
    edit(record) { state.local.set(record.id, record); state.outbox.add(record.id); },
    async send() {
      const records = [...state.outbox].map(id => state.local.get(id));
      try {
        const sent = await sync.push({ records, message: 'Test', base: state.commit });
        for (const [path, sha] of sent.known) state.known.set(path, sha);
        state.commit = sent.commit;
      } catch (error) {
        if (!error.conflict) throw error;
        await pull();
        return this.send();
      }
      state.outbox.clear();
    },
  };
}

test('a file fingerprint matches Git\'s own (blob SHA-1)', async () => {
  // `git hash-object` of "hello\n" is ce013625030ba8dba906f756967f9e9ca394464a.
  assert.equal(await blobSha('hello\n'), 'ce013625030ba8dba906f756967f9e9ca394464a');
});

test('a first download takes catalog.json and downloads only files changed since', async () => {
  const github = fakeGitHub();
  const records = [1, 2, 3, 4].map(n => copy(n));
  const files = Object.fromEntries(records.map(record => [recordPath(record), recordToFileText(record)]));
  const newer = withField(records[2], 'notes', 'Changed after the catalog was built', '2026-11-10T11:00:00Z');
  files[recordPath(newer)] = recordToFileText(newer);
  files['catalog.json'] = JSON.stringify({ format: 1, built: T0, works: [], editions: [], copies: records, authors: [], wishlist: [] });
  github.commitFiles(files);
  const phone = device(github);
  await phone.pull();
  assert.equal(phone.state.local.size, 4);
  assert.equal(phone.state.local.get(newer.id).notes, 'Changed after the catalog was built');
  assert.equal(github.calls.filter(call => call.includes('/git/blobs/')).length, 1, 'only the changed file was downloaded');
});

test('backup-status.json from the laptop comes down with a sync, once', async () => {
  const github = fakeGitHub();
  github.commitFiles({ 'backup-status.json': '{ "format": 1, "lastMirror": "2026-11-10T03:00:00Z" }\n' });
  const phone = device(github);
  assert.equal((await phone.pull()).backupStatus.lastMirror, '2026-11-10T03:00:00Z');
  assert.equal((await phone.pull()).backupStatus, null, 'unchanged: not downloaded again');
});

test('thirty records go up as one commit', async () => {
  const github = fakeGitHub();
  github.commitFiles({ 'README.md': 'Test data\n' });
  const phone = device(github);
  await phone.pull();
  for (let n = 1; n <= 30; n++) phone.edit(copy(n));
  await phone.send();
  assert.equal(github.commitCount(), 2, 'the first commit plus one');
  assert.equal(JSON.parse(github.fileText(recordPath(copy(30)))).id, ids(30));
  await phone.pull();
  assert.equal(github.calls.filter(call => call.includes('/git/blobs/')).length, 0, 'nothing downloaded back: the device already knows those files');
});

test('two devices editing one record offline: each field keeps the newest edit', async () => {
  const github = fakeGitHub();
  const original = copy(7);
  github.commitFiles({ [recordPath(original)]: recordToFileText(original) });
  const phone = device(github);
  const laptop = device(github);
  await phone.pull();
  await laptop.pull();
  phone.edit(withField(phone.state.local.get(original.id), 'notes', 'A gift from Mom', '2026-11-10T12:00:00Z'));
  laptop.edit(withField(laptop.state.local.get(original.id), 'value', 40, '2026-11-10T12:05:00Z'));
  await phone.send();
  await laptop.send(); // GitHub refuses at first (the phone sent first); the laptop pulls, merges and sends again
  const merged = JSON.parse(github.fileText(recordPath(original)));
  assert.equal(merged.notes, 'A gift from Mom');
  assert.equal(merged.value, 40);
  await phone.pull();
  assert.equal(phone.state.local.get(original.id).value, 40, 'the phone receives the laptop\'s change');
});

test('a cover taken on one phone and a spine on the other, both offline: the book keeps both pictures', async () => {
  const github = fakeGitHub();
  const book = newRecord('edition', ids(8), T0, { title: 'Confessions' });
  github.commitFiles({ [recordPath(book)]: recordToFileText(book) });
  const his = device(github);
  const hers = device(github);
  await his.pull();
  await hers.pull();
  const picture = (id, kind) => ({ id, kind, source: 'photo', color: null, ratio: 0.66, master: true, waiting: null });
  his.edit(withField(his.state.local.get(book.id), 'images', [picture(ids(81), 'cover')], '2026-11-10T12:00:00Z'));
  hers.edit(withField(hers.state.local.get(book.id), 'images', [picture(ids(82), 'spine')], '2026-11-10T12:05:00Z'));
  await his.send();
  await hers.send(); // refused at first; her phone pulls, merges from the version both started from, and sends again
  const merged = JSON.parse(github.fileText(recordPath(book)));
  assert.deepEqual(merged.images.map(image => image.kind), ['cover', 'spine']);
  await his.pull();
  assert.equal(his.state.local.get(book.id).images.length, 2, 'his phone receives her spine');
});

test('an expired key, no connection, the GitHub rate limit and a newer data format are explained plainly', async () => {
  const github = fakeGitHub();
  github.commitFiles({ 'README.md': 'Test data\n' });
  const expired = connectToGitHub({ repo: 'test/data', key: 'old-key', fetchFn: github.fetchFn });
  await assert.rejects(expired.check(), /expired or was cancelled/);
  const offline = connectToGitHub({ repo: 'test/data', key: 'test-key', fetchFn: async () => { throw new TypeError('Failed to fetch'); } });
  const limited = connectToGitHub({ repo: 'test/data', key: 'test-key', fetchFn: async () => ({
    ok: false, status: 403, headers: { get: name => ({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' })[name.toLowerCase()] ?? null },
  }) });
  await assert.rejects(limited.check(), /asks the app to wait until/);
  await assert.rejects(offline.check(), /No connection/);
  const future = { ...copy(9), format: FORMAT_VERSION + 1 };
  github.commitFiles({ [recordPath(future)]: JSON.stringify(future, null, 2) + '\n' });
  const phone = device(github);
  await assert.rejects(phone.pull(), /newer data format/);
  assert.equal(phone.state.local.size, 0, 'nothing was written');
});

test('a catalog of version-1 files is read as the current version, and only edited records are sent in the new version', async () => {
  const github = fakeGitHub();
  // Two editions as the app's version 1 wrote them, before catalogue numbers and subjects existed.
  const asVersion1 = record => {
    const { identifiers, subjects, foundContents, otherTitles, wikidata, setRecord, ...rest } = record;
    return { ...rest, format: 1 };
  };
  const work = asVersion1(newRecord('work', ids(800), T0, { title: 'Confessions' }));
  const editions = [1, 2].map(n => asVersion1(newRecord('edition', ids(n), T0, { title: `Edition ${n}`, contents: [{ work: work.id, extent: 'complete', translator: null, pages: null }] })));
  const files = Object.fromEntries([work, ...editions].map(record => [recordPath(record), recordToFileText(record)]));
  files['catalog.json'] = JSON.stringify({ format: 1, built: T0, works: [work], editions: [editions[0]], copies: [], authors: [], wishlist: [] });
  github.commitFiles(files);
  const phone = device(github);
  await phone.pull();
  assert.equal(github.calls.filter(call => call.includes('/git/blobs/')).length, 1, 'catalog.json still saves downloads: only the edition not in it is fetched');
  for (const record of phone.state.local.values()) assert.equal(record.format, FORMAT_VERSION);
  assert.deepEqual(phone.state.local.get(ids(1)).identifiers, { lccn: null, oclc: null, lcc: null, ddc: null, openLibrary: null, hathiTrust: null });
  // Two devices edit the same edition; both changes survive the merge.
  const laptop = device(github);
  await laptop.pull();
  phone.edit(withField(phone.state.local.get(ids(1)), 'subjects', ['Christian saints'], '2026-11-12T09:00:00Z'));
  laptop.edit(withField(laptop.state.local.get(ids(1)), 'pages', 'xxviii, 311', '2026-11-12T09:30:00Z'));
  await phone.send();
  await laptop.send();
  const sent = JSON.parse(github.fileText(recordPath(editions[0])));
  assert.deepEqual([sent.format, sent.subjects, sent.pages], [FORMAT_VERSION, ['Christian saints'], 'xxviii, 311']);
  assert.equal(JSON.parse(github.fileText(recordPath(editions[1]))).format, 1, 'a record nobody edited keeps its file as it was');
});

test('a set record goes up in sets/ and reaches the other device; one in catalog.json needs no download', async () => {
  const github = fakeGitHub();
  const set = newRecord('set', ids(700), T0, { title: 'Luther\'s Works', shortTitle: 'LW', volumes: 55, value: 900 });
  github.commitFiles({ 'catalog.json': JSON.stringify({ format: 1, built: T0, works: [], editions: [], copies: [], authors: [], wishlist: [], sets: [set] }), [recordPath(set)]: recordToFileText(set) });
  assert.equal(recordPath(set), `sets/${ids(700)}.json`);
  const phone = device(github);
  await phone.pull();
  assert.equal(github.calls.filter(call => call.includes('/git/blobs/')).length, 0, 'taken from catalog.json');
  assert.equal(phone.state.local.get(ids(700)).shortTitle, 'LW');
  phone.edit(withField(phone.state.local.get(ids(700)), 'valueAsSet', true, '2026-11-12T09:00:00Z'));
  await phone.send();
  const laptop = device(github);
  await laptop.pull();
  assert.equal(laptop.state.local.get(ids(700)).valueAsSet, true);
});

test('a broken record file is skipped and named, and the rest of the catalog still comes down', async () => {
  const github = fakeGitHub();
  const good = copy(31);
  const notAList = { ...copy(32), location: 'Study' }; // would stop the Library from being drawn
  github.commitFiles({
    [recordPath(good)]: recordToFileText(good),
    [recordPath(notAList)]: recordToFileText(notAList),
    'copies/t00000000033.json': '{ "type": "copy", "id": "t00000000033", ', // cut off while mending by hand
    'copies/t00000000034.json': recordToFileText(copy(35)), // a record under another record's name
    'settings.json': '{ "currency": ',
  });
  const phone = device(github);
  const result = await phone.pull();
  assert.deepEqual([...phone.state.local.keys()], [good.id]);
  assert.deepEqual(result.unreadable, [recordPath(notAList), 'copies/t00000000033.json', 'copies/t00000000034.json', 'settings.json']);
  assert.equal(result.settings, null, 'this device keeps its own settings');
  assert.equal(phone.state.known.has('copies/t00000000033.json'), false, 'tried again at the next sync');
});

test('a mended file comes down at the next sync', async () => {
  const github = fakeGitHub();
  const mended = copy(36, { notes: 'Mended' });
  github.commitFiles({ [recordPath(mended)]: '{ broken' });
  const phone = device(github);
  assert.equal((await phone.pull()).unreadable.length, 1);
  github.commitFiles({ [recordPath(mended)]: recordToFileText(mended) });
  assert.deepEqual((await phone.pull()).unreadable, []);
  assert.equal(phone.state.local.get(mended.id).notes, 'Mended');
});

test('a first download whose catalog.json cannot be read downloads every file instead', async () => {
  const github = fakeGitHub();
  const records = [37, 38].map(n => copy(n));
  github.commitFiles({ ...Object.fromEntries(records.map(record => [recordPath(record), recordToFileText(record)])), 'catalog.json': '{ "format": 1, "copies": [' });
  const phone = device(github);
  const result = await phone.pull();
  assert.equal(phone.state.local.size, 2);
  assert.deepEqual(result.unreadable, ['catalog.json']);
});

test('a first download cut short and a book edited since: the edit is merged, not replaced by catalog.json', async () => {
  const github = fakeGitHub();
  const stored = copy(39);
  github.commitFiles({ [recordPath(stored)]: recordToFileText(stored), 'catalog.json': JSON.stringify({ format: 1, built: T0, copies: [stored] }) });
  const phone = device(github);
  phone.edit(withField(stored, 'notes', 'Written here', '2026-11-10T11:00:00Z'));
  await phone.pull();
  assert.equal(phone.state.local.get(stored.id).notes, 'Written here');
});

test('a record without its edit stamps, or without a title, is skipped and named: it would stop the Library from being drawn', async () => {
  const github = fakeGitHub();
  const good = copy(40);
  const work = newRecord('work', ids(41), T0, { title: 'Phaedo' });
  const stampless = { ...copy(42) };
  delete stampless.changed;
  github.commitFiles({ [recordPath(good)]: recordToFileText(good), [recordPath(work)]: JSON.stringify({ ...work, title: null }), [`copies/${stampless.id}.json`]: JSON.stringify(stampless) });
  const phone = device(github);
  const result = await phone.pull();
  assert.deepEqual([...phone.state.local.keys()], [good.id]);
  assert.equal(result.unreadable.length, 2);
});

test('a list of files GitHub cut short stops the sync, since a file left out would look deleted', async () => {
  const github = fakeGitHub();
  github.commitFiles({ 'README.md': 'x' });
  github.cutList();
  await assert.rejects(device(github).pull(), /more files than GitHub lists at once/);
});

test('being asked to slow down is not told as a wrong key', async () => {
  const github = fakeGitHub();
  github.commitFiles({ 'README.md': 'x' });
  github.refuseNext(403, { 'retry-after': '60' });
  await assert.rejects(device(github).pull(), /wait a few minutes/);
  github.refuseNext(403);
  await assert.rejects(device(github).pull(), /did not let this key/);
});

test('a picture over 1 MB comes down whole', async () => {
  const github = fakeGitHub();
  github.commitFiles({ 'images/detail/a00000000001.jpg': 'x'.repeat(1300000), 'images/thumb/a00000000001.jpg': 'small' });
  const sync = connectToGitHub({ repo: 'test/data', key: 'test-key', fetchFn: github.fetchFn });
  assert.equal((await sync.image('images/detail/a00000000001.jpg')).size, 1300000);
  assert.equal((await sync.image('images/thumb/a00000000001.jpg')).size, 5);
  await assert.rejects(sync.image('images/thumb/a00000000002.jpg'), error => error.status === 404);
});
