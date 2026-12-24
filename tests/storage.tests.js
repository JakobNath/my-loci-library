// The device's own copy of the catalog (edges/storage.js), checked in the
// browser, since it needs a real IndexedDB. Each test uses its own database
// and deletes it afterwards, so the app's catalog on this device is untouched.

import { newRecord } from '../core/records.js';
import { openStorage, deleteStorage } from '../edges/storage.js';
import { equal } from '../core/tests/check.js';

const NOW = '2026-11-10T12:00:00Z';

export const tests = [
  {
    name: 'photos saved at the same moment are all queued for sending, and one queued while others are sent stays queued',
    async fn() {
      const storage = await openStorage('loci-storage-pictures-test');
      try {
        const files = { thumb: new Blob(['small']), detail: new Blob(['large']), master: new Blob(['whole']) };
        const ids = ['p1', 'p2', 'p3', 'p4', 'p5'];
        await Promise.all(ids.map(id => storage.savePicture(id, files)));
        equal([...(await storage.meta('imageOutbox'))].sort().join(' '), ids.join(' '));
        equal(await (await storage.image('p3/master')).text(), 'whole');
        await Promise.all([storage.clearImageOutbox(ids), storage.savePicture('p6', { thumb: files.thumb, detail: files.detail })]);
        equal((await storage.meta('imageOutbox')).join(' '), 'p6');
      } finally {
        storage.close();
        await deleteStorage('loci-storage-pictures-test');
      }
    },
  },
  {
    name: 'emptying the catalog removes records, pictures, unsent changes and settings',
    async fn() {
      const storage = await openStorage('loci-storage-clear-test');
      try {
        await storage.replaceRecords([newRecord('author', 'a00000000001', NOW, { name: 'Augustine' })]);
        await storage.saveRecords([newRecord('author', 'a00000000002', NOW, { name: 'Ambrose' })], { toOutbox: true });
        await storage.saveImage('c00000000001/thumb', new Blob(['picture']));
        await storage.saveMeta('settings', { currency: '€' });
        await storage.saveMeta('known', [['authors/a00000000001.json', 'abc']]);
        equal((await storage.allRecords()).length, 2, 'two records before');
        await storage.clearCatalog();
        equal((await storage.allRecords()).length, 0, 'no records');
        equal((await storage.outbox()).length, 0, 'no unsent changes');
        equal(await storage.image('c00000000001/thumb'), undefined, 'no pictures');
        equal(await storage.meta('settings'), undefined, 'no shared settings');
        equal(await storage.meta('known'), undefined, 'no fingerprints, so the next catalog downloads in full');
      } finally {
        storage.close();
        await deleteStorage('loci-storage-clear-test');
      }
    },
  },
  {
    name: 'the app open twice on one device hears what its other copy saved',
    async fn() {
      const [one, two] = [await openStorage('loci-storage-twice-test'), await openStorage('loci-storage-twice-test')];
      try {
        const heard = new Promise((resolve, reject) => {
          two.onSavedElsewhere(records => resolve(records.map(record => record.name).join()));
          setTimeout(() => reject(new Error('nothing was heard in 2 seconds')), 2000);
        });
        one.onSavedElsewhere(() => { throw new Error('the copy that saved must not hear itself'); });
        await one.saveRecords([newRecord('author', 'a00000000001', NOW, { name: 'Augustine' })]);
        equal('BroadcastChannel' in globalThis ? await heard : 'Augustine', 'Augustine');
      } finally {
        one.close();
        two.close();
        await deleteStorage('loci-storage-twice-test');
      }
    },
  },
];
