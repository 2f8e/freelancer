# Files that are copies

Freelancer has no parts of its own yet. It puts together those of the board and of Time, and holds them as unchanged copies:

| Here | Original |
| --- | --- |
| `src/parts/board.js` | the skeleton |
| `src/commands/board.js` | the skeleton, `src/commands/index.js` (only the outline that `export --md` prints) |
| `src/parts/time.js`, `time-actions.js`, `time-count.js`, `time-report.js`, `time-words.js`, `migrations.js` | Time |
| `src/commands/time.js` | Time, `src/commands/index.js` |
| `tests/app/lib.mjs`, and `actions`, `commands`, `count`, `merge` in `tests/app/unit/` | Time |

A change is made in the original, with its test, and then copied here. This says whether they are still the same, and lets the real tools of Time and Planfile change a file of Freelancer:

```sh
node tests/app/siblings.mjs            # with skeleton, time and planfile beside this folder
```

It is not part of the test run, because it needs those repositories. Run it after a change to any of them.

This is enough for a dozen small files. It is not enough for the pages: see "One home for the parts" in [SPEC.md](SPEC.md).
