// Who this app is (docs/PARTS.md).

export const APP = Object.freeze({
  name: 'Freelancer', // in the page, in messages, and as the title of a workspace without a name
  // Freelancer belongs to Planfile's family, as Time does: the same file format, so each opens, merges and syncs the
  // files of the others. Never change this: the app would refuse its own files.
  family: 'planfile',
  app: 'freelancer', // an update only ever puts Freelancer in place of Freelancer
  file: 'freelancer', // the name of a new file, and of the file in a release, without .html
  repo: '2f8e/freelancer', // where its releases are (AGENTS.md, "A release")
  place: 'page', // "does not show on a page"
  holder: 'list, board or project', // "has lost the list, board or project it belongs to"
  // Said after "Download a copy", which holds everything.
  copyNote: 'For somebody else, use \u22ef, \u201cExport\u2026\u201d: it holds only what you choose.',
  // The note at the top of every file, for whoever opens it as text (src/core/guide.js puts it together).
  guide: Object.freeze({
    about: 'clients, projects, boards, money and time in one HTML file',
    examples: `
  {"id":"b_site","type":"board","name":"Website"}
  {"id":"l_todo","type":"list","board":"b_site","name":"To do"}
  {"id":"c_about","type":"card","list":"l_todo","title":"About page","desc":"Markdown","due":"2027-01-15","done":false}
  {"id":"r_smith","type":"customer","name":"Smith","email":"anna@smith.example"}
  {"id":"o_anna","type":"contact","customer":"r_smith","name":"Anna"}
  {"id":"p_site","type":"project","name":"Website","customer":"r_smith","rate":9000}
  {"id":"p_shop","type":"project","name":"Shop","customer":"r_smith","state":"lead","expected":480000}
  {"id":"g_1","type":"activity","project":"p_shop","kind":"follow-up","text":"Call","due":"2027-01-18"}
  {"id":"a_text","type":"task","project":"p_site","name":"Writing","billable":true}
  {"id":"h_1","type":"time","project":"p_site","projectName":"Website","day":"2027-01-15","minutes":90,"billable":true}
  {"id":"h_2","type":"time","day":"2027-01-15","start":"2027-01-15T14:00:00.000Z","end":"2027-01-15T15:30:00.000Z"}
  {"id":"d_1","type":"document","kind":"quote","project":"p_shop","title":"Shop"}
  {"id":"q_1","type":"line","document":"d_1","role":"item","text":"Design","price":120000}
  A time has minutes, or a start and an end in UTC, never both. Without an end it is running.
  The state of a project is lead, open, done or lost; done and lost ones also have "archived":true.
  The kind of an activity is note, call, meeting or follow-up.
  rate is in cents per hour, budget in minutes, day is where the person was. A time is worth something only with
  billable and a rate of its own.
  A project has a rate, or "billing":"fixed" and a price in cents.`,
    others: 'member, label, sprint, check, comment, link, view, move,\n  payment, series, expense, receipt (a file beside this one),\n  repeat (an invoice that comes again),\n  saved (an item or text to use again), template (of a paper), message (an email).\n  A version is a copy of a paper that was given to somebody: never change one.\n  Planfile and Time share this format',
    tool: `
THE SAFE WAY TO CHANGE IT is the command-line tool, in the source of this app:
  node tools/planfile.mjs report FILE --from 2027-01-01
  node tools/planfile.mjs log FILE Website 1:30 --task Writing --day yesterday
  node tools/planfile.mjs help                        everything it can do
`,
    leaveOut: `Leave out c, fu, pos and num: Freelancer fills in the first three; a card added like this has no number.`,
    change: `Change a value, or clear it with null, or delete a record with "deleted":true (then do the same to each
    record it contains: lists of a board, cards of a list, tasks of a project, lines of a paper; the time spent
    stays). A new rate of a project does not change the time that was entered before.`,
    field: 'note',
    alone: 'c, pos, num, cardSeq, the ids,',
    more: '',
  }),
})
