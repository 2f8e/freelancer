// A small workspace of Freelancer, as operations of `apply`: a board, and time on a project and on a card of the board.
// The tests that hold for every app use it.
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
]

/** Callbacks under an "on…" key in src/pages that are parameters: each was read and is a function (tests/lib/source-audit.mjs). */
export const CALLBACKS = {}
