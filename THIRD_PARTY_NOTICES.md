# Third-party notices

The Cobalt source code (`src/`, `tests/`, `tools/`, `examples/`) has **no third-party dependencies**. It is covered by the [MIT License](LICENSE).

Some things Cobalt is built with or ships alongside carry their own licenses:

| Component | Where it is used | License |
|---|---|---|
| [Node.js](https://nodejs.org) 24.22.3 | Packed inside the released `cobalt.exe` (a Node.js single executable application). Also the runtime when Cobalt is run from source. | MIT, plus the licenses of the libraries Node.js bundles (V8, libuv, OpenSSL, ICU, zlib, and others). Full text: [licenses/node.LICENSE.txt](licenses/node.LICENSE.txt) |
| [postject](https://github.com/nodejs/postject) 1.0.0-alpha.6 | Build time only (`tools/build-exe.mjs`), used to inject Cobalt into the exe. Not shipped. | MIT |
| Microsoft Edge, Google Chrome or Chromium | Opens app windows if one is installed on the PC. Not included in Cobalt. | Each browser's own license |
| Google Fonts | Only loaded when a program asks for one with `font "Name"`. Not included in Cobalt. | Each font's own license, mostly the SIL Open Font License |

The Cobalt name, logo (`assets/logo.png`, `assets/logo.svg`) and icon (`assets/cobalt.ico`) were made for this project and are covered by the MIT License with the rest of the repository.
