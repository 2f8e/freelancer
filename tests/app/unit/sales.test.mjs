// What the page "Leads" counts (src/parts/sales-read.js): for how long nobody has spoken, what leads and quotes are worth, how
// quotes went, and where work comes from. Everything is worked out from the records, and says only what is in them.
import { suite } from '../../lib/assert.mjs'
import { at, storeAt } from '../lib.mjs'
import { addInvoice, issue } from '../../../src/parts/bill-actions.js'
import { unbilled } from '../../../src/parts/bill-read.js'
import { addClient, addLead, addWork } from '../../../src/parts/crm-actions.js'
import { acceptQuote, declinePaper, giveOut } from '../../../src/parts/paper-actions.js'
import { stagesOf } from '../../../src/parts/round-read.js'
import { isQuiet, leadsOf, quotesOf, sourcesOf, sourcesUsed } from '../../../src/parts/sales-read.js'

const t = suite('sales')
const time = { now: at('2027-01-04 10:00') }
const store = storeAt(time)
const TODAY = '2027-01-20'
const create = (type, fields) => store.tx('Add', (x) => x.create(type, fields))
const set = (id, fields) => store.tx('Edit', (x) => x.update(id, fields))
const on = (day) => void (time.now = Math.max(time.now + 1000, at(day + ' 10:00')))
const name = (one) => store.value(one.project, 'name')
const quote = (project, cents, day, more = {}) => {
  const id = create('document', { kind: 'quote', project, title: 'Quote', ...more })
  create('line', { document: id, role: 'item', text: 'All of it', price: cents, ...(more.billing === 'hourly' ? { minutes: 60 } : {}) })
  if (day) {
    on(day)
    giveOut(store, id, { today: day, now: time.now })
  }
  return id
}

const yes = (doc, price, day) => acceptQuote(store, doc, { billing: 'fixed', price, tasks: false }, day)

t.eq([leadsOf(store, TODAY), quotesOf(store, TODAY), sourcesOf(store)], [[], { out: { n: 0, cents: 0, old: 0 }, won: { n: 0, cents: 0 }, answered: 0, reply: null }, []], 'an empty file has nothing to say')

// ---- who has gone quiet ----
store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'Bank' }))
const bakery = addClient(store, { name: 'Smith Bakery', source: 'Referral' })
const menu = addLead(store, { name: 'Menu', client: { id: bakery }, expected: 90000 })
on('2027-01-06')
const shop = addLead(store, { name: 'Shop', client: { id: bakery }, expected: 500000 })
const poster = addLead(store, { name: 'Poster', client: { id: bakery } })
t.eq(leadsOf(store, TODAY).map((one) => [name(one), one.silent, one.worth, isQuiet(one)]), [['Menu', 16, { cents: 90000, sure: false }, true], ['Shop', 14, { cents: 500000, sure: false }, true], ['Poster', 14, null, true]], 'the longest silence stands first, from the day a lead was added')
on('2027-01-15')
create('activity', { kind: 'call', project: menu, text: 'Talked about paper', at: new Date(time.now).toISOString() })
t.eq(leadsOf(store, TODAY).map((one) => [name(one), one.silent]), [['Shop', 14], ['Poster', 14], ['Menu', 5]], 'a call ends the silence')
create('activity', { kind: 'follow-up', project: poster, text: 'Ask again', due: '2027-01-25' })
t.eq(leadsOf(store, TODAY).filter(isQuiet).map(name), ['Shop'], 'whoever has a next step is not forgotten')
const asked = quote(shop, 480000, '2027-01-16')
let one = leadsOf(store, TODAY).find((each) => name(each) === 'Shop')
t.eq([one.silent, one.worth, one.quote.doc.id === asked], [4, { cents: 480000, sure: true }, true], 'a quote is a word too, and says what it is worth')
create('message', { kind: 'paper', project: shop, to: 'a@smith.example', subject: 'Quote', state: 'failed', at: new Date(at('2027-01-18 10:00')).toISOString() })
t.eq(leadsOf(store, TODAY).find((each) => name(each) === 'Shop').silent, 4, 'an email that did not go out is none')
create('message', { kind: 'paper', project: shop, to: 'a@smith.example', subject: 'Quote', state: 'sent', at: new Date(at('2027-01-18 10:00')).toISOString(), doneAt: new Date(at('2027-01-18 10:01')).toISOString() })
t.eq(leadsOf(store, TODAY).find((each) => name(each) === 'Shop').silent, 2, 'one that did is')

// ---- how quotes went ----
quote(poster, 30000) // nobody has it yet
const hourly = quote(poster, 9000, '2027-01-17', { billing: 'hourly' })
t.eq(quotesOf(store, TODAY).out, { n: 2, cents: 480000, old: 0 }, 'a draft is not out, and an estimate by the hour is counted without a sum')
t.eq(quotesOf(store, TODAY).out.cents, stagesOf(store, TODAY)[1].amount, 'Home says the same sum')
t.eq(quotesOf(store, '2027-01-23').out.old, 1, 'after a week without an answer it says so')
t.eq(quotesOf(store, '2027-04-23').out.old, 2, 'and when it has run out')
declinePaper(store, hourly, '2027-01-19')
yes(asked, 480000, '2027-01-19')
t.eq(quotesOf(store, TODAY), { out: { n: 0, cents: 0, old: 0 }, won: { n: 1, cents: 480000 }, answered: 2, reply: { days: 3, n: 1 } }, 'what was answered: how much was won, and how long a yes took')
t.eq([quotesOf(store, '2028-01-05').won, quotesOf(store, '2028-01-05').answered, quotesOf(store, '2028-01-05').reply], [{ n: 0, cents: 0 }, 0, { days: 3, n: 1 }], 'the next year begins at nothing, and what was learned stays')
const more = addWork(store, { name: 'More', client: { id: bakery }, billing: 'fixed', price: 100000 })
yes(quote(more, 100000, '2027-01-19'), 100000, '2027-01-28')
t.eq(quotesOf(store, '2027-01-28').reply, { days: 6, n: 2 }, 'of two it is what lies between them')

// ---- where work comes from ----
set(more, { source: ' website ' })
const site = addWork(store, { name: 'Site', client: { id: bakery }, billing: 'fixed', price: 200000 })
set(site, { source: 'Website' })
const own = addWork(store, { name: 'Own', billing: 'hourly', rate: 6000 })
t.eq(sourcesOf(store).map((each) => [each.source, each.jobs, each.cents]), [['Website', 2, 0], ['Referral', 1, 0], ['', 1, 0]], 'before anything is billed it counts the jobs; a client says where from when the project does not, and capitals make no difference')
const work = unbilled(store).find((each) => each.key === shop)
const bill = addInvoice(store, { client: { id: bakery }, picks: [{ work, price: work.price.left, times: [] }] })
issue(store, bill, { today: '2027-01-29', now: time.now, name: 'Laptop' })
t.eq(sourcesOf(store).map((each) => [each.source, each.cents]), [['Referral', 480000], ['Website', 0], ['', 0]], 'then by what was billed')
t.eq(sourcesUsed(store), ['Website', 'Referral'], 'what was written before can be chosen again, each once, the newest first')
t.ok(own && !leadsOf(store, TODAY).some((each) => name(each) === 'Shop'), 'an accepted quote is no lead any more')

t.done()
