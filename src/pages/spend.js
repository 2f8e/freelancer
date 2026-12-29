// Expenses: what was paid, for which project, and whether the client pays for it. One is entered in a window, stands in
// the list of its month and on its project, and is billed on with the hours (bill-make.js).
import { unbilled } from '../parts/bill-read.js'
import { clientOf, nameOf } from '../parts/crm-read.js'
import { addExpense, billedOn, removeExpense, setExpenseProject } from '../parts/spend-actions.js'
import { lastMonths } from '../parts/round-read.js'
import { CATEGORIES, monthsOf, monthWords, yearOf } from '../parts/spend-read.js'
import { lacksReceipt } from '../parts/receipt.js'
import { beenWords } from '../parts/time-days.js'
import { barList, columnChart, figureRow } from '../shell/charts.js'
import { button, h } from '../shell/dom.js'
import { openFields, openForm } from '../shell/forms.js'
import { createList, listPage } from '../shell/listpage.js'
import { recordCheck, recordField } from '../shell/pieces.js'
import { pickButton } from '../shell/picker.js'
import { billIt, cashOf, wayOf, WAYS } from './bill-make.js'
import { dateWords, markOf, saidBefore } from './common.js'
import { openReceipts, receiptHolder, receiptsField } from './receipts.js'
import { bringButton, bringFirst } from './bring-table.js'
import { csvButton } from './export.js'
import { shortCash } from './money-words.js'
import { count, moneySmart, pastSmart, projectOptions, todayOf } from './time-common.js'

const said = (ctx, field, usual) => saidBefore(ctx, 'expense', field, usual)
const projectName = (store, rec) => {
  const project = store.get(store.value(rec, 'project') || '-')
  return project ? nameOf(store, project) : store.value(rec, 'projectName') || ''
}
const titleOf = (store, rec) => store.value(rec, 'payee') || (store.value(rec, 'text') || '').split('\n')[0] || store.value(rec, 'category') || 'Expense'

/** `found`: a receipt that is in the folder already, { path, name, size, day, amount }: the expense is written down for it. */
export function newExpense(ctx, about, found = null) {
  const { store } = ctx
  const here = about && store.get(about.id)
  const project = here && here.type === 'project' ? here : null
  const receipt = found ? null : receiptHolder(ctx)
  openForm(ctx, {
    test: 'new-expense', title: 'New expense', submit: 'Add the expense', intro: found ? 'For the receipt \u201c' + found.name + '\u201d.' : null,
    fields: [
      { id: 'amount', label: 'How much?', kind: 'smart', value: found ? found.amount : null, required: 'Say how much it was.', ...moneySmart(ctx) },
      { id: 'day', label: 'When was it paid?', kind: 'smart', value: (found && found.day) || todayOf(ctx), required: 'Say which day it was.', ...pastSmart(ctx) },
      { id: 'payee', label: 'Who did you pay?', kind: 'pick', placeholder: 'A shop, a company\u2026', options: () => said(ctx, 'payee'), create: (text) => text },
      { id: 'text', label: 'What for?' },
      { id: 'category', label: 'Kind of cost', kind: 'pick', placeholder: 'Choose, or type your own', options: () => said(ctx, 'category', CATEGORIES), create: (text) => text },
      { id: 'project', label: 'For a project?', kind: 'pick', placeholder: 'None, it is for the business', none: 'No project', value: project && { id: project.id, label: nameOf(store, project) }, options: () => projectOptions(ctx) },
      { id: 'billable', label: 'The client pays for it', kind: 'check', value: true, when: (now) => !!now.project },
      receipt && { id: 'file', kind: 'own', ...receipt },
      { id: 'way', label: 'How did you pay?', kind: 'pick', more: true, placeholder: 'Card, bank transfer\u2026', options: () => said(ctx, 'way', WAYS), create: (text) => text },
      { id: 'receipt', label: 'Or where is the receipt?', placeholder: 'A binder, an email\u2026', more: true },
    ].filter(Boolean),
    told(now) {
      const client = now.project && now.billable && store.get(now.project.id) ? clientOf(store, store.get(now.project.id)) : null
      return now.project && now.billable ? 'It is offered for the next invoice' + (client ? ' to ' + nameOf(store, client) : '') : ''
    },
    async run(now) {
      const words = { ...now, payee: wayOf(now.payee), category: wayOf(now.category), way: wayOf(now.way), project: now.project ? now.project.id : null }
      addExpense(store, { ...words, receipts: found ? [found] : await receipt.keep(words) }) // the file first: without it nothing would say that it is missing
      ctx.sayUndo(cashOf(ctx)(now.amount) + ' written down', 'expense')
    },
  })
}

