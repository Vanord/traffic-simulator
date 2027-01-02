# Accessibility

City traffic lab should be usable by as many people as possible. It is a hobby project and has not been audited, so this page says what works, what doesn't yet, and how to tell us about a barrier.

## What works

- **Keyboard:** the buttons, lists and sliders in the top bar and the panel can be reached with Tab, and the chosen one has a visible outline. There are keys to pause, zoom, move the map, undo and redo. The round buttons on the map have keys too, which you can change. The [guide](https://github.com/Vanord/traffic-simulator/wiki/Getting-started#keys) lists them.
- **Less motion:** when your device asks for reduced motion, the traffic starts paused and the map jumps to a place instead of gliding there.
- **Light and dark:** the page follows your device, and a button at the top switches between the two.
- **Labels:** buttons that show only a sign, such as the zoom buttons, have a name for screen readers.
- **Languages:** the page is in English, German, French, Spanish, Portuguese, Italian and Polish.

## Known limits

- **The map is a picture.** A screen reader can't read the streets, vehicles or signs on it.
- **Some things need a mouse or a finger.** Choosing any street or junction on the map, drawing roads and areas, and dragging lane arrows can't be done with the keyboard alone. You can open the junctions in the list **Where it jams now** from the keyboard.
- **Some information on the map is shown by colour**, such as where each lane leads.
- We have not tested with screen readers, and have not measured the page against the Web Content Accessibility Guidelines (WCAG).

## Where it runs

The website needs a current browser, on a computer, tablet or phone. The desktop app for Windows and Linux shows the same page, so the same limits apply there.

## Report a barrier

[Open an accessibility report](https://github.com/Vanord/traffic-simulator/issues/new?template=accessibility.yml) and say what you wanted to do and what stopped you. An answer may take a week or two.

If you change the page, please check that new buttons can be reached with Tab and have a name, and that nothing is shown by colour alone.
