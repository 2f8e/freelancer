// Two workspaces become one (src/parts/bring-in.js), on files as the command line reads them.
import { at, tool } from '../lib.mjs'
import { suite } from '../../lib/assert.mjs'
import { buildHtml } from '../../../tools/build.mjs'
import { createClock } from '../../../src/core/clock.js'
import { extractDataText, extractParts, parseDataText, renderFile } from '../../../src/core/format.js'
import { mergeData } from '../../../src/core/merge.js'
import { canonRecord } from '../../../src/core/record.js'
import { createStore } from '../../../src/core/store.js'
import { unbilled } from '../../../src/parts/bill-read.js'
import { bringIn, isEmpty, planOf, readOther, recordsFor } from '../../../src/parts/bring-in.js'

const t = suite('bring-in')
const { html } = await buildHtml()
const [THEN, NOW] = [at('2027-01-15 09:00'), at('2027-02-01 12:00')]
const data = (text) => parseDataText(extractDataText(text))
const all = (text) => data(text).records.filter((rec) => rec.id !== 'ws')
const live = (text) => all(text).filter((rec) => !rec.deleted)
const get = (text, id) => data(text).records.find((rec) => rec.id === id)
const create = (type, id, fields) => ({ op: 'create', type, id, fields })
/** A file with these records, made at `when`, that holds `app`. */
function file(name, ops, { when = THEN, app = 'freelancer' } = {}) {
  const files = { app: html }
  const run = tool(files, when)
  for (const args of [['new', 'w', '--name', name, '--from', 'app'], ...(ops.length ? [['apply', 'w', '--ops', JSON.stringify(ops)]] : [])]) {
    const got = run(...args)
    if (got.code !== 0) throw new Error(got.err)
  }
  return renderFile({ ...extractParts(files.w), app, dataText: extractDataText(files.w) })
}
const said = (got) => got.out + got.err
/** Everything a record says and when it was said, without the mark that it lives. */
const facts = (rec) => {
  const { deleted, fu = {}, ...rest } = rec
  const { deleted: _, ...stamps } = fu
  return JSON.stringify({ ...rest, fu: stamps })
}

const BOARDS = [
  create('member', 'u_1', { name: 'Ann' }), create('board', 'b_1', { name: 'Relaunch' }), create('list', 'l_1', { board: 'b_1', name: 'To do' }),
  create('card', 'c_1', { list: 'l_1', title: 'Start page' }), create('card', 'c_2', { list: 'l_1', title: 'About' }),
  create('check', 'k_1', { card: 'c_1', text: 'Photo' }), create('comment', 'm_1', { card: 'c_1', body: 'Said in January', author: 'u_1' }),
]
const HOURS = [
  create('customer', 'r_1', { name: 'Smith' }), create('project', 'p_1', { name: 'Website', customer: 'r_1', rate: 9000 }), create('task', 'a_1', { project: 'p_1', name: 'Writing', billable: true }),
  create('time', 'h_1', { project: 'p_1', task: 'a_1', customerName: 'Smith', projectName: 'Website', day: '2027-01-14', minutes: 90, billable: true, rate: 9000 }),
  create('project', 'p_2', { name: 'Gone' }), create('time', 'h_2', { project: 'p_2', projectName: 'Gone', day: '2027-01-14', minutes: 30, billable: true }),
  { op: 'remove', id: 'p_2' },
]
const boards = file('Boards', BOARDS, { app: null })
const hours = file('Hours', HOURS, { app: 'time' })

