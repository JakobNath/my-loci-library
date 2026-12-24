// Reading and writing original dates ("datings") of works. The forms a
// scholar types, and how each is read, are listed in DATA_FORMAT.md under
// "Datings". BC years are negative and there is no year 0.

const CENTURY_WORD = '(?:c\\.?|cent\\.?|century)';
const THIRD = '(early|mid|late)?\\s*-?\\s*';
const ORDINAL = '(\\d{1,2})(?:st|nd|rd|th)';

/**
 * Read a typed dating.
 * @param {string} text what a person typed, e.g. "c. 397–400" or "early 2nd c."
 * @returns {{ ok: true, dating: { text: string, earliest: number|null, latest: number|null, certainty: string } }
 *   | { ok: false, problem: string }}
 */
export function parseDating(text) {
  const original = String(text ?? '').trim();
  if (!original) return failure(original);
  let rest = original.toLowerCase()
    .replace(/[‒–—−]/g, '-') // all dashes become a hyphen
    .replace(/^between\s+(.+?)\s+and\s+/, '$1-')
    .replace(/\s+to\s+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/(\d)(?=b\.?\s?c|a\.?\s?d|c\.?\s?e)/g, '$1 ') // "405BC" is "405 BC"
    .trim();

  // The era, written once at the end, applies to every year without its own.
  let isBc = false;
  const era = rest.match(/\s*\b(b\.?\s?c\.?\s?e?\.?|a\.?\s?d\.?|c\.?\s?e\.?)$/);
  if (era && /\d|c\.?$|century$/.test(rest.slice(0, era.index))) {
    isBc = era[1].startsWith('b');
    rest = rest.slice(0, era.index).trim();
  }

  // "AD 397", "27 BC – AD 9": AD may also be written first.
  rest = rest.replace(/(^|-\s*)(?:a\.?\s?d\.?\s*|c\.?\s?e\.?\s*(?=\d))/g, '$1');

  let certainty = null;
  const prefix = rest.match(/^(c\.|ca\.|circa|fl\.|after|before)\s*/);
  if (prefix) {
    certainty = { 'c.': 'circa', 'ca.': 'circa', circa: 'circa', 'fl.': 'circa', after: 'after', before: 'before' }[prefix[1]];
    rest = rest.slice(prefix[0].length);
  }
  // "1554–": from a year on, with no end, is the same as "after 1554".
  if (/^\d{1,4}\s*-$/.test(rest)) {
    certainty = 'after';
    rest = rest.replace(/\s*-$/, '');
  }

  const read = readTwoEras(rest, isBc) || readCenturies(rest, isBc) || readYears(rest, isBc);
  if (!read) return failure(original);
  let { earliest, latest } = read;
  let kind = read.isCentury ? 'century' : earliest === latest ? 'exact' : 'range';
  if (certainty === 'circa') kind = 'circa';
  // "Before the 2nd c." ends where that century begins, and "after the 4th c. BC" begins where it ends.
  if (certainty === 'after') { if (read.isCentury) earliest = latest; latest = null; kind = 'open'; }
  if (certainty === 'before') { if (read.isCentury) latest = earliest; earliest = null; kind = 'open'; }
  if (earliest !== null && latest !== null && earliest > latest) return failure(original);
  return { ok: true, dating: { text: original, earliest, latest, certainty: kind } };
}

function failure(text) {
  // "1806-1812, 1857": the years Grimm's tales were written, and a revision. The box takes one dating.
  const parts = text.split(/[,;]|\s+and\s+/).filter(part => /\d{3,4}/.test(part));
  if (parts.length > 1) {
    return {
      ok: false,
      problem: `Two dates: type only the first edition's here (Grimm's tales: 1812–15), or when it was written if it was not printed in the author's lifetime. A later revision goes in "Revised later?", under the box.`,
    };
  }
  return {
    ok: false,
    problem: `Could not read "${text}" as a date. Forms that work: 1689, c. 397, 397–400, 4th c. BC, early 2nd c., after 1517.`,
  };
}

