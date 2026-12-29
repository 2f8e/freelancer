// What a statement of the bank says about the books (src/parts/bank.js): the right invoice is paid, nothing comes twice, and
// what is not sure is not ticked.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { bringBank, canBring, names, numbered, planBank, signOf, tidy, usualBank } from '../../../src/parts/bank.js'
import { addInvoice, addPayment, issue } from '../../../src/parts/bill-actions.js'
import { bookOf, invoiceOf } from '../../../src/parts/bill-read.js'
import { addClient } from '../../../src/parts/crm-actions.js'
import { addLine } from '../../../src/parts/paper-actions.js'
import { addExpense } from '../../../src/parts/spend-actions.js'
import { guess } from '../../../src/parts/table-in.js'
import { readTable } from '../../../src/parts/table.js'

const t = suite('bank')
let seed = 5
const T0 = Date.UTC(2027, 0, 4, 15)
function world() {
  let ms = T0
  const now = () => (ms += 2000)
  const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'aaaa' }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio' }))
  return store
}
/** An invoice somebody has. → its id */
function bill(store, client, price, day = '2027-01-04') {
  const id = addInvoice(store, { client: { id: client } })
  const line = store.list('line', { where: { document: id } })[0]
  const item = line ? line.id : addLine(store, id, 'item')
  store.tx('Price', (x) => x.update(item, { role: 'item', text: 'Work', price }))
  issue(store, id, { today: day, now: T0 })
  return id
}
const planOf = (store, text, how) => {
  const table = readTable(text)
  return planBank(store, table, guess(table).columns.bank, how).rows
}
const brief = (rows) => rows.map((row) => [row.state, row.sure])

// ---- words ----
t.eq(['POS PURCHASE 01/15 SQ *CORNER CAFE 0042917 SALEM OR', 'CHECKCARD 0115 ADOBE INC', 'Cardinal Print', 'DEBIT CARD PURCHASE - FONTSHOP #1234 PORTLAND', 'Online Payment 12345678', 'ZELLE FROM ANNA BERG', 'ACH CREDIT HARBOR BAKERY'].map(tidy), ['Corner Cafe', 'Adobe Inc', 'Cardinal Print', 'Fontshop', 'Online Payment 12345678', 'Zelle From Anna Berg', 'Harbor Bakery'], 'a line as somebody would write it')
t.eq([names('ACH CREDIT HARBOR BAKERY LLC', 'Harbor Bakery'), names('ACH HARBORBAKER 0042', 'Harbor Bakery'), names('HARBOR FREIGHT TOOLS', 'Harbor Bakery'), names('Annapolis Berg', 'Anna Berg'), names('THE COMPANY LLC', 'The Company')], [true, true, false, false, false], 'who is named, also where the bank cuts the name off')
t.eq([numbered('INV 2027-001 thanks', '2027-001'), numbered('INV2027001', '2027-001'), numbered('ref 88001234', '1234'), numbered('invoice 1234', '1234'), numbered('x', '7')], [true, true, false, true, false], 'the number of an invoice, and not a part of another number')

