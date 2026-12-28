// Expenses: what was paid, for which project, and whether the client pays for it. One is entered in a window, stands in
// the list of its month and on its project, and is billed on with the hours (bill-make.js).
import { unbilled } from '../parts/bill-read.js'
import { clientOf, nameOf } from '../parts/crm-read.js'
import { addExpense, billedOn, removeExpense, setExpenseProject } from '../parts/spend-actions.js'
import { CATEGORIES, monthsOf } from '../parts/spend-read.js'
import { beenWords } from '../parts/time-days.js'
import { button, h } from '../shell/dom.js'
import { openFields, openForm } from '../shell/forms.js'
import { createList, listPage } from '../shell/listpage.js'
import { recordCheck, recordField } from '../shell/pieces.js'
import { pickButton } from '../shell/picker.js'
import { billIt, cashOf, wayOf, WAYS } from './bill-make.js'
import { csvButton } from './export.js'
import { moneySmart, pastSmart, projectOptions, todayOf } from './time-common.js'

/** What was typed before in a field of the expenses, the newest first, then what is usual. */
function said(ctx, field, usual = []) {
  const used = ctx.store.list('expense').map((rec) => ctx.store.value(rec, field)).filter(Boolean).reverse()
  return Array.from(new Set([...used, ...usual])).map((one) => ({ id: one, label: one }))
}
const projectName = (store, rec) => {
  const project = store.get(store.value(rec, 'project') || '-')
  return project ? nameOf(store, project) : store.value(rec, 'projectName') || ''
}
const titleOf = (store, rec) => store.value(rec, 'payee') || (store.value(rec, 'text') || '').split('\n')[0] || store.value(rec, 'category') || 'Expense'

export function newExpense(ctx, about) {
  const { store } = ctx
  const here = about && store.get(about.id)
  const project = here && here.type === 'project' ? here : null
  openForm(ctx, {
    test: 'new-expense', title: 'New expense', submit: 'Add the expense',
    fields: [
      { id: 'amount', label: 'How much?', kind: 'smart', required: 'Say how much it was.', ...moneySmart(ctx) },
      { id: 'day', label: 'When was it paid?', kind: 'smart', value: todayOf(ctx), required: 'Say which day it was.', ...pastSmart(ctx) },
      { id: 'payee', label: 'Who did you pay?', kind: 'pick', placeholder: 'A shop, a company\u2026', options: () => said(ctx, 'payee'), create: (text) => text },
      { id: 'text', label: 'What for?' },
      { id: 'category', label: 'Kind of cost', kind: 'pick', placeholder: 'Choose, or type your own', options: () => said(ctx, 'category', CATEGORIES), create: (text) => text },
      { id: 'project', label: 'For a project?', kind: 'pick', placeholder: 'None, it is for the business', none: 'No project', value: project && { id: project.id, label: nameOf(store, project) }, options: () => projectOptions(ctx) },
      { id: 'billable', label: 'The client pays for it', kind: 'check', value: true, when: (now) => !!now.project },
      { id: 'way', label: 'How did you pay?', kind: 'pick', more: true, placeholder: 'Card, bank transfer\u2026', options: () => said(ctx, 'way', WAYS), create: (text) => text },
      { id: 'receipt', label: 'Where is the receipt?', placeholder: 'A folder, an email\u2026', more: true },
    ],
    told(now) {
      const client = now.project && now.billable && store.get(now.project.id) ? clientOf(store, store.get(now.project.id)) : null
      return now.project && now.billable ? 'It is offered for the next invoice' + (client ? ' to ' + nameOf(store, client) : '') : ''
    },
    run(now) {
      addExpense(store, { ...now, payee: wayOf(now.payee), category: wayOf(now.category), way: wayOf(now.way), project: now.project ? now.project.id : null })
      ctx.sayUndo(cashOf(ctx)(now.amount) + ' written down', 'expense')
    },
  })
}

function deleteExpense(ctx, id) {
  removeExpense(ctx.store, id)
  ctx.sayUndo('Expense deleted', 'expense')
}
const invoicePath = (ctx, on) => (ctx.store.get(on.invoice) ? 'document/' + on.invoice : 'finances/invoices')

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
      pair(field('way', 'How you paid'), field('receipt', 'Where the receipt is', { placeholder: 'A folder, an email\u2026' })),
    ],
    actions: [
      on && { label: 'Open the invoice', icon: 'tag', test: 'expense-invoice', run: () => ctx.go(invoicePath(ctx, on)) },
      store.get(store.value(rec(), 'project') || '-') && { label: 'Open project', icon: 'folder', test: 'expense-open-project', run: () => ctx.go('project/' + store.value(rec(), 'project')) },
    ].filter(Boolean),
    ...(on && on.sent ? {} : { remove: () => deleteExpense(ctx, id) }),
  })
}

/** Whether somebody pays for it, as a mark. */
function markOf(ctx, rec, open) {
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
    state: markOf(ctx, rec, open), amount: cashOf(ctx)(store.value(rec, 'amount') || 0), open: () => openExpense(ctx, rec.id),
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

export function mountExpenses(ctx) {
  const { store } = ctx
  const SHOWS = { all: () => true, open: (rec, open) => open.has(rec.id), billed: (rec) => !!billedOn(store, rec.id), own: (rec, open) => !open.has(rec.id) && !billedOn(store, rec.id) }
  const add = (test) => ({ label: 'Add expense', icon: 'plus', test, run: () => newExpense(ctx) })
  return listPage(ctx, {
    test: 'expenses', title: 'Expenses',
    action: add('expenses-new'),
    others: [csvButton(ctx, 'expenses-csv', 'expenses')],
    filters: [{ id: 'show', label: 'Which expenses', usual: 'all', options: [{ id: 'all', label: 'All' }, { id: 'open', label: 'To bill' }, { id: 'billed', label: 'Billed' }, { id: 'own', label: 'Your own' }] }],
    read({ show }) {
      const open = openOnes(store)
      const all = store.list('expense').filter((rec) => SHOWS[show](rec, open))
      const year = todayOf(ctx).slice(0, 4)
      const mine = all.filter((rec) => (store.value(rec, 'day') || '').startsWith(year))
      return {
        groups: monthsOf(store, all, year).map(({ id, title, list }) => ({ id, title, sum: cashOf(ctx)(sumOf(store, list)), rows: list.map((rec) => expenseRow(ctx, rec, open)) })),
        foot: mine.length ? cashOf(ctx)(sumOf(store, mine)) + ' spent this year' : '',
      }
    },
    empty: () => (store.list('expense').length === 0
      ? { title: 'No expenses yet', text: 'Write down what you paid for your work: a train ride, a font, your phone. What was for a client\u2019s project goes onto their next invoice, if you want.', actions: [add('expenses-first')] }
      : { title: 'None of these', text: 'No expense fits what you chose above.' }),
  })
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
