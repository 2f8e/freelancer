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
| 14 | **The interface is rebuilt before the release:** not blue and white, dark is neutral, everybody chooses the colours (DESIGN.md, section 15) | Decided 2026-12-28 |

## 2. What stands

- An app of its own that builds and passes the tests every app on the skeleton has.
- The records of the board and of Time, in the order in which Time writes them.
- Tests for what the suite asks of a combined app: a file of Planfile or Time keeps every record, copies join both ways round, no app replaces another, and time survives its card and its project.
- **Bringing in another file** (section 4): on the first page, in the "⋯" menu, from "Merge another file…" in the file menu, where people try first, and as the command `bring-in`.
- **Time:** the timer in sight on every page, Week, Entries and Report (print and CSV), today's hours on Home, and the settings for them. The screens are Time's own ([SHARED.md](SHARED.md)).
- **Home, Leads, Projects and Clients,** with a page for each project and each client, notes and follow-ups, New and Search on every page, addresses and Back. The stories in `tests/app/browser/story.test.mjs` go through them from the first screen, by keyboard and on a small phone.
- **Specs and quotes:** written beside a preview, given out as PDF or on paper in versions that nothing changes, answered, and accepted into tasks, price and budget. Quotes under Finances, those without an answer on Today, and what stands on every paper in Settings, Business (`tests/app/browser/paper.test.mjs`).
- **Invoices and payments:** what to bill, by the hour and by the price, for one project or several; numbers that hold with several computers; payments in parts, reminders to copy, credit notes and corrections; what is owed on Today, under Finances, on the project and on the client; numbers and how to pay in Settings, Business (`tests/app/browser/bill.test.mjs`).
- **Expenses:** entered under Finance, on a project or from New; billed on once, with the hours; found by Search. **The year,** by the day money moved, with a table for the books (`tests/app/browser/spend.test.mjs`).
- Of a project, the steps Lead, Spec, Quote, Work and Invoices. Work has tasks with estimates, the client, the way of billing, the budget and the time spent.
- **Boards:** Planfile's own, as a view under Work and on the step Work of their project, with the timeline, labels, people, the archive and templates. The timer starts on a card, a card says how long it took, and an invoice entry by entry names it. Cards whose day has come stand on Today (`tests/app/browser/boards.test.mjs`; [SHARED.md](SHARED.md) says how they come from Planfile).
- **Export:** a project as a document that holds what was ticked, each list as a spreadsheet with what its filter shows, the cards of a board, and all the data as JSON; all of it also in Settings, Export (`tests/app/unit/export.test.mjs` searches what comes out for a word from every field that was not chosen; `tests/app/browser/export.test.mjs`).
- The commands of Time.

## 3. What is in the way

| What | Blocks | Where it is put right |
| --- | --- | --- |
| **The skeleton does not keep the moves of cards.** Planfile does (`6ad01e4`), and the skeleton's `docs/UPSTREAM.md` says it has to come before an app shows cards in lists. Until then a card moved here leaves a gap in Planfile's timeline | Milestone 8 | The skeleton |
| **Planfile does not refuse another app of its family.** Its `update-app` would put Freelancer into a board's file, or the other way round, without a question. Freelancer refuses it (`E_OTHER_APP`). The records stay byte for byte the same, and Planfile's tool puts the right app back, with `--force` when that one is older (tried both ways with 2026.12.9 on 2026-12-29) | Nothing any more: accepted for the first release (2026-12-29). To be put right in Planfile's next version | Planfile |
| **Two letters of the suite's list are taken**, `e` and `x`. An id may begin with more than one letter (tested), so nothing is short. The list in DESIGN.md, section 9, replaces the suite's | Nothing any more | The suite's list, before the types are declared |

### One home for the parts

The skeleton's tool takes over a *part* from another repository as it takes over the skeleton: unchanged, with a checksum of each file, refused when a copy was edited. Time's screens come that way.

For the board, about 20,000 lines, there is a second question. Planfile itself does not stand on the skeleton. The tag `planfile-2026.12.5-on-shell` in the skeleton has its board on the skeleton's shell, but Planfile has gone on since (the timeline, colour themes). Either Planfile moves onto the skeleton first, and there is one board, or Freelancer starts from the tag and there are two that drift apart. **I would move Planfile first.** It is the larger step, and the one that is not paid for twice.

## 4. Bringing in another file

One way in for every file of the family. It looks at the file, says what would come, and changes nothing until "Bring it in".

| Case | What happens |
| --- | --- |
| Another workspace | Its records come with all they say and when it was said: a comment keeps its date. One step of undo |
| A copy of this workspace | The same window offers to merge it |
| What is here already | Stays as it is here, and the window says how much that is |
| What was here and was deleted | Stays deleted, unless the box is ticked. It is ticked already when nothing else is new, as after an Undo |
| A customer of the same name in both | The window asks, with "the same" ticked. Entries of time keep the name they were made with |
| Billable time in it | The window says how much there is, and asks whether it was billed already. It is offered for the next invoice unless that is ticked |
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
| 4 | **Time:** the timer, Week, Entries, Report, and the step Work with tasks. **Done** | Time started on a project shows against its budget. Time can take the same screens over unchanged |
| 5 | **Papers,** beginning with the trial of the PDF (DESIGN.md, section 8): spec and quote, preview, PDF, print, versions, accepting. **Done** | A spec becomes a quote and the quote a project with tasks and budget, with nothing typed twice. What was sent stays as it was, whatever is changed or undone |
| 6 | **Invoices and payments:** what to bill, numbers, payments, credit notes, reminders to give out, what is owed. **Done** | No number is ever changed silently, and no hour is billed twice without a notice |
| 7 | **Expenses:** what was spent, on which project, and billed on when wanted; the year. **Done** | An expense comes onto an invoice once, and the year's income and expenses can be read off by the day money moved |
| 8 | **Boards,** as in Planfile, as a view under Work. **Done** | A file of Planfile looks and works here as it does there. A board belongs to a project, and time can be started on a card |
| 9 | **Sending:** the first mail service, the Send window, all emails under Clients. **Done** | A quote or an invoice arrives with its PDF. Without a connection it waits and then goes out once. A connection cut in the middle never sends twice by itself |
| 10 | **Export:** papers as PDF, lists and hours as CSV, a project as a document, the data as JSON. **Done** | What goes to somebody else holds what was chosen and nothing more |
| 11 | **The interface of 2027:** areas with their own dashboards, drawn data, colour themes (DESIGN.md, section 15). Then the release, which the maintainer decides: it fixes the format and the layout of papers for good | Every screen has moved, on a phone, by keyboard, in light and dark, and the tests of what the app does still pass |
| 12 | **Afterwards:** payment links. Brevo, Mailgun, Gmail, Outlook, contacts from CSV, and taking back an invoice that never left. **Done** but for payment links | Each fits into a place that is there already |

**What the app has to do comes before what it connects to.** (Decided 2026-12-28) A PDF can be mailed by hand, so sending waits until invoices, expenses and boards are there.

No milestone but 11 replaces a screen of an earlier one. A place whose screens are not there yet is not shown.

## 6. Questions

The answers about the design are in DESIGN.md, section 14. Planfile itself stays as it is (decided 2026-12-28: only Planfile is released, everything else may be changed), so its board is taken over from the tag on the skeleton and brought up to date here.

1. **What is it called?** Freelancer. (Decided 2026-12-29, with the first release, 2026.12.21.) The word in the file, `freelancer`, cannot be changed any more: people have files.
