// A year of the business: what came in, what was spent and what is left, by the day money moved. What was billed stands
// beside it under its own name, because it is another thing. Nothing here is advice about tax.
import { monthWords, moneyCsv, yearOf, yearsOf } from '../parts/spend-read.js'
import { amount } from '../parts/time-words.js'
import { button, h } from '../shell/dom.js'
import { listPage } from '../shell/listpage.js'
import { figures } from './bill-list.js'
import { cashOf } from './bill-make.js'
import { newExpense } from './spend.js'
import { count, todayOf } from './time-common.js'

export function mountYear(ctx) {
  const { store, state } = ctx
  const cash = cashOf(ctx)
  const now = () => Number(todayOf(ctx).slice(0, 4))
  const shown = () => {
    const [first, last] = yearsOf(store, now())
    const year = state.get('year:shown')
    return Number.isInteger(year) ? Math.min(last, Math.max(first, year)) : now()
  }
  const step = (by) => state.set({ 'year:shown': shown() + by })
  const back = button('', { class: 'pf-icon-btn', test: 'year-back', icon: 'left', label: 'The year before', onclick: () => step(-1) })
  const on = button('', { class: 'pf-icon-btn', test: 'year-on', icon: 'right', label: 'The year after', onclick: () => step(1) })
  const name = h('strong', { test: 'year-name', 'aria-live': 'polite' })
  const sums = figures('year-money')
  const beside = figures('year-billed')
  const notes = h('p', { class: 'fl-dim', test: 'year-notes' })
  const el = h('div', { class: 'pf-stack' }, h('div', { class: 'fl-year' }, back, name, on), h('div', { class: 'pf-card pf-stack' }, sums.el, beside.el, notes))
  function save() {
    const { list } = yearOf(store, shown())
    const file = ctx.planfile.file.downloadText('Money ' + shown() + '.csv', moneyCsv(list), 'text/csv')
    ctx.layers.toast('\u201c' + file + '\u201d was downloaded, with ' + count(list.length, 'row', 'rows') + '.', { key: 'csv' })
  }
  return listPage(ctx, {
    test: 'year', title: 'Year',
    others: [
      { label: 'Print', icon: 'print', test: 'year-print', always: true, run: () => ctx.print() },
      { label: 'Spreadsheet (CSV)', icon: 'download', test: 'year-csv', always: true, run: () => ctx.act('Download the year', save) },
    ],
    above: el,
    paintAbove() {
      const [first, last] = yearsOf(store, now())
      const year = yearOf(store, shown())
      name.textContent = String(shown())
      back.disabled = shown() <= first
      on.disabled = shown() >= last
      sums.paint([['Came in', cash(year.came)], ['Spent', cash(year.spent)], ['Left', cash(year.left), true]])
      beside.paint([['Billed', cash(year.billed)], ...(year.tax ? [['Tax on what you billed', cash(year.tax)]] : [])])
      notes.textContent = ['Counted on the day the money moved, tax included.', ...year.others.map((one) => amount(one.came, one.currency) + ' came in as well, and is not in the sums.'), year.undated ? count(year.undated, 'payment or expense has no day and is', 'payments or expenses have no day and are') + ' not in here.' : ''].filter(Boolean).join(' ')
    },
    read() {
      const year = yearOf(store, shown())
      const expenses = 'finances/expenses'
      return { groups: [
        { id: 'months', title: 'By month', rows: year.months.map((one) => ({ id: one.month, title: monthWords(one.month, String(shown())), facts: [one.came !== 0 && cash(one.came) + ' came in', one.spent !== 0 && cash(one.spent) + ' spent'], amount: cash(one.came - one.spent), path: one.spent ? expenses : 'finances/invoices' })) },
        { id: 'kinds', title: 'What you spent', sum: year.kinds.length > 1 ? cash(year.spent) : '', rows: year.kinds.map((one) => ({ id: 'kind ' + one.kind, title: one.kind || 'Without a kind', facts: [count(one.n, 'expense', 'expenses')], amount: cash(one.spent), path: expenses })) },
        { id: 'clients', title: 'Who paid you', sum: year.clients.length > 1 ? cash(year.came) : '', rows: year.clients.map((one) => ({ id: 'from ' + (one.client || one.name), title: one.name || 'Without an invoice', facts: [count(one.n, 'payment', 'payments')], amount: cash(one.came), path: one.client && store.get(one.client) ? 'customer/' + one.client : 'finances/invoices' })) },
      ] }
    },
    empty: () => ({ title: 'Nothing moved in ' + shown(), text: 'Payments for your invoices and what you spend add up here by themselves: by month, by kind and by client.', actions: [{ label: 'Add expense', icon: 'plus', test: 'year-expense', run: () => newExpense(ctx) }] }),
  })
}