// ---- both ways round, and nothing missing ----
for (const [name, into, from] of [['time into boards', boards, hours], ['boards into time', hours, boards]]) {
  const files = { w: into, other: from }
  const got = tool(files, NOW)('bring-in', 'w', 'other')
  t.eq([got.code, files.other === from], [0, true], name + ': done, and the other file is only read', said(got))
  t.eq(live(files.w).map(facts).sort(), live(into).concat(live(from)).map(facts).sort(), name + ': every record of both is there, with all it says and when it was said')
  t.eq([data(files.w).docId, get(files.w, 'ws').name, extractParts(files.w).app], [data(into).docId, get(into, 'ws').name, extractParts(into).app], name + ': the workspace, its name and its app stay')
  t.eq([tool(files, NOW)('validate', 'w').code, get(files.w, 'h_2').project], [0, 'p_2'], name + ': the file is valid, with time on a project that was deleted')
  const once = files.w
  t.ok(said(tool(files, NOW)('bring-in', 'w', 'other')).includes('here already') && files.w === once, name + ': a second time brings nothing twice, and writes nothing')
}

// ---- time that was billed already ----
{
  const later = create('time', 'h_9', { project: 'p_1', projectName: 'Website', day: '2027-02-02', minutes: 60, billable: true, rate: 9000 })
  const [asked, told] = [{ w: boards, other: hours }, { w: boards, other: hours }]
  t.ok(said(tool(asked, NOW)('bring-in', 'w', 'other')).includes('1:30 h of billable time in it can be billed now'), 'time that comes in is offered for an invoice, and it says so')
  t.eq(get(asked.w, 'p_1').settled, undefined, 'nothing is counted as billed by itself')
  t.eq(tool(told, NOW)('bring-in', 'w', 'other', '--billed').code, 0, 'it can be said that it was billed')
  tool(told, NOW + 86400000)('apply', 'w', '--ops', JSON.stringify([later]))
  const store = createStore({ data: data(told.w), clock: createClock({ now: () => NOW, client: 'bbbb' }), now: () => NOW, rand: Math.random })
  t.eq(unbilled(store).flatMap((work) => work.entries.map((one) => one.id)), ['h_9'], 'then only what is written down later is offered')
  const open = createStore({ data: data(asked.w), clock: createClock({ now: () => NOW, client: 'bbbb' }), now: () => NOW, rand: Math.random })
  t.eq(unbilled(open).flatMap((work) => work.entries.map((one) => one.id)), ['h_1'], 'and without saying it, all of it')
}

// ---- one step of undo ----
{
  const store = createStore({ data: data(boards), clock: createClock({ now: () => NOW, client: 'aaaa' }), now: () => NOW, rand: Math.random })
  const before = store.list('board').concat(store.list('card'), store.list('time')).map((rec) => rec.id)
  const act = () => {
    const plan = planOf(store, readOther(hours, NOW), NOW)
    const choice = { join: [], revive: plan.fresh.length === 0 }
    if (plan.fresh.length) store.applyData(mergeData(store.data(), parseDataText(recordsFor(plan, choice)), { force: true }).data, 'merge')
    bringIn(store, plan, choice)
  }
  act()
  t.eq([store.list('time').length, store.undoLabel], [2, 'Bring in Hours'], 'it is one step, with the name of the file')
  store.undo()
  t.eq([store.list('time').length, store.list('customer').length, store.list('board').concat(store.list('card'), store.list('time')).map((rec) => rec.id)], [0, 0, before], 'Undo takes all of it back, and nothing else')
  store.redo()
  t.eq(store.list('time').length, 2, 'Redo brings it again')
  store.undo()
  const plan = planOf(store, readOther(hours, NOW), NOW)
  t.eq([plan.fresh.length, plan.gone.length, isEmpty(plan, { revive: true }), !!plan.work], [0, 5, false, true], 'after Undo it can be brought in again: what was here and is deleted is known')
  act()
  t.eq(store.list('time').length, 2, 'and is')
}

