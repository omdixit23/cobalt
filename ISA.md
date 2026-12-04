---
task: "Build Cobalt, a new programming language (.cbt)"
slug: 20261203_cobalt-lang
phase: build
progress: 17/17 (v0.2 done, installed on the user's PC)
---

## Ideal State

### L3 · One sentence

Cobalt is a real, brace-style programming language with its own unique-but-readable features that a non-coder can install on Windows and run with `cobalt file.cbt`.

## principal_stated_goal

"make a proggramming language that works and anybody can use and is simple like python but fully different ... impress everybody like my class mates ... it should look like coding lang that is proper ... simple to type so normal brackets ... as many features as u can that are simple to understand ... One-line installer, Docs page ... dont make a playground website or any site at all now"

## Criteria

- [x] ISC-1: `cobalt examples/hello.cbt` prints the expected output (probe: test runner compares to `.out`).
- [x] ISC-2: Core language works: variables, numbers/strings/bools/nil, lists, maps, if/else, while, for-in, functions, closures, return/break/continue, string interpolation (probe: example tests pass).
- [x] ISC-3: Unique features work: live values `<-`, time travel `.history/.before/rewind`, pipes `|>`, `match` with ranges (probe: features example test).
- [x] ISC-4: Errors are friendly: line number, code snippet with caret, plain-English message, "did you mean" for typos (probe: error tests compare stderr).
- [x] ISC-5: REPL starts with bare `cobalt`, evaluates lines, keeps variables, exits on `exit` (probe: piped stdin run).
- [x] ISC-6: `install.ps1` installs to a chosen folder, creates a working `cobalt` command, and can register `.cbt` with the Cobalt icon (probe: install into scratch dir with path/assoc switches off, run installed command).
- [x] ISC-7: `DOCS.md` covers every feature with runnable examples (probe: every docs code block's features exist in examples/tests).
- [x] ISC-8: Logo shipped as `assets/logo.svg` and `assets/cobalt.ico` matching the approved design A (taller/narrower) (probe: view rendered icon).
- [x] ISC-9: Anti: no website, no playground, no third-party npm dependencies; never crashes with a raw JavaScript stack trace on a user's code mistake (probe: `package.json` has no deps; error tests show no "at " stack lines).

### v0.2: every Cobalt program opens as an app window

- [x] ISC-10: `cobalt app.cbt` with an `app { }` block opens its own window (no browser tabs/address bar) showing the page; closing the window ends the program (probe: run counter example, look at the window, close it, process exits).
- [x] ISC-11: Building blocks work: title/text/button/input/checkbox/switch/slider/select/image/table/progress/row/column/grid/card/canvas shapes (probe: `--dump-ui` output matches expected for a demo of every block).
- [x] ISC-12: Styles set straight on blocks (`color:`, `size:`, `bold:`, `padding:` ...) and app themes (light/dark, accent) show correctly (probe: dump + screenshot).
- [x] ISC-13: Live updates: clicking/typing changes variables and the page redraws; inputs keep focus while typing; `every`/`after` timers update the page (probe: UI test sends clicks/typing through the session; manual check in window).
- [x] ISC-14: Programs without `app` still work: in a window they show a console page (print + input); `--no-window` keeps the terminal behaviour, so all v0.1 tests still pass (probe: test runner).
- [x] ISC-15: Example apps: counter, todo (save/load), clock, canvas game with keys, form (probe: each runs without errors and looks right).
- [x] ISC-16: Standalone `cobalt.exe` with the logo icon runs `.cbt` files without Node installed (probe: build, run exe on example) — download of `postject` only with the user's OK.
- [x] ISC-17: Anti: the window server only answers this program (127.0.0.1, random secret path, Host check); no website about Cobalt; still zero npm runtime dependencies; no raw JS stack traces (probe: security review + request without token gets 404).

## Test Strategy

| isc | type | check | tool |
|-----|------|-------|------|
| ISC-1..3 | bash | examples match expected output | `node tests/run.js` |
| ISC-4, ISC-9 | bash | error cases match expected friendly text, no stack trace | `node tests/run.js` |
| ISC-5 | bash | piped REPL session output | `printf 'let x = 2\nx * 21\nexit\n' \| node src/cli.js` |
| ISC-6 | bash | scratch install then `cobalt --version` | `install.ps1 -InstallDir <tmp> -NoModifyPath -NoFileAssoc` |
| ISC-7 | manual | read DOCS.md against feature list | Read |
| ISC-8 | glance | view icon render | Read image |

## Decisions

- Implemented in plain JavaScript (Node 18+), zero dependencies: easy to install, nothing to compile.
- Tree-walk interpreter with a hand-written parser (best error messages, simplest).
- Installer runs from the local project folder because there is no website yet; a hosted `irm ... | iex` line can be added later.
- Truthiness like Python: `false`, `nil`, `0`, `""`, `[]`, `{}` are false.

## Verification (v0.1)

- ISC-1..5, 9: `node tests/run.js` → all 26 pass (examples, 20 error/regression cases, REPL); runner fails on any JS stack trace.
- ISC-6: install → run → uninstall cycle in a scratch folder with `-NoModifyPath -NoFileAssoc`; user PATH byte-identical before/after; refuses non-empty folders; uninstall needs the `.cobalt-install` marker. NOT yet run for real (PATH + .cbt icon) on the user's machine: needs their OK.
- ISC-7: every code block in DOCS.md extracted and run; outputs match the inline comments.
- ISC-8: rendered `assets/logo.png` viewed; matches approved design A (0.94 × 1.06).
- Reviews: security review (no critical/high; MEDIUM unsafe-uninstall fixed, LOWs fixed) and code review (3 HIGH + 5 MEDIUM fixed with regression tests).

## Verification (v0.2)

- ISC-10: counter, portfolio and Study Hub opened as real Brave `--app` windows (no tabs or address bar), screenshots checked; closing the window ends the process (no `cobalt`/`node` left). Brave's analytics banner is turned off in Cobalt's own window profile only.
- ISC-11..13: `tests/ui.js` drives counter, todo, form, game, clock through the session (clicks, typing, keys, timers); every element, chart, dialog, tabs, dropdown, file_picker and the two showcase apps clicked through in the browser pane, light and dark.
- ISC-14: `node tests/run.js` (26 pass, uses `--no-window`); console page with `input()` checked in a window.
- ISC-15: all examples build with no render error (`--dump-ui`), plus `portfolio.cbt` and the two-file `studyhub/` app.
- DOCS.md sections 19-23 written; their code examples rendered with `--dump-ui`, no error.

- ISC-16: `dist/cobalt.exe` 0.2.0 (89.7 MB, Cobalt icon) runs hello, the REPL, `--dump-ui` on studyhub and real windows with no Node involved. Installed for real (user approved): `%LOCALAPPDATA%\Cobalt\bin\cobalt.exe` on the user PATH, `.cbt` opens with it and shows its icon. Double-clicking `counter.cbt` opened the window; closing it left no `cobalt` or launcher process.
- ISC-17: security review: no critical/high. Fixed all 3 mediums: local files must sit in the program folder (blocks `..\` and `\\server` NTLM leaks), CSP allows only the page's own script by hash (checked: injected `onerror` blocked, app still works), `load()` uses own keys only. Code review: fixed the high (file stream error could kill the server; now `pipeline` plus byte ranges so videos seek: 206/416 checked with curl) and mediums (events sent in order, nested imports resolve from their own folder, empty or bad chart data gives a friendly error, build path with spaces, exe self-install only on first hand launch). 26 + 7 tests pass.

## Open / deferred

- Fixed in 0.2.1 (each checked live against the window server): stale/double Enter answers are rejected by question id (409); the last 100 window commands ride along with every update and the tab remembers which ran, so none are lost on reconnect or replayed on reload; saved data is keyed by name + folder (0.2.0 data still loads); shown files are realpath-checked, so a junction out of the folder gets 403; a late window-thread error exits with a message; build-exe stops on import forms it can't bundle.

- Review LOWs not fixed: emoji length vs indexing (UTF-16 vs code points), `x |> f(1)(2)` targets outer call, map literal as a match-arm body parses as a block.
- Deep recursion is capped at 800 calls (Node stack); a bytecode VM or larger stack would lift it.
- v0.2 agreed plan (user): page blocks, styles on blocks, live updates, app window, standalone exe; Cook for visual polish.

## v0.3: Cobalt's own syntax (agreed with user 4 Dec 2026)

Done means every program is written in the new syntax, and old Python/JS habits get a friendly hint instead of a crash.

| Thing | New syntax |
|---|---|
| set / live / locked | `x := 5`, `total <- a + b`, `lock MAX := 10` (`:=` changes a visible variable, else makes one here) |
| show / ask | `out "Hi {name}"`, `name := in "Name?"` |
| check | `? a > 1 => out "big" \| _ => out "small"` |
| match | `age ? ..12 => "kid" \| 13..19 => "teen" \| _ => "adult"` (alternatives: `"sat", "sun" =>`) |
| loops | `loop 3 =>`, `loop n > 0 =>`, `loop =>` (forever), `list each x =>`, `list each i, x =>`, `stop`, `skip` |
| actions | `fx square n => n * n`, `fx greet name: "friend" =>` + indented block, `give x`, lambda `fx x => x * 2` |
| calls | `square 5`, `add 1, 2`, `f(1, 2)`, pipe `5 >> square >> out`, bare `confetti` on its own line calls it |
| blocks | `=>` then the lines below indented; `\|` / `>>` / `.` lines continue the line above |
| errors | `try =>` … `\| trap problem =>`, `fail "msg"` |
| other | `has` (inside), `on cond => …` (runs when cond turns true), `rewind x`, `use "file.cbt"`, `~` comments, `window "Title", 360x360 =>` |

- ISC-18: lexer/parser accept every form in the table; every example and test is rewritten in it.
- ISC-19: old habits (`let`, `if`, `for`, `fn`, `print`, `=`, `#`, `{ }` blocks, `|>`, `in` for membership, tabs mixed with spaces, bad indentation) give a Syntax error with a hint, never a JS stack trace.
- ISC-20: console examples print exactly what they printed before the change (old outputs are the reference).
- ISC-21: every app example builds (`--dump-ui`) and `tests/ui.js` passes; one app checked in a real window.
- ISC-22: DOCS.md and README.md use only the new syntax; every DOCS code block runs.
- Must not: lose live values, time travel, saved data, window features, or error quality.

## Verification (v0.3)

- ISC-18 ✅ `tests/errors/new_syntax.cbt` runs every form with no error; all examples and tests rewritten (`npm test`: 50 + 7 UI + 36 doc examples pass).
- ISC-19 ✅ 14 `habit_*` tests plus 4 `indent_*` tests each give a Syntax error with a hint; run.js fails on any leaked JS stack trace.
- ISC-20 ✅ hello, basics, features, fizzbuzz and bank print byte-for-byte the same as the 0.2 outputs.
- ISC-21 ✅ every app example passes `--dump-ui` and `tests/ui.js` passes (clicks, typing, keys); installed 0.3.0 exe opened the counter example as a real "Counter" window. Not checked: clicking inside that window by hand (the desktop was in use).
- ISC-22 ✅ `tests/docs.js` runs every ```cobalt block in DOCS.md and README.md; each printed result was checked against its `~` comment.
- Review fixes (0.3): file access (`read`, `write`, `use`) now stays inside the program's folder; lexer crash on an indented first line; a broken `on` watcher no longer repeats its error; watchers re-arm after their own block; `out -5` works; size limits cover `+` and nested lists; deep recursion inside `try` no longer silences later output. Regression tests: indent_first_line, outside_folder, watcher_error, review_fixes_03.
