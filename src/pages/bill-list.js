// Invoices in lists: all of them under Finance with what is not billed yet, those of one project as its last step, and
// those of a client.
import { billState, bookOf, cameIn, invoiceOf, invoicesFor, invoicesOn, moneyOf, owed, remindedAt, troubles, unbilled, workByClient, workOn, worthBilling } from '../parts/bill-read.js'
import { nameOf } from '../parts/crm-read.js'
import { projectsBilled } from '../parts/round-read.js'
import { QUIET } from '../parts/sales-read.js'
import { clientOf as paperFor, KIND, titleOfPaper } from '../parts/paper-copy.js'
import { givenOut, takenBack, worthOf } from '../parts/paper-read.js'
import { dayOf } from '../parts/time-count.js'
import { agoWords, beenWords, daysBetween } from '../parts/time-days.js'
import { amount } from '../parts/time-words.js'
import { button, fill, h } from '../shell/dom.js'
import { createList, listPage } from '../shell/listpage.js'
import { billedElsewhere, billIt, billMark, cashOf, correctIt, dueWordsOf, enterPayment, namesOf, newInvoice, openPayment, workWords } from './bill-make.js'
import { dateWords, many, markOf } from './common.js'
import { bankButton } from './bring-table.js'
import { csvButton, hasInvoices } from './export.js'
import { remindOf } from './mail.js'
import { unsentMark } from './mail-marks.js'
import { openCopy } from './paper-list.js'
import { paidOut } from './spend.js'
import { currencyOf, todayOf } from './time-common.js'

/** What somebody has, the newest first. */
export const newestFirst = (store) => Array.from(bookOf(store).invoices.values()).reverse().sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
/** The colour and letters of a bill: those of its project when it has one only, else of who gets it. */
const markFor = (ctx, projects, client, name) => {
  const only = projects.length === 1 ? ctx.store.get(projects[0]) : null
  return only ? markOf(ctx, only) : markOf(ctx, client ? ctx.store.get(client) || null : null, name || 'No client')
}
const reminding = (day, today) => 'reminded ' + agoWords(day, today)

