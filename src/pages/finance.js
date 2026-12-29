// The first page of Finance (docs/app/DESIGN.md, section 15): how the year goes, when money should come, where costs go, and the
// newest invoices. Each number leads to where it comes from. Nothing here is typed: it adds up by itself.
import { owed } from '../parts/bill-read.js'
import { payTime } from '../parts/clients-read.js'
import { comingOf, yearSoFar } from '../parts/money-read.js'
import { lastMonths } from '../parts/round-read.js'
import { shortDay } from '../parts/time-days.js'
import { amount } from '../parts/time-words.js'
import { barList, columnChart, figureRow } from '../shell/charts.js'
import { button, h } from '../shell/dom.js'
import { createList } from '../shell/listpage.js'
import { billRow, newestFirst, showInvoices } from './bill-list.js'
import { cashOf, newInvoice, newPayment } from './bill-make.js'
import { bankButton } from './bring-table.js'
import { MONEY_SETS, monthMarks, shortCash } from './money-words.js'
import { overviewPage } from './overview.js'
import { kindBars, newExpense, showKind } from './spend.js'
import { count, currencyOf, todayOf, weekStartOf } from './time-common.js'

const NEWEST = 5
const KINDS = 5
const COMING_SETS = Object.freeze([{ name: 'Owed to you', colour: 0 }, { name: 'Not billed yet', colour: 3 }])