function deleteExpense(ctx, id) {
  removeExpense(ctx.store, id)
  ctx.sayUndo('Expense deleted', 'expense')
}
const invoicePath = (ctx, on) => (ctx.store.get(on.invoice) ? 'document/' + on.invoice : 'finance/invoices')

/** One expense, changed where it stands. What is on an invoice stays with its project. */
export function openExpense(ctx, id) {
  const { store } = ctx
  const rec = () => store.get(id)
  if (!rec()) return
  const on = billedOn(store, id)
  const at = () => id
  const pair = (...parts) => ({ el: h('div', { class: 'pf-pair' }, parts.map((part) => part.el)), paint: () => parts.forEach((part) => part.paint()) })
  const field = (name, label, more) => recordField(ctx, { id: at, field: name, label, test: 'expense-' + name, ...more })
  const category = pickButton(ctx, { test: 'expense-category', label: 'Kind of cost', placeholder: 'Choose, or type your own', none: 'None', options: () => said(ctx, 'category', CATEGORIES), create: (text) => text, text: () => store.value(rec(), 'category') || 'None', onPick: (value) => ctx.act('Edit expense', () => store.tx('Edit expense', (t) => t.update(id, { category: wayOf(value) }))) })
  const project = pickButton(ctx, { test: 'expense-project', label: 'Project', placeholder: 'Choose', none: 'No project', options: () => projectOptions(ctx), text: () => projectName(store, rec()) || 'No project', onPick: (value) => ctx.act('Edit expense', () => setExpenseProject(store, id, value ? value.id : null)) })
  const billable = recordCheck(ctx, { id: at, field: 'billable', label: 'The client pays for it', test: 'expense-billable' })
  const where = h('p', { class: 'fl-dim', test: 'expense-on' })
  openFields(ctx, id, {
    test: 'expense', title: 'Expense',
    fields: [
      { el: where, paint() {
        where.hidden = !on
        where.textContent = !on ? '' : (on.sent ? 'It is on invoice ' + on.serial + '. ' : 'It is on an invoice that is not given out yet. ') + 'What you change here is for your own books' + (on.sent ? ': the invoice stays as it is.' : ', and the draft will say so.')
      } },
      pair(field('amount', 'How much?', { keep: true, ...moneySmart(ctx) }), field('day', 'Paid on', { keep: true, ...pastSmart(ctx) })),
      field('payee', 'Who you paid'),
      field('text', 'What for', { long: true }),
      pair(category, { el: project.el, paint() {
        project.paint()
        project.el.hidden = !!on
      } }),
      { el: billable.el, paint() {
        billable.paint()
        billable.el.hidden = !!on || !store.value(rec(), 'project')
      } },
      field('way', 'How you paid'),
      receiptsField(ctx, id),
      field('receipt', 'Or where the receipt is', { placeholder: 'A binder, an email\u2026' }),
    ],
    actions: [
      on && { label: 'Open the invoice', icon: 'tag', test: 'expense-invoice', run: () => ctx.go(invoicePath(ctx, on)) },
      store.get(store.value(rec(), 'project') || '-') && { label: 'Open project', icon: 'folder', test: 'expense-open-project', run: () => ctx.go('project/' + store.value(rec(), 'project')) },
    ].filter(Boolean),
    ...(on && on.sent ? {} : { remove: () => deleteExpense(ctx, id) }),
  })
}

