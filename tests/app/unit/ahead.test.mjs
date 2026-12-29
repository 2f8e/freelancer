// Looking ahead (src/parts/ahead-read.js): how full the coming weeks are, and what money should come in which month. Every number
// comes from what somebody wrote down; what cannot be placed is named and not guessed.
import { suite } from '../../lib/assert.mjs'
import { at, storeAt } from '../lib.mjs'
import { freeIn, hoursOf, leftOf, moneyAhead, planWork, plansOf, setWeek, weeksAhead } from '../../../src/parts/ahead-read.js'
import { addInvoice, addPayment, issue } from '../../../src/parts/bill-actions.js'
import { unbilled } from '../../../src/parts/bill-read.js'
import { addClient, addLead, addWork, finishProject } from '../../../src/parts/crm-actions.js'
import { addRepeat } from '../../../src/parts/repeat-actions.js'

const t = suite('ahead')
const TODAY = '2027-01-20' // a Wednesday
const world = () => {
  const time = { now: at('2027-01-20 10:00') }
  const store = storeAt(time)
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'Bank' }))
  const client = addClient(store, { name: 'Smith Bakery' })
  const work = (name, more) => {
    const id = addWork(store, { name, client: { id: client }, ...more })
    return id
  }
  const log = (project, day, hours, more = {}) => store.tx('Time', (x) => x.create('time', { project, day, minutes: hours * 60, billable: true, rate: store.value(store.get(project), 'rate'), ...more }))
  return { time, store, client, work, log }
}
const h = (minutes) => Math.round(minutes / 6) / 10
const loads = ({ store, time }, first = 1) => weeksAhead(store, TODAY, first, time.now).weeks.map((one) => h(one.sure))
const money = ({ store }) => {
  const { months, more, loose } = moneyAhead(store, TODAY, 1)
  return { months: Object.fromEntries(months.filter((one) => one.list.length).map((one) => [one.id, [one.billed, one.coming, one.leads]])), more: more && [more.billed, more.coming, more.leads], loose: loose.map((one) => [one.kind, one.cents]) }
}

