// A small workspace of Freelancer, as operations of `apply`: a board, and time on a project and on a card of the board.
// The tests that hold for every app use it.
/** What stands on the quote that was given out, as copyOf() of src/parts/paper-copy.js made it. */
const COPY = JSON.parse('{"size":"letter","currency":"USD","billing":"fixed","day":"2027-01-04","until":"2027-02-03","taxRate":null,"items":[{"id":"q_4","text":"Everything","detail":"","minutes":null,"quantity":null,"unit":null,"price":1234550,"optional":false,"sum":1234550}],"totals":{"net":1234550,"tax":0,"total":1234550,"minutes":0,"optional":0},"to":{"name":"Smith","contact":"","email":""},"paper":{"title":"Quote","mark":null,"from":{"name":"Sample","lines":[]},"to":{"label":"For","name":"Smith","lines":[]},"facts":[["Date","Jan 4, 2027"],["Valid until","Feb 3, 2027"]],"subject":"Shop with a long name for a small phone","columns":["Amount"],"blocks":[{"kind":"item","text":"Everything","detail":"","cells":["$12,345.50"]},{"kind":"totals","rows":[{"label":"Total","value":"$12,345.50","strong":true}]},{"kind":"sign","labels":["Accepted by","Date"]}],"foot":"Sample · Quote · Shop with a long name for a small phone"}}')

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
]

/** Callbacks under an "on…" key in src/pages that are parameters: each was read and is a function (tests/lib/source-audit.mjs). */
export const CALLBACKS = {}
