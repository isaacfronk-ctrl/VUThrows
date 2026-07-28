# LiftLog V10 installation

## Update GitHub Pages

1. In the current LiftLog app, open **Settings** and export a full backup.
2. Unzip `LiftLog_V10.zip`.
3. Open the GitHub repository that publishes LiftLog.
4. Upload every file located inside the unzipped folder.
5. Commit the files to the publishing branch, normally `main`.
6. Wait for GitHub Pages to finish deploying.
7. Refresh the published site.

Because LiftLog is an offline-capable web app, a previous service worker may briefly display V9. On iPhone, close the Home Screen app, open the site in Safari, refresh it, and then reopen the installed app.

## Data compatibility

V10 keeps the same browser storage key and automatically migrates existing V2–V9 data. The update does not intentionally delete workouts, practices, plans, goals, readiness logs, settings, or drafts.

## First check after updating

Start a planned session and verify that:

- the ⚡ Warm-Up / Cooldown button appears beside the rest timer;
- a recommended warm-up opens before the session clock starts;
- the warm-up can advance, pause, skip, and complete;
- Power Clean appears while cycling the lettered Power movement;
- the Cooldown button opens guided mobility programs.
