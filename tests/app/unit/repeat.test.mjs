// Invoices that come again (src/parts/repeat-*.js): none is made by the clock, none twice, and no hour of a retainer is billed
// twice, forgotten, or billed although it was included.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { mergeData } from '../../../src/core/merge.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addInvoice, againInvoice, issue, renewTimes, setTimes, settleElsewhere } from '../../../src/parts/bill-actions.js'
import { billCopy, bookOf, timeOn, troubles, unbilled, workOn } from '../../../src/parts/bill-read.js'
import { hoursDetail } from '../../../src/parts/bill-words.js'
import { addClient, addWork, removeClient, removeWork } from '../../../src/parts/crm-actions.js'
import { linesOf } from '../../../src/parts/paper-read.js'
import { removePaper } from '../../../src/parts/paper-actions.js'
import { addRepeat, makeNext, planFrom, removeRepeat, resumeRepeat, setRepeat, skipNext, stopRepeat } from '../../../src/parts/repeat-actions.js'
import { dayAt, nextStep, planOf, spanAt, spanName } from '../../../src/parts/repeat-plan.js'
import { goesOn, nextOf, repeatsDue, retainerNow, retainerPast } from '../../../src/parts/repeat-read.js'

const t = suite('repeat')
let seed = 5
const T0 = Date.UTC(2027, 0, 1, 15)
function world(data = emptyData(SCHEMA), client = 'aaaa', from = T0) {
  let ms = from
  const now = () => (ms += 2000)
  return createStore({ data, clock: createClock({ now, client }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
}
const v = (store, id, field) => store.value(store.get(id), field)
const log = (store, project, day, hours, more = {}) => store.tx('Time', (x) => x.create('time', { project, day, minutes: Math.round(hours * 60), billable: true, rate: v(store, project, 'rate'), ...more }))
const fee = (price, more = {}) => [{ role: 'item', text: 'Website care', detail: null, quantity: null, unit: null, price, untaxed: false, ...more }]
const lines = (store, doc) => linesOf(store, doc).map((one) => ['text', 'detail', 'minutes', 'price', 'included'].map((name) => store.value(one, name)))
const total = (store, doc) => billCopy(store, store.get(doc), { today: '2027-02-01' }).totals.net
function begun(more = {}) {
  const store = world()
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio' }))
  const client = addClient(store, { name: 'Harbor Bakery' })
  const project = addWork(store, { name: 'Website care', client: { id: client }, rate: 9000 })
  const id = addRepeat(store, { client: { id: client }, project, lines: fee(150000), first: '2027-01-01', unit: 'month', every: 1, ...more })
  return { store, client, project, id }
}

// ---- the days ----
{
  const plan = (first, unit, every = 1, covers = 'next') => ({ first, unit, every, covers, until: null, through: null, skipped: [], minutes: null })
  const days = (one, n) => Array.from({ length: n }, (_, k) => dayAt(one, k))
  t.eq(days(plan('2027-01-31', 'month'), 5), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31'], 'the 31st is the last day of a shorter month, and the 31st again after it')
  t.eq(days(plan('2028-02-29', 'year'), 5), ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29'], 'a leap day comes once a year')
  t.eq([days(plan('2026-12-28', 'week', 2), 3), days(plan('2027-11-15', 'month', 3), 2)], [['2026-12-28', '2027-01-11', '2027-01-25'], ['2027-11-15', '2028-02-15']], 'weeks and quarters go over the end of a year')
  t.eq([spanAt(plan('2027-01-31', 'month'), 0), spanAt(plan('2027-01-31', 'month'), 1), spanAt(plan('2027-02-01', 'month', 1, 'past'), 0)], [{ first: '2027-01-31', last: '2027-02-27' }, { first: '2027-02-28', last: '2027-03-30' }, { first: '2027-01-01', last: '2027-01-31' }], 'no day is in two stretches, and none in no stretch')
  t.eq([['2027-02-01', '2027-02-28'], ['2027-01-01', '2027-12-31'], ['2027-01-15', '2027-02-14'], ['2026-12-28', '2027-01-03']].map(([first, last]) => spanName({ first, last })), ['February 2027', '2027', 'Jan 15 to Feb 14, 2027', 'Dec 28, 2026 to Jan 3, 2027'], 'and it is said as people say it')
}

// ---- it waits, and is made by hand ----
{
  const { store, client, project, id } = begun()
  t.eq([repeatsDue(store, '2026-12-31'), repeatsDue(store, '2027-01-01').map((one) => [one.day, one.more, one.sum]), store.list('document')], [[], [['2027-01-01', 0, 150000]], []], 'on its day it waits, and nothing is made by itself')
  t.eq(repeatsDue(store, '2027-03-10').map((one) => [one.day, one.more]), [['2027-01-01', 2]], 'nobody looked for two months: the oldest comes first, and it says how many follow')
  const doc = makeNext(store, id, '2027-01-02')
  t.eq([v(store, doc, 'kind'), v(store, doc, 'customer'), v(store, doc, 'title'), lines(store, doc)], ['invoice', client, 'Website care', [['Website care', 'January 2027', null, 150000, null]]], 'the draft says which month it is for')
  t.eq([repeatsDue(store, '2027-01-31'), repeatsDue(store, '2027-02-01').length], [[], 1], 'then nothing waits until the next month')
  store.undo()
  t.eq([store.get(doc), repeatsDue(store, '2027-01-02').length], [undefined, 1], 'taken back with Undo, it waits again')
  const again = makeNext(store, id, '2027-01-02')
  t.eq([lines(store, again).length, store.list('document').length], [1, 1], 'and can be made again')
  removePaper(store, again)
  t.eq(repeatsDue(store, '2027-01-02'), [], 'a draft somebody deleted does not come back')
  setRepeat(store, id, { lines: fee(160000) })
  t.eq([lines(store, makeNext(store, id, '2027-01-20'))[0].slice(1, 4), repeatsDue(store, '2027-02-20')], [['February 2027', null, 160000], []], 'a new amount counts from the next one, which can be made before its day')
  skipNext(store, id)
  t.eq(nextOf(store, store.get(id), '2027-02-20').day, '2027-04-01', 'one can be left out')
  stopRepeat(store, id, '2027-04-02')
  t.eq([repeatsDue(store, '2027-05-02').map((one) => [one.day, one.more])], [[['2027-04-01', 0]]], 'stopped: what was due still waits, and no more comes')
  makeNext(store, id, '2027-05-02')
  t.eq([goesOn(store, store.get(id)), repeatsDue(store, '2028-01-01')], [false, []], 'then it is over')
  resumeRepeat(store, id, '2027-08-10')
  t.eq(repeatsDue(store, '2027-09-01').map((one) => [one.day, one.more]), [['2027-09-01', 0]], 'when it goes on, the months between are not billed')
  t.throws(() => removeRepeat(store, id), 'E_VALIDATION', 'one that invoices were made of is not deleted')
  const other = addRepeat(store, { client: { create: 'Field' }, lines: fee(100), first: '2027-01-01' })
  removeRepeat(store, other)
  t.eq(store.list('repeat').length, 1, 'one that nothing was made of is')
  for (const [wrong, said] of [[{ client: null }, 'nobody'], [{ lines: fee(0) }, 'nothing'], [{ first: null }, 'no day'], [{ minutes: 600 }, 'hours of no project'], [{ every: 0 }, 'never']]) t.throws(() => addRepeat(store, { client: { id: client }, lines: fee(100), first: '2027-01-01', ...wrong }), 'E_VALIDATION', 'refused: ' + said)
  t.eq(unbilled(store).length, 0, 'the amount that comes again is not work that waits to be billed')
  t.ok(!!project)
}

// ---- a retainer ----
{
  const { store, project, id } = begun({ minutes: 600 })
  const [one] = [log(store, project, '2027-01-05', 6), log(store, project, '2027-01-20', 5.5)]
  const own = log(store, project, '2027-01-21', 3, { billable: false })
  const early = log(store, project, '2026-12-20', 2)
  t.eq([workOn(store, project).entries.map((each) => each.id), workOn(store, project).sum], [[early], 18000], 'hours that are included are not offered by themselves; those from before are')
  t.eq([retainerNow(store, store.get(id), '2027-01-21')].map((now) => [now.included, now.used, now.left, now.over]), [[600, 690, -90, 90]], 'used and left')
  t.eq(lines(store, makeNext(store, id, '2027-01-02')).length, 1, 'the first invoice is for the month ahead, and has no hours')
  const february = makeNext(store, id, '2027-02-01')
  t.eq(lines(store, february), [['Website care', 'February 2027', null, 150000, null], ['More hours in January 2027', '11:30 h, of which 10 h are included', 90, 9000, 600]], 'the next one has what was above in the month before')
  t.eq([total(store, february), workOn(store, project).entries.length], [150000 + 13500, 1], 'it is billed once, at the rate of the project')
  const [, line] = linesOf(store, february)
  t.eq([timeOn(store, line).changed, timeOn(store, line).minutes], [[], 90], 'the line fits its entries')
  store.tx('Edit', (x) => x.update(one, { minutes: 420 }))
  t.eq([timeOn(store, store.get(line.id)).changed, timeOn(store, store.get(line.id)).minutes], [[one], 150], 'an entry that changed says so')
  renewTimes(store, line.id)
  t.eq(lines(store, february)[1], ['More hours in January 2027', '12:30 h, of which 10 h are included', 150, 9000, 600], 'and is taken over, with the words')
  setTimes(store, line.id, [one])
  t.eq(lines(store, february)[1].slice(1, 3), ['7 h, all included', 0], 'an entry can be taken off')
  t.eq(nextOf(store, store.get(id), '2027-03-01').lines.length, 2, 'then the next invoice has it')
  store.undo()
  // an hour written down late, after January was billed
  log(store, project, '2027-01-31', 1)
  log(store, project, '2027-02-10', 4)
  const march = makeNext(store, id, '2027-03-01')
  t.eq(lines(store, march).slice(1), [['More hours in January 2027', '1 h', 60, 9000, 0], ['Hours in February 2027', '4 h, all included', 0, 9000, 600]], 'an hour that came late is above what was included; February stays within it')
  t.ok(!Object.keys(store.value(linesOf(store, march)[1], 'times')).includes(own), 'what is not billable never counts')
  t.eq(retainerPast(store, store.get(id), '2027-03-02', 3).map((each) => [each.span.first, each.used]), [['2027-03-01', 0], ['2027-02-01', 240], ['2027-01-01', 810]], 'month by month')
  // somebody has it: what they were billed stays, and can be begun again
  issue(store, march, { today: '2027-03-01', now: T0 })
  const copy = againInvoice(store, march)
  t.eq(linesOf(store, copy).map((each) => store.value(each, 'included')), [null, 0, 600], 'a corrected invoice knows what was included')
  // the end
  log(store, project, '2027-03-05', 12)
  stopRepeat(store, id, '2027-03-10')
  t.eq([goesOn(store, store.get(id)), repeatsDue(store, '2027-03-31')], [false, []], 'stopped in March: the month is still included')
  const [last] = repeatsDue(store, '2027-04-01')
  t.eq([last.closing, last.sum, last.lines.length], [true, 18000, 1], 'and once it is over, the hours above it wait, without the fixed amount')
  const closing = makeNext(store, id, '2027-04-03')
  t.eq([lines(store, closing).map((each) => each[2]), repeatsDue(store, '2027-05-01'), nextOf(store, store.get(id), '2027-05-01')], [[120], [], null], 'they are billed, and that was the last one')
  log(store, project, '2027-04-10', 2)
  t.eq(workOn(store, project).entries.length, 2, 'later hours are billed like any others')
  t.eq(troubles(store).length, 0, 'nothing is billed twice')
}
{
  const { store, project, id } = begun({ first: '2027-02-01', covers: 'past', minutes: 600, rate: 12000 })
  log(store, project, '2027-01-10', 11)
  log(store, project, '2027-02-10', 1)
  t.eq([unbilled(store).length, repeatsDue(store, '2027-01-31').length], [0, 0], 'billed after the month: its hours wait for its invoice')
  const doc = makeNext(store, id, '2027-02-01')
  t.eq(lines(store, doc), [['Website care', 'January 2027', null, 150000, null], ['More hours in January 2027', '11 h, of which 10 h are included', 60, 12000, 600]], 'that has both, at a rate of its own')
  skipNext(store, id)
  t.eq(workOn(store, project).sum, 9000, 'a month that is left out includes nothing: its hours are billed like others')
  settleElsewhere(store, [project], { day: '2027-02-28' }, T0 + 9e9)
  t.eq(workOn(store, project), null, 'or were billed elsewhere')
}
t.eq([hoursDetail(600, 600), hoursDetail(630, 600), hoursDetail(60, 0)], ['10 h, all included', '10:30 h, of which 10 h are included', '1 h'], 'the words for the hours')

// ---- two computers ----
{
  const { store, project, id } = begun({ minutes: 60 })
  log(store, project, '2027-01-10', 2)
  makeNext(store, id, '2027-01-02')
  const [a, b] = [world(store.data(), 'bbbb', T0 + 1e6), world(store.data(), 'cccc', T0 + 2e6)]
  const made = [makeNext(a, id, '2027-02-01'), makeNext(b, id, '2027-02-01')]
  const merged = world(mergeData(a.data(), b.data()).data, 'dddd', T0 + 3e6)
  t.eq([made[0] === made[1], merged.list('document').length, lines(merged, made[0]).length, troubles(merged).length, repeatsDue(merged, '2027-02-01').length], [true, 2, 2, 0, 0], 'both made the same draft: there is one, with each line once')
}

// ---- from an invoice, and when things go ----
{
  const { store, client, project, id } = begun({ minutes: 600 })
  removeWork(store, project)
  t.eq([lines(store, makeNext(store, id, '2027-01-01')), nextOf(store, store.get(id), '2027-02-01').lines.length], [[['Website care', 'January 2027', null, 150000, null]], 1], 'without its project the amount still comes')
  removeClient(store, client, { erase: true })
  t.eq([goesOn(store, store.get(id)), v(store, id, 'title'), v(store, id, 'lines'), repeatsDue(store, '2027-06-01')], [false, null, null, []], 'somebody who is erased is not billed again, and nothing here says what for')
  t.eq(JSON.stringify(store.get(id)).includes('Website'), false, 'not in the record either')
}
{
  const { store, client, project } = begun()
  log(store, project, '2027-01-04', 2)
  const work = workOn(store, project)
  const doc = addInvoice(store, { client: { id: client }, picks: [{ work, times: work.entries.map((one) => one.id) }], detail: 'one' })
  store.tx('More', (x) => x.create('line', { document: doc, role: 'item', text: 'Pages', price: 1000, quantity: 300, unit: 'pages' }))
  const plan = planFrom(store, doc)
  t.eq([plan.client, plan.project, plan.lines.map((one) => [one.text, one.detail, one.quantity, one.unit, one.price])], [client, project, [['Work on Website care', null, null, null, 18000], ['Pages', null, 300, 'pages', 1000]]], 'an invoice can come again: hours as what they came to, the rest as it stands')
  const id = addRepeat(store, { ...plan, client: { id: plan.client }, first: '2027-02-01' })
  t.eq([nextOf(store, store.get(id), '2027-02-01').sum, bookOf(store).claims.size], [21000, 1], 'and it takes no hours along')
}
{
  const store = world()
  const id = store.tx('Odd', (x) => x.create('repeat', { lines: { a: 1 }, skipped: 'x', first: '2027-01-01', every: -3 }))
  t.eq([planOf(store, store.get(id)).every, nextStep(planOf(store, store.get(id))).day, nextOf(store, store.get(id), '2027-01-01').lines], [1, '2027-01-01', []], 'a file may hold anything')
}
t.done()
