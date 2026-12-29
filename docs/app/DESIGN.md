# Freelancer: design

Begun on 2026-12-28. How the whole app is laid out, how one piece of work goes through it, what it is built from, and what belongs in the skeleton so that other apps can use it. [SPEC.md](SPEC.md) says in which order it is built.

**Decided** marks what the maintainer said. **Tested** marks what was tried on 2026-12-28 (section 13). Everything else is a proposal.

> **The interface is being rebuilt** (decided 2026-12-28). Section 15 says how it will look and where everything will stand. Where it differs from sections 3 to 5, section 15 holds. Those sections describe what is in the app until each screen has moved. What the app does, its records and its papers (sections 2 and 6 to 10) stay as they are.

## 1. What must hold

1. **It is the whole business:** clients and leads, project specs, quotes, time, invoices and payments. (Decided)
2. **Every area has screens made for it.** Nothing is squeezed into a board. (Decided)
3. **It flows.** What was typed once is never typed again: the spec becomes the quote, the quote the project, its tasks and budget, and the time the invoice. (Decided)
4. **What nobody finds does not exist.** (Decided, `AGENTS.md`)
5. **The app sends email itself.** Without a connection nothing can be sent, and that needs no explaining. (Decided)
6. **The interface is built once.** A new feature is put together from the pieces in section 5. If it does not fit them, this document changes before the code does. (Decided; how is a proposal)

One word for one thing. The piece of work is a **project** everywhere, from the first call to the last payment, because Time and its files call it that. A **lead** is a project that is not won yet.

## 2. The way through

```
 Lead ──► Spec ──► Quote ──► Work ──► Invoices ──► paid
            deliverables │  accepted     │ tasks, time,   
            become lines ┘  becomes tasks┘ expenses become lines
                            and a budget
```

- **A project has five steps: Lead, Spec, Quote, Work, Invoices.** They are its navigation and show its progress. "Paid" is how Invoices ends.
- **Steps are not a queue.** Each one shows its own state, so work can go on while a deposit is unpaid. Any step can be skipped: a small job goes straight to Work, a regular client never sees a quote.
- **Only one thing about the stage is stored:** whether the project is a lead, open, done or lost. The state of each step is worked out from what is in it. So it can never contradict the records, and two devices cannot disagree about it.
- **There is always a next step,** as a button with words at the top of the project:

| Where it stands | The button |
| --- | --- |
| A lead, nothing written | Write the spec. Beside it: Make a quote, Start work, Lost |
| Spec sent | Agreed. After that: Make the quote |
| Quote sent, no answer | Accepted. Beside it: Declined, Remind |
| Open | Start the timer |
| Open, with time or prices not billed | Make an invoice ($1,240.00) |
| Invoice overdue | Send a reminder. Beside it: Enter a payment |
| Everything billed and paid | Finish the project |

If several apply, the one about money comes first.

## 3. Where everything is

Five places. The same names in the same order on every screen size.

| Place | Views inside it | What it is for |
| --- | --- | --- |
| **Today** | – | What needs you now, today's time, what is owed |
| **Projects** | Leads · Open · Done · Boards | All work, by where it stands, and the boards that belong to it |
| **Clients** | – | Everyone you work for, or might |
| **Time** | Week · Entries · Report | Hours: enter, correct, add up |
| **Finances** | Quotes · Invoices · Expenses · Year | Every paper with an amount on it |

**Why five:** at 320 px each label of the bottom bar has 58 px. The five fit. Seven would have 41 px, and "Clients", "Quotes", "Projects" and "Invoices" would be cut off. (Tested)

**A later area becomes a view inside a place.** The bar never gets a sixth button.

### On a computer

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Smith Studio      [ Search  / ]   ● Shop · Design 1:12 [Stop]  [+ New] ↶ ↷ file ⋯ │
├─────────────┬────────────────────────────────────────────────────────────┤
│ Today     4 │  Smith Bakery ›                                            │
│ Projects    │  Online shop                          Open · fixed $4,800  │
│   Leads   2 │  ┌──────┬────────┬──────────────┬────────────┬───────────┐ │
│   Open    5 │  │ Lead │ Spec   │ Quote        │ Work       │ Invoices  │ │
│   Done      │  │      │ agreed │ accepted v2  │ 12 of 40 h │ 1 overdue │ │
│   Boards    │  └──────┴────────┴──────────────┴────────────┴───────────┘ │
│ Clients     │                                                            │
│ Time        │  Invoice 2027-A014 is 5 days late.  [Send a reminder] [Enter a payment] │
│   Week      │                                                            │
│   Entries   │  … the step that is open …              │ Activity         │
│   Report    │                                         │ today  Quote sent│
│ Finances    │                                         │ Mon    Call      │
│   Quotes  1 │                                         │                  │
│   Invoices 3│                                         │                  │
│   Expenses  │                                         │                  │
└─────────────┴────────────────────────────────────────────────────────────┘
```

Every view is in sight without opening anything. The numbers count what needs attention, not what exists.

### On a phone

```
┌────────────────────────┐   ┌────────────────────────┐
│ Smith St…  🔍 +New ▣ ⋯ │   │ ‹ Smith Bakery         │
├────────────────────────┤   │ Online shop            │
│ Quotes│Invoices│Expens.│   │ Open · fixed $4,800    │
│ ┌────────────────────┐ │   │ 5 days late            │
│ │2027-A014    $1,240  │ │   │ [ Send a reminder    ] │
│ │Smith · 5 days late │ │   │ Lead                 › │
│ └────────────────────┘ │   │ Spec      agreed     › │
│ …                      │   │ Quote     accepted   › │
├────────────────────────┤   │ Work      12 of 40 h › │
│ ● Shop 1:12     [Stop] │   │ Invoices  1 overdue  › │
├────────────────────────┤   │ Activity             › │
│Today Projects Clients… │   │ …                      │
└────────────────────────┘   └────────────────────────┘
```

- The views of a place are a row of buttons above the list, always in sight.
- Five steps do not fit side by side, and nothing may scroll sideways. So the project opens with its steps as rows. A step opens as a page of its own, with the way back at the top.
- The running timer has a strip of its own above the bottom bar, only while it runs. The top bar has 140 px free at 320 px, enough for Search and New. (Tested)

### In sight everywhere

| What | How it works |
| --- | --- |
| **+ New** | Lead or project, client, quote, invoice, time, expense, note or follow-up. On a page about a client or project, that one is filled in already |
| **Search** (`/`) | One field for clients, contacts, projects, papers by number, notes and time entries, grouped by kind. It also finds the app's own places: "expenses", "tax", "email" |
| **Timer** | Runs on every page. Pressing its name opens the entry, where note, project and start can be put right while it runs, with the way to the project. If two run, joined from two devices, "+1" leads to both. Without one, Start stands on Today, in Time and on every open project |
| **"1 not sent"** | Only when an email did not go out, or is just going: beside the file, and on a phone in a strip above the bottom bar, as the timer. It opens the emails. (Built) |
| **Undo, Redo, file, ⋯** | As they are now |

### Addresses and Back

Everything that can be opened has an address: `#/projects/leads`, `#/project/p_…/quote`, `#/customer/r_…`, `#/paper/d_…`, `#/time/week/2027-01-04`.

- The browser's Back, the back gesture of a phone and Alt+Left work. The place after a reload is the same. Tested in Chromium with a file opened from disk.
- An address holds ids, never a name, because browsers keep a history.
- Back first closes an open window or menu.
- An address of something deleted says so and offers to bring it back.

## 4. The screens

