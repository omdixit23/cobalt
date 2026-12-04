# Changelog

## Unreleased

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
