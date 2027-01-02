# Contributing

Thank you for helping with City traffic lab. You don't have to write code to help.

Everybody who takes part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Report a mistake or suggest an idea

[Open an issue](https://github.com/Vanord/traffic-simulator/issues/new/choose) and pick the form that fits. A **Share my city** link helps a lot, because it opens the same map with your changes. The link holds the place and your whole plan, and everybody can read an issue.

Report security problems privately, as [SECURITY.md](SECURITY.md) explains.

## Correct a translation

The texts are in the [`lang`](lang) folder, one file for each language. The English text is on the left and the translation on the right. Change only the right side, and keep marks such as `{0}` and `<b>`.

## Change the code

It is plain JavaScript, with no build step and nothing to install.

1. Fork the repository and start a branch from `develop`. `main` is the live website.
2. Run `python3 -m http.server` in the folder and open http://localhost:8000.
3. Read the rules that are easy to break in [CLAUDE.md](CLAUDE.md). It is written for AI coding assistants, but the rules are the same for people. [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) explains how each feature works.
4. Make your change. For a large one, please open an issue first, so that we can agree on it before you spend the time.
5. Run the tests for what you changed. They need Node, and `CLAUDE.md` lists them. Then try the change on the page too, in a city that drives on the left (London) and one that drives on the right (Paris).
6. Open a pull request with `develop` as the base. GitHub suggests `main`, so set the base yourself.

If people will notice the change, add a line under "Next" in [CHANGELOG.md](CHANGELOG.md), and update the page about it in the [`wiki`](wiki) folder. Every new text on the page needs a translation in each file in `lang`, and `node tests/lang.js` finds what is missing. If you don't speak a language, say so in the pull request.

Please don't add a library or a build step without asking first.

## What happens next

This is a hobby project, so an answer may take a week or two.

## Licence

What you contribute is published under the licence in the [LICENSE](LICENSE) file. The map data has a licence of its own, see [DATA-LICENSE.md](DATA-LICENSE.md).
