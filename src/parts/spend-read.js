// What the pages read from expenses and of a whole year. Pure, and nothing here is stored.
import { bookOf } from './bill-read.js'
import { receiptWords } from './receipt.js'
import { csvField } from './time-report.js'
import { plainMoney } from './time-words.js'


/** Usual kinds of cost of somebody who works for themselves. They are proposals: anything can be typed. */
export const CATEGORIES = Object.freeze(['Software', 'Equipment', 'Office supplies', 'Travel', 'Meals', 'Phone and internet', 'Advertising', 'Insurance', 'Fees', 'Contract labor', 'Training', 'Rent', 'Other'])
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "March", and with its year when that is not `year`. */
export const monthWords = (month, year) => MONTHS[Number(month.slice(5, 7)) - 1] + (month.slice(0, 4) === year ? '' : ' ' + month.slice(0, 4))

/** Expenses by month, the newest first: [{ id: '2027-01', title, list }]. */
export function monthsOf(store, expenses, year) {
  const months = new Map()
  const day = (rec) => store.value(rec, 'day') || ''
  for (const rec of expenses.slice().sort((a, b) => (day(a) < day(b) ? 1 : day(a) > day(b) ? -1 : a.c < b.c ? 1 : -1))) {
    const id = day(rec).slice(0, 7)
    if (!months.has(id)) months.set(id, [])
    months.get(id).push(rec)
  }
  return Array.from(months, ([id, list]) => ({ id: id || 'none', title: id ? monthWords(id, year) : 'Without a day', list }))
}

// ---- a year ----

/**
 * Every payment and expense, by the day the money moved: [{ id, kind: 'in' or 'out', day, amount (cents; an expense is
 * below zero, and so is a payment that went back), currency, who, client, invoice, text, category, way, receipt, project, billed }].
 * An invoice that was only given out is none of these.
 */
export function movements(store) {
  const book = bookOf(store)
  const v = (rec, field) => store.value(rec, field)
  const home = v(store.get('ws') || {}, 'currency') || 'USD'
  const out = []
  const paid = (payment, one) => out.push({ id: payment.id, kind: 'in', day: v(payment, 'day') || '', amount: v(payment, 'amount') || 0, currency: (one && one.currency) || home, who: one ? one.to : '', client: one ? one.client : null, invoice: one ? one.serial : '', text: v(payment, 'note') || '', category: '', way: v(payment, 'way') || '', receipt: '', project: '', billed: '' })
  for (const [id, list] of book.paidFor) for (const payment of list) paid(payment, book.invoices.get(id) || book.invoices.get(v(payment, 'document')) || null) // it may count for a draft that nobody has yet
  for (const payment of book.loose) paid(payment, null)
  for (const rec of store.list('expense')) {
    const project = store.get(v(rec, 'project') || '-')
    const [on] = book.spent.get(rec.id) || []
    out.push({ id: rec.id, kind: 'out', day: v(rec, 'day') || '', amount: -(v(rec, 'amount') || 0), currency: home, who: v(rec, 'payee') || '', client: null, invoice: '', text: v(rec, 'text') || '', category: v(rec, 'category') || '', way: v(rec, 'way') || '', receipt: receiptWords(store, rec), project: project ? v(project, 'name') || '' : v(rec, 'projectName') || '', billed: on && on.sent ? on.serial : '' })
  }
  return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.id < b.id ? -1 : 1))
}
/** The first year anything happened in, and the last: [2026, 2027]; both `year` when nothing did. */
export function yearsOf(store, year) {
  const days = [...movements(store).map((one) => one.day), ...papersOf(store).map((one) => one.day)].filter((day) => /^\d{4}-/.test(day)).map((day) => Number(day.slice(0, 4)))
  return [Math.min(year, ...days), Math.max(year, ...days)]
}
/** What was given out: invoices, and credit notes below zero. */
function papersOf(store) {
  const book = bookOf(store)
  const copies = (list, sign) => list.map((version) => store.value(version, 'copy')).map((copy) => ({ day: copy.day || '', currency: copy.currency, total: sign * (copy.totals.total || 0), tax: sign * (copy.totals.tax || 0) }))
  return [...copies(Array.from(book.invoices.values()).flatMap((one) => one.versions), 1), ...copies(book.notes, -1)]
}
/**
 * One year in the currency of the workspace: { came, spent, left, billed, tax (of what was billed), months: [{ month, came,
 * spent }], kinds: [{ kind, spent, n }], clients: [{ client, name, came, n }], list (its movements), others: what came in
 * in another currency and is in none of the sums [{ currency, came }], undated: how many movements have no day }
 */
export function yearOf(store, year) {
  const home = (store.get('ws') && store.value(store.get('ws'), 'currency')) || 'USD'
  const all = movements(store)
  const list = all.filter((one) => one.day.startsWith(year + '-'))
  const mine = list.filter((one) => one.currency === home)
  const sum = (some) => some.reduce((cents, one) => cents + one.amount, 0)
  const by = (some, keyOf) => {
    const groups = new Map()
    for (const one of some) groups.set(keyOf(one), (groups.get(keyOf(one)) || []).concat(one))
    return Array.from(groups)
  }
  const [came, spent] = [mine.filter((one) => one.kind === 'in'), mine.filter((one) => one.kind === 'out')]
  const papers = papersOf(store).filter((one) => one.day.startsWith(year + '-') && one.currency === home)
  return {
    came: sum(came), spent: 0 - sum(spent), left: sum(mine), billed: papers.reduce((cents, one) => cents + one.total, 0), tax: papers.reduce((cents, one) => cents + one.tax, 0), list,
    months: by(mine, (one) => one.day.slice(0, 7)).map(([month, some]) => ({ month, came: sum(some.filter((one) => one.kind === 'in')), spent: 0 - sum(some.filter((one) => one.kind === 'out')) })),
    kinds: by(spent, (one) => one.category).map(([kind, some]) => ({ kind, spent: 0 - sum(some), n: some.length })).sort((a, b) => b.spent - a.spent),
    clients: by(came, (one) => one.client || 'name ' + one.who).map(([, some]) => ({ client: some[0].client, name: some[some.length - 1].who, came: sum(some), n: some.length })).sort((a, b) => b.came - a.came),
    others: by(list.filter((one) => one.currency !== home), (one) => one.currency).map(([currency, some]) => ({ currency, came: sum(some) })),
    undated: all.filter((one) => !one.day).length,
  }
}

export const MONEY_COLUMNS = Object.freeze(['date', 'type', 'who', 'what', 'category', 'amount', 'currency', 'invoice', 'project', 'way', 'receipt', 'billed_on', 'id'])
/** Movements as a CSV file: what came in is above zero, what was spent below. It begins with a mark by which Excel knows it is UTF-8. */
export function moneyCsv(list) {
  const row = (one) => [csvField(one.day, false), one.kind === 'in' ? 'income' : 'expense', csvField(one.who), csvField(one.text), csvField(one.category), plainMoney(one.amount), csvField(one.currency), csvField(one.invoice), csvField(one.project), csvField(one.way), csvField(one.receipt), csvField(one.billed), csvField(one.id, false)].join(',')
  return '\ufeff' + [MONEY_COLUMNS.join(','), ...list.map(row)].join('\r\n') + '\r\n'
}