/** The row of an invoice somebody has. `whose`: say for whom. */
export function billRow(ctx, one, { whose = true } = {}) {
  const { store } = ctx
  const today = todayOf(ctx)
  const state = billState(one, today)
  const due = ['open', 'part', 'late'].includes(state.now)
  const reminded = due ? remindedAt(store, one.id) : null
  const asked = reminded && dayOf(reminded)
  const last = one.payments[one.payments.length - 1]
  const cash = (cents) => amount(cents, one.currency || currencyOf(ctx))
  return {
    id: one.id,
    title: whose ? one.to || 'No client' : one.serial || 'No number',
    line: [whose && one.serial, one.title].filter(Boolean).join(' \u00b7 '),
    mark: markFor(ctx, projectsBilled(store, one), one.client, one.to),
    facts: [
      due ? dueWordsOf(ctx, one) : state.now === 'paid' && last ? 'paid ' + beenWords(store.value(last, 'day'), today) : 'of ' + beenWords(one.day, today),
      state.now === 'part' || (state.now === 'late' && one.paid > 0) ? cash(one.paid) + ' of ' + cash(one.billed - one.credited) + ' paid' : '',
      asked && reminding(asked, today),
    ],
    state: unsentMark(ctx, one.last) || billMark(one, today),
    amount: cash(due || state.now === 'over' ? Math.abs(one.open) : one.billed),
    done: ['paid', 'back'].includes(state.now),
    ...(one.doc ? { path: 'document/' + one.id } : { open: () => openCopy(ctx, one.last) }),
    // Late, and nobody has said so for a week: that is what to do now. The payment is the first row of the menu then
    act: state.now === 'late' && !(asked && daysBetween(asked, today) < QUIET) ? { label: 'Remind them', run: () => remindOf(ctx, one.id) } : due || state.now === 'over' ? { label: state.now === 'over' ? 'Paid back' : 'Enter payment', run: () => enterPayment(ctx, one.id) } : null,
    menu: () => [
      due && { label: 'Enter payment', icon: 'check', test: 'bill-payment', run: () => enterPayment(ctx, one.id) },
      due && { label: 'Remind them\u2026', icon: 'comment', test: 'bill-remind', run: () => remindOf(ctx, one.id) },
      one.standing.length > 0 && one.notes.length === 0 && { label: 'Correct\u2026', icon: 'pen', test: 'bill-correct', run: () => correctIt(ctx, one.id) },
      { label: 'See what they have', icon: 'text', test: 'bill-see', run: () => openCopy(ctx, one.last) },
    ],
  }
}
/** An invoice or a credit note nobody has yet. */
export function billDraftRow(ctx, doc, { whose = true } = {}) {
  const { store } = ctx
  const client = paperFor(store, doc)
  const worth = worthOf(store, doc, { answered: null, last: null })
  return {
    id: doc.id, title: whose ? (client ? nameOf(store, client) : 'No client yet') : titleOfPaper(store, doc) || 'Invoice', line: whose ? titleOfPaper(store, doc) : '',
    facts: [store.value(doc, 'kind') === 'credit' && KIND.credit], state: { word: 'Draft', tone: 'plain' }, amount: worth ? cashOf(ctx)(worth.total) : '', path: 'document/' + doc.id,
  }
}
/** What a client was not billed for yet. */
export function workRow(ctx, one) {
  const cash = cashOf(ctx)
  const open = one.works.some((work) => work.unpriced > 0)
  const ids = one.works.filter((work) => work.project).map((work) => work.key)
  const single = one.works.length === 1 ? one.works[0] : null
  const make = () => (one.client ? billIt(ctx, { client: one.client }) : single && single.project ? billIt(ctx, { project: single.key }) : billIt(ctx))
  return {
    id: 'work-' + (one.client || 'nobody'), title: one.client ? namesOf(ctx, one.client) : single ? single.name : 'Without a client', line: single && one.client ? single.name : one.works.map((work) => work.name).slice(0, 3).join(', '),
    facts: [workWords(ctx, one.works), one.since && 'since ' + beenWords(one.since, todayOf(ctx)), open && 'some of it has no rate'], amount: one.sum ? cash(one.sum) : '',
    open: make, act: { label: 'Make an invoice', run: make },
    menu: () => [ids.length > 0 && { label: 'Already billed elsewhere\u2026', icon: 'check', test: 'work-settle', run: () => billedElsewhere(ctx, ids, one.client ? namesOf(ctx, one.client) : single.name) }],
  }
}
/** What does not fit together, with the way to where it is put right. */
export function troubleRow(ctx, one) {
  const invoice = one.invoice ? invoiceOf(ctx.store, one.invoice) : null
  const facts = [one.minutes && Math.round(one.minutes / 6) / 10 + ' h', one.amount && cashOf(ctx)(one.amount)]
  if (one.kind === 'loose') return { id: one.id, title: one.words, facts, state: { word: 'Look at this', tone: 'warn' }, open: () => openPayment(ctx, one.payment) }
  const fix = { label: one.kind === 'twice' ? 'Take one back\u2026' : 'Correct\u2026', run: () => correctIt(ctx, one.invoice) }
  return { id: one.id, title: one.words, facts, state: { word: 'Look at this', tone: 'warn' }, ...(invoice && invoice.doc ? { path: 'document/' + one.invoice } : { open: () => openCopy(ctx, invoice.last) }), act: fix }
}
/** The rows above as lines of the table: when it was given out, and until when it is to be paid or when it was. */
function billLine(ctx, one) {
  const today = todayOf(ctx)
  const row = billRow(ctx, one)
  const { now } = billState(one, today)
  const due = ['open', 'part', 'late'].includes(now)
  const last = one.payments[one.payments.length - 1]
  const paidOn = now === 'paid' && last ? ctx.store.value(last, 'day') : null
  const reminded = due && remindedAt(ctx.store, one.id)
  const part = due && one.paid > 0 ? amount(one.paid, one.currency || currencyOf(ctx)) + ' of ' + amount(one.billed - one.credited, one.currency || currencyOf(ctx)) + ' paid' : ''
  return {
    ...row, facts: [], line: [row.line, part, reminded && reminding(dayOf(reminded), today)].filter(Boolean).join(' \u00b7 '),
    cells: { given: dateWords(one.day, today), due: due ? { text: one.due === today ? 'today' : dateWords(one.due, today), tone: now === 'late' ? 'bad' : 'plain' } : paidOn ? 'paid ' + dateWords(paidOn, today) : '' },
    by: { given: one.day, due: due ? one.due : null, state: ['late', 'open', 'part', 'over', 'paid', 'back'].indexOf(now), amount: due || now === 'over' ? Math.abs(one.open) : one.billed },
  }
}
const draftLine = (ctx, doc) => {
  const { store } = ctx
  const row = billDraftRow(ctx, doc)
  const worth = worthOf(store, doc, { answered: null, last: null })
  const client = paperFor(store, doc)
  const projects = Array.from(new Set(store.list('line', { where: { document: doc.id } }).map((line) => store.value(line, 'project')).filter(Boolean)))
  return { ...row, facts: [], line: [row.line, ...row.facts].filter(Boolean).join(' \u00b7 '), mark: markFor(ctx, projects, client && client.id, row.title), by: { state: 7, amount: worth ? worth.total : null } }
}
const workLine = (ctx, one) => {
  const row = workRow(ctx, one)
  return { ...row, facts: [], line: [row.line, ...row.facts].filter(Boolean).join(' \u00b7 '), mark: markFor(ctx, one.works.map((work) => work.project).filter(Boolean), one.client, row.title), state: { word: 'Not billed', tone: 'plain' }, by: { state: 6, amount: one.sum || null } }
}
const noteLine = (ctx, note) => {
  const copy = ctx.store.value(note, 'copy')
  const today = todayOf(ctx)
  return { id: note.id, title: copy.to.name || 'No client', line: [ctx.store.value(note, 'serial'), 'for ' + (copy.corrects || {}).serial].filter(Boolean).join(' \u00b7 '), mark: markOf(ctx, null, copy.to.name || 'No client'), cells: { given: dateWords(copy.day, today) }, by: { given: copy.day, state: 8, amount: copy.totals.total }, state: { word: 'Credit note', tone: 'plain' }, amount: amount(copy.totals.total, copy.currency), done: true, open: () => openCopy(ctx, note) }
}
/** A number that was used up by an invoice nobody ever got. */
const unsentLine = (ctx, version) => {
  const { store } = ctx
  const copy = store.value(version, 'copy')
  const who = (copy && copy.to.name) || 'No client'
  const day = copy ? copy.day : String(store.value(version, 'at') || '').slice(0, 10)
  return { id: version.id, title: who, line: store.value(version, 'serial'), mark: markOf(ctx, null, who), cells: { given: dateWords(day, todayOf(ctx)) }, by: { given: day, state: 9, amount: null }, state: { word: 'Never sent', tone: 'plain' }, done: true, open: () => (copy ? openCopy(ctx, version) : ctx.layers.toast('The client was erased. Of this invoice only its number is kept.', { key: 'paper' })) }
}
/** To the invoices, with one of their buttons pressed: 'all', 'late', 'open', 'bill' or 'paid'. */
export function showInvoices(ctx, which) {
  ctx.state.set({ 'list:invoices:which': which })
  ctx.go('finance/invoices')
}
const capital = (text) => text.slice(0, 1).toUpperCase() + text.slice(1)
const owedWords = (ctx, sums) => (sums.mixed ? 'In several currencies' : amount(sums.open, sums.currency || currencyOf(ctx)))

