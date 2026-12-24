// The app's starting point. This file holds the app's top-level state (the
// one global the code style allows), turns the address after "#" into a
// screen, and hands each screen the actions it may take. Screens never touch
// storage directly; edges never draw.

import { openStorage, askForPersistentStorage } from './edges/storage.js';
import { readDeviceSettings, saveDeviceSettings } from './edges/device.js';
import { buildLibrary, withSearchText } from './core/library.js';
import { makeId } from './core/ids.js';
import { withField } from './core/records.js';
import { ontoCurrent } from './core/merge.js';
import { escapeHtml } from './core/html.js';
import { SHARED_DEFAULTS, withDefaults, isAnotherCatalog, readSetupLink, isCutSetupLink, CUT_LINK } from './core/settings.js';
import { iconHtml, LOGO_HTML } from './ui/icons.js';
import * as libraryScreen from './ui/library.js';
import * as bookScreen from './ui/book.js';


const state = {
  records: new Map(), // every record on this device, by ID
  library: buildLibrary([]),
  device: readDeviceSettings(),
  settings: SHARED_DEFAULTS,
  route: { name: 'library', id: '' },
  cameFrom: null, // the screen this one was opened from, { hash, name }, for its way back (ui/pieces.js, backHtml)
  query: '',
  storageNote: '',
  backupStatus: null, // backup-status.json from the laptop's loci-backup, once synced
  offlineReady: false,
  batchLocation: [], // the shelf being filled in batch add, kept while the app is open
  batchSet: null, // the set being added in batch add ("Adding a set"), kept the same way
  syncStatus: '', // what the last sync did, in words
  unsent: 0, // changes made here and not yet sent to GitHub
};
const imageUrls = new Map(); // image file key → address of the picture held in memory
let storage = null;
let stopScreen = () => {};

const screen = document.getElementById('screen');
const search = document.getElementById('search');
const note = document.getElementById('note');

// ---------- routes ----------

// Screens other than the Library and a book's page (Add, the entry form, the
// shelf view, Wishlist, Settings, Value, a set's page) load the first time they are opened,
// with their stylesheet, so opening the app stays fast (PLAN.md, "Small and
// fast"; the exception to the code style is recorded in HOW_IT_WORKS.md).
let screenStyles = null;
function loadScreenStyles() {
  screenStyles = screenStyles || new Promise(resolve => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'styles/screens.css';
    link.onload = link.onerror = resolve; // a missing stylesheet never stops the screen
    document.head.append(link);
  });
  return screenStyles;
}

function screenLoadedWhenOpened(load) {
  let loaded = null; // once loaded, the screen is drawn at once, so a sync's redraw neither flickers nor loses the place
  const draw = (container, current, given) => {
    if (loaded) return loaded.render(container, current, given);
    let stop = () => {};
    let left = false;
    container.innerHTML = '<p class="empty">Opening…</p>';
    Promise.all([load(), loadScreenStyles()]).then(([screenModule]) => {
      loaded = screenModule;
      if (left) return;
      stop = screenModule.render(container, current, given) || stop;
      scrollTo(0, keptScroll); // there was nothing to scroll while it loaded
    }).catch(error => {
      container.innerHTML = '';
      showNote(`This screen could not be loaded (${error.message}). Check the connection once; after that it works offline.`);
    });
    return () => { left = true; stop(); };
  };
  draw.preload = async () => { [loaded] = await Promise.all([load(), loadScreenStyles()]); };
  return draw;
}
const renderAddScreen = screenLoadedWhenOpened(() => import('./ui/add.js'));
const renderEditScreen = screenLoadedWhenOpened(() => import('./ui/edit.js'));
const renderShelfScreen = screenLoadedWhenOpened(() => import('./ui/shelf.js'));
const renderWishlistScreen = screenLoadedWhenOpened(() => import('./ui/wishlist.js'));
const renderSettingsScreen = screenLoadedWhenOpened(() => import('./ui/settings.js'));
const renderValueScreen = screenLoadedWhenOpened(() => import('./ui/value.js'));
const renderSetScreen = screenLoadedWhenOpened(() => import('./ui/set.js'));

