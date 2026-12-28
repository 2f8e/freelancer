# Freelancer: specification

Begun on 2026-12-28. The combined app of the freelance suite: boards, time, customers and invoices in one file, for people who would otherwise need several. The thinking behind it is in `scratch/freelance-suite.md` and `scratch/planfile-freelance.md` beside this repository.

**Decided** marks what the maintainer said. Everything else is a proposal.

## 1. Decisions

| | Decision | From |
| --- | --- | --- |
| 1 | The combined app is begun now, with boards and time first | Decided 2026-12-28 |
| 2 | It is in `2f8e/freelancer`. "Freelancer" as the name people see is a working name | The folder: decided 2026-12-28 |
| 3 | It bills from the USA, by the hour or at a fixed price, project by project | Decided 2026-12-26 |
| 4 | It stands on the skeleton, as Time and Canvas do | Follows from Time (2026-12-26) |
| 5 | It is of Planfile's family (`planfile`), and says in its files that it is `freelancer` | Follows from the suite: its apps open each other's files |
| 6 | Planfile stays a board, and Time stays an app of its own | The suite |
| 7 | **How it is to use counts as much as what it does.** What is hidden, or in a place nobody would think of, will not be found (`AGENTS.md` has the rule) | Decided 2026-12-28 |
| 8 | It never edits a copy: a part is changed where it comes from | Proposal ([SHARED.md](SHARED.md)) |

## 2. What stands

- An app of its own that builds and passes the tests every app on the skeleton has.
- The records of the board and of Time, in the order in which Time writes them.
- Tests for what the suite asks of a combined app: a file of Planfile or Time keeps every record, copies join both ways round, no app replaces another, and time survives its card and its project.
- **Bringing in another file** (section 4): on the first page, in the "⋯" menu, from "Merge another file…" in the file menu, where people try first, and as the command `bring-in`.
- One page that says how much is in the file, and the commands of Time.

## 3. What is in the way

| What | Blocks | Where it is put right |
| --- | --- | --- |
| **The skeleton does not keep the moves of cards.** Planfile does (`6ad01e4`), and the skeleton's `docs/UPSTREAM.md` says it has to come before an app shows cards in lists. Until then a card moved here leaves a gap in Planfile's timeline | Milestone 3 | The skeleton |
| **Parts have no home that two apps can take them from.** See below | Milestones 3 and 4 | The skeleton, probably |
| **Time has no pages yet** (its milestones 3 to 5) | Milestone 4 | Time |
| **Planfile does not refuse another app of its family.** Its `update-app` would put Freelancer into a board's file, or the other way round, without a question | A release | Planfile |
| **Two letters of the suite's list are taken.** `e`, kept for `touch` (notes about a customer), is now Planfile's `move`. `x`, kept for `expense`, stands for unknown types in the skeleton. `d`, `f`, `g`, `j` and `z` are free | Milestones 6 and 7 | The suite's list, before the types are declared |

### One home for the parts

Freelancer is the first app made of parts that belong to others. A dozen small files can be copied and compared. The board's interface is about 20,000 lines, and Time's pages are still to come. **Proposal:** the skeleton's tool learns to take over a *part* from another repository as it takes over the skeleton: unchanged, with a checksum of each file in a manifest, refused when a copy was edited. Then a mistake in the board is put right once.

For the board there is a second question. Planfile itself does not stand on the skeleton. The tag `planfile-2026.12.5-on-shell` in the skeleton has its board on the skeleton's shell, but Planfile has gone on since (the timeline, colour themes). Either Planfile moves onto the skeleton first, and there is one board, or Freelancer starts from the tag and there are two that drift apart. **I would move Planfile first.** It is the larger step, and the one that is not paid for twice.

## 4. Bringing in another file

One way in for every file of the family. It looks at the file, says what would come, and changes nothing until "Bring it in".

| Case | What happens |
| --- | --- |
| Another workspace | Its records come with all they say and when it was said: a comment keeps its date. One step of undo |
| A copy of this workspace | The same window offers to merge it |
| What is here already | Stays as it is here, and the window says how much that is |
| What was here and was deleted | Stays deleted, unless the box is ticked. It is ticked already when nothing else is new, as after an Undo |
| A customer of the same name in both | The window asks, with "the same" ticked. Entries of time keep the name they were made with |
| A card number that is taken | The card that comes gets a new one. The numbers known here stay |
| Another currency | Refused, when both files have amounts: nothing is converted. A workspace without amounts takes the currency over |
| Name and settings | Those of this workspace. An empty one without a name takes the name |
| Entries nobody can read | Stay in the other file, and the window says so |
| Archived cards older than this workspace keeps | They come, with a warning that the setting here will delete them |

Labels, people and projects of the same name are **not** paired: they are there twice. To be decided when their pages exist, where it can be seen and put right.

## 5. Milestones

Each leaves something that works.

| # | What | Done when |
| --- | --- | --- |
| 1 | **An app of its own** with the records of both. **Done** | Section 2 |
| 2 | **Joining a file of boards and a file of time**, as a guided import: whose name and settings win, and customers that are there twice are suggested as pairs. **Done** | A Planfile file and a Time file become one with nothing missing, on the page and from the command line, as one step of undo. The files it read are unchanged |
| 3 | **The board** | A file of Planfile looks and works here as it does there, and Planfile's tests of the board pass here |
| 4 | **Time's pages**, taken over from Time | The same, for a file of Time |
| 5 | **The links:** a board belongs to a project; start the timer on a card; the time spent on a card | Time started on a card has the project of its board. Removing the card of an entry changes nothing about the entry |
| 6 | **Customers:** contacts, notes, follow-ups | Somebody who asks to be removed can be removed at once, and the app says where older copies may still hold them |
| 7 | **Invoices** | IRS Publication 583 has been read first. An issued invoice looks the same after the customer, project and rate have changed; no number is ever changed silently |
| 8 | **Ready for others:** "Save a copy with only the boards", pictures, release | A shared copy holds no rate, customer or invoice |

## 6. Questions

1. **Does Planfile move onto the skeleton before the board comes here?** (section 3). I would say yes.
2. **Is it for you first, or for others as well?** For you, milestones 6 and 7 could come before the board's finish. For others, milestone 8 moves forward.
3. **What is it called?** To be settled before the first release: the name is in the page and in the note at the top of every file. The word in the file, `freelancer`, cannot be changed once real files exist.
