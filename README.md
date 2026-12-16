# Workout Log

A small, phone-friendly workout tracker. It stores workout entries in the browser on the device; there is no account, server, or storing of your data.

## Features
- Log one exercise at a time, one set at a time: drag the weight ruler (or tap the number to type), tap reps ±, then **Log set**. Sets are prefilled from last time.
- Three kinds of exercise, set per exercise in **Settings → Exercises**:
  - **Weight × reps**: the usual.
  - **Bodyweight** (pull-ups, dips, push-ups…): log added weight (0 = bodyweight, negative = assisted) and reps. Your bodyweight (asked once, optional, also in **Settings → Training**) is saved with each entry so strength estimates stay fair as it changes; leaving it blank still logs.
  - **Timed hold** (planks, wall sits…): log seconds, with optional added weight. **Start hold** gives a get-ready countdown (adjustable in **Settings → Training**), then counts down from your target, flashes at zero and keeps counting into overtime until you stop. Stopping past zero fills in the target, with a "+N s over" button to add the extra; stopping early fills in the time you held.
  - Unilateral exercises can be marked **one side at a time**, so sets read "per side".
- **Finish** names the exercise ("Finish Bench Press") and shows how many sets you've logged. If the set on screen has values you entered but haven't logged, it asks whether to log it first.
- Both numbers have dials: drag the weight ruler or the reps/seconds ruler. Each step clicks with a short tick sound and a small vibration (both can be turned off in **Settings → Preferences**).
- Supersets: **⋯ → Superset with…** picks a second exercise. Logging a set switches to the other one; rest starts after each round. The small ⇄ key by the title switches by hand, and Finish saves both.
- Notes, supersets, changing and discarding the exercise are all in the **⋯** menu.
- The screen stays on while the rest timer or a hold is running.
- Swipe the week strip on Today for previous weeks. On today, a faint suggestion shows what to do next, based on what you've done today and which muscles are behind on their weekly goal; tap it to start that exercise.
- Tap the summary on the Progress tab to sort muscles by most or least progress (remembered).
- Built for one thumb: everything you touch often sits at the bottom of the screen: the four tabs (Train, Progress, History, Settings), back and minimize keys, and the exercise picker's filters, search and close button. Panels and the rest timer also close with a swipe down.
- Seven themes in **Settings → Preferences**: Teal, Black (AMOLED), Light, Desktop '95, Aerobics, Pocket LCD and Chrome.
- Progress is judged against your best estimated 1RM from the last few weeks (4 by default, **Settings → Training**), not just last time. Fresh sessions are compared with fresh ones, and an exercise done after other work for the same muscle that day with similar sessions. This drives the glowing + buttons, the hints and stall tracking.
- Celebrations: a small one when a set beats your recent best, a big one for a new all-time best. Charts show every session and ring your all-time best.
- Backups: a "Back up now" reminder on Today every 7 days (adjustable) opens your phone's share menu, so you can save the backup file to Drive, email or Files. The app also keeps a snapshot of your workouts on the phone each day for the last 14 days, to undo mistakes (**Settings → Backup & data**).
- Rest timer starts after each set (adjustable in **Settings → Training**, or off) and vibrates when rest is over.
- Today screen: the day's workout, this week at a glance, and the working sets each muscle got that day, with a bar showing that day's share of its weekly goal. Weight moved and new PRs can be switched on in **Settings → Preferences**.
- An exercise in progress belongs to the day you started it; the main button becomes **Resume** until you finish or discard it.
- Adding an exercise suggests what you did next the last time, then your usual exercises for the day's muscle group.
- Notes: the pen button while logging adds a note to that exercise. Days with notes show a Notes button on Today and in History.
- Backing out of the rest timer keeps it running as a small timer you can tap to reopen.
- Progressive-overload encouraged: a + button glows when increasing rep or weight would push your estimated 1RM past your last regular session.
- Per-muscle progress tracking: counts consecutive training days without improvement (heavier, more reps, or a higher estimated 1RM) across each muscle group. After an adjustable number of sessions (2–6) it suggests a progression (one more rep, or a weight step).
- Per-muscle soreness tracking: Suggests a deload after an adjustable sore streak (2–4 sessions); adjusts weight accordingly.
- Exercises link to its ExRx.net page. You can set your own link in custom exercises or modify existing.
- Rename, merge or delete exercises in **Settings → Exercises** (renaming updates every logged entry; deleted library exercises can be restored).
- Fix mistakes in past entries: **Edit** in History changes the exercise, date, unit, sets, working-set tags, soreness or deload flag.
- History groups the day's exercises into one workout titled with the weekday and main muscle group (e.g. "Monday - Legs"); tap a day to see sets.
- Estimated 1RM progress graphs for every exercise, filterable by typing.
- 14 tracked muscle groups (chest, front/side/rear delts, lats, upper back, biceps, triceps, forearms, abs, quads, hamstrings, glutes, calves).
- Each exercise has up to two primary muscles and any number of secondary muscles. A working set counts as 1 set for each primary muscle and ½ set for each secondary muscle (fractional counting, Pelland et al., *Sports Medicine*, 2026).
- Built-in library of ~100 common exercises with default muscle groups, searchable by name or muscle group (e.g. "chest", "delts", "legs"); edit any of them or add your own in **Settings → Exercises**.
- Weekly working-set goals per muscle (research suggests roughly 10–20 sets per muscle per week), with a live countdown while logging and a small celebration when you hit one.
- Export/import a JSON backup (workouts, muscle groups and goals).
- Installable as a home-screen web app on supported phones.

## Project structure
The app is plain HTML, CSS and JavaScript modules: no build step, no dependencies.

```
index.html          page markup only (no inline styles or scripts)
css/style.css       all styles, plus the Teal, Black (AMOLED) and Light themes
css/themes.css      Desktop '95, Aerobics, Pocket LCD and Chrome themes (fonts, buttons, motion)
sw.js               service worker: offline support and auto-update
js/
  theme-boot.js     applies the saved theme before first paint
  app.js            entry point: navigation, re-rendering, start-up
  config.js         storage keys, options, the 14 muscles, exercise library
  util.js           small helpers (text, numbers, dates)
  library.js        built-in library lookups, cleaning muscle settings
  store.js          workouts + settings: load, save, change notifications
  exercises.js      muscle profiles, search, ExRx links, rename/merge/delete
  analysis.js       1RM math, weekly sets, stall and soreness tracking
  ui.js             toast, celebration, progress bars
  log.js            Train tab: Today, set-by-set logging, rest timer, picker, drafts, saving
  history.js        History and the past-entry editor
  charts.js         Estimated 1RM graphs on the Progress tab
  settings.js       Settings screen and the exercise editor
  backup.js         export / import / delete all (in Settings)
```

Data flows one way: screens change `store.js`, which saves to the browser and notifies `app.js`, which re-renders. Because the scripts are ES modules, open the app through a web server (e.g. GitHub Pages, or `python3 -m http.server`) rather than by double-clicking `index.html`.

## Add it to your phone
- **iPhone:** Open the published URL in Safari → Share → Add to Home Screen.
- **Android:** Open the URL in Chrome → menu (⋮) → Add to Home screen / Install app.

## Backups and privacy
Data is saved in that browser's local storage. It does not automatically sync to another phone or browser. Export a backup regularly from **Settings → Backup & data**. Backups include workouts, your exercise muscle settings and weekly goals. Store the `.json` file somewhere safe. To restore, open the app on the device and use **Import backup** in the same section.

Clearing browser website data may erase the workout history. Private/incognito browsing may not retain it.

