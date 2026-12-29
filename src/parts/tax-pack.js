// What somebody hands to their accountant for a year (docs/app/DESIGN.md, "Tax time"): tables of what came in, what was spent and what was
// paid to the state, and which papers and receipts go along. Pure; pages/taxes.js puts them into one ZIP file.
import { bookOf } from './bill-read.js'
import { receiptsOf } from './receipt.js'
import { csvField } from './time-report.js'
import { plainMoney } from './time-words.js'

const table = (heads, rows) => '\ufeff' + [heads.join(','), ...rows.map((row) => row.join(','))].join('\r\n') + '\r\n'
const text = (words) => csvField(words || '')
const plain = (words) => csvField(words || '', false)
export const lineName = (system, id) => (id === 'none' ? 'Not a cost of the business' : ((system.lines || []).find((one) => one.id === id) || { label: 'Costs' }).label)

/** The invoices and credit notes somebody got in the year, and those that were paid in it: versions, the oldest first. */
export function papersFor(store, year) {
  const book = bookOf(store)
  const within = (day) => String(day || '').startsWith(year + '-')
  const paid = (one) => (book.paidFor.get(one.id) || []).some((payment) => within(store.value(payment, 'day')))
  const mine = [...Array.from(book.invoices.values()).flatMap((one) => one.versions.filter((version) => paid(one) || within(store.value(version, 'copy').day))), ...book.notes.filter((note) => within(store.value(note, 'copy').day))]
  return mine.sort((a, b) => (store.value(a, 'copy').day < store.value(b, 'copy').day ? -1 : store.value(a, 'copy').day > store.value(b, 'copy').day ? 1 : a.c < b.c ? -1 : 1))
}
/** The files of the receipts of a year: paths inside the folder. */
export const receiptPaths = (store, now) => now.books.list.filter((one) => one.kind === 'out' && store.get(one.id)).flatMap((one) => receiptsOf(store, one.id).map((rec) => store.value(rec, 'path')))

/** The tables: [{ name, text }]. `now`: what taxYear() says. */
export function tablesOf(store, now) {
  const { books, system, payments, report } = now
  const v = (rec, field) => store.value(rec, field)
  const line = (id) => (system.lines && id && id !== 'none' ? id : '')
  const spent = books.list.filter((one) => one.kind === 'out')
  const first = system.lines ? system.lines[0] : { id: null, label: 'Income' }
  const costs = books.lines.flatMap((one) => (system.lines || one.id === 'none' ? [[line(one.id), text(lineName(system, one.id)), text([...one.kinds.map((each) => each.kind || 'without a kind'), ...one.extra.map((each) => each.words)].join('; ')), plainMoney(one.spent), plainMoney(one.cents)]] : one.kinds.map((each) => ['', text(each.kind || 'Without a kind'), '', plainMoney(each.spent), plainMoney(each.spent)])))
  return [
    { name: 'Summary.csv', text: table(['line', 'what', 'made_of', 'amount', 'counted'], [
      [line(first.id), text(first.label), 'without sales tax', plainMoney(books.came + books.collected), plainMoney(books.came)],
      ...costs,
      ['', 'All costs', '', '', plainMoney(books.costs)],
      ['', 'What is left', '', '', plainMoney(books.profit)],
      ...(books.collected ? [['', 'Sales tax in what came in', '', plainMoney(books.collected), '']] : []),
    ]) },
    { name: 'Income.csv', text: table(['date', 'who', 'invoice', 'came_in', 'sales_tax_in_it', 'income', 'way', 'note'], books.list.filter((one) => one.kind === 'in').map((one) => [plain(one.day), text(one.who), text(one.invoice), plainMoney(one.amount), plainMoney(one.tax), plainMoney(one.amount - one.tax), text(one.way), text(one.text)])) },
    { name: 'Expenses.csv', text: table(['date', 'paid_to', 'what', 'kind', ...(system.lines ? ['line'] : []), 'amount', 'way', 'receipt'], spent.map((one) => [plain(one.day), text(one.who), text(one.text), text(one.category), ...(system.lines ? [one.line === 'none' ? 'none' : one.line] : []), plainMoney(0 - one.amount), text(one.way), text(one.receipt)])) },
    ...(payments.length ? [{ name: 'Tax payments.csv', text: table(['date', 'to', 'amount', 'note'], payments.map((rec) => [plain(v(rec, 'day')), text(v(rec, 'to') === 'state' ? 'State' : system.states ? 'Federal' : 'Tax office'), plainMoney(v(rec, 'amount') || 0), text(v(rec, 'note'))])) }] : []),
    ...(report && now.contractors.length ? [{ name: 'Contractors.csv', text: table(['who', 'paid'], now.contractors.map((one) => [text(one.name), plainMoney(one.cents)])) }] : []),
  ]
}

/** The page that lies on top. `gone`: receipts whose file could not be put in; `others`: sums in another currency, in words; `unsent`: numbers of invoices nobody ever got. */
export function readMe(now, { business, currency, day, papers, receipts, gone, others = [], unsent = [] }) {
  const { year, system, books, report } = now
  const money = (cents) => plainMoney(cents) + ' ' + currency
  return [
    (business || 'The business') + ', ' + year, 'Put together on ' + day + ' with Freelancer. Money counts on the day it moved.' + (now.over ? '' : ' The year is not over yet.'), '',
    'Came in, without sales tax: ' + money(books.came), 'Costs that count: ' + money(books.costs), 'Left: ' + money(books.profit), 'Tax paid ahead for the year: ' + money(now.paid), '',
    'What is in here',
    '- Summary.csv: every ' + (system.lines ? 'line of Schedule C' : 'kind of cost') + ' with its sum', '- Income.csv and Expenses.csv: every payment and every cost',
    now.payments.length && '- Tax payments.csv: what was paid ahead', report && now.contractors.length && '- Contractors.csv: who was paid ' + money(report.cents) + ' or more (' + report.words + ')',
    papers && '- Invoices: ' + papers + ' of them as PDF, those of the year and those paid in it', receipts && '- Receipts: ' + receipts + ', as Expenses.csv names them', '',
    'Good to know', ...system.notes(year).map((one) => '- ' + one), ...others.map((one) => '- ' + one + ' came in as well and is in none of the sums.'),
    ...(unsent.length ? ['- Numbers of invoices that were taken back before anybody got them: ' + unsent.join(', ')] : []),
    ...(books.undated ? ['- Payments or expenses without a day, which are not in here: ' + books.undated] : []),
    ...(now.large.length ? ['- Costs that may belong on line ' + system.large.line + ': ' + now.large.map((one) => (one.text || one.who || one.category).split('\n')[0] + ', ' + money(0 - one.amount)).join('; ')] : []),
    ...(gone.length ? ['', 'Receipts that are not in here, because their files were not found', ...gone.map((one) => '- ' + one)] : []), '',
  ].filter((one) => one !== false && one !== 0 && one !== null && one !== undefined).join('\r\n')
}
