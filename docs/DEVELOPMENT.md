# Development notes

A traffic simulator that runs in the browser.

- Run it locally: `python3 -m http.server` in this folder, then open http://localhost:8000. Any static web host works too.
- `sim.js` the traffic model and the rebuilding of streets, with no drawing. `view.js` draws. `app.js` is the panel, the tests and the plan. `data/` holds one file per city.
- `import.js` turns a raw .osm file into a map, in the browser or in Node. Imported maps are kept in the visitor's browser (IndexedDB). The page downloads areas from api.openstreetmap.org (up to 1.4 km) or the Overpass servers. Where a host blocks that, the visitor downloads the file and adds it.
- A plan is a small JSON object of changes to junctions and roads. Its shape is described above `class Network` in `sim.js`.
- Add a city: `tools/fetch_osm.py`, `tools/fetch_map.py`, `tools/build_level.py` (usage at the top of each), add `"flow"` (vehicles per hour at midday), then add it to `FILES` in `app.js` and to the city list in `index.html`.
- Stress test: `node tests/stress.js data/london.json 2400` rebuilds every junction and checks that no vehicles overlap.
- Lane test: `node tests/lanes.js data/london.json` draws random lane connections and checks that vehicles follow them.
- Not modelled: cyclists and parked cars. Pedestrians exist only at crossings. Traffic volumes and light timings are estimates.

## Big maps (3 km and more)

- `import.js` treats a map wider than 2.5 km as big (`level.big`): land use (`level.zones`) instead of buildings, place names, and fewer kinds of road the wider it is, see below. The largest map is 42 km across.
- Download: `bigMap()` in `app.js` writes the Overpass query. The servers are often busy, so the page offers two.
- `sim.js` fills a big map with traffic already under way (`Sim.prefill`), sends trips to 140 fixed places and renews routes less often. `findFlow` picks the busiest traffic that still moves, at most about 6,500 vehicles.
- Maps wider than 10.5 km renew routes even less often, and `findFlow` stops a try early when the roads are clearly full, because trips there are long and every search covers the whole map. Above 12 km the download leaves out bus lines, small places and small pieces of land.
- Measured on highways and major roads of 40 x 40 km: Warsaw (900 junctions) is built in about 15 seconds and a change takes about 1 second, London (5,700 junctions, the heaviest so far) in about 70 seconds with 8 seconds for a change.
- Zoomed far out, `view.js` draws slow streets and junctions in orange and red instead of vehicles.
- Tests on a big map compare the streets within 700 m of the changes (`focus()` in `app.js`), because one junction is lost in the city total.
- `node tests/big.js <map.json>` rebuilds junctions on a big map for a minute and counts overlapping vehicles.

## Mini roundabouts and speed units

- `control: 'mini'` in a plan, or `mini: true` on a junction in the map data. Paths round the painted circle come from `Network._round`, the give-way rule is in `Sim._mustYield`. The importer reads `highway=mini_roundabout`.
- `node tests/mini.js data/london.json` turns each junction into a mini roundabout and checks for overlaps.
- Speeds are always stored in km/h. `units: 'mph'` in the map data only changes what people see and choose. The importer decides from the speed limits on the map, and `Traffic.unitsAt(lat, lon)` is the fallback.

## One lane more or fewer before or after a junction

- In a plan: `roads[id].extra = {direction: {kerb: metres, mid: metres}}`, measured from the middle of the junction. Negative metres take a lane away.
- `Network._widen` cuts such a street into pieces. The first piece in a direction keeps the link key (`r5>`), the last one gets a `+` (`r5>+`). Use `net.along(road, direction)` to get all pieces, and its last one for the approach to the junction.
- `roads[id].leave` is the same for the first metres after the junction where that direction starts. The new lane merges again at its end. Where `leave` and `extra` lie over each other on one side, they are one lane that runs on.
- `link.ext` says how many lanes a piece has more or fewer, as `{kerb, mid}`. `ext.before` and `ext.after` say which of them belong to `extra` and to `leave`.
- On the map there is one **+** for each direction, at the kerb. One at the middle of the street would look the same, because a street grows to both sides, so those lanes are added in the panel and only then get a handle. Lines drawn by hand name the lanes of the street they lead to, so `putLeave` in `app.js` moves them along.
- `node tests/leaving.js data/london.json` checks the lanes after a junction.
- `node tests/extra.js data/london.json` adds and removes such lanes under live traffic and counts overlaps.

## Roundabouts

- Vehicles on a roundabout never stop to let others in, close up behind each other, and enter only when the street they leave by has room for them (`Sim._wayOut`).
- The stretches between two streets are often shorter than two cars. So a driver who enters doesn't wait for a whole free place there, but follows whoever drives on (`Sim._follows`). Only behind a standing vehicle does it need its full length. An exit shorter than 16 m takes two more vehicles than fit, while nobody stands in it.
- A roundabout takes no more vehicles when 70 % of its circle is full. Each vehicle counts once there, although one that drives on has a place on two stretches.
- `node tests/enter.js data/london.json` measures how long drivers wait while nobody is in their way. A few seconds are left, mostly for exits shorter than the vehicle itself.
- Lane choices on the roundabout itself are in `nodes[id].joins = {arm: {lane: [refs]}}`. The entries use `roads[id].joins`, as at crossroads.
- `nodes[id].ring = {r, lanes, more}`: the radius (up to 50 m), one to four lanes, and `more: {road: 1}` for one more lane on the outside of the stretch behind that street. With more than two lanes the island needs a radius of at least 6 m, or `check` refuses the plan.
- The stretches of such a roundabout are roads that the network makes, with a negative `id`. A large roundabout (below) consists of ordinary streets with an `id` of 0 or more. Both have `road.ring`, so test `road.id < 0` where only the made ones are meant.
- `node tests/roundabouts.js - data/london.json 1.6` builds roundabouts under heavy traffic and looks for lock-ups.

## Large roundabouts, and lanes on a part

