// Receipts (docs/app/DESIGN.md, "Receipts"): files in a folder beside the workspace, and what the workspace knows of them. Pure. The
// folder itself is the skeleton's (planfile.folder), and pages/receipts.js brings the two together.
import { PlanfileError } from '../core/errors.js'

export const FOLDER = 'Receipts'
const v = (store, rec, field) => store.value(rec, field)
const whole = (cents) => Math.floor(Math.abs(cents) / 100) + '.' + String(Math.abs(cents) % 100).padStart(2, '0')

export const receiptsOf = (store, expenseId) => store.children(expenseId, 'receipt').filter((rec) => v(store, rec, 'path'))
/** Where the receipt of an expense is, in words: its files, and what somebody wrote. */
export const receiptWords = (store, rec) => [...receiptsOf(store, rec.id).map((one) => v(store, one, 'path')), v(store, rec, 'receipt')].filter(Boolean).join(', ')
/** Whether nothing says where its receipt is. */
export const lacksReceipt = (store, rec) => receiptWords(store, rec) === ''

/** The names on the way to a receipt: by year, then day, who was paid and how much, so that the folder reads as a list. */
export function receiptPath({ day, payee, text, category, amount }, fileName) {
  const [ending] = /\.[a-z0-9]{1,8}$/i.exec(fileName) || ['']
  const who = (payee || String(text || '').split('\n')[0] || category || 'Expense').slice(0, 60)
  return [day.slice(0, 4), [day, who, whole(amount)].join(' ') + ending.toLowerCase()]
}
/** A path nobody has yet, for a file the app cannot look for itself: 'a.pdf', 'a 2.pdf'. */
export function freePath(store, path) {
  const taken = new Set(store.list('receipt').map((rec) => v(store, rec, 'path')))
  const [, base, ending] = /^(.*?)(\.[a-z0-9]{1,8})?$/i.exec(path)
  for (let n = 1; ; n++) {
    const one = n === 1 ? path : base + ' ' + n + (ending || '')
    if (!taken.has(one)) return one
  }
}

/** Write down that this file is a receipt of this expense. Said twice it is there once. */
export function addReceipt(store, expenseId, { path, name = null, size = null }) {
  const rec = store.get(expenseId)
  if (!rec || rec.type !== 'expense') throw new PlanfileError('E_NOT_FOUND', 'the expense is not there any more', { id: expenseId })
  const same = receiptsOf(store, expenseId).find((one) => v(store, one, 'path') === path)
  return same ? same.id : store.tx('Add receipt', (t) => t.create('receipt', { expense: expenseId, path, name, size }))
}
/** The expense no longer has it. The file stays in the folder. */
export function removeReceipt(store, id) {
  if (!store.get(id)) throw new PlanfileError('E_NOT_FOUND', 'the receipt is not there any more', { id })
  store.tx('Take the receipt off', (t) => t.remove(id))
}

/** What the folder and the workspace know of each other: { lone: paths no expense has, gone: receipts whose file is not there, found }. */
export function compare(store, paths) {
  const there = new Set(paths)
  const known = store.list('receipt').filter((rec) => v(store, rec, 'path'))
  const mine = new Set(known.map((rec) => v(store, rec, 'path')))
  const gone = known.filter((rec) => !there.has(v(store, rec, 'path')))
  return { lone: paths.filter((path) => !mine.has(path)), gone, found: known.length - gone.length }
}
/** What the name of a file says: { day, amount }, each or null: "2027-01-15 Fontshop 12.50.pdf", "IMG_20270115_101500.jpg". */
export function readName(path) {
  const name = path.split('/').pop().replace(/\.[a-z0-9]{1,8}$/i, '')
  const m = /(?:^|\D)(20\d\d)[-_. ]?(0[1-9]|1[0-2])[-_. ]?(0[1-9]|[12]\d|3[01])(?:\D|$)/.exec(name)
  const sum = /(?:^|[^\d.,])(\d{1,6})[.,](\d\d)(?:[^\d.,]|$)/.exec(m ? name.replace(m[0], ' ') : name)
  return { day: m ? m.slice(1, 4).join('-') : null, amount: sum ? Number(sum[1]) * 100 + Number(sum[2]) : null }
}
/** The expenses a file could belong to, the likeliest first: those of its amount, then those of about its day. Those without a receipt come first. */
export function likely(store, { day, amount }) {
  const far = (rec) => (day && v(store, rec, 'day') ? Math.abs(Date.parse(day) - Date.parse(v(store, rec, 'day'))) / 864e5 : 1e6)
  const rank = (rec) => (amount !== null && v(store, rec, 'amount') === amount ? 0 : 2) + (lacksReceipt(store, rec) ? 0 : 1)
  return store.list('expense').map((rec) => ({ rec, rank: rank(rec), far: far(rec) })).sort((a, b) => a.rank - b.rank || a.far - b.far || ((v(store, b.rec, 'day') || '') < (v(store, a.rec, 'day') || '') ? -1 : 1)).map((one) => one.rec)
}
