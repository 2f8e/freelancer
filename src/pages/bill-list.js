// Invoices in lists: all of them under Finances with what is not billed yet, those of one project as its last step, and
// those of a client.
import { billState, bookOf, cameIn, invoiceOf, invoicesFor, invoicesOn, moneyOf, owed, remindedAt, troubles, unbilled, workByClient, workOn, worthBilling } from '../parts/bill-read.js'
import { nameOf } from '../parts/crm-read.js'
import { clientOf as paperFor, KIND, titleOfPaper } from '../parts/paper-copy.js'
import { worthOf } from '../parts/paper-read.js'
import { dayOf } from '../parts/time-count.js'
import { agoWords, beenWords } from '../parts/time-days.js'
import { amount } from '../parts/time-words.js'
import { button, fill, h } from '../shell/dom.js'
import { createList, listPage } from '../shell/listpage.js'
import { billedElsewhere, billIt, billMark, cashOf, correctIt, dueWordsOf, enterPayment, namesOf, newInvoice, openPayment, workWords } from './bill-make.js'
import { csvButton, hasInvoices } from './export.js'
import { remindOf } from './mail.js'
import { unsentMark } from './mail-marks.js'
import { openCopy } from './paper-list.js'
import { paidOut } from './spend.js'
import { currencyOf, todayOf } from './time-common.js'