const ROUTES = {
  '': libraryScreen.render,
  book: bookScreen.render,
  shelves: renderShelfScreen,
  shelf: renderShelfScreen,
  wishlist: renderWishlistScreen,
  settings: renderSettingsScreen,
  value: renderValueScreen,
  set: renderSetScreen,
  add: renderAddScreen,
  new: renderEditScreen,
  edit: renderEditScreen,
};


function readRoute() {
  const [name = '', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  return { name: name in ROUTES ? name : '', id: rest.join('/') };
}

const TABS = [['', 'library', 'Library'], ['wishlist', 'wishlist', 'Wishlist'], ['add', 'add', 'Add'], ['settings', 'settings', 'Settings']];

function tabsHtml(current) {
  const section = ['book', 'edit', 'set', 'shelves', 'shelf'].includes(current) ? '' : current === 'new' ? 'wishlist' : current === 'value' ? 'settings' : current;
  return TABS.map(([name, icon, label]) => `<a class="tab${name === 'add' ? ' tab-add' : ''}${name === section ? ' is-on' : ''}" href="#/${name}"${name === section ? ' aria-current="page"' : ''}>${iconHtml(icon)}<span>${escapeHtml(label)}</span></a>`).join('');
}

// ---------- drawing ----------

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());

function applyTheme() {
  if (state.device.theme === 'device') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = state.device.theme;
  // The phone's status bar takes the color of the top bar, which differs in light and dark.
  const color = getComputedStyle(document.documentElement).getPropertyValue('--bar-bg').trim();
  document.querySelector('meta[name="theme-color"]').content = color;
}

/** Draw the current screen (or search results while the search box has text). */
function render() {
  isBeingTyped = false;
  stopScreen();
  stopScreen = () => {};
  applyTheme();
  document.getElementById('tabs').innerHTML = tabsHtml(state.route.name);
  // Each drawing has an element of its own. An answer that arrives late (a wish's lookup, a file still
  // loading) then draws into the screen it was asked on, which is gone, and never over the one shown now.
  const place = document.createElement('div');
  screen.replaceChildren(place);
  if (state.query.trim()) {
    libraryScreen.renderSearch(place, state, actions);
    return;
  }
  const stop = ROUTES[state.route.name](place, state, actions);
  if (typeof stop === 'function') stopScreen = stop;
}

/** Draw the same screen again for news from elsewhere: unless something is being typed there, and without moving it. */
function renderInPlace() {
  if (isBeingTyped) return;
  const at = scrollY;
  render();
  scrollTo(0, at);
}

// Whether something was typed on this screen and not saved: a sync that
// brings the other device's changes then leaves the screen as it is, since
// drawing it again would empty the form (a wish, a set's details, a shelf's new name).
let isBeingTyped = false;
screen.addEventListener('input', event => { if (event.target.matches('input, textarea')) isBeingTyped = true; }, true);
screen.addEventListener('submit', () => { isBeingTyped = false; }, true);

// A note with a button ("New version · Reload") stays until its button is
// pressed. A plain note shows for a few seconds, longer when it is long, and
// then gives the place back to a waiting note with a button. So does one whose
// button is only an offer (passing: "Moved to the trash · Undo").
let noteTimer = null;
let waitingNote = null;

function hideNote() {
  if (waitingNote) drawNote(...waitingNote);
  else note.hidden = true;
}

function drawNote(text, buttonLabel, onButton) {
  const buttonHtml = buttonLabel ? `<button type="button">${escapeHtml(buttonLabel)}</button>` : '';
  note.innerHTML = `<span>${escapeHtml(text)}</span>${buttonHtml}`;
  note.hidden = false;
  if (onButton) note.querySelector('button').onclick = () => { waitingNote = null; onButton(); };
}

