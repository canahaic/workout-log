// Backup (in Settings): export, import (merge) and delete all.
import { MUSCLE_IDS } from './config.js';
import { $, entries } from './util.js';
import { workouts, settings, normalizeSettings, setWorkouts, saveWorkouts, saveSettings } from './store.js';
import { toast } from './ui.js';

function exportBackup() {
  const payload = { app: 'Workout Log', version: 4, exportedAt: new Date().toISOString(), workouts, settings };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `workout-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// Merges a backup into this device: new entries are added (matched by id),
// and its exercise settings and goals only fill in what this device lacks.
async function importBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const incoming = Array.isArray(data) ? data : data.workouts;
    if (!Array.isArray(incoming)) throw new Error('This file does not look like a Workout Log backup.');
    const seen = new Set(workouts.map(w => w.id));
    let added = 0;
    incoming.forEach(w => {
      if (!w?.id || seen.has(w.id) || typeof w.exercise !== 'string' || !Array.isArray(w.sets)) return;
      workouts.push({ ...w, isDeload: !!w.isDeload, sore: !!w.sore });
      seen.add(w.id);
      added++;
    });
    if (data.settings) {
      const inc = normalizeSettings(data.settings);
      Object.entries(inc.exercises).forEach(([k, p]) => { settings.exercises[k] ||= p; });
      MUSCLE_IDS.forEach(m => { settings.goals[m] ||= inc.goals[m]; });
      saveSettings({ quiet: true });
      MUSCLE_IDS.forEach(m => { $('goal-' + m).value = settings.goals[m]; });
    }
    saveWorkouts();
    alert(`Backup imported. ${added} new ${entries(added)} added.`);
  } catch (err) {
    alert('Could not import backup: ' + err.message);
  }
  e.target.value = '';
}

function deleteAll() {
  if (!confirm('Permanently delete all workout data stored in this browser? Export a backup first if you may need it.')) return;
  setWorkouts([]);
  saveWorkouts();
  toast('All workout data deleted');
}

export function initBackup() {
  $('exportBtn').addEventListener('click', exportBackup);
  $('importFile').addEventListener('change', importBackup);
  $('deleteAll').addEventListener('click', deleteAll);
}
