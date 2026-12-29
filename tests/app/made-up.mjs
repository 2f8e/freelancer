// A made-up business for the pictures (tests/app/screenshots.mjs): half a year of a freelancer, written with the same functions the pages use,
// so that its papers, sums and states belong together. It ends at NOW, and is the same every time.
import { createClock } from '../../src/core/clock.js'
import { emptyData } from '../../src/core/format.js'
import { createStore } from '../../src/core/store.js'
import { SCHEMA } from '../../src/core/version.js'
import { addInvoice, addPayment, issue } from '../../src/parts/bill-actions.js'
import { unbilled } from '../../src/parts/bill-read.js'
import { addBoard } from '../../src/parts/board-home.js'
import { addClient, addFollowUp, addLead, addNote, addWork, finishProject } from '../../src/parts/crm-actions.js'
import { putMail, settleMail } from '../../src/parts/mail-actions.js'
import { acceptPlan, acceptQuote, addExtra, addLine, addQuote, addSpec, agreeSpec, giveOut } from '../../src/parts/paper-actions.js'
import { linesOf } from '../../src/parts/paper-read.js'
import { keepLink } from '../../src/parts/pay.js'
import { receiptPath } from '../../src/parts/receipt.js'
import { addRepeat, makeNext } from '../../src/parts/repeat-actions.js'
import { keepSaved, keepTemplate } from '../../src/parts/saved-actions.js'
import { addExpense } from '../../src/parts/spend-actions.js'
import { finishTask, logTime, startTimer } from '../../src/parts/time-actions.js'

export const ZONE = 'America/New_York'
export const TODAY = '2027-06-09' // a Wednesday
export const NOW = Date.parse(TODAY + 'T15:20:00-04:00')
export const LINK = 'https://buy.stripe.com/7sYcN5eVw2Kd1RK4gg'
const HOUR = 3600000
const noon = (day) => Date.parse(day + 'T12:00:00-04:00')
const plus = (day, n) => new Date(noon(day) + n * 24 * HOUR).toISOString().slice(0, 10)
const weekday = (day) => new Date(noon(day)).getUTCDay()

