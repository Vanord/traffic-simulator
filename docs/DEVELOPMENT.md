# Development notes

A traffic simulator that runs in the browser.

- Run it locally: `python3 -m http.server` in this folder, then open http://localhost:8000. Any static web host works too.
- `sim.js` the traffic model and the rebuilding of streets, with no drawing. `view.js` draws. `app.js` is the panel, the tests and the plan. `data/` holds one file per city.
- `import.js` turns a raw .osm file into a map, in the browser or in Node. Imported maps are kept in the visitor's browser (IndexedDB). The page downloads areas from api.openstreetmap.org (up to 1.4 km) or the Overpass servers. Where a host blocks that, the visitor downloads the file and adds it.
- A plan is a small JSON object of changes to junctions and roads. Its shape is described above `class Network` in `sim.js`.
- Add a city: `tools/fetch_osm.py`, `tools/fetch_map.py`, `tools/build_level.py` (usage at the top of each), add `"flow"` (vehicles per hour at midday), then add it to `FILES` in `app.js` and to the city list in `index.html`.
- Stress test: `node tests/stress.js data/london.json 2400` rebuilds every junction and checks that no vehicles overlap.
- Lane test: `node tests/lanes.js data/london.json` draws random lane connections and checks that vehicles follow them.
- Not modelled: pedestrians, cyclists, parked cars. Traffic volumes and light timings are estimates.

## Big maps (3, 5 and 10 km)

- `import.js` treats a map wider than 2.5 km as big (`level.big`): land use (`level.zones`) instead of buildings, place names, and above 6.5 km only main streets. The largest map is 10.5 km across.
- Download: `bigMap()` in `app.js` writes the Overpass query. The servers are often busy, so the page offers two.
- `sim.js` fills a big map with traffic already under way (`Sim.prefill`), sends trips to 140 fixed places and renews routes less often. `findFlow` picks the busiest traffic that still moves, at most about 6,500 vehicles.
- Zoomed far out, `view.js` draws slow streets and junctions in orange and red instead of vehicles.
- Tests on a big map compare the streets within 700 m of the changes (`focus()` in `app.js`), because one junction is lost in the city total.
- `node tests/big.js <map.json>` rebuilds junctions on a big map for a minute and counts overlapping vehicles.

## Mini roundabouts and speed units

- `control: 'mini'` in a plan, or `mini: true` on a junction in the map data. Paths round the painted circle come from `Network._round`, the give-way rule is in `Sim._mustYield`. The importer reads `highway=mini_roundabout`.
- `node tests/mini.js data/london.json` turns each junction into a mini roundabout and checks for overlaps.
- Speeds are always stored in km/h. `units: 'mph'` in the map data only changes what people see and choose. The importer decides from the speed limits on the map, and `Traffic.unitsAt(lat, lon)` is the fallback.

## One lane more or fewer before a junction

- In a plan: `roads[id].extra = {direction: {kerb: metres, mid: metres}}`, measured from the middle of the junction. Negative metres take a lane away.
- `Network._widen` cuts such a street into pieces. The first piece in a direction keeps the link key (`r5>`), the last one gets a `+` (`r5>+`). Use `net.along(road, direction)` to get all pieces, and its last one for the approach to the junction.
- `node tests/extra.js data/london.json` adds and removes such lanes under live traffic and counts overlaps.

## Roundabouts

- Vehicles on a roundabout never stop to let others in, close up behind each other, and enter only when the street they leave by has room for them (`Sim._wayOut`).
- Lane choices on the roundabout itself are in `nodes[id].joins = {arm: {lane: [refs]}}`. The entries use `roads[id].joins`, as at crossroads.
- `node tests/roundabouts.js - data/london.json 1.6` builds roundabouts under heavy traffic and looks for lock-ups.

## Destinations and areas