export function mountFinance(ctx) {
  const { store } = ctx
  const cash = cashOf(ctx)
  const invoices = () => newestFirst(store)
  const top = {
    test: 'finance', title: 'Finance',
    action: { label: 'New invoice', icon: 'plus', test: 'finance-invoice', run: () => newInvoice(ctx) },
    others: [{ label: 'Enter a payment', icon: 'check', test: 'finance-payment', run: () => newPayment(ctx), when: () => invoices().some((one) => one.open > 0) }, { label: 'Add expense', icon: 'wallet', test: 'finance-expense', run: () => newExpense(ctx) }, bankButton(ctx, 'finance-bank')],
  }
  const figures = figureRow('finance-figures')
  const card = (test, title, words, ...kids) => h('section', { class: 'pf-card', test }, h('header', { class: 'fl-card-head' }, h('h2', null, title), words), kids)
  const more = (label, test, run) => h('div', { class: 'fl-card-more' }, button(label, { class: 'pf-btn pf-quiet', test, icon: 'right', onclick: () => run() }))

  // ---- when the money comes ----
  const coming = columnChart({ test: 'finance-coming', label: 'When money should come, by the week it is due', tick: shortCash(ctx) })
  const usual = h('p', { class: 'fl-dim', test: 'finance-usual' })
  const comes = card('finance-comes', 'When the money comes', h('span', { class: 'fl-dim' }, 'by the day it is due'), coming.el, usual, more('By month, with the work to come', 'finance-ahead', () => ctx.go('work/ahead')))
  function paintComing() {
    const today = todayOf(ctx)
    const { marks, others } = comingOf(store, today, weekStartOf(ctx))
    const names = { late: ['Late', 'Late'], 'week 0': ['Now', 'Until ' + shortDay(marks.find((one) => one.id === 'week 0').last)], later: ['Later', 'Later'] }
    coming.paint({ sets: COMING_SETS, rest: (marks.find((one) => one.owed || one.left) || marks[0]).id, marks: marks.map((one, i) => {
      const before = marks[i - 1] && marks[i - 1].id !== 'week 0' && marks[i - 1].first // "Jan 3, 10, 17": the month is said once, there is little room
      const [short, name] = names[one.id] || [before && before.slice(0, 7) === one.first.slice(0, 7) ? String(Number(one.first.slice(8))) : shortDay(one.first), shortDay(one.first) + ' to ' + shortDay(one.last)]
      return { id: one.id, short, name, late: one.id === 'late', values: [one.owed, one.left], words: [cash(one.owed), cash(one.left)], run: one.owed || one.left ? () => showInvoices(ctx, one.id === 'late' ? 'late' : one.owed ? 'open' : 'bill') : null }
    }) })
    const pays = payTime(store, invoices())
    usual.textContent = [
      pays && (pays.after > 0 ? 'Clients usually pay ' + count(pays.after, 'day', 'days') + ' after the last day.' : pays.after < 0 ? 'Clients usually pay ' + count(-pays.after, 'day', 'days') + ' before the last day.' : 'Clients usually pay on the last day.'),
      'What is not billed yet stands where it is due if you bill it today.',
      others && count(others, 'invoice', 'invoices') + ' in another currency ' + (others === 1 ? 'is' : 'are') + ' not in here.',
    ].filter(Boolean).join(' ')
  }

  // ---- where costs go, and what came in and went out ----
  const bars = barList('finance-kinds')
  const costs = card('finance-costs', 'Where costs go', h('span', { class: 'fl-dim' }, 'this year'), bars.el, more('All expenses', 'finance-expenses', () => ctx.go('finance/expenses')))
  const months = columnChart({ test: 'finance-months', label: 'What came in and what was spent, by month', tick: shortCash(ctx) })
  const flow = card('finance-flow', 'In and out', h('span', { class: 'fl-dim' }, 'the last six months'), months.el, more('The whole year', 'finance-year', () => ctx.go('finance/year')))
  function paintCosts(year) {
    const [top, others] = [year.kinds.slice(0, KINDS), year.kinds.slice(KINDS)]
    const left = others.reduce((sum, one) => sum + one.spent, 0)
    const rest = others.length ? [{ id: 'rest', label: count(others.length, 'other kind', 'other kinds'), words: cash(left), value: Math.max(0, left), colour: null }] : []
    bars.paint([...kindBars(ctx, top, (kind) => showKind(ctx, kind)), ...rest])
    costs.hidden = !top.length
  }

  // ---- the newest invoices ----
  const newest = createList(ctx, {
    test: 'finance-newest',
    columns: [{ id: 'title', label: 'Invoice', sorts: false }, { id: 'state', label: 'State', sorts: false }, { id: 'amount', label: 'Amount', sorts: false }],
    read: () => ({ groups: [{ id: 'all', rows: invoices().slice(0, NEWEST).map((one) => ({ ...billRow(ctx, one), facts: [], act: null, menu: null })) }] }),
    empty: () => ({ title: 'No invoice yet', text: 'What could be billed waits under Invoices.', actions: [{ label: 'New invoice', test: 'finance-first-invoice', icon: 'plus', run: () => newInvoice(ctx) }] }),
  })
  const bills = h('section', { class: 'fl-newest', test: 'finance-bills' }, h('header', { class: 'pf-group-head' }, h('h2', null, 'Newest invoices')), newest.el, more('All invoices', 'finance-invoices', () => showInvoices(ctx, 'all')))

  const first = h('div', { class: 'fl-over' }, comes, costs)
  const second = h('div', { class: 'fl-over', 'data-even': 'true' }, flow, bills)
  const none = createList(ctx, {
    test: 'finance-none',
    read: () => ({ groups: [] }),
    empty: () => ({ title: 'Your money, once there is some', text: 'Invoices you give out, what comes in for them and what you spend add up here by themselves: what is on its way, what is late, and where your costs go.', actions: [{ label: 'New invoice', test: 'finance-none-invoice', icon: 'plus', run: () => newInvoice(ctx) }, { label: 'Add expense', test: 'finance-none-expense', run: () => newExpense(ctx) }, bankButton(ctx, 'finance-none-bank')] }),
  })
  const { el, head } = overviewPage(ctx, { head: top, parts: [figures.el, first, second, none.el] })

  function paintFigures(year, due, all) {
    const name = todayOf(ctx).slice(0, 4)
    const than = year.before === null ? null : year.came - year.before
    const [most] = year.kinds
    figures.paint([
      { id: 'came', label: 'Came in, ' + name, value: cash(year.came), line: than === null ? 'tax included' : than === 0 ? 'as much as last year by now' : cash(Math.abs(than)) + (than > 0 ? ' more' : ' less') + ' than last year by now', values: all.map((one) => one.came), run: () => ctx.go('finance/year') },
      { id: 'spent', label: 'Spent, ' + name, value: cash(year.spent), line: most && most.spent > 0 ? 'most of it: ' + (most.kind || 'without a kind') : 'nothing spent', values: all.map((one) => one.spent), run: () => ctx.go('finance/expenses') },
      { id: 'left', label: 'Left, ' + name, value: cash(year.left), line: 'before your own taxes', run: () => ctx.go('finance/year') },
      { id: 'owed', label: 'Owed to you', value: due.mixed ? 'Several' : amount(due.open, due.currency || currencyOf(ctx)), line: due.late > 0 ? (due.mixed ? 'some of it is late' : due.late === due.open ? 'all of it is late' : amount(due.late, due.currency) + ' of it is late') : due.open > 0 ? 'none of it is late' : 'nobody owes you anything', tone: due.late > 0 ? 'bad' : null, run: () => showInvoices(ctx, due.late > 0 ? 'late' : due.open > 0 ? 'open' : 'all') },
    ])
  }
  function lead(due, left) {
    const parts = [!due.mixed && due.open > 0 && amount(due.open, due.currency) + ' is on its way to you', left > 0 && cash(left) + (due.open > 0 ? '' : ' of your work') + ' is not billed yet'].filter(Boolean)
    return parts.length ? parts.join(', and ') + '.' : 'Nothing is open, and all your work is billed.'
  }
  return {
    el,
    paint() {
      const today = todayOf(ctx)
      const year = yearSoFar(store, today)
      const all = lastMonths(store, today)
      const due = owed(store, today)
      const { left, owed: open, others } = comingOf(store, today, weekStartOf(ctx))
      const bare = !invoices().length && !left && year.before === null && !year.list.length && !all.some((one) => one.came || one.spent)
      none.el.hidden = !bare
      for (const one of [figures.el, first, second]) one.hidden = bare
      head.paint(bare ? '' : lead(due, left))
      if (bare) return void none.paint()
      paintFigures(year, due, all)
      comes.hidden = !open && !left && !others
      if (!comes.hidden) paintComing()
      paintCosts(year)
      first.hidden = comes.hidden && costs.hidden
      first.setAttribute('data-one', String(comes.hidden || costs.hidden))
      flow.hidden = !all.some((one) => one.came || one.spent)
      if (!flow.hidden) months.paint({ sets: MONEY_SETS, marks: monthMarks(ctx, all, () => ctx.go('finance/year')) })
      second.setAttribute('data-one', String(flow.hidden))
      newest.paint()
    },
  }
}
