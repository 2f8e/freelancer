# Freelancer

The work of a freelancer in one HTML file that saves into itself: boards, the time spent, and later customers and invoices. It works offline, needs no server and no account, and shares its file format with [Planfile](https://github.com/2f8e/planfile) and Time.

**It is being built.** The page says how much is in the file and brings in others: your boards from Planfile, your hours from Time. Working on them there comes next. Time can be tracked from the command line:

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