| Screen | Shows | Main action | When empty |
| --- | --- | --- | --- |
| **Today** | Needs you: follow-ups due, leads without a next step, quotes without an answer, invoices overdue, work not billed, messages not sent. Below it: today's time, this week, owed to you | The button on each row does the thing itself | The first three steps: your business, a client, a project |
| **Leads** | Who, what they want, a guess at the amount, last contact, next follow-up. The longest quiet first | New lead | "Somebody asked about work? Write down who and what." |
| **Open** | Client, name, next step, time against budget, what is not billed | New project | Leads that could start, or New project |
| **Done** | Finished and lost, with the total. "Lost" is a filter with the reason | – | A sentence |
| **Project: Lead** | What they asked for, where they came from, contact, follow-up | Next step | – |
| **Project: Spec** | The specs of the project, each opening on a page of its own, or "No spec". (Built) | Write the spec, then Make a quote from it | Both buttons |
| **Project: Quote** | The quotes of the project. More than one is normal: extra work gets its own | Make a quote | From the spec, from an earlier quote, or empty |
| **Project: Work** | Tasks with estimate and time used, client and billing, entries, expenses. (Built) | Start the timer | Add a task |
| **Project: Invoices** | Price, billed, paid, left to bill. The invoices. (Built. While work is under way the timer stays the first button of the project, and "Make an invoice" with the amount stands beside it) | Make an invoice | What could be billed, with the amount |
| **Boards** | Name, project and client, how many cards are open and overdue. Filter: archived. (Built) | New board | What a board is, and the button |
| **Board** | Planfile's board and timeline below its name, its project and its menu. (Built) | Add a card | Three lists to begin with |
| **Clients** | Name, contact, open projects, owed. Filter: owes, quiet for long | New client | Add one, or bring in a file |
| **Client** | Contacts, projects, papers, time not billed, messages, notes, what to bill them by | New project for them | – |
| **Week** | Days by projects, totals on both edges. On a phone one day at a time | Add time | Start the timer |
| **Entries** | Every entry. What is billed carries the number of the invoice | Add time | Start the timer |
| **Report** | From, to, client, project, billable; by project, task or day. Time and worth | Print, CSV | A sentence |
| **Quotes, Invoices** | Number, client, state, day, amount, with totals. In groups by state, what needs somebody first: no filter to be found. Invoices begin with what does not fit together, then late, open, drafts, and what is not billed yet. (Built) | New quote, New invoice | What could be quoted or billed |
| **Expenses** | Who was paid, what for, day, kind, project, amount, by month; to bill, on which invoice, or your own. (Built) | Add expense | What an expense is, and the button |
| **Year** | One year: what came in, what was spent, what is left; by month, by kind of cost, by client. What was billed, and the tax on it, beside it. By the day money moved, tax included. (Built) | Print, Spreadsheet (CSV) with every payment and expense | What will stand here |
| **Paper** | One spec, quote or invoice: written on the left, as the client will see it on the right | Send it to … (Built) | – |
| **Emails** | A view of Clients: what was not sent first, then sent, then cancelled. Each opens with its text and what was attached. (Built. There is no place called Outbox: what did not go out also stands on Today, on the paper and in the bar) | Try again, Send now, It arrived | What an email is for, and the ways to quotes and invoices |
| **Settings** | As now, and **Business** (built: name, address, email, phone, website, tax number, tax, how long a quote is valid, its terms, paper size, numbering, days to pay, texts of emails). **Connections** has Email (built) and later Payments | – | What is missing for a paper is asked for there, not only here |

## 5. What the screens are made of

This is what keeps the interface from being built three times. **Seven kinds of screen and twelve pieces.** Each is written once. Settings and the file window are the skeleton's and stay as they are.

### Kinds of screen

| Kind | Fixed by it | Used by |
| --- | --- | --- |
| **List** | Title and main action, views, filters in words, groups, rows, totals, empty state, "Show more" for long ones. Table when wide, rows of two lines when narrow | Today, Leads, Open, Done, Clients, Quotes, Invoices, Expenses, Entries, Report, Emails, the papers and tasks inside a project |
| **Record** | Way back, name, facts, next step, steps or tabs, content, activity | Project, Client |
| **Paper** | Editor and preview side by side, Edit and Preview as buttons when narrow; state, versions, Send | Spec, quote, invoice, credit note |
| **Form** | A window with few fields, one of them required, and "More" for the rest | New anything, payment, expense, time entry, follow-up, Accept, What to bill, Send |
| **Overview** | Title and main action as on a list, a sentence, figures, drawings and short lists that lead to where they come from. Nothing is filtered or typed in on it. (`src/pages/overview.js`; added for section 15) | Home, the first page of Finance |
| **Week** | The grid of days | Time only |
| **Board** | One row with the way back, the project and "⋯", then the name; below it the board, which has the rest of the window and scrolls by itself. The page does not scroll. On a phone one list fills the width | A board. (Built) |

### Pieces

| Piece | What it does | Today | Lists | Record | Paper | Form |
| --- | --- | --- | --- | --- | --- | --- |
| **Row** | Name, second line, amount, state, one button, "⋯" | ● | ● | ● | | |
| **State** | A word on a colour, never a colour alone | ● | ● | ● | ● | |
| **Next step** | The table in section 2 | ● | ● | ● | | |
| **Steps** | Five across, or five rows | | | ● | | |
| **Picker** | Search, recent ones first, "Create 'Smith Bakery'" when it is not there | | ● | ● | ● | ● |
| **Smart field** | Takes `1:30`, `9-10:30`, `$1,200`, `fri`, and shows what it understood before it is saved | | ● | ● | ● | ● |
| **Text** | Markdown, saved while typing | | | ● | ● | ● |
| **Blocks** | The content of a paper: headings, text, items; moved by hand or by key | | | | ● | |
| **Totals** | Sum, tax, paid, left | ● | ● | ● | ● | ● |
| **Activity** | Notes and calls together with what happened: sent, accepted, paid | | | ● | | |
| **Notice** | Something is not right, in words, with the button that puts it right | ● | ● | ● | ● | ● |
| **Empty** | One sentence and the action | ● | ● | ● | ● | |

### Rules for all of them

- **What exists is changed in place and saved at once.** There is no Save button. Undo takes it back.
- **What is new needs one field.** Everything else can wait.
- **What goes out to somebody has its own window** with exactly what they will get, and a button that says what it does: "Send to anna@smith.example".
- **A refusal says what to do.** "Smith Bakery has no email address" comes with the field for it.
- **An amount has its currency, a day its weekday, a number its unit.**
- **Everything by keyboard,** and every shortcut stands beside its button. Focus goes to the title of a page that opens, and back to the row on return.
- **Widths:** up to 760 px the phone's layout, above it the side bar. From 1,100 px there is room for a second column: activity, or the preview of a paper.

## 6. Spec, quote and invoice are one thing

All three are a **paper**: a list of blocks with a head, sent to somebody, answered or paid. One editor, one preview, one way of sending. The engine leads here as well: a line can belong to only one kind of record.

| | Spec | Quote | Invoice | Credit note |
| --- | --- | --- | --- | --- |
| Blocks | Mostly headings and text; items are deliverables | Items with prices; text for terms | Items | Items of the invoice it corrects |
| Starts from | A template: Goal, What you get, Not included, What I need from you, When | The spec, an earlier quote, or empty | Unbilled time, fixed price, a share of it, expenses | An invoice |
| Head | Project, contact | The same, valid until, fixed price or by the hour | Client, day, due, number. Can cover several projects | Number, which invoice |
| Main button | Send | Send | Send | Send |
| Answer | Agreed | Accepted, Declined | Payments | – |

### Sent means fixed

- **Sending makes a version:** a complete copy with every name, address, line and total. So does "I will deliver it myself", which gives the final PDF. It is never changed again. Later changes to the client, rate or project do not touch it.
- **Looking does not send.** A preview, download or print of a draft can be made as often as wanted. It says "Draft" and has no number.
- **A sent spec or quote can go on being written.** The page says "Version 2, not sent yet". An answer belongs to one version, so it stays clear what was agreed.
- **An invoice has one version that counts.** What is wrong with it is put right by a credit note and a new invoice, made together with one button.
- **"Take it back" makes an invoice that never left a draft again.** It is offered when its email was cancelled or refused, and nothing says that they have it another way: no email of it that was sent, or of which nobody knows; no payment, credit note or reminder; not handed over as a PDF or on paper from the window, neither when it was made final nor later. A PDF saved while looking leaves no trace, so the window says what it cannot know, and the button is the person's word that nobody has it. The version gets the moment it was taken back (`back`) and nothing else of it changes. Every reader then passes it by, so its hours, its price and its expenses are on a draft as before. **The number is used up:** the list, the table and the file for the accountant go on showing it as "taken back, never sent".
- **What another device did counts more.** If an email of it went out after all, or a credit note was written for it, the invoice counts again as soon as the files come together, whatever `back` says. If the draft went out anew meanwhile, the notice "got the same invoice twice" asks which one to take back. A credit note cannot be taken back this way.
- **A paper is sent when it has a version,** whatever the draft beside it says. If another device changed the draft meanwhile, a notice shows the difference: put it into a correction, or drop it.
- **Undo stops there.** Changes made to a paper before it was sent can no longer be undone afterwards; all other work can. **Restoring an older state stops there too:** versions, messages and payments made since stay. (Built with `final` and `lasting`, section 11.) Time and Planfile do not know that versions last: an older state restored **there** takes back the versions made since.

### As built for specs and quotes

- **"Give it to Anna Smith…"** makes the version, and hands over the PDF, prints it, or only notes that they have it already. The Send window (section 7) takes its place, with these as ways beside the mail.
- Undo stops at the paper, at its client, contact and project: none of them goes from under a paper somebody holds.
- What is missing is asked for on the page of the paper, one thing at a time: the name of the business, something in it, a price.
- The state is worked out: Draft, With the client, Expired, Agreed or Accepted, Declined. "What you changed since is not given out" is said as long as it is so.
- **A price is never taken for a rate.** From fixed to by the hour, an item gets the rate of the project, or else what its price and hours come to; the message says so and offers Undo.
- A paper that is deleted leaves its versions. They stand under Quotes as "Deleted, but somebody has them" and can be read, saved and brought back.

### Accepting a quote

