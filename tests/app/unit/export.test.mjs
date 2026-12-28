// What goes to somebody else holds what was chosen and nothing more (src/parts/lists-csv.js, project-report.js,
// data-json.js). Every field of every record has a word of its own here; what comes out is searched for those words.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { TYPES } from '../../../src/core/registry.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addInvoice, addPayment, correctInvoice, issue } from '../../../src/parts/bill-actions.js'
import { bookOf, workOn } from '../../../src/parts/bill-read.js'
import { projectsIn } from '../../../src/parts/crm-read.js'
import { DATA_FORMAT, dataJson } from '../../../src/parts/data-json.js'
import { cardsCsv, clientsCsv, expensesCsv, invoicesCsv, projectsCsv, quotesCsv } from '../../../src/parts/lists-csv.js'
import { layOut } from '../../../src/parts/paper-layout.js'
import { partsOf, reportOf, reportText, USUAL } from '../../../src/parts/project-report.js'

const t = suite('export')
const T0 = Date.UTC(2027, 0, 20, 15)
const TODAY = '2027-01-20'
let seed = 7
function world() {
  let ms = T0
  const now = () => (ms += 2000)
  return createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'aaaa' }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
}
/** A CSV file as a spreadsheet reads it: rows of cells. */
function parse(csv) {
  const rows = [['']]
  let quoted = false
  const s = csv.replace(/^\ufeff/, '')
  for (let i = 0; i < s.length; i++) {
    const row = rows[rows.length - 1]
    if (quoted && s[i] === '"' && s[i + 1] === '"') row[row.length - 1] += s[++i]
    else if (s[i] === '"') quoted = !quoted
    else if (!quoted && s[i] === ',') row.push('')
    else if (!quoted && s.startsWith('\r\n', i)) {
      rows.push([''])
      i++
    } else row[row.length - 1] += s[i]
  }
  rows.pop()
  return rows
}
/** The rows of a CSV file as objects, by the names of its columns. */
const table = ({ csv }) => {
  const [names, ...rows] = parse(csv)
  return rows.map((row) => Object.fromEntries(names.map((name, i) => [name, row[i]])))
}
const markers = (text) => Array.from(new Set(text.match(/\bzz\w+/g) || [])).sort()

