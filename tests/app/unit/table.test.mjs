// Lists from other programs (src/parts/table.js, table-in.js): read as they are written, nothing brought in twice, nothing
// that stands here overwritten, and what cannot be read is said and not guessed.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addClient, addContact, addWork } from '../../../src/parts/crm-actions.js'
import { clientsCsv, expensesCsv } from '../../../src/parts/lists-csv.js'
import { addExpense } from '../../../src/parts/spend-actions.js'
import { readCents, readDays, readTable, textOfBytes } from '../../../src/parts/table.js'
import { bringExpenses, bringPeople, guess, planExpenses, planPeople, usual } from '../../../src/parts/table-in.js'

const t = suite('table')
let seed = 23
function world() {
  let ms = Date.UTC(2027, 0, 4, 15)
  const now = () => (ms += 2000)
  const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'aaaa' }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio' }))
  return store
}
const bytes = (text) => new TextEncoder().encode(text)
const says = (run) => {
  try {
    run()
    return null
  } catch (err) {
    return err.message
  }
}

// ---- cells ----
t.eq(readTable('\ufeffName,Note\r\n"Smith, Anna","says ""hi""\nand more"\r\n\r\nBen,\r\n'), { head: ['Name', 'Note'], rows: [['Smith, Anna', 'says "hi"\nand more'], ['Ben', '']] }, 'quotes, commas and line ends in a cell, and empty rows')
t.eq([readTable('Name;Betrag\nA;1,50\nB;2,00\n').head, readTable('a\tb\n1\t2\n').head, readTable('sep=;\nx;y\n1;2').head], [['Name', 'Betrag'], ['a', 'b'], ['x', 'y']], 'whatever parts the cells')
t.eq(readTable('My Bank\nAccount 123\n\nDate,Description,Amount\n01/15/2027,Shop,5.00\n01/16/2027,Train,6.00\n'), { head: ['Date', 'Description', 'Amount'], rows: [['01/15/2027', 'Shop', '5.00'], ['01/16/2027', 'Train', '6.00']] }, 'what a bank writes above its table is left out')
t.eq(readTable('01/15/2027,-5.00,Shop\n01/16/2027,-6.00,Train\n').head, ['Column 1', 'Column 2', 'Column 3'], 'a table without headings loses no line')
t.eq(readTable('Phone,Phone,\n1,2,3\n').head, ['Phone', 'Phone (2)', 'Column 3'], 'every column has a name of its own')
t.eq(readTable("Name,Phone\nA,'+1 555 0100\n").rows, [['A', '+1 555 0100']], 'the mark that keeps a spreadsheet from computing is no part of it')
t.eq([textOfBytes(bytes('Zo\u00eb')), textOfBytes(new Uint8Array([0x5a, 0x6f, 0xeb])), textOfBytes(new Uint8Array([0xff, 0xfe, 0x41, 0]))], ['Zo\u00eb', 'Zo\u00eb', 'A'], 'UTF-8, what Excel writes, and UTF-16')
t.eq([says(() => textOfBytes(new Uint8Array([0x50, 0x4b, 3, 4]))).includes('save it as CSV'), says(() => readTable('BEGIN:VCARD')).includes('CSV'), says(() => readTable('<html>')), says(() => readTable(' \n'))], [true, true, 'it is not a table', 'there is nothing in it'], 'what is no table is told as what it is')

// ---- days ----
t.eq(readDays(['1/15/2027', '2/3/27']), { days: ['2027-01-15', '2027-02-03'], unsure: false }, 'one day after the 12th says how all are written')
t.eq(readDays(['15/1/2027', '2/3/2027']), { days: ['2027-01-15', '2027-03-02'], unsure: false }, 'also the other way round')
t.eq([readDays(['2/3/2027', '4/5/2027']), readDays(['2/3/2027'], 'dmy').days], [{ days: ['2027-02-03', '2027-04-05'], unsure: true }, ['2027-03-02']], 'when it could be either, it says so, and can be told')
t.eq(readDays(['2027-01-15', '20270115', '2027-01-15T10:00:00Z', 'Jan 15, 2027', 'Fri, January 15 2027', '15 Jan 2027', '15-Jan-27', '15.1.2027', '2027-02-30', 'soon', '']).days, [...Array(8).fill('2027-01-15'), null, null, null], 'other ways to write a day, and none that does not exist')

// ---- amounts ----
t.eq(['$1,234.50', '1.234,50 \u20ac', '(45.00)', '45.00-', '-$12', '1234.5', '1,234', '12,5', "1'234.00", 'USD 7.10', '\u22123.20', '1,234,567.89', '0.99', '-', 'abc', '1.2.3', '12.345,6,7', '', 'Phone 1', '7.10 DR', '3 pages'].map(readCents), [123450, 123450, -4500, -4500, -1200, 123450, 123400, 1250, 123400, 710, -320, 123456789, 99, null, null, null, null, null, null, -710, null], 'amounts as people and programs write them, and null for what is none')

