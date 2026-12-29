// What a statement of the bank says about the books (docs/app/DESIGN.md, "The bank statement"): which line paid which invoice, and
// which is an expense. Pure. It only proposes; the page shows every line, and somebody confirms.
//
//   planBank(store, table, columns, { order, spent, currency })   line by line, what it could be. Changes nothing
//   bringBank(store, rows)                                        write down those that are ticked, as one step of undo
//
// A line leaves a mark on what came of it (`origin`), so a statement that begins before the last one ended brings nothing twice.
import { PlanfileError } from '../core/errors.js'
import { bookOf, invoiceOf } from './bill-read.js'
import { CATEGORIES } from './spend-read.js'
import { fold, knownOrigins, originsOf } from './table-in.js'
import { readCents, readDays } from './table.js'
import { daysBetween } from './time-days.js'

const NEAR = 7 // days between what somebody wrote down and what the bank says
const OURS = 'bank-' // how the marks of statements begin
const flat = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
const apart = (text) => ' ' + String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' '
const PLAIN = new Set(['the', 'and', 'for', 'inc', 'llc', 'ltd', 'corp', 'company', 'group', 'llp', 'studio', 'services', 'client'])

/** Whether these words name somebody: all that is not common, or how the name begins, as banks cut it off. */
export function names(words, name) {
  const parts = apart(name).trim().split(' ').filter((one) => one.length > 2 && !PLAIN.has(one))
  if (!parts.length) return false
  const all = apart(words)
  return parts.every((one) => all.includes(' ' + one + ' ')) || (flat(name).length >= 10 && flat(words).includes(flat(name).slice(0, 10)))
}
/** Whether these words have the number of an invoice in them. A short one has to stand by itself. */
export function numbered(words, serial) {
  const bare = flat(serial)
  if (bare.length < 3) return false
  return bare.length >= 7 ? flat(words).includes(bare) : apart(words).includes(apart(serial))
}
/** What a line of a bank says, as somebody would write it: "POS PURCHASE 01/15 SQ *CORNER CAFE 0042917 SALEM" is "Corner Cafe". */
export function tidy(text) {
  const all = String(text || '').replace(/\s+/g, ' ').trim()
  const cut = all
    .replace(/^(?:ach (?:credit|debit)\b[\s:.-]*|(?:pos|visa|debit|check ?card|card|recurring|ach|online|purchase|payment|withdrawal|authorized|on|dda|pre-?authorized)\b[\s:.-]*|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s+|(?:sq|tst|pp|paypal|py) ?\*\s*|(?<=[a-z] )\d{4}\s+(?=[a-z]))+/i, '')
    .replace(/\s+(?:#\s?\d+|\S*\d{4,}|x{2,}\d*)\b.*$/i, '')
    .replace(/[\s*#:.-]+$/, '')
  const name = /[a-z]{2}/i.test(cut) ? cut : all
  return /[a-z]/.test(name) ? name : name.toLowerCase().replace(/(^|[\s&/*.-])([a-z])/g, (_, a, b) => a + b.toUpperCase())
}

/** Whether what was spent stands below zero in this table: 'minus', or 'plus' as some cards write it. An account has a balance, and there it does. */
export function signOf(table, columns) {
  if (table.signed || columns.amount === null || table.head.some((name) => /bal(ance)?\b/i.test(name))) return 'minus'
  const cents = table.rows.map((row) => readCents(row[columns.amount] || '')).filter((one) => one)
  const below = cents.filter((one) => one < 0).length
  return below > 0 && below >= cents.length - below ? 'minus' : cents.length ? 'plus' : 'minus'
}

/** Two to four of these that come to exactly this much, the oldest first; or null. */
function together(list, amount, from = 0, left = 4) {
  if (amount === 0) return []
  if (left === 0 || amount < 0) return null
  for (let i = from; i < list.length; i++) {
    const rest = together(list, amount - list[i].left, i + 1, left - 1)
    if (rest) return [list[i], ...rest]
  }
  return null
}

/**
 * → { rows, unsure }. A row: { key, title, line, day, amount (below zero: it went out), state, why, sure, … }. state:
 *   'pays'    it paid what stands in `pays`: [{ document, amount }]. sure: its number or the client is named
 *   'spends'  an expense, as in `fields`. sure: that payee was paid before
 *   'in'      money that came in for nothing we know
 *   'like'    a payment or an expense of that amount, about that day, was written down by hand
 *   'here', 'gone'  it was brought in before, or was and was deleted
 *   'bad'     no day, no amount, or another currency
 */
export function planBank(store, table, columns, { order = null, spent = signOf(table, columns), currency = 'USD' } = {}) {
  const v = (rec, field) => store.value(rec, field)
  const at = (row, id) => (columns[id] === null || columns[id] === undefined ? '' : row[columns[id]] || '')
  const { days, unsure } = readDays(table.rows.map((row) => at(row, 'day')), order)
  const cents = table.rows.map((row) => {
    const [out, back] = [readCents(at(row, 'out')), readCents(at(row, 'in'))]
    if (out || back) return Math.abs(back || 0) - Math.abs(out || 0)
    const one = readCents(at(row, 'amount'))
    return one === null || spent === 'minus' ? one : -one
  })
  const origins = originsOf(table.rows.map((row, i) => (at(row, 'id') ? [at(row, 'id'), String(cents[i])] : [days[i] || '', String(cents[i]), at(row, 'text')]))).map((one) => OURS + one)
  const known = knownOrigins(store)
  const book = bookOf(store)
  const open = Array.from(book.invoices.values()).filter((one) => one.open > 0 && one.currency === currency).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.serial < b.serial ? -1 : 1))
    .map((one) => ({ one, left: one.open, serials: one.serial.split(', '), names: [one.to, one.client && store.get(one.client) && v(store.get(one.client), 'name'), ...(one.client ? store.list('contact', { where: { customer: one.client } }).map((rec) => v(rec, 'name')) : [])].filter(Boolean) }))
  const byHand = (type) => store.list(type).filter((rec) => !String(v(rec, 'origin') || '').startsWith(OURS))
  const written = { payment: byHand('payment'), expense: byHand('expense') }
  const paidBefore = new Map() // payee → how it was written down the last time
  for (const rec of store.list('expense')) if (flat(v(rec, 'payee')).length > 3) paidBefore.set(flat(v(rec, 'payee')), rec)
  const payees = Array.from(paidBefore).sort((a, b) => b[0].length - a[0].length)
  const kinds = new Map([...CATEGORIES, ...store.list('expense').map((rec) => v(rec, 'category')).filter(Boolean)].map((one) => [fold(one), one]))

  const rows = table.rows.map((row, i) => {
    const said = at(row, 'text') || at(row, 'more')
    const out = { key: 'r' + i, title: tidy(said) || 'Line ' + (i + 1), line: said, words: [said, at(row, 'more')].join(' '), day: days[i], amount: cents[i], origin: origins[i], sure: false }
    const foreign = at(row, 'currency').trim().toUpperCase()
    if (!out.day) return { ...out, state: 'bad', why: 'No day' }
    if (!out.amount) return { ...out, state: 'bad', why: 'No amount' }
    if (foreign && foreign !== currency) return { ...out, state: 'bad', why: 'In ' + foreign }
    if (known.live.has(out.origin)) return { ...out, state: 'here' }
    const type = out.amount > 0 ? 'payment' : 'expense'
    const like = written[type].filter((rec) => v(rec, 'amount') === Math.abs(out.amount) && v(rec, 'day') && Math.abs(daysBetween(v(rec, 'day'), out.day)) <= NEAR).sort((a, b) => Math.abs(daysBetween(v(a, 'day'), out.day)) - Math.abs(daysBetween(v(b, 'day'), out.day)))[0]
    if (like) written[type].splice(written[type].indexOf(like), 1)
    if (type === 'payment') return { ...out, state: like ? 'like' : 'in', ...(like ? { pays: [{ document: v(like, 'document'), amount: out.amount }] } : {}) }
    const [, before] = payees.find(([payee]) => flat(out.words).includes(payee)) || []
    const kind = kinds.get(fold(at(row, 'category')))
    const fields = { day: out.day, amount: -out.amount, payee: before ? v(before, 'payee') : out.title, category: (before && v(before, 'category')) || kind || null }
    return { ...out, title: fields.payee, fields, sure: !!before && !like, state: like ? 'like' : known.gone.has(out.origin) ? 'gone' : 'spends' }
  })

  // ---- what came in, and for which invoice. What is surest is settled first, and takes its invoice out of the way ----
  const pay = (row, list, sure) => {
    let rest = row.amount
    row.pays = list.map((each, i) => {
      const amount = i === list.length - 1 ? rest : Math.min(rest, each.left)
      rest -= amount
      each.left -= amount
      return { document: each.one.id, amount }
    }).filter((one) => one.amount > 0)
    Object.assign(row, { state: 'pays', sure })
  }
  const waiting = () => rows.filter((row) => row.state === 'in')
  const left = (fits = () => true) => open.filter((each) => each.left > 0 && fits(each))
  for (const row of waiting()) {
    const list = left((each) => each.serials.some((one) => numbered(row.words, one)))
    if (list.length) pay(row, list, row.amount <= list.reduce((sum, each) => sum + each.left, 0))
  }
  const ofThem = (row) => left((each) => each.one.day <= row.day && each.names.some((one) => names(row.words, one)))
  for (const row of waiting()) {
    const list = ofThem(row)
    const one = list.find((each) => each.left === row.amount)
    const some = one ? [one] : new Set(list.map((each) => each.one.client)).size === 1 ? together(list.slice(0, 12), row.amount) : null
    if (some) pay(row, some, true)
  }
  for (const row of waiting()) {
    const list = left((each) => each.left === row.amount && each.one.day <= row.day)
    if (list.length === 1 && waiting().filter((other) => other.amount === row.amount).length === 1) pay(row, list, false)
  }
  for (const row of waiting()) {
    const list = ofThem(row)
    if (list.length === 1 && row.amount < list[0].left) pay(row, list, false)
  }
  return { rows: rows.map((row) => (known.gone.has(row.origin) && (row.state === 'pays' || row.state === 'in') ? { ...row, state: 'gone' } : row)), unsure }
}

/** Those that somebody could tick as they are. */
export const canBring = (row) => row.state !== 'here' && row.state !== 'bad' && !!(row.fields || (row.pays && row.pays.length))
/**
 * Those that are ticked before anybody says something. After an Undo all of them were deleted: then the same ones are meant.
 * An expense from before the last line that is here was left out by somebody, and stays out.
 */
export const usualBank = (rows) => {
  const again = rows.some((row) => row.state === 'gone') && !rows.some((row) => row.state === 'here')
  const last = rows.reduce((day, row) => (row.state === 'here' && row.day > day ? row.day : day), '')
  return (row) => canBring(row) && ((row.sure && (row.state === 'pays' || (row.state === 'spends' && row.day > last))) || (again && row.state === 'gone'))
}

/** → { payments, expenses, came, spent }: how many, and how much */
export function bringBank(store, rows) {
  const done = { payments: 0, expenses: 0, came: 0, spent: 0 }
  for (const row of rows) for (const one of row.pays || []) if (!invoiceOf(store, one.document)) throw new PlanfileError('E_NOT_FOUND', 'an invoice one of them paid is not there any more', { id: one.document })
  store.tx('Bring in a bank statement', (t) => {
    for (const row of rows) {
      if (row.fields) {
        t.create('expense', { ...Object.fromEntries(Object.entries(row.fields).filter(([, value]) => value !== null && value !== undefined)), origin: row.origin })
        done.expenses++
        done.spent += row.fields.amount
      } else for (const one of row.pays) {
        t.create('payment', { document: one.document, day: row.day, amount: one.amount, note: row.line || null, origin: row.origin })
        done.payments++
        done.came += one.amount
      }
    }
  })
  return done
}
