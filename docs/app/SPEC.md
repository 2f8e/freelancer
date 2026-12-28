# Freelancer: specification

Begun on 2026-12-28. A freelancer's whole business in one file: clients and leads, project specs, quotes, time, invoices and payments. **How it looks, flows and is put together is in [DESIGN.md](DESIGN.md).** This file says what is decided, what stands and in which order the rest comes. The thinking behind it is in `scratch/freelance-suite.md` and `scratch/planfile-freelance.md` beside this repository.

**Decided** marks what the maintainer said. Everything else is a proposal.

## 1. Decisions

| | Decision | From |
| --- | --- | --- |
| 1 | The combined app is begun now, with boards and time first. *Row 10 changed the order. Boards stay in* (decided the same day) | Decided 2026-12-28 |
| 2 | It is in `2f8e/freelancer`. "Freelancer" as the name people see is a working name | The folder: decided 2026-12-28 |
| 3 | It bills from the USA, by the hour or at a fixed price, project by project | Decided 2026-12-26 |
| 4 | It stands on the skeleton, as Time and Canvas do | Follows from Time (2026-12-26) |
| 5 | It is of Planfile's family (`planfile`), and says in its files that it is `freelancer` | Follows from the suite: its apps open each other's files |
| 6 | Planfile stays a board, and Time stays an app of its own | The suite |
| 7 | **How it is to use counts as much as what it does.** What is hidden, or in a place nobody would think of, will not be found (`AGENTS.md` has the rule) | Decided 2026-12-28 |
| 8 | It never edits a copy: a part is changed where it comes from | Proposal ([SHARED.md](SHARED.md)) |
| 9 | It is a full CRM with project specs, quotes, time and invoices | Decided 2026-12-28 |
| 10 | **Every area has an interface of its own, and they flow into each other.** Nothing is squeezed into boards. This replaces "leads are cards on a board" of the investigation. | Decided 2026-12-28 |
| 11 | It sends email itself, through a mail service. This replaces "no sending of mail" of the investigation | Decided 2026-12-28 |
| 12 | The interface is designed as a whole before it is built | Decided 2026-12-28 |
| 13 | What other apps can use belongs in the skeleton. Which pieces those are: DESIGN.md, section 11 | The wish: decided 2026-12-28. The list: proposal |

## 2. What stands

- An app of its own that builds and passes the tests every app on the skeleton has.
- The records of the board and of Time, in the order in which Time writes them.
- Tests for what the suite asks of a combined app: a file of Planfile or Time keeps every record, copies join both ways round, no app replaces another, and time survives its card and its project.
- **Bringing in another file** (section 4): on the first page, in the "⋯" menu, from "Merge another file…" in the file menu, where people try first, and as the command `bring-in`.
- **Today, Projects (Leads, Open, Done) and Clients,** with a page for each project and each client, notes and follow-ups, New and Search on every page, addresses and Back. The stories in `tests/app/browser/story.test.mjs` go through them from the first screen, by keyboard and on a small phone.
- Of a project, the steps Lead and Work. Work has the client, the way of billing and the budget; tasks and the timer come with milestone 4. Today says that boards and hours are in the file, until they have pages.
- The commands of Time.

## 3. What is in the way

| What | Blocks | Where it is put right |
| --- | --- | --- |
| **The skeleton does not keep the moves of cards.** Planfile does (`6ad01e4`), and the skeleton's `docs/UPSTREAM.md` says it has to come before an app shows cards in lists. Until then a card moved here leaves a gap in Planfile's timeline | Milestone 8 | The skeleton |
| **Parts have no home that two apps can take them from.** See below | Milestone 4 | The skeleton (DESIGN.md, section 11, number 13) |
| **Time has no pages yet.** They are written once, for both apps | Milestone 4 | DESIGN.md, section 11 |
| **Planfile does not refuse another app of its family.** Its `update-app` would put Freelancer into a board's file, or the other way round, without a question | A release | Planfile |
| **Two letters of the suite's list are taken**, `e` and `x`. An id may begin with more than one letter (tested), so nothing is short. The list in DESIGN.md, section 9, replaces the suite's | Nothing any more | The suite's list, before the types are declared |
| **Undo removes an issued invoice** | Milestone 5 | The skeleton (DESIGN.md, section 11, number 11) |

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
| 3 | **The frame, clients and projects:** the five places, addresses and Back, + New, Search, Today, leads, clients, activity and follow-ups. The skeleton gets numbers 1 to 8. **Done** | A lead is entered, followed up, and becomes an open project or is lost, on a phone and by keyboard. Back works everywhere. Somebody who asks to be removed can be removed, and the app says where older copies may still hold them |
| 4 | **Time:** the timer, Week, Entries, Report, and the step Work with tasks | Time started on a project shows against its budget. Time can take the same screens over unchanged |
| 5 | **Papers,** beginning with the trial of the PDF (DESIGN.md, section 8): spec and quote, preview, PDF, print, versions, accepting | A spec becomes a quote and the quote a project with tasks and budget, with nothing typed twice. What was sent stays as it was, whatever is changed or undone |
| 6 | **Sending:** the first mail service, the Send window, the outbox | A quote arrives with its PDF. Without a connection it waits and then goes out once. A connection cut in the middle never sends twice by itself |
| 7 | **Invoices:** what to bill, numbers, payments, credit notes, reminders, expenses | IRS Publication 583 has been read first. No number is ever changed silently, and no hour is billed twice without a notice |
| 8 | **Boards,** as in Planfile, as a view under Projects | A file of Planfile looks and works here as it does there. A board belongs to a project, and time can be started on a card |
| 9 | **Export, and release:** papers as PDF, lists and hours as CSV, a project as a document, the data as JSON | What goes to somebody else holds what was chosen and nothing more |
| 10 | **Afterwards:** payment links, Gmail and Outlook, bringing in contacts from CSV | Each fits into a place that is there already |

No milestone replaces a screen of an earlier one. A place whose screens are not there yet is not shown.

## 6. Questions

The answers about the design are in DESIGN.md, section 14. Planfile itself stays as it is (decided 2026-12-28: only Planfile is released, everything else may be changed), so its board is taken over from the tag on the skeleton and brought up to date here.

1. **What is it called?** To be settled before the first release: the name is in the page and in the note at the top of every file. The word in the file, `freelancer`, cannot be changed once real files exist.
