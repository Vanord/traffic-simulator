# Desktop app

City traffic lab as an app for Windows and Linux. It is an [Electron](https://www.electronjs.org) window round the website's own files in the folder above, so there is only one simulator to change.

- `main.js`: the window, the address `app://lab/` that serves the files, what opens outside the app, and opening a saved city (`.trafficlab`) with the app.
- `fileAssociations` in `package.json`: tells Windows that `.trafficlab` files belong to the app. Only the installer does that.
- `package.json`: the versions of the tools, and which files go into the app (`extraResources`).
- `overrides` in `package.json`: newer versions of packages that electron-builder brings along, because the ones it asks for have known security holes. They only run while the app is built and are not in the app. electron-builder 27 asks for fixed versions itself, so remove the overrides when updating to it, and check with `npm audit`.
- `test.js`: starts the built app and uses it: tries junction types, saves a file, restarts, opens that file, opens links.

## Try it

You need Node 22.12 or newer.

```
cd desktop
npm ci
npx install-electron    # downloads Electron, once
npm start               # the app with the files as they are now
npm run build           # makes the installer for this system in desktop/dist
npm test                # tests what was built; add "-- --map" to import a map too
```

## Releases

`.github/workflows/desktop.yml` builds the files when a GitHub release is published and adds them to it. The version comes from the tag, so `v1.3` becomes 1.3.0. It also runs on pull requests that change this folder, and keeps the files for two weeks under **Artifacts** on the run's page.

The app is not signed, so Windows warns about an unknown publisher. It doesn't update itself. `packElevateHelper` is off, because that small extra program is only needed for updates, and without it a virus scanner has one unsigned program less to judge.