/** A workspace in which every text is a word that begins with "zz" and says where it stands. */
function marked() {
  const store = world()
  const is = {}
  store.tx('All', (x) => {
    x.update('ws', { name: 'zzworkspace', business: 'zzbusiness', address: 'zzmyaddress', email: 'zzmymail', phone: 'zzmyphone', website: 'zzmysite', taxNumber: 'zztaxnumber', howToPay: 'zzhowtopay', quoteTerms: 'zzterms' })
    is.client = x.create('customer', { name: 'zzclient', address: 'zzaddress', email: 'zzemail', phone: 'zzphone', website: 'zzwebsite', notes: 'zzclientnotes', source: 'zzclientsource', rate: 12300 })
    is.contact = x.create('contact', { customer: is.client, name: 'zzcontact', role: 'zzrole', email: 'zzcontactmail', phone: 'zzcontactphone' })
    is.project = x.create('project', { name: 'zzproject', customer: is.client, contact: is.contact, rate: 9000, asked: 'zzasked', source: 'zzsource', lost: 'zzlost', expected: 777700, budget: 600 })
    is.task = x.create('task', { project: is.project, name: 'zztask' })
    x.create('task', { project: is.project, name: 'zzarchivedtask', archived: true })
    x.create('activity', { project: is.project, kind: 'call', text: 'zzcall', at: '2027-01-10T12:00:00.000Z' })
    x.create('activity', { project: is.project, kind: 'follow-up', text: 'zzfollowup', due: '2027-01-30' })
    x.create('activity', { customer: is.client, kind: 'note', text: 'zzclientnote' })
    const time = (fields) => x.create('time', { project: is.project, projectName: 'zzoldname', billable: true, rate: 9000, minutes: 60, day: '2027-01-12', ...fields })
    time({ task: is.task, note: 'zzentry' })
    time({ note: 'zzlate', minutes: 90, day: '2027-01-15' })
    time({ note: 'zzunbilled', billable: false, minutes: 40 })
    x.create('expense', { project: is.project, billable: true, day: '2027-01-11', amount: 5000, payee: 'zzpayee', text: 'zzexpense', category: 'zzcategory', way: 'zzway', receipt: 'zzreceipt' })
    x.create('expense', { project: is.project, billable: false, day: '2027-01-11', amount: 6600, payee: 'zzownpayee', text: 'zzownexpense' })
    is.board = x.create('board', { name: 'zzboard', desc: 'zzboarddesc', project: is.project })
    const list = x.create('list', { board: is.board, name: 'zzlist' })
    const away = x.create('list', { board: is.board, name: 'zzoldlist', archived: true })
    const member = x.create('member', { name: 'zzmember' })
    const label = x.create('label', { name: 'zzlabel' })
    is.card = x.create('card', { list, title: 'zzcard', desc: 'zzdesc', due: '2027-01-25', labels: [label], assignees: [member], estimate: 3 })
    x.create('check', { card: is.card, text: 'zzcheck', done: true })
    x.create('comment', { card: is.card, body: 'zzcomment', author: member })
    x.create('card', { list, title: 'zzarchivedcard', archived: true })
    x.create('card', { list, title: 'zztemplate', template: true })
    x.create('card', { list: away, title: 'zzcardofoldlist' })
    // somebody else's, and what was deleted
    is.other = x.create('customer', { name: 'zzotherclient', notes: 'zzothernotes' })
    is.theirs = x.create('project', { name: 'zzotherproject', customer: is.other, asked: 'zzotherasked' })
    x.create('task', { project: is.theirs, name: 'zzothertask' })
    x.create('time', { project: is.theirs, projectName: 'zzotherproject', billable: true, rate: 9000, minutes: 60, day: '2027-01-12', note: 'zzotherentry' })
    x.create('activity', { project: is.theirs, kind: 'note', text: 'zzothernote' })
    x.create('expense', { project: is.theirs, billable: true, day: '2027-01-11', amount: 100, payee: 'zzotherpayee' })
    is.gone = x.create('customer', { name: 'zzdeletedclient' })
    is.goneTime = x.create('time', { project: is.project, note: 'zzdeletedentry', billable: true, minutes: 60, day: '2027-01-12' })
  })
  store.tx('Delete', (x) => {
    x.remove(is.gone)
    x.remove(is.goneTime)
  })
  return { store, ...is }
}
const HOW = { today: TODAY, now: T0 + 1e6 }
const report = (store, id, chosen) => reportOf(store, id, chosen, HOW)
/** Everything a report says: in its text, and in what is laid out for the PDF, the print and the preview. */
const says = (made) => markers(reportText(made) + ' ' + layOut(made.paper, made.size).pages.flatMap((page) => page.ops).map((op) => op.text || '').join(' ') + ' ' + JSON.stringify(made))
const ALWAYS = ['zzbusiness', 'zzclient', 'zzcontact', 'zzmymail', 'zzmyphone', 'zzmysite', 'zzproject']

