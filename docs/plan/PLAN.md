# My Loci Library — Master Plan

Nov 8, 2026, revised Nov 9, 2026 · Jakob Nath

## Purpose and principles

My Loci Library is a lightweight, open-source catalog of our physical books and Logos library. It is built to outlast any app, company, or device for 40+ years. Created by Jakob Nath.

**What it must do (the ten goals)**

1. Manual entry for odd books (out of print, rare, custom-made).
2. An estimated value per book, totaled for raising personal-property insurance.
3. Phone search while in used bookstores, so we see what we already own.
4. Zotero integration for citing in papers.
5. Cover images, compressed but still sharp and beautiful.
6. Notes on each book: why we own it, why this edition or translator, gifts, and so on.
7. Fast entry by barcode scan.
8. Flexible location (place, room, case, shelf) and many ways to sort, including by original date.
9. An original publication date on every work, handled with scholarly care.
10. Sustainability: nothing depends on one company, and the data stays readable if everything else breaks.

**Guiding principles**

- **The data outlives the app.** The catalog is plain text files we own, documented in `DATA_FORMAT.md`. The app is disposable and can be rebuilt from the spec.
- **Lightweight above all.** Plain HTML, CSS and JavaScript with no frameworks, no build step and no npm packages. Any third-party code is copied into the repo, never loaded from the internet.
- **Offline first.** Every device keeps a full copy. If sync or lookups stop working, search, adding, and exporting still work.
- **External services are optional.** Open Library, Google Books, HathiTrust and Wikidata only speed up entry and fill details; the Library of Congress is asked only by the laptop. Manual entry always works, and the catalog never depends on any of them staying open (`SOURCES.md`).
- **Exports are the guarantee.** CSV, JSON, CSL-JSON, BibTeX, and a self-contained HTML catalog are always available.
- **Extras live outside the app.** Logos import, Zotero sync, price estimating, and anything AI-related are separate laptop tools or done by hand. They never add weight to the main app.
- **The phone app stays small and fast.** It reads, searches, adds and edits. Anything heavy (bulk cover processing, re-cropping from masters, the HTML catalog, building `catalog.json`) happens on the laptop, in a tool or in a separate laptop page the phone never loads. Speed is a main design goal: no lag, and search that feels instant.
- **Human-made feel.** Documentation is plain text written for people. No assistant or code-writing tool is credited anywhere, including commit messages, and credit goes only to Jakob Nath.
- **Open source from day one,** under the MIT license, so colleagues can use it.

## Architecture

