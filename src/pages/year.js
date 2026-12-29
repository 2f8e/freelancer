// A year of the business, as it is needed for taxes (docs/app/DESIGN.md, section 15): what came in, what was spent and what is
// left, by the day money moved; by month, by kind and by client. What was billed stands beside it under its own name, because it
// is another thing. Nothing here is advice about tax.
import { monthWords, moneyCsv, yearOf, yearsOf } from '../parts/spend-read.js'
import { amount } from '../parts/time-words.js'
import { barList, columnChart, figureRow } from '../shell/charts.js'
import { button, h } from '../shell/dom.js'
import { listPage } from '../shell/listpage.js'
import { showInvoices } from './bill-list.js'
import { cashOf } from './bill-make.js'
import { MONEY_SETS, monthMarks, shortCash } from './money-words.js'
import { kindBars, newExpense, showKind } from './spend.js'
import { count, todayOf } from './time-common.js'

const QUARTERS = ['January to March', 'April to June', 'July to September', 'October to December']

/** Which year is looked at, and the way to the others: the same one on every page. → { el, shown(), paint([first, last]) } */
export function yearStep(ctx, test) {
  const { store, state } = ctx
  const now = () => Number(todayOf(ctx).slice(0, 4))
  const shown = () => {
    const [first, last] = yearsOf(store, now())
    const year = state.get('year:shown')
    return Number.isInteger(year) ? Math.min(last, Math.max(first, year)) : now()
  }
  const step = (by) => state.set({ 'year:shown': shown() + by })
  const back = button('', { class: 'pf-icon-btn', test: test + '-back', icon: 'left', label: 'The year before', onclick: () => step(-1) })
  const on = button('', { class: 'pf-icon-btn', test: test + '-on', icon: 'right', label: 'The year after', onclick: () => step(1) })
  const name = h('strong', { test: test + '-name', 'aria-live': 'polite' })
  return { el: h('div', { class: 'fl-year' }, back, name, on), shown, paint([first, last]) {
    name.textContent = String(shown())
    back.disabled = shown() <= first
    on.disabled = shown() >= last
  } }
}