// ---- a project as a document ----
{
  const { store, project } = marked()
  const nothing = { cards: false, time: 'none' }
  t.eq(says(report(store, project, nothing)), ALWAYS, 'with nothing chosen it says who, for whom and about what')
  t.eq(report(store, project, nothing).paper.blocks, [], 'and has nothing in it')
  t.eq(says(report(store, project, {})), [...ALWAYS, 'zzcard', 'zzlist', 'zztask'].sort(), 'as it opens: cards, and the time by task')
  t.ok(!/\$|9000|90\.00/.test(reportText(report(store, project, {}))), 'and no amount anywhere')
  for (const [chosen, more] of [
    [{ asked: true }, ['zzasked']],
    [{ tasks: true }, ['zztask']],
    [{ cards: true }, ['zzcard', 'zzlist']],
    [{ time: 'task' }, ['zztask']],
    [{ time: 'entry' }, ['zzentry', 'zzlate', 'zztask']],
    [{ time: 'entry', unbillable: true }, ['zzentry', 'zzlate', 'zztask', 'zzunbilled']],
    [{ unbillable: true }, []],
    [{ amounts: true }, []],
    [{ expenses: true }, ['zzexpense', 'zzpayee']],
    [{ notes: true }, ['zzcall']],
  ]) t.eq(says(report(store, project, { ...nothing, ...chosen })), [...ALWAYS, ...more].sort(), 'chosen ' + JSON.stringify(chosen) + ': that and nothing else')
  const every = report(store, project, { asked: true, tasks: true, time: 'entry', unbillable: true, amounts: true, expenses: true, invoices: true, notes: true })
  const never = ['zzaddress', 'zzarchivedcard', 'zzarchivedtask', 'zzcheck', 'zzclientnote', 'zzclientnotes', 'zzcomment', 'zzdeletedentry', 'zzdesc', 'zzfollowup', 'zzlost', 'zzoldname', 'zzotherclient', 'zzotherentry', 'zzothernote', 'zzotherpayee', 'zzotherproject', 'zzownexpense', 'zzreceipt', 'zzsource', 'zztaxnumber', 'zztemplate', 'zzunknown', 'zzway']
  t.eq(says(every).filter((word) => never.includes(word)), [], 'with everything ticked: nothing of another client, nothing deleted, nothing that is not offered')
  t.eq(partsOf(store, project, {}, HOW.now), { asked: true, tasks: 1, cards: 1, entries: 3, unbillable: 2400, expenses: 1, invoices: 0, notes: 1 }, 'what is offered is what is there')
}

// ---- its sums and its days ----
{
  const { store, project } = marked()
  const rows = (made, kind = 'totals') => made.paper.blocks.filter((block) => block.kind === kind).flatMap((block) => block.rows || [block]).map((row) => (row.rows ? row : [row.label || row.text, row.value || row.cells]))
  t.eq(rows(report(store, project, { amounts: true })), [['Total hours', '2:30 h'], ['Total', '$225.00']], 'the hours that are billed, and what they are worth')
  t.eq(rows(report(store, project, { amounts: true, unbillable: true }), 'item'), [['zztask', ['1 h', '$90.00']], ['Other work', ['2:10 h', '$135.00']]], 'time that is not billed adds hours and no amount')
  t.eq(report(store, project, {}).paper.columns, ['Hours'], 'there is no column for what nobody asked for')
  t.eq(report(store, project, { expenses: true, time: 'none' }).paper.columns, ['Amount'], 'nor one for hours without hours')
  t.eq(report(store, project, { expenses: true }).paper.blocks.filter((block) => block.kind === 'item').map((block) => [block.text, block.names || null]), [['zztask', ['Hours', '']], ['Other work', ['Hours', '']], ['zzexpense', ['', 'Amount']]], 'nor does a table name a column that only another one has')
  const some = report(store, project, { first: '2027-01-15', last: '2027-01-31', time: 'entry', expenses: true, notes: true })
  t.eq([says(some).filter((word) => ['zzentry', 'zzlate', 'zzexpense', 'zzcall'].includes(word)), some.paper.facts], [['zzlate'], [['Date', 'Jan 20, 2027'], ['Days', 'Jan 15, 2027 to Jan 31, 2027']]], 'days leave out what is outside of them, and the paper says which')
  t.eq(report(store, project, { amounts: true }).paper.facts[1], ['Rate', '$90.00 an hour'], 'the rate stands on it only with the amounts')
  store.tx('Fixed', (x) => x.update(project, { billing: 'fixed', price: 480000 }))
  t.eq(report(store, project, { amounts: true }).paper.facts[1], ['Fixed price', '$4,800.00'], 'or the price')
  store.tx('Run', (x) => x.create('time', { project, billable: true, start: '2027-01-20T14:00:00.000Z', note: 'zzrunning' }))
  t.ok(!says(report(store, project, { time: 'entry' })).includes('zzrunning'), 'a timer that still runs is not in it')
  t.eq(Object.keys(USUAL).filter((key) => USUAL[key] === true), ['cards'], 'nobody gets prices, notes or expenses without a tick')
}

/** An invoice for all that is open on these projects → its version. */
function billed(store, client, projects, day = TODAY) {
  const all = (work) => ({ work, price: work.price ? work.price.left : 0, times: work.entries.map((one) => one.id), expenses: work.expenses.map((one) => one.id) })
  const doc = addInvoice(store, { client: { id: client }, picks: projects.map((id) => all(workOn(store, id))), project: projects[0] })
  return { doc, version: issue(store, doc, { today: day, now: T0 }).version }
}