// ---- which column, and which sign ----
{
  const chase = 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,01/15/2027,ADOBE,-22.99,ACH_DEBIT,100.00,,\n'
  const capital = 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2027-01-15,2027-01-16,1234,ADOBE,Software,22.99,\n2027-01-17,2027-01-18,1234,PAYMENT,,,500.00\n'
  const america = 'Description,,Summary Amt.\nBeginning balance as of 01/01/2027,,"1,000.00"\nTotal debits,,"-5.00"\n\nDate,Description,Amount,Running Bal.\n01/01/2027,Beginning balance as of 01/01/2027,,"1,000.00"\n01/15/2027,ADOBE,"-22.99","977.01"\n'
  const amex = 'Date,Description,Amount\n01/15/2027,ADOBE,22.99\n01/16/2027,FONTSHOP,10.00\n01/17/2027,AUTOPAY THANK YOU,-500.00\n'
  const ofx = 'OFXHEADER:100\n\n<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20270115120000[-8:PST]<TRNAMT>-22.99<FITID>A1<NAME>ADOBE &amp; CO<MEMO>Monthly</STMTTRN>\n<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20270116<TRNAMT>900.00<FITID>A2<NAME>DEPOSIT\n</STMTTRN></BANKTRANLIST></OFX>'
  const seen = (text) => {
    const table = readTable(text)
    const { kind, columns } = guess(table)
    return [kind, signOf(table, columns.bank), planBank(world(), table, columns.bank).rows.map((row) => [row.title, row.day, row.amount])]
  }
  t.eq(seen(chase), ['bank', 'minus', [['Adobe', '2027-01-15', -2299]]], 'a bank that writes debits below zero')
  t.eq(seen(capital), ['bank', 'minus', [['Adobe', '2027-01-15', -2299], ['Payment', '2027-01-17', 50000]]], 'a card with two columns')
  t.eq(seen(america), ['bank', 'minus', [['Beginning balance as of', '2027-01-01', null], ['Adobe', '2027-01-15', -2299]]], 'sums above the headings are not the headings')
  t.eq(seen(amex)[1], 'plus', 'a card that writes what was spent above zero')
  t.eq(seen(amex)[2], [['Adobe', '2027-01-15', -2299], ['Fontshop', '2027-01-16', -1000], ['Autopay Thank You', '2027-01-17', 50000]], 'is read the right way round')
  t.eq(seen('Date,Description,Amount,Balance\n01/15/2027,DEPOSIT,900.00,900.00\n')[2], [['Deposit', '2027-01-15', 90000]], 'an account into which money only came')
  t.eq(seen(ofx), ['bank', 'minus', [['ADOBE & CO', '2027-01-15', -2299], ['Deposit', '2027-01-16', 90000]].map(([a, ...rest]) => [a === 'ADOBE & CO' ? 'Adobe & Co' : a, ...rest])], 'a file for Quicken')
}

// ---- which invoice ----
{
  const store = world()
  const bakery = addClient(store, { name: 'Harbor Bakery', contact: 'Anna Berg' })
  const lumen = addClient(store, { name: 'Lumen Architects' })
  const north = addClient(store, { name: 'Northwind' })
  const a = bill(store, bakery, 120000)
  const b = bill(store, bakery, 30000)
  const c = bill(store, lumen, 250000)
  const d = bill(store, north, 70000)
  const e = bill(store, north, 99900)
  const serial = invoiceOf(store, c).serial
  const head = 'Date,Description,Amount,Balance\n'
  const pays = (text) => planOf(store, head + text).map((row) => [row.state, row.sure, (row.pays || []).map((one) => [one.document, one.amount])])
  t.eq(pays(`01/20/2027,WIRE ${serial.replace('-', ' ')} LUMEN,1000.00,0`), [['pays', true, [[c, 100000]]]], 'its number names it, and a part of it is a part')
  t.eq(pays('01/20/2027,ACH HARBOR BAKERY,300.00,0'), [['pays', true, [[b, 30000]]]], 'the client and the amount')
  t.eq(pays('01/20/2027,ZELLE FROM ANNA BERG,1500.00,0'), [['pays', true, [[a, 120000], [b, 30000]]]], 'two at once, paid by the contact')
  t.eq(pays('01/20/2027,DEPOSIT,2500.00,0'), [['pays', false, [[c, 250000]]]], 'only the amount fits: proposed, and not ticked')
  t.eq(pays('01/20/2027,DEPOSIT,700.00,0\n01/21/2027,DEPOSIT,700.00,0').map((one) => one[0]), ['in', 'in'], 'two of that amount: nobody can tell')
  t.eq(pays('01/20/2027,LUMEN ARCHITECTS,900.00,0'), [['pays', false, [[c, 90000]]]], 'a part of the only open one is a guess')
  t.eq(pays('01/02/2027,HARBOR BAKERY,300.00,0'), [['in', false, []]], 'nobody pays before there is an invoice')
  t.eq(pays('01/20/2027,INTEREST,1.12,0'), [['in', false, []]], 'other money is for none of them')
  t.eq(pays('01/20/2027,NORTHWIND,700.00,0\n01/22/2027,NORTHWIND,999.00,0\n01/23/2027,NORTHWIND,700.00,0'), [['pays', true, [[d, 70000]]], ['pays', true, [[e, 99900]]], ['in', false, []]], 'an invoice is paid once')
  addPayment(store, d, { day: '2027-01-19', amount: 70000 })
  t.eq(brief(planOf(store, head + '01/22/2027,NORTHWIND,700.00,0')), [['like', false]], 'what was written down by hand is not proposed again')
  store.tx('Other', (x) => x.update('ws', { currency: 'EUR' }))
  t.eq(planOf(store, head + '01/20/2027,ACH HARBOR BAKERY,300.00,0', { currency: 'EUR' }).map((row) => row.state), ['in'], 'an invoice in another currency is not paid with it')
}

