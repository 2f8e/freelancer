// The page of an invoice once somebody has it, beside what they have (paper.js): what is open, what came in, and what can
// be done when it is wrong. A draft is written like every other paper (paper-edit.js).
import { creditLeft } from '../parts/bill-actions.js'
import { billState, bookOf, invoiceOf, timeOn, troubles } from '../parts/bill-read.js'
import { nameOf } from '../parts/crm-read.js'
import { numbered, toWhom } from '../parts/paper-copy.js'
import { isBack, linesOf, takenBack } from '../parts/paper-read.js'
import { beenWords, dayWords } from '../parts/time-days.js'
import { amount } from '../parts/time-words.js'
import { button, h } from '../shell/dom.js'
import { createList } from '../shell/listpage.js'
import { notice } from '../shell/pieces.js'
import { correctIt, creditPart, enterPayment, openPayment } from './bill-make.js'
import { figures } from './bill-list.js'
import { remindOf, sendPaper } from './mail.js'
import { openCopy } from './paper-list.js'
import { payCard } from './pay.js'
import { projectHome } from './projects.js'
import { count, currencyOf, todayOf } from './time-common.js'

/** The projects an invoice bills: those on its lines. */
export const projectsOn = (store, docId) => Array.from(new Set(linesOf(store, docId).map((line) => store.value(line, 'project')).filter((id) => id && store.get(id))))

/** The page a paper belongs to: its project, or Finance when it bills several of them or none. As the way back at its top. */
export function paperHome(ctx, id) {
  const doc = ctx.store.get(id)
  if (!doc) return 'work'
  if (numbered(ctx.store.value(doc, 'kind'))) return projectsOn(ctx.store, id).length === 1 ? 'work' : 'finance'
  return ctx.store.value(doc, 'project') ? projectHome(ctx, ctx.store.value(doc, 'project')) : 'sales'
}

/** What to do now with an invoice or a credit note. `missing`: what missingInBill says of a draft. */
export function nextBill(ctx, rec, missing, openBusiness) {
  const { store } = ctx
  const today = todayOf(ctx)
  const invoice = store.value(rec, 'kind') === 'invoice'
  const one = invoice ? invoiceOf(store, rec.id) : null
  const who = toWhom(store, rec)
  if (!one) {
    const [given] = store.list('version', { where: { document: rec.id } }).filter((version) => !isBack(store, version))
    const backs = takenBack(store).filter((version) => store.value(version, 'document') === rec.id).map((version) => store.value(version, 'serial'))
    if (given) return { text: 'Credit note ' + store.value(given, 'serial') + ' is final.', tone: 'good', actions: [{ label: 'To the invoice', test: 'bill-to-invoice', run: () => ctx.go('document/' + (store.value(store.get(store.value(rec, 'corrects') || '-') || given, 'document'))) }] }
    if (!missing) return { text: invoice ? 'A draft. Nobody has it yet.' + (backs.length ? ' ' + backs.join(' and ') + (backs.length > 1 ? ' were' : ' was') + ' taken back, so it gets a new number.' : '') : 'A draft. Leave on it only what they are to get back.', actions: [{ label: 'Send it' + (who ? ' to ' + who : '') + '\u2026', test: 'bill-issue', run: () => sendPaper(ctx, rec.id) }] }
    if (missing.what === 'business') return { text: missing.words, tone: 'warn', actions: [{ label: 'Add your details', test: 'paper-business', run: () => openBusiness(ctx) }] }
    return { text: 'A draft. ' + missing.words, tone: 'info', actions: [] }
  }
  const cash = (cents) => amount(cents, one.currency || currencyOf(ctx))
  const trouble = troubles(store).find((each) => each.invoice === rec.id)
  if (trouble) return { text: trouble.words + '.', tone: 'warn', actions: [{ label: trouble.kind === 'twice' ? 'Take one back\u2026' : 'Correct\u2026', test: 'bill-fix', run: () => correctIt(ctx, rec.id) }] }
  const { now, late } = billState(one, today)
  const pay = { label: now === 'over' ? 'Enter money paid back' : 'Enter a payment', test: 'bill-pay', icon: 'check', run: () => enterPayment(ctx, rec.id) }
  const remind = { label: 'Remind them\u2026', test: 'bill-remind', quiet: true, run: () => remindOf(ctx, rec.id) }
  const projects = projectsOn(store, rec.id)
  const go = projects.length === 1 ? [{ label: 'To the project', test: 'bill-project', icon: 'folder', run: () => ctx.go('project/' + projects[0] + '/invoices') }] : []
  if (now === 'late') return { text: count(late, 'day', 'days') + ' late: ' + cash(one.open) + ' was due ' + beenWords(one.due, today) + '.', tone: 'bad', actions: [pay, remind] }
  if (now === 'open' || now === 'part') return { text: (now === 'part' ? cash(one.paid) + ' came in. ' : '') + cash(one.open) + ' is due ' + (one.due === today ? 'today' : dayWords(one.due, today)) + '.', tone: 'info', actions: [pay, remind] }
  if (now === 'over') return { text: cash(-one.open) + ' more came in than it was for.', tone: 'warn', actions: [pay] }
  const replaced = bookOf(store).drafts.concat(Array.from(bookOf(store).invoices.values()).map((each) => each.doc).filter(Boolean)).find((doc) => (store.value(doc, 'replaces') || store.value(doc, 'from')) === rec.id)
  if (now === 'back') return { text: 'Taken back with credit note ' + one.notes.map((note) => store.value(note, 'serial')).join(' and ') + '.' + (replaced && store.list('payment', { where: { document: rec.id } }).length ? ' What they paid counts for the new invoice.' : ''), tone: 'plain', actions: replaced ? [{ label: 'To the new invoice', test: 'bill-to-new', run: () => ctx.go('document/' + replaced.id) }] : [] }
  const last = one.payments[one.payments.length - 1]
  return { text: 'Paid' + (last ? ', ' + beenWords(store.value(last, 'day'), today) : '') + '.', tone: 'good', actions: go }
}

