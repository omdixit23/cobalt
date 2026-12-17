<p align="center"><img src="assets/logo.png" width="120" alt="Cobalt logo"></p>

<h1 align="center">Cobalt</h1>

<p align="center">
  <b>A small programming language for building real apps.</b><br>
  Every program with a <code>window</code> block opens as an app in your browser.
</p>

<p align="center">
  <a href="https://github.com/omdixit23/cobalt/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/omdixit23/cobalt?color=2456e6"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-2456e6"></a>
  <img alt="Windows and Mac" src="https://img.shields.io/badge/platform-Windows%20%7C%20Mac-2456e6">
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-0-2456e6">
</p>

<p align="center">
  <a href="https://github.com/omdixit23/cobalt/releases/latest/download/cobalt.exe"><b>Download for Windows</b></a> ·
  <a href="https://github.com/omdixit23/cobalt/releases/latest/download/cobalt.pkg"><b>Download for Mac</b></a> ·
  <a href="https://cobalt.omdixit.workers.dev">Website</a> ·
  <a href="DOCS.md">Read the docs</a> ·
  <a href="examples">See the examples</a>
</p>

---

Cobalt has its own small syntax, with **five symbols** to learn. It comes with apps that open in your browser, layouts, charts, animations, dialogs, tabs, games and saved data built in. It also has a few superpowers: **live values**, **time travel**, **pipes**, **match** and **watchers**.

```cobalt
count := 0
window "Counter" =>
  title "{count}", animate: "pop"
  button "Add one", kind: "primary" => count += 1
```

These four lines are a whole app. Run them and your browser opens the app, and the number updates every time you click.

<table>
  <tr>
    <td><a href="examples/ledger.cbt"><img src="assets/screenshots/ledger.png" alt="Ledger, a money tracker made in Cobalt, with a balance, a donut chart and a line chart"></a></td>
    <td><a href="examples/studyhub"><img src="assets/screenshots/studyhub.png" alt="Study Hub, a multi-page study app made in Cobalt, with a sidebar, stats and a pie chart"></a></td>
  </tr>
  <tr>
    <td align="center"><b>Ledger</b>: a money tracker with charts and undo</td>
    <td align="center"><b>Study Hub</b>: tasks, notes and a focus timer</td>
  </tr>
</table>

Both are real Cobalt programs in [`examples/`](examples). Run `cobalt examples/ledger.cbt` to open one.

> **New in 0.7:** apps open in your browser, new shorthand (`loop until`, `each x where`, `1..10 by 3`, `between`) and 30+ new library modules. See the [changelog](CHANGELOG.md).

## Contents