function showNote(text, buttonLabel, onButton, { passing = false } = {}) {
  clearTimeout(noteTimer);
  if (onButton && !passing) {
    waitingNote = [text, buttonLabel, onButton];
    drawNote(...waitingNote);
    return;
  }
  drawNote(text, buttonLabel);
  if (onButton) note.querySelector('button').onclick = () => { clearTimeout(noteTimer); hideNote(); onButton(); };
  const readingTime = Math.max(onButton ? 8000 : 4000, text.length * 60); // about 60 ms a letter, so a long message can be read
  noteTimer = setTimeout(hideNote, readingTime);
}

// A failure no screen caught is still said, never dropped (CODE_STYLE.md, "Never fail silently").
addEventListener('unhandledrejection', event => {
  showNote(`Something went wrong: ${event.reason && event.reason.message ? event.reason.message : event.reason}. If it happens again, note what you tapped.`);
});

// A second tap on the same button, or a second Save of the same form, within
// half a second is a slip of the finger: without this, it saved a book twice.
let lastTap = { target: null, time: 0 };
function isRepeatedTap(target, time) {
  const repeated = target === lastTap.target && time - lastTap.time < 500;
  lastTap = { target, time };
  return repeated;
}
screen.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button && isRepeatedTap(button, event.timeStamp)) { event.stopPropagation(); event.preventDefault(); }
}, true);
screen.addEventListener('submit', event => {
  if (isRepeatedTap(event.target, event.timeStamp)) { event.stopPropagation(); event.preventDefault(); }
}, true);

// ---------- actions the screens may take ----------

const now = () => new Date().toISOString().slice(0, 19) + 'Z';
// Today on the device's own calendar. Moments are kept in UTC, but a date (a
// copy's "added", a value's date, the day a record went to the trash) is the
// day where the person is: a book added at 9 pm in Minnesota is added that day,
// though in UTC it is already the next.
const localDay = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');

