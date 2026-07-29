# LiftLog V11 Installation

LiftLog V11 is a static offline-first web app. Upload the complete contents of the `LiftLog_V11` folder to the same GitHub Pages location used for V10.

## Update steps

1. Export a full backup from LiftLog Settings.
2. Replace the deployed V10 files with the V11 files.
3. Keep `index.html`, `app.js`, `styles.css`, `manifest.json`, `sw.js`, `.nojekyll`, and all icon files together.
4. Refresh the deployed page in Safari. The new service worker uses cache `liftlog-v11.0.0`.
5. Open **Progress** and verify that **V11 Rep-Max Algorithm** appears above Strength Progress.

Existing data remains in the same browser storage key and is normalized to schema version 11. Saved exercise maxes are included in JSON backups.
