// What the workspace knows of receipts (src/parts/receipt.js): names that read as a list, nothing lost with an expense, and files
// that find their expense.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { expensesCsv } from '../../../src/parts/lists-csv.js'
import { addReceipt, compare, freePath, lacksReceipt, likely, readName, receiptPath, receiptsOf, removeReceipt } from '../../../src/parts/receipt.js'
import { addExpense, removeExpense } from '../../../src/parts/spend-actions.js'

const t = suite('receipt')
let ms = Date.UTC(2027, 0, 20, 15)
let seed = 3
const now = () => (ms += 2000)
const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'aaaa' }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })

t.eq(receiptPath({ day: '2027-01-15', payee: 'Fontshop', amount: 104000 }, 'IMG_0042.JPG'), ['2027', '2027-01-15 Fontshop 1040.00.jpg'], 'by year, then day, shop and amount')
t.eq([receiptPath({ day: '2027-01-15', text: 'Train\nto Salem', amount: 5 }, 'scan')[1], receiptPath({ day: '2027-01-15', amount: 1200 }, 'a.pdf')[1]], ['2027-01-15 Train 0.05', '2027-01-15 Expense 12.00.pdf'], 'by what there is, when nobody said who was paid')
t.eq(['2027/2027-01-15 Fontshop 1040.00.pdf', 'IMG_20270116_101500.jpg', 'scan 12,50 2027.01.17.pdf', 'receipt.pdf', 'order 20271399.pdf'].map(readName), [{ day: '2027-01-15', amount: 104000 }, { day: '2027-01-16', amount: null }, { day: '2027-01-17', amount: 1250 }, { day: null, amount: null }, { day: null, amount: null }], 'a name says a day and an amount, where it does')

const font = addExpense(store, { day: '2027-01-15', amount: 104000, payee: 'Fontshop', receipts: [{ path: '2027/a.pdf', name: 'invoice.pdf', size: 10 }] })
const cafe = addExpense(store, { day: '2027-01-16', amount: 450, payee: 'Cafe' })
const rail = addExpense(store, { day: '2027-01-02', amount: 2400, payee: 'Rail', receipt: 'In the binder' })
const lacks = () => [font, cafe, rail].map((id) => lacksReceipt(store, store.get(id)))
t.eq([lacks(), receiptsOf(store, font).map((rec) => [store.value(rec, 'path'), store.value(rec, 'name')])], [[false, true, false], [['2027/a.pdf', 'invoice.pdf']]], 'written down along with the expense, in one step')
const id = addReceipt(store, cafe, { path: '2027/b.jpg' })
t.eq([addReceipt(store, cafe, { path: '2027/b.jpg' }) === id, receiptsOf(store, cafe).length], [true, 1], 'the same one twice is there once')
t.eq([freePath(store, '2027/c.pdf'), freePath(store, '2027/a.pdf')], ['2027/c.pdf', '2027/a 2.pdf'], 'a path nobody has yet')
const { lone, gone, found } = compare(store, ['2027/a.pdf', 'phone.jpg'])
t.eq([lone, gone.map((rec) => rec.id), found], [['phone.jpg'], [id], 1], 'what the folder has and the workspace does not, and the other way round')
t.ok(/2027\/a\.pdf/.test(expensesCsv(store, store.list('expense')).csv) && /In the binder/.test(expensesCsv(store, store.list('expense')).csv), 'the spreadsheet says where each one is')
removeReceipt(store, id)
t.eq(lacks(), [false, true, false], 'taken off')
t.eq([likely(store, { day: '2027-01-15', amount: null })[0].id, likely(store, { day: '2027-01-20', amount: 2400 })[0].id, likely(store, { day: null, amount: null }).length], [cafe, rail, 3], 'a file is offered to those without one of about its day, or of its amount')
removeExpense(store, font)
t.eq(store.list('receipt').length, 0, 'with the expense the receipt goes')
store.undo()
t.eq(receiptsOf(store, font).length, 1, 'and comes back with it')
let said = ''
try {
  addReceipt(store, 'ex_none', { path: 'x' })
} catch (err) {
  said = err.code
}
t.eq(said, 'E_NOT_FOUND', 'an expense that is gone takes none')
t.done()
