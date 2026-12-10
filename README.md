# Workout Log

A small, phone-friendly workout tracker. It stores workout entries in the browser on the device; there is no account, server, or database.

## Features
- Log an exercise, date, weight unit, and as many sets as needed.
- Record weight and reps for each set.
- See the most recent entry for an exercise while logging.
- Browse and filter workout history.
- Export a JSON backup and import it later.
- Installable as a home-screen web app on supported phones.

## Publish with GitHub Pages
1. Sign in to GitHub and create a **new public repository** named `workout-log`.
2. Upload `index.html`, `manifest.json`, `sw.js`, and this `README.md` to the repository's root.
3. Open the repository's **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Choose branch **main** and folder **/(root)**, then Save.
6. Wait for GitHub Pages to publish. Your app URL will look like:
   `https://YOUR-USERNAME.github.io/workout-log/`

## Add it to your phone
- **iPhone:** Open the published URL in Safari → Share → Add to Home Screen.
- **Android:** Open the URL in Chrome → menu (⋮) → Add to Home screen / Install app.

## Backups and privacy
Data is saved in that browser's local storage. It does not automatically sync to another phone or browser. Export a backup from the **Backup** tab regularly. Store the `.json` file somewhere safe. To restore, open the app on the device and use **Import backup file**.

Clearing browser website data may erase the workout history. Private/incognito browsing may not retain it.
