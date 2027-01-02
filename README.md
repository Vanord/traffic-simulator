# City traffic lab

Try out fixes for real traffic jams, in your browser. City traffic lab simulates traffic on real street maps. Change a junction or a street, then test your plan against today's layout to see whether the jams get better.

**[Open the simulator](https://vanord.github.io/traffic-simulator/)** · [Get the desktop app](https://github.com/Vanord/traffic-simulator/releases/latest) · [Read the guide](https://github.com/Vanord/traffic-simulator/wiki)

![Coloured arrows showing where each lane leads at 7th Avenue and West 42nd Street](docs/lane-lines.png)

## What you can do

- Turn a crossroads into a roundabout, mini roundabout or plain crossroads, each with or without traffic lights, or let the page try every type for you.
- Set up traffic lights step by step: choose which approaches have lights, give a turn its own green, and put lights on a roundabout of any size.
- Drag coloured arrows to decide which lane leads where, including on roundabouts.
- Add or remove a lane just before a junction, and set bus lanes, one-way streets, speed limits and lorry bans.
- Draw new roads, straight or curved: one-way and two-way streets, dual carriageways and highways, with a car park at the end if you like.
- See the signs on the map, and put up speed limits, lorry bans, give way and stop signs by clicking a street. A speed sign can stand anywhere along a street, and speed bumps too.
- Put crossings on a street, with or without lights, or a school guard who stops the traffic. Set how soon the lights change and how many people come.
- Split a street in two parts, for example to give one of them an extra lane.
- Through traffic keeps to main roads, and takes local streets or streets with bumps only when it has to.
- Draw an area, mark it as a school, shops and so on, and raise or lower its traffic.
- Raise or lower the traffic that a main road or highway brings in from outside the map, or takes away.
- Run a whole day, hour by hour: a weekday with schools open or closed, a Saturday, a Sunday or Christmas shopping. Draw your own day and your own kinds of place, and see when it jams.
- Set the amount of traffic yourself, to the minute, such as 250% from 7:45 to 8:30. Save the day to a JSON file and load it again, on any map.
- Click a vehicle to see where it is going and why.
- Share your city: a button makes a link that opens the same map with all your changes. Nothing is stored online, everything is in the link.
- Seven languages: English, German, French, Spanish, Portuguese, Italian and Polish. The page follows your browser, and a list at the top changes it.
- Import any place from OpenStreetMap, from 600 m to 40 km across, and grow it zone by zone. Choose which roads to keep: every street, or only main streets, larger roads or highways for a large area. Imported maps are saved only in your own browser.

London (Bank), Paris (Opéra) and New York (Midtown) are included.

![Two drawn areas in Paris, a school and shops, with their own traffic](docs/marked-areas.png)

## Desktop app

The simulator is also an app for Windows and Linux, including the Steam Deck. It is free too, and made from the same code as the website. Get it from the [latest release](https://github.com/Vanord/traffic-simulator/releases/latest):

- **Windows:** `City-traffic-lab-Windows-Setup.exe`. Windows may say that the publisher is unknown, because the app is not signed. Choose **More info**, then **Run anyway**. `City-traffic-lab-Windows.zip` is the same app without an installer: unzip it and open `City traffic lab.exe`.
- **Linux and Steam Deck:** `City-traffic-lab-Linux.AppImage`. Allow it to run as a program in its properties, then open it.

[desktop/README.md](desktop/README.md) explains how to build it yourself.

## How far to trust it

Streets, lights and bus lines come from OpenStreetMap. Traffic volumes, light timings and some lane counts are estimates, and there are no pedestrians, cyclists or parked cars. Read the results as better or worse, not as a forecast.

## Run it yourself

It is plain JavaScript with no build step and nothing to install. In this folder:

```
python3 -m http.server
```

Then open http://localhost:8000. Any static web host works too.

[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) explains how the features work, how to add a city and how to run the tests.
[CLAUDE.md](CLAUDE.md) is a short guide to the code for AI coding assistants, and a good start for people too.

[CHANGELOG.md](CHANGELOG.md) has the release notes: what is new in each version.

## Help with it

Reports, ideas, translations and code are all welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how. Changes go to the `develop` branch first, so please open pull requests against it. The website shows `main`. [ACCESSIBILITY.md](ACCESSIBILITY.md) says what works without a mouse or with other aids, and what doesn't yet.

## Support

The simulator is free. If you like it, you can [buy me a coffee](https://buymeacoffee.com/vanord).

## Licence

The code is under the [MIT licence](LICENSE). The map data is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and Overture Maps Foundation, under the Open Database License. See [DATA-LICENSE.md](DATA-LICENSE.md).
