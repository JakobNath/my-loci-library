// The device's own copy of the catalog, in IndexedDB: records, small images
// and the outbox of changes not yet sent to GitHub. The only file that
// touches IndexedDB.
//
// For a fast start the catalog is kept as one snapshot (all records as one
// JSON text, read in one go) plus the records changed since, kept one by one.
// Reading one text and parsing it is several times faster than reading
// thousands of separate records (measured: 210 ms against 770 ms for 32,000
// records in a slowed browser). The changes are folded into the snapshot
// from time to time (compact). The copy here is a cache of GitHub (PLAN.md, "Storage
// that can't lose data"), except for the outbox, which is why it is kept
// until the sync module says each change has arrived.

import { migrate } from '../core/records.js';

const DATABASE = 'my-loci-library';
const VERSION = 1;

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(plainError(request.error));
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(plainError(transaction.error));
    transaction.onabort = () => reject(plainError(transaction.error));
  });
}

/** Turns the browser's storage errors into messages a person can act on. */
export function plainError(error) {
  if (error && error.name === 'QuotaExceededError') {
    return new Error('This device is out of storage space, so the change was not saved. Free some space (old photos or apps), then try again. Nothing already saved was lost.');
  }
  return new Error(`The catalog on this device could not be read or written (${error ? error.name : 'unknown error'}). Reload the app; if it keeps happening, the catalog can be downloaded again from GitHub.`);
}

/**
 * Open the device's catalog.
 * @param {string} [name] a different database name, for the self-tests
 * @returns {Promise<object>} the storage functions below, bound to the database
 */