/** Whether somebody pays for it, as a mark. */
function billedMark(ctx, rec, open) {
  const on = billedOn(ctx.store, rec.id)
  if (on) return on.sent ? { word: 'Invoice ' + on.serial, tone: 'good' } : { word: 'On a draft', tone: 'plain' }
  return open.has(rec.id) ? { word: 'Not billed yet', tone: 'info' } : null
}
const openOnes = (store) => new Set(unbilled(store).flatMap((work) => work.expenses.map((one) => one.id)))
/** `where`: name the project. */
function expenseRow(ctx, rec, open, { where = true } = {}) {
  const { store } = ctx
  const title = titleOf(store, rec)
  const text = (store.value(rec, 'text') || '').split('\n')[0]
  const project = store.get(store.value(rec, 'project') || '-')
  const on = billedOn(store, rec.id)
  return {
    id: rec.id, title, line: text === title ? '' : text,
    facts: [beenWords(store.value(rec, 'day') || todayOf(ctx), todayOf(ctx)), store.value(rec, 'category') !== title && store.value(rec, 'category'), where && projectName(store, rec)],
    state: billedMark(ctx, rec, open), amount: cashOf(ctx)(store.value(rec, 'amount') || 0), open: () => openExpense(ctx, rec.id),
    menu: () => [
      { label: 'Change', icon: 'pen', test: 'expense-change', run: () => openExpense(ctx, rec.id) },
      open.has(rec.id) && project && { label: 'Make an invoice', icon: 'tag', test: 'expense-bill', run: () => billIt(ctx, { project: project.id }) },
      on && { label: 'Open the invoice', icon: 'tag', test: 'expense-see', run: () => ctx.go(invoicePath(ctx, on)) },
      where && project && { label: 'Open project', icon: 'folder', test: 'expense-to-project', run: () => ctx.go('project/' + project.id) },
      !(on && on.sent) && { label: 'Delete expense', icon: 'trash', danger: true, test: 'expense-delete-row', run: () => ctx.act('Delete expense', () => deleteExpense(ctx, rec.id)) },
    ],
  }
}
const sumOf = (store, all) => all.reduce((sum, rec) => sum + (store.value(rec, 'amount') || 0), 0)

/** The same as a line of the table. */
function expenseLineOf(ctx, rec, open) {
  const { store } = ctx
  const today = todayOf(ctx)
  const row = expenseRow(ctx, rec, open)
  const project = store.get(store.value(rec, 'project') || '-')
  const [day, kind, name] = [store.value(rec, 'day'), store.value(rec, 'category') || '', projectName(store, rec)]
  return {
    ...row, line: row.line === kind ? '' : row.line, facts: [], mark: markOf(ctx, project, project ? undefined : row.title),
    cells: { kind: kind === row.title ? '' : kind, project: name, day: day ? dateWords(day, today) : '' },
    by: { day: day || null, kind: kind || null, amount: store.value(rec, 'amount') || 0 },
    state: row.state || { word: 'Your own', tone: 'plain' },
    act: open.has(rec.id) && project ? { label: 'Make an invoice', run: () => billIt(ctx, { project: project.id }) } : null,
  }
}
/** To the expenses of one kind, from a drawing of them. */
export function showKind(ctx, kind) {
  ctx.hooks.lookForKind = kind
  ctx.state.set({ 'list:expenses:show': 'all' })
  ctx.go('finance/expenses')
}
const SPENT = Object.freeze([{ name: 'Spent', colour: 1 }])
/** Bars of what was spent, by kind: [{ kind, spent, n }]. `run(kind)`: to the expenses of that kind. */
export const kindBars = (ctx, kinds, run) => kinds.map((one) => ({ id: 'kind ' + one.kind, label: one.kind || 'Without a kind', words: cashOf(ctx)(one.spent), value: Math.max(0, one.spent), colour: 1, ...(one.kind ? { run: () => run(one.kind) } : {}) }))