const actions = {
  now,
  today: () => localDay(new Date()),
  newId: () => makeId(crypto.getRandomValues(new Uint8Array(12))),

  /**
   * Change shared settings (PLAN.md, "Settings", "Shared"); they go to the data
   * repository's settings.json. With redraw false the screen is left as it is.
   */
  async saveSettings(changes, { redraw = true } = {}) {
    state.settings = { ...state.settings, ...changes };
    if (redraw) render();
    if (!storage) return;
    await storage.saveSettings(state.settings);
    syncSoon();
  },

  setDevice(changes) {
    state.device = { ...state.device, ...changes };
    saveDeviceSettings(state.device);
    render();
  },

  /**
   * Save new or changed records here, and queue them for the next sync.
   * With `soon`, the library is rebuilt just after, so batch add is ready
   * for the next book at once (PLAN.md: within about 200 ms).
   * A form gives the records it was `drawn` from, so what a sync brought
   * while it was open is kept (ontoCurrent in core/merge.js).
   */
  async saveRecords(edited, { soon = false, drawn = [] } = {}) {
    const records = ontoCurrent(edited, new Map(drawn.map(record => [record.id, record])), state.records);
    // In memory first, before anything is waited for: a sync under way then sees that the record
    // changed, merges what it brings with it, and leaves it on the list to send (sync-run.js).
    const earlier = records.map(record => state.records.get(record.id));
    for (const record of records) state.records.set(record.id, record);
    try {
      await storage.saveRecords(records, { toOutbox: true });
    } catch (error) {
      records.forEach((record, i) => {
        if (state.records.get(record.id) !== record) return;
        if (earlier[i]) state.records.set(record.id, earlier[i]); else state.records.delete(record.id);
      });
      showNote(error.message);
      return false;
    }
    const rebuild = () => { state.library = withSearchText(buildLibrary([...state.records.values()])); };
    if (soon) setTimeout(rebuild, 0);
    else rebuild();
    syncSoon();
    return true;
  },

  /**
   * Keep the files of one image: thumbnail, detail image and (for our photos) master.
   * False when they could not be kept (the phone is full): the record must then not name the picture.
   */
  async saveImageFiles(id, files) {
    try {
      await storage.savePicture(id, files);
      return true;
    } catch (error) {
      showNote(error.message);
      return false;
    }
  },

  /** Add an image to an edition: a cover goes first, so it is the one shown. */
  async addImage(editionId, image) {
    const edition = state.records.get(editionId);
    if (!edition) return;
    const images = image.kind === 'cover' ? [image, ...edition.images.filter(other => other.kind !== 'cover' || other.source === 'photo')] : [...edition.images, image];
    await actions.saveRecords([withField(edition, 'images', images, now())], { soon: true });
  },

  /** The address of a stored picture ("<image id>/thumb"), or null if this device does not have it. */
  async imageUrl(key) {
    if (!imageUrls.has(key)) {
      let blob = storage ? await storage.image(key) : null;
      if (blob && !blob.size) blob = null; // an empty file, kept by a version before 1.32.0 for a picture over 1 MB
      let isMissing = false; // GitHub answered that it has no such picture
      // Not on this device yet: fetch it from the data repository once, and keep it.
      const github = !blob && navigator.onLine ? await syncConnection() : null;
      if (github) {
        const [id, size] = key.split('/');
        blob = await github.image(`images/${size}/${id}.jpg`).catch(error => { isMissing = error.status === 404; return null; });
        if (blob) await storage.saveImage(key, blob).catch(() => {});
      }
      // A picture not fetched for want of a connection is asked for again the next time it is shown.
      if (!blob && !isMissing) return null;
      imageUrls.set(key, blob ? URL.createObjectURL(blob) : null);
    }
    return imageUrls.get(key);
  },

  /**
   * Connect this device to a data repository, then download it (Settings › Sync).
   * Moving to another repository empties this device's copy first, after
   * asking, so the old catalog's records are never sent to the new one.
   */
  async connectSync(repo, key) {
    const syncRepo = repo.trim();
    const syncKey = key.trim();
    if (syncing) { showNote('A sync is running. Try again in a moment.'); return; }
    // Tried before it is kept: a slip in the name or the key must not take the
    // place of a connection that works, nor count as another catalog next time.
    if (storage && isAnotherCatalog(state.device.syncRepo, syncRepo)) {
      if (!(await emptyForAnotherCatalog(syncRepo, syncKey))) return;
    } else {
      try {
        const { connectToGitHub } = await import('./edges/sync-github.js');
        await connectToGitHub({ repo: syncRepo, key: syncKey }).check();
      } catch (error) {
        const reason = error.status === 401 ? 'GitHub did not accept this key. Copy the whole code again (it starts with github_pat_), or share the setup link again.' : error.message;
        showNote(`${reason} Nothing was changed.`);
        return;
      }
    }
    state.device = { ...state.device, syncRepo, syncKey };
    saveDeviceSettings(state.device);
    await syncNow({ quiet: false });
  },
  syncNow: () => syncNow({ quiet: false }),
  /**
   * Bring this device up to date quietly, and resolve when it is (at once when
   * offline or not connected). Batch add waits for it before saying a book is
   * already held, so a book trashed on the other phone is not offered again.
   */
  catchUp: () => syncNow(),

  setBatchLocation(parts) {
    state.batchLocation = parts;
  },
  setBatchSet(set) {
    state.batchSet = set;
  },

  /**
   * After a name was renamed, moved or deleted (core/lists.js), let the
   * Library's filter on this device and the saved views follow it; one left
   * asking for a name no book has would show an empty Library.
   * @param {(view: object) => object} follow gives a view with the new name, or the same view when it does not use the old one
   */
  async followInViews(follow) {
    const device = follow(state.device);
    if (device !== state.device) {
      state.device = device;
      saveDeviceSettings(device);
    }
    const views = (state.settings.views || []).map(follow);
    if (views.some((view, i) => view !== state.settings.views[i])) await actions.saveSettings({ views }, { redraw: false });
  },

  /**
   * Change some fields of an edition, as from the cite toggle. `change` is the new values, or a
   * function that makes them from the edition as it is now, which a sync may have changed since it was drawn.
   */
  async saveEdition(id, change) {
    let record = state.records.get(id);
    const changes = typeof change === 'function' ? change(record) : change;
    for (const [name, value] of Object.entries(changes)) record = withField(record, name, value, now());
    if (await actions.saveRecords([record])) render();
  },

  /** Whether a screen may drop what is typed on it: asks when something would be lost, and forgets it when it may. */
  mayDrop() {
    if (!mayLeave()) return false;
    draftNote = '';
    return true;
  },

  /** Say what would be lost by leaving this screen now ('' when nothing would). */
  setDraft(text) {
    draftNote = text;
  },

  showNote,
  loadScreenStyles,
  go(hash) {
    keepPlace();
    location.hash = hash;
  },

  /**
   * Leave a form once it is saved, so that Back does not open it again: step
   * back when the form was opened from the screen `hash` names (the book page,
   * usually), otherwise put `hash` in the form's place in the history.
   */
  leaveForm(hash) {
    if (history.state && history.state.from === hash) { history.back(); return; }
    replacedName = (history.state && history.state.fromName) || '';
    location.replace(hash);
  },
};

