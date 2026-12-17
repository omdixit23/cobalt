# The Cobalt Guide

Everything Cobalt can do, with examples you can run. Save any example in a file like `test.cbt` and run `cobalt test.cbt`, or type it into interactive mode (`cobalt`).

**Contents:** [Basics](#1-basics) · [Values](#2-values) · [Making values](#3-making-values) · [Math and logic](#4-math-and-logic) · [Text](#5-text) · [Lists](#6-lists) · [Maps](#7-maps) · [Checks](#8-checks-) · [Loops](#9-loops) · [Actions](#10-actions-fx) · [Live values](#11-live-values--) · [Time travel](#12-time-travel) · [Pipes](#13-pipes-) · [Match](#14-match) · [Watchers](#15-watchers-on) · [Errors](#16-errors) · [Built-in actions](#17-built-in-actions) · [Interactive mode](#18-interactive-mode) · [Coming from other languages](#19-coming-from-other-languages) · [Windows](#20-windows)

---

## 1. Basics

```cobalt
~ This is a comment. Cobalt ignores it.
out "Hello, world!"
```

Cobalt has five symbols to learn:

| Symbol | Say it as | Example |
|---|---|---|
| `:=` | "make" | `age := 15` |
| `<-` | "live" | `total <- price + tax` |
| `=>` | "do" | `loop 3 => out "hi"` |
| `>>` | "pass along" | `scores >> sort >> out` |
| `?` | "check" | `? age >= 18 => out "adult"` |

- One statement per line.
- A block is the lines **indented** under a line ending in `=>`. Use spaces or tabs, not both.
- Comments start with `~`.
- A long line can carry on to the next line after an operator or a comma, inside brackets, or when the next line starts with `|`, `>>` or `.`.
- Actions run without brackets: `out "a", 5`. Brackets with no space work too: `out("a", 5)`.

## 2. Values

| Kind | Examples | `type x` says |
|---|---|---|
| Number | `42`, `3.14`, `-7`, `1_000_000` | `number` |
| Text | `"hello"` | `text` |
| True or false | `true`, `false` | `bool` |
| Nothing | `nil` | `nil` |
| List | `[1, 2, 3]` | `list` |
| Map | `{name: "Kai", age: 15}` | `map` |
| Action | `fx x => x * 2` | `function` |

## 3. Making values

```cobalt
age := 15           ~ make a value
age := 16           ~ change it
age += 1            ~ same as: age := age + 1  (also -=, *=, /=)

lock PI := 3.14159  ~ a locked value can never change
out age, PI
```

`:=` inside a block changes a value that already exists outside it. A value made inside an action only exists inside that action.

## 4. Math and logic

```cobalt
out 7 + 2, 7 - 2, 7 * 2   ~ 9 5 14
out 7 / 2                 ~ 3.5
out 7 // 2                ~ 3   (whole-number division)
out 7 % 2                 ~ 1   (remainder)
out 2 ** 10               ~ 1024 (power)
```

Comparisons: `==` `!=` `<` `>` `<=` `>=`

Logic words: `and`, `or`, `not`

```cobalt
age := 15
out age >= 13 and age <= 19   ~ true
out not true                  ~ false
```

`has` checks if something is inside a list, text or map:

```cobalt
out [1, 2, 3] has 3          ~ true
out "concatenate" has "cat"  ~ true
```

`??` gives a backup when something is `nil`:

```cobalt
nickname := nil
out nickname ?? "no nickname"   ~ no nickname
```

**What counts as false:** `false`, `nil`, `0`, `""` (empty text), `[]` (empty list) and `{}` (empty map). Everything else counts as true.

## 5. Text

Put any value inside `{ }` in text and it gets filled in:

```cobalt
name := "Kai"
out "Hi {name}, 2 + 2 = {2 + 2}"    ~ Hi Kai, 2 + 2 = 4
```

Special characters: `\n` new line, `\t` tab, `\"` quote, `\\` backslash, `\{` and `\}` real braces.

```cobalt
word := "cobalt"
out word.length          ~ 6
out word[0]              ~ c
out word.upper           ~ COBALT
out "ha" * 3             ~ hahaha
out "Score: " + 10       ~ Score: 10  (+ with text joins things)
```

## 6. Lists

```cobalt
scores := [88, 92, 75]
out scores[0]            ~ 88  (positions start at 0)
out scores[-1]           ~ 75  (negative counts from the end)
scores[1] := 95          ~ change an item
scores.push 100          ~ add to the end
out len scores           ~ 4
out scores.sort          ~ [75, 88, 95, 100]
out [1, 2] + [3]         ~ [1, 2, 3]
```

`x[0]` with no space picks an item. `out [1, 2]` with a space hands the list to `out`.

Ranges make lists of whole numbers, counting both ends:

```cobalt
out 1..5                 ~ [1, 2, 3, 4, 5]
out 3..1                 ~ [3, 2, 1]
```

## 7. Maps

A map stores values by name:

```cobalt
student := {name: "Kai", grade: 10}
out student.name         ~ Kai
student.grade := 11      ~ change a value
student["club"] := "chess"   ~ add a new key
out keys student         ~ ["name", "grade", "club"]
out student.missing      ~ nil  (missing keys give nil)
```

## 8. Checks `?`

`?` runs the first case whose condition is true. Each extra case starts with `|`, and `_` means "anything else":

```cobalt
temp := 25
? temp > 30 => out "hot"
| temp > 15 => out "nice"
| _ => out "cold"
```

A check can also give a value:

```cobalt
age := 12
size := ? age > 10 => "big" | _ => "small"
out size                 ~ big
```

A case can run a whole block:

```cobalt
coins := 3
? coins > 0 =>
  coins -= 1
  out "spent one, {coins} left"
| _ =>
  out "no coins"
```

## 9. Loops

```cobalt
loop 3 => out "hello"            ~ a set number of times

n := 3
loop n > 0 =>                    ~ while something is true
  out n
  n -= 1

["apple", "kiwi"] each fruit => out fruit        ~ each item
1..3 each i => out i                             ~ count with a range
["apple", "kiwi"] each i, fruit => out "{i}: {fruit}"   ~ position and item
{a: 1, b: 2} each key, value => out key, value   ~ keys and values of a map
```

`loop =>` with nothing after it repeats forever. `stop` leaves a loop, `skip` jumps to the next round:

```cobalt
count := 0
loop =>
  count += 1
  ? count % 2 == 0 => skip
  ? count > 7 => stop
  out count               ~ 1 3 5 7
```

## 10. Actions `fx`

```cobalt
fx greet name =>
  give "Hi, {name}!"
out greet "Mia"
```

The last value in an action is given back automatically, so short actions can skip `give`:

```cobalt
fx square n => n * n
out square 5             ~ 25
```

Inputs can have a default value with `:`:

```cobalt
fx hello who: "friend" => "Hello, {who}!"
out hello()              ~ Hello, friend!
out hello "Lee"          ~ Hello, Lee!
```

Actions are values. You can store them, pass them around, and make them without a name:

```cobalt
double := fx x => x * 2
out map([1, 2, 3], double)   ~ [2, 4, 6]
```

Actions remember the values around them:

```cobalt
fx make_counter =>
  count := 0
  fx bump =>
    count += 1
    give count
  give bump
next := make_counter()
next()
out next()               ~ 2
```

**How inputs work without brackets:** `out greet "Mia"` gives `"Mia"` to `greet`, then the result to `out`. Inside a call, an action without brackets takes one input, so use brackets when you need more: `out add(1, 2)`. An action with no inputs runs when you write its name on its own line. To hand the action itself back, write `give name`.

**Methods:** any built-in action can also be called with a dot. The value before the dot becomes the first input:

```cobalt
out [3, 1, 2].sort       ~ same as sort [3, 1, 2]
out "hi".upper           ~ same as upper "hi"
out "a-b".split "-"      ~ same as split("a-b", "-")
```

## 11. Live values `<-`

Use `<-` instead of `:=` to make a value that **updates itself**, like a spreadsheet formula:

```cobalt
price := 20
tax := 2
total <- price + tax
out total                ~ 22
price := 50
out total                ~ 52 (it recalculated by itself)
```

- `total := 5` turns it back into a normal value.
- A live value can't depend on itself (`x <- x + 1` is an error).
- Write `x < -1` with a space, because `<-` always means "live".

## 12. Time travel

Every value remembers its past:

```cobalt
score := 10
score := 25
score := 40

out score.before         ~ 25 (the value before the current one)
out score.history        ~ [10, 25, 40]

rewind score             ~ go back one step
out score                ~ 25
rewind score 1           ~ go back more steps (any number)
out score                ~ 10
```

- History records every time you set the value with `:=`, `+=` and so on. Changing an item inside a list (`list[0] := 5`) doesn't add to history.
- Each value remembers its last 1000 values.
- Live and locked values can't be rewound.

## 13. Pipes `>>`

`>>` passes a value along to the next action, so you can read steps from left to right:

```cobalt
[5, 2, 9, 1]
  >> sort
  >> map fx x => x * 10
  >> out                 ~ [10, 20, 50, 90]
```

`a >> f` means `f a`, and `a >> f b` means `f(a, b)`.

## 14. Match

Put `?` after a value to match it against patterns. The first case that fits wins:

```cobalt
fx grade points =>
  give points ? 90.. => "A"
              | 80..89 => "B"
              | _ => "keep going"
out grade 85             ~ B
```

Patterns can be values, ranges (`1..5`), open ranges (`18..` or `..12`), several options (`"sat", "sun"`), or lists with `_` placeholders:

```cobalt
1..15 each n =>
  label := [n % 3, n % 5] ? [0, 0] => "FizzBuzz"
                          | [0, _] => "Fizz"
                          | [_, 0] => "Buzz"
                          | _ => n
  out label
```

```cobalt
day := "sun"
out day ? "sat", "sun" => "weekend" | _ => "school"
```

## 15. Watchers `on`

`on` watches a condition and runs its block each time it **becomes** true:

```cobalt
score := 0
on score >= 3 => out "three points!"
loop 5 => score += 1     ~ prints "three points!" once
```

## 16. Errors

When something goes wrong, Cobalt shows where and why:

```text
Error: `totl` is not defined
 --> app.cbt:2:5
  |
2 | out totl
  |     ^^^^
hint: did you mean `total`?
```

Make your own errors with `fail`, and catch them with `try` and `| trap`:

```cobalt
try =>
  fail "out of coins"
| trap problem =>
  out "Problem:", problem    ~ Problem: out of coins

try => out 10 / 0
| trap problem => out problem    ~ Can't divide by zero
```

## 17. Built-in actions

**Basics**

| Action | What it does | Example → result |
|---|---|---|
| `out a, b, ...` | show values | `out "hi", 5` → `hi 5` |
| `in prompt` | ask the user to type something | `name := in "Name: "` |
| `len x` | how many items or letters | `len [1, 2]` → `2` |
| `type x` | what kind of value | `type 5` → `"number"` |
| `str x` | turn into text | `str 5` → `"5"` |
| `num x` | turn text into a number | `num "42"` → `42` |
| `int x` | drop the decimals | `int 3.9` → `3` |

**Math**

| Action | Example → result |
|---|---|
| `round x, digits` | `round(3.14159, 2)` → `3.14` |
| `floor x` / `ceil x` | `floor 3.7` → `3`, `ceil 3.2` → `4` |
| `abs x` | `abs(-5)` → `5` |
| `sqrt x` | `sqrt 16` → `4` |
| `min ...` / `max ...` | `max(3, 9, 2)` → `9`, `min [4, 1]` → `1` |
| `sum list` | `sum [1, 2, 3]` → `6` |
| `random()` | a decimal between 0 and 1 |
| `random a, b` | a whole number from a to b: `random(1, 6)` |
| `random list` | a random item: `random ["rock", "paper"]` |

**Lists**

| Action | What it does |
|---|---|
| `push list, item` | add to the end |
| `pop list` | remove and give back the last item |
| `remove list, position` | remove the item at a position (or `remove map, key`) |
| `sort list` | a sorted copy; `sort(people, fx p => p.age)` sorts by something |
| `reverse x` | a reversed copy of a list or text |
| `map list, fx` | change every item: `map([1, 2], fx x => x * 2)` → `[2, 4]` |
| `filter list, fx` | keep items that pass: `filter([1, 5], fx x => x > 2)` → `[5]` |
| `reduce list, fx, start` | combine into one value: `reduce([1, 2, 3], (fx t, x => t + x), 0)` → `6` |
| `find list, fx` | the first item that passes, or `nil` |
| `contains x, item` | same as `x has item` |
| `count list, item` | how many times an item appears |
| `slice x, start, end` | part of a list or text: `slice("cobalt", 0, 3)` → `"cob"` |
| `join list, sep` | `join(["a", "b"], "-")` → `"a-b"` |

The actions given to `map`, `filter` and `find` can take a second input, the position: `fx item, i => ...`. A lambda with two inputs inside a call needs brackets around it, as in `reduce` above.

**Text**

| Action | Example → result |
|---|---|
| `upper t` / `lower t` | `upper "hi"` → `"HI"` |
| `trim t` | `trim "  hi  "` → `"hi"` |
| `split t, sep` | `split("a,b", ",")` → `["a", "b"]`; without `sep` it splits on spaces |
| `replace t, old, new` | `replace("hi there", "hi", "hello")` → `"hello there"` |

**Maps:** `keys map`, `values map`

**Other**

| Action | What it does |
|---|---|
| `time()` | seconds since 1970, good for timing things |
| `wait seconds` | pause: `wait 0.5` |
| `read path` | read a text file from the program's folder |
| `write path, text` | save text to a file in the program's folder |
| `assert check, message` | stop with an error if the check is false |
| `use "file.cbt"` | load another Cobalt file |
| `exit code` | stop the program |

## 18. Interactive mode

Run `cobalt` with no file to type code and see results right away:

```text
cobalt> x := 6
cobalt> x * 7
42
cobalt> exit
```

Blocks that span several lines work too: after a line ending in `=>`, Cobalt waits (`...`) until you enter a blank line.

## 19. Coming from other languages

Cobalt understands JavaScript and Python habits, so code you (or a chatbot) write that way just runs.
Both styles below are real Cobalt, and you can mix them with Cobalt's own style in one file.

```cobalt
// JavaScript style
const prices = [3, 8, 12];
let total = 0;
for (const p of prices) {
  if (p > 5 && p < 20) {
    total += p;
  } else {
    console.log("skipped", p);
  }
}
console.log(`total: ${total}`, prices.map(p => p * 2), prices.includes(8));
```

```cobalt
# Python style
def grade(score):
    if score >= 90:
        return "A"
    elif score >= 80:
        return "B"
    return "C"

scores = {"ada": 95, "bo": 82}
for name, score in scores.items():
    print(f"{name}: {grade(score)}")
print([s * 2 for s in range(5) if s % 2 == 0], "ada" in scores)
```

| Works in Cobalt | Cobalt's own way |
|---|---|
| `let x = 1` / `var x = 1` / `x = 1` | `x := 1` |
| `const X = 1` | `lock X := 1` |
| `print(x)` / `console.log(x)` | `out x` |
| `def f(a):` / `function f(a) { }` / `(a) => a * 2` / `lambda a: a * 2` | `fx f a =>` |
| `return x` | `give x` |
| `if` / `elif` / `else if` / `else`, `a ? b : c`, `b if a else c` | `? cond =>` / `\| _ =>` |
| `switch` / `match` with `case` | `value ? pattern => ...` |
| `for x in list`, `for (const x of list)`, `for (let i = 0; i < n; i++)` | `list each x =>` |
| `while cond`, `do { } while (cond)` | `loop cond =>` |
| `break` / `continue` | `stop` / `skip` |
| `throw` / `raise`, `try` / `catch` / `except` / `finally` | `fail` / `\| trap` |
| `x in list`, `x not in list`, `x is None` | `list has x` |
| `&&` / `\|\|` / `!`, `===` | `and` / `or` / `not`, `==` |
| `# comment`, `// comment`, `/* comment */` | `~ comment` |
| `None` / `null` / `undefined` | `nil` |
| `'text'`, `` `text ${x}` ``, `f"text {x}"` | `"text {x}"` |
| `x++`, `;` at line ends, `{ }` blocks, `:` blocks | `x += 1`, new lines, indentation |
| `[x * 2 for x in xs]`, `xs[1:3]`, `...spread`, `const [a, b] = xs` | `xs >> map fx x => x * 2` |
| `.push` `.append` `.toUpperCase()` `.strip()` `.join` `len()` `range()` `Math.*` `JSON.*` | the same built-ins |

## Classes

```cobalt
class Animal {
  constructor(name) {
    this.name = name;
  }
  speak() {
    return `${this.name} makes a sound`;
  }
}

class Dog extends Animal {
  speak() {
    return super.speak() + " (woof)";
  }
}

rex := Dog("Rex")
out rex.speak(), rex instanceof Animal
```

Python classes work too: `class Dog(Animal):`, `def __init__(self, name):`, `self.name = name`, `super().__init__(name)`.
A class with fields and no constructor fills its fields in order: `class Point: x = 0; y = 0` then `Point(3, 4)`.
`static` members, `get` properties, `enum Color { Red, Green }` and `@decorators` are understood; `interface` and `type` lines (types only) are skipped.

## Modules

Every file is a module. Import what another file defines:

```
import { add } from "./math.cbt"      ~ or: from math_helpers import add
import * as helpers from "./helpers.cbt"
import db                             ~ one of Cobalt's own modules
```

`export` in front of a definition is allowed (everything at the top of a file can be imported anyway).
`use "file.cbt"` still runs a file and shares all of its names.

## Standard library

Import these by name: `import fs`, `from crypto import sha256`, `const http = require("http")`.
Python and Node names work too (`re`, `requests`, `sqlite3`, `hashlib`, `datetime`, `os.path`...).

| Module | What it does |
|---|---|
| `fs` | `read`, `write`, `append`, `exists`, `list`, `mkdir`, `remove`, `copy`, `rename`, `read_json`, `write_json`, `lines` (files in your program's folder) |
| `path` | `join`, `basename`, `dirname`, `extname`, `splitext` |
| `os` | `args`, `env`, `platform`, `cwd`, `run "command"` (its output), `system`, `exit` |
| `time` | `now`, `today`, `iso`, `parse`, `format(ms, "YYYY-MM-DD HH:mm")`, `add_days`, `days_between`, `weekday`, `sleep` |
| `random` | `random`, `int`/`randint`, `choice`, `shuffle`, `sample`, `uniform` |
| `json` / `csv` | `parse`, `stringify`, `read`, `write` |
| `regex` | `test`, `match`, `search`, `find_all`, `replace`, `split` |
| `http` | `get`, `post`, `put`, `patch`, `delete` (answers have `status`, `ok`, `text`, `json`), and `server()` |
| `db` | SQLite: `open "app.db"`, then `query`, `one`, `run` with `?` placeholders, and `insert`, `find`, `update`, `delete` |
| `crypto` | `sha256`, `md5`, `hmac`, `uuid`, `token`, `hash_password`, `check_password`, `jwt_sign`, `jwt_verify`, `base64` |
| `template` | `render("Hi {{name}}", {name: "Ada"})` |
| `validate` | `email`, `url`, `number`, `phone`, `length` |
| `zip`, `log`, `cache`, `math` | `compress`/`decompress`, `info`/`warn`/`error`, `memo(fn)`, math functions |

```cobalt
import db
from crypto import hash_password, check_password

users := db.open(":memory:")
users.run("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, password TEXT)")
users.insert("users", {name: "Ada", password: hash_password("secret")})
ada := users.one("SELECT * FROM users WHERE name = ?", "Ada")
out ada.name, check_password("secret", ada.password)
```

A web server (a REST API) is a few lines:

```
import http
import db

store := db.open("todos.db")
store.run("CREATE TABLE IF NOT EXISTS todos (id INTEGER PRIMARY KEY, text TEXT)")

app := http.server()
app.static("public")                                   ~ serves public/index.html and friends
app.get("/api/todos", req => store.find("todos"))      ~ maps and lists are sent as JSON
app.post("/api/todos", req => {status: 201, body: {id: store.insert("todos", {text: req.json.text})}})
app.get("/api/todos/:id", req => store.one("SELECT * FROM todos WHERE id = ?", req.params.id))
app.listen(3000)
```

Each request has `method`, `path`, `params`, `query`, `headers`, `body`, `json` and `text`.

## New shorthand (0.7)

```cobalt
n := 0
loop until n >= 3 =>
  n := n + 1

[1, 2, 3, 4] each x where x > 2 =>
  out x

out 1..10 by 3
out 10..1 by 2
age := 15
out age between 13 and 19
```

- `loop until cond =>` repeats until the check is true.
- `list each x where cond =>` runs only for items that pass.
- `a..b by step` counts in steps (it counts down when `a` is bigger).
- `x between a and b` is `x >= a and x <= b`.

## Bigger library (0.7)

All of these are `import name` away. Every action checks its inputs and answers with a plain-English error and a hint.

| Module | What it does |
|---|---|
| `math` | `gcd`, `lcm`, `factorial`, `fib`, `is_prime`, `primes`, `factors`, `comb`, `perm`, `roman`, `from_roman`, `ordinal`, `words`, `to_base`, `lerp`, `collatz`... |
| `stats` | `mean`, `median`, `mode`, `stdev`, `variance`, `percentile`, `quartiles`, `outliers`, `correlation`, `linreg`, `zscores`, `moving_average`, `histogram`, `describe`... |
| `units` | `convert(5, "km", "mi")` (length, mass, volume, time, speed, data, area, energy, pressure, angle, power, force, temperature `"C"`/`"F"`/`"K"`), `human_bytes`, `human_time`, `parse_duration` |
| `money` | `format`, `parse`, `split` (no lost cents), `tip`, `discount`, `compound`, `loan_payment`, `amortize`, `roi`, `cagr`, `break_even` |
| `geometry`, `vec`, `matrix`, `bits` | distances, polygon area, convex hull; vectors; `mul`, `det`, `inverse`, `solve`, `pow`; bit tricks |
| `calc` | a safe calculator: `calc.eval("2*(3+4)^2 - x", {x: 8})`, `calc.rpn` |
| `string` | `slugify`, `camel`, `snake`, `kebab`, `title`, `truncate`, `wrap`, `levenshtein`, `similarity`, `closest`, `soundex`, `plural`, `commas`, `dedent`, `strip_html`, `escape_html`, `template`... |
| `time` (more) | `add`, `subtract`, `diff`, `start_of`, `end_of`, `is_leap`, `days_in_month`, `week_number`, `age`, `relative`, `parts`, `long`, `in_zone`, `calendar`, `countdown`, `dates_between` |
| `lists` | `chunk`, `take`, `drop`, `group_by`, `count_by`, `partition`, `sort_by`, `min_by`, `max_by`, `uniq_by`, `pluck`, `flatten`, `window`, `pairs`, `scan`, `transpose`, `binary_search`... (the common ones also work without `lists.`) |
| `sets` | `union`, `intersection`, `difference`, `is_subset`, `powerset`, `combinations`, `permutations`, `product` |
| `graph`, `grid`, `heap`, `trie` | `bfs`, `dfs`, `path` (cheapest route), `components`, `topo_sort`; grid `neighbors`, `flood_fill`, `shortest_path`, `maze`, `life_step`; priority queue; word completion |
| `algo`, `diff`, `semver` | sorting, `lcs`, `knapsack`, `n_queens`, `hanoi`, `sudoku`; line diffs; version compare and `bump` |
| `color` | `to_hex`, `to_hsl`, `mix`, `lighten`, `darken`, `complement`, `contrast`, `palette`, `text_on` |
| `encode`, `url` | `base64`, `hex`, `binary`, `morse`; `url.parse`, `url.build`, `query_parse` |
| `yaml`, `ini`, `toml` | `parse` and `dump` for config files |
| `md`, `html`, `svg`, `term` | Markdown to HTML; safe HTML builders; SVG shapes and `bar_chart` / `line_chart` / `pie_chart`; colours, `box`, `table`, `bar_chart`, `spark`, `tree` for the terminal |
| `img`, `sound` | draw and save a PNG (`img.new`, `circle`, `line`, `save`); play notes from a WAV (`sound.save("C4:0.2 E4:0.2 G4:0.4", "tune")`) |
| `rng`, `game`, `fake` | seeded random (same seed, same numbers); dice `"2d6+3"`, cards, blackjack, wordle, tic-tac-toe AI; fake names, emails, users, lorem text |
| `cipher`, `intl`, `emitter`, `state` | caesar, vigenere, rot13; numbers and dates in any language; event emitters; state machines |

```cobalt
import stats
import units
import string
import graph
import term

out stats.mean([1, 2, 3, 4]), units.convert(100, "C", "F"), string.slugify("Hello World!")
roads := {a: {b: 1, c: 5}, b: {c: 1}, c: {}}
out graph.path(roads, "a", "c"), graph.distance(roads, "a", "c")
out term.spark([1, 3, 2, 8, 5])
```

## Tools

| Command | What it does |
|---|---|
| `cobalt new my-app` | makes a project folder with a starter app and a test |
| `cobalt check` | reports mistakes in every `.cbt` file without running them |
| `cobalt test` | runs files named `*_test.cbt` or `test_*.cbt` |
| `cobalt fmt` | tidies spacing |

Tests are `test "name" => ...` blocks (or Jest's `describe`/`it`/`expect`):

```cobalt
fx add a, b => a + b
test "adds" => assert add(1, 2) == 3
test "lists" => assert_equal [1, 2] + [3], [1, 2, 3]
describe("math", () => {
  it("multiplies", () => { expect(2 * 3).toBe(6) })
})
```

## 20. Windows

Put a `window` block in a program and it opens as a page in your normal browser (a new tab). Set `COBALT_BROWSER` to a browser program to use another one. The block is re-run every time something changes, so the page always matches your values.

```cobalt
count := 0

window "Counter", 360x360 =>
  center grow: true =>
    title "{count}"
    button "Add one" => count += 1
```

`window title, WIDTHxHEIGHT, theme: "light"/"dark", accent:, background:, font:, padding:, max_width:, gap:`

Run `cobalt file.cbt --no-window` to run a program in the terminal instead.

### Layout blocks
`column`, `row`, `box`, `card`, `stack`, `center`, `section`, `header`, `footer`, `nav`, `sidebar`, `scroll`,
`grid 3 =>` or `grid min: 220 =>`, `dropdown "Menu" =>`, `dialog "Title", bind: open =>`.

### Content
`title`, `subtitle`, `heading text, level`, `text`, `quote`, `code`, `markdown`, `html`, `badge text, kind:`,
`notice text, kind:`, `stat label, value, note`, `link text, url`, `image src`, `avatar name`,
`icon "star"`, `video src`, `audio src`, `embed url`, `spinner`, `space 20`, `divider`, `list items, numbered:`,
`progress value, max`, `table rows`, `chart "bar"/"line"/"area"/"pie"/"donut", data, labels:, colors:`.

`kind` is one of `info`, `success`, `warning`, `danger`. Icons: home, user, users, settings, search, plus, minus, close,
check, trash, edit, heart, star, bell, mail, calendar, clock, chart, book, folder, file, image, camera, music, play,
pause, sun, moon, menu, arrow_*, chevron_*, external, github, code, terminal, zap, globe, lock, unlock, download,
upload, share, info, alert, sparkles, rocket, cloud, pin, phone, message, gift, cart, flag, eye, copy, link, refresh,
filter, grid, list, trophy, fire, game, wifi, battery, login, logout.

### Controls
Controls take `bind:` to keep a value in sync, and a block after `=>` that runs when they change.

```cobalt
name := ""
dark := false
window "Settings" =>
  input "Your name", bind: name
  switch "Dark mode", bind: dark => set_theme(? dark => "dark" | _ => "light")
  button "Save", kind: "primary", icon: "check" => toast "Saved!", "success"
```

`button label, kind:, icon:, disabled:`, `input placeholder, type:, enter:`, `textarea`, `checkbox`, `switch`,
`slider min:, max:, step:`, `select choices`, `radio choices`, `tabs choices, kind: "pills"/"underline"/"sidebar"`,
`file_picker label, accept:` (gives a map with `name`, `size`, `type` and `text` or `data`).

### Drawing and games
`canvas width, height =>` holds shapes: `circle`, `ellipse`, `rect` (with `round:`), `line`, `polygon`, `path`, `label`,
`sprite src, x, y, w, h`. Shapes take `color`, `stroke`, `thickness`, `opacity`, `rotate`. Use `on_key fx key => ...`
and `keys_down()` for controls, and `every 1/60 =>` for a game loop.

### Styling

Every block takes style options:

```cobalt
window "Style" =>
  card padding: 24, radius: 16, shadow: "big", background: "#0f172a" =>
    title "Hello", gradient: "linear-gradient(90deg, #2563eb, #9333ea)", animate: "fade-up"
    text "hover me", hover: {color: "#2563eb", scale: 1.05}, transition: "0.2s"
```

Style names: color, background, size, bold, italic, underline, weight, spacing, leading, align, justify, padding,
margin, gap, width, height, min/max_width, min/max_height, radius, border, shadow, opacity, font, grow, wrap, hidden,
position, top, left, right, bottom, z, cursor, overflow, blur, backdrop, rotate, scale, gradient, transition, self,
display, uppercase. Numbers mean pixels. Anything else: `style: {letter_spacing: "2px"}`.

- `hover:`, `press:`, `focus:` take a map of styles for that state.
- `animate:` fade, fade-up, fade-down, slide-left, slide-right, zoom, pop, spin, pulse, bounce, float, shake, glow, gradient, blink. Add `delay:` and `duration:`.
- `reveal: true` animates a block when it scrolls into view.
- `id:` names a block for `scroll_to`; `tooltip:` shows a hint; `click:` makes anything clickable.
- `css text` adds your own CSS, `font "Poppins"` loads a Google font, `set_theme`, `set_accent` change the look live.

### Window actions

| Action | What it does |
|---|---|
| `toast text, kind` | pop-up message |
| `every seconds =>` / `after seconds =>` / `cancel timer` | timers (`t := every 1 => ...` keeps the timer) |
| `scroll_to "id"` | scroll to a block |
| `copy text` | copy to the clipboard |
| `speak text` | read text aloud |
| `confetti` | celebrate |
| `beep 440` / `sound src` | play a sound |
| `focus "id"` | put the cursor in an input |
| `open_url url` | open a web page in the normal browser |
| `refresh` | redraw now |

### Bigger apps

Split an app across files with `use "pages.cbt"`: the other file's actions and values become available.
Actions that build blocks work like components:

```cobalt
fx stat_card label, value =>
  card =>
    text label, color: "gray"
    title value

window "Stats" =>
  stat_card "Score", "42"
```

`save "name", value` and `load "name", default` keep data between runs (in `~/.cobalt/data`). See `examples/studyhub` (a multi-page app)
and `examples/portfolio.cbt` (a website-style page).

## 21. cobalt.exe

`node tools/build-exe.mjs` builds `dist/cobalt.exe`: one file, with the Cobalt icon, that runs Cobalt without Node.js.
Copy it to any Windows PC and double-click it once to install (or run `cobalt --install`).
