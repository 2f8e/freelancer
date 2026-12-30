# What comes from other apps

Freelancer puts together the parts of the board and of Time. It holds them unchanged, and `parts.json` has a checksum of each file. How that works: "Parts from other apps" in [PARTS.md](../PARTS.md).

| Part | From | What it is |
| --- | --- | --- |
| `board` | the skeleton | The record types of the board |
| `mail` | the skeleton | Gmail, Outlook, SMTP2GO, Brevo and Mailgun as services (`src/services/`). How an email leaves here, once and also later, is this app's own (`src/pages/mail-out.js`); the part's `mail-once.js`, for one email at one press, is not used |
| `pdf` | the skeleton | Printed pages as a PDF: letters, lines, colours, links. What was written once is written so for ever |
| `time` | Time | The record types of time and their rules, the commands, **the screens** (`src/pages/time-*.js`: timer, week, entries, report, the work on a project, settings), their styles, and the tests of all that |

A change is made in the original, with its test, and then taken over here:

```sh
node tools/skeleton.mjs take time --from ../time     # both have to stand on the same version of the skeleton
node tools/skeleton.mjs check                        # names a copy that was edited; the tests do so too
node tests/app/siblings.mjs                          # with skeleton, time and planfile beside this folder
```

The last one also says whether the originals have gone on since, and lets the real tools of Time and Planfile change a file of Freelancer. It is not part of the test run, because it needs those repositories. Run it after a change to any of them.

What the screens of Time ask of this app stands at the top of `src/pages/time-common.js`; `forTime` in `src/pages/index.js` answers: which projects time can be booked on, what stands beside their names, and which rate a new one begins with.

One file is still copied by hand: `src/commands/board.js` is the skeleton's `src/commands/index.js` (the outline that `export --md` prints).

## The board

The board is Planfile's, and Planfile is not built on the skeleton. So a script makes it from Planfile's source: the modules (`src/pages/board/`), the styles (`src/css/parts/board-*.css`) and the tests that need no browser (`tests/app/unit/board-*.test.mjs`, `tests/app/board-fixtures.mjs`).

```sh
node tests/app/board-port.mjs ../planfile            # writes them; says how many are new
node tests/app/board-port.mjs ../planfile --check    # only says what is not as it would be written
node tests/app/board-port.mjs ../planfile --dropped  # the styles that name a class of the board and were left out: read them
```

**Nobody edits those files.** What has to be different is an entry in the script, with the reason beside it: other imports, class names that mean something else here (`pf-card`, `pf-list`), the rows of the shortcuts, the way to the timeline. An entry that no longer finds its place stops the script, so a change in Planfile cannot be lost without a word. A mistake in the board is put right in Planfile first. `tests/app/siblings.mjs` compares all of it.

What this app adds is in files of its own: `src/pages/board.js` (the page, and the one stage that all boards use), `board-time.js` (the timer on a card), `boards.js` (the lists of boards, New board, New card, Search), `board-settings.js`, and `src/parts/board-home.js` (project, time and due cards).

| In Planfile | Here |
| --- | --- |
| Switching boards in the top bar, "Manage boards" | Projects › Boards, and the step Work of a project |
| Members in Settings | People, so that nobody takes them for clients or contacts |
| Archive and the unit of estimates in Settings | Boards in Settings |
| Undo, saving, the sheet of shortcuts, Search with `/` | The skeleton's, as on every page |
| The look "Panels", colour themes, the side bar of boards | Left out: this app has a frame of its own |