Two GitHub repositories keep code and data separate: the app with its laptop tools, and the catalog. The private data repository is the shared "folder" that every device syncs through. (Until 17 November 2026 the tools had a third repository of their own, `my-loci-library-tools`, with a copy of the app's `core/`; they were moved into the app's repository so they always use the app's own core.)

| Repository | Visibility | Holds |
| --- | --- | --- |
| `my-loci-library` | Public, MIT | The app: static HTML/CSS/JS served free on GitHub Pages, plus the laptop pages (`laptop/`), the laptop tools (`tools/`, one folder each), docs, self-tests, `CLAUDE.md` and `CODE_STYLE.md` |
| `my-loci-library-data` | Private | The catalog: one text file per record, covers, a generated combined file for fast loading |

**Devices**

- Phones (Android and iPhone): the app is added to the home screen from the browser, with no app store.
- Laptops: Windows now, and it must also run on Linux. The app runs in any modern browser, and the tools run on Node.

**Sync**

- Each device keeps a full offline copy of the catalog and the grid thumbnails of physical books. Logos thumbnails are cached once seen, which keeps a phone's first download small.
- When online, the app reads and writes the private data repo through GitHub. Saving a batch (say, 30 books) makes one commit, not hundreds.
- Devices load the combined catalog file plus any records newer than it, so startup stays fast as the library grows. Only the laptop builds the combined file (daily, through `loci-backup`, or on demand). Phones write single records and never rebuild it.
- Access is one key on Jakob's GitHub account, shared by our devices (laptop, Jakob's phone, wife's phone) and made without an expiry date, so setup is done once. The first device is set up by hand; each other device opens a setup link sent from one already connected (Settings › Advanced › Sync). The key is never put in a repository or in the app's code. Losing a phone means making a new key and sending the setup link again. (Changed on 10 November 2026 from one key per device, at Jakob's request: only the two of us use the app, and setup had to be far easier.)
- If a key stops working, the app shows a plain message and the steps to make a new one. It never fails silently.
- Conflicts: if both of us edit the same record offline, the newest edit wins per field; lists such as pictures, tags, contents and value history keep both sides' additions and removals (16 November 2026, `docs/decisions/sync.md`). Git history keeps every older version.
- First launch on a new device: open the setup link, or (on the first device) one short setup screen to paste the key and choose the data repo; then the first download with a progress bar. Nothing more.
- Colleagues use the same hosted app with their own private data repo and key. Each release is clearly labeled.

**Backups**

- **Continuous:** every save is a commit to the private GitHub repo, so the full history is off-site within seconds.
- **Daily:** a small laptop tool (`loci-backup`, scheduled with Windows Task Scheduler, or cron on Linux) pulls the latest data and mirrors it into a "My Loci Library backup" folder in Google Drive, copying only changed files.
- **Monthly:** the same tool saves a dated snapshot of the exports (CSV, JSON, BibTeX, HTML catalog), which are small.
- **Yearly:** the app reminds us to save a full dated archive, including covers, to an external drive.
- The laptop's own copy of the data repo is one more complete backup.
- The HTML catalog embeds only thumbnails, keeping it roughly 15–60 MB. It is built on the laptop by `loci-backup`, not in the app.

**Language decisions**

- App: plain JavaScript, HTML and CSS.
- Tools: JavaScript on Node using only built-in modules, with zero npm packages.
- Shared logic is written once in a small core module of plain JavaScript that runs unchanged in browsers and in Node, imported by both the app and the tools (the tools repo keeps a copy, refreshed by a small script, and a test fails if the two copies differ): the data format, validation, the date parser, and the Zotero field mapping.

## Data model

Records come in three linked layers: a **work** (the *Confessions*), its **editions** (a particular translation or printing, which can contain several works), and **copies** (the physical or digital item we hold). Each record is its own small text file with a permanent ID, so edits from two people rarely collide.

**Work** (shared by every edition that contains it)

- Title, subtitle, and authors (as author records, see below).
- Original language and original title (e.g., Latin, *Confessiones*), so search finds it under either title.
- Original date: see the dates section.
- Main category and topic tags.
- From format version 3 (11 November 2026): its Wikidata ID, when one is known, and other titles and standard abbreviations ("Ethica Nicomachea", "Eth. Nic."), all searched.

**Edition**

- Title and subtitle as printed (can differ from the work's).
- Contributors with roles: translator, editor, introduction, and others. Authors come from the work or works the edition contains. From format version 7 (15 November 2026), "Various translators" for a book translated by many with no one named for the whole, and for each work in the contents which text of it the book prints, when the work was revised.
- Publisher, place, edition publication year, and pages as printed (filled from lookups when available). Several publishers (a Loeb's Harvard and Heinemann) are kept in order in the one field. From format version 6 (14 November 2026), also the year the edition was first printed, as its copyright page says ("First published 1912"), typed while adding and never taken from a lookup. Pages are kept exactly as printed ("xxviii, 311", or "89–132" for a journal issue), and the app works out the real count from them (339, 44).
- Size: height and thickness in millimeters, both optional, each marked with where it came from: *measured* (a person), *catalog* (a library record) or *photo* (thickness worked out from a spine photo and the height). See "Book sizes" below.
- Series and series number (Loeb Classical Library 36), and set title plus volume label (*Church Dogmatics* I/1). Both optional. From format version 4 (12 November 2026), a set may have its own record, which its volumes point to: its short form for citing (LW or AE for Luther's Works), general editors, how many volumes it has, what the whole set cost and is worth (with a value history), and notes. A set bought whole is often worth more than its volumes one by one, and a set gathered over years is valued volume by volume, so the set record has a switch, "Count one value for the whole set" (see "Value view").
- ISBN, any other ISBNs printed in the book (format version 6: a British ISBN beside the American; a scan of either finds the book), and a languages list ("Greek, English" marks a diglot; three languages, a triglot).
- Contents: one work, or several for an anthology (see below).
- Format: physical or Logos digital. A digital edition carries its Logos resource ID.
- A "cite" toggle that sends a Logos edition to Zotero. Physical editions are always sent.

**Copy** (one per item we hold)

- Binding, chosen only from three lists kept in Settings (Jakob's choice, 12 November 2026, format version 4): the binding (hardcover, paperback, mass-market paperback, library binding), the material (cloth, leather, bonded leather), and extras (dust jacket, slipcase), any of which may be left empty. Nothing is typed; a new choice is added to its list in Settings. Physical only.
- Location path: Place › Room › Case › Shelf. Only the parts we know are filled. Physical only.
- Shelf order (optional): where the copy stands along its shelf, kept as a short sort key so that placing one book never renumbers the others. Batch add fills it automatically when a shelf is scanned left to right. Without it, a shelf is shown in the library's sort order.
- A "writing or markings when acquired" checkbox.
- Added to catalog: set automatically. Acquired: optional, and accepts partial answers ("2019", "before 2015", blank).
- Purchase price (optional).
- Estimated value, which stamps its own date. Value history is kept, but several changes within one day or session count as one. History can be deleted easily.
- **One free notes box** for anything: why we own it, why this edition or translator, gifts, condition.
- Status: owned or no longer owned (given away, sold, lost, or gone from Logos).

**Anthologies** (fully featured; many of our books are collections)

- An edition's contents is an ordered list. Each entry links to a work and can add how much of it is included (complete, selections, or a free-text range such as "Books I–IV"), a translator for that piece when it differs from the edition's, and pages.
- Every contained work is a full work with its own authors, original title, and original date. Searching "Phaedo" finds Loeb Plato I, shown as "*Phaedo* — in *Plato I* (Loeb 36)".
- Adding contents is fast: paste a table of contents, one work per line ("Plato — Euthyphro — c. 399 BC"; a plain hyphen also starts a date, "The Bacchanals - 405 BC"), and the app turns it into entries, creating new works as needed. New works without dates appear in the "needs original date" filter.
- An anthology may be saved before its contents are typed. The book remembers that it holds several works (format version 8, 23 December 2026) and waits under "Needs details" until two are listed or a person says it is one work. Until then it keeps its authors, language, category and tags, which its works take when they are listed, and it is not asked for an original date.
- The edition's author line is the shared author when there is one (Plato). Otherwise it shows the editors, with each piece's author on the contents list.
- The dates section explains how an anthology's date range is computed.
- Each volume of a multi-volume set (Ante-Nicene Fathers 1–10) is its own edition, grouped by set title and volume label. A Bible is an anthology too, listing its 66 books (plus the Apocrypha when included), entered by pasting a book list kept with the documentation.

*Decided with Jakob on 11 November 2026, after testing the sources against his own sets (Great Books, Loeb, Library of America, Everyman, Luther's Works):*

- **Works, not chapters.** Every dialogue, play, treatise, story, poem, sermon and hymn in a book can be found, but chapters and excursuses are not recorded. Major works (dialogues, plays, treatises, stories, novels) are full works. Short pieces (poems, hymns, sermons, letters) are kept as a light list inside their book (title, author, date, pages, original title), so a Library of America volume with 120 pieces does not make 120 works to date and categorize; one tap makes a piece a full work when it is to be linked to other editions. (Format version 3.)
- **One work over several volumes.** When the author meant the volumes as one work (Schaff's *History of the Christian Church*, TDNT, Gerhard's *Loci theologici*, a commentary in two volumes), each volume is its own edition in a set, its own title is the edition's title, and its contents is the one work with the part as its extent ("vol. 3", "Loci 9–10"). The work's original date is a range over its parts (Schaff 1858–1910). This follows Chicago ("*volume title*, vol. 3 of *set*") and library cataloguing. When each volume is a separate work (the Concordia Commentary on Romans and on Isaiah) or a collection (Luther's Works), each volume holds its own works and the set only groups them.
- **The same work in different books** is linked automatically only when a Wikidata ID or a checked known-set list proves it. Otherwise the app asks, with one tap ("Possibly the same as *Phaedo* in Loeb Plato I?"). Nothing is joined on a guess.
- **Known sets.** For large sets whose contents no catalog lists (Library of America, Everyman's Library, Luther's Works) and for those it does (Great Books, Loeb), the app keeps checked contents lists, one plain text file per set, beside the Bible book list. Each names every volume of its set, and its works with author, original title and language, original date and pages when a source gives them. Adding a volume of a known set, by scanning it or by choosing the set and typing its volume numbers, fills its contents. A list is built once by research, every line checked against two sources, and a person checks the disagreements and a sample before it is used. When a new list is published, the laptop fills the matching books nobody has edited and reports what it did; a book whose contents a person already gave is offered the list with one tap. The lists are public, like the app, since titles and dates are facts.
- **Contents no source knows.** Adding offers "Photograph the contents page" for a likely collection with no listed contents. The photos are kept with the book (images of kind `contents`, one per page), and the book waits under the Library's "Needs details" filter ("Still missing: contents") until its works are typed or pasted in Edit book, beside the photos. A phone can copy the printed text itself (Live Text on an iPhone, Google Lens on Android), and the box tidies what is pasted. (Changed on 14 November 2026: this was a separate laptop page, which could not sync and showed nothing.)
- **Contents found later.** When the laptop's nightly check finds contents for a book entered as one work, the book's page offers them: "Contents found: 5 works. Review."
- **Pages for each work** are kept when a source lists them, for citing a single piece.

**Authors**

One author record holds every name form (Augustine, Augustine of Hippo, Aurelius Augustinus), so searching any of them finds all his books. One form is marked preferred and sent to Zotero.

**Categories, tags and lists we build ourselves**

- A category is one broad grouping per work (e.g., Patristics). Tags are free topic labels (e.g., Christology, Stoicism). Both live on the work, so every edition and anthology containing it shares them.
- Locations are never tags. They have their own fields on each copy.
- Categories, tags, series, places, rooms, cases and shelves are created in the app as we type, with autocomplete afterward. They can be renamed or merged later, and a category, tag or place can be deleted, which never deletes a book. Nothing is created in advance. Bindings, materials and extras are the exception (12 November 2026): they are chosen from lists kept in Settings, so every copy uses the same words.

**Wishlist**

A wishlist item is a small standalone record, not linked to any existing work. It holds the title, author, edition details (translator, publisher), ISBN if known, an optional cover, and one free note for why we want it, prices, or where we saw it. A new item starts from a find box: type a title (results appear as you type, with small covers), an ISBN, or paste a link to the printed book on Amazon. The app reads the ISBN from the link's address and never contacts Amazon; the details and cover come from Open Library, then Google Books. A title search fills only the title, authors and cover, since it finds the work rather than one edition. One tap of "I bought it" opens the entry form, on one page, prefilled with these details and keeps the note and the cover. The item then leaves the wishlist. The wishlist is shared between us.

**Status, deleting and duplicates**

- **No longer owned:** the record stays, so its notes survive. It shows a clear "No longer in library" banner, a faded cover, and a badge in results. It is left out of counts, shelf lists, and value totals.
- **Deleting** moves a record to a trash we can restore from. Git history keeps everything regardless.
- **During entry only,** scanning an ISBN already in the catalog warns: "You already have this edition (Office › Case 2). Add another copy?"

**IDs and format versions**

- Every record gets a random permanent ID that is never changed or reused. Each book also has its own address in the app, which Zotero items link to.
- Every record carries a format version. An older copy of the app that meets newer data asks to be refreshed instead of changing anything.
- New fields can be added later without breaking older records. Lending, read/unread, and whose book it is are not in version 1. Version 2 adds each edition's catalogue numbers and subject headings (see "Book data"). Version 3 (11 November 2026) adds a work's Wikidata ID and other titles, an edition's Open Library and HathiTrust IDs, short pieces inside a book, a "cite" mark on a work inside a book, and contents found by the laptop waiting to be confirmed. Versions 4 to 8 followed during alpha; `DATA_FORMAT.md`, "Format versions", lists every change. Outside identifiers stay fixed, named fields, the same in every file, rather than a free list.

## Original dates

Original dates live on the work, are typed naturally, and are never auto-filled. Online sources usually give the date of a translation or edition, not when the work was written, so auto-filling would quietly add wrong dates.

*Changed with Jakob on 11 November 2026:* a date is still always a person's choice, but the person can make it with one tap. Wikidata knows when most famous works were written or first published (tested: *Phaedo* c. 360 BC, *The Death of Ivan Ilyich* 1882–86, "The Raven" 1845, the Ninety-five Theses 1517). When adding a collection, the works' dates found there are shown filled in, marked "from Wikidata", and one tap ("Use these dates") accepts them all; each can be changed first. A date in a checked known-set list counts as set by a person, since a person checked the list. A disputed work (the *Didache*) keeps the datings a person gave it, and an existing dating is never replaced.

**Which date is the working date** (decided with Jakob on 13 November 2026)

A work can be dated several ways: when it was written, first performed, first published, or revised. One rule picks the working date, the one shown, sorted by and cited, so every book in the catalog is dated the same way. It follows how scholars date works in print, and agrees with library cataloging (the "date of work" is the earliest date tied to the work) and with Wikidata, which keeps written, published and performed dates apart.

| The work | Working date | Examples |
| --- | --- | --- |
| Printed in the author's lifetime | First publication | *Frankenstein* 1818; *Pride and Prejudice* 1813 |
| Published in parts over several years | The range of its first edition | Grimm's tales 1812–15 |
| Revised by the author afterwards | The first edition; the final edition is kept beside it ("Revised later?") | Calvin, *Institutes* 1536 (rev. 1559) |
| Written before printing, or first printed after the author died | When it was written | Augustine, *Confessions* c. 397–400; Pascal, *Pensées* 1657–62 |
| A letter | The date on it | |
| A speech, sermon or lecture | When it was delivered | |
| A play | First performance where known, otherwise when written | Sophocles, *Oedipus the King* c. 429 BC |
| A poem | As any other work: first publication, or when written | Poe, "The Raven" 1845 |

*Extended with Jakob on 15 November 2026* (testing day, batch 6): works published in parts, revised works, letters, speeches and poems. A revised work is dated by its first edition, as library cataloging dates a work by the earliest date tied to it and as scholars write it ("1812–15; rev. 1857"); sorting uses the first date. The final edition has its own box, "Revised later?", under every date box (data format 7, 15 November 2026), which also asks which text of the work the book prints ("The first text", "The final text", or as typed).

A revised text, such as *Frankenstein*'s of 1831, goes in "Revised later?". Any other date worth keeping goes in as a further dating with its type and a short note: *Pride and Prejudice*'s first draft, "1796–97, written as First Impressions". Above every date box this rule stands as one short line ("When it first came out. If it was never printed in the author's lifetime, when it was written."), with "Unusual case?" opening the cases it leaves open as a short list, each with the date to use and an example, so whoever is adding the book does not have to remember them. (Changed on 23 December 2026: six optional buttons naming the kind of work stood here from 15 November, looked like a question about the book, and were hardly used. A type they saved on a date is kept.) While adding, when a lookup knows that the author died before the date typed, a line under the box says so ("Jane Austen died in 1817, so 1925 is a later printing. When was it written?"); it never stops the date being saved. The date of a translation is not the work's date: it belongs to the edition ("Edition dates are separate", below).

**Search the web** (Jakob, 13 November 2026)

Most dates are found by a web search, whose summary at the top usually answers a plain question well. So beside every original-date box (adding, editing, "Works in this book") the app shows a "Search the web" link that opens the browser on a search already worded as a question, so nothing needs editing:

- A work: *What is the original date of Pride and Prejudice by Jane Austen? Give one date: the year it was first published if that was in the author's lifetime, otherwise when it was written. For a letter give its date, for a speech or sermon when it was delivered, for a play its first performance. If the author later revised it, also give the year of the final edition.*
- A work with no author is named as "the Didache".
- Each work's card while adding a collection has one link, "Search the web: author, language, title and date", which does not assume the author: *'The Condition of the Working Class in England', printed in The Marx-Engels Reader (works by Karl Marx and Friedrich Engels): who wrote it, in what language, under what original title, and what is its original date? Give one date: …*
- Above a collection's cards, "All written about the same time?" asks *When did Plutarch write the works in Plutarch's Lives?*, and the date typed, or the author's lifetime with one tap, fills every work still without a date.

The question carries the rule above (changed on 15 November 2026: it used to ask "written and first published?", and the summary answered with several dates), so the answer is the one date the catalog wants. The link is a plain web address (`https://www.google.com/search?q=` followed by the question), so the browser does the search, not the app: it is not one of the app's outside calls, sends nothing about the catalog, and if that search address ever changes, it is one line to change.

**Typing a date**

The date field accepts what a scholar writes, and the app shows a preview of how it read the entry before saving:

| You type | Stored as (earliest – latest) | Certainty |
| --- | --- | --- |
| 1689 | 1689 – 1689 | Exact |
| c. 397 | 397 – 397 | Circa |
| 397–400 | 397 – 400 | Range |
| 1530–59 | 1530 – 1559 | Range |
| 4th c. BC | −400 – −301 | Century |
| early 2nd c. | 101 – 133 | Century |
| after 1517 | 1517 – (open) | Open-ended |

The parser also handles forms such as "4th–5th c.", "mid-3rd c.", "397/398", "c. 1200 BC" and "fl. 1150". Centuries follow the historical convention: the 2nd century is 101–200, there is no year 0, and 1 BC is stored as −1. "Early", "mid" and "late" mean thirds of a century.

**What is stored**

- Display text: exactly what we typed.
- Earliest and latest year, with BC years stored as negative numbers.
- Certainty: exact, circa, range, century, open-ended, or disputed.
- Sort year: defaults to the earliest year. We can override it with a year of our choosing when we hold an opinion on the dating.
- An optional date type (composed, first published, delivered, first performed). It is hidden unless opened, because it is rarely needed.

**Disputed works**

A work can carry several datings, each with its own range and a free-text note on who holds it (for the Didache: "c. 50–70, early dating" and "c. 100–120, majority view"). One dating is marked as our working date, and sorting uses it. The extra datings are tucked behind a small "add another dating" link so the form stays simple.

**Edition dates are separate**

An edition records only its own publication year, shown beside the work's original date. *Changed with Jakob on 14 November 2026:* the year a reprinted translation first appeared is no longer kept; it was too much effort for very little return (data format 5).

**Anthology dates**

- An anthology's date is computed from its contents: a range from the earliest to the latest working date of the works it contains, shown as, for example, "2nd–4th c. AD (12 works)".
- It sorts by its earliest date unless we override it with a year of our choosing.
- The range updates itself when contents or their dates change.
- The book page lists each contained work with its own date and flags any still missing one.
- Shelf lists show an anthology once, at its earliest date. A setting lists it under each contained work instead.

**Display and prompts**

- AD/BC by default, with a setting to switch to CE/BCE.
- A "needs original date" filter lists every work still missing one.
- The batch-add screen prompts for the original date when a scanned book's work has none. It can be skipped.

## Covers and images

Every cover is a JPEG in two sizes, made by one shared piece of code. JPEG was chosen because every phone can create it and it is the format most likely to open in 40 years. Safari can display WebP but cannot create it from a web page.

| Size | Approx. dimensions | Approx. file size | Where it lives |
| --- | --- | --- | --- |
| Grid thumbnail | 600 px tall (200 px until 24 December 2026) | about 45 KB | Cached offline on every device for instant scrolling |
| Detail image | 1,000 px tall (spines 1,600 px), lightly sharpened | about 100–150 KB (spines about 60 KB) | Loaded when a book is opened; cached once seen |

- A tiny blurred placeholder shows while images load.
- **Masters:** photos taken from the app are not saved to the phone's photo library, so a straightened master (1,600 px on the long side, high-quality JPEG) is kept in the data repo. Phones never download masters. The laptop page uses them to re-make covers later.
- **Found covers are imported automatically.** After a scan, a cover from Open Library is downloaded and saved with no question (Google Books covers cannot be read by a web page, so since 14 November 2026 a book without an Open Library cover asks for a photo). A cover under 400 px tall counts as not found. The review card shows it, with "Wrong cover? Take a photo".
- **Cover inbox:** laptop tools save downloaded covers (for example, from the Logos importer) into an inbox folder. A separate laptop page (`laptop/covers.html`, opened in a desktop browser, never loaded by phones) compresses them with the same code used for phone photos. Node cannot decode images without packages, which is why this is a browser page and not a Node tool. One image pipeline, no extra dependencies.
- **Generated tiles:** when no cover can be found, the tools create a clean, citation-style tile showing the title, subtitle and author, at the same size as other covers.
- Sizes and quality settings live in one clearly labeled settings block, so they are easy to tune later. Sharpness and beauty take priority over file size.
- Expected size: about 50–70 MB per 1,000 books with both sizes.

**Taking photos**

Most books need no photo: the online cover is used. Photos are for books with no findable cover (old, rare, custom), for a wrong online cover, and for spines, which are almost never online. Any book can always be given its own cover photo instead.

**Spines** are optional: any book can have a spine photo, and none is ever asked for. A spine shows on the book's page beside the cover and in the shelf view. Images are stored as a list, each marked with its kind (cover, spine), so another kind (a title page, say) can be added later without changing the format. When a cover is saved, its main color is worked out once and stored with it, for the drawn spine's edge.

- Photos come from the phone's own camera, opened from the app, or from the photo library. This gives full resolution and needs no camera permission. The app's live camera is used only for barcode scanning.
- No particular background is needed, and the book can be held in the hand.
- The editor opens at once with the outline already placed: four corners for a cover; two edge lines and two end bars for a spine. A handle stays exactly where it is let go (nothing snaps or moves by itself). While dragging, two magnifiers away from the finger show the point being placed: a wide one (1.5×) and a close one (3×), with the outline drawn in. The photo can be rotated in 90° steps; the corners do any fine straightening.
- Nothing is detected or saved automatically: every photo gets one look, usually one to three drags.
- No enhancement (white balance, lighting) in the app. If it is ever wanted, it belongs on the laptop page, working from masters.
- The result goes through the same compression. This is about 400 lines of plain code, loaded only when a photo is taken, with no outside library.

With about 4,000 Logos books, total cover storage should land near 300 MB, plus about 0.2 MB per photographed book for its master, comfortable for GitHub. Phones keep physical-book thumbnails offline (about 45 MB per 1,000 books) and cache the rest once seen.

**Book sizes**

The shelf view draws every book at a believable size from the first day, and the sizes get more exact as data arrives. Only real values are stored; estimates are worked out each time from the current data, so better data replaces them by itself.

- **Height**, best source first: measured, catalog, the same series or set as a book whose height is known, then a typical height for its binding (about 17.5 cm for a mass-market paperback, 21.5 cm for a trade paperback, 23.5 cm for a hardback).
- **Thickness**, best source first: measured, a spine photo's shape times the height, a catalog value, then the page count times about 0.06 mm a page plus the covers (about 0.5 mm for a paperback, 5–6 mm for a hardback). Thin Bible paper comes out about twice too thick by page count; a spine photo corrects it.
- **Measuring is optional and never asked for.** When a spine photo is taken, a height box shows the current value with a small label saying where it came from ("23 cm · catalog", "~22 cm · guess"). A ruler is worth it only for a guess, usually an old or rare book. Edit book has the same height, in centimeters, to correct at any time. A height typed by a person is never overwritten.
- **Catalog heights** come from library records (the Library of Congress lists most books' heights, rounded up to the whole centimeter) and, with thickness, sometimes from Open Library or Google Books (see "Book data"). A phone app cannot reach the Library of Congress, which allows neither encrypted connections nor calls from web pages, so the laptop tool `loci-enrich` (formerly `loci-sizes`) fetches them. It runs daily with the backup, and can be run by hand at any time.
- **No reference object** (such as a sheet of paper) is needed in photos. It would sit at a different depth from the spine, limit the book size, and add a step to every photo.
- **Dropped (12 November 2026):** one photo of a whole shelf giving the relative sizes of every book on it at once.

## Book data

Decided with Jakob on 10 November 2026, after testing all three sources against books from the sample shelf. The goal is that a book's first entry already holds everything worth knowing, as exact as the best source allows, without slowing down scanning.

**The sources, each used for what it does best** (three on 10 November 2026; HathiTrust and Wikidata were added to the plan on 11 November)

| Source | Best for | Limits |
| --- | --- | --- |
| **Library of Congress** | The most exact cataloguing: pages as printed ("xxx, 1808 p."), height, translators and editors with their roles, edition, series and number, original title and language of a translation, contents of anthologies, subjects, call numbers | Laptop only: its service has no encrypted connection and refuses calls from web pages. Covers US-catalogued and academic books best; misses many others |
| **Open Library** | The widest free coverage, covers, pages as printed (often copied from the Library of Congress), series, edition, binding ("Paperback"), sometimes height and a table of contents | Uneven: titles in the original language, duplicates, gaps |
| **Google Books** | Newer books, better covers, thickness and height, a total page count | Needs a free key on each device (without one it is refused); gives no roles for translators or editors, and no pages as printed |
| **HathiTrust** (added 11 November 2026) | University library records, often copied from the Library of Congress, reachable from a phone: contents of Loeb volumes and Great Books, original titles and languages, set records listing each volume's works; links to free full-view scans of older books | Holds only books university libraries have scanned, so it misses most new books; asked only by ISBN, LCCN or OCLC number, a few at a time |
| **Wikidata** (added 11 November 2026) | When a work was written or first published, its original title, other titles, and a lasting ID that tells one work from another across editions | One query per book, never one per work (it refuses bursts); the author is always part of the query, since a title alone can match the wrong thing |

**Where each runs** (decided 11 November 2026, after an outside review of the sources' future): the phone asks what helps while adding and allows calls from a web page (Open Library, Google Books, HathiTrust, Wikidata). Each identifies the app, backs off when refused, and never stops a book being entered by hand. The laptop does the rest: the Library of Congress, keeping each source's raw answer and which source filled which field (in the data repository's `integrations/` folder, not on the records), checking Wikidata IDs again from time to time (Wikidata merges items), looking up books without an ISBN by their LCCN or OCLC number, and anything in bulk. Each source's addresses, limits and terms are kept in `SOURCES.md` and checked once a year.

**When they run**

- **At scan time, on the phone:** Open Library's full edition record and, with a key, Google Books, both asked at the same moment as the lookups already made, so adding a book is no slower. They fill pages as printed, edition, series and number, place, height and thickness when given, and pre-select the binding when the record names one. When an anthology's contents are listed, the contents step offers them already filled in, to correct or accept; never for a Bible, whose books are cited by chapter and verse.
- **Every night, on the laptop:** `loci-enrich` (which replaces `loci-sizes`) asks the Library of Congress, then Open Library and Google Books, for every book, and fills **empty fields only**: pages as printed, height, thickness, edition, series and number, place, translators and editors, original title and original language. It never changes a field a person has edited (it keeps what it last wrote, as the Logos importer does), never fills an original date, and only suggests the contents of anthologies. It writes a short report of what it filled, and commits once.
- **At scan time, from 11 November 2026:** HathiTrust is asked at the same moment as the others, so a Loeb or Great Books volume's works are offered while adding. For a collection, one Wikidata query gives its works' original dates and titles, offered with one tap. The laptop also asks HathiTrust, and offers on the book's page any contents it finds that the phone did not.

**When sources disagree:** for bibliographic facts the Library of Congress comes first, then HathiTrust, then Open Library, then Google Books; for thickness, height and covers, whichever source has them. A value is taken only from a record that lists the book's own ISBN.

**Google Books key:** one free key, made once in Google Cloud by following the steps in the app (Settings › Advanced) and in the tools README, and pasted into each device and into the laptop's `config.json`. It stays on those devices and is never committed.

**New fields (data format version 2):** each edition gains its catalogue numbers (Library of Congress control number, OCLC number, Library of Congress and Dewey call numbers) and its subject headings, filled by the same sources. The Zotero companion sends the Library of Congress call number as Zotero's Call Number (which Chicago does not print). Older records stay readable and are upgraded by the core module, with tests.

## App features and screens

The app has two tabs, **Library** and **Wishlist**, built from the same components. The look is modeled on Libib: minimal and modern on the surface, with full detail one tap away. The Library's main view shows physical books, with Logos books one tap away.

**Library and Wishlist views**

- A cover grid and a dense list view.
- **Shelf view:** for a location, spines stand side by side like the real shelf. A book with no spine photo gets a drawn spine: an outline with a dashed edge and the title, with the volume or series number (or else the author's surname) at the foot. When the book has a cover image, online or our own, the edge takes a softened version of the cover's color; otherwise it stays plain gray. Sizes follow "Book sizes". The details are in `docs/plan/DESIGN.md`. **Arrange** moves a book along its shelf: tap the book, then the gap where it now stands; only that book's shelf order changes.
- Sort by any field: title, subtitle, author, original date, edition year, binding, series, category, location, value, date added, and more.
- Filters by format (physical or Logos), location, category, tags, status, "needs original date" and "needs details".
- **Saved views,** such as "Office shelves by original date" or "Greek texts by author".
- Shelf lists come from views sorted by original date, read on screen; from 12 November 2026 they can also be printed from the laptop's admin page, shelf by shelf, in shelf order or by original date.
- **Set gaps** (added 11 November 2026): for a known set, which volumes we hold and which are missing ("Loeb Greek: missing 1, 3, 5"), with one tap to put the missing ones on the wishlist. Useful in a used bookstore.
- **Original-text marker** (added 11 November 2026): a work's page shows which of our books hold its text in the original language, not only a translation ("Greek text: Loeb Plato I"). It is worked out from each edition's languages; nothing extra is stored.

**Search** (works fully offline)

- Searches title, subtitle, original title, author names (any form), contributors, series, ISBN, notes, tags, and the works inside anthologies. From format version 3 it also searches a work's other titles and abbreviations.
- Short pieces inside books (poems, hymns, sermons, letters) do not crowd the results: beneath them one folded line says "Also inside 2 books: *The Raven* — *Poetry and Tales*; …", opened with a tap. If phones cannot keep the speed targets with them, pieces are searched only on the laptop.
- Accents are ignored and Greek is transliterated, so "logos" also finds λόγος.
- Results group editions under their work ("*Confessions*: 3 editions"), expandable.
- Owned and wishlist items appear together in search, clearly labeled. When browsing, they stay in separate tabs.
- No-longer-owned copies appear faded with a badge. Logos books appear too, labeled "digital".

**Book detail page**

- Comprehensive data: work, edition and copy fields; all datings; notes; value with its history; location.
- Other editions of the same work, physical and Logos, listed together. An anthology lists its contents with each work's date, and any work lists the anthologies that contain it.
- The "cite" toggle on Logos books, plus a "No longer in library" banner when relevant.
- For an anthology, "Works in this book": one page to give every work its author, original title, language, date, category and tags, with "same for all" boxes for what they share. A work with no author is pointed out, and "One author for every work without one" fills them all at once, except those answered "Anonymous". (A "Cite this work" box was planned here and dropped on 13 November 2026: Zotero receives books only; see the Zotero companion.)
- A link to read a free full-view scan of the edition online, when HathiTrust has one (older public-domain books).

**Batch add** (one screen for a whole stack or a single book; each book is reviewed as it is scanned, before the next scan)

Adding fills the record while the book is in hand (Jakob's decision, 14 November 2026, replacing the "two passes" of 11 November 2026). Every field wanted is filled from a source and shown for a check, or asked, while adding, not left for later. Only what a person cannot see is left to the laptop's nightly check (`loci-enrich`): call numbers, subjects and catalog heights. The fields are of three kinds:

- **Must**, when the book has one: title, subtitle, authors, translators, editors, every publisher and place, the year of this printing, the year first printed (the first edition's), series and number, set and volume, every ISBN printed, the languages on the page, the binding, and each work's original language and original date. A cover picture and a spine are almost must: a found image or a photo.
- **Wanted, not required**: the height, usually measured by hand.
- **Nice**: original title, category and tags, shelf, acquired, how or from whom, price, value, condition, markings, notes.

A must field left empty keeps its step open on Next, named at the top, until it is filled or answered "Don't know" (never stored; the field stays empty, and "Needs details" finds it later). Fields most books lack (subtitle, editors, series, set, edition statement) are shown but not asked again.

1. Scan a barcode, type an ISBN or title, or tap "Enter a book by hand".
2. The book is looked up in Open Library, HathiTrust and Google Books. If none finds it, it is typed in from the title page. A book entered by hand is typed in the same way and then goes through the same steps (from 23 December 2026; the one-page entry form is left for editing a book and for one bought from the wishlist).
3. "Is this the book?", then "Title page and copyright page": every edition fact as a box, filled from the lookups, the empty ones outlined.
4. One question per screen, with large one-tap answers:
   - for a collection, its contents (from a record or a known set, pasted from the printed page, or photographed), then the language most of its works were written in, then **one card per work**: its title, author, original language, original title and original date, with a "Search the web" link. A work with no author is pointed out until one is given or "Anonymous" is tapped, and "One author for every work without one" fills the rest at once;
   - "Same work as *Confessions*?" when the catalog holds a work of that title, confirmed with one tap and never linked automatically;
   - for one work, its original date and original language (English, Latin, Greek, German, Hebrew, French, or typed), and the original title when it is not English, each with a "Search the web" link;
   - the category and tags, from those already used or typed new;
   - translation and editors: the translator, the editors and the languages on the page;
   - the cover and spine photos and the height, the binding, and where it goes;
   - this copy: when it was acquired, price paid, estimated value, writing or markings, and notes.
   A work already in the library keeps its own language, category and tags, so those are not asked again. Original dates from Wikidata or a list are offered with one tap, never one first printed after the author died.
5. **Check before saving**: every field in three groups (the book, the works, this copy), with the missing ones marked; a tap opens a field's step. "Save the book" is always allowed.
6. A found cover is saved with the book. If none was found, or it is wrong, take or choose a photo and line it up in the editor. Cover downloads and syncing run in the background and never hold up the next scan.
7. Next book, or finish.

**Adding a set.** A choice on the add screen. The set's shared facts are given once: title, publisher, year, edition, general editors and binding. Then, mixed as needed:

- Scan or type each volume. It takes the set's facts and keeps its own looked-up year. Its volume label is suggested as the next number, and the previous volume's language, category and tags are offered again. Its own photos and shelf are asked as usual.
- Paste the volumes held, one line each ("7 Plato", "8 Aristotle I"), and choose one shelf for them all. Photos and contents come later.

Each volume stays its own edition, grouped by set title and volume label.

**Needs details.** A Library filter, beside "needs original date", lists physical books still missing a publisher, year, pages or binding, and anthologies whose contents are not typed in yet. Settings shows how many there are, and each such book's page says what is still missing, with a link to Edit.

If a scanned ISBN is already in the catalog, the screen warns before adding: "You already have this edition. Add another copy?" Phone cameras are the main way to scan, including for the first 1,000+ books. A USB barcode scanner would also work on the laptop if one is ever bought, since it types the ISBN like a keyboard. No extra code is needed for that.

**Value view**

Shows what was paid for the owned books, their total estimated value and the difference (counted only over books with both), both amounts by location, a count of books with no value yet, and every book with its amounts, sorted by title, worth or difference, plus a CSV export for an insurance agent. Logos books are left out of the insurance total, since digital licenses usually aren't covered as personal property. Their value can be shown as a separate total. A set with its own value is counted once (format version 4): while it is being gathered, each volume counts its own value and the set's value covers the volumes bought with it; with "Count one value for the whole set" on, only the set's value counts, and the volumes' own values are kept but not counted. What was paid for a set is counted by the same rules. The insurance CSV gives such a set one row. The app never guesses prices. Estimating missing values is a separate tool.

**Settings**

Settings stay short, and every setting must earn its place. The defaults are chosen so most people never need to open settings. Settings that describe the library are shared between us and saved in the data repo. Settings about one screen apply to that device only.

*Shared*

- Date style: AD/BC or CE/BCE.
- Currency symbol.
- Anthologies in shelf lists: once at the earliest date, or under each contained work.
- Which steps batch-add leaves out: the original date, the binding (default: neither). Everything else is always asked (24 December 2026).
- Default sort for Library and Wishlist.
- Lookup sources: Open Library, HathiTrust, Google Books and Wikidata, each on or off. Google Books may need a free API key per device; without one it can refuse requests, and the app carries on with Open Library and manual entry.
- Lists: rename or merge categories, tags, authors, series, bindings, materials, extras and locations; delete a category, tag or location (a book on a deleted shelf stays in the room or case above it); add a binding, material or extra to its list, or remove one no copy uses.

*This device*

- Theme: follow device, light, or dark.
- Library view: grid or list, and cover size (small, medium, large).
- Show Logos books in the main Library view (off by default).
- Scanning: camera or USB scanner, and a beep or vibration on success.
- Sync: key, data repo, status, "sync now", and the count of unsynced changes.

*Data and care*

- Exports: CSV, JSON, CSL-JSON, BibTeX. The HTML catalog is made on the laptop by `loci-backup`.
- Backups: date of the last daily mirror (reported by the laptop tool) and the yearly archive reminder.
- Trash, with restore.
- Self-test page.
- About: app version, data format version, MIT license, "Created by Jakob Nath".

*Deliberately not settings*

Custom fields, custom color themes, rearranging the form, and plugins. Each would multiply what can break. The look can still change through the single design-tokens file.

**Design process**

Before the full build, five clickable prototypes are made. Each uses working navigation, real sample books, and the batch-add flow, on phone and desktop. Jakob and his wife choose and refine one together. Requirements from her: it should look nice, show the photos well, and have a little color, "just a little pop". The design step also produces a logo and app icon. Styling lives in one clearly separated file of design tokens, so the look can change later without touching logic.

## Laptop tools

All tools live in the app repository's `tools/` folder, one independent folder each, and use the app's own `core/`. They run on Node with zero npm packages and work on Windows and Linux. Every tool is safe to run any number of times, because it only changes what is different. They stay simple, though they are not bound by the app's size limits.

**logos-to-my-loci-library** (about 4,000 resources)

1. In Logos, filter the Library (for example, "added in the last 7 days") and use Print/Export to save a spreadsheet (CSV). This takes about 30 seconds.
2. Run the tool on that file. It matches rows by Logos resource ID and imports every resource type. It keeps every column Logos provides; columns without a matching field are stored on the record as extra Logos data.
3. It adds new books. On later runs it never overwrites a field we have edited in Loci: it only updates Logos-supplied fields we haven't touched, and writes a report of what changed.
4. An occasional full, unfiltered export lets it mark digital books that have disappeared from Logos as "no longer owned". Filtered exports never remove anything.
5. It suggests links between digital editions and works we already have, for confirmation. Logos anthologies come in as single books, and their contents can be added later by hand. From 11 November 2026, a Logos resource whose series or title matches a volume of a known set (Luther's Works 31, say) takes that volume's contents, as a scanned copy does.
6. It fetches covers into the cover inbox, or generates a citation-style tile when none is found. The first import of about 4,000 covers is processed in batches over several sessions, with progress shown.

The tool never reads Logos's internal database, which would break whenever Logos changes. BibTeX export is a fallback only, since Logos's BibTeX has been reported to break other tools.

**my-loci-library-to-zotero**

- Syncs one way, from Loci into a "My Loci Library" collection in Zotero.
- Sends every physical book. Logos books go only when marked "cite", and wishlist items never go.
- Creates one Zotero item per edition, and only books: no "book section" items for the works inside a book (decided with Jakob, 13 November 2026). Two copies of one edition become one item, and a Logos edition is its own item. A book is cited as a whole with the page given in the citation; ancient and patristic texts are cited by work and section, and collected works by abbreviation and volume (LW 31:343), so sections are rarely needed. For the occasional chapter by another author in an edited volume, a section is made by hand in Zotero (right-click the book, "Create Book Section", then fill in the chapter's title and author), and the companion never touches it. Sections sent by earlier versions are tagged "Loci: removed", never deleted. This replaces both the first plan (a section for every work in an anthology) and the change of 11 November 2026 (a section only for works marked "Cite this work" in Loci), which Jakob dropped as more work than adjusting the odd footnote by hand.
- Sets `original-date` so Chicago citations show the original date.
- Attaches a link under each book that opens it in Loci, titled with the book's shelf location and refreshed every run. It never writes them into citation fields: Chicago prints URL and Loc. in Archive (decided 2026-11-10 after the first trial). Links use a fixed pattern containing only the record ID, so if the app's address ever changes, one run rewrites them all.
- Keeps the current Better BibTeX citekey pattern, author + edition year (Adler1972). It pins every key so it never changes. Same-author, same-year books get Better BibTeX's usual suffixes (Augustine1997a, Augustine1997b), and pinning stops those from shifting when new books arrive.
- Never deletes from Zotero, since Obsidian notes may cite those items. Books we no longer own, or delete from Loci, are tagged "Loci: no longer owned" or "Loci: removed".
- Keeps its own link file (Loci record → Zotero item) inside the data repo. The app never reads it.
- On the first run, links books we own that are already in Zotero and lets Loci take over their data, with a report of every difference it overwrote.
- Uses Zotero's web API (found in phase 12: Zotero 7's local connection only reads).
- Speed target: under about 10 seconds to add one newly marked book. Only changed books are processed.
- Runs from a one-click shortcut on Windows and a matching command on Linux. The README explains optional scheduling with Windows Task Scheduler.

**loci-backup**

Runs daily through Windows Task Scheduler (or cron on Linux). It handles the daily mirror and the monthly export snapshot described under Backups in the architecture section, and then runs `loci-enrich`.

**loci-enrich** (formerly `loci-sizes`)

Fills empty fields of every book from the Library of Congress, then Open Library and Google Books, found by ISBN (see "Book data"): pages as printed, height and thickness, edition, series, place, translators and editors, original title and language, and, from format version 2, catalogue numbers and subject headings. It never overwrites a field a person edited, never fills an original date, only suggests anthology contents, writes a short report of what it filled, and commits the changes to the data repo once. It runs daily after `loci-backup` and from a one-click shortcut on Windows and a matching command on Linux. If a source ever changes or disappears, nothing else depends on it: those fields simply stay as they are.

From 11 November 2026 it also asks HathiTrust; keeps each source's raw answer and which source filled which field in the data repository (`integrations/`), so answers can be read again if a source changes; looks up books without an ISBN by LCCN or OCLC number; checks works' Wikidata IDs again from time to time; offers contents it finds on the book's page instead of only in its report; and applies a newly checked known-set list to matching books nobody has edited. A one-click shortcut runs it at any time, as well as nightly.

**Price estimator** (later)

A separate script that suggests values for books with none, using their other data. It never runs automatically, and its suggestions are reviewed before they are saved.

## How Loci, Zotero and Obsidian work together

Each tool has one job, so no fact is ever edited in two places, and data flows in one direction.

```
Logos export ──► logos-to-my-loci-library ──┐
                                            ▼
phones and laptop ◄──sync both ways──► My Loci Library data (private GitHub repo)
                                            │
                     my-loci-library-to-zotero (laptop, one way, in seconds)
                                            ▼
          Zotero › "My Loci Library" collection (each item links back to the book's page and shelf)
                                            │  pinned citekey
                                            ▼
          Obsidian (My Loci), unchanged, notes via Zotero Integration
```

Only the laptop tools cross between systems. The app itself never talks to Zotero or Obsidian.

| Tool | Its one job | Edit here |
| --- | --- | --- |
| My Loci Library | What we own: physical and Logos editions, notes, location, value | Book data, dates, notes, location |
| Zotero | Citing: citation data, PDFs and annotations, plus everything we don't own (articles, library books) | Non-Loci items only. Changes to Loci items are overwritten on the next sync |
| Obsidian (My Loci) | Thinking: the zettelkasten, commonplace notes, quotes | Notes and ideas |

**Citing while writing**

1. Mark a Logos book "cite" on the phone or laptop. Physical books are always sent.
2. Click the companion shortcut. The book reaches Zotero within about 10 seconds.
3. Cite it in Word or LibreOffice through Zotero's plugin, with Chicago showing the original date.
4. Import it into Obsidian with Zotero Integration exactly as today (Zotero must be open; Better BibTeX is installed).

**Obsidian note template**

Obsidian needs no changes. The Zotero Integration template stays exactly as it is, and notes never contain Loci links or shelf locations. From a note, the existing link to the Zotero item shows the book's current shelf location and its link back to Loci, both refreshed every sync.

**Citekeys and note names**

The existing pattern stays. Better BibTeX makes citekeys from author + edition year (Adler1972), and Zotero Integration names each note citekey + " - " + title ("Adler1972 - How to read a book"). Keys are pinned, so renaming a book in Loci never renames or breaks a note.

## Lightweight and long-lasting rules

These rules keep the app fast on any phone and working through years of iOS, Android and Windows updates. Every working session follows them; the working rules drawn from this plan are all in `CODE_STYLE.md`.

**Only proven web features**

- Use only features that are "Baseline widely available", meaning supported consistently in Safari (iOS and Mac), Chrome (Android and desktop), Edge and Firefox for at least 30 months.
- Anything newer is used only behind a check, with a working fallback. For example, Android's built-in barcode detector is used when present, while iPhones, where Safari still has it switched off, use the bundled scanner.
- Never use Chromium-only features (like direct folder access), push notifications, or anything experimental.

**Small and fast**

- Size: the app itself (HTML, CSS, JS) stays small, but no number is enforced (changed on 13 November 2026; the speed targets below are the guard, and a test prints the start-up size). The barcode decoder (about 2 MB) is the one large file. It, the photo editor and the export code load only when used, and are then cached.
- System fonts by default, with at most one self-hosted typeface if the chosen design needs it.
- Long lists draw only the rows on screen, so 5,000 books scroll as smoothly as 50.
- Search uses a prebuilt, accent-free index kept with the offline copy, so results appear as you type.
- Images load lazily, and only at the size shown.

**Storage that can't lose data**

- Records live in IndexedDB, and app files in the service worker's Cache Storage. localStorage holds nothing important.
- The app asks the browser for persistent storage. Home-screen apps on iPhone are exempt from Safari's 7-day clearing of site data and get a large storage allowance.
- The local copy is treated as a cache of GitHub. If a phone ever clears it, the app simply downloads it again. The only risk is unsynced edits, so an "unsynced changes" badge stays visible until they reach GitHub.
- Every write checks for "storage full" errors and explains them plainly.

**Updates without surprises**

- A simple service worker serves the app offline and checks for a new version in the background. When one exists, a small "New version — reload" note appears. Nothing changes mid-task.
- App and data versions are checked against each other (see IDs and format versions).

**No single point of failure**

- The app is just static files. If GitHub Pages ever ends, they can be hosted anywhere, or opened from the laptop, with no code changes.
- All GitHub-specific code sits in one small sync module. Swapping GitHub for another storage service later means rewriting that one file.
- The app also works in an ordinary browser tab. In 2024 Apple briefly planned to remove home-screen web apps in the EU, then reversed course. If something like that ever happened for real, only the home-screen icon would be lost.
- Third-party code lives in a `vendor` folder, each file with its version, license and source noted. The goal is one library (the barcode decoder), and never more than two.

**Checked on real devices**

- Each change is tried in a desktop browser, including phone-sized views, as a person would use it. On the phones, the two of us using the app and reporting problems is the test (decided 15 November 2026). `DEVICE_CHECKS.md` keeps only what daily use would never show (setting up a device, storage, offline, rare failures, the backup), worked through when convenient. Nothing waits on it.
- `HOW_IT_WORKS.md` includes a yearly ten-minute check: open the app on each device, run the self-test page, and fix anything red.

## Maintenance, testing and credits

The software won't wear out, but browsers, phones, GitHub and lookup services will change. Everything below makes a repair in 2035 quick, whether it's done by Jakob or another person, with whatever tools exist then.

**Self-tests**

- The app has a plain test page: open it in a browser and it runs readable checks with clear pass/fail lines.
- The tools use Node's built-in test runner.
- Tests cover the date parser, the data format, search, exports, cover compression, sync, and the Zotero sync speed target.
- Tests are short and written so a human can read and fix them. They depend on no special tool.
- Every working session starts by running the tests.

**Speed targets** (checked by the tests)

Targets are set for 10,000 books: up to about 6,000 physical (under 2,000 today) and about 4,000 Logos, with their works, copies and authors.

- Search results update within about 50 ms of each keystroke on a recent phone (100 ms on a 5-year-old one).
- Tapping a book opens its page within about 100 ms.
- The app opens and is usable within about 1 second on a recent phone (2 seconds on a 5-year-old one).
- Scrolling the whole library never stalls a frame for more than about 50 ms.
- After tapping Save on a scanned book, the next scan is ready within about 200 ms; a lookup shows within about 1.5 seconds on a good connection.
- Add one newly marked book to Zotero in under about 10 seconds.

The tests check these on the laptop against tighter budgets (search 10 ms, book page 16 ms, start 300 ms), leaving room for a phone about five times slower. The self-test page also runs on a phone, so the same timing lines are checked on the real devices through `DEVICE_CHECKS.md`.

**Documentation**

- `README.md`: what it is, how to set it up, and how to use it.
- `DATA_FORMAT.md`: every field, explained in plain language. This is the most important file in the project.
- `HOW_IT_WORKS.md`: a plain-English guide to the parts and how to fix each one, written for a future reader who remembers nothing.
- `SETUP_FOR_COLLEAGUES.md`: a guide of about fifteen minutes for non-programmers (create a private data repo, open the app, add a key).
- `CODE_STYLE.md`: every rule for working on the app and the tools (see below), and how code is written, so any file can be understood and safely changed.
- `CLAUDE.md`: a short pointer to `CODE_STYLE.md`, kept because some editing tools look for that file name.
- All of it reads as written by and for people, in a plain style with no AI tone.

**Rules in `CODE_STYLE.md`**

- No frameworks, no build step, no npm packages. Third-party code is copied into the repo.
- Never change the data format without updating `DATA_FORMAT.md` and keeping old records readable.
- Run the self-tests before and after every change.
- The app never talks to Zotero, Obsidian, or any AI service.
- No assistant or code-writing tool credited or named in code, docs, or commit messages. Credit goes only to Jakob Nath.
- Prefer the simplest working solution, and record anything new in `docs/decisions/`.

**Credits and license**

- "Created by Jakob Nath" appears in the README, the app's About screen, and the license.
- MIT license.
- Any tool's setting that adds co-author lines to commits is turned off.

## Deferred and out of scope

*Changed with Jakob on 12 November 2026:* the admin page, the shelf planner and the colleague setup moved from "if wanted" to wanted; five items were dropped; printing shelf lists is allowed once the admin page and the shelf planner exist.

**Wanted next** (the admin page, shelf planner and shelf lists were built on 12 November 2026; the admin page is to be rebuilt)

- **A laptop admin page**, essential: one timeless page on the laptop that gathers the tools' buttons and holds the project's documentation, written for a person: what each part is, how it works, how to fix it. Plain, durable and quiet in look, like a well-made reference book.
- **A laptop shelf planner:** suggests ways to arrange the library by chosen criteria (author, original date, subject), fits books to shelves using their thicknesses and each shelf's width, lists the moves, and records the new locations and shelf order once the books are moved.
- **Printing shelf lists**, from the admin page and the shelf planner, once both exist.
- **Colleague setup polish and announcing the project.**

**Later, if wanted**

- The price estimator script.
- Language codes (`grc`, `la`) beside language names, mainly to tell Ancient from Modern Greek.
- **Kept as the emergency plan, not built:** offline bulk matching from Open Library's monthly dumps and HathiTrust's HathiFiles, so a whole catalog can be matched without any live service. Built only if a source closes, changes its rules or refuses us (the yearly source check would show it). The files are several gigabytes and would need a careful streaming reader using only Node's own modules.

**Dropped (12 November 2026)**

- Title-page photo recognition; shelf photos giving each book's size; recompressing or enhancing covers; a table of contents below the level of works.
- Lending, read or unread, and whose book it is: written in a copy's notes instead.

**Never in the app**

- AI features of any kind, including "copy AI prompt" buttons. AI help is done by hand outside the app.
- Direct links to Zotero, Obsidian, or Logos. Those go only through laptop tools. (Confirmed with Jakob on 12 November 2026: Zotero already links back to each book in Loci, and an "Open in Zotero" link was not wanted.)
- Accounts, a hosted server, or app-store apps.
- Ratings, social features, or reading trackers.

## Build phases (draft order)

The design prototypes come right after the foundations, so the look is chosen early. The data format follows, because everything else is built on it. All phases go into one `BUILD_PLAN.md`, worked through step by step. It stops only once, after the design prototypes.

1. **Foundations:** turn off commit co-author lines first. Then create the repos with Git and the GitHub command line (`my-loci-library`, `my-loci-library-data`, `my-loci-library-tools`, plus `my-loci-library-test-data` for building), turns on GitHub Pages, and adds the license, `CLAUDE.md`, and doc skeletons.
2. **Design prototypes (as soon as possible):** five clickable options for phone and desktop, published on GitHub Pages so both of us can open them on our phones. They use the sample books as made-up data and show the library grid, book detail, and batch add. A small phone test page comes with them (camera barcode scan and offline storage), plus a logo and icon.
   - **The one stop:** Jakob and his wife choose and refine a design. Jakob runs the phone test page on both phones and provides a small Logos spreadsheet export. After Jakob says go, every phase below runs without stopping.
3. **Data format and core:** write `DATA_FORMAT.md`, turn the sample books into test data, and build the shared core module (record format, validation, date parser, anthology date ranges) with tests.
4. **Prove the remaining risky parts:** multi-file commits from a browser, compressing online covers in the browser, Zotero local writes and citekey pinning, and the columns in Jakob's Logos export. If one fails, the build switches to the documented fallback and notes it in `HOW_IT_WORKS.md` instead of stopping.
5. **App skeleton:** storage built ready for sync, Library view (grid and list) in the chosen design, book detail, manual entry including anthology contents, and offline search.
6. **Batch add:** barcode scanning (camera, plus USB scanner input), Open Library and Google Books lookup with automatic cover import, work matching, missing-data prompts, duplicate warning, cover and spine photos with the manual editor and compression, and the laptop covers page.
7. **Sync:** against the test-data repo. Per-device keys, first-launch setup, conflict handling, expiry messages.
8. **Organizing:** locations, sorting, saved views, status rules, wishlist tab, trash, managed lists, settings.
9. **Value and exports:** value view, CSV, JSON, CSL-JSON, BibTeX, and the HTML catalog.
10. **Backups:** the `loci-backup` tool (daily mirror, monthly snapshot) and the yearly reminder. Real cataloging can begin once this phase is done.
11. **Logos importer.**
12. **Zotero companion.**
13. **Release:** finish the docs, write the colleague setup guide, and tag version 1.0. The app and tools repos are public from phase 1, since GitHub Pages and open source both need that.
14. **Better book data** (added 10 November 2026): the three sources together, fuller entries at scan time, `loci-enrich` on the laptop, an easy Google Books key, and data format version 2 with catalogue numbers and subjects. See "Book data".
15. **Anthologies and lasting sources** (added 11 November 2026): the decisions above under "Anthologies", "Original dates", "Book data", "Search" and the Zotero companion, in small steps ordered by risk: the documents, the sources' groundwork, HathiTrust, the laptop's source files, easier collections, data format version 3, Wikidata, known sets, contents photos, Zotero books without sections (changed 13 November 2026), filling existing books from known lists (put off until a real case needs it), and then one known-set list at a time. The known-set lists and the full Logos import were put on hold by Jakob on 13 November 2026, while he tests the app, to be taken up again only if testing shows they are needed. The steps are listed in `docs/plan/archive/STATUS_to_2026-11-16.md`.
16. **The admin page and shelf planner** (built 12 November 2026; "Wanted next" above). **Later:** the price estimator and the other "Later, if wanted" items.

Sample books for phases 2 and 4: see `SAMPLE_BOOKS.md`.