/** The row of an invoice somebody has. `whose`: say for whom. */
export function billRow(ctx, one, { whose = true } = {}) {
  const { store } = ctx
  const today = todayOf(ctx)
  const state = billState(one, today)
  const due = ['open', 'part', 'late'].includes(state.now)
  const reminded = due ? remindedAt(store, one.id) : null
  const last = one.payments[one.payments.length - 1]
  const cash = (cents) => amount(cents, one.currency || currencyOf(ctx))
  return {
    id: one.id,
    title: whose ? one.to || 'No client' : one.serial || 'No number',
    line: [whose && one.serial, one.title].filter(Boolean).join(' \u00b7 '),
    facts: [
      due ? dueWordsOf(ctx, one) : state.now === 'paid' && last ? 'paid ' + beenWords(store.value(last, 'day'), today) : 'of ' + beenWords(one.day, today),
      state.now === 'part' || (state.now === 'late' && one.paid > 0) ? cash(one.paid) + ' of ' + cash(one.billed - one.credited) + ' paid' : '',
      reminded && 'reminded ' + agoWords(dayOf(reminded), today),
    ],
    state: unsentMark(ctx, one.last) || billMark(one, today),
    amount: cash(due || state.now === 'over' ? Math.abs(one.open) : one.billed),
    done: ['paid', 'back'].includes(state.now),
    ...(one.doc ? { path: 'document/' + one.id } : { open: () => openCopy(ctx, one.last) }),
    act: due || state.now === 'over' ? { label: state.now === 'over' ? 'Paid back' : 'Enter payment', run: () => enterPayment(ctx, one.id) } : null,
    menu: () => [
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
const capital = (text) => text.slice(0, 1).toUpperCase() + text.slice(1)
const owedWords = (ctx, sums) => (sums.mixed ? 'In several currencies' : amount(sums.open, sums.currency || currencyOf(ctx)))

export function mountInvoices(ctx) {
  const { store } = ctx
  return listPage(ctx, {
    test: 'invoices', title: 'Invoices',
    action: { label: 'New invoice', icon: 'plus', test: 'invoices-new', run: () => newInvoice(ctx) },
    others: [csvButton(ctx, 'invoices-csv', 'invoices', { when: () => hasInvoices(ctx) })],
    read() {
      const today = todayOf(ctx)
      const book = bookOf(store)
      const all = Array.from(book.invoices.values()).reverse()
      const group = (id, title, ...states) => {
        const mine = all.filter((one) => states.includes(billState(one, today).now))
        const same = new Set(mine.map((one) => one.currency)).size === 1
        return { id, title, sum: mine.length > 1 && same ? amount(mine.reduce((sum, one) => sum + (['late', 'open', 'part'].includes(states[0]) ? one.open : one.billed - one.credited), 0), mine[0].currency) : '', rows: mine.map((one) => billRow(ctx, one)) }
      }
      const drafts = store.list('document').filter((doc) => ['invoice', 'credit'].includes(store.value(doc, 'kind')) && !store.list('version', { where: { document: doc.id } }).length)
      const works = workByClient(store)
      const notes = book.notes.slice().reverse()
      const sums = owed(store, today)
      const year = cameIn(store, today.slice(0, 4) + '-01-01', today.slice(0, 4) + '-12-31')
      return {
        groups: [
          { id: 'trouble', title: 'Look at this', rows: troubles(store).map((one) => troubleRow(ctx, one)) },
          group('late', 'Late', 'late'),
          group('open', 'Waiting for payment', 'open', 'part'),
          group('over', 'Paid too much', 'over'),
          { id: 'draft', title: 'Not given out yet', rows: drafts.map((doc) => billDraftRow(ctx, doc)) },
          { id: 'work', title: 'Not billed yet', sum: works.length > 1 ? cashOf(ctx)(works.reduce((sum, one) => sum + one.sum, 0)) : '', rows: works.map((one) => workRow(ctx, one)) },
          group('paid', 'Paid', 'paid'),
          group('back', 'Taken back', 'back'),
          { id: 'notes', title: 'Credit notes', rows: notes.map((note) => ({ id: note.id, title: store.value(note, 'copy').to.name || 'No client', line: [store.value(note, 'serial'), 'for ' + (store.value(note, 'copy').corrects || {}).serial].filter(Boolean).join(' \u00b7 '), facts: ['of ' + beenWords(store.value(note, 'copy').day, today)], amount: amount(store.value(note, 'copy').totals.total, store.value(note, 'copy').currency), done: true, open: () => openCopy(ctx, note) })) },
        ],
        foot: [sums.open > 0 && 'Owed to you ' + owedWords(ctx, sums), year !== 0 && cashOf(ctx)(year) + ' came in this year'].filter(Boolean).join(' \u00b7 '),
      }
    },
    empty: () => ({ title: 'No invoices yet', text: 'An invoice takes the hours, prices and expenses of your projects that nobody was billed for, so nothing is typed twice. Once somebody has it, it has a number and stays as it is.', actions: [{ label: 'New invoice', test: 'invoices-first', icon: 'plus', run: () => newInvoice(ctx) }] }),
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
  const adds = h('div', { class: 'fl-adds' }, make, elsewhere)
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
/** The step in a word. */
export function billStep(ctx, projectId) {
  const { store } = ctx
  const today = todayOf(ctx)
  const { sent, drafts } = invoicesOn(store, projectId)
  const states = sent.map((one) => billState(one, today).now)
  const work = workOn(store, projectId)
  if (states.includes('late')) return { word: states.filter((one) => one === 'late').length + ' late', tone: 'bad' }
  if (work && work.sum > 0) return { word: cashOf(ctx)(work.sum) + ' to bill', tone: 'plain' }
  if (drafts.length) return { word: 'Draft', tone: 'plain' }
  if (states.some((one) => one === 'open' || one === 'part')) return { word: 'Open', tone: 'info' }
  return states.includes('paid') ? { word: 'Paid', tone: 'good' } : null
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
  const list = createList(ctx, {
    test: 'client-invoices',
    read: () => ({ groups: [{ id: 'all', rows: [...bookOf(store).drafts.filter((doc) => store.value(doc, 'customer') === clientId).map((doc) => billDraftRow(ctx, doc, { whose: false })), ...invoicesFor(store, clientId).map((one) => billRow(ctx, one, { whose: false }))] }] }),
    empty: () => ({ title: 'No invoice yet', text: 'One invoice can cover several of their projects.' }),
  })
  return { el: h('div', { class: 'pf-stack' }, h('div', { class: 'pf-card pf-stack' }, sums.el, what, h('div', { class: 'fl-adds' }, make)), list.el), paint() {
    const works = theirs()
    const open = owed(store, todayOf(ctx), clientId)
    sums.paint([['Owes you', owedWords(ctx, open), open.open > 0], ['Not billed yet', cashOf(ctx)(works.reduce((sum, one) => sum + one.sum, 0)), works.length > 0]])
    what.textContent = works.length ? capital(workWords(ctx, works)) + ', before tax.' : 'Nothing is left to bill.'
    make.hidden = ctx.frozen()
    list.paint()
  } }
}
/** What stands on Today: owed, late and not billed, with the way to the invoices. */
export function mountOwed(ctx) {
  const { store } = ctx
  const sums = figures('today-money')
  const el = h('section', { class: 'pf-card', test: 'today-owed' }, h('h2', null, 'Money'), sums.el, h('div', { class: 'pf-fs-actions' }, button('See the invoices', { class: 'pf-btn', test: 'today-invoices', icon: 'tag', onclick: () => ctx.go('finances/invoices') })))
  return { el, paint() {
    const now = owed(store, todayOf(ctx))
    const left = unbilled(store).filter(worthBilling).reduce((sum, one) => sum + one.sum, 0)
    el.hidden = now.open === 0 && left === 0
    sums.paint([['Owed to you', owedWords(ctx, now), now.open > 0], ...(now.late > 0 && !now.mixed ? [['Of that late', amount(now.late, now.currency)]] : []), ['Not billed yet', cashOf(ctx)(left)]])
  } }
}
