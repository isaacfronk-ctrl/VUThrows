# LiftLog V8 installation

## Update an existing GitHub Pages installation

1. Export a full JSON backup from LiftLog Settings.
2. Download and unzip `LiftLog_V8.zip`.
3. Open the GitHub repository that currently hosts LiftLog.
4. Select **Add file → Upload files**.
5. Upload every file from inside the unzipped folder.
6. Commit directly to the `main` branch.
7. Open the repository's **Actions** tab and wait for the Pages deployment to finish.
8. Open the published site in Safari and refresh it.

LiftLog V8 keeps the existing local browser database and migrates V2–V6 data automatically. The backup is still recommended before every update.

## Add it to an iPhone Home Screen

1. Open the GitHub Pages address in Safari.
2. Tap **Share**.
3. Select **Add to Home Screen**.
4. Tap **Add**.

## Refreshing a cached older version

The app is designed to replace its offline cache automatically. If an old version remains:

1. Close the Home Screen app.
2. Open the regular website in Safari and refresh it.
3. Reopen the Home Screen app.
4. As a last resort, remove the Home Screen icon and add it again.

Do not clear all Safari website data unless you have exported a backup, because the training database is stored locally on the device.