// ---------- sync with GitHub (PLAN.md, "Sync") ----------

let syncing = false;
let syncTimer = null;
let running = null; // the sync under way, so a second caller waits for it instead of going without

// The sync module loads just after the first screen appears, the first time
// it is needed, so opening the app stays fast (HOW_IT_WORKS.md, "Decisions").
async function syncConnection() {
  const { syncRepo, syncKey } = state.device;
  if (!syncRepo || !syncKey) return null;
  const { connectToGitHub } = await import('./edges/sync-github.js');
  return connectToGitHub({ repo: syncRepo, key: syncKey });
}

// What the sync code in sync-run.js may use of the app.
const lentToSync = () => ({ state, storage, render: renderInPlace, showNote, showUnsent, forgetPicture });

// A stored picture was replaced: the next drawing reads it again.
function forgetPicture(key) {
  const url = imageUrls.get(key);
  imageUrls.delete(key);
  if (url) setTimeout(() => URL.revokeObjectURL(url), 60000); // the screen shown may still use it
}

/**
 * Before moving to another repository: check and ask (sync-run.js), then
 * empty this device's copy. The old catalog stays on GitHub; keys and device
 * settings stay here. Returns whether to go on connecting.
 */
async function emptyForAnotherCatalog(syncRepo, syncKey) {
  const { mayMoveToAnotherCatalog } = await import('./sync-run.js');
  if (!(await mayMoveToAnotherCatalog(lentToSync(), syncRepo, syncKey))) return false;
  // No sync may run while emptying: it would download the old catalog again.
  clearTimeout(syncTimer);
  syncing = true;
  try {
    await storage.clearCatalog();
  } catch (error) {
    showNote(error.message);
    return false;
  } finally {
    syncing = false;
  }
  for (const url of imageUrls.values()) if (url) URL.revokeObjectURL(url);
  imageUrls.clear();
  state.records = new Map();
  state.library = buildLibrary([]);
  state.settings = SHARED_DEFAULTS;
  state.backupStatus = null;
  state.unsent = 0;
  showUnsent();
  return true;
}

// A sync a few seconds after the last save, so a stack of books goes up as one commit.
function syncSoon() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow(), 5000);
  showUnsent();
}