One window says what will happen, and one press does it: the project opens, each item becomes a task with its estimate, price or rate and budget are set, and, if wanted, the invoice for the deposit is prepared. It can be undone, since nothing has left the house.

### Extra work

What a client wants on the way is quoted before it is done. "Quote extra work" stands on the page of an open project, below its tasks, and beside its quotes: what it is, what it costs, how long it takes. That makes a quote like any other, only small, with the mark `extra`. It is not made from the spec, whose items were quoted already.

- **It comes on top.** Once it is accepted, the price and the time the project may take go up by it, also when that price was typed by hand and never quoted. A project without a limit of time gets none. Its items become tasks.
- **The project stays billed as it is.** Hours that are quoted beside a fixed price are added to it as what they come to. A fixed price beside hours is billed by itself: accepting begins its invoice, and time on its tasks is not billed again.
- **The quote knows what it added** (`addedPrice`, `addedBudget`). "Take the answer back" takes that off again, so that it does not count twice when it is accepted after all. The first quote of a project leaves its price where it is.
- **An invoice says what it is for.** When what is billed is exactly what one or more quotes brought, their items or titles stand on it. Else it is a part or a rest, as before.
- The card says what was agreed first, and what on top.

### What to bill

"Make an invoice" shows everything that could be on it, already ticked: time not billed (as one line, by task or by entry), the rest of the fixed price or a share of it, items of the quote, expenses. The sum is at the bottom. An expense always has a line of its own, so it can be found among the receipts. A time entry that is on an invoice carries its number and is not offered again. On a draft it can be taken off. Once sent, it cannot be changed or deleted here. Time does not know this and could still change it; the version keeps what was billed, and a notice shows the difference.

### What is billed

**One truth, and it is on the invoice.** A line keeps which entries of time it bills and how long each was; the version copies that. Nothing is written into the time itself, so no other app and no merge can lose it. The same holds for an expense: the line names it.

| | Counts as billed |
| --- | --- |
| Given out | What its **version** says, whatever became of the draft, the project or the client |
| A draft | What its lines say. When two drafts bill the same hour, the line made later has it |
| A credit note that takes a line back in full | Frees the time of that line, and gives its amount back to the fixed price |
| Time from before the app | "Already billed elsewhere", up to a day, for a project or a client. Only what was in the file at that moment: an hour added later for an earlier day is offered |

- **What an invoice comes to** is what its versions say, less credit notes, less payments. The states follow: Draft, Open, Late, Partly paid, Paid, Taken back, Paid too much.
- **By the hour,** a line has whole minutes and one rate, so the paper can be checked with a pocket calculator. Entries with different rates make lines of their own.
- **Time on a project with a fixed price** is covered by the price and not offered. If it was entered with a rate, before the price was agreed, it is offered but not ticked.
- **The rest of a fixed price** is the price less all that was billed of it, on drafts too. A deposit is a share of it. Extra lines typed by hand do not count against it.

### What comes again

**A plan makes no invoice by itself.** (Built) When its day has come, "The invoice for January 2027 can go out" waits on Home. One press makes the draft, somebody looks at it and sends it. A page that was closed for three months offers the oldest first and says how many follow.

- **The days** follow from the first one: every so many weeks, months or years. The 31st is the last day of a shorter month. Which one is next is worked out; the plan keeps only the day of the last one somebody dealt with, and those that were left out.
- **An invoice is for the time after its day or before it,** and its first line says which: "January 2027".
- **Two computers that make the same draft make one:** its id, and those of its lines, come from the plan and the day.
- **It is never deleted once something was made of it, only stopped.** It goes on saying which hours were included. When it goes on later, the time between is not billed.
- What is changed counts from the next one on. A draft that is there stays as it is.

**A retainer includes hours of one project.** All billable time on the project counts, by its day.

- Hours in a stretch of the plan are not offered as "not billed yet". They wait for the invoice after that stretch, which names them all, so each hour is on one invoice, as always. Its line says "23:30 h, of which 20 h are included" and bills what is above.
- An hour written down late goes onto the next invoice, with what was still free in its own month.
- Hours that were not used do not move on to the next month. (Nobody asked for that yet.)
- After the last invoice, what is above what was included still waits, once the time is over. A month that was left out includes nothing: its hours are billed like others.

### What is used again

Two things are kept for later, in one place under Sales, "Price list".

- **An item or a text** (`saved`). An item has its name, details, a price for one or for an hour, a unit, how long it takes, and whether it has no tax. A text has a name and its words. They are kept from a paper with the star beside a block, or written on the page itself. Keeping one whose name is there already changes that one, and says so.
- **A template** (`template`): all blocks of a spec or a quote, with prices, without the client, the dates and the answer. "Save as a template" stands in the menu of a paper; under the name of one that is there it takes its place. A new spec or quote can begin with one.
- **What is put on a paper is a copy.** A price that changes in the list changes no paper. The paper does not know where a block is from.
- **"From your list" stands beside "Item", "Text" and "Heading"** on every paper, also while the list is empty: then it says how something gets there. Several can be put in one after the other. A block nobody has written in gives way to them; a text goes below the heading of its own name when nothing stands there yet.
- **A price is never taken for a rate here either.** For an hour in a quote with fixed prices: the price of its time, or none when nobody knows how long it takes. A price for one in a quote by the hour: the rate of the project, else what price and time come to, else none.
- A quote made from a spec takes the price of an item whose name is in the list. It is a draft, and somebody looks at it.

### Lists from other programs

Clients with their contacts, and expenses, come in from a CSV file: a spreadsheet, an address book, another program (`table.js`, `table-in.js`, `bring-table.js`).

- **"Bring in a list" stands on Clients and on Expenses**, on their empty pages too, and "Bring in another file" takes such a file as well. An Excel file is refused, with the words that make a CSV of it.
- **Nothing changes before somebody has seen it.** Every row stands there with what would come of it: new, here already and gets what is missing, looks like one that is here, deleted before, here already, left out and why. Each can be ticked or unticked. All of it is one step of undo.
- **The app finds out what is what** by the headings, or by what stands in the columns where there are none. "More" shows which column was taken for what, and a column it cannot do without and did not find is in sight. Where 3/4 could be a day of March or of April, it asks.
- **What stands here is never overwritten.** A client is known by its name, a contact by address or name, and only what is empty is filled in.
- **The same file twice brings nothing twice.** An expense keeps a mark of the line it came from (`origin`): the day, the amount and the words, and a number when the same line stands there more than once, so two coffees on one day are two. One that was deleted here does not come back by itself. An expense written by hand with the same day and amount is shown as one that looks like it, and stays unticked.
- **Another currency is left out**, as no amount is ever converted, and so is money that came back.

### The bank statement

A CSV of the bank or the card, or its file for Quicken (OFX, QFX), goes the same way (`bank.js`, `bring-bank.js`). "Bank statement" stands on the overview of Finance and on Invoices; no bank is asked for anything, and the file stays on the computer.

- **The app proposes, somebody confirms.** A line that names the number of an invoice, or the client and the amount that is open, is ticked. Where only the amount fits, or a part of it, the invoice is proposed with "Is it this one?" and not ticked. Two to four invoices of one client that make up the amount are one line. An invoice is paid once, and nobody pays before there is one.
- **What went out is ticked when that payee was paid before**, and has the kind of cost it had then. All else that went out stands there unticked, since an account can be private too: one press ticks it, or all that the search found.
- **A press on a line says what it was for:** which invoice, or whom, what kind of cost and for which project.
- **What was written down by hand** within seven days and with the same amount is seen, and does not come twice. A line keeps its mark (`origin`) on what came of it, so statements may overlap. A payment keeps the words of the bank as its note.
- **Which sign means spent** is seen from the file: below zero where there is a balance, or where most of it is. A card may write it the other way round, and the choice stands above the lines.
- Money that came in for no invoice is not written down: there is no place for it in the books yet, and the page says so.

### Receipts

A receipt is a file in a folder, never inside the workspace, which would grow by every photo (`receipt.js`, `src/pages/receipts.js`). (Decided 2026-12-29.)

- **The app fills the folder.** Somebody chooses a place once, best beside the file. In it the app makes `Receipts`, a folder for every year, and names each file by day, payee and amount: `2027/2027-01-15 Fontshop 12.50.pdf`. So it can be read without the app, by the person or an accountant.
- **Two ways in.** "Add the receipt" is in the window of an expense, new or not. "Receipts" on the page of expenses shows the folder, the files that no expense has, and the receipts whose file is not here. A photo that was put into the folder by hand is given to its expense there, or a new one is written down for it, with the day and the amount its name says.
- **Nothing is overwritten or deleted.** A second receipt of the same name gets a number. Taken off an expense, its file stays, and is listed as one no expense has.
- **The workspace knows the path inside `Receipts`,** never a path of the computer. On a second computer somebody chooses the folder there once (one that is synced works for both), and until then the page says where the file belongs.
- **The browser asks again** after a restart: one press opens the folder. The folder is remembered by the browser, not by the file.
- **Without folders** (Firefox, Safari, phones) the file comes as a download under its right name, and the page says where to move it.
- Pictures are shown in the window, a PDF in a tab. Any other kind is only given as a copy, because a web page could run something.
- An expense whose receipt is somewhere else says so in words, as before. "No receipt" in the filter finds those with neither.

