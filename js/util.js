// Small, dependency-free helpers: DOM lookup, text, numbers and dates.
import { LBS_PER_KG } from './config.js';

export const $ = id => document.getElementById(id);

// Exercise names match regardless of case, extra spaces or hyphens: "Pull-up" = "pull up".
// Looked up thousands of times per screen, so results are remembered.
const keys = new Map();
export function exKey(name) {
  name = String(name || '');
  let key = keys.get(name);
  if (key === undefined) {
    key = name.trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
    if (keys.size > 5000) keys.clear();
    keys.set(name, key);
  }
  return key;
}

export const round1 = v => Math.round(v * 10) / 10;
export const roundTo = (v, step) => Math.round(v / step) * step;
// A typed value as a number; empty = NaN rather than 0.
export const num = v => (v === '' || v === null || v === undefined ? NaN : Number(v));
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const entries = n => (n === 1 ? 'entry' : 'entries');
export const cap = s => s[0].toUpperCase() + s.slice(1);
export const stepFor = unit => (unit === 'kg' ? 2.5 : 5);
// n steps up or down from v, landing on whole steps: with a step of 5, one up
// from 187.5 is 190 and one down is 185. n = 0 leaves v alone. origin shifts the
// steps: a weight stack of 10, 25, 40… has step 15 and origin 10.
export function stepBy(v, n, step, origin = 0) {
  if (!n) return v;
  const at = (v - origin) / step, base = n > 0 ? Math.floor(at + 1e-9) : Math.ceil(at - 1e-9);
  return Math.round((origin + (base + n) * step) * 100) / 100;
}
export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function convertWeight(value, from, to) {
  if (from === to || value === null) return value;
  return to === 'lbs' ? value * LBS_PER_KG : value / LBS_PER_KG;
}
export function formatWeight(v, unit) {
  return v === null || !Number.isFinite(v) ? '—' : `${round1(v).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${unit}`;
}

// Dates are stored as local "YYYY-MM-DD" strings.
export const localDateStr = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const parseDate = s => new Date(s + 'T00:00:00');
// A real calendar date in that form ("2026-02-31" isn't).
export function isDateStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parseDate(s);
  return !Number.isNaN(d.getTime()) && localDateStr(d) === s;
}
export const weekday = s => parseDate(s).toLocaleDateString(undefined, { weekday: 'long' });
export const longDate = s => parseDate(s).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
export function shortDate(s) {
  const d = parseDate(s), sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' });
}
export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return localDateStr(d);
}
// The 7-day window used for weekly goals: today and the 6 days before.
export function lastSevenDays() {
  const start = new Date();
  start.setDate(start.getDate() - 6);
  return { from: localDateStr(start), to: localDateStr(new Date()) };
}
export const sortNewest = (a, b) => b.date.localeCompare(a.date) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
