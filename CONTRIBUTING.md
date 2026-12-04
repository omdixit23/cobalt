# Contributing to Cobalt

Thanks for helping. Bug reports, ideas, docs fixes and code are all welcome.

## Reporting a bug

Open an [issue](https://github.com/omdixit23/cobalt/issues/new/choose) with:
- the smallest `.cbt` program that shows the problem
- what you expected, and what happened (paste the full error)
- your Cobalt version (`cobalt --version`) and Windows version

## Making a change

1. Fork the repo and create a branch.
2. Make your change. Cobalt has no dependencies, so keep it that way. Use only Node.js built-ins.
3. Add a test:
   - a new example or error case in `tests/` (an `.cbt` file plus its expected `.out` file), or
   - a new ```cobalt block in `DOCS.md`. Every docs example is run by the tests.
4. Run `npm test` and make sure everything passes. Use `node tests/run.js --update` to save new expected output, then check the diff.
5. Open a pull request that explains what changed and why.

## Style

- Plain JavaScript (ES modules) and Node.js 18 or newer.
- Error messages are for beginners: say what went wrong in plain words and add a hint.
- Keep the language small. A new feature should be simple enough to explain in one short section of `DOCS.md`.

## Code of conduct

Be kind and patient, and assume good intent. Harassment, insults or personal attacks of any kind are not accepted, and the maintainer may remove comments or block accounts that break this.
