City traffic lab is open source, under the [MIT licence](https://github.com/Vanord/traffic-simulator/blob/main/LICENSE). Help is welcome, also from people who don't write code. [CONTRIBUTING.md](https://github.com/Vanord/traffic-simulator/blob/main/CONTRIBUTING.md) has the steps for a pull request.

## Without code

- [Report a mistake or an idea](https://github.com/Vanord/traffic-simulator/issues/new/choose), with a **Share my city** link if you can.
- Correct a translation. The texts are in the [`lang` folder](https://github.com/Vanord/traffic-simulator/tree/main/lang), one file for each language.
- Improve this wiki, see below.

## Run it on your computer

It is plain JavaScript. There is nothing to install or build.

```
git clone https://github.com/Vanord/traffic-simulator.git
cd traffic-simulator
python3 -m http.server
```

Then open http://localhost:8000.

## Change the code

- [CLAUDE.md](https://github.com/Vanord/traffic-simulator/blob/main/CLAUDE.md) is the short guide: what each file does, how to run the tests, and the rules that are easy to break.
- [docs/DEVELOPMENT.md](https://github.com/Vanord/traffic-simulator/blob/main/docs/DEVELOPMENT.md) explains how each feature works, and the format of maps and plans.
- Open pull requests against the `develop` branch. `main` is the live website.

## Change this wiki

The pages are in the [`wiki` folder](https://github.com/Vanord/traffic-simulator/tree/main/wiki) of the repository. When a change there reaches `main`, it is copied here. Change the files in that folder and not the pages here, because the next copy replaces what was written here.

## The map data

The maps have a licence of their own. If you share them, keep the credit to OpenStreetMap and Overture Maps, see [DATA-LICENSE.md](https://github.com/Vanord/traffic-simulator/blob/main/DATA-LICENSE.md).
