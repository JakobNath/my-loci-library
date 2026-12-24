// Running a sync on this device (PLAN.md, "Sync"): download what changed,
// merge it with changes made here, send this device's changes, and keep the
// thumbnails; and the checks before a device moves to another catalog. Part
// of main.js, kept in its own file so it loads just after the first screen
// appears, not with it, which keeps the start-up code within its budget.
// `app` is what main.js lends it: { state, storage, render, showNote, showUnsent, forgetPicture }.

import { connectToGitHub } from './edges/sync-github.js';
import { buildLibrary, withSearchText } from './core/library.js';
import { ontoCurrent } from './core/merge.js';
import { withDefaults, settingsToFileText } from './core/settings.js';

/**
 * Bring this device and GitHub up to date: download what changed, merge it
 * with changes made here, then send this device's changes as one commit.
 * If another device committed in between, try again (at most three times).
 * main.js has already checked that no other sync is running.
 */
export async function runSync(app, github, quiet) {
  const { state, storage } = app;
  let brought = false; // whether the download changed anything the screen shows
  let settled = false; // whether this device's changes arrived, or there were none
  let unreadable = []; // files the last download skipped because they could not be read
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      // The catalog as this download starts from it, taken before the list of unsent changes is
      // read: what a person saves while it is on its way is then told apart, and kept.
      const before = new Map(state.records);
      const settingsBefore = state.settings;
      const outboxIds = (await storage.outbox()).map(item => item.id);
      const pulled = await github.pull({
        known: new Map((await storage.meta('known')) || []), local: before, outbox: new Set(outboxIds),
        onProgress: (done, total) => { if (!quiet) app.showNote(`Downloading ${done} of ${total}…`); },
      });
      unreadable = pulled.unreadable;
      const arrived = ontoCurrent(pulled.records, before, state.records);
      for (const record of arrived) state.records.set(record.id, record);
      await storage.saveRecords(arrived);
      // Settings changed here win over the other device's: the file is small and changed rarely.
      const settingsUnsent = await storage.meta('settingsUnsent');
      const takesSettings = pulled.settings && !settingsUnsent && state.settings === settingsBefore;
      if (pulled.backupStatus) { await storage.saveMeta('backupStatus', pulled.backupStatus); state.backupStatus = pulled.backupStatus; }
      if (takesSettings) { state.settings = withDefaults(pulled.settings); await storage.saveMeta('settings', pulled.settings); }
      if (arrived.length || pulled.backupStatus || takesSettings) brought = true;
      await storage.saveMeta('known', [...pulled.known]);
      const records = outboxIds.map(id => state.records.get(id)).filter(Boolean);
      const imageIds = [...new Set([...((await storage.meta('imageOutbox')) || []), ...await picturesNeverSent(state.records.values(), pulled.paths, storage)])];
      const sentSettings = state.settings;
      if (!records.length && !imageIds.length && !settingsUnsent) { settled = true; break; }
      const images = [];
      for (const id of imageIds) {
        for (const size of ['thumb', 'detail', 'master']) {
          const blob = await storage.image(`${id}/${size}`);
          if (blob) images.push({ path: `images/${size}/${id}.jpg`, base64: await base64Of(blob) });
        }
      }
      try {
        const files = settingsUnsent ? [{ path: 'settings.json', text: settingsToFileText(state.settings) }] : [];
        const sent = await github.push({ records, files, images, base: pulled.commit, message: `Save ${records.length} changed records${images.length ? ` and ${imageIds.length} pictures` : ''}` });
        // Sending takes seconds, and a person may save again meanwhile. Only what
        // was sent is taken off the lists: a record changed since stays queued
        // (every save puts a new object in state.records), and so does a
        // picture added since, and settings changed since.
        await storage.clearOutbox(records.filter(record => state.records.get(record.id) === record).map(record => record.id));
        await storage.clearImageOutbox(imageIds);
        if (settingsUnsent && state.settings === sentSettings) await storage.saveMeta('settingsUnsent', false);
        await storage.saveMeta('known', [...pulled.known, ...sent.known]);
        settled = true;
        break;
      } catch (error) {
        if (!error.conflict) throw error; // another device saved first: go round again, merging its changes
      }
    }
    if (!settled) throw new Error('Other devices kept saving at the same moment, so this device\'s changes are still waiting. They are kept here and sent with the next sync.');
    state.library = withSearchText(buildLibrary([...state.records.values()]));
    state.syncStatus = `Synced at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
    if (unreadable.length) {
      state.syncStatus += ` ${unreadableText(unreadable)}`;
      // Most syncs are quiet, so a newly broken file is also shown once as a note in each session.
      if (!quiet || unreadable.join() !== unreadableNoted) app.showNote(unreadableText(unreadable));
    }
    unreadableNoted = unreadable.join();
    keepThumbnails(github, app).then(() => sharpenCovers(github, app)).catch(error => app.showNote(`Some covers could not be kept on this device (${error.message}).`));
    // The screen is drawn again only when the download changed what it shows, and
    // batch add, the entry form and Settings › Lists are never redrawn under the
    // person's hands. The rest of Settings always shows the new sync time.
    if (!isBeingFilledIn(state.route) && (brought || state.route.name === 'settings')) app.render();
    return true;
  } catch (error) {
    state.syncStatus = error.message;
    if (!quiet) app.showNote(error.message);
    if (state.route.name === 'settings' && !isBeingFilledIn(state.route)) app.render();
    return false;
  }
}

// Pictures a record names, that this device holds and the catalog on GitHub
// lacks. Until 1.31.1 only some of a new book's photos were queued for sending
// (edges/storage.js, savePicture); the rest stayed on the phone that took
// them. Asked at every sync, it costs a look at this device's copy for each
// picture missing there, and nothing when none is.
async function picturesNeverSent(records, paths, storage) {
  const ids = [];
  for (const record of records) {
    for (const image of record.images || []) {
      const sizes = ['thumb', 'detail', ...(image.master ? ['master'] : [])].filter(size => !paths.has(`images/${size}/${image.id}.jpg`));
      if (image.waiting || !sizes.length) continue;
      const held = await Promise.all(sizes.map(size => storage.image(`${image.id}/${size}`)));
      if (held.some(Boolean)) ids.push(image.id);
    }
  }
  return ids;
}

const isBeingFilledIn = ({ name, id }) => ['add', 'new', 'edit'].includes(name) || (name === 'settings' && id.startsWith('lists'));

// The files named in this session's last note about unreadable files, so the
// same note is not shown at every quiet sync.
let unreadableNoted = '';

// Plain words for files a sync skipped (edges/sync-github.js, storedRecordOrNull).
function unreadableText(paths) {
  const named = paths.length > 3 ? `${paths.slice(0, 3).join(', ')} and ${paths.length - 3} more` : paths.join(', ');
  const which = paths.length === 1 ? 'One file in the catalog could not be read and was left out' : `${paths.length} files in the catalog could not be read and were left out`;
  return `${which}: ${named}. Everything else synced. Mend ${paths.length === 1 ? 'it' : 'them'} on the laptop (HOW_IT_WORKS.md, "If a file in the catalog cannot be read"); the app tries again at each sync.`;
}

async function base64Of(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

// Physical books' thumbnails are kept on every device, covers and spines, so
// the grid and the shelves work offline (PLAN.md, "Sync"); Logos thumbnails only once seen. Fetched a few
// at a time after a sync, in the background.
async function keepThumbnails(github, { state, storage }) {
  const keys = state.library.entries.filter(entry => !entry.isDigital)
    .flatMap(entry => entry.edition.images.filter(image => image.kind !== 'contents' && !image.waiting).map(image => `${image.id}/thumb`));
  const queue = [];
  for (const key of keys) if (!(await storage.image(key))) queue.push(key);
  const worker = async () => {
    while (queue.length && navigator.onLine) {
      const key = queue.shift();
      const blob = await github.image(`images/thumb/${key.split('/')[0]}.jpg`).catch(() => null);
      if (blob) await storage.saveImage(key, blob).catch(() => {});
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

const SMALL_THUMB = 400; // px; covers saved before 1.34.0 have thumbnails 200 px tall

/**
 * Physical books' covers saved with a small thumbnail get a sharp one on this
 * device, made from the detail image. GitHub's files stay as they are, so
 * nothing is sent. Each cover is looked at once: its ID is then kept in "sharpCovers".
 * One that cannot be fetched now is tried again at the next sync.
 */
async function sharpenCovers(github, app) {
  const { state, storage } = app;
  const done = new Set((await storage.meta('sharpCovers')) || []);
  const ids = state.library.entries.filter(entry => !entry.isDigital)
    .flatMap(entry => entry.edition.images.filter(image => image.kind === 'cover' && !image.waiting && !done.has(image.id)).map(image => image.id));
  if (!ids.length) return;
  const { coverThumbnail, pictureHeight } = await import('./edges/photo.js');
  let changed = false;
  for (const id of ids) {
    const thumb = await storage.image(`${id}/thumb`);
    if (!thumb || !thumb.size) continue; // not on this device yet
    if ((await pictureHeight(thumb)) < SMALL_THUMB) {
      const detail = (await storage.image(`${id}/detail`)) || (navigator.onLine ? await github.image(`images/detail/${id}.jpg`).catch(() => null) : null);
      if (!detail || !detail.size) continue;
      await storage.saveImage(`${id}/thumb`, await coverThumbnail(detail));
      app.forgetPicture(`${id}/thumb`);
      changed = true;
    }
    done.add(id);
    await storage.saveMeta('sharpCovers', [...done]);
  }
  if (changed && !isBeingFilledIn(state.route)) app.render();
}

/**
 * Before moving to another repository: check the new one works (so a typo
 * never empties the device), then ask. The old catalog stays on GitHub.
 * Returns whether to go on: main.js then empties this device's copy.
 */
export async function mayMoveToAnotherCatalog(app, syncRepo, syncKey) {
  const { state, storage } = app;
  const oldRepo = state.device.syncRepo;
  const repoName = syncRepo.split('/').pop();
  // Each key opens only the repositories chosen when it was made, so the old
  // key never opens the new catalog: say so, rather than let GitHub refuse it.
  if (syncKey === state.device.syncKey) {
    return refuseSwitch(app, `This device's key was made for ${oldRepo}. Make a new key for ${syncRepo} (Settings › Advanced › Sync, step 2), paste it in step 3, and tap "Connect and download" again.`);
  }
  try {
    await connectToGitHub({ repo: syncRepo, key: syncKey }).check();
  } catch (error) {
    if (error.status === 403 || error.status === 404) {
      return refuseSwitch(app, `GitHub did not let this key open ${syncRepo}. Check the name, then make the key again: under "Repository access", choose "Only select repositories" and pick ${repoName}.`);
    }
    return refuseSwitch(app, error.message);
  }
  const unsent = (await storage.outbox()).length + ((await storage.meta('imageOutbox')) || []).length
    + ((await storage.meta('settingsUnsent')) ? 1 : 0);
  const lost = unsent ? ` ${unsent} changes made here were never sent to it and will be lost.` : '';
  const question = `This device holds ${state.records.size} records from ${oldRepo}. `
    + `They will be removed from this device; they stay in that repository.${lost}\n\n`
    + `Connect to ${syncRepo} and start from its catalog?`;
  return confirm(question);
}

// Moving to another repository did not happen: say why, and that nothing changed.
function refuseSwitch(app, reason) {
  app.state.syncStatus = `${reason} Nothing was changed; still connected to ${app.state.device.syncRepo}.`;
  app.showNote(reason);
  app.render();
  return false;
}