export function mountExpenses(ctx) {
  const { store } = ctx
  const cash = cashOf(ctx)
  const SHOWS = { all: () => true, open: (rec, open) => open.has(rec.id), billed: (rec) => !!billedOn(store, rec.id), own: (rec, open) => !open.has(rec.id) && !billedOn(store, rec.id), bare: (rec) => lacksReceipt(store, rec) }
  const add = (test) => ({ label: 'Add expense', icon: 'plus', test, run: () => newExpense(ctx) })
  const figures = figureRow('expenses-figures')
  const months = columnChart({ test: 'expenses-months', label: 'What was spent, by month', tick: shortCash(ctx) })
  const bars = barList('expenses-kinds')
  const card = (title, words, el) => h('section', { class: 'pf-card' }, h('header', { class: 'fl-card-head' }, h('h2', null, title), h('span', { class: 'fl-dim' }, words)), el)
  const cards = h('div', { class: 'fl-over', 'data-even': 'true', test: 'expenses-drawn' }, card('By month', 'the last six', months.el), card('By kind', 'this year', bars.el))
  const above = h('div', { class: 'fl-above' }, figures.el, cards)
  let [open, all] = [new Set(), []] // as they were read last

  function paintFigures(year, six) {
    const today = todayOf(ctx)
    const waits = all.filter((rec) => open.has(rec.id))
    const billed = all.filter((rec) => (store.value(rec, 'day') || '').startsWith(today.slice(0, 4)) && (billedOn(store, rec.id) || {}).sent)
    const [now, before] = [six[six.length - 1], six[six.length - 2]]
    const projects = new Set(waits.map((rec) => store.value(rec, 'project'))).size
    figures.paint([
      { id: 'month', label: monthWords(now.month, now.month.slice(0, 4)), value: cash(now.spent), line: cash(before.spent) + ' in ' + monthWords(before.month, now.month.slice(0, 4)), values: six.map((one) => one.spent) },
      { id: 'year', label: 'This year', value: cash(year.spent), line: count(all.filter((rec) => (store.value(rec, 'day') || '').startsWith(today.slice(0, 4))).length, 'expense', 'expenses') },
      { id: 'open', label: 'A client can pay for', value: cash(sumOf(store, waits)), line: waits.length ? 'on ' + count(projects, 'project', 'projects') + ', not billed yet' : all.some((rec) => billedOn(store, rec.id)) ? 'all of it is billed' : 'once one is for a project', tone: waits.length ? 'warn' : null, run: () => ctx.state.set({ 'list:expenses:show': waits.length ? 'open' : 'all' }) },
      { id: 'billed', label: 'Clients paid for', value: cash(sumOf(store, billed)), line: billed.length ? 'billed to them this year' : 'nothing was billed on yet', run: () => ctx.state.set({ 'list:expenses:show': billed.length ? 'billed' : 'all' }) },
    ])
  }
  const page = listPage(ctx, {
    test: 'expenses', title: 'Expenses',
    lead() {
      const waits = sumOf(store, all.filter((rec) => open.has(rec.id)))
      const month = todayOf(ctx).slice(0, 7)
      return all.length ? cash(sumOf(store, all.filter((rec) => (store.value(rec, 'day') || '').startsWith(month)))) + ' in ' + monthWords(month, month.slice(0, 4)) + '.' + (waits ? ' ' + cash(waits) + ' can go on an invoice.' : '') : ''
    },
    action: add('expenses-new'),
    others: [{ label: 'Receipts', icon: 'folder', test: 'expenses-receipts', always: true, when: () => all.length > 0, run: () => openReceipts(ctx, (found) => newExpense(ctx, null, found)) }, bringButton(ctx, 'expenses-bring', 'expense'), csvButton(ctx, 'expenses-csv', 'expenses')],
    above,
    paintAbove() {
      const today = todayOf(ctx)
      open = openOnes(store)
      all = store.list('expense')
      above.hidden = !all.length
      if (all.length) {
        const [year, six] = [yearOf(store, Number(today.slice(0, 4))), lastMonths(store, today)]
        paintFigures(year, six)
        cards.hidden = !year.kinds.length
        months.paint({ sets: SPENT, marks: six.map((one) => ({ id: one.month, short: monthWords(one.month, one.month.slice(0, 4)).slice(0, 3), name: monthWords(one.month, today.slice(0, 4)), values: [one.spent], words: [cash(one.spent)] })) })
        bars.paint(kindBars(ctx, year.kinds, (kind) => showKind(ctx, kind)))
      }
      const kind = ctx.hooks.lookForKind
      if (!kind) return
      ctx.hooks.lookForKind = null
      page.look(kind)
    },
    search: 'Search expenses',
    filters: [{ id: 'show', label: 'Which expenses', usual: 'all', options: [{ id: 'all', label: 'All' }, { id: 'open', label: 'To bill' }, { id: 'billed', label: 'Billed' }, { id: 'own', label: 'Your own' }, { id: 'bare', label: 'No receipt' }] }],
    columns: [{ id: 'title', label: 'Paid to' }, { id: 'kind', label: 'Kind' }, { id: 'project', label: 'Project' }, { id: 'day', label: 'Day', down: true }, { id: 'state', label: 'State' }, { id: 'amount', label: 'Amount', down: true }],
    read({ show }) {
      const some = all.filter((rec) => SHOWS[show](rec, open))
      const year = todayOf(ctx).slice(0, 4)
      const mine = some.filter((rec) => (store.value(rec, 'day') || '').startsWith(year))
      return {
        groups: monthsOf(store, some, year).map(({ id, title, list }) => ({ id, title, sum: cash(sumOf(store, list)), rows: list.map((rec) => expenseLineOf(ctx, rec, open)) })),
        counts: { show: Object.fromEntries(Object.entries(SHOWS).map(([id, fits]) => [id, all.filter((rec) => fits(rec, open)).length])) },
        foot: mine.length ? cash(sumOf(store, mine)) + ' spent this year' : '',
      }
    },
    empty: () => (all.length === 0
      ? { title: 'No expenses yet', text: 'Write down what you paid for your work: a train ride, a font, your phone. What was for a client\u2019s project goes onto their next invoice, if you want.', actions: [add('expenses-first'), bringFirst(ctx, 'expenses-first-bring')] }
      : { title: 'None of these', text: 'No expense fits what you chose above.' }),
  })
  return page
}

