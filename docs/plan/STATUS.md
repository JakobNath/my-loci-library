# Status

Where the project stands and what comes next, on one screen. Read it first in every working session and keep it current. `PLAN.md` is the design; this file only says where things are. The history up to 16 November 2026 (every release, finished tasks, older decisions to look over) is in `archive/STATUS_to_2026-11-16.md`; since then, in git history and `docs/decisions/`.

Last brought up to date on 24 December 2026 (after 1.34.0).

## Where things stand

- App **1.34.1**, data format 8. Tests: 520 with `node --test` at the root, the laptop tools' included (all pass but 2 to-do tests for the shelf planner's known faults), 420 on the self-test page.
- 24 December, evening: the five lost photos (*A Treatise of Human Nature*, *John Stuart Mill*) reached GitHub, and Jakob saved the 19 corrections of the catalog.
- 1.34.1: the Pictures buttons on the book page have their outlines again (his wife missed them).
- 1.34.0 (24 December): sharp covers in the Library, authors renamed and merged in Settings, and a calmer look (decisions of 24 December in `photos-and-scanning.md` and `screens.md`).
- 1.33.0 (24 December): the second round of the bug hunt (a late answer drew over another screen, a sync threw the Library back to its top, two open copies overwrote each other, a book added to a shelf could stand before others), and how the app feels: the way back by name and place, movement, Save in reach, Undo, Cancel on a lookup.
- 1.32.0 (24 December) is the bug hunt: about ninety errors six testers found in 1.31.0, all fixed but the four under "Known and not fixed" below. The worst: photos saved at the same moment were not all sent; a form left open while a sync ran undid the other phone's change; a list of works could lose dates or whole works when edited; an old edition found by its title was filled in as another book; BC dates from Wikidata were a year late (decisions of 24 December in `sync.md`, `photos-and-scanning.md`, `screens.md` and `book-data.md`).
- 1.31.0 (23 December) is the last of the four: an anthology saved with blank contents is remembered (`contentsToCome`, data format 8) and listed under "Needs details" until its works are typed in; Edit book keeps its Authors box meanwhile, and works listed without an author take the book's one author (decisions of 23 December at the end of `docs/decisions/data-format.md` and `screens.md`). A record becomes format 8 when it is next saved; an app older than 1.31.0 that meets one asks to be refreshed.
- 1.30.0 (23 December) is the third of the four: "Enter a book by hand" takes the same steps as a scanned book; the kind-of-work buttons are gone, and the date rule is one line with "Unusual case?" beside it and a note when a date is later than the author's death; and works with no author are pointed out, with "One author for every work without one" (three decisions of 23 December at the end of `docs/decisions/screens.md`, one in `book-data.md`).
- 1.29.0 (23 December) is the second of the four: a tag, category or place can be deleted; a shelf can be renamed, moved or deleted from its own page, its case and shelf together; and what was paid stands beside what a book is worth, on the Value page and the book page (two decisions of 23 December at the end of `docs/decisions/screens.md`).
- 1.28.0 (23 December) is the first of four releases for twelve problems Jakob and his wife found in daily use: BC dates with an era on both ends, dates after a plain hyphen in a contents box, saving an anthology before its contents are typed, height and first-edition help in Edit book, web searches under every date box, and names offered as buttons instead of the iPhone's list (decisions of 23 December in `docs/decisions/screens.md` and `book-data.md`).
- 1.27.4 (23 December): Wikidata lookups find books again by authors whose English label Wikidata has dropped (Jane Austen, Luther), works by the other titles they go by (Frankenstein, Capital, Moby Dick), and no longer mark a date known only to a century or decade as posthumous too readily (decision "Wikidata's labels for every language, other titles, and rough dates", `docs/decisions/book-data.md`).
- 23 December: nothing was built between 17 November and 1.27.4; the app was in use. The backup of 22 December was interrupted (cause unknown) and the last good one was from 19 December; run by hand on 23 December, it finished, and again that evening just before 1.31.0; the catalog's records on the laptop, on GitHub and in the Drive copy match.
- 23 December: Wikidata's new address is open but far too slow for the app's query, so Loci stays on the old one ("Next tasks", 2).
- 23 December: the old tools folder was deleted from the laptop; the old repository stays on GitHub, archived.
- 17 November, after 1.27.3: the laptop tools moved into this repository's `tools/` folder, with their history, and use the app's own `core/` and `sets/`; `update-core` and the copies are gone (decision "The tools moved into the app's repository", `docs/decisions/laptop-tools.md`). No release: nothing the phones load changed.
- 1.27.3 (17 November): Wikidata's original title is the one in the work's own language. A work with titles in many languages (Frankenstein, the City of God, Werther) had been offered whichever came last, such as "Frankenşteyn" (decision "Wikidata's original title in the work's own language", `docs/decisions/book-data.md`). Answers are also smaller and quicker.
- The feature freeze was lifted on 17 November 2026 (`PROJECT.md`). The daily backup now runs on battery too.
- 17 November, before 1.27.3: docs brought up to date, a few tests added, Wikidata's new address tried (still closed), the live lookup check re-run (1.27.2's fixes hold), and the Marx-Engels Reader's six works given Marx and Engels as two authors in the catalog. Details in the workspace's `handoffs/2026-11-17-overnight.md`.
- 1.27.2 (16 November) settled the lookup problems left from 14 November: Bromiley no longer an author of Kittel's dictionary; "Michel de Montaigne", not "Montaigne, Michel de"; an author's name already in the library is reused (so "Virgil" or "Fyodor Dostoevsky", once corrected, holds for later books); "The Aeneid" from HathiTrust where Open Library says "Aenid"; Wikidata finds works by the author's ID (Dostoevsky, Virgil) and "On the Bondage of the Will"; its date follows the working-date rule (Pride and Prejudice 1813, not c. 1800). Melville on the Oxford Ovid stays a "Fix details" case.
- **Alpha**: the app is being tried on real books, and books may be entered again. Jakob expected alpha to end near the end of November 2026 and has not yet named the day; from then on the catalog is real and a format change is serious.
- Every build phase is done except the shelf view review (13.0), which needs real books on a shelf. Phase 15's known-set lists and step 11 are on hold.
- All devices sync with the real catalog (`my-loci-library-data`); the daily backup runs at 12:30, from `tools/loci-backup/` in this repository.
- The "End of alpha" list is done: 1.26.2 (sync and copies), 1.27.0 (lists merged item by item), 1.27.1 (library-record names and titles), and the housekeeping of 16 November (phone checks cut to ten, rules in `CODE_STYLE.md`, this file shortened).

