// "Take it back" (docs/app/DESIGN.md, section 6): an invoice that never left is a draft again, its number is used up, and whatever says
// that somebody may have it after all counts more, from whichever device it comes.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { mergeData } from '../../../src/core/merge.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addPayment, correctInvoice, issue, noteReminder, takeBack, whyNotBack, addInvoice } from '../../../src/parts/bill-actions.js'
import { bookOf, invoiceOf, seriesOf, timeOn, troubles, unbilled } from '../../../src/parts/bill-read.js'
import { workIn } from '../../../src/parts/bring-in.js'
import { addClient, addWork, removeClient } from '../../../src/parts/crm-actions.js'
import { tracesOf } from '../../../src/parts/crm-read.js'
import { eventsOf } from '../../../src/parts/clients-read.js'
import { invoicesCsv } from '../../../src/parts/lists-csv.js'
import { askAgain, beginMail, cancelMail, handedOver, keepMail, putMail, settleMail } from '../../../src/parts/mail-actions.js'
import { mayHaveCome } from '../../../src/parts/mail-read.js'
import { removePaper } from '../../../src/parts/paper-actions.js'
import { linesOf, mayStillGo, standOf, takenBack } from '../../../src/parts/paper-read.js'
import { papersFor, readMe } from '../../../src/parts/tax-pack.js'