### A wrong invoice

**"Correct…"** makes the credit note final, for all of it, and begins a new draft with the same lines, as one window. What was paid already counts for the new one. The credit note comes first, so no hour is on two invoices at any moment. A part can be credited too: a draft of a credit note with the lines, to be cut down. A credit note is never more than what it corrects.

### Numbers

Given when the version is made. A counter that only grows keeps one device from giving a number twice, also after Undo (`docs/API.md`) or restoring an older state (tested).

**At least three computers write into the same workspace.** (Decided) So a number says which of them gave it: `2027-A014` from the first, `2027-B003` from the second. Each has its own counter, and they can issue at the same time without a connection. A computer gets its letter when it issues for the first time, the next one that no other has, and Settings, Business shows which letter is whose. If two took the same letter while both were offline and gave out the same number, both papers stay, and a notice asks which one to put right. **A number is never changed silently.** The counter does not begin again with a new year. A browser remembers which series is its own; when it has forgotten, the window that gives out the invoice asks: a new letter, or go on with one that is there.

## 7. Sending

Built in 2026.12.8 with SMTP2GO; Brevo, Mailgun, Gmail and Outlook in 2026.12.31.

1. **Send** opens a window: to, copy, subject, text, the paper as it will look. The text comes from Settings with name, number and amount filled in.
2. For ten seconds: "Sending to Anna. [Cancel]". That takes the place of asking twice. Nothing is fixed yet: Cancel, or closing the page, leaves the draft as it was, without a number. When the paper changed in these ten seconds, nothing is sent and the app says so.
3. The version is made, and version and message are saved. Only then does anything go out.
4. **Sent** is shown only when the mail service has accepted it. It then stands on the paper, the project and the client.

| State | Means | Offers |
| --- | --- | --- |
| Waiting | No connection, or no service in this browser. The version is made | Send now, Do not send it. The paper is final then and can be sent later. An invoice can be taken back (section 6) |
| Sent | Accepted by the service | – |
| Failed | Refused, with the reason in words | Try again, Change it |
| **Possibly sent** | The page was closed or the connection broke before an answer came | It arrived, Send it again |

- **Never twice by itself.** Only what is "waiting" goes out without a press, and only within three days. What is "possibly sent" is for a person to decide. The file alone cannot promise this: a draft can be thrown away and an older copy opened, and it says "waiting" again. So the browser notes each try before the request leaves, and that note counts more than the file. Two tabs take turns by a lock, and look at the note again after it. (Tested with the connection cut before and after, the page closed in between, two tabs, Undo, and an older file)
- **One device sends.** A message belongs to the device it was written on, since the key is there. The engine knows no devices, so each browser has a mark of its own, kept in that browser, and is called by the name of its numbers ("Laptop"), or else "Chrome on Windows". The others show "Waits on: laptop" and offer "Send from here instead", with the warning that the laptop might still send it.
- **The app must be open.** What waits goes out when the app is open and connected.
- **Also without a mail service:** "I will deliver it myself", in the same window. It gives the final paper as PDF or print.
- **Something harmless is asked first:** whether the key may send. When that brings no answer, the email never left, and can wait. Only a break after that is "possibly sent".
- **A page that is not connected to its file says so** in the window: what was sent would be known to this browser only.
- **What each kind of paper says** is a text with names in brackets, in Settings, Business. A reminder goes the same way as a paper, with the invoice attached, or is copied.
- Answers go to the freelancer's own mailbox. The app does not read mail.

**Services.** From a page opened from disk these accept requests (tested without sending any mail): Brevo, Mailgun, Fastmail, EmailJS, Gmail, Outlook. Resend, SendGrid, Postmark, Mailjet and MailerSend do not. Also accepted: SMTP2GO, Elastic Email, Plunk. Not: Mailtrap, Maileroo, SparkPost, ZeptoMail.

| Built | Service | Free, as its own pages said on 2026-12-28 | Why here |
| --- | --- | --- | --- |
| 1st | **SMTP2GO** | 1,000 a month, 200 a day, without an end | The key can be limited to sending. It goes into the body: the header for it is not allowed from a page |
| 2nd | **Brevo** | 300 a day | A line "Sent with Brevo" under each mail. It has no key that can only send, so the form advises an account of its own |
| 3rd | **Mailgun** | 100 a day, one domain | Wants a domain. Its narrowest key can ask nothing, so what is asked first is an email with nothing in it, which it refuses with 400 when the key is good |
| 4th | **Gmail** | One's own mailbox | A sign-in, for sending only |
| 5th | **Outlook** | One's own mailbox | A sign-in, for sending only. Up to 3 MB |

The first three want the sender's address or domain confirmed once. Of several that are connected, the one connected last is used, or the one chosen with "Use this one".

**Signing in to Gmail and Outlook.** Both want an app that is registered, and there is no server here that could keep one for everybody, so each person registers their own: about fifteen minutes, once. A page opened from disk has no address to come back to. The browser is sent to one on this computer where nobody listens, and the person pastes the address it shows. It holds a code that is of no use without a word that only this page knows (PKCE).

- **Google** ends the sign-in after seven days as long as the app is in "Testing". The steps say to publish it, and that Google then warns of an app it has not checked.
- **Microsoft** ends the sign-in of a page after 24 hours, whatever is done. The form says so before somebody begins.
- **When it has ended, emails wait.** The paper, the list and the strip at the top say so, with "Sign in again". Nobody is asked every minute meanwhile. After signing in they go out by themselves.

**What was tried, and what was not.** All four were built from their documentation (read on 2026-12-29) and are tested against a network that is played. That they accept requests from a page opened from disk was tried with made-up keys. **None of them has sent a real email from here yet.** Open for each: a real one with a PDF. For Mailgun: that the key for sending only is answered with 400, and its host in Europe. For Outlook: that a code is taken from a page opened from disk, whose origin is "null".

**Keys** are kept in the browser only, never in the file. Every page opened from disk in the same browser could read them, so the form asks for the narrowest key the service has, and says so. It also says that address and paper pass through that service.

### "Pay now", with Stripe

Built in 2026.12.32, in the same frame: `src/services/stripe.js`, group "Payments".

- **The link is made after the number and before the email.** The invoice is given out first, so number and amount are final. Then the email asks for the link, once, and only leaves with it. While Stripe cannot be reached the email waits, and says so; "Send it without" is always there. A PDF or a print asks for it in the window, and is made without one when that fails.
- **It stands on the version beside the copy** (section 9), and is drawn between the sum and "How to pay" (`src/parts/pay.js`). The copy does not change, and neither does the paper they have: `payOn` is the address that stood on it when it left, whatever link comes later. A link made from the page of the invoice is there to be copied and goes into reminders, but not onto that paper.
- **In the text of an email** [link] stands for the address until there is one. The email that is kept has the address in it. [pay] is the whole line, for the words in Settings; own words without it get the line at their end.
- **One link, one payment, one amount.** Stripe is told to take one payment. The link is for exactly what was open. As soon as that is no longer open (a check came, a credit note, taken back), the app switches the link off at Stripe, after asking once more whether somebody paid. While that does not work, no other link is made for the invoice: two amounts are never to be paid at once.
- **Asking again makes no second link:** the same invoice and amount send the same `Idempotency-Key`, which Stripe keeps for at least a day.
- **What came in is asked for,** at the start, when the page is looked at again and every ten minutes while a link is open; or with "Ask Stripe now". There is no server that Stripe could call. Only what Stripe calls "paid" counts: a bank debit can take days. The payment gets its id from Stripe's, so two devices that notice it write one. One that somebody deleted does not come back. A link that is switched off, or that another one took the place of, is asked for 15 days longer.
- **The key.** Stripe says to keep secret keys on a server, and there is none here. So the form takes only a restricted key (`rk_`), names the two permissions it needs (write Payment Links, read Checkout Sessions) and refuses the one that can do everything (`sk_`). With these two nobody can move money, but whoever has the key can make links and read who paid. The form says so.
- **Amounts.** Stripe counts JPY and fourteen others in whole units, UGX and ISK in hundredths that have to be whole. Currencies with three decimals are refused, since its pages do not say how to write them.
- **Not known here:** Stripe's fee. The payment is entered in full, as the books want it, and the page says that the fee is an expense.
- **Not tried with an account yet.** Built from docs.stripe.com, read on 2026-12-29. That a page opened from disk may ask, and read the answer, was tried with a made-up key for each of the four requests.

## 8. The PDF

