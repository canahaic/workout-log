# Workout Log

A small, phone-friendly workout tracker. It stores workout entries in the browser on the device; there is no account, server, or database.

## Features
- Log one exercise at a time: sets with weight and reps, a working-set tag per set, and a "felt sore" flag.
- Exercise names ignore letter case; suggestions use the spelling from your latest non-deload session.
- Progressive-overload hints: a + button glows when one tap would push your estimated 1RM past your last regular session.
- Per-muscle progress tracking: counts consecutive training days without a genuine improvement (heavier, more reps, or a higher estimated 1RM) across all of a muscle's exercises. After an adjustable number of sessions (2–6) it suggests the most promising progression (one more rep, or a weight step once you reach 12 reps), but holds off when the muscle was sore or performance dipped.
- Per-muscle soreness tracking: one observation per training day. Suggests a deload after an adjustable sore streak (2–4 sessions) or soreness in 3 of the last 4 sessions; a deload session resets it.
- Every exercise links to its ExRx.net page (history, 1RM graphs, the log screen and Settings → Exercises). You can set your own link per exercise.
- Rename, merge or delete exercises in **Settings → Exercises** (renaming updates every logged entry; deleted library exercises can be restored).
- Fix mistakes in past entries: **Edit** in History changes the exercise, date, unit, sets, working-set tags, soreness or deload flag.
- Unfinished entries are saved as you type and restored after a refresh or crash; Discard clears them.
- History groups the day's exercises into one workout titled with the weekday and main muscle group (e.g. "Monday - Legs"); tap a day to see sets.
- Estimated 1RM progress graphs for every exercise, filterable by typing.
- 14 tracked muscles (chest, front/side/rear delts, lats, upper back, biceps, triceps, forearms, abs, quads, hamstrings, glutes, calves).
- Each exercise has up to two primary muscles and any number of secondary muscles. A working set counts as 1 set for each primary muscle and ½ set for each secondary muscle (fractional counting, Pelland et al., *Sports Medicine*, 2026).
- Built-in library of ~60 common exercises with default muscles, alphabetical and searchable by name or muscle (e.g. "chest", "delts", "legs"); edit any of them or add your own in **Settings → Exercises**.
- Weekly working-set goals per muscle (research suggests roughly 10–20 sets per muscle per week), with a live countdown while logging and a small celebration when you hit one.
- Collapsible settings sections. Settings: theme (default, black AMOLED, light), weight unit, 1RM formula, and a switch to hide the live 1RM estimate.
- Export/import a JSON backup (workouts, muscle groups and goals).
- Installable as a home-screen web app on supported phones.

## Add it to your phone
- **iPhone:** Open the published URL in Safari → Share → Add to Home Screen.
- **Android:** Open the URL in Chrome → menu (⋮) → Add to Home screen / Install app.

## Backups and privacy
Data is saved in that browser's local storage. It does not automatically sync to another phone or browser. Export a backup from the **Backup** tab regularly. Backups include workouts, your exercise muscle settings and weekly goals. Store the `.json` file somewhere safe. To restore, open the app on the device and use **Import backup file**.

Clearing browser website data may erase the workout history. Private/incognito browsing may not retain it.