- [Install](#install)
- [The five symbols](#the-five-symbols)
- [A quick tour](#a-quick-tour)
- [Apps](#apps)
- [JavaScript and Python habits](#javascript-and-python-habits)
- [Standard library](#standard-library)
- [Examples](#examples)
- [Commands](#commands)
- [How it works](#how-it-works)
- [Why I made Cobalt](#why-i-made-cobalt)
- [Contributing](#contributing)
- [License](#license)

## Install

**Windows (easiest):** download [cobalt.exe](https://github.com/omdixit23/cobalt/releases/latest/download/cobalt.exe) and double-click it. It installs itself, and you don't need Node.js or anything else. You get:

- the `cobalt` command in every new terminal
- the Cobalt icon on `.cbt` files, so double-clicking one runs it

Check it worked: open a **new** terminal and run `cobalt --version`.

**Mac:** download [cobalt.pkg](https://github.com/omdixit23/cobalt/releases/latest/download/cobalt.pkg) (macOS 13.5 or newer, Apple Silicon or Intel). It isn't signed with a paid Apple account, so the first time:

1. Double-click `cobalt.pkg` and click **Done** at the warning.
2. Open **System Settings → Privacy & Security**, scroll to Security, click **Open Anyway** and type your password.
3. Double-click `cobalt.pkg` again, click **Open Anyway** and follow the installer.

Check it worked: open Terminal and run `cobalt --version`. App windows open in Chrome, Edge or Brave, or in Safari as a tab.

**From source** (needs Node.js 18 or newer):

```powershell
git clone https://github.com/omdixit23/cobalt.git
cd cobalt
powershell -ExecutionPolicy Bypass -File install.ps1
```

To remove it: `powershell -ExecutionPolicy Bypass -File install.ps1 -Uninstall`.
On other systems: run `npm install -g .` inside the folder. App windows use Edge, Chrome or Chromium if one is installed.

## The five symbols

| Symbol | Say it as | Example |
|---|---|---|
| `:=` | "make / change" | `age := 15` |
| `<-` | "live value" | `total <- price + 2` |
| `=>` | "do this" | `loop 3 => out "hi"` |
| `>>` | "pass along" | `scores >> sort >> out` |
| `?` | "check" | `? age >= 18 => out "adult"` |

Comments start with `~`. Blocks are made with indentation, not `{ }`.

## A quick tour

```cobalt
price := 20
total <- price + 2          ~ live: always up to date
price := 50
out total                   ~ 52

score := 10
score := 40
rewind score                ~ time travel
out score                   ~ 10

[5, 2, 9] >> sort >> out    ~ [2, 5, 9]

age := 15
? age >= 18 => out "adult"
| age >= 13 => out "teen"
| _ => out "kid"
```

| Feature | What it does |
|---|---|
| **Live values** `<-` | A value that recalculates itself whenever what it depends on changes. |
| **Time travel** `rewind` | Every value remembers its history, so you can step back. |
| **Pipes** `>>` | Pass a value through steps: `a >> f` means `f a`. |
| **Match** `? \|` | Compare a value against values, ranges, options and list patterns. |
| **Watchers** `on` | Run code each time a condition *becomes* true. |
| **Friendly errors** | Errors say what went wrong in plain words and give a hint. |

The full guide is in **[DOCS.md](DOCS.md)**. It has short sections, and every code example in it is run by the tests.

## Apps

Add a `window` block and your program becomes an app. The block runs again whenever a value changes, so the page always shows the current values.

- **Layout:** `row`, `column`, `grid`, `card`, `sidebar`, `nav`, `dialog`, `tabs`, `scroll`
- **Content:** `title`, `text`, `markdown`, `image`, `table`, `chart` (bar, line, area, pie, donut), `stat`, `badge`, `progress`
- **Controls:** `button`, `input`, `checkbox`, `switch`, `slider`, `select`, `radio`, `file_picker`, all with `bind:`
- **Games:** `canvas` with shapes and sprites, `on_key`, `keys_down()`, `every 1/60 =>` for a game loop
- **Style:** colours, gradients, shadows, hover and press states, Google fonts, and 15 animations
- **Extras:** `toast`, `confetti`, `speak`, `copy`, timers, and `save` / `load` to keep data between runs
- **Bigger apps:** split one app across files with `use "pages.cbt"`

## JavaScript and Python habits

Code written JavaScript- or Python-style runs as it is, so you (or a chatbot) can write it the way you already know:

```cobalt
const prices = [3, 8, 12];
let total = 0;
for (const p of prices) {
  if (p > 5) total += p;
}
console.log(`total: ${total}`);

def grade(score):
    return "A" if score >= 90 else "B"
print([grade(s) for s in [95, 70]])
```

Classes (`extends`, `super`, `static`), enums, modules (`import` / `export`), destructuring, spread, comprehensions, slices and `async` / `await` all work. See [DOCS.md](DOCS.md#19-coming-from-other-languages).

## Standard library

Nearly 60 modules and about 600 actions, built in. Nothing to install: `import stats` and go.

| Area | Modules |
|---|---|
| Numbers | `math`, `stats`, `units`, `money`, `matrix`, `vec`, `geometry`, `calc`, `bits` |
| Text and time | `string`, `time`, `intl`, `regex`, `template`, `cipher`, `encode` |
| Data | `lists`, `sets`, `graph`, `grid`, `heap`, `trie`, `algo`, `diff`, `semver` |
| Files and formats | `fs`, `path`, `json`, `csv`, `yaml`, `ini`, `toml`, `md`, `html`, `url`, `zip` |
| Make things | `img` (PNG), `sound` (WAV), `svg` (charts), `color`, `term` |
| Fun | `game`, `rng`, `fake`, `emitter`, `state`, `random` |
| Servers | `http` (requests and a web server), `db` (SQLite), `crypto`, `validate`, `cache`, `log`, `os` |

Every action is listed in [DOCS.md](DOCS.md#standard-library).

```cobalt
import db
users := db.open(":memory:")
users.run("CREATE TABLE users (name TEXT)")
users.insert("users", {name: "Ada"})
out users.one("SELECT * FROM users").name
```

A REST API with a database is about ten lines: see [DOCS.md](DOCS.md#standard-library).

## Examples

Run any of these with `cobalt examples/<name>.cbt`.

| Example | What it shows |
|---|---|
| [`hello.cbt`](examples/hello.cbt) | The first program |
| [`basics.cbt`](examples/basics.cbt) | Values, lists, maps, loops and actions |
| [`features.cbt`](examples/features.cbt) | Live values, time travel, pipes, match and watchers |
| [`counter.cbt`](examples/counter.cbt) | The smallest app |
| [`todo.cbt`](examples/todo.cbt) | A to-do list that remembers your tasks |
| [`game.cbt`](examples/game.cbt) | Catch the coin: a canvas game with the arrow keys |
| [`clock.cbt`](examples/clock.cbt) | A live clock with a stopwatch |
| [`form.cbt`](examples/form.cbt) | Every kind of input in one form |
| [`bank.cbt`](examples/bank.cbt) | A tiny bank account with an undo button (time travel) |
| [`guess.cbt`](examples/guess.cbt) | Guess the number, in the terminal |
| [`fizzbuzz.cbt`](examples/fizzbuzz.cbt) | FizzBuzz with match |
| [`portfolio.cbt`](examples/portfolio.cbt) | A website-style page |
| [`studyhub/`](examples/studyhub) | A multi-page app: dashboard, tasks, notes, focus timer |
| [`ledger.cbt`](examples/ledger.cbt) | Ledger, a money tracker: budget, charts, search and undo with time travel |

## Commands

| Command | What it does |
|---|---|
| `cobalt file.cbt` | run a program (apps open in your browser) |
| `cobalt file.cbt --no-window` | run it in the terminal instead |
| `cobalt new my-app` | make a project folder with a starter app and a test |
| `cobalt test` | run the tests (files named `*_test.cbt`) |
| `cobalt check` / `cobalt fmt` | find mistakes without running / tidy the spacing |
| `cobalt` | interactive mode: type code, see results (`exit` to leave) |
| `cobalt --install` | install or update Cobalt on this PC |
| `cobalt --version` / `--help` | show the version / help |

## How it works

Cobalt is written in plain JavaScript and has **no dependencies**.

```
src/lexer.js        text -> tokens (with indentation)
src/parser.js       tokens -> syntax tree
src/interpreter.js  runs the tree: live values, history, watchers
src/builtins.js     built-in actions (math, text, lists, files)
src/stdlib.js       modules: files, http, db, crypto...
src/lib/            the big library: numbers, data, formats, fun
src/ui.js           window blocks -> a page description
src/window.js       opens the app in your browser and keeps it in sync
src/cli.js          the cobalt command and the interactive mode
```

`cobalt.exe` is a [Node.js single executable application](https://nodejs.org/api/single-executable-applications.html): Node.js and Cobalt packed into one file. To build it:

```powershell
npm install --prefix tools/.postject postject@1.0.0-alpha.6
node tools/build-exe.mjs
```

On a Mac this makes `dist/cobalt`. `cobalt.pkg` is built on GitHub by [`.github/workflows/mac.yml`](.github/workflows/mac.yml) for every release.

Run all the tests with `npm test`. That covers every example, every error case, the app checks and every docs example.

## Why I made Cobalt

Most languages people use to build apps and websites felt too complicated to understand if you are just starting out. I wanted a language that someone who has never coded could pick up and actually build something with. Cobalt is that: a few symbols, plain words, and apps without the setup.

**Om Dixit**, student developer, 14

## Contributing

Ideas, bug reports and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. To report a security problem, see [SECURITY.md](SECURITY.md).

## License

Cobalt is released under the [MIT License](LICENSE).
`cobalt.exe` includes Node.js, which is under its own licenses. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