async function showUnsent() {
  if (!storage) return;
  // Pictures and settings wait too: "everything is sent" must be true of them as well.
  state.unsent = (await storage.outbox()).length + ((await storage.meta('imageOutbox')) || []).length + ((await storage.meta('settingsUnsent')) ? 1 : 0);
  const badge = document.getElementById('syncBadge');
  // A phone shows only the arrow and the number, so the search box beside it hardly moves.
  badge.innerHTML = syncing ? '<span aria-hidden="true">↻</span><span class="sync-word">Syncing…</span>'
    : `<span aria-hidden="true">↑</span>${escapeHtml(String(state.unsent))}<span class="sync-word">unsent</span>`;
  badge.title = syncing ? 'Syncing with GitHub' : `${state.unsent} changes waiting to be sent`;
  badge.classList.toggle('is-syncing', syncing);
  badge.hidden = !syncing && !state.unsent;
}

/**
 * Bring this device and GitHub up to date (sync-run.js), unless the device is
 * offline. When a sync is already running, wait for that one instead.
 */
async function syncNow({ quiet = true } = {}) {
  if (running) return running;
  running = syncOnce(quiet);
  try {
    return await running;
  } finally {
    running = null;
  }
}

async function syncOnce(quiet) {
  const github = await syncConnection();
  if (!github || !storage || syncing) return;
  if (!navigator.onLine) { state.syncStatus = 'Offline: changes are kept on this device and sent later.'; return; }
  syncing = true;
  showUnsent();
  let done = false;
  try {
    const { runSync } = await import('./sync-run.js');
    done = await runSync(lentToSync(), github, quiet);
  } catch (error) {
    // runSync explains its own failures; this is the file itself not loading.
    state.syncStatus = `The sync code did not load: ${error.message}`;
  } finally {
    syncing = false;
    showUnsent();
  }
  // Something saved while the sync was running is still waiting: send it too.
  // A failed sync is not repeated here; the next save, or coming back online, tries again.
  if (done && ((await storage.outbox()).length || ((await storage.meta('imageOutbox')) || []).length)) syncSoon();
}

addEventListener('online', () => syncNow());

// Coming back to the app (from another app, or unlocking the phone) fetches
// what the other device added and looks for a new version of the app.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  syncNow();
  if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(registration => registration && registration.update()).catch(() => {});
});

// ---------- starting up ----------

/**
 * A setup link from another device (Settings › Advanced › Sync, "Share setup
 * link") connects this one. The keys are taken out of the address at once,
 * so they stay neither on screen nor in the browser's history.
 * Returns whether the address was a setup link.
 */
function takeSetupLink() {
  const setup = readSetupLink(location.hash);
  if (!setup) {
    if (isCutSetupLink(location.hash)) { history.replaceState(null, '', '#/'); showNote(CUT_LINK); }
    return false;
  }
  history.replaceState(null, '', '#/settings/advanced');
  state.route = readRoute();
  if (setup.googleBooksKey) {
    state.device = { ...state.device, googleBooksKey: setup.googleBooksKey };
    saveDeviceSettings(state.device);
  }
  render();
  actions.connectSync(setup.repo, setup.key);
  return true;
}

// A screen holding something not yet saved (a book half added, a form being
// typed) says so through actions.setDraft. Leaving it then asks first, since
// drawing another screen throws the answers and photos away.
let draftNote = '';
let shownHash = location.hash;
let isGoingBack = false;
const mayLeave = () => !draftNote || confirm(`${draftNote}\n\nLeave this screen without saving it?`);

let scrollBeforeSearch = 0; // how far down the screen was when a search began
let libraryScroll = 0; // how far down the Library was, to return there after looking at a book
let keptScroll = 0; // how far down the screen just opened is to be shown
let replacedName = null; // the way back of a form just saved, which the screen put in its place takes over (leaveForm)
history.scrollRestoration = 'manual'; // the screens are drawn after the address changes, so the app puts each back itself