export function mountYear(ctx) {
  const { store } = ctx
  const cash = cashOf(ctx)
  const now = () => Number(todayOf(ctx).slice(0, 4))
  const step = yearStep(ctx, 'year')
  const { shown } = step
  const figures = figureRow('year-figures')
  const chart = columnChart({ test: 'year-months', label: 'What came in and what was spent, by month', tick: shortCash(ctx) })
  const [kinds, clients] = [barList('year-kinds'), barList('year-clients')]
  const [spent, came] = [h('span', { class: 'fl-dim' }), h('span', { class: 'fl-dim' })]
  const card = (test, title, words, ...kids) => h('section', { class: 'pf-card', test }, h('header', { class: 'fl-card-head' }, h('h2', null, title), words), kids)
  const flow = card('year-flow', 'Month by month', null, chart.el)
  const notes = h('p', { class: 'fl-dim', test: 'year-notes' })
  const taxes = card('year-taxes', 'For your tax return', null, notes, h('div', { class: 'fl-adds' },
    button('What to set aside', { class: 'pf-btn', test: 'year-to-taxes', icon: 'bill', onclick: () => ctx.go('finance/taxes') }),
    button('Spreadsheet of every payment', { class: 'pf-btn', test: 'year-csv', icon: 'download', onclick: () => ctx.act('Download the year', save) }),
    button('Print this page', { class: 'pf-btn', test: 'year-print', icon: 'print', onclick: () => ctx.print() })))
  const [out, from] = [card('year-spent', 'What you spent', spent, kinds.el), card('year-from', 'Who paid you', came, clients.el)]
  const first = h('div', { class: 'fl-over' }, flow, taxes)
  const second = h('div', { class: 'fl-over', 'data-even': 'true' }, from, out)
  const el = h('div', { class: 'fl-above' }, step.el, figures.el, first, second)
  function save() {
    const { list } = yearOf(store, shown())
    const file = ctx.planfile.file.downloadText('Money ' + shown() + '.csv', moneyCsv(list), 'text/csv')
    ctx.layers.toast('\u201c' + file + '\u201d was downloaded, with ' + count(list.length, 'row', 'rows') + '.', { key: 'csv' })
  }
  function paintDrawings(year) {
    const months = Array.from({ length: 12 }, (_, i) => shown() + '-' + String(i + 1).padStart(2, '0')).map((month) => ({ month, came: 0, spent: 0, ...year.months.find((one) => one.month === month) }))
    figures.paint([
      { id: 'came', label: 'Came in', value: cash(year.came), line: year.clients.length ? 'from ' + count(year.clients.length, 'client', 'clients') : 'no payment' },
      { id: 'spent', label: 'Spent', value: cash(year.spent), line: year.kinds.length ? count(year.kinds.reduce((n, one) => n + one.n, 0), 'expense', 'expenses') : 'no expense' },
      { id: 'left', label: 'Left', value: cash(year.left), line: 'before your own taxes' },
      { id: 'billed', label: 'Billed', value: cash(year.billed), line: year.tax ? cash(year.tax) + ' of it is tax you collect' : 'whether it is paid or not', run: () => showInvoices(ctx, 'all') },
    ])
    const last = months.filter((one) => one.came || one.spent).pop()
    chart.paint({ sets: MONEY_SETS, rest: last && last.month, marks: monthMarks(ctx, months, null) })
    kinds.paint(kindBars(ctx, year.kinds, (kind) => showKind(ctx, kind)))
    clients.paint(year.clients.map((one) => ({ id: 'from ' + (one.client || one.name), label: one.name || 'Without an invoice', words: cash(one.came), value: Math.max(0, one.came), colour: 0, ...(one.client && store.get(one.client) ? { run: () => ctx.go('customer/' + one.client) } : {}) })))
    out.hidden = !year.kinds.length
    from.hidden = !year.clients.length
    second.hidden = out.hidden && from.hidden
    second.setAttribute('data-one', String(out.hidden || from.hidden))
    spent.textContent = cash(year.spent)
    came.textContent = cash(year.came)
  }
  return listPage(ctx, {
    test: 'year', title: 'Year',
    above: el,
    paintAbove() {
      const year = yearOf(store, shown())
      step.paint(yearsOf(store, now()))
      for (const one of [figures.el, first, second]) one.hidden = !year.list.length
      if (year.list.length) paintDrawings(year)
      notes.textContent = ['Counted on the day the money moved, tax included.', ...year.others.map((one) => amount(one.came, one.currency) + ' came in as well, and is not in the sums.'), year.undated ? count(year.undated, 'payment or expense has no day and is', 'payments or expenses have no day and are') + ' not in here.' : ''].filter(Boolean).join(' ')
    },
    columns: [{ id: 'title', label: 'Month' }, { id: 'came', label: 'Came in', end: true, down: true, before: 'came in' }, { id: 'spent', label: 'Spent', end: true, down: true, before: 'spent' }, { id: 'amount', label: 'Left', down: true }],
    read() {
      const year = yearOf(store, shown())
      const row = (one) => ({ id: one.month, title: monthWords(one.month, String(shown())), cells: { came: cash(one.came), spent: cash(one.spent) }, by: { title: one.month, came: one.came, spent: one.spent, amount: one.came - one.spent }, amount: cash(one.came - one.spent), path: one.came ? 'finance/invoices' : 'finance/expenses' })
      return { groups: QUARTERS.map((title, i) => {
        const mine = year.months.filter((one) => Math.floor((Number(one.month.slice(5, 7)) - 1) / 3) === i)
        return { id: 'quarter ' + i, title, sum: cash(mine.reduce((sum, one) => sum + one.came - one.spent, 0)), rows: mine.map(row) }
      }) }
    },
    empty: () => ({ title: 'Nothing moved in ' + shown(), text: 'Payments for your invoices and what you spend add up here by themselves: by month, by kind and by client.', actions: [{ label: 'Add expense', icon: 'plus', test: 'year-expense', run: () => newExpense(ctx) }] }),
  })
}
