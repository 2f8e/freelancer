// Clients, leads, projects, notes and follow-ups: what is read (crm-read.js), what changes them (crm-actions.js) and how
// days and amounts are written and read (crm-words.js).
import { at, storeAt } from '../lib.mjs'
import { suite } from '../../lib/assert.mjs'
import { serializeData } from '../../../src/core/format.js'
import { addClient, addContact, addFollowUp, addLead, addNote, addWork, backToLead, finishProject, loseLead, removeClient, removeWork, reopenProject, setBilling, setDone, startWork } from '../../../src/parts/crm-actions.js'
import { clientOf, clientsByUse, contactOf, contactsOf, feedOf, lastTouch, needsCount, needsYou, projectsIn, stateOf, tracesOf } from '../../../src/parts/crm-read.js'
import { addDays, agoWords, amount, dayWords, daysBetween, dueWords, pastWords, readAmount, readDays, readDue, readEmail } from '../../../src/parts/crm-words.js'

const t = suite('crm')
const refused = (run) => {
  try {
    run()
    return null
  } catch (err) {
    return err.code
  }
}

// ---- days, as they are typed and shown. 2027-01-15 is a Friday ----
const TODAY = '2027-01-15'
const due = (text) => readDue(text, TODAY).value || null
t.eq(['today', 'Tomorrow', 'next week', 'in 3 days', '+2w', '+10d'].map(due), ['2027-01-15', '2027-01-16', '2027-01-22', '2027-01-18', '2027-01-29', '2027-01-25'], 'days are said as people say them')
t.eq(['mon', 'Thursday', 'fri', 'friday'].map(due), ['2027-01-18', '2027-01-21', '2027-01-22', '2027-01-22'], 'a weekday is the next one, and never today')
t.eq(['jan 20', '20 jan', 'January 20', 'jan 8', 'jan 8 2027', 'feb 29 2028', '2027-02-03', '2027-2-3'].map(due), ['2027-01-20', '2027-01-20', '2027-01-20', '2028-01-08', '2027-01-08', '2028-02-29', '2027-02-03', '2027-02-03'], 'a day without a year is the next one there is')
t.eq(['', 'soon', '3', 'm', 'ma', '1/8', 'feb 30', 'feb 30 2027', '2027-02-30', 'jan', 'jan 8 27', 'mon tue'].map(due), Array(12).fill(null), 'what is no day, or could be two, is refused')
const days = Array.from({ length: 800 }, (_, i) => addDays('2026-06-01', i))
t.eq(days.filter((day) => due(dayWords(day, TODAY)) !== day), [], 'every day can be read back as it is shown')
t.eq([dayWords('2027-01-20', TODAY), dayWords('2027-01-08', TODAY), dayWords('2028-01-08', TODAY)], ['Wed, Jan 20', 'Fri, Jan 8, 2027', 'Sat, Jan 8, 2028'], 'with its weekday, and the year where it could be mistaken')
t.eq(['2027-01-15', '2027-01-16', '2027-01-14', '2027-01-03', '2027-01-20'].map((day) => dueWords(day, TODAY)), ['today', 'tomorrow', '1 day late', '12 days late', 'Wed, Jan 20'], 'how far off it is')
t.eq([agoWords(TODAY, TODAY), agoWords('2027-01-14', TODAY), agoWords('2027-01-01', TODAY)], ['today', 'yesterday', '14 days ago'], 'and how long ago')
t.eq([pastWords('2027-01-08', TODAY), pastWords('2026-12-24', TODAY)], ['Fri, Jan 8', 'Thu, Dec 24, 2026'], 'a day that is over needs its year only when it was another one')
t.eq([daysBetween('2027-03-13', '2027-03-15'), addDays('2027-12-31', 1)], [2, '2028-01-01'], 'a change of the clocks is no day more or less')

// ---- amounts, addresses, numbers of days ----
t.eq([amount(480000), amount(9050), amount(480000, 'EUR'), amount(1200, 'CAD')], ['$4,800', '$90.50', '\u20ac4,800', 'CA$12'], 'amounts are short')
t.eq([0, 9050, 480000, 123456789].flatMap((cents) => ['USD', 'EUR', 'CAD', 'AUD', 'CHF'].filter((code) => readAmount(amount(cents, code)).value !== cents)), [], 'and can be read back in every currency')
t.eq([readAmount('about 5').value, readEmail('anna@smith.example').value, readEmail('anna').value, readEmail('a b@c.d').value, readDays('14 days').value, readDays('x').value], [undefined, 'anna@smith.example', undefined, undefined, 14, undefined], 'what cannot be understood is refused')

