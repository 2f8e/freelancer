// A small workspace of Freelancer, as operations of `apply`: a board, and time on a project and on a card of the board.
// The tests that hold for every app use it.
/** What stands on the quote that was given out, as copyOf() of src/parts/paper-copy.js made it. */
const COPY = JSON.parse('{"size":"letter","currency":"USD","billing":"fixed","day":"2027-01-04","until":"2027-02-03","taxRate":null,"items":[{"id":"q_4","text":"Everything","detail":"","minutes":null,"quantity":null,"unit":null,"price":1234550,"optional":false,"sum":1234550}],"totals":{"net":1234550,"tax":0,"total":1234550,"minutes":0,"optional":0},"to":{"name":"Smith","contact":"","email":""},"paper":{"title":"Quote","mark":null,"from":{"name":"Sample","lines":[]},"to":{"label":"For","name":"Smith","lines":[]},"facts":[["Date","Jan 4, 2027"],["Valid until","Feb 3, 2027"]],"subject":"Shop with a long name for a small phone","columns":["Amount"],"blocks":[{"kind":"item","text":"Everything","detail":"","cells":["$12,345.50"]},{"kind":"totals","rows":[{"label":"Total","value":"$12,345.50","strong":true}]},{"kind":"sign","labels":["Accepted by","Date"]}],"foot":"Sample · Quote · Shop with a long name for a small phone"}}')
/** The same of an invoice. */
const BILL = JSON.parse('{"serial":"2027-A001","due":"2027-01-30","client":"r_1","paid":0,"replaces":null,"corrects":null,"howToPay":"Bank transfer to 12 34","size":"letter","currency":"USD","billing":"fixed","day":"2027-01-16","until":null,"taxRate":null,"items":[{"id":"q_5","text":"Website","detail":"Jan 15, 2027","minutes":90,"quantity":null,"unit":null,"price":9000,"optional":false,"sum":13500,"project":"p_1","bills":"time","times":{"h_1":5400}}],"totals":{"net":13500,"tax":0,"total":13500,"minutes":90,"optional":0},"to":{"name":"Smith","contact":"","email":""},"paper":{"title":"Invoice","mark":null,"from":{"name":"Sample","lines":[]},"to":{"label":"Bill to","name":"Smith","lines":[]},"facts":[["Number","2027-A001"],["Date","Jan 16, 2027"],["Due","Jan 30, 2027"]],"subject":"Website","columns":["Hours","Rate","Amount"],"blocks":[{"kind":"item","text":"Website","detail":"Jan 15, 2027","cells":["1:30 h","$90.00","$135.00"]},{"kind":"totals","rows":[{"label":"Total","value":"$135.00","strong":true}]},{"kind":"heading","text":"How to pay"},{"kind":"text","text":"Bank transfer to 12 34"}],"foot":"Sample · Invoice 2027-A001 · Website"}}')