// ---- lists as spreadsheets ----
{
  const { store, client, project, theirs, board } = marked()
  const [first] = table(clientsCsv(store, [store.get(client)]))
  t.eq([first.client, first.contact, first.role, first.contact_email, first.client_phone, first.address], ['zzclient', 'zzcontact', 'zzrole', 'zzcontactmail', 'zzphone', 'zzaddress'], 'a client with whom to write to')
  t.eq(markers(clientsCsv(store, [store.get(client)]).csv), ['zzaddress', 'zzclient', 'zzcontact', 'zzcontactmail', 'zzcontactphone', 'zzemail', 'zzphone', 'zzrole', 'zzwebsite'], 'and no note, no rate, and nobody else')
  store.tx('Another', (x) => x.create('contact', { customer: client, name: 'zzsecond' }))
  const both = clientsCsv(store, store.list('customer'))
  t.eq([table(both).map((row) => row.contact), both.rows], [['zzcontact', 'zzsecond', ''], 2], 'a row for each contact; what is counted are clients')
  const work = table(projectsCsv(store, [store.get(project)]))[0]
  t.eq([work.project, work.client, work.state, work.rate, work.price, work.budget_hours, work.hours], ['zzproject', 'zzclient', 'open', '90.00', '', '10.00', '3.17'], 'a project in plain numbers')
  t.eq(markers(projectsCsv(store, projectsIn(store, 'open')).csv).filter((word) => /asked|lost|note/.test(word)), [], 'without what was asked for and why it was lost')
  const [own] = table(expensesCsv(store, store.list('expense', { where: { payee: 'zzpayee' } })))
  t.eq([own.date, own.payee, own.amount, own.currency, own.project, own.client, own.billable, own.billed_on], ['2027-01-11', 'zzpayee', '50.00', 'USD', 'zzproject', 'zzclient', 'yes', ''], 'an expense')
  const cards = table(cardsCsv(store, [store.get(board)]))
  t.eq(cards.map((row) => [row.list, row.card, row.due, row.labels, row.people, row.estimate, row.checks_done, row.checks]), [['zzlist', 'zzcard', '2027-01-25', 'zzlabel', 'zzmember', '3', '1', '1']], 'the cards of a board, without those that were put away')
  t.eq(markers(cardsCsv(store, [store.get(board)]).csv).filter((word) => /desc|comment|check/.test(word)), [], 'and without what was written on them')
  t.eq(table(projectsCsv(store, [store.get(theirs)])).length, 1, 'only the records that were handed over')
}

// ---- what a spreadsheet makes of a text ----
{
  const store = world()
  const nasty = ['=HYPERLINK("http://x.example")', '+1 555', '@cmd', '-2', 'Smith, Jones & "Sons"', 'Two\nlines', '\u00c4rger \u20ac']
  store.tx('Nasty', (x) => nasty.forEach((name, i) => x.create('customer', { name, address: String(i) })))
  const made = clientsCsv(store, store.list('customer').sort((a, b) => a.address - b.address))
  t.eq(table(made).map((row) => row.client), ["'=HYPERLINK(\"http://x.example\")", "'+1 555", "'@cmd", "'-2", 'Smith, Jones & "Sons"', 'Two\nlines', '\u00c4rger \u20ac'], 'nothing is run as a formula, and commas, quotes and lines stay inside their cell')
  t.ok(made.csv.startsWith('\ufeffclient,') && made.csv.endsWith('\r\n'), 'Excel can tell that it is UTF-8')
  t.eq([clientsCsv(store, []).rows, table(clientsCsv(store, []))], [0, []], 'an empty list is its columns')
}