// ---- a lead, from the first call to the end ----
const time = { now: at('2027-01-15 09:00') }
const later = (n) => (time.now += n * 86400000)
const store = storeAt(time)
const v = (id, field) => store.value(store.get(id), field)
const shop = addLead(store, { name: 'Online shop', client: { create: 'Smith Bakery' }, person: 'Anna', asked: 'Sell bread online', expected: 480000, followUp: '2027-01-18' })
const smith = v(shop, 'customer')
t.eq([v(smith, 'name'), store.value(contactOf(store, store.get(shop)), 'name'), stateOf(store, store.get(shop)), clientOf(store, store.get(shop)).id], ['Smith Bakery', 'Anna', 'lead', smith], 'a lead brings its client and the person along')
store.undo()
t.eq([store.list('project').length, store.list('customer').length, store.list('contact').length, store.list('activity').length], [0, 0, 0, 0], 'in one step of undo')
store.redo()
t.eq([needsYou(store, time.now).due.length, needsYou(store, time.now).quiet.length, needsYou(store, time.now).coming.length, needsCount(store, time.now)], [0, 0, 1, 0], 'nothing has to be done before the day that was set')
later(3)
t.eq([needsYou(store, time.now).due.map((rec) => rec.id).length, needsCount(store, time.now)], [1, 1], 'on that day it needs somebody')
const [step] = needsYou(store, time.now).due
setDone(store, step.id, true, time.now)
t.eq([needsYou(store, time.now).due.length, needsYou(store, time.now).quiet.map((rec) => rec.id)], [0, [shop]], 'when it is done, the lead has no next step, and that is said')
later(5)
t.eq(lastTouch(store, store.get(shop)), '2027-01-18', 'the last time somebody was in touch is the follow-up that was done')
addNote(store, { type: 'project', id: shop }, { kind: 'call', text: 'She wants to see a price' }, time.now)
addFollowUp(store, { type: 'project', id: shop }, { due: '2027-01-30', text: 'Send the price' })
t.eq([lastTouch(store, store.get(shop)), feedOf(store, { type: 'project', id: shop }).open.length, feedOf(store, { type: 'project', id: shop }).past.map((rec) => store.value(rec, 'kind'))], ['2027-01-23', 1, ['call', 'follow-up']], 'what was said and what is planned stand together, the newest first')
t.eq(feedOf(store, { type: 'customer', id: smith }).past.length, 2, 'and with the client as well')
store.tx('Rate', (tx) => tx.update(smith, { rate: 9500 }))
startWork(store, shop)
t.eq([stateOf(store, store.get(shop)), v(shop, 'rate'), projectsIn(store, 'open').length], ['open', 9500, 1], 'work begins at the usual rate of the client')
finishProject(store, shop)
t.eq([stateOf(store, store.get(shop)), v(shop, 'archived')], ['done', true], 'a finished project is out of the way in Time too')
reopenProject(store, shop)
backToLead(store, shop)
t.eq([stateOf(store, store.get(shop)), v(shop, 'archived')], ['lead', false], 'and each step can be taken back later')
t.eq(loseLead(store, shop, { why: 'Too expensive', again: '2027-06-01' }, time.now), 1, 'a lost lead settles what was planned for it')
t.eq([stateOf(store, store.get(shop)), v(shop, 'lost'), needsCount(store, time.now), feedOf(store, { type: 'project', id: shop }).open.map((rec) => store.value(rec, 'due'))], ['lost', 'Too expensive', 0, ['2027-06-01']], 'it says why, and asks again only when that was wanted')
store.undo()
t.eq([stateOf(store, store.get(shop)), feedOf(store, { type: 'project', id: shop }).open.length], ['lead', 1], 'in one step of undo')

// ---- what Time does to a project ----
const put = (fields) => store.tx('x', (tx) => tx.update(shop, fields))
const states = [['open', false], ['open', true], ['lead', true], ['done', false], ['lost', false], ['lost', true]].map(([state, archived]) => {
  put({ state, archived })
  return stateOf(store, store.get(shop))
})
t.eq(states, ['open', 'done', 'lost', 'open', 'open', 'lost'], 'what was put away or brought back there counts here')
put({ state: 'lead', archived: false })