const WHICH = [{ id: 'all', label: 'All' }, { id: 'late', label: 'Late' }, { id: 'open', label: 'Not paid' }, { id: 'bill', label: 'To bill' }, { id: 'paid', label: 'Paid' }]
const NONE = { late: ['Nothing is late', 'An invoice that is not paid on its last day stands here.'], open: ['Nobody owes you anything', 'Invoices that are not paid yet stand here.'], bill: ['All your work is billed', 'Hours, prices and expenses that nobody was billed for stand here, and invoices you have not given out.'], paid: ['No invoice is paid yet', 'Enter a payment when money comes in.'] }

export function mountInvoices(ctx) {
  const { store } = ctx
  let some = false // whether there is anything at all
  return listPage(ctx, {
    test: 'invoices', title: 'Invoices',
    lead() {
      const today = todayOf(ctx)
      const now = owed(store, today)
      const late = Array.from(bookOf(store).invoices.values()).filter((one) => billState(one, today).now === 'late').length
      const left = unbilled(store).filter(worthBilling).reduce((sum, one) => sum + one.sum, 0)
      return [
        now.open > 0 && owedWords(ctx, now) + (now.mixed ? ' money is owed to you' : ' is owed to you') + (late ? ', and ' + (late === 1 ? 'one invoice is' : many(late).toLowerCase() + ' invoices are') + ' late' : '') + '.',
        left > 0 && cashOf(ctx)(left) + ' of your work is not billed yet.',
      ].filter(Boolean).join(' ')
    },
    action: { label: 'New invoice', icon: 'plus', test: 'invoices-new', run: () => newInvoice(ctx) },
    others: [{ ...bankButton(ctx, 'invoices-bank'), when: () => hasInvoices(ctx) }, csvButton(ctx, 'invoices-csv', 'invoices', { when: () => hasInvoices(ctx) })],
    search: 'Search invoices',
    filters: [{ id: 'which', label: 'Which', usual: 'all', options: WHICH }],
    columns: [{ id: 'title', label: 'Invoice' }, { id: 'state', label: 'State' }, { id: 'given', label: 'Given out', wide: true, down: true }, { id: 'due', label: 'Due', before: 'due' }, { id: 'amount', label: 'Amount', down: true }],
    read({ which }) {
      const today = todayOf(ctx)
      const book = bookOf(store)
      const all = newestFirst(store)
      const group = (id, title, ...states) => {
        const mine = all.filter((one) => states.includes(billState(one, today).now))
        const same = new Set(mine.map((one) => one.currency)).size === 1
        return { id, title, sum: mine.length > 1 && same ? amount(mine.reduce((sum, one) => sum + (['late', 'open', 'part'].includes(states[0]) ? one.open : one.billed - one.credited), 0), mine[0].currency) : '', rows: mine.map((one) => billLine(ctx, one)) }
      }
      const drafts = store.list('document').filter((doc) => ['invoice', 'credit'].includes(store.value(doc, 'kind')) && !givenOut(store, doc.id))
      const works = workByClient(store)
      const year = cameIn(store, today.slice(0, 4) + '-01-01', today.slice(0, 4) + '-12-31')
      const sums = owed(store, today)
      const groups = [
        { id: 'trouble', in: ['all', 'open'], title: 'Look at this', rows: troubles(store).map((one) => ({ ...troubleRow(ctx, one), mark: markOf(ctx, null, one.words) })) },
        { ...group('late', 'Late', 'late'), in: ['all', 'late', 'open'] },
        { ...group('open', 'Waiting for payment', 'open', 'part'), in: ['all', 'open'] },
        { ...group('over', 'Paid too much', 'over'), in: ['all', 'open'] },
        { id: 'draft', in: ['all', 'bill'], title: 'Not given out yet', rows: drafts.map((doc) => draftLine(ctx, doc)) },
        { id: 'work', in: ['all', 'bill'], title: 'Not billed yet', sum: works.length > 1 ? cashOf(ctx)(works.reduce((sum, one) => sum + one.sum, 0)) : '', rows: works.map((one) => workLine(ctx, one)) },
        { ...group('paid', 'Paid', 'paid'), in: ['all', 'paid'] },
        { ...group('back', 'Taken back', 'back'), in: ['all', 'paid'] },
        { id: 'unsent', in: ['all'], title: 'Taken back, never sent', rows: takenBack(store).reverse().map((version) => unsentLine(ctx, version)) },
        { id: 'notes', in: ['all', 'paid'], title: 'Credit notes', rows: book.notes.slice().reverse().map((note) => noteLine(ctx, note)) },
      ]
      some = groups.some((one) => one.rows.length)
      const picked = groups.filter((one) => one.in.includes(which))
      return {
        groups: which === 'late' ? picked.map((one) => ({ ...one, title: '', sum: '' })) : picked,
        counts: { which: Object.fromEntries(WHICH.map(({ id }) => [id, groups.filter((one) => one.in.includes(id)).reduce((n, one) => n + one.rows.length, 0)])) },
        foot: which === 'all' ? [sums.open > 0 && 'Owed to you ' + owedWords(ctx, sums), year !== 0 && cashOf(ctx)(year) + ' came in this year'].filter(Boolean).join(' \u00b7 ') : '',
      }
    },
    empty: ({ which }) => (some && NONE[which] ? { title: NONE[which][0], text: NONE[which][1] } : { title: 'No invoices yet', text: 'An invoice takes the hours, prices and expenses of your projects that nobody was billed for, so nothing is typed twice. Once somebody has it, it has a number and stays as it is.', actions: [{ label: 'New invoice', test: 'invoices-first', icon: 'plus', run: () => newInvoice(ctx) }] }),
  })
}