// ---- clients and contacts ----
{
  const store = world()
  const old = addClient(store, { name: 'Harbor Bakery', website: 'harbor.example' })
  addContact(store, { id: old }, { name: 'Anna Berg', email: 'anna@example.com' })
  const table = readTable(['Company,First Name,Last Name,E-mail Address,Business Phone,Web Page,Business Street,Business City,Business State,Business Postal Code', 'harbor  bakery,Anna,Berg,anna@example.com,555 0100,other.example,1 Pier Rd,Salem,OR,97301', 'Lumen,Tom,Reyes,tom@example.com,,,,,,', 'Lumen,Ida,Moss,ida@example.com,,lumen.example,,,,', ',Pat,Lee,pat@example.com,,,,,,', ',,,,5,,,,,'].join('\n'))
  const { kind, columns } = guess(table)
  t.eq(kind, 'people', 'it is a list of people')
  const plan = planPeople(store, table, columns.people)
  t.eq(plan.map((one) => [one.title, one.state, one.why || null]), [['Anna Berg', 'fills', null], ['Tom Reyes', 'new', null], ['Ida Moss', 'new', null], ['Pat Lee', 'new', null], ['Row 5', 'bad', 'No name']], 'row by row, what would come of it')
  t.eq(planPeople(store, table, columns.people, { solo: false })[3].state, 'alone', 'somebody without a company can be left out')
  t.eq(bringPeople(store, plan.filter(usual(plan))), { clients: 2, contacts: 3, filled: 1 }, 'two people of one company are one client')
  const names = () => store.list('customer').map((rec) => [store.value(rec, 'name'), store.children(rec.id, 'contact').map((one) => store.value(one, 'name'))]).sort()
  t.eq(names(), [['Harbor Bakery', ['Anna Berg']], ['Lumen', ['Tom Reyes', 'Ida Moss']], ['Pat Lee', ['Pat Lee']]], 'all of them are here')
  const [anna] = store.children(old, 'contact')
  t.eq([store.value(anna, 'phone'), store.value(store.get(old), 'website'), store.value(store.get(old), 'address')], ['555 0100', 'harbor.example', '1 Pier Rd\nSalem, OR 97301'], 'what was missing is there, and what stood here stays')
  t.eq(store.value(store.list('customer').find((rec) => store.value(rec, 'name') === 'Lumen'), 'website'), 'lumen.example', 'the second row of a client gives what the first did not')
  const again = planPeople(store, table, columns.people)
  t.eq([again.map((one) => one.state), store.list('contact').length], [['here', 'here', 'here', 'here', 'bad'], 4], 'the same file again brings nothing')
  store.undo()
  t.eq([names(), store.value(store.children(old, 'contact')[0], 'phone')], [[['Harbor Bakery', ['Anna Berg']]], null], 'one step of undo takes all of it back')
}
{ // our own list comes back as it went out
  const store = world()
  const a = addClient(store, { name: 'Harbor Bakery', contact: 'Anna Berg', email: 'anna@example.com', phone: '+1 555 0100', address: '1 Pier Rd\nSalem' })
  addContact(store, { id: a }, { name: 'Ben Cole', role: 'Chef' })
  addClient(store, { name: '=Sum, Ltd', email: 'sum@example.com' })
  const table = readTable(clientsCsv(store, store.list('customer')).csv)
  const { kind, columns } = guess(table)
  t.eq([kind, planPeople(store, table, columns.people).map((one) => one.state)], ['people', ['here', 'here', 'here']], 'the list this app writes is known row by row')
  const other = world()
  bringPeople(other, planPeople(other, table, columns.people))
  const shape = (one) => one.list('customer').map((rec) => [...['name', 'email', 'phone', 'address'].map((f) => one.value(rec, f)), one.children(rec.id, 'contact').map((c) => ['name', 'role', 'email', 'phone'].map((f) => one.value(c, f)))]).sort()
  t.eq(shape(other), shape(store), 'and makes the same clients in another workspace')
}
{ // Google writes many columns
  const table = readTable('First Name,Middle Name,Last Name,Organization Name,Organization Title,Notes,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Label,Phone 1 - Value,Address 1 - Formatted\nAnna,,Berg,Harbor Bakery,Owner,Met at the fair,* Work,anna@example.com,Mobile,555 0100,"1 Pier Rd\nSalem, OR 97301"\n')
  const store = world()
  bringPeople(store, planPeople(store, table, guess(table).columns.people))
  const [client] = store.list('customer')
  const [person] = store.list('contact')
  t.eq([['name', 'address', 'notes'].map((f) => store.value(client, f)), ['name', 'role', 'email', 'phone'].map((f) => store.value(person, f))], [['Harbor Bakery', '1 Pier Rd\nSalem, OR 97301', 'Met at the fair'], ['Anna Berg', 'Owner', 'anna@example.com', '555 0100']], 'contacts from Google')
}

