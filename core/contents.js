// Pasting a table of contents: one work per line, as "Author — Title",
// "Title", or "Author — Title — date" (PLAN.md, "Anthologies"), with the
// work's own translator anywhere after the title ("— trans. Edward Sittler").
// An em dash, a double hyphen or a bar separates the parts. A phone's keyboard
// has no em dash in reach, so a plain hyphen or en dash between spaces counts too
// when a date follows it ("The Bacchanals - 405 BC"); otherwise those stay part
// of titles ("Romans 1–8").

import { parseDating, workingDating } from './dating.js';

const SEPARATOR = /\s+(?:—|--|\|)\s+|\s*—\s*/;
const PLAIN_SEPARATOR = /\s+[-–]\s+/g;
// What a date after a plain hyphen must show: a year of three digits or more, an
// era, or a century. "Romans 1 - 8" and "Catch - 22" have none.
const CLEARLY_A_DATE = /\d{3}|\d\s*(?:b\.?\s?c|a\.?\s?d|c\.?\s?e)|\d(?:st|nd|rd|th)\b/i;
// "trans. Edward Sittler" or "translated by Edward Sittler", as a part of its own.
const TRANSLATOR_PART = /^(?:trans\.(?:\s+by)?|translated by)\s+(.+)$/i;

/**
 * The names typed in a box of people (authors, translators, editors) or on a
 * contents line: separated by ";", or by "and" or "&" between two names
 * ("Pevear and Volokhonsky", "Karl Marx; Friedrich Engels"), as people write them.
 * @param {string|null} text
 * @returns {string[]}
 */