- Every vehicle has a reason (`why`, see `WHY` in `sim.js`) and, when the map has a fitting place, a target (`to`). Otherwise it leaves the map for it. `TIMES` holds the reasons by time of day.
- Places are in the level's `targets`: `[reason, x, y, name, weight]`. Homes and workplaces come from buildings, or from land use on big maps. The importer fills `targets` from OpenStreetMap; for a built-in city run `tools/add_targets.py` after `tools/build_level.py`. Maps saved before this have no `targets`, so their shop buildings stand in for shops, food and pubs.
- Drawn areas are in the plan: `areas: [{name, pts, out, in}]`, where 1 is normal traffic. They go to the simulation through `settings.areas`, so today and the plan are tested with the same traffic.
- `node tests/areas.js - data/paris.json` checks reasons, places and area factors.
- Vehicles that enter and leave at the edge of the map have the reason `pass` (Passing through) and nothing else.
- A drawn area can be marked with a `kind` (`KINDS` in `sim.js`). It then gets that kind's typical traffic, scaled by its size, on top of the normal traffic; places the map has inside it are ignored. `out` and `in` multiply the typical traffic. The typical numbers are estimates, change them in `KINDS`. Check: `node tests/kinds.js - data/paris.json`.

## Importing a map again

- "Import again" fills in the place, size and name of a saved map, and the fresh map replaces it under the same key. `Traffic.carryPlan(old, fresh, plan)` moves the plan and areas over by position, because street numbers can change. Changes that no longer fit are left out.
- Check: `node tests/carry.js some-imported-map.json`.

## Growing a map

- An imported map up to 5 km across can grow by zones of its own size (`growth()` in `app.js`, limit `ROOM`, about 16 zones of 3 km). `level.zoned = {at, size, have: [[column, row]]}`; row 1 is south of row 0.
- The map file of every zone is kept packed in the browser's database as `raw:<map>:<column>,<row>`. Adding or removing a zone builds the whole map anew from those files (`importOsm([texts], {zones})`), so streets across a border stay whole. `carryPlan` keeps the changes.
- Zones under 1.5 km keep their buildings, larger ones show land use.
- Measured on 8 zones of Warsaw (2,830 junctions, 2,850 vehicles): building takes about a minute, a street edit about 2 seconds, and the simulation runs about 40 times faster than real time.

## Lanes for the first exit only

- `plan.roads[id].first = {dir: [lanes]}` marks lanes into a roundabout. In the route search (`Network._lanes`, `back`) such a lane leads straight to the first street where one can leave, so only traffic going there picks it. `c.quit` keeps a vehicle to it while it is on the roundabout. City buses follow their line and avoid the lane when it does not suit them.
- `across()` in `app.js` warns when another street runs over the circle of a roundabout without joining it.
- A file that is broken, incomplete or for another place is named in the panel (`T.faulty`, `say` in `takeZones`). A zone file added on the import page joins the open map when it is next to it (`zoneOf`).

## Where the page may download maps

- `HOME` in `app.js` is true on `*.github.io` and when `window.LAB_HOME = true` is set before the scripts. There `download()` gets maps straight from OpenStreetMap, trying both Overpass servers in turn. This page sets it in `index.html`. Without it, the visitor downloads the file through a link.
- `tools/pack_home.py <site folder> <output.html>` packs everything into one page that opens with a double-click.
- "Save only <name>" writes one file with just the map or city that is open (`saveMaps(key)`). "Save all my maps and changes" writes `my-traffic-maps.json` with every own map, its zone files and its changes, and the changes on the built-in cities. Adding that file on the import page brings them in. A map that is already there is never overwritten.

## Whole days