/** → { data, ids }: what goes into a file, and the ids the pictures open. */
export function business() {
  process.env.TZ = ZONE // the days of entries are those of this place
  let ms = noon('2027-01-04')
  let seed = 7
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now: () => ms, client: 'pics' }), now: () => ms, rand })
  /** From here on it is that day, about noon. */
  const on = (day) => {
    arrive(day)
    if (noon(day) > NOW || noon(day) < ms - 24 * HOUR) throw new Error('the made-up business goes back in time: ' + day)
    ms = noon(day)
    return day
  }
  const later = [] // money that is still to come: { day, doc, way }
  /** What clients paid until that day is entered on the day it came. */
  function arrive(till) {
    for (const one of later.filter(({ day }) => day <= till).sort((a, b) => (a.day < b.day ? -1 : 1))) {
      later.splice(later.indexOf(one), 1)
      ms = Math.max(ms, noon(one.day))
      addPayment(store, one.doc, { day: one.day, amount: v(store.list('version', { where: { document: one.doc } })[0].id, 'copy').totals.total, way: one.way || 'Bank transfer' })
    }
  }
  const tx = (fn) => store.tx('Made up', fn)
  const v = (id, field) => store.value(store.get(id), field)
  const ids = {}

  // ---- the business and what it sells ----
  tx((t) => t.update('ws', {
    name: 'Swift Studio', address: '12 Harbour Lane\nPortland, ME 04101', email: 'hello@swift.example', phone: '207 555 0100', website: 'swift.example', howToPay: 'Bank transfer: First Harbor Bank, account 0123 4567\nPlease give the number of the invoice.',
    quoteTerms: 'Half when we begin, the rest on delivery. Two rounds of changes are included.', weekStart: 1, weekMinutes: 1920, taxSystem: 'us', taxYears: { 2027: { expected: 5800000 } },
  }))
  for (const [text, detail, price, more] of [
    ['Page, designed and built', 'For phones, tablets and computers', 48000, { minutes: 360, unit: 'page' }], ['Logo', 'Three drafts, two rounds of changes', 95000, { minutes: 600 }], ['Photo, retouched', null, 1800, { minutes: 15, unit: 'photo' }],
    ['Care for a website', 'Updates, backups and small changes', 9500, { hourly: true }], ['Domain', 'Registered in your name', 2500, { unit: 'year', untaxed: true }], ['Workshop', 'Half a day, on site', 65000, { minutes: 240 }],
  ]) keepSaved(store, 'item', { text, detail, price, ...more })
  keepSaved(store, 'text', { text: 'What is not included', detail: 'Hosting, texts and photos are not part of this price. I am glad to find somebody for them.' })

  const [bakery, cycles, lumen, fern] = [['Harbor Bakery', 'Anna Berg', 'anna', 'Referral', '4 Mill Lane\nPortland, ME 04102'], ['Northwind Cycles', 'Tom Reyes', 'tom', 'Event', '88 Canal Street\nBath, ME 04530'], ['Lumen Architects', 'Priya Nair', 'priya', 'Website', '210 Congress Street\nPortland, ME 04101'], ['Field & Fern', 'Jo Park', 'jo', 'Referral', '7 Orchard Road\nCamden, ME 04843']]
    .map(([name, contact, mail, source, address]) => addClient(store, { name, contact, email: mail + '@' + name.toLowerCase().replace(/ & /, '-').split(' ')[0] + '.example', source, address }))
  Object.assign(ids, { bakery, lumen })

  // ---- papers ----
  let series = null
  let sent = 0
  const device = { id: 'laptop', name: 'Laptop' }
  /** An email with a paper that went out and arrived. */
  const mailed = (day, client, subject) => {
    const [person] = store.children(client, 'contact')
    let id = null
    return [(t, version, serial) => void (id = putMail(t, store, version, { toName: v(person.id, 'name'), to: v(person.id, 'email'), subject: subject.replace('#', serial || ''), text: 'Hi ' + v(person.id, 'name').split(' ')[0] + ',\n\nplease find it attached.\n\nKind regards\nSwift Studio' }, { device, now: ms })), () => settleMail(store, id, { state: 'sent', service: 'SMTP2GO', answer: 'id-' + ++sent, at: ms })]
  }
  const send = (day, doc, client, subject) => {
    on(day)
    const [also, arrived] = mailed(day, client, subject)
    const version = giveOut(store, doc, { today: day, now: ms, also })
    arrived()
    return version
  }
  const bill = (day, doc, client) => {
    on(day)
    const [also, arrived] = mailed(day, client, 'Invoice #: ' + (v(doc, 'title') || ''))
    const got = issue(store, doc, { today: day, now: ms, series, name: 'Laptop', also })
    series = got.series
    arrived()
    return got.version
  }
  /** An invoice for all or a part of what a project has to bill. */
  const invoice = (day, client, project, { price = 0, time = true, detail = 'task' } = {}) => {
    on(day)
    const work = unbilled(store).find((one) => one.project === project)
    const doc = addInvoice(store, { client: { id: client }, picks: [{ work, price, times: time ? work.entries.filter((one) => one.usual).map((one) => one.id) : [], expenses: work.expenses.map((one) => one.id) }], detail })
    return { doc, version: bill(day, doc, client) }
  }
  /** A quote with items, [text, detail, price, minutes, optional], and what they answered. */
  const quote = (day, project, client, items, answer = null, from = null) => {
    on(day)
    const doc = addQuote(store, from ? { from } : { project: { id: project }, billing: 'fixed' })
    const lines = linesOf(store, doc).filter((line) => v(line.id, 'role') === 'item')
    tx((t) => items.forEach(([text, detail, price, minutes, optional = false], i) => {
      const fields = { text, detail, price, minutes, optional }
      if (lines[i]) t.update(lines[i].id, fields)
    }))
    for (const [text, detail, price, minutes, optional = false] of items.slice(lines.length)) {
      const id = addLine(store, doc, 'item') // above the terms
      tx((t) => t.update(id, { text, detail, price, minutes, optional }))
    }
    send(day, doc, client, 'Quote: ' + v(doc, 'title'))
    if (answer) {
      on(answer)
      const plan = acceptPlan(store, doc, answer)
      acceptQuote(store, doc, { picked: plan.items.map((one) => one.id), billing: plan.billing, price: plan.price, rate: plan.rate, budget: plan.budget }, answer)
    }
    return doc
  }

  // ---- time: one or more pieces on every working day ----
  const plans = [] // which work was done from day to day. `most`: minutes of it on one day
  const worked = (project, from, till, share, notes, tasks = null, most = 999) => plans.push({ project, from, till, share, notes, tasks, most })
  let logged = '2027-01-03'
  const log = (till) => {
    for (let day = plus(logged, 1); day <= till; day = plus(day, 1)) {
      if ([0, 6].includes(weekday(day)) || (rand() < 0.06 && day < plus(TODAY, -14))) continue
      const mine = plans.filter((one) => one.from <= day && day <= one.till)
      const all = mine.reduce((sum, one) => sum + one.share, 0)
      if (!mine.length) continue
      arrive(day)
      ms = Math.max(ms, noon(day))
      let at = Date.parse(day + 'T09:00:00-04:00') + Math.floor(rand() * 5) * 300000
      const hoursToday = 5 + rand() * 2.2
      for (const one of mine) {
        const minutes = Math.min(one.most, Math.max(20, Math.round((hoursToday * 60 * one.share) / all / 5) * 5))
        const n = Math.floor(rand() * one.notes.length)
        const task = one.tasks ? one.tasks()[n % one.tasks().length] : undefined
        if (day === TODAY && at + minutes * 60000 > NOW - 2 * HOUR) break
        logTime(store, { project: one.project, task, note: one.notes[n], from: at, till: at + minutes * 60000, ...(one.notes[n].startsWith('Call') ? { billable: false } : {}) })
        at += minutes * 60000 + (1 + Math.floor(rand() * 5)) * 600000
      }
    }
    logged = till
  }
  const tasksOf = (project) => () => store.children(project, 'task').filter((one) => !v(one.id, 'archived')).map((one) => one.id)

  // ---- January to March: a brochure and the first months of care ----
  const menu = addWork(store, { name: 'Menu and signs', client: { id: bakery }, billing: 'fixed', price: 380000, budget: 2700 })
  const care = addWork(store, { name: 'Website care', client: { id: cycles }, billing: 'hourly', rate: 9500 })
  ids.care = care
  worked(menu, '2027-01-04', '2027-02-12', 3, ['Drafts', 'Layout', 'Print files', 'Call with Anna'])
  worked(care, '2027-01-04', TODAY, 1, ['Updates', 'New prices', 'Backups', 'Bike pages'], null, 45)
  addExpense(store, { day: on('2027-01-08'), amount: 5999, payee: 'Adobe', text: 'Creative Cloud', category: 'Software', way: 'Card' })
  const plan = addRepeat(store, { client: { id: cycles }, project: care, lines: [{ role: 'item', text: 'Website care', detail: null, quantity: null, unit: null, price: 95000, untaxed: false }], first: '2027-01-15', unit: 'month', every: 1, covers: 'next', minutes: 600, rate: 9500 })
  tx((t) => t.update(plan, { until: '2027-12-31' }))
  addRepeat(store, { client: { id: lumen }, title: 'Hosting', lines: [{ role: 'item', text: 'Hosting', detail: 'With daily backups', quantity: null, unit: null, price: 36000, untaxed: false }], first: '2027-09-01', unit: 'year', every: 1, covers: 'next' })
  const month = (day, paid) => {
    log(plus(day, -1))
    on(day)
    const doc = makeNext(store, plan, day)
    bill(day, doc, cycles)
    if (paid) later.push({ day: paid, doc })
    return doc
  }
  const spend = (day, amount, payee, text, category, more = {}) => {
    log(day)
    const file = more.paper !== false && [receiptPath({ day, payee, text, category, amount }, 'scan.pdf')].flat().join('/')
    const { paper, ...rest } = more
    addExpense(store, { day: on(day), amount, payee, text, category, way: 'Card', ...rest, receipts: file ? [{ path: file, name: 'scan.pdf', size: 48000 + amount }] : [] })
  }
  month('2027-01-15', '2027-01-27')
  spend('2027-01-21', 18600, 'Print Works', 'Proofs of the menu', 'Materials', { project: menu, billable: true })
  spend('2027-02-05', 5999, 'Adobe', 'Creative Cloud', 'Software')

  const garden = addWork(store, { name: 'Garden guide', client: { id: fern }, billing: 'fixed', price: 290000, budget: 2100 })
  worked(garden, '2027-02-01', '2027-03-19', 2, ['Texts', 'Plant pages', 'Drawings'])

  // The rebranding of the architects: from the first call to the invoice
  log('2027-02-08')
  const brand = addLead(store, { name: 'Brand refresh', client: { id: lumen }, asked: 'A calmer look for the office, before the move in May.', expected: 900000, source: 'Website' })
  month('2027-02-15', '2027-03-02')
  { const { doc } = invoice('2027-02-16', bakery, menu, { price: 380000, detail: 'one' }); later.push({ day: '2027-03-01', doc, way: 'Check' }) }
  on('2027-02-17')
  finishProject(store, menu)
  quote('2027-02-18', brand, lumen, [['Logo', 'Three drafts, two rounds of changes', 240000, 1500], ['Stationery and signs', 'Cards, letters, the plate at the door', 260000, 1200], ['Website in the new look', 'Six pages', 460000, 2400]], '2027-02-24')
  worked(brand, '2027-02-25', '2027-05-21', 4, ['Drafts', 'Round of changes', 'Type and colours', 'Call with Priya', 'Pages'], tasksOf(brand))
  { const { doc } = invoice('2027-02-25', lumen, brand, { price: 480000, time: false, detail: 'one' }); later.push({ day: '2027-03-10', doc }) }
  spend('2027-03-04', 5999, 'Adobe', 'Creative Cloud', 'Software')
  month('2027-03-15', '2027-03-29')
  spend('2027-03-18', 24900, 'Letterpress Co.', 'Samples of paper', 'Materials', { project: brand, billable: true })
  { const { doc } = invoice('2027-03-22', fern, garden, { price: 290000, detail: 'one' }); later.push({ day: '2027-04-06', doc, way: 'Check' }) }
  finishProject(store, garden)

  // The shop of the bakery: a spec, a quote, a deposit, tasks, a board
  log('2027-03-22')
  const shop = addLead(store, { name: 'Online shop', client: { id: bakery }, asked: 'Orders for the next morning, until 6 pm. She wants to change the products herself.', expected: 750000, source: 'Referral' })
  ids.shop = shop
  addNote(store, { type: 'project', id: shop }, { kind: 'call', text: 'Anna wants to begin with bread and cakes, coffee can come later.' }, ms)
  log('2027-03-24')
  on('2027-03-24')
  const spec = addSpec(store, { project: { id: shop } })
  tx((t) => {
    for (const line of linesOf(store, spec)) t.remove(line.id)
    for (const one of [{ role: 'heading', text: 'Goal' }, { role: 'text', text: 'People order in the evening and pick it up **before 9 am**. The bakery sees one list each morning.' }, { role: 'heading', text: 'What you get' }, { role: 'item', text: 'Shop for bread and cakes', detail: 'Products, basket, checkout', minutes: 2400 }, { role: 'item', text: 'Photos of 24 products', detail: 'Taken in the bakery, retouched', minutes: 720 }, { role: 'item', text: 'Introduction for the team', detail: 'Half a day', minutes: 240 }, { role: 'heading', text: 'Not included' }, { role: 'text', text: 'Delivery, and an app.' }]) t.create('line', { document: spec, ...one })
  })
  send('2027-03-25', spec, bakery, 'Spec: Online shop')
  on('2027-03-29')
  agreeSpec(store, spec, '2027-03-29')
  ids.quote = quote('2027-03-30', shop, bakery, [['Shop for bread and cakes', 'Products, basket, checkout', 480000, 2400], ['Photos of 24 products', 'Taken in the bakery, retouched', 145000, 720], ['Introduction for the team', 'Half a day', 65000, 240], ['Newsletter sign-up', 'With a first letter', 48000, 300, true]], '2027-04-02', spec)
  { const { doc } = invoice('2027-04-02', bakery, shop, { price: 345000, time: false, detail: 'one' }); later.push({ day: '2027-04-12', doc, way: 'Stripe' }) }
  worked(shop, '2027-04-05', TODAY, 3, ['Product pages', 'Checkout', 'Photos', 'Call with Anna', 'Basket'], tasksOf(shop), 75)
  spend('2027-04-06', 5999, 'Adobe', 'Creative Cloud', 'Software')
  spend('2027-04-09', 12800, 'Camera Hire', 'Lights for the photos', 'Equipment', { project: shop, billable: true })
  on('2027-04-14')
  tx((t) => t.create('tax', { year: 2027, day: '2027-04-14', amount: 340000 }))
  month('2027-04-15', '2027-04-30')

  const board = addBoard(store, { name: 'Online shop', project: shop })
  ids.board = board
  const [todo, doing, done] = store.children(board, 'list').map((one) => one.id)
  tx((t) => {
    const labels = Object.fromEntries([['Design', 'purple'], ['Build', 'blue'], ['Photos', 'orange'], ['Bug', 'red']].map(([name, color]) => [name, t.create('label', { name, color })]))
    const card = (list, title, { label, checks = [], ...more } = {}) => {
      const id = t.create('card', { list, title, ...(label ? { labels: [labels[label]] } : {}), ...more })
      checks.forEach(([text, is]) => t.create('check', { card: id, text, done: is }))
      return id
    }
    card(todo, 'Opening hours on the checkout', { label: 'Build', due: '2027-06-14', estimate: 2 })
    card(todo, 'Introduction for the team', { due: '2027-06-28', estimate: 4 })
    card(todo, 'Texts for the order emails', { label: 'Design', estimate: 2 })
    card(todo, 'Test on an old phone', { label: 'Build', estimate: 1 })
    ids.card = card(doing, 'Checkout', { label: 'Build', due: '2027-06-11', estimate: 8, cover: 'blue', desc: 'Pick-up only, **no delivery**. The last order for the next morning is at 6 pm.\n\n- Card or on collection\n- The bakery gets one list at 6:05 pm', checks: [['Pick a time', true], ['Pay by card', true], ['Order email', false], ['List for the bakery', false]] })
    card(doing, 'Photos of the cakes', { label: 'Photos', due: '2027-06-08', estimate: 4, checks: [['Taken', true], ['Retouched', false]] })
    card(done, 'Product pages', { label: 'Build', done: true, doneAt: '2027-05-20T15:00:00.000Z' })
    card(done, 'Photos of the bread', { label: 'Photos', done: true, doneAt: '2027-05-07T15:00:00.000Z' })
    card(done, 'Colours and type', { label: 'Design', done: true, doneAt: '2027-04-22T15:00:00.000Z', cover: 'purple' })
  })
  addBoard(store, { name: 'Ideas for my own site' })

  // More work: a system for the cycles, and extra work for the shop
  spend('2027-05-05', 5999, 'Adobe', 'Creative Cloud', 'Software')
  const booking = addWork(store, { name: 'Booking system', client: { id: cycles }, billing: 'hourly', rate: 11000, budget: 4800, due: '2027-08-13' })
  ids.booking = booking
  worked(booking, '2027-05-10', TODAY, 3, ['Calendar', 'Reminders', 'Workshop slots', 'Call with Tom'])
  spend('2027-05-12', 8450, 'Railway', 'Train to Bath', 'Travel', { project: booking, billable: true })
  month('2027-05-17', '2027-06-04')
  log('2027-05-18')
  on('2027-05-18')
  const extra = addExtra(store, shop, { text: 'Gift vouchers', detail: 'To buy and to redeem in the shop', price: 90000, minutes: 480 })
  send('2027-05-18', extra, bakery, 'Quote: Gift vouchers')
  on('2027-05-20')
  { const more = acceptPlan(store, extra, '2027-05-20'); acceptQuote(store, extra, { picked: more.items.map((one) => one.id), billing: more.billing, price: more.price, budget: more.budget }, '2027-05-20') }
  const first = store.children(shop, 'task').find((one) => v(one.id, 'name').startsWith('Photos'))
  tx((t) => t.update(shop, { due: '2027-07-02' }))
  // the last part of the rebranding: it is late now
  { const { doc, version } = invoice('2027-05-21', lumen, brand, { price: 480000, detail: 'one', time: false }); ids.late = doc; keepLink(store, version, { id: 'plink_1', url: LINK, cents: v(version, 'copy').totals.total }, true) }
  finishProject(store, brand)

  // ---- who asks for work ----
  log('2027-05-31')
  const lead = (name, client, asked, expected, source, followUp) => addLead(store, { name, client: { id: client }, asked, expected, source, followUp })
  ids.lead = lead('Seasonal campaign', fern, 'A landing page and three newsletters, in time for the autumn plants.', 320000, 'Referral', TODAY)
  addNote(store, { type: 'project', id: ids.lead }, { kind: 'call', text: 'Jo has the photos already, and needs it by the end of August.' }, ms)
  const signup = lead('Workshop sign-up', cycles, 'A form that takes payments for the repair classes.', 240000, 'Event')
  quote('2027-06-01', signup, cycles, [['Form with payments', 'For classes with a fixed number of places', 180000, 960], ['List of who comes', 'To print, or on a phone', 60000, 300]])
  keepTemplate(store, ids.quote, 'Small shop')

  // ---- June ----
  month('2027-06-01', null)
  { const { doc, version } = invoice('2027-06-02', cycles, booking); ids.open = doc; keepLink(store, version, { id: 'plink_2', url: LINK.replace(/\w{6}$/, '8Yt2wQ'), cents: v(version, 'copy').totals.total }, true) }
  spend('2027-06-03', 5999, 'Adobe', 'Creative Cloud', 'Software')
  finishTask(store, first.id, true)
  log('2027-06-04')
  on('2027-06-04')
  lead('Studio guide', lumen, 'How the new look is used, as a small website.', 520000, 'Repeat client', '2027-06-15')
  lead('Label design', bakery, null, 90000, 'Event')
  spend('2027-06-07', 14200, 'Fern Prints', 'Cards for the opening', 'Materials', { paper: false })

  addFollowUp(store, { type: 'project', id: booking }, { text: 'Ask Tom about the holidays in July', due: '2027-06-11' })

  // ---- today ----
  log(TODAY)
  ms = NOW - 47 * 60000
  startTimer(store, { project: shop, task: tasksOf(shop)()[0], note: 'Checkout' }, ms)
  ms = NOW
  return { store, data: store.data(), ids }
}