export function typedNames(text) {
  return String(text || '').split(/;|\s+(?:and|&)\s+/i).map(name => name.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** "Tolstoy, Leo" as "Leo Tolstoy"; any other name as it is. For finding a name already held, never for writing one. */
export const surnameLast = name => name.replace(/^([^,]+),\s*([^,]+)$/, '$2 $1');

/**
 * Read pasted contents.
 * @param {string} text one work per line
 * @returns {{ author: string|null, title: string, date: string|null, translator: string|null }[]}
 */
export function parseContentsLines(text) {
  const pieces = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const all = line.split(SEPARATOR).map(part => part.trim()).filter(Boolean);
    // The translator part may come before or after a date ("Use these dates" adds the date at the end).
    const translatorPart = all.slice(1).find(part => TRANSLATOR_PART.test(part));
    const translator = translatorPart ? translatorPart.match(TRANSLATOR_PART)[1].trim() : null;
    const parts = withPlainDate(all.filter(part => part !== translatorPart));
    if (!parts.length) continue;
    if (parts.length === 1) pieces.push({ author: null, title: parts[0], date: null, translator });
    else if (parts.length === 2 && parseDating(parts[1]).ok) pieces.push({ author: null, title: parts[0], date: parts[1], translator });
    else if (parts.length === 2) pieces.push({ author: parts[0], title: parts[1], date: null, translator });
    else {
      // Three parts or more: the last is the date only if it reads as one;
      // otherwise it belongs to the title ("Author — Title — Subtitle").
      const last = parts[parts.length - 1];
      const hasDate = parseDating(last).ok;
      pieces.push({ author: parts[0], title: parts.slice(1, hasDate ? -1 : undefined).join(' — '), date: hasDate ? last : null, translator });
    }
  }
  return pieces;
}

/**
 * A line's parts with a date after a plain hyphen made a part of its own, and
 * then the author before a plain hyphen too ("Euripides - Ion - 413 BC"). A
 * line without such a date is left alone: "Euripides - Ion" may be one title.
 */
function withPlainDate(parts) {
  const last = parts[parts.length - 1];
  if (!last || (parts.length > 1 && parseDating(last).ok)) return parts;
  // The first hyphen that a date follows, as a date may hold one too ("479 BC - 55 BC").
  for (const hyphen of last.matchAll(PLAIN_SEPARATOR)) {
    const title = last.slice(0, hyphen.index);
    const date = last.slice(hyphen.index + hyphen[0].length);
    if (!CLEARLY_A_DATE.test(date) || !parseDating(date).ok || mayBeginSpan(title, date)) continue;
    const named = parts.length === 1 && title.match(/^(.+?)\s+[-–]\s+(.+)$/);
    return named ? [named[1], named[2], date] : [...parts.slice(0, -1), title, date];
  }
  return parts;
}

/**
 * Whether a title ending in a number may be running on into the date, as in
 * "Writings, 1775 - 1783". A short number before a full year is a part or
 * psalm number: "Henry IV, Part 1 - 1597".
 */
function mayBeginSpan(title, date) {
  if (!/\d$/.test(title)) return false;
  return !(/(^|\D)\d{1,2}$/.test(title) && /\d{4}/.test(date));
}

/**
 * How a contents box was read, for the line under it, so that a date or an
 * author taken for part of a title is seen before saving.
 * @param {string} text the box, one work per line
 * @returns {string} "Read as 5 works: 5 with an author, 1 with a date.", or empty for an empty box
 */
export function contentsSummary(text) {
  const works = parseContentsLines(text);
  if (!works.length) return '';
  const count = field => works.filter(work => work[field]).length || 'none';
  return `Read as ${works.length} work${works.length === 1 ? '' : 's'}: ${count('author')} with an author, ${count('date')} with a date.`;
}

// A heading the page prints above its list, in the languages of this library.
const HEADINGS = /^(contents|table of contents|inhalt|inhaltsverzeichnis|index|conspectus|sommaire|indice)$/i;
// A page number as printed: 12, xvii.
const PAGE_NUMBER = /^(\d{1,4}|[ivxlc]{1,8})$/i;
const TRAILING_PAGE = /\s+(\d{1,4}|[ivxlc]{1,8})$/i;
// "Agnes Grey — 1847", "Confessions — c. 397", "Augustine — Confessions — 397": a year of four digits
// after a dash, one written as a date is, or the last of three parts is the work's date, not its page.
const TRAILING_YEAR = /[—–|-]\s*(?:\d{4}|(?:(?:c|ca|circa|fl|ad|after|before)\.?\s*)+\d{1,4})$|\s—\s.+\s—\s*\d{3}$/i;

/**
 * Text copied from a printed contents page (a phone's text reading, or a
 * web page), made into one work per line: dotted leaders, a heading such as
 * "Contents", lines that are only a page number, and blank lines go; a page
 * number at the end of a line goes when most lines end in one (a page column),
 * so a title such as "Psalm 23" on its own keeps its number. A translator the
 * page names ("Psalm 117 translated by Edward Sittler", or "translated by …"
 * on a line of its own under the title) is kept as "— trans. Edward Sittler".
 * The result is shown in the box to be corrected, never saved unseen.
 * @param {string} text as pasted
 * @returns {string} the tidied lines, joined by line breaks
 */
export function tidyPastedContents(text) {
  const lines = String(text ?? '').split(/\r?\n/)
    .map(line => line.replace(/(\s*[.·…_]\s*){3,}/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(line => line && !HEADINGS.test(line) && !PAGE_NUMBER.test(line));
  const withoutPage = line => (TRAILING_YEAR.test(line) ? line : line.replace(TRAILING_PAGE, ''));
  const stripped = lines.map(withoutPage);
  const numbered = lines.filter((line, i) => line !== stripped[i]).length;
  // Taking the numbers off must not make lines alike: "Psalm 23" and "Psalm 51" are titles, not pages.
  // Pages only ever go up, and are not all years: "Sevastopol in December 1854", "… in May 1855" keep theirs.
  const numbers = lines.filter((line, i) => line !== stripped[i]).map(line => Number(line.match(/\d+$/))).filter(Boolean);
  const mayBePages = numbers.every((number, i) => !i || number >= numbers[i - 1]) && !(numbers.length && numbers.every(number => number >= 1400 && number <= 2100));
  const pageColumn = mayBePages && lines.length > 1 && numbered / lines.length >= 0.6 && new Set(stripped).size === stripped.length;
  const works = [];
  for (const line of pageColumn ? stripped : lines) {
    const translated = line.replace(/\s+translated by\s+/i, ' — trans. ');
    // A "translated by" line belongs to the title above it.
    if (/^translated by\s/i.test(line) && works.length) works[works.length - 1] += ` — trans. ${line.replace(/^translated by\s+/i, '')}`;
    else works.push(translated);
  }
  return works.join('\n');
}

/**
 * One work as a contents line, for editing contents that already exist.
 * @param {string|null} [translator] the work's own translator in this book, from its contents entry
 */
export function contentsLine(work, authorNames, translator = null) {
  const dating = workingDating(work);
  return [authorNames.join(' and '), work.title, dating ? dating.text : '', translator ? `trans. ${translator}` : ''].filter(Boolean).join(' — ');
}
