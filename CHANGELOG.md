# Release notes

What changed in each version of City traffic lab, for the people who use it. The newest version is at the top. The [website](https://vanord.github.io/traffic-simulator/) always shows the newest released version, and your saved maps and plans keep working when it changes.

## Next

Finished changes that are not on the website yet.

### New

- **Every road that goes into a car park is an entrance**, also when it just ends in the middle. Draw a road into a car park and the cars use it, in place of the nearest street. Click a car park to see its entrances as green dots. ([#53](https://github.com/Vanord/traffic-simulator/pull/53))
- **Link a road to a car park or to any other area.** Click the road, hold Ctrl or Shift and click the area, or press **Link a road** and then click. The same again takes the link away. ([#53](https://github.com/Vanord/traffic-simulator/pull/53))
- **The car parks of an imported map know where their lanes join the streets.** Press **Update this map** on a map that you have already. Cars then turn in at other places than before, so test results there can change. ([#53](https://github.com/Vanord/traffic-simulator/pull/53))
- **Keys for the buttons on the map.** Every round button at the bottom of the map shows its key. They are numbers in the order of the buttons, so **1** is **New road** and **2** is **Put up signs**, and **Esc** closes the menu. Press the small keyboard in the corner of the menu to give a button another key. ([#52](https://github.com/Vanord/traffic-simulator/pull/52))

## 1.4 (2 January 2027)

### New

- **Bend and move the streets of the map.** Click a street, press **Bend or move** and drag its dots. Drag an end to another street or junction to join it there. The street keeps its lanes, name, speed limit and signs, and **Old line** puts it back. ([#48](https://github.com/Vanord/traffic-simulator/pull/48))
- **Every type of junction can have traffic lights.** Lights are no longer a type of their own. Choose crossroads, mini roundabout or roundabout, and switch **Lights** on or off with it. They stay when you choose another type, and you can still give a light to only some of the streets. Mini roundabouts can have lights for the first time. ([#45](https://github.com/Vanord/traffic-simulator/pull/45))
- **Crossroads follow the law of the country.** Where streets of the same size meet without signs or lights, whoever comes from the right goes first, for example in France, Germany and Poland. In countries that drive on the left it is whoever comes from the left, as the Geneva Convention on Road Traffic says. The United Kingdom, Ireland, the United States, Canada, Australia, New Zealand, India, Singapore and Malta have rules of their own. The panel of a junction tells you which rule counts there. ([#45](https://github.com/Vanord/traffic-simulator/pull/45))
- **Large roundabouts, such as those over a motorway, now work as roundabouts.** Click one and choose **Open the roundabout** to keep each lane going in for certain exits, or to change the lanes on one part only. On a map that you have already, press **Update this map** first. Traffic on such maps moves differently than before, so test results there can change. ([#39](https://github.com/Vanord/traffic-simulator/pull/39))
- **Up to four lanes inside a roundabout**, and sizes up to 100 m. ([#39](https://github.com/Vanord/traffic-simulator/pull/39))
- **One more lane on only a part of a roundabout**, from one street to the next. ([#39](https://github.com/Vanord/traffic-simulator/pull/39))
- **A bypass to the first exit** with one button. Traffic that turns off there no longer enters the roundabout. ([#39](https://github.com/Vanord/traffic-simulator/pull/39))
- **Add a lane just after a junction or roundabout.** Every street now has one blue **+** for traffic coming in and one for traffic going out. Before, both were for traffic coming in and looked the same. To add a lane beside the middle of the street, use the buttons under **Approaches**. ([#47](https://github.com/Vanord/traffic-simulator/pull/47))
- **Take a junction away.** Choose **No junction** where streets only join side by side. Every lane then leads on, and nobody stops or gives way. It works only where no way through crosses another, and the page tells you when that is not so. ([#49](https://github.com/Vanord/traffic-simulator/pull/49))
- **Crossings without lights.** Press **Crossing** on the map, choose **Without lights** and click a street. Vehicles stop for everybody who wants to cross. You can switch any crossing between lights and no lights, and test which one works better. ([#41](https://github.com/Vanord/traffic-simulator/pull/41))
- **School guards.** A person stops the traffic so that children can cross, from 8:00 to 9:00 and from 15:00 to 15:30 on days when the schools are open. You choose how often they stop it. ([#41](https://github.com/Vanord/traffic-simulator/pull/41))
- **School crossings.** Mark any crossing as a school crossing, and more people come at school times, so vehicles have to stop more often. You choose how often somebody comes. ([#41](https://github.com/Vanord/traffic-simulator/pull/41))
- **Save a whole city to one file.** **Save this city to a file**, in **My plan** and under **Share my city**, keeps the map with all its zones, its name, your changes and the traffic settings together. Open the file in another browser or in the desktop app, without the internet. On Windows a double-click on it opens the app. The files now end in `.trafficlab`. Files that you saved before still open, but version 1.3 and older can't open the new ones. ([#44](https://github.com/Vanord/traffic-simulator/pull/44))
- **The Windows app also comes as a zip file** that you can use without installing anything. ([#43](https://github.com/Vanord/traffic-simulator/pull/43))

### Better

- **Vehicles enter a roundabout as soon as nobody is in their way.** Before, a single car on it could keep everybody else waiting until it had left. ([#46](https://github.com/Vanord/traffic-simulator/pull/46))
- **No more needless stops at a give way.** Vehicles drive on when nobody can get in their way, for example when the other street only turns into a lane of its own. Before, they also waited for long vehicles in the lane beside them, and for a queue that they would not have blocked. ([#36](https://github.com/Vanord/traffic-simulator/pull/36))
- **A queue uses the empty space on a junction** when it is in nobody's way there. Before, it stopped at the line even where the other street has lanes of its own. ([#49](https://github.com/Vanord/traffic-simulator/pull/49))
- **Vehicles no longer block each other where a street gets more lanes**, for example just before a roundabout. Before, a vehicle on its way to a free lane could stop behind the end of a queue in the lane beside it, and everybody coming the other way waited for it. ([#42](https://github.com/Vanord/traffic-simulator/pull/42))
- The give way line is now drawn only across the lanes that really have to give way. ([#36](https://github.com/Vanord/traffic-simulator/pull/36))
- **The car parks of an imported map work straight away.** Cars park there as part of the usual traffic. Click a sign to see how full it is and to change its type and its places. There is no button to press first, and they don't count as areas. ([#40](https://github.com/Vanord/traffic-simulator/pull/40))
- A map can have 100 areas of your own, up from 20. ([#40](https://github.com/Vanord/traffic-simulator/pull/40))

### Fixed

- In rare cases all traffic stopped moving when a driver at a full junction looked for another way. ([#50](https://github.com/Vanord/traffic-simulator/pull/50))

### Good to know

- Your saved plans and the links that you shared keep working.
- Traffic flows differently at junctions and roundabouts now, so test results can differ from earlier ones. Test a plan again before you compare it with an older result.
- On imported maps that show car parks, some trips now end or start at a car park and no longer at the door. Test results can differ there too.
- The translations of the new texts have not been checked by native speakers yet.

## 1.3 (2 January 2027)

### New

- **A desktop app for Windows and Linux**, with its own window and icon. It works without the internet, except for importing maps and loading hills, and asks where to save your files. Your maps and plans in the browser stay there, and you can move them over with **Save all my maps and changes**. Get it from the [latest release](https://github.com/Vanord/traffic-simulator/releases/latest). ([#33](https://github.com/Vanord/traffic-simulator/pull/33))
- **Levels for bridges and tunnels, from −5 to +5.** Every bridge and tunnel shows its level on the map. You can set the level of any street and of every new road. Streets on different levels pass over or under each other without a junction. The page tells you when a slope gets steeper than on real roads. ([#32](https://github.com/Vanord/traffic-simulator/pull/32))
- **New roads can join a bridge or a tunnel**, for example with a ramp up from the ground. ([#32](https://github.com/Vanord/traffic-simulator/pull/32))
- To get the exact levels from OpenStreetMap on a map that you have already, press **Update this map**. Until then every bridge is on level +1 and every tunnel on −1. ([#32](https://github.com/Vanord/traffic-simulator/pull/32))
- **Hills on the map.** The ground is shaded where it rises and falls, and every street shows how high it lies, how much it climbs and how steep it gets. Your maps load the heights once, when you open them. Turn the shading off with **Hide hills**. Hills do not slow vehicles down yet. ([#32](https://github.com/Vanord/traffic-simulator/pull/32))
- **Slope warnings count the hill.** A ramp that goes up a hillside is steeper than one on flat land, and the page now says so. ([#32](https://github.com/Vanord/traffic-simulator/pull/32))
- **Crossings with lights for people on foot.** Put one anywhere along a street, drag it to move it, and watch people press the button and cross. You choose how long after the button the lights change, how long people have green, and how soon they can get green again. ([#25](https://github.com/Vanord/traffic-simulator/pull/25))
- **A step for people on foot at junctions with lights**, added with one button. Every street with a light waits while people cross. ([#25](https://github.com/Vanord/traffic-simulator/pull/25))
- **Choose what an area is right on the map.** Press **Draw an area** and pick a school, shops, homes or one of your own kinds of place from the coloured buttons before you draw. Click an area later to change it the same way. ([#26](https://github.com/Vanord/traffic-simulator/pull/26))
- **Car parks with a type and a number of places.** Draw an area and choose **Car park**. Then say what it is for (general, hospital, shops, airport or train station) and how many places it has, such as 40. Cars fill it and leave it, and when it is full, drivers go on to the next one. ([#27](https://github.com/Vanord/traffic-simulator/pull/27))
- **Imported maps mark their car parks** with a P and a picture of their type. Click one to use it in your plan. Press **Update this map** to get this on a map that you have already. ([#27](https://github.com/Vanord/traffic-simulator/pull/27))
- **Imported maps bring their speed bumps, crossings with lights, and streets where lorries may not go**, as far as OpenStreetMap knows them. You can move, change or remove each one. ([#31](https://github.com/Vanord/traffic-simulator/pull/31))
- **Update a saved map with one click.** When the page learns to read more from OpenStreetMap, your saved maps show what is new and an **Update this map** button. Your changes stay, and most maps need no download. ([#31](https://github.com/Vanord/traffic-simulator/pull/31))
- **Switch between the light and the dark theme** with the moon or sun at the top. Your choice is kept in this browser. Until you press it, the page follows your device, as before. ([#30](https://github.com/Vanord/traffic-simulator/pull/30))

### Better

- **New roads can join a roundabout where you click.** Before, they always ran to its middle, so the page often refused them as too close to another street. Now the road joins at the edge of the circle, and you can drag its end round to another side. This works for roundabouts on the map and for those you make yourself. ([#28](https://github.com/Vanord/traffic-simulator/pull/28))
- Speed limits that change along a street, or differ by direction, now show as signs. Before, one limit counted for the whole street. ([#31](https://github.com/Vanord/traffic-simulator/pull/31))
- The lanes inside car parks no longer look like streets on imported maps, and car park buildings are no longer coloured as stations. Maps that you have already need **Update this map**. ([#27](https://github.com/Vanord/traffic-simulator/pull/27))

### Good to know

- Your saved plans and the links that you shared keep working.
- Windows warns about an unknown publisher when you install the desktop app, because the app is not signed. It does not update itself: get the new file from the latest release.
- How many people come to a crossing is a guess that you can change. The crossings that come with a map start with the same guess.
- After an update, the page works out the amount of traffic on that map again, so test results can differ from earlier ones.
- How many cars come to a car park in an hour is an estimate from its type and its places. Where the map doesn't say how many places there are, that is an estimate too.
- The translations of the new texts have not been checked by native speakers yet.

## 1.2 (1 January 2027)

### New

- **Delete any street, or only a part of it, and draw it again.** This works on built-in and imported maps. Split a street to choose the part. A new road between the two ends becomes part of the same street. ([#22](https://github.com/Vanord/traffic-simulator/pull/22))
- **Choose the exits for each lane into a roundabout**, as on a turbo roundabout. Click the dot of a lane and then its exits, or let the page share them between the lanes. Lanes that you kept for the first exit stay as they are. ([#21](https://github.com/Vanord/traffic-simulator/pull/21))

### Better

- **Fewer needless junctions on imported maps.** Where a road with two separate carriageways becomes an ordinary two-way road, tiny links for turning round no longer break it into pieces. Press **Import this map again** to get this on a map that you have already. ([#22](https://github.com/Vanord/traffic-simulator/pull/22))
- Setting up lights is easier: every button in a step shows the street it leads to, and its arrow points the same way as on the map. Point at a button to see that way on the map. ([#20](https://github.com/Vanord/traffic-simulator/pull/20))
- At junctions where a street bends, every way on now has a light of its own. Before, two ways to the same side shared one button. Your saved lights keep working. ([#20](https://github.com/Vanord/traffic-simulator/pull/20))
- The arrows for lanes show the letters of the streets they lead to. ([#20](https://github.com/Vanord/traffic-simulator/pull/20))
- The **+** and **−** buttons that add or remove a lane before a junction now work on every street. On some they did nothing useful. ([#21](https://github.com/Vanord/traffic-simulator/pull/21))

### Good to know

- Your saved plans and the links that you shared keep working. Lights and roundabout lanes that you set up before stay as they are.
- Maps that you imported before need "Import again" to lose the needless junctions. Your changes move over to the fresh map.
- The translations of the new texts have not been checked by native speakers yet.

## 1.1 (1 January 2027)

### New

**Streets and junctions**

- **Draw new roads**, straight or curved: one-way and two-way streets, dual carriageways and highways. A road joins every street that it crosses, or passes over them on a bridge. ([#3](https://github.com/Vanord/traffic-simulator/pull/3), [#5](https://github.com/Vanord/traffic-simulator/pull/5))
- **Signs on the map.** Put up speed limits, lorry bans, give way and stop signs by clicking a street. ([#3](https://github.com/Vanord/traffic-simulator/pull/3))
- **Speed signs anywhere along a street, and speed bumps.** Drag them to move them. ([#5](https://github.com/Vanord/traffic-simulator/pull/5))
- **Split a street in two parts**, for example to give one of them an extra lane. ([#5](https://github.com/Vanord/traffic-simulator/pull/5))
- **Traffic lights step by step.** Choose which approaches have lights, give a turn its own green, and put lights on a roundabout. ([#7](https://github.com/Vanord/traffic-simulator/pull/7))
- **Directions that only buses may use.** Imported maps read them from OpenStreetMap, and you can set them yourself. ([#14](https://github.com/Vanord/traffic-simulator/pull/14))

**Traffic**

- **Whole days, hour by hour:** a weekday with schools open or closed, a Saturday, a Sunday or Christmas shopping. You can also make your own days and your own kinds of place, and see when it jams. ([#2](https://github.com/Vanord/traffic-simulator/pull/2))
- **Your own times and amounts**, to the minute, such as 250% from 7:45 to 8:30. Save a day to a file and load it again on any map. ([#12](https://github.com/Vanord/traffic-simulator/pull/12))
- **Traffic from outside the map.** Raise or lower what each street brings in or takes away at the edge. ([#9](https://github.com/Vanord/traffic-simulator/pull/9))

**Maps, plans and the page**

- **Larger maps**, up to 40 km across instead of 10 km. Choose which roads a map keeps: the largest maps have only highways and major roads. ([#13](https://github.com/Vanord/traffic-simulator/pull/13))
- **Share my city:** a button makes a link that opens the same map with all your changes. ([#8](https://github.com/Vanord/traffic-simulator/pull/8))
- **My plan** lists every change by place, each with its own Remove button. ([#4](https://github.com/Vanord/traffic-simulator/pull/4))
- **A menu on the map** with buttons for what you can do right now. ([#3](https://github.com/Vanord/traffic-simulator/pull/3))
- **Save only the open map** to a file, not just all maps together. ([#1](https://github.com/Vanord/traffic-simulator/pull/1))
- **Six more languages:** German, French, Spanish, Portuguese, Italian and Polish. ([#11](https://github.com/Vanord/traffic-simulator/pull/11))
- A link to [buy me a coffee](https://buymeacoffee.com/vanord), if you like the simulator. ([#10](https://github.com/Vanord/traffic-simulator/pull/10))

### Better

- Through traffic keeps to main roads. It takes local streets, slow streets or streets with bumps only when there is no other way or the main roads are jammed. ([#5](https://github.com/Vanord/traffic-simulator/pull/5))
- A street that no other street joins is now one piece, without needless give way points along it. ([#5](https://github.com/Vanord/traffic-simulator/pull/5))
- Lights skip a step that nobody is waiting for. ([#7](https://github.com/Vanord/traffic-simulator/pull/7))

### Fixed

- Odd kerb shapes at some junctions on imported maps, where two streets lay on top of each other. Vehicles on them drove through each other, and only one of the two could be clicked. ([#6](https://github.com/Vanord/traffic-simulator/pull/6))
- Cars no longer drive in a direction that is only for buses. ([#14](https://github.com/Vanord/traffic-simulator/pull/14))

### Good to know

- Test results can differ a little from version 1.0, because through traffic chooses other streets and lights skip empty steps.
- Maps that you imported before need "Import again" to get the directions for buses only.
- London locks up at 250% traffic and stays jammed for hours. The page warns you above about 150%.
- A 40 km map of a very large city is slow. London took about 70 seconds to build in our test, and Warsaw about 15.
- The translations have not been checked by native speakers yet.

## 1.0 (1 January 2027)

The first version on GitHub and on the website.

- Simulates traffic on real streets in London (Bank), Paris (Opéra) and New York (Midtown), driving on the left or on the right.
- Import any place from OpenStreetMap, from 600 m to 10 km across, and grow it zone by zone. Imported maps are saved only in your own browser.
- Turn a crossroads into a roundabout, mini roundabout, traffic lights or a give-way junction, or let the page try every type for you.
- Drag coloured arrows to decide which lane leads where, including on roundabouts.
- Add or remove a lane just before a junction, and set bus lanes, one-way streets, speed limits and lorry bans.
- Draw an area, mark it as a school, shops and so on, and raise or lower its traffic.
- Click a vehicle to see where it is going and why.
- Test your plan against today's layout to see whether the jams get better.