- A roundabout with a radius over 34 m, such as one over a motorway, stays what it is on the map: a circle of one-way streets. Each stretch keeps its own lanes, limit, level and lights. The importer marks them with `round: true` on the road, and `plan.roads[id].round` turns that on or off.
- `Network._loops` looks for marked streets that form a closed circle in the right direction, and makes `rings['c' + lowest road number]` with `loop: true`. Its junctions have `onLoop`. Without a closed circle the mark does nothing. `circleOf(i)` finds the circle through a street, for the button "Make this circle a roundabout".
- Entries give way to the traffic going round, and everything in "Exits for each lane into a roundabout" works there too. Trips that would end on the circle end on the nearest street beside it.
- Lanes follow an order (`_orderly`) on large roundabouts, and on made ones with three or more lanes or an extra lane on a part. Exits take lanes from the kerb, as many as they have. A lane ends at an exit when the next stretch has fewer. Made roundabouts with one or two lanes work as before.
- A bypass to the first exit is an ordinary one-way road in `plan.built`, with the name "Bypass". The button (`bypass` in `app.js`) only draws it. It cuts two streets, so `reseat` follows the pieces to keep the exits of the lanes (`far`).
- Not read from the map yet: which lane leads to which exit (`turn:lanes`, `destination:lanes`), and an extra lane on the last metres before the circle.
- Check: `node tests/large-roundabouts.js data/london.json`, or with an .osm file behind it.

## Who goes first without lights