/** The side of an invoice that is out: { el, paint() }. */
export function mountBill(ctx, docId) {
  const { store } = ctx
  const one = () => invoiceOf(store, docId)
  const cash = (cents) => amount(cents, (one() && one().currency) || currencyOf(ctx))
  const sums = figures('bill-money')
  const pay = button('Enter a payment', { class: 'pf-btn', test: 'bill-pay-more', icon: 'plus', onclick: () => enterPayment(ctx, docId) })
  const online = payCard(ctx, docId)
  const changed = notice('bill-changed')
  const payments = createList(ctx, {
    test: 'bill-payments',
    read() {
      const now = one()
      const notes = now ? now.notes : []
      return { groups: [
        { id: 'in', title: 'Payments', rows: (now ? now.payments : []).map((each) => ({ id: each.id, title: beenWords(store.value(each, 'day') || '', todayOf(ctx)), line: [store.value(each, 'way'), store.value(each, 'note')].filter(Boolean).join(' \u00b7 '), facts: [store.value(each, 'amount') < 0 && 'paid back', store.value(each, 'document') !== docId && 'for the invoice before'], amount: cash(store.value(each, 'amount') || 0), open: () => openPayment(ctx, each.id) })) },
        { id: 'notes', title: 'Credit notes', rows: notes.map((note) => ({ id: note.id, title: store.value(note, 'serial') || 'Credit note', facts: ['of ' + beenWords(store.value(note, 'copy').day, todayOf(ctx))], amount: cash(-store.value(note, 'copy').totals.total), open: () => openCopy(ctx, note) })) },
      ] }
    },
    empty: () => ({ title: 'Nothing came in yet', text: 'When it does, enter the day and the amount. A part of it counts as well.' }),
  })
  const correct = button('Correct\u2026', { class: 'pf-btn', test: 'bill-correct', icon: 'pen', onclick: () => correctIt(ctx, docId) })
  const part = button('Credit a part\u2026', { class: 'pf-btn', test: 'bill-credit', onclick: () => creditPart(ctx, docId) })
  const wrong = h('section', { class: 'pf-card', test: 'bill-wrong' }, h('h2', null, 'Is something wrong with it?'), h('p', { class: 'fl-dim' }, 'What they have stays as it is. \u201cCorrect\u201d takes it back with a credit note and begins a new draft with the same lines. For a discount, credit a part of it.'), h('div', { class: 'pf-fs-actions fl-end' }, correct, part))
  return { el: h('div', { class: 'pf-stack' }, changed.el, h('div', { class: 'pf-card pf-stack' }, sums.el, h('div', { class: 'fl-adds' }, pay)), online.el, payments.el, wrong), paint() {
    const now = one()
    if (!now) return
    sums.paint([['Billed', cash(now.billed)], ...(now.credited ? [['Credited', cash(-now.credited)]] : []), ['Paid', cash(now.paid)], [now.open < 0 ? 'Too much' : 'Open', cash(Math.abs(now.open)), now.open !== 0]])
    pay.hidden = ctx.frozen() || now.open <= 0
    payments.paint()
    online.paint()
    wrong.hidden = ctx.frozen() || now.standing.length === 0
    correct.hidden = now.notes.length > 0 && now.standing.length === 1
    part.hidden = now.standing.length !== 1 || (creditLeft(store, now.last.id) || 0) <= 0
    // Another app can change time that is billed. What was billed stays, and the difference is said.
    const items = now.standing.flatMap((version) => store.value(version, 'copy').items).filter((item) => item.times)
    const all = items.map((item) => timeOn(store, item))
    const [gone, other] = [all.reduce((n, each) => n + each.gone.length, 0), all.reduce((n, each) => n + each.changed.length, 0)]
    changed.paint(gone + other === 0 ? null : { tone: 'warn', text: [other && count(other, 'time entry was', 'time entries were') + ' changed', gone && count(gone, 'time entry was', 'time entries were') + ' deleted'].filter(Boolean).join(' and ') + ' since it was billed. They have what stands beside this.' })
  } }
}
export const projectNames = (ctx, ids) => (ids.length > 2 ? ids.length + ' projects' : ids.map((id) => nameOf(ctx.store, ctx.store.get(id))).join(', '))
