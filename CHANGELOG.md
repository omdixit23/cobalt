# Changelog

## 0.7.0

- Apps now open in your normal browser (a new tab). No separate app window any more. `COBALT_BROWSER` picks another browser.
- New shorthand: `loop until`, `each x where`, `1..10 by 3`, `x between a and b`.
- A much bigger standard library, 30+ new modules: `stats`, `units`, `money`, `matrix`, `geometry`, `calc`, `string`, `lists`, `sets`, `graph`, `grid`, `heap`, `trie`, `algo`, `diff`, `semver`, `color`, `encode`, `url`, `yaml`, `ini`, `toml`, `md`, `html`, `svg`, `term`, `img` (PNG), `sound` (WAV), `rng`, `game`, `fake`, `cipher`, `intl`, `emitter`, `state`. `math` and `time` have many more actions.
- Library mistakes (huge numbers, bad input) give a plain Cobalt error, never a JavaScript crash. Markdown and HTML output blocks unsafe links.
- 4 new library test files.

## 0.6.2

- Fixed: the Study Hub example (and any `(? a == b => x | _ => y)` inside brackets) stopped with "Expected `=>` after the check". `b => x` was read as a JavaScript arrow action.
- The app tests now load every app example, so a broken example fails the tests.

## 0.6.1

- JavaScript `switch` now runs on into the cases below until `break`, like JavaScript.
- `for (let i = 0; ...)` gives each pass its own `i`, so functions made in the loop keep their own value.
- One-line blocks like `function f() { a; b }` run correctly, and `"${x}"` in normal text keeps its `$`.
- The web server answers a bad request with 400 instead of stopping.
- Fixed the cobalt.exe build.

## 0.6.0

- Code written JavaScript- or Python-style now runs: `if`/`else`, `for`, `while`, `function`/`def`, arrows and lambdas, `let`/`const`, `return`, `switch`/`match`, `try`/`catch`, `{ }` and `:` blocks, `//` and `#` comments, `'` and backtick strings, `print`, `console.log` and their usual built-ins.
- Classes (`class`, `extends`, `super`, `static`, getters), enums, destructuring, spread, comprehensions, slices, `async`/`await`.
- Modules: `import`/`export`/`from ... import` between files.
- Standard library: `fs`, `path`, `os`, `time`, `random`, `json`, `csv`, `regex`, `http` (requests and a web server), `db` (SQLite), `crypto` (passwords, JWT, hashes), `template`, `validate`, `zip`, `log`, `cache`.
- Tools: `cobalt new`, `cobalt check`, `cobalt test`, `cobalt fmt`.

## Earlier

- Mac download: `cobalt.pkg` for Apple Silicon and Intel, built and tested on GitHub's Mac machines.
- On a Mac without Chrome, Edge or Brave, apps open in the default browser.

- New example: `ledger.cbt`, a money tracker with a budget, charts, search and undo.
- Fixed: a watcher (`on`) on a live value that uses an action no longer fails with "depends on itself".

## 0.3.0

- Cobalt now has its own syntax: `:=`, `<-`, `=>`, `>>` and `?`, with indentation for blocks.
- App windows: layouts, charts, animations, dialogs, tabs, canvas games and styling.
- Live values, time travel (`rewind`), pipes, match and watchers (`on`).
- `cobalt.exe`: one file that installs itself on Windows, with no Node.js needed.
- Programs can read and write files only inside their own folder.
- Friendlier errors, and a test that runs every example in the docs.