- **One layout, drawn several ways.** A function turns a version into pages: this text here, that line there. The preview, the print and the PDF draw exactly that. Two layouts would drift apart and be repaired forever.
- **Proven first,** before any screen for papers: a quote over several pages, 913 words, with wrapped lines and right-aligned amounts. Every word stood in the preview within 0.03 pt of its place in the PDF, and in print within 0.2 pt, on Letter and on A4. (Tested in Chromium)
- **The app writes the PDF itself.** A page with a built-in font took 603 bytes and was read back correctly, "Café Müller" included. (Tested)
- **Other scripts.** The built-in fonts cover Western European letters only. For a paper with others, such as Polish or Greek, the page goes in as a picture: about 400 KB each, and since 2026.12.32.2 its words lie behind it, unseen, so that they can be found and copied. (Tested)
- A version remembers which layout it was made with, so an old invoice looks the same after an update. **Layout 1 is never changed again:** a test holds it to the letter. A change gets the next number, and the old one stays.
- The layout and the PDF know no record (`src/parts/paper-layout.js`). Letters, lines and the PDF itself are the skeleton's part `pdf` (`src/parts/pdf.js`, `pdf-text.js`, `pdf-fonts.js`), since 2026.12.32.1, and so is the drawing on the screen (`src/shell/sheet.js`). 400 papers of the release before were written to the byte as they were.
- **A link on a paper** can be pressed in the PDF: today the one to pay online. On the screen it is drawn and no more.

### Export

Built in 2026.12.7. Four things are handed to others, and each has its button where it is looked at. Settings, Export has them together, and "Export…" in the "⋯" menu leads there.

| What | Where | What is in it |
| --- | --- | --- |
| **A paper** as PDF | On its page | What stands on it |
| **A project** as a document: PDF, print or text | "Report for somebody else…" below the project's steps and in its menu | Who, for whom and about what, always. Everything else is a tick. Cards and billable hours are on at first; prices, expenses, invoices, notes, what was asked and hours that are not billed are off. The preview is the document |
| **A list** as CSV | "Spreadsheet" on each list; on the list of boards for their cards, and in the menu of one board | What the filter shows, all of it. Days as days, amounts as plain numbers with their currency, one column that finds the record again. Nothing that was noted about a client, a project or a card, nothing that was asked for, no reason why work was lost. An entry of time and a payment keep the words written on them |
| **The data** as JSON | Settings, Export | Every record that is there, with all fields |

- **Nothing is remembered of what was ticked.** What one client may see is not what the next one may.
- **What is not offered is never in it:** the client's address and notes, planned follow-ups, descriptions and comments of cards, expenses nobody bills on, what was deleted or put away. An invoice that also bills another project shows this project's part only.
- **Invoices add up:** a credit note is a row below zero, and what was paid and is open stands once for each invoice. A draft is no invoice.
- **The JSON is not the file format.** `export --json` of the command line prints the data as the file holds it, with deleted records and the times fields were written, for merging. The export has neither, names its units, and counts its own `format`. To go on working elsewhere there is "Download a copy".
- The report is laid out like a paper (`paper-layout.js`), so preview, print and PDF are one.

## 9. The records

**What exists stays as it is.** Freelancer adds fields to shared types and types of its own. Apps that do not know them keep them, also when they change the record or merge. (Tested with Time) So an added field does not have to be released in Time first. Changing or removing a field that Time declares does.

| Type | Id | Belongs to | Holds |
| --- | --- | --- | --- |
| `customer` (shared) | `r` | – | name, archived. **Added:** address, billing email, phone, website, notes, source, days to pay, usual rate |
| `project` (shared) | `p` | – | name, customer, billing, rate, price, budget, color, archived. **Added:** state (lead, open, done, lost; open when it says nothing), contact, what was asked, source, expected amount, why lost; the day the work begins and the day it is to be finished (section 15, "Looking ahead") |
| `task` (shared) | `a` | project | name, billable, archived, estimate (declared in Time as well). A task that is done is archived, so Time stops offering it. **To be added:** due, the line it came from |
| `time` (shared) | `h` | – | As in Time, and nothing added: what it is billed on is known by the line and by the version (section 6, "What is billed") |
| `contact` | `o` | customer | name, role, email, phone. The first one is the main one |
| `activity` | `g` | – | customer, project, kind (note, call, meeting, follow-up), when, text, due, done |
| `document` | `d` | – | kind (spec, quote, invoice, credit), customer (only when not that of the project), project, contact, title, day, valid until, billing, tax rate, answer, day of the answer, the version answered, what it came from. (Built) **With invoices:** due, the version a credit note corrects. An invoice names its client itself and no project: its lines do, so it can cover several, and deleting a project does not take it along |
| `line` | `q` | document | role (heading, text, item), text, detail, quantity, unit, price, minutes, optional, the line it came from. (Built) **With invoices:** project, what it bills (`bills`: price, time, expense or something else), the entries of time it bills and how long each was, the expense it bills, without tax. A credit note names the line it takes back by its id in plain words (`takes`), and a new draft the invoice it replaces (`replaces`): those records may be gone |
| `version` | `vs` | – | document, kind, number, when, title, customer, project, layout, the complete copy. (Built) **With invoices:** the number people read, `2027-A014`. **To be paid online:** the link, its id at the service, for how much, since when it is off, the ids before it, and the link that stands on the paper |
| `series` | `sr` | – | The numbers one computer gives: its letter, the last number (only grows), the name of the computer. Lasting |
| `repeat` | `rp` | – | An invoice that comes again: customer, contact, project, title, tax rate, its lines as plain data, first day, unit and how many of them, which time it is for, until, the day of the last one dealt with, those left out. For a retainer also the minutes included and the rate above them. (Built) A `line` made of it says how many minutes were included (`included`), and so does its version |
| `saved` | `sv` | – | What is used again: kind (item, text), name, details or words, price, whether that is for an hour, unit, minutes, without tax |
| `template` | `tp` | – | kind (spec, quote), name, billing, its blocks as plain data |
| `payment` | `y` | – | document, day, amount (below zero: paid back), way, note, origin (as with an expense: here of a statement). Lasting. One that came through a link has its id from the payment service, and the link as its origin |
| `message` | `ms` | – | kind (paper, reminder), version, document, customer, project, to and the name, copy, subject, text, state, device and its name, when, which try it is and which one was begun, when it was sent, service, its answer, whether it leaves with a payment link. Lasting. (Built) Erasing a client empties it |
| `expense` | `ex` | – | project and its name as it was, day, payee, amount, text, kind of cost, how it was paid, where the receipt is, billable, origin (a mark of the line of a list it came from). (Built) On which invoice it is stands on the line, not here, as with time |
| `tax` | `tx` | – | Tax somebody paid for a year: the year, day, amount, to whom (the state, else the country), note. Lasting. It is no expense (section 15, "Tax time") |
| `receipt` | `rc` | expense | path (inside the folder `Receipts`), the name the file had, size. The file itself is in no record |
| workspace | – | – | **Added:** the tax system, what was answered for each year, and the lines that kinds of cost go to when it is not the usual one; hours a week, and the weeks that differ (by their Monday); business name, address, email, phone, website, tax number, tax rate and name, days a quote is valid, its terms, paper size. How to pay, days to pay, and a text for the emails of each kind of paper. (Built) |

- Money is in whole cents, a quantity in hundredths, time in minutes. Rounding is per line.
- **Never stored, always worked out:** the state of a step, sent, expired, open, part paid, overdue, paid, unbilled.
- `version`, `payment` and `message` belong to nothing, so deleting something else never takes them along.
- Ids of more than one letter work. (Tested)
- A project that is done or lost is also `archived`, in the same step, so that Time stops offering it.
- **Boards are in.** (Decided) They are the view Boards under Projects, and a board that belongs to a project also opens from its step Work, beside the list of tasks. They look and work as in Planfile, because they are its modules and styles. Nothing else of the app is made of boards. (Built)
- **What a board has here that Planfile's has not:** its project (a field that is only added), Start timer, Stop timer and Add time on every card, and the time that was spent. With an open project the timer starts at once, at its rate; without one the window asks what for. A shortcut that the board and the app both have, such as `s`, is the board's while one is on show; `/` is Search everywhere, and `f` filters the cards.
- **A card whose day has come stands on Today,** with Done. Five at most, then how many more: a board that was left alone is no reason to bury the invoices.

- **What was put away in Time counts here.** A project archived there is finished, a lead archived there is lost, and one that is brought back there is open again. (Built)
- **Somebody who asks to be removed is erased, not only deleted.** A deleted record keeps all it said for 90 days, so that it can be brought back. Erasing empties it first, also what had been deleted before, and takes the name out of the time spent. The app then says which copies it cannot reach. (Built)

**Left out of Time for now,** because nobody has missed it yet: splitting an entry in two (change its length, then "Same again today"), and asking whether to drop a timer that ran for less than a minute (Undo does it).

### Expenses

