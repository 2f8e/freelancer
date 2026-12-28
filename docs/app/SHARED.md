# What comes from other apps

Freelancer puts together the parts of the board and of Time. It holds them unchanged, and `parts.json` has a checksum of each file. How that works: "Parts from other apps" in [PARTS.md](../PARTS.md).

| Part | From | What it is |
| --- | --- | --- |
| `board` | the skeleton | The record types of the board |
| `time` | Time | The record types of time and their rules, the commands, **the screens** (`src/pages/time-*.js`: timer, week, entries, report, the work on a project, settings), their styles, and the tests of all that |

A change is made in the original, with its test, and then taken over here:

```sh
node tools/skeleton.mjs take time --from ../time     # both have to stand on the same version of the skeleton
node tools/skeleton.mjs check                        # names a copy that was edited; the tests do so too
node tests/app/siblings.mjs                          # with skeleton, time and planfile beside this folder
```

The last one also says whether the originals have gone on since, and lets the real tools of Time and Planfile change a file of Freelancer. It is not part of the test run, because it needs those repositories. Run it after a change to any of them.

What the screens of Time ask of this app stands at the top of `src/pages/time-common.js`; `forTime` in `src/pages/index.js` answers: which projects time can be booked on, what stands beside their names, and which rate a new one begins with.

One file is still copied by hand: `src/commands/board.js` is the skeleton's `src/commands/index.js` (the outline that `export --md` prints). The pages of the board come with milestone 8.
