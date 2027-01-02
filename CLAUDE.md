# City traffic lab

A traffic simulator that runs in the browser on real OpenStreetMap streets. People change junctions, lanes and streets, then test the plan against today's layout. Plain JavaScript, no dependencies, no build step. The website is this folder, served as it is by GitHub Pages.

## Where things are

- `sim.js`: the traffic model. `Network` builds the streets from a map plus a plan, `Demand` makes the trips, `Sim` moves the vehicles, `check` refuses plans that break the traffic, `measure` runs a test. It must not touch the page, because it also runs in workers and in Node.
- `import.js`: turns an OpenStreetMap file into a map, chooses the amount of traffic (`findFlow`), and moves a plan to a fresh copy of a map (`carryPlan`). It must not touch the page either.
- `hills.js`: loads the height of the ground for what people see: shading, slopes of streets and ramps. The traffic never uses it.
- `lang.js` and `lang/*.json`: the page in other languages. English stands in the code, the files hold the translations.
- `view.js`: draws on two canvases. It reads the simulation and never changes it.
- `app.js`: the panel, editing, tests, map downloads and saved maps.
- `index.html`: the page and all its styles. The scripts load in the order sim, import, hills, lang, view, app, and share the global `Traffic`.
- `data/`: the three built-in cities, made with the scripts in `tools/`. Don't edit them by hand.
- `desktop/`: the app for Windows and Linux, an Electron window round the same files. Nothing of the simulator is copied there. It has its own `README.md`.
- `CHANGELOG.md`: the release notes, for the people who use the page.
- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `ACCESSIBILITY.md` and the templates in `.github/`: for people who help on GitHub. Update `ACCESSIBILITY.md` when the page gets easier or harder to use with a keyboard or screen reader.
- `docs/DEVELOPMENT.md`: how each feature works, and the format of maps and plans. Read the section on a feature before changing it, and update it afterwards.
- `wiki/`: the guide for visitors, in English. `.github/workflows/wiki.yml` copies it to the GitHub wiki when it reaches `main`. Update the page on a feature when you change what people see.

## Run and test

```
python3 -m http.server          # then open http://localhost:8000
node tests/stress.js data/london.json 2400
node tests/lanes.js data/london.json
node tests/mini.js data/london.json
node tests/extra.js data/london.json
node tests/leaving.js data/london.json
node tests/roundabouts.js - data/london.json 1.6
node tests/roundabouts.js - data/paris.json 1.6
node tests/large-roundabouts.js data/london.json
node tests/enter.js data/london.json
node tests/areas.js - data/paris.json
node tests/kinds.js - data/paris.json
node tests/first-exit.js .. data/london.json
node tests/exits.js data/london.json
node tests/days.js - data/london.json
node tests/built.js data/london.json
node tests/ring-roads.js data/london.json
node tests/posts.js data/london.json
node tests/walks.js data/london.json
node tests/school.js data/london.json
node tests/whole.js data/london.json
node tests/gone.js data/london.json
node tests/moved.js data/london.json
node tests/uturn.js
node tests/levels.js data/london.json
node tests/hills.js
node tests/share.js data/london.json
node tests/lang.js
node tests/lights.js data/london.json
node tests/first.js data/london.json data/paris.json
node tests/twins.js data/london.json
node tests/edges.js data/london.json
node tests/give-way.js data/london.json
node tests/widening.js
node tests/open-road.js data/london.json
node tests/bus-only.js data/london.json
node tests/detail.js
node tests/parking.js data/london.json
node tests/reads.js
```

There is no test runner. Each script prints its counts: overlaps, `bad` and `nan` should be 0, and no line should say `FAIL`. They take up to a minute each, so run the ones for what you changed. `big.js` and `carry.js` need an imported map saved as JSON. Also open the page and try the change, because nothing tests `app.js` and `view.js`.

`lanes.js` reports 9 wrong lanes (`viol`) out of about 1,100 for `data/newyork.json`. `mini.js` reports 1 overlap for `data/london.json`. Both are known open problems, not something you broke.