// ---- projects without a lead, and clients ----
const site = addWork(store, { name: 'Website', client: { id: smith } })
const logo = addWork(store, { name: 'Logo', billing: 'fixed', price: 90000, client: { create: 'Jones' } })
t.eq([v(site, 'rate'), v(logo, 'billing'), v(logo, 'price'), store.get(logo).rate], [9500, 'fixed', 90000, undefined], 'a project takes the usual rate, unless it has a fixed price')
setBilling(store, logo, 'hourly')
t.eq([v(logo, 'billing'), v(logo, 'price')], ['hourly', null], 'the price goes when it is billed by the hour')
t.eq(clientsByUse(store).map((rec) => store.value(rec, 'name')), ['Jones', 'Smith Bakery'], 'the client with the newest work comes first')
const lee = addClient(store, { name: 'Lee & Co', contact: 'Kim', email: 'kim@lee.example', address: '5 Hill Rd' })
t.eq([contactsOf(store, lee).map((rec) => [store.value(rec, 'name'), store.value(rec, 'email')]), v(lee, 'email')], [[['Kim', 'kim@lee.example']], null], 'the address of a person is kept with the person')
t.eq(v(addClient(store, { name: 'Solo', email: 'solo@example.org' }), 'email'), 'solo@example.org', 'and without a person with the client')
const before = store.version
t.eq([() => addLead(store, {}), () => addClient(store, { name: '' }), () => addContact(store, { id: lee }, {}), () => addNote(store, null, { text: '' }, time.now), () => addFollowUp(store, null, {}), () => startWork(store, 'p_none'), () => setDone(store, lee, true, time.now)].map(refused), ['E_VALIDATION', 'E_VALIDATION', 'E_VALIDATION', 'E_VALIDATION', 'E_VALIDATION', 'E_NOT_FOUND', 'E_NOT_FOUND'], 'mistakes are refused')
t.eq(store.version, before, 'and change nothing')
removeWork(store, logo)
t.eq([store.get(logo), store.list('customer').length], [undefined, 4], 'a deleted project leaves its client')

// ---- a client goes ----
const spent = store.tx('Time', (tx) => tx.create('time', { project: site, projectName: 'Website', customerName: 'Smith Bakery', note: 'for Anna', day: '2027-01-20', minutes: 60 }))
addNote(store, { type: 'customer', id: smith }, { text: 'Anna is moving house' }, time.now)
const old = addContact(store, { id: smith }, { name: 'Bertha Former', phone: '555 77' })
store.tx('Delete contact', (tx) => tx.remove(old))
t.eq(tracesOf(store, smith), { projects: 2, contacts: 1, notes: 1, projectNotes: 3, times: 1 }, 'what a client leaves behind can be said before')
const text = () => serializeData(store.data())
const dropped = addLead(store, { name: 'Bakery flyer', client: { id: smith }, asked: 'For the opening' })
addNote(store, { type: 'project', id: dropped }, { text: 'Ask Bertha about paper' }, time.now)
const task = store.tx('Add task', (tx) => tx.create('task', { project: dropped, name: 'Bakery drawing' }))
const early = store.tx('Time', (tx) => tx.create('time', { project: dropped, projectName: 'Bakery flyer', customerName: 'Smith Bakery', note: 'called Anna', day: '2027-01-21', minutes: 30 }))
const struck = store.tx('Time', (tx) => tx.create('time', { project: site, projectName: 'Website', customerName: 'Smith Bakery', note: 'Anna, by mistake', day: '2027-01-21', minutes: 5 }))
const loose = store.tx('Time', (tx) => tx.create('time', { customerName: 'Smith Bakery', projectName: 'Long gone', day: '2026-01-21', minutes: 45 }))
const other = addWork(store, { name: 'Namesake', client: { create: 'Smith Bakery' } })
const theirs = store.tx('Time', (tx) => tx.create('time', { project: other, customerName: 'Smith Bakery', day: '2027-01-21', minutes: 15 }))
store.tx('Delete time', (tx) => tx.remove(struck))
removeWork(store, dropped)
removeClient(store, smith)
t.eq([store.get(smith), contactsOf(store, smith).length, v(site, 'customer'), v(spent, 'customerName')], [undefined, 0, null, 'Smith Bakery'], 'a deleted client takes the contacts along; projects and time stay')
t.ok(text().includes('Bertha Former') && text().includes('Anna is moving house'), 'and can be brought back, so all of it is still in the file')
store.undo()
t.eq([v(site, 'customer'), contactsOf(store, smith).length], [smith, 1], 'Undo brings the client back to the projects')
removeClient(store, smith, { projects: true, erase: true })
t.eq([v(theirs, 'customerName'), store.value(clientOf(store, store.get(other)), 'name')], ['Smith Bakery', 'Smith Bakery'], 'another client who has the same name is left alone')
removeClient(store, v(other, 'customer'), { projects: true, erase: true })
t.eq(['Smith', 'Anna', 'Bertha', '555 77', 'Sell bread', 'She wants', 'Website', 'Bakery flyer', 'the opening', 'about paper', 'Bakery drawing', 'by mistake'].filter((word) => text().includes(word)), [], 'whoever is erased is not in the file any more, not even as something deleted')
t.eq([[spent, early, loose].map((id) => v(id, 'minutes')), store.list('project').length, store.get(dropped), store.get(task), store.get(struck)], [[60, 30, 45], 0, undefined, undefined, undefined], 'the hours stay, and nothing that was deleted before came back')
store.undo()
store.undo()
t.eq([v(smith, 'name'), v(site, 'customer'), v(spent, 'note'), contactsOf(store, smith).length], ['Smith Bakery', smith, 'for Anna', 1], 'until the page is closed, Undo brings it all back')
t.done()