export const SAMPLE = [
  { op: 'create', type: 'board', id: 'b_1', fields: { name: 'Relaunch' } },
  { op: 'create', type: 'list', id: 'l_1', fields: { board: 'b_1', name: 'To do' } },
  { op: 'create', type: 'card', id: 'c_1', fields: { list: 'l_1', title: 'Start page' } },
  { op: 'create', type: 'card', id: 'c_2', fields: { list: 'l_1', title: 'About page' } },
  { op: 'create', type: 'check', id: 'k_1', fields: { card: 'c_1', text: 'Find a photo' } },
  { op: 'create', type: 'customer', id: 'r_1', fields: { name: 'Smith' } },
  { op: 'create', type: 'project', id: 'p_1', fields: { name: 'Website', customer: 'r_1', rate: 9000 } },
  { op: 'create', type: 'task', id: 'a_1', fields: { project: 'p_1', name: 'Writing', billable: true } },
  { op: 'create', type: 'time', id: 'h_1', fields: { project: 'p_1', task: 'a_1', projectName: 'Website', taskName: 'Writing', day: '2027-01-15', minutes: 90, billable: true, rate: 9000 } },
  { op: 'create', type: 'time', id: 'h_2', fields: { project: 'p_1', projectName: 'Website', card: 'c_1', cardTitle: 'Start page', day: '2027-01-15', start: '2027-01-15T14:00:00.000Z', end: '2027-01-15T15:30:00.000Z', billable: true, rate: 9000 } },
  { op: 'create', type: 'document', id: 'd_1', fields: { kind: 'quote', project: 'p_1', title: 'Website for the summer' } },
  { op: 'create', type: 'line', id: 'q_1', fields: { document: 'd_1', role: 'heading', text: 'Pages' } },
  { op: 'create', type: 'line', id: 'q_2', fields: { document: 'd_1', role: 'item', text: 'Start page', price: 120000, minutes: 480 } },
  { op: 'create', type: 'line', id: 'q_3', fields: { document: 'd_1', role: 'text', text: 'Half when we begin, and the rest when it is all done and you have looked at it and like it.' } },
  { op: 'create', type: 'project', id: 'p_2', fields: { name: 'Shop', customer: 'r_1', state: 'lead' } },
  { op: 'create', type: 'document', id: 'd_2', fields: { kind: 'quote', project: 'p_2', title: 'Shop with a long name for a small phone' } },
  { op: 'create', type: 'line', id: 'q_4', fields: { document: 'd_2', role: 'item', text: 'Everything', price: 1234550 } },
  { op: 'create', type: 'version', id: 'vs_1', fields: { document: 'd_2', kind: 'quote', number: 1, at: '2027-01-04T15:00:00.000Z', title: 'Shop with a long name for a small phone', customer: 'r_1', project: 'p_2', layout: 1, copy: COPY } },
  { op: 'create', type: 'document', id: 'd_3', fields: { kind: 'invoice', customer: 'r_1', title: 'Website', day: '2027-01-16' } },
  { op: 'create', type: 'line', id: 'q_5', fields: { document: 'd_3', role: 'item', project: 'p_1', bills: 'time', text: 'Website', detail: 'Jan 15, 2027', price: 9000, minutes: 90, times: { h_1: 5400 } } },
  { op: 'create', type: 'series', id: 'sr_1', fields: { letter: 'A', last: 1, name: 'Laptop' } },
  { op: 'create', type: 'version', id: 'vs_2', fields: { document: 'd_3', kind: 'invoice', number: 1, serial: '2027-A001', at: '2027-01-16T15:00:00.000Z', title: 'Website', customer: 'r_1', layout: 1, copy: BILL } },
  { op: 'create', type: 'payment', id: 'y_1', fields: { document: 'd_3', day: '2027-01-20', amount: 3500, way: 'Check', note: 'No. 114' } },
  { op: 'create', type: 'expense', id: 'ex_1', fields: { day: '2027-01-12', amount: 8450, payee: 'Railway with a long name for a small phone', text: 'Train to the bakery', category: 'Travel', way: 'Card', receipt: 'Folder 2027', project: 'p_1', projectName: 'Website', billable: true } },
  { op: 'create', type: 'message', id: 'ms_1', fields: { kind: 'paper', version: 'vs_1', document: 'd_2', customer: 'r_1', project: 'p_2', toName: 'Smith', to: 'smith-with-a-long-name@bakery.example', subject: 'Quote: Shop with a long name for a small phone', text: 'Hi,\n\nattached is the quote.', state: 'sent', device: 'one', deviceName: 'Laptop', at: '2027-01-04T15:00:00.000Z', attempt: 1, doneAt: '2027-01-04T15:00:12.000Z', service: 'SMTP2GO' } },
]

/** Callbacks under an "on…" key in src/pages that are parameters: each was read and is a function (tests/lib/source-audit.mjs). These are of the board, and stand in Planfile's list as well. */
export const CALLBACKS = { 'archive.js': ['close'], 'labels.js': ['onBack'] }