- An expense belongs to nothing: it stays when its project or client is deleted or erased, since the books need it. Without a project nobody can be billed for it.
- On a draft it can still be changed; the draft then says so and offers the new amount. A price changed on the draft itself is meant.
- Once it is on an invoice that was given out, it keeps its project and cannot be deleted. Its own details can be put right: they are for the books, and the invoice stays as it is.

### When two devices did something at once

| Case | What happens |
| --- | --- |
| Both accept the same quote | Each task gets its id from the line, so there is one of each. (Tested) |
| One accepts version 1, one goes on writing | Accepted stays with version 1; the rest is a draft of version 2 |
| Two extra quotes are accepted, one here, one there | The project has the price of one of them. The card "Extra work" says what the quotes come to and offers that sum |
| One accepts, one declines | The later one counts, and the activity shows both |
| The same time on two invoices | Drafts: the later one has it, the other shows a notice. Already sent: both show it, and which hours |
| The same draft was sent from both | Two versions, two messages. A notice: the client got it twice, which number counts? |
| The same number twice | Section 6 |
| One deletes a client, one invoices them | The version holds everything, so the invoice is whole. A notice offers to bring the client back |
| A Stripe payment noticed by both | Its id comes from Stripe, so there is one |
| A payment link made by both | The same invoice and amount give the same `Idempotency-Key`, so Stripe gives both the same link. Only when one device made it more than a day after the other, or for another amount, are there two. Then the file knows the later one, and the other stays open at Stripe until somebody pays it or switches it off there. |

## 10. Followed from end to end

Each story uses only screens, buttons and records that sections 2 to 9 describe.

1. **From a call to the money.** + New, Lead: "Smith Bakery" (created on the spot), "wants an online shop". *Write the spec* from the template, two deliverables. *Send*. She agrees: *Agreed*. *Make the quote*: both deliverables are items with their estimates, only prices are typed. *Send*. *Accepted*: project open, two tasks, 40 h, $4,800, deposit prepared. *Start the timer* on a task. *Make an invoice*: the rest of the price is ticked. *Send*. *Enter a payment*: paid. *Finish the project*. **Typed twice: nothing.**
2. **She wants it cheaper.** The quote goes on as version 2, version 1 stays readable. She takes version 2, and that is the one marked accepted.
3. **More work on the way.** A second quote in the same project. Accepted, it adds its tasks and price.
4. **An hour's help, no quote.** + New, Time: `1h`, client, project created on the spot. *Make an invoice*.
5. **A regular client, monthly.** The client's page: "Not billed: 14.5 h, 3 projects". One invoice for all.
6. **A wrong invoice.** *Correct*: a credit note and a new draft with the same lines, whose time is free to be billed again.
7. **On a train.** *Send*: "Waiting, goes out when you are connected". The chip stays in the bar until it has.
8. **Nobody answers.** Today shows the quote after seven days: *Remind*, with the text ready.
9. **From Time or Planfile.** *Bring in another file*: customers are under Clients, projects under Open, entries under Time.
10. **Somebody new opens the app.** Today shows three steps. What an invoice needs is asked for in the Send window at the latest.

## 11. Skeleton or app

**A piece goes into the skeleton when both are true:**

1. It names no record type and no app.
2. A second app that exists has a use for it, **or** no app can add it from outside, because it changes the engine or the frame.

Everything else stays in the app until a second one asks. That keeps the skeleton's rule, "add only what an app needs that exists". The form of each piece is settled here, and it is built together with the first screen that needs it.

Planfile does not stand on the skeleton yet, so it gets nothing of this until it does. That is why each piece that is there for a second app also has Time or Canvas as a user.

### Into the skeleton

| # | What | Who else uses it | First needed by | Size |
| --- | --- | --- | --- | --- |
| 1 | **Places with views:** side bar when wide, bottom bar on a phone. Apps with plain pages look as they do now | Time (four views), Planfile (its list of boards) | Clients | Medium |
| 2 | **Addresses, Back,** pages for single records | Time (project), Planfile (board, card), Canvas (sheet, bookmark) | Clients | Medium |
| 3 | **+ New and Search in the bar.** The app says what can be made and which fields are searched | Time (`/`), Planfile (cards), Canvas (what is on a sheet) | Clients | Medium |
| 4 | **List** with filters, groups, totals, empty state | Time (entries, report), Planfile (archive), Canvas (everything on the sheet) | Clients | Medium |
| 5 | **Record page** with head, next step, tabs | Time (project) | Clients | Small |
| 6 | **Picker.** Taken from Planfile's `labels.js`, not written anew | Planfile, Time (choosing a project) | Clients | Small |
| 7 | **Form window, smart field, state, notice, view buttons.** The app hands the smart field its reader | Time ("the understood value is shown before it is saved"), Planfile (due dates, estimates) | Clients | Medium |
| 8 | **`adds`: a part adds fields to a type of another part.** Today the app refuses to start if two parts declare one type | Every combined app: a board gets its project | Clients | Small |
| 9 | **CSV** out and in, taken from Time's report | Time | Report | Small |
| 10 | **Print:** a page or a list on paper, without the bars. There is none anywhere yet | Time (report), Canvas (sheets) | Paper | Small |
| 11 | **`final` and `lasting`:** a step Undo cannot cross for the records named, and types that restoring an older state leaves alone. **Built** (2026.12.14) | Only the engine can do it | Paper | Small, with much testing |
| 14 | **A page to print, drawn** from its texts and lines, as SVG and as a picture. **Built** (2026.12.16) | Elements are only made in the skeleton, so no app can add it | Paper | Small |
| 12 | **Services:** the one door to the network for apps, with forms under Connections and keys kept in the browser. **Built** (2026.12.23) | The storages in the skeleton do this already, for themselves only. Pages may not use the network, and that stays. The new folder is read by the same test as the pages | Sending | Medium |
| 13 | **Taking over a part of another app** unchanged, with checksums, as the skeleton itself is taken over. **Built** (2026.12.10) | Time and Freelancer | Time's screens | Medium |

### Shared between Time and Freelancer, but not skeleton

They know what a customer, project or hour is.

- The records `customer`, `project`, `task`, `time` and their rules.
- Reading and writing money, lengths and days (`time-words.js`). Planfile and Canvas have no use for them. If one does, they move.
- **Time's screens: timer, Week, Entries, Report, and the work on a project.** They are written once, in Time, know only Time's records, and both apps use them unchanged through number 13. (Built)

### Only in Freelancer

- The five steps and the next step; Today; clients, leads, activity.
- Papers: blocks, versions, numbers, accepting, what to bill, tax, payments.
- Emails and how one goes out once, the mail services, the texts of emails.
- **The PDF writer and page layout.** They are written without knowing a record, so they can move as soon as Canvas or Time wants a PDF. Today neither does: both print.

### The form of what is hard to change later

```js
// src/pages/index.js: 1 to 3, as built (skeleton 2026.12.6, docs/PARTS.md). A page without views stays valid.
export const SCREEN = {
  pages: [
    { id: 'projects', label: 'Projects', icon: 'folder', views: [
      { id: 'leads', label: 'Leads', count: (ctx) => 2, mount: mountLeads },
    ] },
  ],
  records: { project: { mount: mountProject, page: 'projects' } }, // #/project/<id>/<tab>
  make: [{ id: 'client', label: 'Client', run: (ctx, about) => {} }], // "+ New"; about: the record on show
  find: { customer: { fields: ['name'], line: (ctx, record) => '' } }, // Search
}
ctx.go('project/' + id + '/quote') // ctx.open(id) keeps working
ctx.back()

// 8. src/parts/crm.js
adds: { project: { state: oneOf(['lead', 'open', 'done', 'lost'], 'open') } }

// 11. Not a step of Undo, and what earlier steps did to these records can no longer be undone
store.tx('Send invoice', (t) => { … }, { final: [documentId, ...lineIds, ...timeIds] })
lasting: ['version', 'message', 'payment'] // in a part: restoring an older state neither removes nor changes these

// 12. src/services/smtp2go.js, a new folder that belongs to the app. It never calls fetch itself
export const SMTP2GO = { id: 'smtp2go', group: 'Email', name: 'SMTP2GO', hosts: ['api.smtp2go.com'], fields: […],
  check: (request) => {}, actions: { send: (request, message) => {} } }
const answer = await ctx.services.run('Email', 'send', message) // { ok } | { refused, why } | { unknown }
```

`request` allows the hosts named and nothing else, has a time limit, and keeps keys out of every error. `unknown` is what "possibly sent" comes from.

## 12. What is settled and what is not

*Reopened on 2026-12-28 for the interface only: section 15.*

**Expensive to change later, so settled before the first screen:** the five places, the kinds of screen, addresses, the project as the thread, one record for all papers, versions, and the forms in section 11.

**Cheap to change at any time:** words, colours, order of columns, what Today shows first, side bar width, shortcuts, texts, the order of the views, a new view.

**How it stays that way**