// "4th c.", "early 2nd c.", "4th–5th c.", "late 4th–early 5th c."
function readCenturies(text, isBc) {
  const one = new RegExp(`^${THIRD}${ORDINAL}\\s*${CENTURY_WORD}$`);
  const two = new RegExp(`^${THIRD}${ORDINAL}(?:\\s*${CENTURY_WORD})?\\s*-\\s*${THIRD}${ORDINAL}\\s*${CENTURY_WORD}$`);
  let match = text.match(one);
  if (match) {
    const span = centurySpan(Number(match[2]), match[1], isBc);
    return span && { ...span, isCentury: true };
  }
  match = text.match(two);
  if (match) {
    const first = centurySpan(Number(match[2]), match[1], isBc);
    const second = centurySpan(Number(match[4]), match[3], isBc);
    if (!first || !second) return null;
    return { earliest: Math.min(first.earliest, second.earliest), latest: Math.max(first.latest, second.latest), isCentury: true };
  }
  return null;
}

/**
 * The years of a century, or of its early, middle or late third.
 * The 2nd century is 101–200; the 4th century BC is 400–301 BC (-400 to -301).
 */
export function centurySpan(century, third, isBc) {
  if (!century || century < 1) return null;
  const start = isBc ? -century * 100 : (century - 1) * 100 + 1;
  const end = start + 99;
  // Thirds: 33, 33 and 34 years, so the 2nd century is 101–133, 134–166, 167–200.
  if (third === 'early') return { earliest: start, latest: start + 32 };
  if (third === 'mid') return { earliest: start + 33, latest: start + 65 };
  if (third === 'late') return { earliest: start + 66, latest: end };
  return { earliest: start, latest: end };
}

// A span whose first end names its own era: "43 bc - 17" (Ovid's lifetime),
// "479 bc - 55 bc", "5th c. bc - 4th c. bc". The era written at the very end has
// been taken off, so the caller says whether it was BC. Each end is read whole:
// "479 bc - 55 bc" ends in 55 BC, where "479-55 bc" ends in 455 BC.
function readTwoEras(text, endsInBc) {
  const match = text.match(/^(.+?)\s*\b(b\.?\s?c\.?\s?e?|a\.?\s?d|c\.?\s?e)\.?\s*-\s*(.+)$/);
  if (!match) return null;
  const readEnd = (end, isBc) => readCenturies(end, isBc) || readYears(end, isBc);
  const first = readEnd(match[1], match[2].startsWith('b'));
  const last = readEnd(match[3], endsInBc);
  if (!first || !last) return null;
  return { earliest: first.earliest, latest: last.latest, isCentury: first.isCentury && last.isCentury };
}

// "1689", "397-400", "1530-59", "397/398", "500-450" (BC), "399-95" (BC)
function readYears(text, isBc) {
  const match = text.match(/^(\d{1,4})(?:\s*[-/]\s*(\d{1,4}))?$/);
  if (!match) return null;
  // "3/1945", "05-1944": a month and a year, not the years 3 to 1945.
  if (match[2] && match[2].length === 4 && (Number(match[1]) <= 12 || match[1][0] === '0') && !isBc) return null;
  const first = Number(match[1]);
  let second = match[2] === undefined ? first : Number(match[2]);
  // "1530-59": the second year borrows the first year's leading digits. BC years
  // count down, so "399-95 BC" is 399 to 395 BC, the second year the smaller.
  if (match[2] && match[2].length < match[1].length && second < first) {
    const borrowed = Number(match[1].slice(0, match[1].length - match[2].length) + match[2]);
    if (isBc ? borrowed < first : borrowed >= first) second = borrowed;
  }
  if (first === 0 || second === 0) return null;
  if (isBc) {
    // BC ranges are written from the older year: "500-450 BC".
    return { earliest: -Math.max(first, second), latest: -Math.min(first, second) };
  }
  return { earliest: first, latest: second };
}

/**
 * Write one year for display.
 * @param {number} year negative for BC
 * @param {'AD'|'CE'} style
 */
export function formatYear(year, style = 'AD') {
  if (year < 0) return `${-year} ${style === 'CE' ? 'BCE' : 'BC'}`;
  return String(year);
}

/**
 * Write a span of years for display: "397–400", "400–301 BC", "50 BC – 70".
 * An era is added to positive years only when the span starts in BC.
 */