// ---- expenses ----
{
  const store = world()
  const client = addClient(store, { name: 'Harbor Bakery' })
  const web = addWork(store, { name: 'New Shop', client: { id: client } })
  addExpense(store, { day: '2027-01-05', amount: 1200, payee: 'Train' })
  const text = ['Date,Vendor,Description,Category,Amount,Project,Billable,Currency', '1/15/2027,Fontshop,Two fonts,software,"$1,040.00",new shop,yes,USD', '1/16/2027,Cafe,Coffee,Meals,4.50,,,', '1/16/2027,Cafe,Coffee,Meals,4.50,,,', '1/5/2027,Oregon Rail,,Travel,12.00,,,', '1/17/2027,Hotel,,Travel,80.00,,,EUR', 'soon,Shop,,,5,,,', '1/18/2027,Shop,,,,,,', '1/19/2027,Fontshop,Refund,,-20.00,,,'].join('\n')
  const table = readTable(text)
  const { kind, columns } = guess(table)
  const plan = () => planExpenses(store, table, columns.expenses).rows
  t.eq([kind, plan().map((one) => one.why || one.state)], ['expenses', ['new', 'new', 'new', 'like', 'In EUR', 'No day', 'No amount', 'Came back']], 'row by row, and what cannot come says why')
  t.eq(bringExpenses(store, plan().filter(usual(plan()))), 3, 'two coffees on one day are two')
  const font = store.list('expense').find((rec) => store.value(rec, 'payee') === 'Fontshop')
  t.eq(['day', 'amount', 'text', 'category', 'project', 'projectName', 'billable'].map((f) => store.value(font, f)), ['2027-01-15', 104000, 'Two fonts', 'Software', web, 'New Shop', true], 'with its kind and its project as they are called here')
  t.eq(plan().map((one) => one.state).slice(0, 4), ['here', 'here', 'here', 'like'], 'the same file again brings nothing')
  const longer = readTable(text + '\n1/16/2027,Cafe,Coffee,Meals,4.50,,,\n1/20/2027,Print,,,9,,,')
  t.eq(planExpenses(store, longer, guess(longer).columns.expenses).rows.filter((one) => one.state === 'new').map((one) => one.title), ['Cafe', 'Print'], 'a longer one only what is new in it')
  store.undo()
  t.eq([store.list('expense').length, plan().map((one) => one.state).slice(0, 3), plan().filter(usual(plan())).length], [1, ['gone', 'gone', 'gone'], 3], 'after an Undo they can come again')
  bringExpenses(store, plan().filter(usual(plan())))
  store.tx('x', (x) => x.remove(store.list('expense').find((rec) => store.value(rec, 'payee') === 'Fontshop').id))
  t.eq(planExpenses(store, longer, guess(longer).columns.expenses).rows.filter(usual(planExpenses(store, longer, guess(longer).columns.expenses).rows)).map((one) => one.title), ['Cafe', 'Print'], 'one that somebody deleted does not come back by itself')
}
{
  const store = world()
  const table = readTable('01/15/2027,-5.00,Shop\n01/16/2027,-6.00,Train\n01/17/2027,900.00,Client\n')
  const { kind, columns } = guess(table)
  t.eq([kind, planExpenses(store, table, columns.expenses).rows.map((one) => [one.title, one.amount, one.state])], ['expenses', [['Shop', 500, 'new'], ['Train', 600, 'new'], ['Client', -90000, 'back']]], 'without headings, and spent below zero as banks write it')
}
{
  const store = world()
  addExpense(store, { day: '2027-01-05', amount: 1200, payee: 'Train', text: 'To Salem', category: 'Travel', way: 'Card', receipt: 'Mail' })
  const table = readTable(expensesCsv(store, store.list('expense')).csv)
  const { kind, columns } = guess(table)
  t.eq([kind, planExpenses(store, table, columns.expenses).rows.map((one) => one.state)], ['expenses', ['here']], 'the list this app writes is known')
  const other = world()
  bringExpenses(other, planExpenses(other, table, columns.expenses).rows)
  t.eq(['day', 'amount', 'payee', 'text', 'category', 'way', 'receipt'].map((f) => other.value(other.list('expense')[0], f)), ['2027-01-05', 1200, 'Train', 'To Salem', 'Travel', 'Card', 'Mail'], 'and comes into another workspace as it was')
}
t.done()