/** What was paid for one project, on its step Work. */
export function mountProjectExpenses(ctx, projectId) {
  const { store } = ctx
  const total = h('span', { class: 'pf-group-sum', test: 'project-paid-out' })
  const mine = () => store.list('expense', { where: { project: projectId } }).sort((a, b) => ((store.value(a, 'day') || '') < (store.value(b, 'day') || '') ? 1 : -1))
  const actions = h('div', { class: 'tm-actions' }, button('Add expense', { class: 'pf-btn', test: 'project-add-expense', icon: 'plus', onclick: () => newExpense(ctx, { type: 'project', id: projectId }) }))
  const list = createList(ctx, {
    test: 'project-expenses',
    read() {
      const open = openOnes(store)
      return { groups: [{ id: 'all', rows: mine().map((rec) => expenseRow(ctx, rec, open, { where: false })) }] }
    },
    empty: () => ({ text: 'What you pay for this project, such as a train ride or a font, can go onto its invoice.' }),
  })
  return { el: h('section', { class: 'tm-part', test: 'project-costs' }, h('header', { class: 'pf-group-head' }, h('h2', null, 'Expenses'), total), actions, list.el), paint() {
    const all = mine()
    total.textContent = all.length ? cashOf(ctx)(sumOf(store, all)) : ''
    actions.hidden = ctx.frozen()
    list.paint()
  } }
}
/** What was paid for a project so far, in cents. */
export const paidOut = (store, projectId) => sumOf(store, store.list('expense', { where: { project: projectId } }))
/** For Search. */
export const expenseTitle = (ctx, rec) => titleOf(ctx.store, rec)
export const expenseLine = (ctx, rec) => [beenWords(ctx.store.value(rec, 'day') || todayOf(ctx), todayOf(ctx)), cashOf(ctx)(ctx.store.value(rec, 'amount') || 0), projectName(ctx.store, rec)].filter(Boolean).join(' \u00b7 ')