addEventListener('hashchange', () => {
  if (isGoingBack) { isGoingBack = false; return; }
  if (!mayLeave()) {
    // Stay: put the address back as it was, without drawing anything.
    isGoingBack = true;
    location.hash = shownHash;
    return;
  }
  draftNote = '';
  // A screen reached by a tap, not by Back or Forward, is a new place in the
  // browser's history with nothing kept in it yet: note where it was opened from (leaveForm).
  const isNew = history.state === null;
  if (isNew) history.replaceState({ from: shownHash, fromName: replacedName ?? nameOfShown() }, '');
  replacedName = null;
  shownHash = location.hash;
  if (takeSetupLink()) return;
  if (state.route.name === '' && !state.query) libraryScroll = scrollY;
  state.route = readRoute();
  state.cameFrom = cameFrom();
  // Back to a search shows its results again, and back to any screen the part of it that was read.
  state.query = history.state.query || '';
  search.value = state.query;
  render();
  screen.firstElementChild.classList.add(isNew ? 'is-entering' : 'is-returning');
  keptScroll = !isNew ? history.state.scroll || 0 : state.route.name === '' ? libraryScroll : 0;
  scrollTo(0, keptScroll);
});

// Where a screen was left, noted in its own place in the browser's history just before another is opened.
function keepPlace() {
  history.replaceState({ ...history.state, query: state.query, scroll: scrollY }, '');
}

// The shown screen's name, for the way back to it from the next one.
const SCREEN_NAMES = { '': 'Library', shelves: 'Shelves', shelf: 'Shelf', wishlist: 'Wishlist', settings: 'Settings', value: 'Value' };
function nameOfShown() {
  if (state.query.trim()) return 'Search';
  const { name, id } = state.route;
  const titled = state.records.get(id);
  return ['book', 'set'].includes(name) && titled ? titled.title : SCREEN_NAMES[name] || '';
}
function cameFrom() {
  const { from, fromName } = history.state || {};
  return fromName ? { hash: from || '#/', name: fromName } : null;
}

// The search box is never redrawn while typing; only the results below it
// are. A search takes a few milliseconds, so it runs on every keystroke.
search.addEventListener('input', () => {
  if (!mayLeave()) { search.value = ''; return; }
  draftNote = '';
  // Results start at the top; an emptied box gives the screen back where it was.
  const wasSearching = Boolean(state.query.trim());
  if (!wasSearching) scrollBeforeSearch = scrollY;
  state.query = search.value;
  render();
  scrollTo(0, state.query.trim() ? 0 : scrollBeforeSearch);
});

// Search results stand in place of a screen without changing the address, so
// a tap on a link to that very screen (the book last opened, the Library tab)
// changes nothing by itself: the search is closed and the screen drawn.
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link) return;
  keepPlace();
  const address = link.getAttribute('href');
  const isHere = address === (location.hash || '#/');
  // The way back is a step back, so going back and forth leaves no trail to be undone one by one.
  if (link.matches('.back') && !isHere && history.state.from !== undefined && address === (history.state.from || '#/')) {
    event.preventDefault();
    history.back();
    return;
  }
  // The tab of the screen already shown goes to its top, as phones do.
  if (isHere && !state.query && link.matches('.tab')) scrollTo({ top: 0, behavior: 'smooth' });
  if (!state.query || !isHere) return;
  state.query = '';
  search.value = '';
  render();
  scrollTo(0, 0);
});

// The keyboard's Search key puts the keyboard away: the results are there already.
search.addEventListener('keydown', event => { if (event.key === 'Enter') search.blur(); });

