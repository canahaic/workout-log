// Small, dependency-free helpers: DOM lookup, text, numbers and dates.
import { LBS_PER_KG } from './config.js';

export const $ = id => document.getElementById(id);

// Exercise names match regardless of case, extra spaces or hyphens: "Pull-up" = "pull up".
export const exKey = name => String(name || '').trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');

export const round1 = v => Math.round(v * 10) / 10;
export const roundTo = (v, step) => Math.round(v / step) * step;
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const entries = n => (n === 1 ? 'entry' : 'entries');
export const cap = s => s[0].toUpperCase() + s.slice(1);
export const stepFor = unit => (unit === 'kg' ? 2.5 : 5);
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
export const isDateStr = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const parseDate = s => new Date(s + 'T00:00:00');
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
