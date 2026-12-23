// The names offered while a box is typed in.

import { namesInUse, suggestionsFor, withSuggestion } from '../suggest.js';
import { buildLibrary } from '../library.js';
import { newRecord } from '../records.js';
import { confessions, augustine, chadwick } from './samples.js';
import { same, ok } from './check.js';

const ROOMS = ['Bedroom', 'Living Room', 'Office', 'Reading Room'];
const AUTHORS = ['Augustine', 'C. S. Lewis', 'Jane Austen', 'John Calvin', 'Karl Marx', 'Leo Tolstoy', 'Martin Luther', 'Plato'];

export const tests = [
  {
    name: 'names are offered by the start of the name first, then by a later word, whatever their capitals and accents',
    fn() {
      same(suggestionsFor('o', ROOMS), ['Office']);
      same(suggestionsFor('r', ROOMS), ['Reading Room', 'Living Room']);
      same(suggestionsFor('living room', ROOMS), ['Living Room'], 'spelled apart only by its capitals');
      same(suggestionsFor('Living Room', ROOMS), [], 'already typed');
      same(suggestionsFor('ecrits', ['Écrits']), ['Écrits']);
      same(suggestionsFor('-', ROOMS), []);
    },
  },
  {
    name: 'an empty box offers a short list whole, and a long one not at all',
    fn() {
      same(suggestionsFor('', ROOMS), ROOMS);
      same(suggestionsFor('', AUTHORS), []);
      same(suggestionsFor('a', AUTHORS.concat(['Aa', 'Ab', 'Ac', 'Ad', 'Ae', 'Af'])).length, 6, 'at most six');
    },
  },
  {
    name: 'in a box of several names only the last is completed, and one already given is not offered again',
    fn() {
      same(suggestionsFor('Karl Marx; mar', AUTHORS, ';'), ['Martin Luther']);
      same(withSuggestion('Karl Marx; mar', 'Martin Luther', ';'), 'Karl Marx; Martin Luther');
      same(withSuggestion('mar', 'Martin Luther', ';'), 'Martin Luther');
      same(withSuggestion('Greek,ch', 'Christology', ','), 'Greek, Christology');
      same(suggestionsFor('Lewis, C', ['Lewis, C. S.']), ['Lewis, C. S.'], 'a comma is part of a name in a box for one');
      same(withSuggestion('Lewis, C', 'Lewis, C. S.'), 'Lewis, C. S.');
    },
  },
  {
    name: 'the names in use are gathered from books, works and copies, places level by level',
    fn() {
      const edition = { ...chadwick, publisher: 'Oxford University Press; Clarendon Press' };
      const copy = newRecord('copy', 'c0py00000021', '2026-12-23T10:00:00Z', { edition: edition.id, location: ['Home', 'Office', 'Case 2'], added: '2026-12-23' });
      const names = namesInUse(buildLibrary([confessions, augustine, edition, copy]));
      same(names.publishers, ['Clarendon Press', 'Oxford University Press']);
      same([names.location0, names.location2, names.location3], [['Home'], ['Case 2'], []]);
      ok(names.authors.includes(augustine.name) && names.languages.includes('Hebrew'));
      same(names.tags, [...confessions.tags].sort((a, b) => a.localeCompare(b)));
    },
  },
];