## Branches and going live

- `main` is the live website: whatever is merged there is online a few minutes later. Don't open a pull request for a change against it.
- `develop` collects the changes. Start every branch from `develop` and open its pull request with `develop` as the base. GitHub suggests `main`, so set the base yourself.
- To go live, open a pull request from `develop` to `main` that lists what is new. Merge it with a merge commit, not a squash, or the two branches drift apart. Keep `develop` afterwards.
- Release notes: a pull request that changes something people notice adds a line under "Next" in `CHANGELOG.md`, in plain words and with its number. Say there too when test results shift or a saved map needs "Import again".
- The pull request that goes live turns "Next" into a version with the date, and puts an empty "Next" above it. New features raise the second number (1.1 to 1.2), fixes alone add a third (1.1.1). After the merge, publish a GitHub release from `main` with the tag `v1.2` and the same text. Claude sessions may be refused that step; then give the owner a filled-in link to `releases/new`. Publishing it makes `.github/workflows/desktop.yml` build the desktop app and add it to the release.
- GitHub Pages serves only `main`. To try `develop` first, check it out and run the web server above, or pack it into one page that opens with a double-click: `python3 tools/pack_home.py . preview.html`. Don't commit that file.

## Rules that are easy to break

- Units are metres, seconds and m/s. Screen y points down. Speed limits are stored in km/h, and `units` only changes what people see.
- `drive_side` can be left or right. Use `net.side`, `turnAngle` and "kerb"/"mid", never "left" or "right", in the model. Try changes in London and in Paris.
- The same seed must give the same trips whatever the plan, or comparing a plan with today means nothing. `Demand.one` always draws twelve random numbers, so keep that fixed. Don't use `Math.random` in `sim.js`.
- A `Network` is never changed after it is built. Every edit builds a new one and `Sim.adopt` moves the vehicles over.
- Roads that people draw (`plan.built`) cut streets in two and shift numbers. Use `rebuilt()` to change them, and `road.root` to compare a street with today's.
- Every change to a plan goes through `edit()` in `app.js`. A new field in a plan also needs `tidy`, `cleanPlan`, `changes` and `carryPlan`, and `marksOf` if it names a street or junction.
- The page works on `T.whole(map)`, where a street that nothing joins is one piece. Plans without `form: 2` count on the map before that, see `T.planOnWhole`.
- Links that people shared (`#city=…`) have to keep opening. Don't change the meaning of a field in them; for another format raise `v` and still read the old one.
- Plans and maps are saved in visitors' browsers (`ctl-*` in localStorage, `city-traffic-lab` in IndexedDB). Keep old ones readable.
- When the importer learns to read something more from OpenStreetMap, raise `READS` in `import.js` and add a line to `NEWS`. Then the page offers an update for maps that people saved before.
- What stands along a street (bumps, crossings, speed signs) comes from the map and from the plan. Read it with `T.postsAlong`, never from `plan.roads[id].bumps` alone.
- Every text that people see goes through `tr()`, or `later()` in a list, and gets a translation in every file in `lang/`. Messages of `sim.js` and `import.js` stay in English and are listed in `SAID` in `lang.js`. Names that the page makes up are kept in English in plans and shown with `named()`. `node tests/lang.js` finds what is missing.
- Text from maps, plans or people goes through `esc()` before it becomes HTML.
- Keep vehicles and streets simple to draw. Large maps have thousands of vehicles.
- The desktop app takes `index.html`, `*.js`, `lang/` and `data/` from this folder. If the page needs files from anywhere else, add them to `extraResources` in `desktop/package.json`.
- The credit to OpenStreetMap, Overture Maps and Terrain Tiles has to stay on the page. See `DATA-LICENSE.md`.

## Style

- Comments say why, or explain a term. Comment every new function whose name doesn't say it all.
- Text in the page is plain English in whole sentences, for people who don't know traffic engineering.
- Don't add a library or a build step without asking. Only `desktop/` has them, and the website must not need them.