/** Amounts side by side with what they are: [[label, words]]. → { el, paint(rows) } */
export function figures(test) {
  const el = h('dl', { class: 'fl-figures', test })
  let drawn = ''
  return { el, paint(rows) {
    const key = JSON.stringify(rows)
    if (key === drawn) return
    drawn = key
    fill(el, rows.map(([label, words, strong]) => h('div', { 'data-strong': strong ? 'true' : 'false' }, h('dt', null, label), h('dd', null, words))))
  } }
}

/** The last step of a project: what it costs, what was billed and paid, and its invoices. */
export function mountProjectBills(ctx, projectId) {
  const { store } = ctx
  const cash = cashOf(ctx)
  const project = () => store.get(projectId)
  const work = () => workOn(store, projectId)
  const sums = figures('project-money')
  const what = h('p', { class: 'fl-dim', test: 'project-unbilled' })
  const elsewhere = button('Already billed elsewhere\u2026', { class: 'pf-btn pf-quiet', test: 'project-settle', onclick: () => billedElsewhere(ctx, [projectId], nameOf(store, project())) })
  const make = button('Make an invoice', { class: 'pf-btn pf-primary', test: 'project-bill', icon: 'plus', onclick: () => billIt(ctx, { project: projectId }) })
  const again = button('Bill it regularly\u2026', { class: 'pf-btn pf-quiet', test: 'project-repeat', icon: 'repeat', onclick: () => ctx.hooks.newRepeat({ type: 'project', id: projectId }) })
  const adds = h('div', { class: 'fl-adds' }, make, again, elsewhere)
  const list = createList(ctx, {
    test: 'project-invoices',
    read() {
      const { sent, drafts } = invoicesOn(store, projectId)
      return { groups: [{ id: 'all', rows: [...drafts.map((doc) => billDraftRow(ctx, doc, { whose: false })), ...sent.map((one) => billRow(ctx, one, { whose: false }))] }] }
    },
    empty: () => ({ title: 'No invoice yet', text: work() ? 'What could be billed is above.' : 'Billable time, a fixed price and what you paid for them can be billed as soon as they are there.' }),
  })
  return { el: h('div', { class: 'pf-stack' }, h('div', { class: 'pf-card pf-stack' }, sums.el, what, adds), list.el), paint() {
    const now = work()
    const { billed, paid } = moneyOf(store, projectId)
    const fixed = store.value(project(), 'billing') === 'fixed' && store.value(project(), 'price')
    const some = !!now && worthBilling(now)
    sums.paint([...(fixed ? [['Price', cash(fixed)]] : []), ['Billed', cash(billed)], ['Paid', cash(paid)], [fixed ? 'Left to bill' : 'Not billed yet', cash(now ? now.sum : 0), some], ...(paidOut(store, projectId) ? [['You spent', cash(paidOut(store, projectId))]] : [])])
    what.textContent = some ? capital(workWords(ctx, [now])) + (now.unpriced ? '. Some of the time has no rate yet: it can be typed on the invoice' : '') + '. All amounts are before tax.' : 'Nothing is left to bill. All amounts are before tax.'
    make.classList.toggle('pf-primary', some)
    elsewhere.hidden = !some
    adds.hidden = ctx.frozen()
    list.paint()
  } }
}
/** The step in a word. It is over once everything was billed and came in. */
export function billStep(ctx, projectId) {
  const { store } = ctx
  const today = todayOf(ctx)
  const { sent, drafts } = invoicesOn(store, projectId)
  const states = sent.map((one) => billState(one, today).now)
  const work = workOn(store, projectId)
  if (states.includes('late')) return { word: states.filter((one) => one === 'late').length + ' late', tone: 'bad' }
  if (work && work.sum > 0) return { word: cashOf(ctx)(work.sum) + ' to bill', tone: 'plain' }
  if (drafts.length) return { word: 'Draft', tone: 'plain' }
  const all = states.filter((one) => ['open', 'part', 'paid'].includes(one)).length // one that was taken back is not counted
  const paid = states.filter((one) => one === 'paid').length
  if (paid < all) return { word: paid ? paid + ' of ' + all + ' paid' : 'Open', tone: 'info' }
  return paid ? { word: paid > 1 ? 'All ' + paid + ' paid' : 'Paid', tone: 'good', done: true } : null
}