// ---- numbers and places ----
{
  const more = file('More', [create('board', 'b_a', { name: 'First' }), create('board', 'b_b', { name: 'Second' }), create('list', 'l_a', { board: 'b_a', name: 'L' }), create('card', 'c_a', { list: 'l_a', title: 'A' }), create('card', 'c_b', { list: 'l_a', title: 'B' }), create('card', 'c_c', { list: 'l_a', title: 'C' })])
  const files = { w: boards, more }
  t.eq(tool(files, NOW)('bring-in', 'w', 'more').code, 0, 'boards into boards')
  t.eq(['c_1', 'c_2', 'c_a', 'c_b', 'c_c'].map((id) => get(files.w, id).num), [1, 2, 4, 5, 3], 'the numbers known here stay; one that is taken is given anew')
  tool(files, NOW)('apply', 'w', '--ops', JSON.stringify([create('card', 'c_n', { list: 'l_1', title: 'New' })]))
  t.eq(get(files.w, 'c_n').num, 6, 'and the next card has a number nobody has')
  t.eq(live(files.w).filter((rec) => rec.type === 'board').sort((a, b) => (a.pos < b.pos ? -1 : 1)).map((rec) => rec.name), ['Relaunch', 'First', 'Second'], 'their boards stand after ours, in their order')
}

// ---- the same customer in both ----
{
  const mine = file('Mine', [create('customer', 'r_m', { name: 'SMITH ' }), create('project', 'p_m', { name: 'Shop', customer: 'r_m' })])
  const files = { w: mine, hours }
  const asked = tool(files, NOW)('bring-in', 'w', 'hours')
  t.ok(asked.code === 1 && said(asked).includes('--same-customers') && files.w === mine, 'a customer that is in both is asked about, and nothing is written', said(asked))
  const two = { ...files }
  tool(files, NOW)('bring-in', 'w', 'hours', '--same-customers')
  t.eq([live(files.w).filter((rec) => rec.type === 'customer').map((rec) => rec.id), get(files.w, 'p_1').customer, get(files.w, 'h_1').customerName], [['r_m'], 'r_m', 'Smith'], 'the same: there is one, their project is his, and old time says what it said')
  tool(two, NOW)('bring-in', 'w', 'hours', '--separate-customers')
  t.eq([live(two.w).filter((rec) => rec.type === 'customer').length, get(two.w, 'p_1').customer], [2, 'r_1'], 'not the same: there are two')
}

// ---- what belongs to a client comes along ----
{
  const mine = file('Mine', [create('customer', 'r_m', { name: 'Smith', phone: '555 1' }), create('contact', 'o_m', { customer: 'r_m', name: 'Paul' })])
  const theirs = file('Theirs', [
    create('customer', 'r_t', { name: 'smith', phone: '555 2', email: 'office@smith.example', address: '1 Main St' }), create('contact', 'o_t', { customer: 'r_t', name: 'Anna' }),
    create('project', 'p_t', { name: 'Shop', customer: 'r_t', state: 'lead', contact: 'o_t', expected: 480000 }),
    create('activity', 'g_1', { customer: 'r_t', text: 'Pays late' }), create('activity', 'g_2', { project: 'p_t', kind: 'follow-up', text: 'Call', due: '2027-01-20' }),
  ])
  const files = { w: mine, theirs }
  const out = tool(files, NOW)('bring-in', 'w', 'theirs', '--same-customers')
  t.eq(out.code, 0, 'a file with leads, contacts and notes is brought in', said(out))
  t.ok(['1 contact', '1 project', '2 notes and follow-ups'].every((words) => said(out).includes(words)), 'and says how many of each', said(out))
  t.eq(['o_t', 'g_1', 'p_t'].map((id) => get(files.w, id).customer), ['r_m', 'r_m', 'r_m'], 'the contact, the note and the project belong to the client that was here')
  t.ok(get(files.w, 'o_t').pos > get(files.w, 'o_m').pos, 'their contact stands after ours')
  t.eq([get(files.w, 'p_t').contact, get(files.w, 'p_t').state, get(files.w, 'g_2').project], ['o_t', 'lead', 'p_t'], 'what belongs to the project is as it was')
  t.eq(['phone', 'email', 'address'].map((field) => get(files.w, 'r_m')[field]), ['555 1', 'office@smith.example', '1 Main St'], 'what was not known of the client is taken over, and what was known stays')
  t.eq(tool(files, NOW)('validate', 'w').code, 0, 'and the file is valid')
}