- A screen is one of the kinds in section 5. A test reads `src/pages` and refuses one that builds its own list, tabs or window.
- Each screen has its test from the first page on, at 320 px by touch and on a computer by keyboard, and somebody looks at the picture.
- The stories in section 10 become tests that run from end to end, each as soon as its last screen exists.

## 13. Tested, and still to be tested

| Question | Result on 2026-12-28 |
| --- | --- |
| Back and addresses in a file opened from disk | Works in Chromium, also after a reload. **Open:** Firefox, Safari, Android |
| Room at 320 px | Five labels fit, seven do not. 140 px free in the top bar. **Open:** "Projects" has 3 px to spare here, so the fonts of Android, iPhone and Windows have to be measured |
| Undo after an invoice was issued | The second Undo removed it, even when issuing itself was no step of Undo. Hence `final` |
| Restoring a snapshot from before an invoice was issued | Removed its version. Hence `lasting`. A counter kept its value |
| Ids of two letters | Work |
| The same quote accepted twice | One task, and a later change to it is kept |
| Fields and types Time does not know | Kept through reading, a change, writing and a merge |
| PDF written by hand | The same words in the same places as on the screen and in print, on Letter and A4; read back by `pdftotext`, drawn by Poppler. **Open:** Acrobat, Preview on a Mac, print from Firefox and Safari |
| Mail services from a page | Section 7; only whether they accept the request. **Open:** a real mail with an attachment from each, and a real sign-in to Gmail and Outlook |

**Other risks**

- Time lists leads among its projects, since it does not know `state`. It loses nothing.
- Anyone who gets the file can read every rate, note and invoice. What goes to others is an export (section 8), never the file itself, and the app says so after "Download a copy".
- **This is no accounting and no tax advice.** IRS Publication 583 (Rev. December 2024) was read on 2026-12-28, before the first invoice. What it means here:

| It says | So |
| --- | --- |
| Documents show the amounts and sources of what came in; invoices are among them | A payment has its day, amount and way, and belongs to an invoice that names the client |
| For an expense, the amount paid and that it was for the business; an account statement as proof shows payee, amount and date | An expense has payee, day, amount, what it was for, and where the receipt is. The receipt itself is kept by the person, in a folder the app sorts |
| With the cash method, income counts in the year it is received, expenses usually in the year they are paid | Totals of a year go by the day money moved. What was billed is shown beside it, under its own name |
| Records on a computer must be legible, identify the documents behind them, and have controls against unauthorized change or deletion | Versions and payments last, a correction is a credit note, and all of it can be exported to read without the app |
| Records are kept as long as they matter for tax: usually 3 years, 6 or 7 in some cases, without limit in others | Nothing about money is ever removed by itself. Erasing a client says that invoices are records somebody may have to keep |
| Nothing about the numbers of invoices, or sales tax | Numbers are as decided in section 6. The person enters the tax; the app knows no rates |

## 14. Answered on 2026-12-28

1. **Boards are in.** They are a view under Projects (section 3).
2. **"Finances",** not "Money".
3. **The mail service** is still to be chosen among those with a free tier that lasts (section 7).
4. **For others there are export formats,** not a second kind of workspace: PDF for papers, CSV for lists and hours, a whole project as a document, and the data as JSON.
5. **Three computers or more** use one workspace, so numbers say who gave them (section 6).

## 15. The interface of 2027

The first interface worked, and felt "like it's from when Trello was born": every page the same list, everything of the same weight, numbers only as text, blue and white. New colours alone would not have changed that. What follows was drawn as a working draft with made-up data and tried at 320, 390, 768, 1024 and 1440 px. The maintainer liked it.

### Decided

- **No blue-and-white look.** (Decided)
- **Dark is dark:** neutral black and grey, without a tint. Colour is for what can be pressed, for projects, for charts and for states. (Decided)
- **Everybody chooses the colours.** The maintainer's own are black and orange. (Decided)
- The feel follows the Faivra demo, the structure the Dreams ERP demo: areas in a labelled menu, a dashboard for each, tables that can be searched, filtered and sorted. (Decided) Nothing of their code, texts or pictures is used.

### Where everything stands

| Area | Views | Its first page shows |
| --- | --- | --- |
| **Home** | – | What waits, one thing at a time; the round; the day; money in and out |
| **Sales** | Leads · Quotes · Clients · Emails | Leads and quotes by how long nobody has spoken; where work comes from |
| **Work** | Projects · Boards | Projects with their budgets; finished and lost ones by a button above the same list |
| **Time** | Week · Entries · Report | The week |
| **Finance** | Overview · Invoices · Expenses · Year | What came in and went out; when money is due; where costs go |

- **The first page of Sales is called Leads,** and what the draft had as its overview stands on top of it: one place less, and "Overview" twice in one menu says nothing. Time is an area of its own, so that what is in the side bar and the five buttons of a phone are the same.
- **On a computer** every view stands in the side bar, below its area. **On a phone** the bar has five buttons: Home, Sales, Work, Time, Finance. The views of an area are a row of buttons above the page.
- **Old addresses go on working.** `#/projects/leads` leads to Sales, `#/today` to Home.
- **The top bar** has Search, whether the file is saved, Undo, Redo, Colours and New. **The running timer** has a bar of its own at the bottom, on a phone joined with the five buttons. "1 not sent" stands there too.
- What a phone shows first is what waits, then the picture of it.

### Sales, as it is built

- **Leads** (`src/pages/leads.js`, figures in `src/parts/sales-read.js`): figures; "Who is waiting to hear from you", a dot for each by days of silence, quiet from 7 days; "Where work comes from"; the table. A word is a note, a call, a paper that went out or an email that was sent. An expected amount is written "~$900", one of a quote without the sign. On a phone the list stands before the drawings.
- **Quotes** (`src/pages/paper-list.js`): in groups, those that wait longest first, until somebody sorts or picks a state. The heading "Answer" holds the days without one, or the day it came. After 7 days, or past the last day, a row offers "Plan a follow-up" unless one is planned.
- **The page where a paper is written:** names, details, headings and texts look as on the paper, and show themselves as fields when they are pointed at or held by the keyboard; prices and times always look like fields. The total stays at the bottom of the window and the preview beside it. What an hour comes to is said only when every item that counts has a price and a time, and never on the paper.

### Clients and emails, as they are built

**What a client is worth is worked out, never stored** (`src/parts/clients-read.js`). "Last contact" is a note, a call, a follow-up that is done, a paper that went out or an email that left; a plan is none. "They pay after" is the middle one of all invoices that are paid in full, so that one slow payer does not spoil it.

**"What happened" is put together from the records:** papers given out, answers and payments stand among notes and emails. What went out by email stands there once, as the email. Nothing is written into the file for it, so it is right for old files too, and an Undo takes it away again.

**Emails** shows what did not leave first, whatever way somebody came. On a phone the subject says what it is about, and the column "About" is left out.

### Finance, as it is built

**Two kinds of numbers are never added up in one:** money that moved (came in, spent, left: counted on the day it moved) and what was billed. Each figure says which it is.

- **Overview** (`src/pages/finance.js`, counted in `src/parts/money-read.js`): "When money should come" puts every open invoice into the week it is due, by what is still open of it. What is not billed yet stands beside it where it would be due if it were billed today. Late is a column of its own and speaks first; without anything late there is none. Another currency is named and is in no sum.
- **Invoices** (`src/pages/bill-list.js`): in groups, what is late first. What was never billed is in the same list, because it is the next invoice. A late one offers "Remind them"; for seven days after a reminder it offers "Enter payment".
- **Expenses** (`src/pages/spend.js`): an expense is on an invoice, can go on one, or is your own. A press on a kind, here or on the overview, searches for it.
- **Year** (`src/pages/year.js`): what the drawings show stands as numbers in the table below, by quarter, since taxes are often paid by quarter. The app adds up and gives no advice about tax.

### Looking ahead

**"Ahead"** is a view of Work (`src/pages/ahead.js`, counted in `src/parts/ahead-read.js`): how full the coming weeks are, and what money to expect. Both stand on one page, because they answer one question: can I take this on? "By month" on the overview of Finance leads there too. (Decided 2026-12-29.)

- **Two things are asked for, and only there where they matter:** how many hours a week somebody works for clients, and until when a project is to be finished. A project has "Begins" and "Finish by" beside its time budget; "Plan it" on the page asks for the same.
- **The hours that are left** are the budget less what was spent; without a budget, what the open tasks are estimated at, less what was spent on each. They are spread evenly over the working days until the day the project is to be finished. Without such a day they go on at the pace of the last four weeks, if there is one (as with the budget of a project). A retainer has its included hours in each of its stretches. What is past its day stands in this week.
- **What cannot be placed is not guessed.** It stands in the list below with "Plan it".
- **A week off, or a short one:** a press on a week says what is in it and takes other hours for it. Work that is spread moves out of a week without hours.
- **Money by month** stands on the day it should be there: the last day of the invoice, and as many days later as clients usually take. Three sums that are never added up in words: *billed* (invoices, by what is open of them); *not billed yet* (what could be billed today, drafts, invoices that repeat, the rest of a fixed price at the end of the project, planned hours at the end of their month); *if the leads come*. What is not billed is before tax.
- **A lead** counts only as "if it comes", in hours and in money, and only with a day to be finished by. No chance in per cent: nobody knows it.
- The list says for every number where it comes from: by project under "Work", by month under "Money".

