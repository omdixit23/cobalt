<p align="center"><img src="assets/logo.png" width="120" alt="Cobalt logo"></p>

# Cobalt

A small programming language for building real apps, with its own look. Every program with a `window` block opens as its own app window, with layouts, charts, animations, dialogs, tabs, games and saved data built in. Plus a few superpowers: **live values**, **time travel**, **pipes**, **match** and **watchers**.
Cobalt files end in `.cbt`.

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

```cobalt
count := 0
window "Counter" =>
  title "{count}", animate: "pop"
  button "Add one", kind: "primary" => count += 1
```

## Install (Windows)

**Easiest:** copy `dist/cobalt.exe` to the PC and double-click it. It installs itself (no Node.js needed): the `cobalt` command, and the Cobalt icon on `.cbt` files, which then open with a double-click.

**From this folder:** run

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1
```

It uses `dist/cobalt.exe` if it has been built, otherwise Node.js 18+. Open a **new** terminal and check: `cobalt --version`.
To remove it: `powershell -ExecutionPolicy Bypass -File install.ps1 -Uninstall`

Other systems: `npm install -g .` inside this folder.
## Use

| Command | What it does |
|---|---|
| `cobalt hello.cbt` | run a program (apps open in a window) |
| `cobalt hello.cbt --no-window` | run it in the terminal |
| `cobalt` | interactive mode: type code, see results (type `exit` to leave) |
| `cobalt --help` | show help |

## Learn

Read **[DOCS.md](DOCS.md)** for the full guide, and try the programs in [examples/](examples): `portfolio.cbt` (a website-style page), `studyhub/` (a multi-page app), `game.cbt`, `todo.cbt`, `clock.cbt`.

## For developers

- `src/` holds the lexer, parser, interpreter, built-in functions and CLI (plain JavaScript, no dependencies).
- `npm test` runs every example, error case, app check and docs example (`node tests/run.js --update` saves new expected output).
- `node tools/build-exe.mjs` builds `dist/cobalt.exe` (needs postject: `npm install --prefix tools/.postject postject@1.0.0-alpha.6`).
- `tools/make-icon.ps1` redraws `assets/cobalt.ico` from the logo design.
