# Freelancer

The work of a freelancer in one HTML file that saves into itself: clients and leads, projects, specs, quotes and invoices, payments, boards and the time spent. It works offline, needs no server and no account, and shares its file format with [Planfile](https://github.com/2f8e/planfile) and Time.

**It is being built.** It keeps your clients, leads and projects, with notes and follow-ups, and Home says who is waiting for you. A spec becomes a quote and an accepted quote becomes the project, with its tasks and its budget; both go out by email, as PDF or on paper, and what somebody was given stays as it was. A timer runs in sight on every page, and your hours stand against the budget of each project, in a table by week, and in a report to print or to save as a spreadsheet. Emails go out through a mail service you connect, with the PDF attached, and once. Boards show the work of a project as cards, and the timer starts on a card. Your boards from Planfile and your hours from Time can be brought in. For somebody else there is a report on a project that holds only what you tick, each list as a spreadsheet, and all the data as JSON.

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

What it is to become, and in which order: [docs/app/SPEC.md](docs/app/SPEC.md). "Freelancer" is a working name.

```sh
node tools/build.mjs        # writes dist/freelancer.html
node tools/test.mjs         # builds, then runs the tests
```

MIT licence.