- `link.prio` comes from the size of the street or from a sign. Where it is equal, `Network.lets` asks the law of the country, `net.first` from `goesFirst(level)`: `right`, `left`, `none` or `first` (to arrive). `endYields`: a street that ends at a T-junction waits. Drivers who face each other still go by who crosses whose way.
- The default is annex 2 of the [Geneva Convention on Road Traffic](https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/36/12127) of 1949: the vehicle from the left gives way where people drive on the right, and the vehicle from the right where they drive on the left.
- Exceptions: [United Kingdom](https://www.rac.co.uk/drive/advice/road-safety/unmarked-crossroads-who-has-the-priority), [Ireland](https://revisedacts.lawreform.ie/eli/1997/si/182/section/8/revised/en/html), [India](https://vikaspedia.in/social-welfare/social-awareness/consumer-education/safe-driving/motor-vehicles-driving-regulations-2017), [Malta](https://www.transport.gov.mt/RoadCodeEN.pdf-f10821), and [United States, Canada, Australia, New Zealand, Singapore](https://en.wikipedia.org/wiki/Priority_to_the_right). Other countries that drive on the left use the convention because no source was checked, except [Japan](https://gaimengo.jp/blog/left-priority-rule-japan-intersections) and [Thailand](https://open-exam-prep.com/study-guides/th-dlt-car/right-of-way-intersections-and-maneuvers/intersection-priority-and-right-of-way), which agree with it.
- The built-in cities have no `at`, so their country follows from the side and the unit of speed.
- When everybody waits for the next one, whoever has waited longest starts after `KNOT` seconds.
- Check: `node tests/first.js data/london.json data/paris.json`.

## No junction

- `plan.nodes[id].control = 'free'` takes a junction away. `Network.openLanes` gives every lane its way on, side by side, so that no way crosses another. Turns that would cross are closed. Where that is impossible the network has an error and `check` refuses the plan. Own lines, arrows, signs and lights don't count there, and the page removes them when somebody chooses this type.
- `node.open` holds the result. On such a node nobody waits for space behind it (`free` in `Sim._ask`). Where two lanes become one, or two long vehicles would touch, they still let each other pass.
- Junctions of every type that are not lit get a part of this by themselves. `Network.lonely` also counts a lane that leads on into the same lane (`ownLane`) as free when the lane beside it has one of its own, even though drivers may change lanes there. When the queue reaches the junction, drivers stay in their lane. Whoever must change lanes is let in after `PATIENCE` seconds.
- `Network._keepApart` bends turns sooner or later at junctions where no ways cross, so that they don't swing out towards the lanes beside them. Two buses then fit next to each other.
- Check: `node tests/open-road.js data/london.json`.

## Lights

- Lights go through steps. In a plan: `nodes[id].stages = [{<road>: 7 or [<road>, …]}]` says who has green in each step: 7 for everybody from that street, a list for those on the way to these streets. `greens` has the seconds. A street that is in no step has no light and gives way to the others. An empty step stops everybody who has a light.
- Older plans have arrow masks there (1 left, 2 straight, 4 right, also added up). They go by the angle, so where a street bends, two ways on can share one. `net.greens` turns them into lists when the network is built, and the page saves lists from the next change on. `link.ways` has every way on, also those that the plan closes with arrows.
- Without `stages`, `Network._signals` makes the steps: opposite approaches together, or one at a time with `split: true`. Short links between two junctions then get no light. `stepsFor` holds the ready-made orders, also the one where turns across oncoming traffic get their own step. The way to the street on the other side is never such a turn, even if the street bends. `node.steps` always has the steps in use.
- `net.light(link, next)` is the light for one way on. `link.green` says in which steps each way is green. A way that stays green in the next step gets no amber. A way that the steps forget goes along with the rest of its approach, so that nobody is stuck for ever; the page refuses such steps (`forgotten`).
- To the person, lights are an option of every type of junction, not a type. The plan keeps its older form: `control: 'lights'` is a plain crossroads with lights, while `mini` and `ring` have lights when there are `stages`. In `app.js`, `shapeOf` is the type without the lights, `hasLights` says whether they are on, and `retype` changes the type and keeps the lights where they fit.
- On a mini roundabout the steps work as at a crossroads, with a green for each way on. Whoever has green still gives way to those coming round.
- A roundabout has lights only with `stages`. Its streets use mask 7. While a street has green, traffic going round waits in front of it, but whoever leaves the roundabout there may go. `link.post` is the junction whose clock counts, because the nodes on the circle have none.
- A step nobody waits for is left out (`Sim._nextStep`), and a green nobody uses ends early (`Sim._skipEmptyGreens`).
- In `app.js`, `writeSteps` is the one place that writes steps (`putSteps` does it as a change of the plan). `net.clashes` finds steps where crossing traffic is green together, and `sharing` finds turns with their own light but without their own lane. Both only give advice.
- The buttons of a step stand for one way on each. `wayIcon` draws them as seen on the map, not as the driver sees them, with the letter of the street from `approaches`. `data-see` (`step:from:to`) says what the pointer is on, and `seenWays` gives `view.ways` the lines to draw over the junction.
- Small roundabouts on wide streets have little room, so lights often make them worse. That is real, not a fault.
- Lights in OpenStreetMap don't say which turns have their own green, so an imported map always starts with the usual order.
- Check: `node tests/lights.js data/london.json`.

## Which roads a map keeps

- `DETAIL` in `import.js` has the four choices: `all`, `main` (no local streets), `large` (also no tertiary roads) and `top` (motorway, trunk and primary only). Each has its widest map, and `cost` says how much of the room for zones it takes.
- `T.detailFor(span, wish)` gives the most roads a map that wide can have. `importOsm` applies it too, so a wide file keeps fewer roads whatever was asked.
- A map has its choice in `level.detail`. A map that grows has one for every zone in `level.zoned.roads`, next to `have`. Maps from before this have neither, so read them with `T.detailOf` and `T.zoneDetails`.
- Where a zone with local streets meets one without, a street that crosses the border is kept until it ends. If it reaches a larger road there it joins it, otherwise it is left out like any dead end. So no vehicles appear in the middle of a map.
- A shared link carries `detail` and `zones.roads`. Links without them still open.
- Check: `node tests/detail.js`. It makes its own map file.

## Destinations and areas

- Every vehicle has a reason (`why`, see `WHY` in `sim.js`) and, when the map has a fitting place, a target (`to`). Otherwise it leaves the map for it. `TIMES` holds the reasons by time of day.
- Places are in the level's `targets`: `[reason, x, y, name, weight]`. Homes and workplaces come from buildings, or from land use on big maps. The importer fills `targets` from OpenStreetMap; for a built-in city run `tools/add_targets.py` after `tools/build_level.py`. Maps saved before this have no `targets`, so their shop buildings stand in for shops, food and pubs.
- Drawn areas are in the plan: `areas: [{name, pts, out, in}]`, where 1 is normal traffic. They go to the simulation through `settings.areas`, so today and the plan are tested with the same traffic.
- `node tests/areas.js - data/paris.json` checks reasons, places and area factors.
- Vehicles that enter and leave at the edge of the map have the reason `pass` (Passing through) and nothing else.
- A drawn area can be marked with a `kind` (`KINDS` in `sim.js`). It then gets that kind's typical traffic, scaled by its size, on top of the normal traffic; places the map has inside it are ignored. `out` and `in` multiply the typical traffic. The typical numbers are estimates, change them in `KINDS`. Check: `node tests/kinds.js - data/paris.json`.

## Car parks

- A drawn area of the kind `parking` also has `use`, its type (`LOTS` in `sim.js`: general, hospital, shop, airport, rail), and `places`. The type decides what its trips are for and whose hours it follows (`like`). The traffic is `places` times `turn`, whatever the size of the outline. All these numbers are estimates.
- `Sim.lots` counts the cars in each one. It starts as full as is typical for the time of day (`taken`). Nobody leaves an empty car park. Who finds it full drives on (`_park`) to the nearest one within 800 m (`WALK_ON`) of the same type or a general one that has a free place, or else leaves the map.
- `Demand` draws the same trips for every plan, but a trip out of an empty car park is dropped, and that depends on how many cars got there. So two plans can differ by a few vehicles.
- A car park is known by its outline (`lotKey`). It keeps its cars when the plan changes, unless its outline, type or number of places does.
- The importer puts car parks in `level.parking`: `{use, places, guess, name, x, y, pts}`. `guess` marks a number worked out from the area and the levels. The type comes from the tags and the name, then from the grounds around it, then from the nearest station, airport, hospital or large shop. Places along a street are left out. Lanes inside a car park (`service=parking_aisle`) are not drawn as streets.
- Car parks of the map work at once, but bring no extra traffic, or a centre with thousands of places would lock up. `Demand.swap` lets a car park stand in for the place where a trip ends or starts: as many trips as the car parks typically have together, and at most 70% of the trips by car that end or start somewhere other than home (`SWAP`). The random numbers for that come from the twelve that `Demand.one` draws anyway. `trip.plain` is the trip without the car park, for when nobody is parked there or no way leads to it. Trips of areas with settings of their own are not touched.
- Entrances. The trips only know the map: `Demand.doors` gives the streets inside the outline, the places where lanes from inside come out (`parking[i].into`, followed by `comesOut` in the importer for up to 300 m), or else the nearest street, which is a guess (`own: 0`). `Network.entrances(a)` adds the roads of the layout: drawn and moved ones that run into a car park or end within 8 m of it (`DOORSTEP`), and linked ones. `seat` shares the vehicles equally between all of them, by the number that belongs to the trip, so the trips stay the same for every plan. A guess is dropped as soon as there is a real entrance.
- Linked roads are in `doors` of an area or of an entry in `lots`: `[{at: [x, y], id}]`. A drawn road is kept by its `id`, a street of the map by its middle (`at`). On a layout without that drawn road the link does nothing. An area without a kind shares only the trips to places inside it.
- What the person changes on them is in the plan as `lots: [{at: [x, y], use, places, doors}]`, by position. `lotsOn` puts both together, and leaves out car parks under an area that is marked as something. They are no areas and don't count towards `MOST_AREAS`. One with no street within 250 m (`FAR_STREET`) gets no cars.
- Maps wider than 12 km don't ask for car parks, and maps of 1.5 to 12 km only for those with an outline of more than 200 m.
- The built-in cities have no `parking`. Older saved maps get it with "Import again".
- A car park at the end of a drawn road (`park: true`) is something else: it has no type and no number of places.
- Check: `node tests/parking.js data/london.json`.

## Traffic at the edge of the map

- In a plan: `edges: [{at: [x, y], in, out}]`, where 1 is the usual amount. `at` is the place where a street leaves the map. Like areas, they are traffic and not a change of the streets: they reach the simulation through `settings.edges`, tests use them for today and for the plan, and they are not in the list of changes.
- `edgesOf(map)` lists these places, the biggest street first. The two carriageways of a highway often end at two junctions, and count as one place when they are within 60 m. `matchEdges` finds the place a setting belongs to. Places are kept by position, so `carryPlan` can move them to a fresh copy of the map. When a map grows and the street no longer ends there, the setting is left out.
- In `Demand.one` the setting is a factor, like that of an area. A trip from one edge to another gets the higher of the two when both are above 1, and the lower when both are below (`bothEnds`). So doubling a highway at both of its ends doubles its through traffic.
- Marked areas have an amount of their own. There the setting only changes which way vehicles come and go. City buses keep their timetable.
- On the page: `edgeHtml` in the panel of a street, `edgesHtml` on the home panel, and "Traffic from outside" in the menu on the map.
- Check: `node tests/edges.js data/london.json`.

## Importing a map again

- "Import again" fills in the place, size and name of a saved map, and the fresh map replaces it under the same key. `Traffic.carryPlan(old, fresh, plan)` moves the plan and areas over by position, because street numbers can change. Changes that no longer fit are left out.
- Check: `node tests/carry.js some-imported-map.json`.

## Updating a saved map

- `level.reads` says what the importer could read when a map was made. `READS` in `import.js` is the number of today, and `NEWS` says what came with each number. `T.lacks(level)` gives the numbers that a map lacks. Maps without `reads` count as 1, or as 2 when they have car parks.
- To make the importer read something more: raise `READS` and add a line to `NEWS`. The names there need translations.
- The page then shows "This map can show more now" (`newsHtml`) and an Update button in the list of maps (`stale`). `freshen()` builds the map again from the map files that the browser keeps (`raw:…`), so nothing is downloaded. Maps without those files go through "Import again". Both move the plan over with `carryPlan`.
- The amount of traffic is worked out again, because bumps and crossings take time.

## What an import reads along a street

- On a street of the map: `bumps: [metres]`, `walks: [metres]` (crossings with lights), `limits: {direction: [[metres, km/h]]}` and `noLorry`. They mean the same as in a plan. A crossing starts with the times in `WALK`, because OpenStreetMap doesn't say them.
- Bumps come from `traffic_calming` (bump, hump, table, cushion and the like, not islands or chicanes). Crossings come from `crossing=traffic_signals`, but not near a junction with lights, because those belong to its lights. Lorry bans come from `hgv` and `goods` (no, destination, delivery, private).
- While the importer joins and straightens streets, an edge has `pace`, the length and limit of its pieces in each direction, and `posts`, the places of bumps and crossings. `along` turns them into metres at the end. A piece shorter than 30 m (`SHORT`) gets no signs, and a piece without a limit on the map takes the one beside it.
- `whole()` keeps the limits of the pieces that it joins as signs, so maps saved earlier get those too.
- A plan adds its own things, and `roads[id].off = {bumps, walks, limits}` takes those of the map away, by metres. So plans and links from before still mean the same. `postsAlong` puts both together: something of the plan close to one of the map (`BESIDE`) stands in its place, and a limit for the whole street (`kmh`) replaces the signs of the map. `noLorry: false` opens a street to lorries.
- Not read yet: lane arrows, bus lanes beside other lanes, turn bans, give way and stop signs. The built-in cities have none of this, because their data is made in another way.
- Check: `node tests/reads.js`, or with an .osm file behind it.

## Links for turning round

- Where a road has two carriageways, OpenStreetMap often has short links between them that only serve to turn round. Each one makes two junctions, and then the carriageways can't become one street. `unturn` in `import.js` leaves such a link out when it is shorter than 30 m, nothing else joins there, and drivers can turn round within 3 km anyway.
- Check: `node tests/uturn.js`, or with an .osm file behind it.

## Growing a map

- An imported map can grow by zones of its own size (`growth()` in `app.js`, limit `ROOM`, about 16 zones of 3 km with all streets, or more with fewer roads). `level.zoned = {at, size, have: [[column, row]], roads: [detail]}`; row 1 is south of row 0.
- The map file of every zone is kept packed in the browser's database as `raw:<map>:<column>,<row>`. Adding or removing a zone builds the whole map anew from those files (`importOsm([texts], {zones})`), so streets across a border stay whole. `carryPlan` keeps the changes.
- Zones under 1.5 km keep their buildings, larger ones show land use.
- Measured on 8 zones of Warsaw (2,830 junctions, 2,850 vehicles): building takes about a minute, a street edit about 2 seconds, and the simulation runs about 40 times faster than real time.

## Exits for each lane into a roundabout

- `plan.roads[id].exits = {dir: {lane: [roads]}}` keeps a lane into a roundabout for some exits, named by their street, as on a turbo roundabout. Lanes that are not listed may use every exit. `first = {dir: [lanes]}` is the older form for the first exit only. Plans and links with it still work, and the page turns it into `exits` when somebody changes the lanes there.
- `Network._exits` fills `link.goes[lane]` with the links of those exits. In the route search (`Network._lanes`, `back`) such a lane leads straight to each of its exits, so only traffic going there picks it. `route().exit` says which one to take, and `c.quit` keeps a vehicle to it while it is on the roundabout. `lanesFor(x)` tells which lanes inside lead to exit x.
- Vehicles with an exit to take stay in one lane inside and move to the kerb only to leave (`Sim._best`). City buses follow their line and avoid a lane that does not suit them.
- "Share the exits like a turbo roundabout" is `Network.shareExits`. On the map, a lane that enters can be sent to an exit (`leads`, `flipExit`, `roundWay` in `app.js`).
- `node tests/exits.js data/london.json` makes turbo roundabouts and checks that nobody takes a wrong exit. `tests/first-exit.js` does the same for the older form.
- `across()` in `app.js` warns when another street runs over the circle of a roundabout without joining it.
- A file that is broken, incomplete or for another place is named in the panel (`T.faulty`, `say` in `takeZones`). A zone file added on the import page joins the open map when it is next to it (`zoneOf`).

## Where the page may download maps

- `HOME` in `app.js` is true on `*.github.io` and when `window.LAB_HOME = true` is set before the scripts. There `download()` gets maps straight from OpenStreetMap, trying both Overpass servers in turn. This page sets it in `index.html`. Without it, the visitor downloads the file through a link.
- `tools/pack_home.py <site folder> <output.html>` packs everything into one page that opens with a double-click.

## Saving cities to a file

- "Save this city to a file" (`saveMaps(key)`) writes `<name>.trafficlab` with the map or city that is open. "Save all my maps and changes" writes `my-traffic-maps.trafficlab` with every own map, and every built-in city that has changes.
- The file is JSON packed with gzip: `{"city-traffic-lab": 1, saved, maps, plans, levels, set}`. Each of `maps` has its key, name, map (`level`), zone files (`files`), changes (`plan`) and heights (`hills`, in tenths of a metre). `plans` has the changes on built-in cities and `levels` the maps of those cities, in case a later version of the page brings other ones. `set` has the traffic settings and is only in a file with one city.
- Files from before were plain `.json` without `levels`, `hills` and `set`. `savedText` tells what a file is by how it starts, never by its name. Keep the old ones readable. Where `HOME` is false the page still writes `.json`, because the host may not accept an ending that it doesn't know.
- `loadMaps` never overwrites anything. The same map with the same changes is skipped, and one that differs comes beside it with "(from file)" in its name. Changes on a built-in city go on the city itself only when it has none yet and its map is the same.
- In the desktop app a file can come from the system: `desktop/main.js` lets the page read that one file and calls `lab.openFile`.

## The desktop app

- `desktop/main.js` opens one Electron window and serves this folder's files under `app://lab/`. The page is the same as on the website and doesn't know that it runs in an app.
- Saved maps and plans belong to the address `app://lab/`. A different address would lose them.
- Links open in the person's own browser. A saved file goes through the system's own window for saving. The installer for Windows makes `.trafficlab` files open with the app, and on every system the app takes such a file as an argument.
- `.github/workflows/desktop.yml` builds and tests it on Windows and Linux. See `desktop/README.md`.

## Sharing a city

- "Share my city" (`share()` in `app.js`) makes a link that ends in `#city=` and one long text. There is no storage: the text is JSON, packed with deflate and written in base64 with `-` and `_` (`T.toLink`, `T.fromLink`). What stands behind a `#` is never sent to the web host.
- Inside: `{v: 1, name, city or map, plan, marks, set}`. `city` is a built-in city. `map` says where an imported map is: `{at, size, side, flow, detail, zones}`. `set` has the time of day, the amount of traffic, breakdowns and pace.
- `marks` (`T.marksOf`) says where the junctions and streets are that the plan names, because their numbers can be different on another copy of the map. `T.mapOfMarks` turns them into a small old map for `carryPlan`. Changes on streets that are gone from OpenStreetMap are left out, and the page says how many.
- `openShared()` downloads the map again, with the sender's amount of traffic, and saves it as a map of its own called "… (shared)", so nothing the visitor has is overwritten. A copy of a built-in city has `city` in the list of maps and can't be imported again or grow. `from` recognises a link that was opened before.
- Everything from a link is checked: `giftMap` for the map, `cleanPlan` for the plan.
- A link has about 500 characters for 12 changes and 1,400 for 45. Above 2,000 the page warns that some chat apps cut it off.
- Links lead to the website the page is on. From the one-file copy or a local server they lead to `SITE`.
- Check: `node tests/share.js data/london.json`. With a newer copy of an imported map as second argument it prints how many changes still fit.

## Light and dark theme

- The moon or sun in the header switches the theme. The choice is kept as `theme` in `ctl-options`: `light`, `dark`, or `auto`, which follows the device. Picking the theme that the device has anyway goes back to `auto`.
- `data-theme` on `<html>` holds a choice that differs from the device. A small script in the head of `index.html` sets it before the page is drawn, and `theme()` in `app.js` afterwards.
- Colours of the page are `light-dark()` variables at the top of `index.html`. Colours of the map are in `LOOK` in `view.js`, one set for each theme, and drawings read them from `view.tints`. Signs, plates and vehicles look the same in both.

## Languages

- The page is in English, German, French, Spanish, Portuguese, Italian and Polish. It starts in the first language of the browser that it has, or else in English. The list in the header changes it at once, and the choice is kept as `lang` in `ctl-options` (`auto` follows the browser).
- English stands in the code and is also the key: `tr('Draw an area')` looks it up in `lang/<code>.json`. Values go in as `{0}`, and `{0|lane|lanes}` is a word that depends on a number. A translation gives as many forms as its language needs, such as three in Polish.
- `later('…')` marks a text that is kept in a list and translated when it is shown. Fixed texts in `index.html` have `data-tr`, and labels for screen readers `data-tr-label`.
- The model speaks English only, because it also runs in workers and in Node. `said()` recognises its messages by the list `SAID` in `lang.js`. Add new messages there.
- Names the page makes up, such as "Area 1" or "Copy of Saturday", are kept in English in plans, so that a shared city reads well in every language. `named()` translates them when they are shown.
- `speak()` in `app.js` loads a language and writes everything again. The packed page from `tools/pack_home.py` holds all languages inside.
- Changed an English text? Then its key changed too: rename it in every file in `lang/`. `node tests/lang.js` lists missing and unused texts, wrong placeholders and wrong plural forms. `--list` prints all texts. It can't find a text that was never put through `tr()`, so look at the page in another language as well.
- To add a language, write `lang/<code>.json`, and add its name to `LANGS` in `lang.js`.
- Portuguese is the European kind. German uses "du", French "vous".

## Whole days

- "Time of day" offers the five fixed times (`TIMES`) and whole days. A day is `{name, hours}`, where `hours` has 24 numbers for each kind of place: 100 is its busiest hour on an ordinary weekday. Ready-made days are in `DAYS` in `sim.js`. All numbers are estimates.
- The person's own days are in the plan as `days: {day1: {name, hours}}`, and their own kinds of place as `kinds: {own1: {name, peak, stay, hours}}`: `peak` vehicles arrive in an hour at 100%, and leave `stay` hours later. An area uses one through `kind: 'own1'`. A day may have its own row for such a kind, otherwise its usual `hours` count.
- A day can have times of its own: `amount: [[minute, percent], ...]`, sorted, the first at 0. Each entry lasts until the next one, the last until midnight. 100% is the usual traffic of the map at midday. `amount` then sets how many vehicles there are, and `hours` only says where they go. Areas marked as a kind of place still follow `hours`. `tidyAmount` checks such a list, `amountAt` reads it. Both are in `sim.js`, with the limits `MOST` and `LONGEST`.
- A day saved to a file is JSON: `{"city-traffic-day": 1, name, times: [{from: "7:45", to: "8:30", percent: 250}], hours, kinds}`. `to` is there for people who read the file, and only `from` counts when it is loaded. `kinds` has the own kinds of place that the day uses. `hours` and `kinds` may be missing, so a list of times written by hand is enough. Keep old files readable. See `dayFile` and `loadDay` in `app.js`.
- A day reaches the simulation through `settings`: `day`, `kinds`, `from` (the hour it starts at) and `pace` (how much faster than the traffic the day goes by). `Demand.clock` is the time in seconds, and `hold` stops it while streets are being filled. `hourOf` turns one hour of a day into the same kind of numbers as an entry of `TIMES`, so `Demand.one` works alike for both and still draws twelve random numbers.
- Homes have no row. Their traffic follows from the other places: who leaves home for them, and who goes back.
- A day is quicker than a real one: an hour takes 5, 10 or 15 minutes of traffic. The peak is a bit lower than in `TIMES` (`VOLUME`), because rush hours that last for hours lock the streets of London. Real-length hours do so even then, and are not offered.
- A test runs all 24 hours from 3:00, with 15 minutes for each hour, or 5 on a big map (`TESTED` in `app.js`). `measure` does this when `minutes` is 0 and returns `hours`. "Try every type" keeps to the hour on the clock.
- Check: `node tests/days.js - data/london.json`.

## Drawn roads

- In a plan: `built: [{id, type, name, kmh, level, pts}]`. `type` is a key of `BUILD` in `sim.js`. A point is `[x, y]`, or `[x, y, 1]` when the bit that leads to it is a curve (`shape`). `level` is its level, see "Bridges and tunnels".
- `extend(map, plan)` returns the map with these roads in it. Streets that they meet are cut in two. The numbers of the map's own junctions and streets stay the same and new ones come after them. `road.root` says which pieces are one street, `road.at` where a piece lies in it. `Network` calls `extend` itself, so it takes either map.
- In `app.js`, `map` is the plain map and `level` is the one with the drawn roads. Numbers in `plan.nodes` and `plan.roads` count in `level`. Change `plan.built` only through `rebuilt()`, because `reseat()` then moves all other changes to the new numbers.
- Trips never depend on drawn roads, or a test would compare different traffic. `Network.seat` decides where a trip really ends: on the right piece of a street that was cut, on a drawn road that is closer to the place, or in a car park.
- A road that starts or ends on a roundabout has two points there: one just outside the circle and the middle of the roundabout, where the junction is. The bit between them makes the road an arm on that side. In the page only the first one is a dot to drag (`hubs`, `toHubs`); `asBuilt` adds the middle and `reshape` takes it off again. `ringSpot` in `sim.js` chooses the place: as close as possible to where the person pointed, clear of the other streets and on the side that the road comes from. Roads from older plans go to the middle only and still work. Check: `node tests/ring-roads.js data/london.json`.
- A drawn road that ends loose is a dead end (`node.end`). With `park: true` it ends at a car park instead. Half of the cars for places within 150 m (`PARK`) use it. That share is an estimate.
- Tests add up the time lost by `road.root`, so a street that was cut counts as one.
- `node tests/built.js data/london.json` draws, bends and removes random roads under live traffic. `carry.js` checks that they survive a new import.

## Bridges and tunnels

- `road.level` goes from -5 to 5 (`LEVELS`): 0 is the ground, above it is a bridge, below it a tunnel. The importer takes it from `layer`, else from `bridge` (1) and `tunnel` (-1). On OpenStreetMap a layer only says what lies above what, so the height in metres is a rule of thumb. Maps from before this change only have -1, 0 and 1.
- Streets on different levels cross without a junction. At its ends a street comes to the level of the junction there: the one that most of its streets have, else the one closest to the ground (`meetAt`).
- A drawn road makes a junction with every street on its own `level` that it crosses. Its ends join a street on any level; where streets lie over each other, the one on its own level comes first, then the one closest to the ground. Drawn roads from older plans have no `level` but maybe `over: true`. They keep their old meaning: with `over` on level 1 and joining only at the ends, without it on the ground and joining only streets there.
- Any other street gets an entry `{id, type: 'level', level, pts: [start, between, end], of}` in `plan.built`, which finds its stretch like a deleted street does. Its pieces have `road.lifted`. It is refused when the street would then run into another one on the same level. `setLevel` in `app.js` decides which of the two ways is used.
- One level is 6 m (`LEVEL`): 5.3 m of free height under a new bridge (British standard CD 127) plus the deck. `slopeOf` works out how steep a street gets, also to clear the streets that it crosses. Above 8% (`STEEP`, the limit in CD 109) the page warns but does not refuse. Only streets that people drew or moved are checked, because the land itself is not flat. Slopes don't change how fast vehicles drive.
- `view.js` draws level by level, writes the number on bridges and tunnels (`levelBadges`), and makes vehicles faint where they are under a bridge (`covers`).
- Check: `node tests/levels.js data/london.json`.

## Hills

- `hills.js` loads the height of the ground from Terrain Tiles on AWS: free pictures in which the colour of each dot is a height. Only the page can read pictures, so `loadHills` needs a page. `makeHills` gets its tiles from a function and also runs in Node.
- The heights are on a grid of at most about 200 by 200 points, 10 m apart or more. In some places the source includes roofs and bridges, so the middle value of 25 neighbours is taken and then smoothed twice. Short steep bits of a street can get lost that way.
- A map and a plan hold no heights. `findHills` in `app.js` loads them when a map opens, and keeps them in IndexedDB as `hills:<map>`. It loads them again when the size of the map has changed. Without a connection, or where the page may not reach the server, everything else works and the panel says that the heights are missing.
- The built-in cities don't say where they are, so `MIDDLE` in `hills.js` does. It was found by comparing their junctions with OpenStreetMap.
- `groundAlong` measures a street: lowest and highest point, climb, and the steepest stretch of 50 m. On a bridge or in a tunnel it is the ground below or above, not the road.
- `slopeOf(lv, i, ground)` counts the hill in the slope of a street. A bridge need not follow a valley down, and a tunnel need not follow a hill up. Only streets that people drew or moved get a warning, because real steep streets exist.
- `setHills` in `view.js` draws the shading once, one dot for each point of the grid, and `ground()` stretches it over the map. `relief` in `LOOK` says how strong it is in each theme.
- Hills don't change the traffic: `sim.js` and the tests in the page never see them.
- Check: `node tests/hills.js`.

## Streets in one piece, and splits

- `T.whole(map)` in `import.js` joins the pieces of a street wherever no other street meets it, so that people see one street. The longest piece decides the lanes, the limit and the name. Pieces stay apart at the start of a one-way part, at a bridge and at a sharp corner. `open()` does this every time; the saved map itself is not changed.
- Numbers in a plan count on that joined map, and such a plan has `form: 2`. Older plans have no `form`. `T.planOnWhole` takes them over, and keeps a street in parts when somebody had changed one of its pieces. Use `carry()` in `app.js` to move a plan to a fresh copy of a map.
- People split a street by hand with an entry `{id, type: 'split', pts: [[x, y]]}` in `plan.built`. It cuts the street like a drawn road does, but adds no road. Both parts then have their own lanes, direction and limit. `near` marks splits that came from an old plan and may stand close to a junction.
- Where a street gets more lanes, vehicles from one lane fan out. `Sim._tail` finds the one ahead whose rear is still in the way; `Network.partsAt` says from where on its path it no longer is, so a queue for one lane doesn't stop those who go to another. Nobody drives into a junction behind a rear that stands in the way, unless the queue blocks nobody there (`lonely`). Two streams that stay on the same street in opposite directions only touch when their lines really come together (`pass` in `clearAfter`). Check: `node tests/widening.js`.
- Where just two stretches meet, `node.pass` is set. Vehicles keep their lane and drive on without stopping or giving way. `Network.givesWay` decides where a give way sign makes sense: only where the ways of two streams really meet, lane by lane. The line on the street is drawn for each lane on its own.
- `Network.clearAfter` says whether vehicles on two paths across a junction touch. Long vehicles need more room on the inner side of their turn only. Where a path meets no other path (`Network.lonely`), vehicles may queue on the junction, because they block nobody. Everywhere else they wait until the street behind it has room. Check: `node tests/give-way.js data/london.json`.
- Check: `node tests/whole.js data/london.json`.

## Deleted streets

- In a plan: an entry `{id, type: 'gone', pts: [start, between, end], of}` in `plan.built` takes that stretch of a street or drawn road away. It knows both ends by place, so it stays the same when a split or a drawn road next to it goes. `of` only decides between two streets on the same line.
- `takeAway` cuts the street where needed and marks the pieces with `road.gone`. They keep their numbers and have no lanes. Everything that goes through `level.roads` to find a street has to skip them. At the junctions left behind (`level.loose`), `extend` takes lights and roundabouts away when fewer than three streets remain, and makes a dead end (`node.end`) where only one does. `tidy` also removes the deleted street from the exits and lines of other lanes (`exits`, `joins`) and from the steps of the lights.
- A deleted street often leaves a gap that locks somebody out until a new road is drawn. Such a plan is allowed: `judge` in `app.js` says why it is not complete, and `broken` keeps that text. Trips without a way are left out, and tests are refused, because they would compare different traffic. `check(…, true)` only asks whether the plan can be built. Plans without a deleted street are refused as before.
- A street that leaves the map keeps its last 30 m (`STUB`), because drawn roads can't start at the edge.
- A new road between two ends of one street takes over its name, kind (`cls`) and limit (`links` in `app.js`), so that it counts as the same street at junctions and for through traffic.
- Check: `node tests/gone.js data/london.json`.

## Streets with another line

- In a plan: an entry `{id, type: 'move', pts: [start, between, end], of, to}` in `plan.built` gives that stretch of a street another line. It finds the stretch by place, like a deleted street does. `to` has the new points from start to end, written like the `pts` of a drawn road, with the middle of a roundabout at an end that lies on one.
- It stays the same street: `road.root`, number, lanes, name, level and limit are kept, so trips still go there and a test compares it with today's. Its pieces have `road.moved`, the ids of all entries that moved them. `layRoad` does the work for these and for drawn roads, so both make junctions and are refused for the same reasons. What was there before is no reason to refuse: a sharp corner at a junction that the street keeps, or a street that it crosses without a junction.
- An end closer than 1 m to where it was keeps its junction. Any other end joins what is there, or becomes a dead end. Like a deleted street, this can leave a gap (`hasGaps`). An end at the edge of the map can't move.
- The street is longer or shorter afterwards. `level.scale` says how metres along it in the map become metres along it now, and `alongTo` uses it in `reseat` and `Sim.adopt`, so bumps, signs, crossings and vehicles keep their place.
- In the page, `dotsOf` finds few dots for the line that is there, within 1.5 m of it. Changing the latest entry again replaces it. If something came after it in the list, a new entry is added, which starts from the line that people see. The list of changes shows them as one change, and removes them together.
- A drawn road that is older than a move comes before it in the list, and could not join the street where it is now. `listWith` then puts the road after it, if that leaves fewer loose ends.
- Streets of a large roundabout (`loopOf`) can't be moved in the page.
- Check: `node tests/moved.js data/london.json`.

## Streets on top of each other

- Two carriageways between the same two junctions often have the same line after an import, because the importer straightens streets. It joins opposite one-way halves into one street, but not two that run the same way or a one-way street beside a two-way one.
- `Network._twins` puts such streets side by side with a narrow gap (`ISLAND`), so saved maps need no new import. The map and the numbers in plans stay as they are. The narrower street goes next to the kerb. Streets in a tunnel or on a bridge stay above each other.
- `road.beside` says on which side a street grows when it gets more lanes. The shift happens in `_measure`, when `road.mid` is made. Use `net.lineOf(i)` instead of `level.roads[i].pts` for anything that has to match what people see, such as clicks.
- Check: `node tests/twins.js data/london.json` lays copies over some streets.

## Speed signs along a street, and bumps

- In a plan: `roads[id].limits = {direction: [[metres, km/h]]}`, measured from the start of the street in that direction. A sign counts up to the next sign or junction. `roads[id].bumps = [metres]` goes along the points of the street, and a bump lies across all lanes.
- `Network._signs` turns them into `link.zones` and `link.bumps`. Vehicles brake early and gently (`EASE`) in `Sim._move`. Everything that compares a speed with the limit has to use `limitAt(link, metres)`.
- Imported maps have signs and bumps of their own, see "What an import reads along a street".
- `reseat` and `carryPlan` keep both where they stand when streets are cut, renumbered or turned round.
- On the page a sign or bump is a "post". `mark` is the chosen one, `haul` the one being dragged, and `ghostOf` says what the map shows before the click. Setting the limit of the whole street leaves its signs alone.

## Crossings for people on foot

- In a plan: `roads[id].walks = [{at, delay, rest, green, every, kind, school}]`. Without `kind` it has lights. `kind: 'zebra'` has none, `kind: 'guard'` is a school guard. `school` marks a school crossing, see below. `at` is in metres along the points of the street, the rest in seconds. `WALK` in `sim.js` has the values of a new one and says what each means, `WALK_MOST` the limits.
- `Network._walks` turns them into `net.walks`, and into `link.walks` with the place along each lane. A crossing that a grown junction swallows stays in the plan but is left out.
- `Sim._walk` runs the button: somebody comes, presses, and after `delay` vehicles get amber, if the last green for people ended long enough ago (`rest`). People get green `AMBER + ALL_STOP` seconds after the change begins. After that green, `walk.clear` lets the last ones get across. Nobody waiting means no red. Vehicles always get at least `MIN_GO` seconds.
- `walk.live` holds the lights and the people. `Sim.adopt` keeps it for a crossing that stays in its place. People have random numbers of their own, drawn from the place and the seed, so the trips stay the same whatever the plan.
- `Sim._held` is how far a vehicle may drive before it has to wait there, also for a crossing just after the next junction. Vehicles don't stop on the crossing when a queue stands behind it. While it is red, `_roomBefore` keeps vehicles from waiting on the junction in front of it, and `_revoke` takes back a turn that was granted already.
- Without lights (`Sim._zebra`), vehicles stop for everybody who waits or has not passed their lane yet (`_shut`). People step off when every vehicle near the crossing can still stop (`_clear`). Every driver gives way, which is kinder than real life. While a vehicle stands on the crossing (`live.blocked`), nobody waits for the people beside it, because that vehicle could be waiting for one of those.
- A school guard (`Sim._guard`) stops the traffic when children wait, at most once every `rest` seconds, counted from stop to stop. `green` is how long children start to cross. `GUARD` has the values of a new one. Outside school times nobody comes.
- School times are `SCHOOL_HOURS`, 8:00 to 9:00 and 15:00 to 15:30, on days whose schools are open (`Demand.schoolTime`). Of the times without a clock they are `morning` and `school`. At a crossing with `school: seconds` somebody comes that often in these times, instead of every `every` seconds. The times of a crossing are seconds of traffic, and a whole day goes by faster than its traffic, so a guard stops fewer vehicles in a simulated hour than in a real one.
- On the page a crossing is a post like a bump (`kind: 'walk'`), `CROSSINGS` in `app.js` has the names of its kinds, and `walkHtml` is its panel. At junctions, "Add a step for people on foot" adds an ordinary empty step, and `View.walkers` draws people there for show.
- An import brings the crossings of the map, see "What an import reads along a street".
- Check: `node tests/walks.js data/london.json` and `node tests/school.js data/london.json`.

## Directions that only buses may use

- `only: [there, back]` on a street of the map, or in `plan.roads[id]`, keeps a whole direction for buses. It is not the same as `bus`, which keeps one lane. `link.only` says it for a link. All buses may use it, as with bus lanes, also coaches and minibuses.
- `Network.route` has a search of its own for everybody else, which never leads into such a link. A vehicle that is in one when it is made one still finds its way out. Entries and exits, `gatePairs`, `trapped`, `ends`, `seat` and `check` look at what cars can reach, so a plan that would lock cars in or out is refused. Cars for a street that is for buses only in both directions stop round the corner.
- The importer (`rights`) reads `motor_vehicle`, `vehicle` and `access` with `:forward` or `:backward`, and for bus lanes against a one-way street `oneway:bus=no`, `oneway:psv=no`, `busway=opposite_lane` and `bus:backward`. A direction closed to cars and buses becomes a one-way street. While the importer works, such a street counts as one-way, and `contra` has the number of bus lanes against it.
- Rules for certain hours (`access:backward:conditional=no @ (05:00-22:00)`) count all day when they cover at least 12 hours, and otherwise not at all, because streets don't change with the time of day.
- Streets that are closed to cars in both directions are left out of an imported map, as before, also when buses use them. The built-in cities don't have `only` in their data.
- Check: `node tests/bus-only.js data/london.json`.

## Through traffic keeps to main roads

- Vehicles that only pass through (`why: 'pass'`) have a route search of their own, which adds `link.shun` to the time of every street: local streets feel twice as long, slow streets a bit longer, and each bump like 8 seconds more (`LOCAL`, `SHUN`, `CALM`, `JOLT` in `sim.js`, all estimates). Queues count as they are, so they do use small streets when the main roads are jammed or there is no other way.
- Check both with `node tests/posts.js data/london.json`.

## The list of changes

- With nothing chosen, the panel has two tabs (`tab` in `app.js`): "City" (`homeHtml`) and "My plan" (`planHtml`), which lists the changes, tests the plan and saves it as text. Drawn areas stay under "City".
- `changes()` turns the plan into places: junctions, streets and drawn roads. Each has `items`, one for every change, and a `box` in metres. What happens in the last stretch before a junction (extra lanes, lane directions, first exit) is listed at that junction. The pieces of a street that a drawn road cuts stay one place.
- A place with several changes gets a title that folds them away (`folded`) and "Remove all". A place with one change is a single line.
- A new kind of change needs an item in `changes()`: its words, and `drop`, which takes only that change out of a copy of the plan. `drop` also removes what makes no sense without it, such as green times without lights.
- `point()` marks the place under the pointer or the keyboard focus, and `View.place` draws the green line round the whole street (all its pieces, `roads`) or junction on the map. The list itself is not marked. If the place is out of sight, the map moves there after a quarter of a second.

## The menu on the map, and signs

- `menu()` in `app.js` fills `#menu`, the round buttons at the bottom of the map, on every `render()`. It offers only what is possible with what is chosen now. The buttons use the same `data-do` actions as the panel (`press`), and `sub` is the part that is open.
- `kindDots` in `menu()` lists what an area can be, in the colours of `WHY`. It shows before the first corner of a new area (`pen.kind` keeps the choice) and for a chosen area. While the corners are drawn it is hidden, to keep the map clear. `markArea` serves these dots and the list in the panel.
- Keys: `keysFor` gives each button of the menu its key. Without a choice of the person that is its number in the list, and buttons that only close the menu (`quit`) show Esc, which the `keydown` listener handles by itself. A key presses the button with `click()`. `ownKeys` holds the chosen keys as `{button: key}` and is kept as `ctl-keys` in localStorage. The name of a button is its action and value, so give `dot` an `id` when the value is not always the same, or the key gets lost. `keying` is set while keys are being changed, and ends when the menu shows other buttons.
- `View.posts` decides where signs stand: speed limits where they change, no entry, no lorries, give way and stop. `View.drawSigns` leaves out signs that would overlap. The pictures are in `SIGN` in `app.js`.
- `brush` is the sign that the next click on a street puts up. Signs are ordinary changes to the plan (`kmh`, `noLorry`, `signs`).