// ---- money ----
{
  const euro = file('Euro', [{ op: 'update', id: 'ws', fields: { currency: 'EUR' } }, create('project', 'p_e', { name: 'Paris', rate: 8000 })])
  const files = { w: hours, euro, boards }
  const got = tool(files, NOW)('bring-in', 'w', 'euro')
  t.ok(got.code === 1 && said(got).includes('EUR') && files.w === hours, 'amounts in another currency are refused, and nothing is written', said(got))
  tool(files, NOW)('bring-in', 'boards', 'euro')
  t.eq(get(files.boards, 'ws').currency, 'EUR', 'a workspace without amounts takes the currency over')
}

// ---- what is here stays, a deleted one stays deleted, a copy is merged ----
{
  const files = { w: boards, fork: boards, copy: boards, odd: 'no file of ours', hours }
  files.fork = files.fork.replace(data(boards).docId, 'w_another')
  tool(files, NOW)('apply', 'fork', '--ops', JSON.stringify([{ op: 'update', id: 'c_1', fields: { title: 'Changed there' } }, create('card', 'c_new', { list: 'l_1', title: 'Only there' })]))
  tool(files, NOW)('apply', 'w', '--ops', JSON.stringify([{ op: 'remove', id: 'c_2' }]))
  const got = tool(files, NOW)('bring-in', 'w', 'fork')
  t.eq([got.code, get(files.w, 'c_1').title, get(files.w, 'c_2').deleted, get(files.w, 'c_new').title], [0, 'Start page', true, 'Only there'], 'a copy that went its own way: what is here stays as it is, what was deleted stays deleted, the new comes')
  t.ok(said(got).includes('here already') && said(got).includes('--bring-back'), 'and it says so', said(got))
  tool(files, NOW)('bring-in', 'w', 'fork', '--bring-back')
  t.eq(get(files.w, 'c_2').deleted, undefined, '--bring-back brings that back too')
  const before = files.w
  t.ok(said(tool(files, NOW)('bring-in', 'w', 'copy')).includes('use merge') && said(tool(files, NOW)('bring-in', 'w', 'odd')).includes('E_NOT_PLANFILE') && files.w === before, 'a copy of the same workspace, or a file of something else, is refused')
}

// ---- types this app does not know, broken entries, and a rule that would delete ----
{
  const text = extractDataText(boards)
  const move = { id: 'e_1', type: 'move', c: get(boards, 'c_1').c, card: 'c_1', from: 'l_1', to: 'l_1' }
  const planfile = boards.replace(text, () => text.replace('"records":[', () => '"records":[\n' + JSON.stringify(move) + ',\n{"id":"c_bad","type":"card","title":7,"list":"l_1"},'))
  const old = file('Old', [...BOARDS, create('card', 'c_x', { list: 'l_1', title: 'Old', archived: true, archivedAt: '2026-01-01T00:00:00.000Z' })])
  const strict = file('Strict', [{ op: 'update', id: 'ws', fields: { settings: { archiveDays: 30 } } }])
  const files = { w: hours, planfile, strict, old }
  const got = tool(files, NOW)('bring-in', 'w', 'planfile')
  t.eq(facts(get(files.w, 'e_1')), facts(canonRecord(move)), 'a move of a card, which only Planfile knows, comes too')
  t.ok(said(got).includes('could not be read'), 'and what nobody can read is said to stay behind', said(got))
  t.ok(said(tool(files, NOW)('bring-in', 'strict', 'old')).includes('will be deleted'), 'cards that the archive here would delete are told of')
}
{
  const store = createStore({ data: { ...data(html) }, clock: createClock({ now: () => NOW, client: 'aaaa' }), now: () => NOW, rand: Math.random })
  t.eq(planOf(store, readOther(hours, NOW), NOW).takesName, 'Hours', 'an empty workspace without a name takes that of the first file')
}
t.done()