- "Time of day" offers the five fixed times (`TIMES`) and whole days. A day is `{name, hours}`, where `hours` has 24 numbers for each kind of place: 100 is its busiest hour on an ordinary weekday. Ready-made days are in `DAYS` in `sim.js`. All numbers are estimates.
- The person's own days are in the plan as `days: {day1: {name, hours}}`, and their own kinds of place as `kinds: {own1: {name, peak, stay, hours}}`: `peak` vehicles arrive in an hour at 100%, and leave `stay` hours later. An area uses one through `kind: 'own1'`. A day may have its own row for such a kind, otherwise its usual `hours` count.
- A day reaches the simulation through `settings`: `day`, `kinds`, `from` (the hour it starts at) and `pace` (how much faster than the traffic the day goes by). `Demand.clock` is the time in seconds, and `hold` stops it while streets are being filled. `hourOf` turns one hour of a day into the same kind of numbers as an entry of `TIMES`, so `Demand.one` works alike for both and still draws twelve random numbers.
- Homes have no row. Their traffic follows from the other places: who leaves home for them, and who goes back.
- A day is quicker than a real one: an hour takes 5, 10 or 15 minutes of traffic. The peak is a bit lower than in `TIMES` (`VOLUME`), because rush hours that last for hours lock the streets of London. Real-length hours do so even then, and are not offered.
- A test runs all 24 hours from 3:00, with 15 minutes for each hour, or 5 on a big map (`TESTED` in `app.js`). `measure` does this when `minutes` is 0 and returns `hours`. "Try every type" keeps to the hour on the clock.
- Check: `node tests/days.js - data/london.json`.

## Drawn roads

- In a plan: `built: [{id, type, name, kmh, over, pts}]`. `type` is a key of `BUILD` in `sim.js`. A point is `[x, y]`, or `[x, y, 1]` when the bit that leads to it is a curve (`shape`). `over` puts the road on a bridge, so that it joins other streets only at its ends.
- `extend(map, plan)` returns the map with these roads in it. Streets that they meet are cut in two. The numbers of the map's own junctions and streets stay the same and new ones come after them. `road.root` says which pieces are one street, `road.at` where a piece lies in it. `Network` calls `extend` itself, so it takes either map.
- In `app.js`, `map` is the plain map and `level` is the one with the drawn roads. Numbers in `plan.nodes` and `plan.roads` count in `level`. Change `plan.built` only through `rebuilt()`, because `reseat()` then moves all other changes to the new numbers.
- Trips never depend on drawn roads, or a test would compare different traffic. `Network.seat` decides where a trip really ends: on the right piece of a street that was cut, on a drawn road that is closer to the place, or in a car park.
- A drawn road that ends loose ends at a car park. Half of the cars for places within 150 m (`PARK`) use it. That share is an estimate.
- Tests add up the time lost by `road.root`, so a street that was cut counts as one.
- `node tests/built.js data/london.json` draws, bends and removes random roads under live traffic. `carry.js` checks that they survive a new import.

## The list of changes

- With nothing chosen, the panel has two tabs (`tab` in `app.js`): "City" (`homeHtml`) and "My plan" (`planHtml`), which lists the changes, tests the plan and saves it as text. Drawn areas stay under "City".
- `changes()` turns the plan into places: junctions, streets and drawn roads. Each has `items`, one for every change, and a `box` in metres. What happens in the last stretch before a junction (extra lanes, lane directions, first exit) is listed at that junction. The pieces of a street that a drawn road cuts stay one place.
- A place with several changes gets a title that folds them away (`folded`) and "Remove all". A place with one change is a single line.
- A new kind of change needs an item in `changes()`: its words, and `drop`, which takes only that change out of a copy of the plan. `drop` also removes what makes no sense without it, such as green times without lights.
- `point()` marks the place under the pointer or the keyboard focus, and `View.place` draws the green line round the whole street (all its pieces, `roads`) or junction on the map. The list itself is not marked. If the place is out of sight, the map moves there after a quarter of a second.

## The menu on the map, and signs

- `menu()` in `app.js` fills `#menu`, the round buttons at the bottom of the map, on every `render()`. It offers only what is possible with what is chosen now. The buttons use the same `data-do` actions as the panel (`press`), and `sub` is the part that is open.
- `View.posts` decides where signs stand: speed limits where they change, no entry, no lorries, give way and stop. `View.drawSigns` leaves out signs that would overlap. The pictures are in `SIGN` in `app.js`.
- `brush` is the sign that the next click on a street puts up. Signs are ordinary changes to the plan (`kmh`, `noLorry`, `signs`).