const t = suite('back')
let seed = 11
const T0 = Date.UTC(2027, 0, 20, 15)
function world(data = emptyData(SCHEMA), client = 'aaaa', from = T0) {
  let ms = from
  const now = () => (ms += 2000)
  return createStore({ data, clock: createClock({ now, client }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
}
const HOW = { today: '2027-01-20', now: T0 }
const ONE = { device: { id: 'one', name: 'Laptop' }, now: T0 }
const LETTER = { toName: 'Anna Smith', to: 'anna@smith.example', cc: null, subject: 'Invoice', text: 'Hi Anna' }
const v = (store, id, field) => store.value(store.get(id), field)
const copyOf = (store, client, from) => world(JSON.parse(JSON.stringify(store.data())), client, from)
const together = (one, two) => world(mergeData(one.data(), two.data()).data, 'cccc', T0 + 900000000)

/** An invoice with a price, an hour and an expense, given out with an email that then was cancelled. */
function start({ cancelled = true, mail = true } = {}) {
  const store = world()
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio' }))
  const client = addClient(store, { name: 'Smith Bakery', contact: 'Anna Smith', email: 'anna@smith.example' })
  const shop = addWork(store, { name: 'Shop', client: { id: client }, billing: 'hourly', rate: 10000 })
  const time = store.tx('Time', (x) => x.create('time', { project: shop, start: '2027-01-12T09:00:00.000Z', end: '2027-01-12T11:00:00.000Z', billable: true, rate: 10000, note: 'Work', customerName: 'Smith Bakery' }))
  const cost = store.tx('Expense', (x) => x.create('expense', { project: shop, day: '2027-01-13', amount: 4200, payee: 'Fonts', billable: true }))
  const pick = () => {
    const [work] = unbilled(store)
    return work && { work, price: 0, times: work.entries.map((one) => one.id), expenses: work.expenses.map((one) => one.id) }
  }
  const doc = addInvoice(store, { client: { id: client }, picks: [pick()] })
  let id = null
  const { version, series } = issue(store, doc, { ...HOW, also: (x, made) => mail && (id = putMail(x, store, made, LETTER, ONE)) })
  if (mail && cancelled) cancelMail(store, id)
  return { store, client, shop, time, cost, doc, version, series, id }
}

// ---- a draft again ----
{
  const { store, client, shop, time, cost, doc, version, series } = start()
  const before = JSON.stringify(v(store, version, 'copy'))
  const lines = linesOf(store, doc).map((line) => line.id)
  t.eq([!!invoiceOf(store, doc), whyNotBack(store, version)], [true, ''], 'its email was cancelled: it can be taken back')
  takeBack(store, version, T0 + 5000)
  t.eq([invoiceOf(store, doc), bookOf(store).drafts.map((one) => one.id), standOf(store, store.get(doc), '2027-01-20').now], [null, [doc], 'draft'], 'then it is a draft, and nobody owes anything')
  t.eq([linesOf(store, doc).map((line) => line.id), JSON.stringify(v(store, version, 'copy')) === before, v(store, version, 'serial'), v(store, version, 'back')], [lines, true, '2027-A001', '2027-01-20T15:00:05.000Z'], 'with its lines; the version stays as it was, with the moment')
  t.eq([unbilled(store).length, bookOf(store).claims.get(time).map((one) => one.sent), bookOf(store).spent.get(cost).map((one) => one.sent), linesOf(store, doc).flatMap((line) => timeOn(store, line).taken)], [0, [false], [false], []], 'its hours and expenses are on the draft, once')
  t.eq([takenBack(store).map((one) => one.id), seriesOf(store).map((one) => one.last), eventsOf(store, { type: 'project', id: shop }).filter((one) => one.kind === 'given').length, tracesOf(store, client).invoices], [[version], [1], 0, 0], 'the number is not free, and nobody was given anything')
  while (store.canUndo) store.undo()
  t.eq([invoiceOf(store, doc), !!store.get(doc)], [null, true], 'Undo goes neither behind it nor behind the invoice')
  while (store.canRedo) store.redo()
  const again = issue(store, doc, { ...HOW, series })
  t.eq([again.serial, invoiceOf(store, doc).serial, invoiceOf(store, doc).versions.length, troubles(store).length], ['2027-A002', '2027-A002', 1, 0], 'given out anew it has the next number')
  t.eq(invoicesCsv(store, '2027-01-21').csv.split('\r\n').slice(1, 3).map((row) => row.split(',')).map((row) => [row[0], row[6], row[8], row[12]]), [['2027-A001', '', '', 'never sent'], ['2027-A002', '242.00', '242.00', 'open']], 'the table for a spreadsheet shows both, one without an amount')
  t.eq(papersFor(store, 2027).map((one) => v(store, one.id, 'serial')), ['2027-A002'], 'the accountant gets the paper of the second only')
  t.throws(() => takeBack(store, version, T0), 'E_VALIDATION', 'it cannot be taken back twice')
}
{
  const { store, doc, version } = start()
  takeBack(store, version, T0 + 5000)
  removePaper(store, doc)
  t.eq([!!store.get(doc), unbilled(store).length, takenBack(store).length, seriesOf(store)[0].last], [false, 1, 1, 1], 'the draft can be deleted: the work is to bill again, and the number is still used up')
}

// ---- when not ----
{
  const cases = {
    'one that waits': ({ store, id }) => askAgain(store, id, ONE),
    'one that was sent': ({ store, id }) => settleMail(store, id, { state: 'sent', at: T0 }),
    'one of which nobody knows': ({ store, id }) => settleMail(store, id, { state: 'unsure', at: T0 }),
    'a payment': ({ store, doc }) => addPayment(store, doc, { day: '2027-01-21', amount: 100 }),
    'a reminder somebody noted': ({ store, doc }) => noteReminder(store, doc, T0),
    'a credit note': ({ store, version, series }) => correctInvoice(store, version, { ...HOW, series }),
    'a reminder that was sent': ({ store, version }) => settleMail(store, keepMail(store, version, { ...LETTER, kind: 'reminder' }, ONE), { state: 'sent', at: T0 }),
    'the paper given to them otherwise': ({ store, version }) => handedOver(store, version, T0),
    'a paper that is deleted': ({ store, doc }) => store.tx('Gone', (x) => x.remove(doc)),
  }
  for (const [name, happen] of Object.entries(cases)) {
    const one = start()
    happen(one)
    t.ok(whyNotBack(one.store, one.version) !== '', 'not with ' + name)
    t.throws(() => takeBack(one.store, one.version, T0), 'E_VALIDATION', 'and it is refused with ' + name)
  }
  const own = start({ mail: false })
  t.ok(whyNotBack(own.store, own.version) !== '', 'nor when it was given out without an email: then they were handed it')
  cancelMail(own.store, keepMail(own.store, own.version, LETTER, ONE))
  t.ok(whyNotBack(own.store, own.version) !== '', 'and an email that came later, and was cancelled, does not change that')
}

// ---- an email that may have come, and what became of it later ----
{
  const { store, id, version } = start({ cancelled: false })
  const come = () => mayHaveCome(store, store.get(id))
  beginMail(store, id, T0)
  t.eq(come(), true, 'begun: it may have come')
  settleMail(store, id, { state: 'failed', service: 'X', answer: 'blocked', at: T0 })
  t.eq([come(), whyNotBack(store, version)], [false, ''], 'refused: it has not')
  askAgain(store, id, ONE)
  beginMail(store, id, T0)
  settleMail(store, id, { state: 'unsure', at: T0 })
  askAgain(store, id, ONE)
  beginMail(store, id, T0)
  settleMail(store, id, { state: 'failed', service: 'X', answer: 'blocked', at: T0 })
  cancelMail(store, id)
  t.eq([come(), whyNotBack(store, version) !== ''], [true, true], 'nobody knew of the second try: that is not forgotten when the third is refused, nor when it is cancelled')
  const old = start()
  old.store.tx('As written before 2026.12.31', (x) => x.update(old.id, { tried: 1, triedAt: '2027-01-20T15:00:00.000Z' }))
  t.eq(mayHaveCome(old.store, old.store.get(old.id)), true, 'a record from before says only that it was begun: it may have come')
}

// ---- two devices ----
{
  const here = start({ cancelled: false })
  const there = copyOf(here.store, 'bbbb', T0 + 60000)
  beginMail(there, here.id, T0 + 60000)
  settleMail(there, here.id, { state: 'sent', service: 'X', at: T0 + 61000 })
  const late = copyOf(here.store, 'dddd', T0 + 500000)
  cancelMail(late, here.id)
  takeBack(late, here.version, T0 + 500000)
  t.eq(invoiceOf(late, here.doc), null, 'taken back here, while another device sent it')
  const both = together(there, late)
  t.eq([!!invoiceOf(both, here.doc), takenBack(both).length, troubles(both).length], [true, 0, 0], 'together: it was sent, so it is an invoice, although it was cancelled later')
  issue(late, here.doc, { ...HOW, now: T0 + 600000, series: here.series })
  const twice = together(there, late)
  t.eq([invoiceOf(twice, here.doc).standing.length, troubles(twice).map((one) => one.kind)], [2, ['twice']], 'given out anew as well: that is said')
}
{
  const here = start()
  const there = copyOf(here.store, 'bbbb', T0 + 60000)
  correctInvoice(there, here.version, { ...HOW, series: here.series, again: false })
  takeBack(here.store, here.version, T0)
  const both = together(here.store, there)
  t.eq([invoiceOf(both, here.doc).open, invoiceOf(both, here.doc).standing.length], [0, 0], 'a credit note from another device needs its invoice')
}
{
  const here = start()
  const there = copyOf(here.store, 'bbbb', T0 + 60000)
  askAgain(there, here.id, { ...ONE, now: T0 + 60000 })
  takeBack(here.store, here.version, T0)
  const both = together(here.store, there)
  t.eq([invoiceOf(both, here.doc), mayStillGo(both, both.get(here.id))], [null, false], 'one that another device wants to send again does not go out any more')
  t.throws(() => askAgain(both, here.id, ONE), 'E_VALIDATION', 'and cannot be asked for')
  t.throws(() => keepMail(both, here.version, LETTER, ONE), 'E_VALIDATION', 'nor a new one be written')
}

// ---- an older state, another file, and a client who is erased ----
{
  const { store, doc, version } = start()
  const old = store.data()
  takeBack(store, version, T0)
  store.replaceLive(old, 'Restore snapshot')
  t.eq([invoiceOf(store, doc), takenBack(store).length], [null, 1], 'an older state does not undo it')
}
{
  const { store, client, doc, version } = start()
  takeBack(store, version, T0)
  const theirs = () => store.data().records.filter((rec) => rec.deleted !== true)
  t.eq(workIn(theirs(), theirs()), null, 'brought into another file, its time is on the draft')
  removePaper(store, doc)
  t.eq((workIn(theirs(), theirs()) || {}).seconds, 7200, 'and to bill once the draft is gone')
  removeClient(store, client, { erase: true })
  const text = JSON.stringify(store.data().records.filter((rec) => rec.type === 'version'))
  t.eq([/Smith|Anna/.test(text), v(store, version, 'serial'), seriesOf(store)[0].last, takenBack(store).length], [false, '2027-A001', 1, 1], 'erasing a client empties it too, but for its number')
  t.eq(invoicesCsv(store, '2027-01-21').csv.split('\r\n')[1].split(',').slice(0, 5), ['2027-A001', 'invoice', '2027-01-20', '', ''], 'which stands in the table still')
}
{
  const { store, client, doc, version, id } = start()
  takeBack(store, version, T0)
  settleMail(store, id, { state: 'sent', at: T0 }) // as another device brought it
  removeClient(store, client, { erase: true })
  t.eq(!!invoiceOf(store, doc), true, 'one that was sent after all stays an invoice when the emails are erased')
}
{
  const now = { year: 2027, over: false, system: { notes: () => [] }, books: { came: 0, costs: 0, profit: 0 }, paid: 0, payments: [], large: [], contractors: [], report: null }
  t.ok(readMe(now, { business: 'B', currency: 'USD', day: '2027-01-20', papers: 1, receipts: 0, gone: [], unsent: ['2027-A001'] }).includes('2027-A001'), 'the page for the accountant names the number that was never used')
}

t.done()
