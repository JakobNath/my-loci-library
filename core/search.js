// Search text: accents are ignored and Greek is written in Latin letters, so
// "logos" finds λόγος and "eglise" finds Église. The same normalizing is used
// for the stored search text and for what a person types.

const GREEK = {
  α: 'a', β: 'b', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'e', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm',
  ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'u', φ: 'ph', χ: 'ch', ψ: 'ps', ω: 'o',
};
const LIGATURES = { æ: 'ae', œ: 'oe', ß: 'ss', ø: 'o', đ: 'd', ł: 'l', þ: 'th' };

/**
 * Normalize text for searching: lowercase, no accents, Greek in Latin letters,
 * punctuation turned into spaces. Letters of other alphabets (Hebrew,
 * Cyrillic) are kept as they are, so "\u05de\u05e9\u05d4" finds \u05de\u05e9\u05d4 and two such names
 * never both read as nothing.
 * @param {string} text
 * @returns {string}
 */
export function normalizeForSearch(text) {
  const raw = String(text ?? '');
  // Plain English text needs no accent or Greek handling: the quick way.
  if (/^[\x20-\x7e]*$/.test(raw)) return raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const plain = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, ''); // combining marks: accents, and Hebrew vowel points
  let out = '';
  for (const letter of plain) out += GREEK[letter] ?? LIGATURES[letter] ?? letter;
  return out.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Words with an apostrophe inside, straight or curly: "Gulliver's", "O’Connor".
const WITH_APOSTROPHE = /[^\s'’‘ʼ]+(?:['’‘ʼ][^\s'’‘ʼ]+)+/g;

// Initials with their full stops: "C. S. Lewis", "J.R.R. Tolkien".
const INITIALS = /(?<!\p{L})\p{Lu}\.(?:\s?\p{Lu}\.)+/gu;

/**
 * Text to be searched, normalized. A word with an apostrophe is there twice, as
 * "gulliver s" and as "gullivers", since a phone's typing often leaves the
 * apostrophe out; and so are initials, as "c s" and as "cs".
 */
export function searchable(text) {
  const plain = String(text ?? '');
  const words = (plain.match(WITH_APOSTROPHE) || []).map(word => word.replace(/['’‘ʼ]/g, ''));
  const initials = (plain.match(INITIALS) || []).map(letters => letters.replace(/[.\s]/g, ''));
  return normalizeForSearch([plain, ...words, ...initials].join(' '));
}

/**
 * What a person typed in the search box, as the words to look for. An ISBN is
 * one word however it is hyphenated; an ISBN-10, as older books print it, is
 * looked for by the nine digits it shares with the ISBN-13 the catalog keeps.
 * @returns {string[]} empty when nothing but spaces or punctuation was typed
 */
export function queryWords(query) {
  const plain = String(query ?? '').replace(/[\s-]/g, '');
  if (/^97[89]\d{10}$/.test(plain)) return [plain];
  if (/^\d{9}[\dX]$/i.test(plain)) return [`978${plain.slice(0, 9)}`];
  const words = normalizeForSearch(query).split(' ').filter(Boolean);
  // "Agnes Grey and the Tenant" finds "Agnes Grey & The Tenant": an "and" beside other words is not asked for.
  const others = words.filter(word => word !== 'and');
  return others.length ? others : words;
}

/**
 * The search text of an edition: everything a search should find it by.
 * @param {object} edition
 * @param {Map<string, object>} worksById
 * @param {Map<string, object>} authorsById
 * @param {object[]} [copies] the edition's copies, for their notes
 * @param {object|null} [set] the set's own record, for its short form: "LW 31" finds Luther's Works volume 31
 */
export function searchTextOf(edition, worksById, authorsById, copies = [], set = null) {
  // Publisher, year and volume too: "plato hackett" and "gibbon 3" are how a person narrows a search.
  const parts = [edition.title, edition.subtitle, edition.series, edition.seriesNumber, edition.set, edition.volume, edition.isbn, ...(edition.otherIsbns || []), edition.publisher, edition.year];
  if (set) parts.push(set.title, set.shortTitle, set.shortTitle && edition.volume && `${set.shortTitle} ${edition.volume}`);
  for (const contributor of edition.contributors) parts.push(contributor.name);
  for (const entry of edition.contents) {
    const work = worksById.get(entry.work);
    if (!work) continue;
    parts.push(work.title, work.subtitle, work.originalTitle, ...(work.otherTitles || []), ...work.tags, work.category);
    for (const authorId of work.authors) {
      const author = authorsById.get(authorId);
      if (author) parts.push(author.name, ...author.otherNames);
    }
  }
  for (const copy of copies) parts.push(copy.notes, ...copy.location);
  return searchable(parts.filter(Boolean).join(' '));
}

/**
 * The search text of each piece inside an edition (a poem, hymn, sermon or
 * letter kept in its contents, DATA_FORMAT.md "Contents"), in order. Pieces
 * are searched apart from books, so they never crowd everyday results.
 * @returns {{ index: number, text: string }[]} index: the piece's place in the contents
 */
export function piecesTextOf(edition) {
  const pieces = [];
  edition.contents.forEach((entry, index) => {
    if (entry.piece) pieces.push({ index, text: searchable([entry.piece.title, entry.piece.author, entry.piece.originalTitle].filter(Boolean).join(' ')) });
  });
  return pieces;
}

/**
 * Whether a search text matches what a person typed: every word they typed
 * must appear somewhere (as the start of a word or inside one). Nothing
 * matches a query with no words in it.
 */
export function matchesSearch(searchText, query) {
  const words = queryWords(query);
  return words.length > 0 && words.every(word => searchText.includes(word));
}
