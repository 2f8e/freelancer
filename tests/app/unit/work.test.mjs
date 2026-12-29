// What the page "Projects" says of each project (src/parts/work-read.js): where it stands, what comes next, and what is not
// billed yet. It says the same as Home and as the page of the project, because it asks the same questions.
import { suite } from '../../lib/assert.mjs'
import { at, storeAt } from '../lib.mjs'
import { addInvoice, issue } from '../../../src/parts/bill-actions.js'
import { unbilled, workOn } from '../../../src/parts/bill-read.js'
import { addClient, addLead, addWork, finishProject, loseLead } from '../../../src/parts/crm-actions.js'
import { stagesOf } from '../../../src/parts/round-read.js'
import { worksOf } from '../../../src/parts/work-read.js'

const t = suite('work')
const time = { now: at('2027-01-20 10:00') }
const store = storeAt(time)
const TODAY = '2027-01-20'
const create = (type, fields) => store.tx('Add', (x) => x.create(type, fields))
const log = (project, day, minutes) => create('time', { project, projectName: 'x', day, minutes, billable: true, rate: 6000 })
const names = (...states) => worksOf(store, TODAY, ...states).map((one) => store.value(one.project, 'name'))
const of = (id) => worksOf(store, TODAY, 'open', 'done', 'lost').find((one) => one.project.id === id)

t.eq(worksOf(store, TODAY, 'open'), [], 'an empty file has none')
store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'Bank' }))
const client = addClient(store, { name: 'Smith Bakery', contact: 'Anna', email: 'a@smith.example' })
const zoo = addWork(store, { name: 'Zoo guide', client: { id: client }, billing: 'hourly', rate: 6000 })
const care = addWork(store, { name: 'Care', client: { id: client }, billing: 'hourly', rate: 6000 })
const album = addWork(store, { name: 'album', client: { id: client }, billing: 'hourly', rate: 6000 })
const lead = addLead(store, { name: 'Menu', client: { id: client } })
t.eq(names('open'), ['album', 'Care', 'Zoo guide'], 'where nothing asks for anything they stand by name, and a lead is not among them')
t.eq([of(care).stage, of(care).bill, of(care).next], ['work', 0, null], 'there is nothing to bill and nothing planned')

log(care, '2027-01-18', 60)
t.eq([of(care).stage, of(care).bill], ['work', 6000], 'work of this month goes on, and says what it comes to')
log(care, '2026-12-30', 120)
t.eq([of(care).stage, of(care).bill, names('open')], ['bill', 18000, ['Care', 'album', 'Zoo guide']], 'work of a month that is over wants an invoice, and stands first')
t.eq(of(care).bill, workOn(store, care).sum, 'it is what the page of the project says is not billed')

const call = create('activity', { kind: 'follow-up', project: zoo, text: 'Send the map', due: '2027-01-22' })
t.eq([of(zoo).next.id, names('open')], [call, ['Care', 'album', 'Zoo guide']], 'what is planned for later does not press')
store.tx('Edit', (x) => x.update(call, { due: '2027-01-20' }))
t.eq(names('open'), ['Zoo guide', 'Care', 'album'], 'what is due today does, before everything else')

const work = unbilled(store).find((one) => one.key === care)
const doc = addInvoice(store, { client: { id: client }, picks: [{ work, price: 0, times: work.entries.map((one) => one.id) }] })
store.tx('Edit', (x) => x.update(doc, { day: '2026-12-31', due: '2027-01-10' }))
issue(store, doc, { today: TODAY, now: time.now, name: 'Laptop' })
t.eq([of(care).stage, of(care).bill, of(care).invoice.id, of(care).late], ['owed', 0, doc, 10], 'billed, it waits for the money, and says for how long that is late')

log(album, '2027-01-19', 30)
finishProject(store, album)
loseLead(store, lead, 'Too expensive')
t.eq([names('done'), of(album).stage, of(album).bill, names('lost'), of(lead).stage], [['album'], 'bill', 3000, ['Menu'], null], 'what is finished and not billed says so, and what was lost is in no stage')
for (const { id, projects } of stagesOf(store, TODAY)) for (const { project } of projects) if (id !== 'lead' && id !== 'quote') t.eq(of(project.id).stage, id, 'Home and the list put ' + store.value(project, 'name') + ' in the same place')
t.done?.()
