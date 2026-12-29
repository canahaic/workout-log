# Workout Log

A small, phone-friendly workout tracker. It stores workout entries in the browser on the device; there is no account, server, or storing of your data.

## Features
- Log one exercise at a time, one set at a time: drag the weight ruler (or tap the number to type), tap reps ±, then **Log set**. Sets are prefilled with the next step from last time: one more rep, or more weight once your sets reach the top of their rep range.
- Three kinds of exercise, set per exercise in **Settings → Exercises**:
  - **Weight × reps**: the usual.
  - **Bodyweight** (pull-ups, dips, push-ups…): log added weight (0 = bodyweight, negative = assisted) and reps. Your bodyweight (asked once, optional, also in **Settings → Training**) is saved with each entry so strength estimates stay fair as it changes; leaving it blank still logs.
  - **Timed hold** (planks, wall sits…): log seconds, with optional added weight. **Start hold** gives a get-ready countdown (adjustable in **Settings → Training**), then counts down from your target, flashes at zero and keeps counting into overtime until you stop. Stopping past zero fills in the target, with a "+N s over" button to add the extra; stopping early fills in the time you held.
  - Unilateral exercises can be marked **one side at a time**, so sets read "per side".
- Sets sit in one row at the top (W = warm-up); tap one to change it. **Finish** shows how many sets you've logged. If the set on screen has values you entered but haven't logged, it asks whether to log it first.
- Both numbers have dials: drag the weight ruler or the reps/seconds ruler. Each step clicks with a short tick sound and a small vibration (both can be turned off in **Settings → Preferences**).
- Supersets: **⋯ → Superset with…** picks a second exercise. Logging a set switches to the other one; rest starts after each round. The small ⇄ key by the title switches by hand, and Finish saves both.
- Notes, supersets, changing and discarding the exercise are all in the **⋯** menu.
- Left open overnight, the app moves on to the new day (a workout that runs past midnight stays together). Changing the weight unit converts the exercise you're logging.
- The screen stays on while the rest timer or a hold is running.
- The days run along the top: swipe through the weeks (a dot = you trained), tap a day to open it, tap the month to jump to any date, and **Today** brings you back. Below, each muscle shows what that day added and its 7-day total.
- **Weekly sets over time** on the Progress tab graphs each muscle's rolling 7-day sets. Tap a muscle to turn its line on or off (up to 6 at a time), drag along the graph to read any day, and pick how far back it goes. Four weeks shows every day; longer ranges show one point a week. Your choice is remembered.
- The small tick on each weekly bar marks where it will end once your oldest sets leave the 7-day count; the line under it says how many and when. No tick means the bar stays full or empties.
- Tap the summary on the Progress tab to sort muscles by most or least progress (remembered).
- Built for one thumb: everything you touch often sits at the bottom of the screen: the four tabs (Train, Progress, History, Settings), back and minimize keys, and the exercise picker's filters, search and close button. Panels and the rest timer also close with a swipe down.
- Seven themes in **Settings → Preferences**: Teal, Black (AMOLED), Light, Desktop '95, Aerobics, Pocket LCD and Chrome.
- Suggestions and progress use *comparable* sessions: ones at a similar point in a workout, by how many sets the muscle had already done that day and whether it's a repeat of the same exercise. Heavy bench at the start and a tired set at the end each have their own weights, reps and best, whether you log them as two entries or as back-off sets in one.
- Order counts. The app learns how much weaker you are on a lift after other work for its muscles (including helpers, like the biceps in a row), starting from a modest 10% and moving toward your own numbers. A lift done at a new point in a workout gets a lowered target to begin with, a weak set while tired never lowers what's asked of you fresh, and getting stronger at one point raises the target at the other.
- Every set is saved with the target it had. The plan and the progress tracking use the same yardstick, so reaching your target never counts as getting weaker.
- Progress is judged against your best comparable session from the last few weeks (4 by default, **Settings → Training**). This drives the glowing + buttons, the hints and stall tracking. One off day is skipped, and a weaker session after much shorter rests isn't counted as a dip.
- Rep ranges follow what you usually do, or set your own per exercise, with a separate one for later in a workout and a weight step (**Settings → Exercises**). Weight stacks that go up in 15 lb jumps are noticed from your log, so suggestions and the +/- buttons land on weights the machine has.
- Miss a set by 2 or more reps and it offers a lighter weight for the rest.
- Time spent is recorded while you log: total, about how much was lifting and resting, and the average rest per exercise (Today and History). Tap **Start set** after resting to time a set; otherwise its length is estimated from the reps.
- Celebrations: a small one when a set beats your recent best, a big one for a new all-time best. Charts show every session and ring your all-time best.
- Backups: a "Back up now" reminder on Today every 7 days (adjustable) opens your phone's share menu, so you can save the backup file to Drive, email or Files. The app also keeps a snapshot of your workouts on the phone each day for the last 14 days, and one right before importing, restoring or deleting everything, to undo mistakes (**Settings → Backup & data**).
- Rest timer starts after each set (adjustable in **Settings → Training**, or off) and vibrates when rest is over.
- Today screen: the day's workout, this week at a glance, and the working sets each muscle got that day, with a bar showing that day's share of its weekly goal. Weight moved and new PRs can be switched on in **Settings → Preferences**.
- An exercise in progress belongs to the day you started it; the main button becomes **Resume** until you finish or discard it.
- **Up next** plans today from your training split (**Settings → Training**): full body, upper / lower, push / pull / legs, push / pull / legs / upper / lower, Arnold (chest + back / shoulders + arms / legs), one muscle group a day, or no fixed plan. Upper / lower and push / pull / legs can alternate focus days (chest or shoulders, upper back or lats, quads or hamstrings). Each workout is saved with the day it was, and what you do can still change it; older days are recognized from your log. Next up is the one you trained longest ago. Exercises are picked by what you usually do on that kind of day and which muscles are short of their weekly goal, half and half, and update after every exercise. Weekly goals are shared out over the days you train each muscle: when your usual exercises fall short of today's share, the plan adds one of your exercises or a set. If a goal can't fit the days you train, the goals in Settings say so. Catching up on a muscle in one big day doesn't switch it off for the rest of the week: Progress fades the sets that are about to drop out of the 7-day count and says how many to do before then, the plan keeps suggesting a normal share, and the extra sets aren't copied into your next session. Tap the day's name to pick another.
- Notes: the pen button while logging adds a note to that exercise. Days with notes show a Notes button on Today and in History.
- Backing out of the rest timer keeps it running as a small timer you can tap to reopen. It also survives the phone closing the app.
- Progressive-overload encouraged: a + button glows when increasing rep or weight would push your estimated 1RM past your recent best.
- Per-muscle progress tracking: counts consecutive training days without improvement (heavier, more reps, or a higher estimated 1RM) across each muscle group. After an adjustable number of sessions (2–6) it suggests a progression (one more rep, or a weight step).
- Deloads: suggested when a muscle gets weaker two sessions in a row, or stays sore (2–4 sessions, adjustable) without improving. A deload is half the sets, about 10% lighter, at the same reps. While a muscle is on one, nothing nudges you to do more sets for it.
- Exercises link to its ExRx.net page. You can set your own link in custom exercises or modify existing.
- Rename, merge or delete exercises in **Settings → Exercises** (renaming updates every logged entry; deleted library exercises can be restored).
- Fix mistakes in past entries: **Edit** in History changes the exercise, date, unit, sets, working-set tags, soreness or deload flag.
- History groups the day's exercises into one workout titled with the weekday and main muscle group (e.g. "Monday - Legs"); tap a day to see sets.
- Estimated 1RM progress graphs for every exercise, filterable by typing. The estimate uses Epley's formula; reps past 12 add only a little, because estimates from high-rep sets are unreliable.
- 14 tracked muscle groups (chest, front/side/rear delts, lats, upper back, biceps, triceps, forearms, abs, quads, hamstrings, glutes, calves).
- Each exercise has up to two primary muscles and any number of secondary muscles. A working set counts as 1 set for each primary muscle and ½ set for each secondary muscle (fractional counting, Pelland et al., *Sports Medicine*, 2026).
- Built-in library of ~190 exercises with default muscle groups, based on ExRx's target and assisting muscles and published studies, searchable by name or muscle group (e.g. "chest", "delts", "legs"); edit any of them or add your own in **Settings → Exercises**.
- Weekly working-set goals per muscle (research suggests roughly 10–20 sets per muscle per week), with a 4-week average beside the 7-day count, a live countdown while logging and a small celebration when you hit one.
- Export/import a JSON backup (workouts, muscle groups and goals).
- Installable as a home-screen web app on supported phones; works offline.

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
  records.js        checks entries from storage and backups, merges two tabs' changes
  store.js          workouts + settings: load, save, change notifications
  exercises.js      muscle profiles, search, ExRx links, rename/merge/delete
  timing.js         set, rest and total time
  analysis.js       1RM math, weekly sets, finding comparable sessions
  plan.js           what to lift next: rep ranges, progression, deload sets
  recovery.js       stalls, dips, soreness and when to deload, per muscle
  ui.js             toast, celebration, progress bars
  today.js          Today screen: the day, week strip, muscles, exercise list
  split.js          training splits: recognizing days, the rotation
  suggest.js        the day's plan: habit and weekly goals combined
  log.js            logging set by set, supersets, drafts, saving
  picker.js         the exercise picker
  rest.js           rest timer
  hold.js           timed holds
  history.js        History and the past-entry editor
  charts.js         Estimated 1RM graphs on the Progress tab
  setschart.js      weekly sets per muscle over time, on the Progress tab
  settings.js       Settings screen and the exercise editor
  backup.js         export / import / snapshots / delete all (in Settings)