// ---- what was spent, and the same file again ----
{
  const store = world()
  const client = addClient(store, { name: 'Harbor Bakery' })
  const one = bill(store, client, 120000)
  addExpense(store, { day: '2026-12-15', amount: 2299, payee: 'Adobe', category: 'Software' })
  addExpense(store, { day: '2027-01-14', amount: 1200, payee: 'Oregon Rail' })
  const text = 'Date,Description,Amount,Balance\n01/15/2027,ADOBE *CREATIVE CLOUD 408,-22.99,1\n01/15/2027,OREGON RAIL,-12.00,1\n01/16/2027,CORNER CAFE,-4.50,1\n01/16/2027,CORNER CAFE,-4.50,1\n01/20/2027,HARBOR BAKERY,1200.00,1\nsoon,x,1.00,1\n'
  const rows = () => planOf(store, text)
  t.eq(rows().map((row) => [row.state, row.sure, row.title]), [['spends', true, 'Adobe'], ['like', false, 'Oregon Rail'], ['spends', false, 'Corner Cafe'], ['spends', false, 'Corner Cafe'], ['pays', true, 'Harbor Bakery'], ['bad', false, 'x']], 'a payee from before is known, and what is here is seen')
  t.eq(rows()[0].fields, { day: '2027-01-15', amount: 2299, payee: 'Adobe', category: 'Software' }, 'with the kind of cost it had')
  t.eq(rows().map(canBring), [true, true, true, true, true, false], 'all but the last can be ticked')
  const done = bringBank(store, rows().filter((row, i) => usualBank(rows())(row) || i === 2))
  t.eq([done, invoiceOf(store, one).open, store.list('expense').length], [{ payments: 1, expenses: 2, came: 120000, spent: 2749 }, 0, 4], 'the invoice is paid and the expenses are there')
  t.eq(['day', 'amount', 'note'].map((f) => store.value(store.list('payment')[0], f)), ['2027-01-20', 120000, 'HARBOR BAKERY'], 'the payment says what the bank said')
  t.eq(rows().map((row) => row.state), ['here', 'like', 'here', 'spends', 'here', 'bad'], 'the same file again: only what did not come')
  t.eq(rows().filter(usualBank(rows())).length, 0, 'and nothing is ticked')
  store.undo()
  t.eq([invoiceOf(store, one).open, rows().map((row) => row.state), rows().filter(usualBank(rows())).length], [120000, ['gone', 'like', 'gone', 'spends', 'gone', 'bad'], 3], 'one Undo takes it back, and then it can come again')
  bringBank(store, rows().filter(usualBank(rows())))
  t.eq([invoiceOf(store, one).open, bookOf(store).loose.length], [0, 0], 'as before')
  let said = ''
  try {
    bringBank(store, [{ day: '2027-01-20', pays: [{ document: 'd_none', amount: 1 }] }])
  } catch (err) {
    said = err.message
  }
  t.eq([said.includes('not there any more'), store.list('payment').length], [true, 1], 'an invoice that is gone is no invoice to pay')
}
t.done()
