# Working on this app

It is one HTML file that saves into itself, built on the skeleton. Read `docs/PARTS.md` first: it says which files are this app's and which are the skeleton's.

- **Never edit a file of the skeleton here.** `node tools/skeleton.mjs check` names every edit, and the tests fail with one. Put the change into the skeleton, with a test, then run `node tools/skeleton.mjs update --from <folder of the skeleton>`.
- Build with `node tools/build.mjs`, test with `node tools/test.mjs`. Both are needed before a commit, and `node tools/build.mjs --check`.
- The rules for pages are in `docs/PARTS.md`, "Rules". Those most easily broken: no HTML strings, one action one labelled `store.tx`, no browser dialogs, nothing wider than 320 px, 40 px to press by touch.
- A change in behaviour comes with a test in `tests/app/`, seen to fail without the change.
- Losing somebody's work is the worst thing this app can do.
- **What nobody finds does not exist.** (Decided 2026-12-28.) Every feature has a way in where a person who has never heard of it would look: on the page it concerns, as a button that says what it does. A menu, a shortcut, Settings or the command line is a second way, never the only one. An empty page says what can be done there. A refusal says what to do instead. The browser test begins at the first screen and goes that way in, at 320 px, by touch and by keyboard, and somebody looks at a screenshot before it is called done.
- **What it is to become, and in which order:** `docs/app/SPEC.md`. What blocks a milestone stands there too.
- **How it looks and flows, and what it is built from:** `docs/app/DESIGN.md`. Its section 15 is the interface being built now, and comes first where the two differ. A screen is one of its kinds (section 5). What does not fit is changed there first, and what a second app can use goes into the skeleton (its section 11).
- **Freelancer belongs to Planfile's family** (`src/parts/app.js`). A change of a shared type, or of the format, is released in all its apps before one of them writes it. A field that is only added here is no such change (DESIGN.md, section 9).
- **Some files are Time's and the skeleton's, unchanged** (`parts.json`, `docs/app/SHARED.md`), among them every `src/pages/time-*.js`. Never edit them here. Change the original with its test, take it over with `node tools/skeleton.mjs take time --from ../time`, and run `node tests/app/siblings.mjs`.
- **The board is Planfile's:** `src/pages/board/`, `src/css/parts/board-*.css` and `tests/app/unit/board-*.test.mjs` (but not `board-home.test.mjs`) are written by `tests/app/board-port.mjs`. Never edit them. What has to differ is an entry in that script (`docs/app/SHARED.md`, "The board").
- **The version is year.month.number**, as Planfile's: the first in a month is 1. **It goes up with a release, and only then.** (Decided 2026-12-29.) A build to try in between gets a fourth number behind that of the last release: after 2026.12.32 come 2026.12.32.1, 2026.12.32.2, and the next release is 2026.12.33. It stands in `package.json` and `src/core/version.js`. In `CHANGELOG.md` the work between two releases gathers in one section under the number of the next one, which begins with "Not released yet." until it is published.
- **A push never publishes, and only the maintainer says when a version does:** see "A release" below.
- **Pictures of the app are in `docs/app/screenshots`,** two of them in `README.md`. `node tools/build.mjs && node tests/app/screenshots.mjs` takes all of them anew and writes their page; the business in them is made up in `tests/app/made-up.mjs`. When something looks different, take them in the same commit and look at them. A new page gets a picture. No release goes out with the pictures of another version.
- **Links between the parts are never required.** Time mentions a card or a project and keeps its name. It has to make sense when that is gone.

## A release

People's copies offer a release as soon as it is there, and it cannot be called back from the files it went into. So it is made only when the maintainer has said yes to that version.

1. The section `## <version>` in `CHANGELOG.md` becomes the text of the release; "Not released yet." comes out of it. Write it for the people who use Freelancer, and what they have to know first comes first. The versions between two releases were never published: say here what matters of them.
2. The number stands in `package.json` and `src/core/version.js`, and is higher than that of every release before.
3. Take the pictures anew, with that number: `node tools/build.mjs && node tests/app/screenshots.mjs`. Look at them.
4. All checks pass on exactly that commit, `node tests/app/siblings.mjs` among them, and it is on `main`.
5. `gh workflow run release.yml -f version=<version>`. It refuses a number that is not the one on `main`, or that is released already, runs every test, and then makes the tag and the release (`.github/workflows/release.yml`). Without a version it tests and builds, and publishes nothing.
6. Compare the SHA-256 of the released `freelancer.html` with `dist/freelancer.html` built here from that commit. They are equal.

The command-line tool is not part of a release: its programs (`tools/native`) are the skeleton's and call themselves "planfile". It runs from the sources, with Node.