{
  const w = world()
  const { weeks } = weeksAhead(w.store, TODAY, 1, w.time.now)
  t.eq([weeks.length, weeks[0].first, weeks[7].last, weeks[0].has, freeIn(weeks[0])], [8, '2027-01-18', '2027-03-14', null, null], 'eight weeks from the one of today, and nothing is said about how long they are')
  t.eq(weeksAhead(w.store, TODAY, 0, w.time.now).weeks[0].first, '2027-01-17', 'a week begins on the day that was chosen')
  t.eq(money(w), { months: {}, more: null, loose: [] }, 'and no money is made up')

  const shop = w.work('Shop', { billing: 'fixed', price: 400000, budget: 2400 })
  w.log(shop, '2027-01-19', 8)
  t.eq([leftOf(w.store, w.store.get(shop)), loads(w)], [{ minutes: 1920, from: 'budget' }, [0, 0, 0, 0, 0, 0, 0, 0]], 'hours without a day stand nowhere')
  t.eq(plansOf(w.store, TODAY).map((one) => [one.how, one.first]), [[null, null]], 'and the project says that it has no plan')
  planWork(w.store, shop, { due: '2027-02-02' }) // Jan 20, 21, 22, 25 to 29, Feb 1, 2: ten working days for 32 hours
  t.eq(loads(w), [9.6, 16, 6.4, 0, 0, 0, 0, 0], 'they are spread over the working days until it is to be finished')
  t.eq(h(weeksAhead(w.store, TODAY, 1, w.time.now).weeks[0].done), 8, 'what was worked this week stands beside it')
  t.eq(loads(w, 0).slice(0, 3), [9.6, 16, 6.4], 'the same with weeks from Sunday')

  setWeek(w.store, '2027-01-27', 1, 0)
  t.eq(loads(w), [19.2, 0, 12.8, 0, 0, 0, 0, 0], 'a week off moves its work into the others')
  t.eq([hoursOf(w.store, '2027-01-25', 1), hoursOf(w.store, '2027-01-24', 0), hoursOf(w.store, '2027-01-24', 1)], [{ minutes: 0, own: true }, { minutes: 0, own: true }, { minutes: null, own: false }], 'it is the same week, on whatever day it begins')
  w.store.tx('Hours', (x) => x.update('ws', { weekMinutes: 1200 }))
  const { weeks: two } = weeksAhead(w.store, TODAY, 1, w.time.now)
  t.eq(two.slice(0, 3).map((one) => [one.has, h(freeIn(one))]), [[1200, -7.2], [0, 0], [1200, 7.2]], 'with the hours of a week it says what is free, and what is too much')
  setWeek(w.store, '2027-01-27', 1, null)
  t.eq([w.store.value(w.store.get('ws'), 'weekOthers'), loads(w).slice(0, 3)], [null, [9.6, 16, 6.4]], 'as long as usual again')

  planWork(w.store, shop, { start: '2027-02-01', due: '2027-02-02' })
  t.eq(loads(w).slice(0, 3), [0, 0, 32], 'nothing before it begins')
  planWork(w.store, shop, { due: '2027-01-08' })
  t.eq([loads(w).slice(0, 2), plansOf(w.store, TODAY)[0].late], [[32, 0], true], 'what is past its day stands in this week')
  planWork(w.store, shop, { start: '2027-01-23', due: '2027-01-24' })
  t.eq(loads(w).slice(0, 2), [32, 0], 'a weekend counts when there is nothing else')
  planWork(w.store, shop, { due: '9999-12-31' })
  t.ok(loads(w)[0] > 0, 'a day thousands of years away stops nothing')
  finishProject(w.store, shop)
  t.eq(loads(w)[0], 0, 'a finished project holds no hours')
}
{
  const w = world()
  const care = w.work('Care', { rate: 9000, budget: 6000 })
  for (const day of ['2027-01-04', '2027-01-06', '2027-01-11', '2027-01-13', '2027-01-18']) w.log(care, day, 5)
  const [plan] = plansOf(w.store, TODAY)
  t.eq([plan.how, plan.left, loads(w).every((one) => one > 0)], ['pace', 4500, true], 'without a day it goes on at the pace of the last weeks')
  const tasks = w.work('Tasks', { rate: 9000 })
  const ids = w.store.tx('Tasks', (x) => [['A', 600], ['B', 300], ['C', null]].map(([name, estimate]) => x.create('task', { project: tasks, name, estimate })))
  w.log(tasks, '2026-06-01', 4, { task: ids[0] })
  w.log(tasks, '2026-06-01', 9, { task: ids[1] })
  t.eq(leftOf(w.store, w.store.get(tasks)), { minutes: 360, from: 'tasks' }, 'without a budget the open tasks say what is left, and one that took longer takes nothing from another')
  w.store.tx('Done', (x) => x.update(ids[0], { archived: true }))
  t.eq(leftOf(w.store, w.store.get(tasks)).minutes, 0, 'a task that is done is not among them')
  t.eq(leftOf(w.store, w.store.get(w.work('Bare', { rate: 9000 }))), null, 'without both nobody knows')
}
{
  const w = world()
  const lead = addLead(w.store, { name: 'Campaign', client: { id: w.client }, expected: 300000 })
  t.eq(money(w), { months: {}, more: null, loose: [['lead', 300000]] }, 'a lead without a day is named, and stands in no month')
  planWork(w.store, lead, { due: '2027-01-29', budget: 600 })
  const { weeks } = weeksAhead(w.store, TODAY, 1, w.time.now)
  t.eq([weeks.slice(0, 2).map((one) => [h(one.sure), h(one.maybe)]), money(w).months], [[[0, 3.8], [0, 6.3]], { '2027-02': [0, 0, 300000] }], 'with one it counts as what may come, in hours and in money, and never as planned work')
}
{
  const w = world()
  w.store.tx('Rate', (x) => x.update('ws', { payDays: 30 }))
  const bill = (cents, day) => {
    const project = w.work('Job ' + cents, { billing: 'fixed', price: cents })
    const doc = addInvoice(w.store, { client: { id: w.client }, picks: [{ work: unbilled(w.store).find((one) => one.key === project), price: cents, times: [] }] })
    issue(w.store, doc, { today: day, now: w.time.now, name: 'Laptop' })
    return doc
  }
  bill(50000, '2027-01-10') // due on February 9
  t.eq(money(w).months, { '2027-02': [50000, 0, 0] }, 'an invoice stands in the month it is due')
  const slow = bill(10000, '2026-11-01') // due on December 1
  addPayment(w.store, slow, { day: '2026-12-26', amount: 10000 })
  t.eq([moneyAhead(w.store, TODAY, 1).slip, money(w).months], [25, { '2027-03': [50000, 0, 0] }], 'and as many days later as clients take')
  bill(7000, '2026-10-01')
  t.eq(money(w).months['2027-01'], [7000, 0, 0], 'what is late should come now')
}
{
  const w = world()
  const shop = w.work('Shop', { billing: 'fixed', price: 400000, budget: 2400 })
  t.eq(money(w), { months: {}, more: null, loose: [['price', 400000]] }, 'the price of work that is under way waits for its end')
  planWork(w.store, shop, { due: '2027-02-26' }) // to be paid by March 12
  t.eq(money(w), { months: { '2027-03': [0, 400000, 0] }, more: null, loose: [] }, 'which is known once somebody says until when')
  finishProject(w.store, shop)
  t.eq(money(w).months, { '2027-02': [0, 400000, 0] }, 'finished, it can be billed today')

  const care = w.work('Care', { rate: 6000, budget: 1200 })
  planWork(w.store, care, { due: '2027-02-16' }) // Jan 20 to Feb 16: twenty working days for 20 hours, 8 of them in January
  t.eq(moneyAhead(w.store, TODAY, 1).months.flatMap((one) => one.list).filter((one) => one.kind === 'hours').map((one) => [one.day, one.cents]), [['2027-02-14', 48000], ['2027-03-02', 72000]], 'planned hours are billed at the end of their month, or of the project')
  w.log(care, '2027-01-19', 2)
  t.eq(moneyAhead(w.store, TODAY, 1).months.flatMap((one) => one.list).filter((one) => ['hours', 'bill'].includes(one.kind) && one.id === care).reduce((sum, one) => sum + one.cents, 0), 120000, 'what was worked and what is left together are what the budget is worth: no hour counts twice')
}
{
  const w = world()
  addRepeat(w.store, { client: { id: w.client }, title: 'Hosting', lines: [{ role: 'item', text: 'Hosting', price: 5000 }], first: '2027-02-01', unit: 'month', every: 1, until: '2027-04-30' })
  t.eq(money(w).months, { '2027-02': [0, 5000, 0], '2027-03': [0, 5000, 0], '2027-04': [0, 5000, 0] }, 'an invoice that repeats stands in each month until it ends')
}
{
  const w = world()
  const care = w.work('Care', { rate: 6000, budget: 60000 })
  addRepeat(w.store, { client: { id: w.client }, project: care, title: 'Care', lines: [{ role: 'item', text: 'Care', price: 60000 }], first: '2027-01-01', unit: 'month', every: 1, covers: 'next', minutes: 600 })
  w.log(care, '2027-01-19', 4)
  const all = weeksAhead(w.store, TODAY, 1, w.time.now)
  t.eq([all.plans[0].how, h(all.weeks[0].sure + all.weeks[1].sure)], ['retainer', 6], 'a retainer has the hours that are left of its month, and not those of a budget')
  t.ok(all.weeks[3].sure > 0, 'and all of them in the next')
}
t.done()
