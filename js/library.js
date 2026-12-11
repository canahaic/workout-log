// Built-in library lookups and muscle-profile cleaning (no app state).
import { LIBRARY, EXRX_BASE, MUSCLE_IDS } from './config.js';
import { exKey } from './util.js';

const index = new Map(); // exKey(any name or alias) → { name, primary, secondary, url }
LIBRARY.forEach(([names, primary, secondary, path]) => {
  const entry = { name: names[0], primary, secondary, url: path ? EXRX_BASE + path : '' };
  names.forEach(n => index.set(exKey(n), entry));
});

export const LIBRARY_NAMES = LIBRARY.map(([names]) => names[0]);
export const libraryDefault = name => index.get(exKey(name)) || null;
// True for the library's own entry (not an alias such as "barbell bench press").
export const isLibraryEntry = key => exKey(libraryDefault(key)?.name) === key;

export const cleanUrl = u => (/^https?:\/\/\S+$/i.test(String(u || '').trim()) ? String(u).trim() : '');

// Valid muscles only, at most two primaries, no muscle listed twice.
export function cleanProfile(p, name) {
  const valid = list => [...new Set((Array.isArray(list) ? list : []).filter(m => MUSCLE_IDS.includes(m)))];
  const primary = valid(p?.primary).slice(0, 2);
  const secondary = valid(p?.secondary).filter(m => !primary.includes(m));
  const profile = { name: String(p?.name || name || '').trim(), primary, secondary };
  const url = cleanUrl(p?.url);
  if (url) profile.url = url;
  return profile;
}

export function sameMuscles(a, b) {
  const norm = p => `${[...p.primary].sort()}|${[...p.secondary].sort()}`;
  return norm(a) === norm(b);
}