export function formatYearRange(earliest, latest, style = 'AD') {
  if (earliest === null && latest === null) return '';
  if (earliest === null) return 'before ' + formatYear(latest, style);
  if (latest === null) return 'after ' + formatYear(earliest, style);
  if (earliest === latest) return formatYear(earliest, style);
  if (earliest < 0 && latest < 0) {
    // "479–55 BC" would read as 479 to 455, as "399–95 BC" does: such a span names the era twice.
    const [from, to] = [String(-earliest), String(-latest)];
    const shortened = to.length < from.length && Number(from.slice(0, from.length - to.length) + to) < -earliest;
    return shortened ? `${formatYear(earliest, style)} – ${formatYear(latest, style)}` : `${from}–${to} ${style === 'CE' ? 'BCE' : 'BC'}`;
  }
  if (earliest < 0) return `${formatYear(earliest, style)} – ${style === 'CE' ? '' : 'AD '}${latest}${style === 'CE' ? ' CE' : ''}`;
  return `${earliest}–${latest}`;
}

/**
 * Write a dating for display. AD datings show as typed; BC datings are written
 * again from their years, so the AD / CE setting applies, keeping "c." on a
 * circa dating ("c. 413 BC", not "413 BC").
 * @param {{ text: string, earliest: number|null, latest: number|null, certainty: string }} dating
 * @param {'AD'|'CE'} style
 */
export function formatDating(dating, style = 'AD') {
  if (dating.earliest === null || dating.earliest >= 0) return dating.text;
  const years = formatYearRange(dating.earliest, dating.latest, style);
  return dating.certainty === 'circa' ? `c. ${years}` : years;
}

/** The working dating of a work: the one marked working, or else the first that is not a revision. */
export function workingDating(work) {
  const datings = work.datings || [];
  return datings.find(dating => dating.working) || datings.find(dating => !isRevised(dating)) || null;
}

/**
 * Whether a dating is the final revised edition of a work its author kept
 * revising (Grimm's tales, rev. 1857; format 7). It is kept beside the first
 * edition's dating, is never the working dating, and is no second opinion.
 */
export function isRevised(dating) {
  return Boolean(dating) && dating.kind === 'revised';
}

/**
 * A work's opinions of when it was written: its datings without the revision.
 * A work with two or more of these is a disputed work.
 */
export function opinionsOf(work) {
  return (work.datings || []).filter(dating => !isRevised(dating));
}

/** A work's final revised edition, or null. */
export function revisedDating(work) {
  return (work.datings || []).find(isRevised) || null;
}

/**
 * What is wrong with a final revised edition as typed beside a first date:
 * a date that cannot be read, or a revision with no first date.
 * @param {string} first the first date as typed
 * @param {string} revised the final edition's date as typed
 * @returns {string} empty when nothing is wrong
 */
export function revisionProblem(first, revised) {
  const typed = String(revised ?? '').trim();
  if (!typed) return '';
  const read = parseDating(typed);
  if (!read.ok) return `Final edition: ${read.problem}`;
  return String(first ?? '').trim() ? '' : NEEDS_FIRST_DATE;
}

export const NEEDS_FIRST_DATE = 'A final edition\'s year needs the first edition\'s date too (Grimm\'s tales: 1812–15, revised 1857).';

/**
 * A work's date for display: its working dating, and its revision after it,
 * "1812–15; rev. 1857" (PLAN.md, "Which date is the working date").
 * @returns {string} empty when the work has no dating
 */
export function formatWorkDate(work, style = 'AD') {
  const working = workingDating(work);
  if (!working) return '';
  const revised = revisedDating(work);
  return revised ? `${formatDating(working, style)}; rev. ${formatDating(revised, style)}` : formatDating(working, style);
}

/**
 * The year a work sorts by: its own sort year if a person set one, else the
 * earliest year of its working dating (or the latest, for "before" datings).
 * @returns {number|null}
 */
export function sortYearOf(work) {
  if (typeof work.sortYear === 'number') return work.sortYear;
  const dating = workingDating(work);
  if (!dating) return null;
  return dating.earliest ?? dating.latest;
}