export async function openStorage(name = DATABASE) {
  if (!('indexedDB' in globalThis)) {
    throw new Error('This browser cannot store the catalog (no IndexedDB). Open the app in Safari, Chrome, Edge or Firefox.');
  }
  const opening = indexedDB.open(name, VERSION);
  opening.onupgradeneeded = () => {
    const db = opening.result;
    db.createObjectStore('records', { keyPath: 'id' });
    db.createObjectStore('images');
    db.createObjectStore('outbox', { keyPath: 'id' });
    db.createObjectStore('meta');
  };
  const db = await requestResult(opening);
  // Tells the app's other copies on this device what was saved. Feature check: without BroadcastChannel
  // (Safari before 15.4) two copies do not hear of each other, as before.
  const copies = 'BroadcastChannel' in globalThis ? new BroadcastChannel(`${name} saved`) : null;
  return {
    /** Call `listener` with the records another copy of the app on this device has just saved. */
    onSavedElsewhere(listener) {
      if (copies) copies.onmessage = event => listener(event.data);
    },
    /** Every record on this device: the snapshot, with later changes on top. */
    async allRecords() {
      const transaction = db.transaction(['meta', 'records']);
      const [snapshot, changed] = await Promise.all([
        requestResult(transaction.objectStore('meta').get('snapshot')),
        requestResult(transaction.objectStore('records').getAll()),
      ]);
      // Records saved by an older version of the app are read in this app's data format.
      if (!changed.length) return snapshot ? JSON.parse(snapshot).map(migrate) : [];
      const byId = new Map(snapshot ? JSON.parse(snapshot).map(record => [record.id, record]) : []);
      for (const record of changed) byId.set(record.id, record);
      return [...byId.values()].map(migrate);
    },
    /** How many records changed since the snapshot; compact when this grows. */
    async changedCount() {
      return requestResult(db.transaction('records').objectStore('records').count());
    },
    /** Fold the changed records into a new snapshot. */
    async compact() {
      // Read and written in one transaction, so a record saved meanwhile (by a
      // sync just after the app opens) cannot fall between the two and be lost.
      const transaction = db.transaction(['meta', 'records'], 'readwrite');
      const done = transactionDone(transaction);
      const [snapshot, changed] = await Promise.all([
        requestResult(transaction.objectStore('meta').get('snapshot')),
        requestResult(transaction.objectStore('records').getAll()),
      ]);
      const byId = new Map(snapshot ? JSON.parse(snapshot).map(record => [record.id, record]) : []);
      for (const record of changed) byId.set(record.id, record);
      transaction.objectStore('meta').put(JSON.stringify([...byId.values()].map(migrate)), 'snapshot');
      transaction.objectStore('records').clear();
      return done;
    },
    /**
     * Save records. With `toOutbox`, each is also queued for the next sync;
     * both happen together or not at all.
     */
    async saveRecords(records, { toOutbox = false } = {}) {
      const transaction = db.transaction(['records', 'outbox'], 'readwrite');
      for (const record of records) {
        transaction.objectStore('records').put(record);
        if (toOutbox) transaction.objectStore('outbox').put({ id: record.id, type: record.type });
      }
      await transactionDone(transaction);
      if (copies && records.length) copies.postMessage(records);
    },
    /** Replace the whole catalog, for a first download or the development loader. */
    async replaceRecords(records) {
      const transaction = db.transaction(['records', 'outbox', 'meta'], 'readwrite');
      transaction.objectStore('records').clear();
      transaction.objectStore('outbox').clear();
      transaction.objectStore('meta').put(JSON.stringify(records), 'snapshot');
      return transactionDone(transaction);
    },
    /**
     * Empty this device's copy of the catalog: records, pictures, unsent
     * changes and everything kept beside them (shared settings, fingerprints,
     * backup status). Used before moving the device to another data
     * repository. Device settings and keys live in localStorage and are kept.
     */
    async clearCatalog() {
      const names = ['records', 'images', 'outbox', 'meta'];
      const transaction = db.transaction(names, 'readwrite');
      for (const name of names) transaction.objectStore(name).clear();
      return transactionDone(transaction);
    },
    /** IDs of records changed here and not yet sent. */
    async outbox() {
      return requestResult(db.transaction('outbox').objectStore('outbox').getAll());
    },
    /** Mark records as sent. */
    async clearOutbox(ids) {
      const transaction = db.transaction('outbox', 'readwrite');
      for (const id of ids) transaction.objectStore('outbox').delete(id);
      return transactionDone(transaction);
    },
    async image(id) {
      return requestResult(db.transaction('images').objectStore('images').get(id));
    },
    async saveImage(id, blob) {
      const transaction = db.transaction('images', 'readwrite');
      transaction.objectStore('images').put(blob, id);
      return transactionDone(transaction);
    },
    /**
     * Keep the files of one picture and queue it for the next sync, together or
     * not at all. The list of pictures to send is read and written in one
     * transaction: a book's photos are saved at the same moment, and read
     * apart from the writing, each had put back a list without the others.
     * @param {string} id the picture's ID
     * @param {{ thumb: Blob, detail: Blob, master?: Blob }} files
     */
    async savePicture(id, files) {
      const transaction = db.transaction(['images', 'meta'], 'readwrite');
      const done = transactionDone(transaction);
      for (const size of ['thumb', 'detail', 'master']) if (files[size]) transaction.objectStore('images').put(files[size], `${id}/${size}`);
      const waiting = await requestResult(transaction.objectStore('meta').get('imageOutbox')) || [];
      transaction.objectStore('meta').put([...waiting.filter(other => other !== id), id], 'imageOutbox');
      return done;
    },
    /** Mark pictures as sent; one queued meanwhile stays queued. */
    async clearImageOutbox(ids) {
      const transaction = db.transaction('meta', 'readwrite');
      const done = transactionDone(transaction);
      const waiting = await requestResult(transaction.objectStore('meta').get('imageOutbox')) || [];
      transaction.objectStore('meta').put(waiting.filter(id => !ids.includes(id)), 'imageOutbox');
      return done;
    },
    /** Save the shared settings changed here with their "unsent" mark, together, so a sync under way never finds one without the other. */
    async saveSettings(settings) {
      const transaction = db.transaction('meta', 'readwrite');
      transaction.objectStore('meta').put(settings, 'settings');
      transaction.objectStore('meta').put(true, 'settingsUnsent');
      return transactionDone(transaction);
    },
    async meta(key) {
      return requestResult(db.transaction('meta').objectStore('meta').get(key));
    },
    async saveMeta(key, value) {
      const transaction = db.transaction('meta', 'readwrite');
      transaction.objectStore('meta').put(value, key);
      return transactionDone(transaction);
    },
    close() {
      if (copies) copies.close();
      db.close();
    },
  };
}

/** Delete a database entirely; used by the self-tests to clean up. */
export async function deleteStorage(name) {
  await requestResult(indexedDB.deleteDatabase(name));
}

/**
 * Ask the browser to keep the catalog even when space runs low. Home-screen
 * apps on iPhone are exempt from Safari's clearing anyway, so a "no" is fine.
 * Feature check: navigator.storage.persist is missing in some older browsers.
 * @returns {Promise<boolean>} whether storage is persistent
 */
export async function askForPersistentStorage() {
  if (!navigator.storage || !navigator.storage.persist) return false;
  return (await navigator.storage.persisted()) || navigator.storage.persist();
}