### Tax time

**"Taxes"** is a view of Finance (`src/pages/taxes.js`): what to set aside, what to pay by when, and a file for the accountant. "For your tax return" on Year leads there. (Decided 2026-12-29.)

- **A tax system is one file.** `src/parts/tax.js` says what it has to answer: its questions, the lines of its form, what a year comes to, and its days. `tax-us.js` is the first, `share` the second: a share of what is left, for every other country. A year out of the records (`tax-read.js`) and the page know no country. The figures of a year are data, each with the official document it comes from; a year without figures uses the nearest and says so.
- **Nothing is worked out until somebody chose the system,** and the first question is only how they file. Everything else has a usual answer or can wait.
- **It is an estimate, and is called one.** What is left out is said: credits, most deductions, the rules of the states.
- **What counts:** money on the day it moved. The sales tax in a payment is no income: it is the share the tax has in the invoice. Half of what meals cost. Miles and an office at home are answers, not expenses.
- **The profit of the whole year** is what somebody says; else that of the year so far, made a whole year of, from at least sixty days; in the first sixty days that of last year, when there is one.
- **"Set aside now"** is the share the tax has in that year, of what is left so far, less what was paid.
- **Each day to pay** asks for the smaller of what the income until then says and a quarter each of last year's tax. What was paid counts from the first day on. A day that is near or has passed stands on Home.
- **Tax that was paid is no expense.** It has a record of its own.
- **The lines of Schedule C** are found by the kind of cost, and a press on one chooses another, or says that it is no cost of the business.
- **The file for the accountant** is one ZIP: tables, the invoices as PDF, the receipts out of the folder, and a page that says what is in it, and what is not.

### Projects, as they are built

`src/pages/projects.js`, counted in `src/parts/work-read.js`.

- **The state of a project is the stage Home draws** (`stagesOf`), so the two never say different things: under way, to bill, owed, late. A finished one says "Finished", and offers the invoice when not all of it is billed.
- **What asks for something stands first:** a step that is due, money that is late, work that wants an invoice; then by name.
- **"To bill" is what the step Invoices of the project says,** before tax. What is owed is never added to it.
- **Four time budgets** stand above the list, those nearest their end first; without a budget there is no such card. On a phone they stand below the list.
- The draft had leads and quotes in this list as well. They stay in Sales, as said above, and "Still to come" is therefore "To bill". "Finished" and "Lost" are buttons above the same list.

### Boards, as they are built

- **The list** (`src/pages/boards.js`): cards that are done of all, the time spent on them, what is overdue, with the mark of the project. A board without one has its own letters without a colour. The order is the one somebody gave them, until they sort.
- **From a project** its board is one press away: a button beside the next step, whatever step is open. It is no step of its own, because a project need not have a board.
- **On a board** the mark of the project stands beside the name. What Planfile's styles say differently (the choice of the view, the panels of the timeline) is put right in `src/css/app.css` under `.fl-board`; no file of the board is changed for it.

### Time, Settings and Search, as they are built

There was no draft for these: they are made of the pieces the other pages have. The files of Time are changed in Time.

- **Week** (`src/pages/time-week.js`): the table of projects and days stays the way to enter hours. Above it stand hours, billable and worth, with the weeks before. "Worth" is only of what has a price by the hour. On a phone the days come first and the figures last.
- **Entries** (`src/pages/time-lists.js`) stand below their days. Sorted, there are no days above them, and each says its own. "Worth" also says "not billable" and the number of the invoice.
- **Report:** `overTime()` of `src/parts/time-report.js` cuts what is looked at into pieces few enough to draw: days up to two weeks, weeks up to six, then months, quarters and years. The table has the same numbers. On a phone it stands before the drawing, and the drawing is not printed.
- **Settings** stays a window of the skeleton. Its pages were looked at in light, dark and at 320 px.
- **Search finds the pages of Settings** by the words of what can be set there (`words` of a tab). Whoever adds a setting adds its word.
- **A file nobody has used** begins with the first steps, and every page says what belongs there with the button that begins it.

### The project, as it is built

A **Record** (section 5), from the first call to the last payment (`src/pages/project.js`).

- **One panel on top:** the mark, the name, the facts, what to do next, and the steps. The page opens at Lead for a lead or a lost one, else at Work.
- **The steps are the tabs:** Lead, Spec, Quote, Work, Invoices. Each says in a word what became of it and is ticked off when it is over, never before. Work has a bar for the time used. When they do not fit beside each other they stand in two even rows; on a phone they are rows that open as pages.
- **Hours against the budget** (`src/pages/time-budget.js`, counted in `src/parts/time-budget.js`): a line that climbs towards the budget, and the day it is used up at the pace of the last four weeks. The pace is only said after a week with at least three days of work, and never more than a year ahead. Without a budget the page offers to set one, once there is time on the project.
- **A colour for each project:** it has one by itself; a press on the mark, or "Colour", chooses another. It is the same on every page, in every chart and on every mark.
- **Tasks** are ticked off where they stand, with a bar for the time used of what was estimated.
- **People** (`src/pages/people.js`): who is there at the client, the one of this project first, and how to reach them. They and "What happened" stand beside the page where there is room, else under Activity.
- What is seldom done, such as the report for somebody else or deleting it, stands in sight at the end of Lead and Work.

### New kinds of drawing

| Piece | What it is | Where it belongs |
| --- | --- | --- |
| **The round** | Every open project on a ring of five stages: Lead, Quote, Work, To bill, Owed, each with its amount. A line leads to the middle from what waits. Up to three marks in one stage, fewer where they would lie over one another: those that wait first, then "+4" | Freelancer, drawn with the skeleton's pieces |
| **The queue** | What waits, one card at a time, with the button that does it, "Later" and the others below. Enter on that button does it, once for each press. Undo takes it back | Skeleton: a list shown one by one |
| **The day** | Today as a line of hours. Drawing over a gap enters time; "Add time" does the same without drawing | Time |
| **Charts:** bars, columns by month, a line against a limit, dots by age | Every mark says its value by mouse, touch and keyboard. A chart has a table or list with the same numbers on its page | Skeleton |
| **Calendar and clock** | Behind a button in every field for a day, a time or time spent; none is without one. An estimate is typed. The button is not on the way of Tab: the arrow down opens it from the field. Typing ("fri", "9-10:30") stays the first way. What is chosen most has a button of its own: today, tomorrow, an hour ago | Skeleton; Time and Freelancer say what is chosen most |
| **Figure** | A number with what it means and, where it helps, its last six months | Skeleton |
| **Table** | Search, states as buttons with their counts, headings that sort. On a phone each row has two lines | Skeleton: the list of today, extended |
| **Mark** | Two letters on the colour of the project, the same everywhere | Skeleton; the colour is the project's |

A number that is drawn is worked out from the records, by the code that is there (`needsYou`, `moneyNeeds`, `cardsDue`, `unsentMails`). None is guessed. What is not known is left out.

### Colours

- **Two choices:** light, dark or like the device; and an accent: orange, olive, teal, blue, violet, rose, plain, or one's own. The button stands in the top bar, and the same choice in Settings. It counts for this browser, as the theme does now, and is not written into the file.
- **One's own colour gives only its hue.** How light it is comes from the app, so that text can be read: tried with yellow, blue and near-black, never less than 6.5 to 1.
- **Without a choice** it is orange, light or dark like the device.
- **What has a meaning keeps its colour:** projects, charts, and late, soon and paid. A state is also a word.
- **The font is Geist** (SIL Open Font License), one file of 30 KB for Latin, kept in the page. Other scripts use the font of the device. Papers keep their own fonts: layout 1 is not touched.
- **The boards follow by the same values.** Tried on the real board in light and dark: readable without a change to Planfile's code. Its windows, labels, menus and timeline were looked at on 2026-12-29, light, dark and on a phone: the values carry over, and the timeline got the app's panels. Its own board colours are left out here, as before.

### Movement

It shows where something went: a project moves to its next stage, a card leaves the queue, the mark of a project becomes the head of its page. Nothing waits for it, and with "reduce motion" there is none.

### How it is built

Each step leaves an app that works, and the tests of what the app does stay as they are.

1. **Skeleton:** colour values, accents, font, frame (side bar, top bar, bottom bar), figure, mark, charts, table, queue. Each with a test. An app that asks for nothing new keeps working.
2. **Time** takes it over, with the line of the day.
3. **Freelancer:** areas and addresses; Home; Sales and Finance; the project; then the rest, one by one.
4. The live file gets it when no screen of the old kind is left.