## Waiting on Jakob

- [ ] **After 1.34.1**: on both phones, open the app and tap "New version · Reload"; Settings › Advanced then says 1.34.1. Then use the app for a while and note what is wrong or unclear.
- [ ] **After 1.31.0**: Then open any anthology saved with blank contents since 1.28.0, tap Edit, tick "This book holds several works" and Save: the tick was not remembered until now.
- [ ] **After 1.30.0**: give the 86 works with no author theirs, once per book: open the book, "Edit the works" under its contents, type the name in "One author for every work without one", Save. The books: *Candide* (6 works), *The Plague…* (5), *Sanditon* (27), *The Divine Comedy* (3), *Agnes Grey & The Tenant* (2), and two volumes of Leo Tolstoy (26 and 17). While in *Sanditon*, its pieces dated 1922, 1925 and 1933 carry their first printing; Jane Austen died in 1817, so the date wanted is when each was written.
- [ ] **After 1.29.0**: the two living rooms are one since 23 December; one shelf (8 books) still has its case and shelf swapped. Library › Shelves › "Apartment › Living room › Top › R-Couch" › "Rename or move this shelf": Room "Living room", Case "R-Couch", Shelf "Top", Save.
- [ ] **After 1.28.0**: his wife tries typing a new name in "Case" on her iPhone; only her phone can show whether that is cured.
- [ ] **Montaigne's *Complete Works***: it lists one work called "."; type in its contents with the book in hand.
- [ ] **The checking hour**: the workspace's `handoffs/CHECKING_HOUR.md` (the three known-set lists, the admin page). Send the answers by number in a new chat; that session corrects the lists, adds their `checked:` lines and releases the Greek tragedies list.
- [ ] **Phone checks**: the ten in `DEVICE_CHECKS.md`, when convenient.
- [ ] **The first real Zotero run**: `loci-zotero.cmd` with no `--collection`. It links books already in Zotero, filling only their empty fields.
- [ ] **Shelve and scan**, one bookcase at a time. When a bookcase is ready, "Planning the shelves" on the admin page; record the arrangement only once the books are moved. With a few dozen books shelved: the shelf view review (13.0).
- [ ] **On hold** (13 November): the full Logos import (`--full`), and new known-set lists (Loeb first).
- **Deferred questions**, to explain at length with pros and cons when they come up: anonymous pieces in Zotero (Chicago puts the editor first); Google Books' branding terms (options: leave as is, recommended; use Google only as a last fallback and name it on the book; drop it).

## Known and not fixed

Small, from the bug hunt of 24 December 2026; fix one when it gets in the way.

- A date taken off a line in the contents box stays on the work; it can be cleared under "Edit the works".
- A category given while adding, for a work already held, is dropped.
- A publisher and place swapped in Open Library's own record are taken as they are.
- A title in sentence case that holds a capital keeps its small letters ("The Gospel according to John").

## Next tasks for a working session

1. **Whatever the testing turns up**: fix what Jakob and his wife report, a few problems per release, and re-run the live lookup check after any change to lookups (the workspace's `handoffs/research/lookup-replay/` replays 40 real ones). The handoff's own list of lookup problems is done (1.27.2).
2. **January 2027**: time Wikidata's new query address again, and make the query quicker there if it is still slow (`SOURCES.md`). The old address may slow from February 2027 and is to close around the end of June 2027.
3. **The admin page rebuild**, when Jakob wants it. It takes in the shelf planner's two faults (it records a newly worked-out plan, not the printed one; its place field needs a "›" that cannot be typed) and a progress display (the workspace's `handoffs/2026-11-13-audit.md`).
