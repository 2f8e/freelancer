# Working on this app

It is one HTML file that saves into itself, built on the skeleton. Read `docs/PARTS.md` first: it says which files are this app's and which are the skeleton's.

- **Never edit a file of the skeleton here.** `node tools/skeleton.mjs check` names every edit, and the tests fail with one. Put the change into the skeleton, with a test, then run `node tools/skeleton.mjs update --from <folder of the skeleton>`.
- Build with `node tools/build.mjs`, test with `node tools/test.mjs`. Both are needed before a commit, and `node tools/build.mjs --check`.
- The rules for pages are in `docs/PARTS.md`, "Rules". Those most easily broken: no HTML strings, one action one labelled `store.tx`, no browser dialogs, nothing wider than 320 px, 40 px to press by touch.
- A change in behaviour comes with a test in `tests/app/`, seen to fail without the change.
- Losing somebody's work is the worst thing this app can do.
- **What it is to become, and in which order:** `docs/app/SPEC.md`. What blocks a milestone stands there too.
- **Freelancer belongs to Planfile's family** (`src/parts/app.js`). A change of a shared type, or of the format, is released in all its apps before one of them writes it.
- **Some files are unchanged copies from Time and the skeleton:** `docs/app/SHARED.md`. Never edit them here. Change the original, copy it again, and run `node tests/app/siblings.mjs`.
- **Links between the parts are never required.** Time mentions a card or a project and keeps its name. It has to make sense when that is gone.