async function start() {
  document.getElementById('brandMark').innerHTML = LOGO_HTML;
  state.route = readRoute();
  state.cameFrom = cameFrom();
  try {
    storage = await openStorage();
    const records = await storage.allRecords();
    for (const record of records) state.records.set(record.id, record);
    state.library = buildLibrary(records, { searchText: false });
    const shared = await storage.meta('settings');
    if (shared) state.settings = withDefaults(shared);
    storage.onSavedElsewhere(takeFromOtherCopy);
    state.backupStatus = await storage.meta('backupStatus');
  } catch (error) {
    state.storageNote = error.message;
    showNote(error.message);
  }
  render();
  // The search text is built just after the first screen appears; a search
  // typed before then still works, only a little more slowly.
  setTimeout(() => { state.library = withSearchText(state.library); }, 0);
  // Once the screen is up, fold many separate changes into the snapshot,
  // so the next start stays fast (edges/storage.js).
  if (storage) setTimeout(async () => {
    try {
      if ((await storage.changedCount()) > 200) await storage.compact();
    } catch (error) {
      state.storageNote = error.message;
    }
  }, 3000);
  askForPersistentStorage().then(kept => {
    state.storageNote = kept ? 'This device keeps the catalog even when space runs low.' : 'The browser may clear the catalog if space runs low; it is downloaded again from GitHub if so.';
  });
  registerServiceWorker();
  showUnsent();
  // The other screens, read once the first has settled, so each opens at once when it is tapped.
  setTimeout(() => { for (const draw of Object.values(ROUTES)) if (draw.preload) draw.preload().catch(() => {}); }, 2500); // without a connection they are read when opened, which says so
  if (!takeSetupLink()) syncNow();
  remindAboutArchive();
}

// The app open twice on one device (two tabs on the laptop): what the other copy saved is taken over at
// once. Each keeps the whole catalog in memory, so without this one would save its older version over it.
function takeFromOtherCopy(records) {
  for (const record of records) state.records.set(record.id, record);
  state.library = withSearchText(buildLibrary([...state.records.values()]));
  showUnsent();
  if (!['add', 'new', 'edit'].includes(state.route.name)) renderInPlace();
}

// The yearly reminder to save a full archive (PLAN.md, "Backups"), at most
// once a week until it is done. Its code loads only when there is a status.
async function remindAboutArchive() {
  const shown = storage && await storage.meta('archiveReminderShown');
  if (!state.backupStatus || (shown && Date.parse(actions.today()) - Date.parse(shown) < 7 * 86400000)) return;
  const { archiveReminder } = await import('./core/backup-status.js');
  const text = archiveReminder(state.backupStatus, actions.today());
  if (!text) return;
  showNote(text, 'Got it', () => { note.hidden = true; });
  storage.saveMeta('archiveReminderShown', actions.today());
}

// The service worker keeps the app working offline and fetches new versions
// in the background. Feature check: older browsers simply run online only.
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // While developing on this computer, cached files would hide each edit;
  // add ?sw to the address to test offline use locally.
  if (/(^|\.)localhost$|^127\.0\.0\.1$/.test(location.hostname) && !location.search.includes('sw')) return;
  // Tell the person once the app is stored on this device, so they know it
  // will open with no connection.
  navigator.serviceWorker.ready.then(() => {
    state.offlineReady = true;
    if (!state.device.offlineNoticeShown) {
      showNote('Ready to use offline');
      state.device = { ...state.device, offlineNoticeShown: true };
      saveDeviceSettings(state.device);
    }
  });
  navigator.serviceWorker.register('sw.js').then(registration => {
    // Reloading empties a half-filled form, so it asks first, and is offered again after a "no".
    const offer = worker => showNote('New version', 'Reload', () => {
      if (mayLeave()) worker.postMessage('activate');
      else offer(worker);
    });
    if (registration.waiting && navigator.serviceWorker.controller) offer(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
      });
    });
  }).catch(error => {
    state.storageNote = `Offline use is not available in this browser (${error.message}).`;
  });
  // The first visit has the newest files already: only a new version taking over an old one reloads the page.
  const hadVersion = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadVersion && !reloading) { reloading = true; location.reload(); }
  });
}

start();