// ---- invoices add up ----
{
  const { store, client, project, other, theirs } = marked()
  const one = billed(store, client, [project], '2027-01-02')
  const two = billed(store, other, [theirs])
  addPayment(store, one.doc, { day: '2027-01-10', amount: 10000 })
  store.tx('Draft', (x) => x.create('document', { kind: 'invoice', title: 'zzdraft', customer: client }))
  const rows = () => table(invoicesCsv(store, TODAY))
  const sum = (field) => rows().reduce((all, row) => all + Math.round(Number(row[field] || 0) * 100), 0)
  const book = () => Array.from(bookOf(store).invoices.values())
  t.eq(rows().map((row) => [row.type, row.client, row.total, row.paid, row.open, row.state]), [['invoice', 'zzclient', '275.00', '100.00', '175.00', 'late'], ['invoice', 'zzotherclient', '91.00', '0.00', '91.00', 'open']], 'what was given out, with what came in and what is open, and no draft')
  correctInvoice(store, two.version, { today: TODAY, now: T0 + 5000 })
  const credit = rows().find((row) => row.type === 'credit note')
  t.eq([credit.total, credit.paid, credit.open, credit.corrects, credit.due], ['-91.00', '', '', rows().find((row) => row.client === 'zzotherclient' && row.type === 'invoice').number, ''], 'a credit note is below zero and says what it corrects')
  t.eq([sum('total') - sum('paid'), sum('open')], [sum('open'), book().reduce((all, each) => all + each.open, 0)], 'billed less paid is what is open, in the file as in the app')
  t.eq(markers(invoicesCsv(store, TODAY).csv).filter((word) => /draft|howtopay|entry|expense/.test(word)), [], 'the file has the papers and not their lines')
}

// ---- an invoice for two projects ----
{
  const { store, client, project } = marked()
  const second = store.tx('Second', (x) => {
    const id = x.create('project', { name: 'zzsecondproject', customer: client, rate: 10000 })
    x.create('time', { project: id, projectName: 'zzsecondproject', billable: true, rate: 10000, minutes: 60, day: '2027-01-12' })
    return id
  })
  billed(store, client, [project, second])
  const block = (id) => report(store, id, { cards: false, time: 'none', invoices: true }).paper.blocks.find((one) => one.kind === 'item')
  t.eq([block(second).cells, block(second).detail.endsWith('this project\u2019s part, before tax')], [['$100.00'], true], 'a report has the part of its own project, and says so')
  t.ok(!says(report(store, second, { invoices: true, time: 'entry' })).includes('zzproject'), 'and does not name the other one')
}

// ---- quotes ----
{
  const { store, client, project } = marked()
  store.tx('Quote', (x) => {
    const doc = x.create('document', { kind: 'quote', project, customer: client, title: 'zzquote' })
    x.create('line', { document: doc, role: 'item', text: 'zzline', price: 120000 })
    x.create('line', { document: doc, role: 'text', text: 'zzsmallprint' })
  })
  const made = quotesCsv(store, store.list('document'), TODAY)
  const [row] = table(made)
  t.eq([row.client, row.title, row.version, row.state, row.date, row.answered, row.net, row.tax, row.total, row.currency], ['zzclient', 'zzquote', '', 'draft', '', '', '1200.00', '0.00', '1200.00', 'USD'], 'one that nobody has yet is a draft')
  t.ok(!markers(made.csv).includes('zzsmallprint'), 'the list has no text of a quote')
}

// ---- all the data ----
{
  const { store, client, project } = marked()
  const made = dataJson(store, { at: '2027-01-20T15:00:00.000Z', app: 'Freelancer', version: '1' })
  const data = JSON.parse(made.json)
  const all = Object.values(data.records).flat()
  t.eq([data.format, data.exported, data.workspace.business, made.left], [DATA_FORMAT, '2027-01-20T15:00:00.000Z', 'zzbusiness', 0], 'it says what it is, and from when')
  t.eq([all.length, made.records], [Object.keys(TYPES).filter((type) => type !== 'workspace').reduce((sum, type) => sum + store.list(type).length, 0), all.length], 'every record that is there')
  const mine = data.records.project.find((one) => one.id === project)
  t.eq([mine.asked, mine.customer, mine.price, mine.created.slice(0, 10)], ['zzasked', client, null, '2027-01-20'], 'with all its fields, also those without a value')
  t.ok(!/zzdeleted/.test(made.json), 'what was deleted is gone from it')
  t.eq(all.filter((one) => 'fu' in one || 'pos' in one || 'c' in one), [], 'and what only this app needs to merge is not in it')
}
t.done()
