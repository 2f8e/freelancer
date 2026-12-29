# Freelancer

The work of a freelancer in one HTML file that saves into itself: clients and leads, projects, specs, quotes and invoices, payments, boards and the time spent. It works offline, needs no server and no account, and shares its file format with [Planfile](https://github.com/2f8e/planfile) and [Time](https://github.com/2f8e/time).

![Home: projects under way, leads and money at a glance, and beside them what waits for you today](docs/app/screenshots/home.webp)

**[Download the latest version](https://github.com/2f8e/freelancer/releases/latest)**: one file, `freelancer.html`. Open it in Chrome or Edge.

![An open invoice with a link to pay it online, and beside it the paper the client has](docs/app/screenshots/invoice.webp)

**[More screenshots](docs/app/screenshots/README.md)**: leads, quotes, projects, boards, the week, expenses, taxes, the dark theme, a phone and more.

- **From the first call to the money.** Home says who is waiting for you. A spec becomes a quote, and an accepted quote becomes the project, with its tasks and its budget. A price list and templates save the typing.
- **Papers.** Specs, quotes and invoices go out by email, as PDF or on paper, and what somebody was given stays as it was. Emails go through a mail service or your own mailbox, and once.
- **Getting paid.** Invoices from your hours and prices, invoices that come again, and with Stripe a link to pay online. A bank statement says which were paid.
- **Time.** A timer in sight on every page, your hours against the budget of each project, a table by week, and a report to print or to save as a spreadsheet.
- **Boards** show the work of a project as cards. Yours from Planfile, and your hours from Time, can be brought in.
- **The books.** Expenses with their receipts in a folder of yours, the year, and what to set aside for taxes: worked out for the United States, with a share of your choice anywhere else.
- **Looking ahead.** How full the next weeks are, and what money should come in which month.
- **For somebody else** there is a report on a project that holds only what you tick, each list as a spreadsheet, and all the data as JSON.

## Get it

Download `freelancer.html` from the newest of the [releases](https://github.com/2f8e/freelancer/releases) and open it. In Chrome and Edge it saves into that file; in other browsers you save by downloading a copy.

**New versions:** Freelancer asks GitHub twice a day whether there is one, and says nothing about you or your work when it does. When there is one, a notice offers it. "Update" puts the new app into your file and leaves your work as it is. To look yourself, or to switch it off: Settings, "About and updates".

## From the command line

Time can be tracked from the command line as well:

```sh
node tools/planfile.mjs new work.html --name Work --from dist/freelancer.html
node tools/planfile.mjs projects work.html --add Website --customer Smith --rate 90
node tools/planfile.mjs start work.html Website --note "Start page"
node tools/planfile.mjs stop work.html
node tools/planfile.mjs report work.html
node tools/planfile.mjs bring-in work.html boards.html
```

What it is to become, and in which order: [docs/app/SPEC.md](docs/app/SPEC.md).

```sh
node tools/build.mjs        # writes dist/freelancer.html
node tools/test.mjs         # builds, then runs the tests
```

MIT licence.