/** The same of a client, as a tab says it. */
export function billsStep(ctx, clientId) {
  const now = owed(ctx.store, todayOf(ctx), clientId)
  if (now.open <= 0) return null
  if (now.mixed) return now.late > 0 ? { word: 'Late', tone: 'bad' } : { word: 'Open', tone: 'info' }
  return now.late > 0 ? { word: amount(now.late, now.currency) + ' late', tone: 'bad' } : { word: amount(now.open, now.currency) + ' open', tone: 'info' }
}
/** What a client was billed, and what is not billed yet. */
export function mountClientBills(ctx, clientId) {
  const { store } = ctx
  const theirs = () => unbilled(store).filter((one) => one.client === clientId && worthBilling(one))
  const sums = figures('client-money')
  const what = h('p', { class: 'fl-dim', test: 'client-unbilled' })
  const make = button('Make an invoice', { class: 'pf-btn pf-primary', test: 'client-bill', icon: 'plus', onclick: () => billIt(ctx, { client: clientId }) })
  const again = button('Bill them regularly\u2026', { class: 'pf-btn pf-quiet', test: 'client-repeat', icon: 'repeat', onclick: () => ctx.hooks.newRepeat({ type: 'customer', id: clientId }) })
  const list = createList(ctx, {
    test: 'client-invoices',
    read: () => ({ groups: [{ id: 'all', rows: [...bookOf(store).drafts.filter((doc) => store.value(doc, 'customer') === clientId).map((doc) => billDraftRow(ctx, doc, { whose: false })), ...invoicesFor(store, clientId).map((one) => billRow(ctx, one, { whose: false }))] }] }),
    empty: () => ({ title: 'No invoice yet', text: 'One invoice can cover several of their projects.' }),
  })
  return { el: h('div', { class: 'pf-stack' }, h('div', { class: 'pf-card pf-stack' }, sums.el, what, h('div', { class: 'fl-adds' }, make, again)), list.el), paint() {
    const works = theirs()
    const open = owed(store, todayOf(ctx), clientId)
    sums.paint([['Owes you', owedWords(ctx, open), open.open > 0], ['Not billed yet', cashOf(ctx)(works.reduce((sum, one) => sum + one.sum, 0)), works.length > 0]])
    what.textContent = works.length ? capital(workWords(ctx, works)) + ', before tax.' : 'Nothing is left to bill.'
    make.hidden = again.hidden = ctx.frozen()
    list.paint()
  } }
}