tests/              open /tests/ in a browser to run them
```

Data flows one way: screens change `store.js`, which saves to the browser and notifies `app.js`, which re-renders. Because the scripts are ES modules, open the app through a web server (e.g. GitHub Pages, or `python3 -m http.server`) rather than by double-clicking `index.html`.

### Tests
Open `/tests/` on your local server (`http://localhost:8000/tests/`). They run the real logging screens against a pretend, in-memory storage, so they never touch your own workouts.

### Publishing an update
Just publish the files. The app opens from its saved copy, checks for changes in the background and switches over when no exercise is open. Only when you add or remove a file: update the `APP_FILES` list in `sw.js` and raise the number in `APP_CACHE`.

## Add it to your phone
- **iPhone:** Open the published URL in Safari → Share → Add to Home Screen.
- **Android:** Open the URL in Chrome → menu (⋮) → Add to Home screen / Install app.

## Backups and privacy
Data is saved in that browser's local storage. It does not automatically sync to another phone or browser. Export a backup regularly from **Settings → Backup & data**. Backups include workouts and all your settings. Importing adds what's missing; your preferences (theme, unit…) are only taken from the backup on a device with nothing logged yet. Store the `.json` file somewhere safe. To restore, open the app on the device and use **Import backup** in the same section.

Clearing browser website data may erase the workout history. Private/incognito browsing may not retain it.

