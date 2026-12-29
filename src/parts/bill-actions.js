// What changes invoices and payments. Each function is one step of undo, but for giving one out: that is final
// (docs/app/DESIGN.md, section 6). A mistake is refused with a PlanfileError before anything is changed.
import { PlanfileError } from '../core/errors.js'
import { billCopy, bookOf, byRate, expenseOn, invoiceOf, remindedAt, seriesFor, serialAfter, timeOn, workOn } from './bill-read.js'
import { nameOf } from './crm-read.js'
import { hoursDetail } from './bill-words.js'
import { clientOf, contactFor, numbered, timesOf, titleOfPaper } from './paper-copy.js'
import { LAYOUT } from './paper-layout.js'
import { acceptedOf, answeredCopy, isExtra, partsBilled } from './extra-read.js'
import { mayHaveCome } from './mail-read.js'
import { givenOut, isBack, linesOf, missingIn } from './paper-read.js'
import { paperDay, paperMoney } from './paper-words.js'
import { secondsOf } from './time-count.js'

const refuse = (message, info) => new PlanfileError('E_VALIDATION', message, info)
const live = (store, id, type) => {
  const rec = store.get(id)
  if (!rec || rec.type !== type) throw new PlanfileError('E_NOT_FOUND', 'it is not there any more', { id })
  return rec
}
/** An id a record may name: only of what is still there. */
const here = (store, id, type) => (id && store.get(id) && store.get(id).type === type ? id : null)
const ws = (store, field) => (store.get('ws') ? store.value(store.get('ws'), field) : null)
const cash = (store, cents) => paperMoney(cents, ws(store, 'currency') || 'USD')

// ---- what comes onto an invoice ----

/** The quote a project began with, as somebody accepted it: the copy, or null. */
const acceptedQuote = (store, projectId) => acceptedOf(store, projectId).map((doc) => answeredCopy(store, doc)).find(Boolean) || null

function priceLines(store, work, cents, detail) {
  const { whole, before } = work.price
  const line = { role: 'item', project: work.project, bills: 'price', price: cents }
  const all = before === 0 && cents === whole
  const parts = partsBilled(store, work.key, work.price, cents)
  const nameOfPart = ({ doc }) => (doc && isExtra(store, doc) && titleOfPaper(store, doc)) || work.name
  const itemsOf = ({ items }) => items.map((one) => ({ ...line, text: one.text || 'Item', detail: one.detail || null, price: one.price, quantity: one.quantity, unit: one.unit, untaxed: one.untaxed === true }))
  if (parts && detail !== 'one' && parts.some((one) => one.items)) return parts.flatMap((one) => (one.items ? itemsOf(one) : [{ ...line, text: nameOfPart(one), price: one.sum }]))
  if (all) return [{ ...line, text: work.name }]
  if (parts) return parts.map((one) => ({ ...line, text: nameOfPart(one), price: one.sum }))
  const share = (cents * 100) / whole
  const part = (Number.isInteger(share) ? share + '% of ' : 'Part of ') + cash(store, whole)
  if (before === 0) return [{ ...line, text: 'Deposit for ' + work.name, detail: part }]
  return cents === whole - before
    ? [{ ...line, text: work.name + ', the rest', detail: cash(store, whole) + ', less ' + cash(store, before) + ' billed before' }]
    : [{ ...line, text: work.name + ', in part', detail: part }]
}
const span = (entries) => {
  const days = entries.map((one) => one.day).filter(Boolean)
  return days.length === 0 ? null : days[0] === days[days.length - 1] ? paperDay(days[0]) : paperDay(days[0]) + ' to ' + paperDay(days[days.length - 1])
}
/** One line for each rate: a paper somebody can check has one rate on a line. */
const hourLines = (project, entries, text, detail) => byRate(entries).map((one) => ({ role: 'item', project, bills: 'time', text: text(one.entries), detail: detail(one.entries), minutes: one.minutes, price: one.rate, times: Object.fromEntries(one.entries.map((entry) => [entry.id, entry.seconds])) }))
function timeLines(work, entries, detail, several) {
  if (detail === 'entry') return entries.flatMap((entry) => hourLines(work.project, [entry], () => entry.note || entry.cardTitle || entry.taskName || work.name, () => (entry.day ? paperDay(entry.day) : null)))
  if (detail === 'one') return hourLines(work.project, entries, () => (several ? work.name : 'Work on ' + work.name), span)
  const tasks = new Map()
  for (const entry of entries) tasks.set(entry.taskName, (tasks.get(entry.taskName) || []).concat(entry))
  return Array.from(tasks, ([name, mine]) => hourLines(work.project, mine, () => name || (several ? 'Other work' : 'Work on ' + work.name), span)).flat()
}
/** Every expense has a line of its own: that is how somebody finds it among their receipts. */
const expenseLines = (work, expenses) => expenses.map((one) => ({ role: 'item', project: work.project, bills: 'expense', expense: one.id, price: one.amount, text: one.text.split('\n')[0].trim() || one.payee || 'Expense', detail: [one.text.trim() && one.payee, one.day && paperDay(one.day)].filter(Boolean).join(', ') || null }))
/**
 * The lines of an invoice. `picks`: [{ work (of unbilled), price: cents of its fixed price, times: ids of entries,
 * expenses: ids }];
 * `detail`: 'one' line for a project, by 'task' (and by item of the quote), or every 'entry'.
 */
export function linesFor(store, picks, detail = 'one') {
  const wanted = picks.filter(({ price, times, expenses }) => price > 0 || (times || []).length > 0 || (expenses || []).length > 0)
  const several = wanted.length > 1
  return wanted.flatMap(({ work, price = 0, times = [], expenses = [] }) => {
    const ids = new Set([...times, ...expenses])
    const lines = [...(price > 0 && work.price ? priceLines(store, work, price, detail) : []), ...timeLines(work, work.entries.filter((one) => ids.has(one.id)), detail, several), ...expenseLines(work, work.expenses.filter((one) => ids.has(one.id)))]
    return several && detail !== 'one' ? [{ role: 'heading', text: work.name, project: work.project }, ...lines] : lines
  })
}

/** Within a transaction: a draft with these lines. → its id */
export function putInvoice(t, store, { client = null, contact = null, title = null, taxRate = ws(store, 'taxRate'), lines, replaces = null }) {
  const customer = !client ? null : client.create ? t.create('customer', { name: client.create }) : client.id
  const id = t.create('document', { kind: 'invoice', customer, contact, title, taxRate, replaces })
  for (const line of lines) t.create('line', { ...line, document: id })
  return id
}

/** A new invoice for a client, or more lines for the draft `into`. Without lines it has an empty item to write on. → its id */
export function addInvoice(store, { client = null, picks = [], detail = 'one', project = null, into = null }) {
  const lines = linesFor(store, picks, detail)
  if (into) {
    if (invoiceOf(store, live(store, into, 'document').id)) throw refuse('it was given out already')
    if (lines.length === 0) throw refuse('nothing was chosen')
    store.tx('Add to the invoice', (t) => {
      for (const line of linesOf(store, into)) if (store.value(line, 'role') === 'item' && !store.value(line, 'text') && store.value(line, 'price') === null) t.remove(line.id) // the empty one it began with
      for (const line of lines) t.create('line', { ...line, document: into })
    })
    return into
  }
  const on = picks.map((one) => one.work)
  const one = project && store.get(project) ? store.get(project) : on.length === 1 && on[0].project ? store.get(on[0].project) : null
  const names = Array.from(new Set(on.map((work) => work.name)))
  const quote = one ? acceptedQuote(store, one.id) : null
  return store.tx('New invoice', (t) => putInvoice(t, store, {
    client,
    contact: one && client && store.value(one, 'customer') === client.id ? store.value(one, 'contact') : null,
    title: one ? nameOf(store, one) : names.length === 2 ? names.join(' and ') : names.length > 2 ? 'Work on ' + names.length + ' projects' : null,
    ...(quote ? { taxRate: quote.taxRate ?? null } : {}),
    lines: lines.length ? lines : [{ role: 'item', project: one && one.id }],
  }))
}

/** The time of a line on a draft: only these entries of it, each as long as it is now. Without any, the line goes. */
export function setTimes(store, lineId, ids) {
  const line = live(store, lineId, 'line')
  const mine = timesOf(store.value(line, 'times')).map(([id]) => id)
  const { gone, taken } = timeOn(store, line)
  const out = new Set([...gone, ...taken.map((one) => one.id)])
  const times = {}
  for (const id of mine) if (ids.includes(id) && !out.has(id)) times[id] = secondsOf(store.get(id), 0)
  store.tx('Change the time on the invoice', (t) => {
    if (Object.keys(times).length === 0) t.remove(lineId)
    else {
      const all = (some) => Math.round(Object.values(some).reduce((sum, one) => sum + one, 0) / 60)
      const free = store.value(line, 'included') // of a retainer: only what is above it is billed, and the words say so
      const said = free !== null && store.value(line, 'detail') === hoursDetail(all(Object.fromEntries(timesOf(store.value(line, 'times')))), free)
      t.update(lineId, { times, minutes: Math.max(0, all(times) - (free || 0)), ...(said ? { detail: hoursDetail(all(times), free) } : {}) })
    }
  })
}
/** Take over how the time is now. */
export const renewTimes = (store, lineId) => setTimes(store, lineId, timesOf(store.value(live(store, lineId, 'line'), 'times')).map(([id]) => id))

/** Take over how the expense of a line is now: its amount, or the line goes when the expense is gone or on another invoice. */
export function renewExpense(store, lineId) {
  const now = expenseOn(store, live(store, lineId, 'line'))
  if (now) store.tx('Change the expense on the invoice', (t) => (now.now === 'changed' ? t.update(lineId, { price: now.amount }) : t.remove(lineId)))
}

// ---- giving it out ----

/** What keeps an invoice or a credit note from going out: as missingIn, and what only they can lack. */
export function missingInBill(store, doc) {
  const out = missingIn(store, doc)
  const kind = store.value(doc, 'kind')
  const { total } = billCopy(store, doc, { today: '2000-01-01' }).totals
  if (out.length > 0 || !numbered(kind)) return out
  if (total <= 0) return [{ what: 'total', words: 'It comes to nothing.' }]
  if (kind === 'credit') {
    const left = creditLeft(store, store.value(doc, 'corrects'))
    if (left === null) return [{ what: 'corrects', words: 'The invoice it is for is not there any more.' }]
    if (total > left) return [{ what: 'total', words: 'It is more than the invoice: ' + cash(store, left) + ' at most.' }]
  }
  return []
}
/** What can still be credited of a version of an invoice, in cents. null: there is no such version. */
export function creditLeft(store, versionId) {
  const version = versionId ? store.get(versionId) : null
  if (!version || version.type !== 'version') return null
  const back = bookOf(store).notes.filter((note) => store.value(note, 'copy').corrects && store.value(note, 'copy').corrects.version === versionId)
  return store.value(version, 'copy').totals.total - back.reduce((sum, note) => sum + store.value(note, 'copy').totals.total, 0)
}

/**
 * Give out an invoice or a credit note: it gets its number, and a version that stays as it is. `series`: the id of the
 * series this computer goes on with, or null; `name`: what this computer is called, for a new one.
 * → { version, series, serial }
 */
export function issue(store, docId, { today, now, series = null, name = null, also = null }) {
  const doc = live(store, docId, 'document')
  const kind = store.value(doc, 'kind')
  if (!numbered(kind)) throw refuse('only invoices have numbers')
  if (givenOut(store, docId)) throw refuse('it was given out already')
  const [missing] = missingInBill(store, doc)
  if (missing) throw refuse(missing.words)
  const from = seriesFor(store, series)
  const serial = serialAfter(from, store.value(doc, 'day') || today)
  const copy = billCopy(store, doc, { today, number: 1, serial })
  const lines = linesOf(store, docId)
  const client = clientOf(store, doc)
  const wrong = kind === 'credit' ? store.get(store.value(doc, 'corrects')) : null
  // What stands on the paper stays where it is: Undo takes neither the client nor the hours and expenses from under it, nor the numbers of this computer
  const about = [from.series, client, contactFor(store, doc), ...lines.map((line) => store.get(store.value(line, 'project') || '-')), ...copy.items.flatMap((item) => [...timesOf(item.times).map(([id]) => id), item.expense || '-'].map((id) => store.get(id))), wrong && store.get(store.value(wrong, 'document') || '-')]
  return store.tx('Give out ' + (kind === 'invoice' ? 'invoice' : 'credit note'), (t) => {
    const mine = from.series ? from.series.id : t.create('series', { letter: from.letter, last: 0, name })
    t.update(mine, { last: from.last + 1 })
    const version = t.create('version', { document: docId, kind, number: 1, at: new Date(now).toISOString(), title: titleOfPaper(store, doc), serial, customer: client ? client.id : null, layout: LAYOUT, copy })
    if (also) also(t, version, serial)
    return { version, series: mine, serial }
  }, { final: Array.from(new Set([docId, ...lines.map((line) => line.id), ...about.filter(Boolean).map((one) => one.id)])) })
}

// ---- one that never left ----

/** Why an invoice cannot be taken back, in words, or '' when nothing says that somebody has it. `came(email)`: with what this browser knows of it. */
export function whyNotBack(store, versionId, came = (rec) => mayHaveCome(store, rec)) {
  const version = store.get(versionId)
  if (!version || version.type !== 'version' || store.value(version, 'kind') !== 'invoice' || isBack(store, version)) return 'it is no invoice that is given out'
  const doc = store.get(store.value(version, 'document') || '-')
  if (!doc) return 'its draft is not there any more'
  const mails = store.list('message', { where: { version: versionId } })
  if (store.value(version, 'handed') || !mails.some((rec) => store.value(rec, 'kind') === 'paper')) return 'it was given to them without an email'
  if (mails.some((rec) => came(rec))) return 'its email may have come'
  if (mails.some((rec) => !['cancelled', 'failed'].includes(store.value(rec, 'state')))) return 'its email still waits'
  if (store.list('payment', { where: { document: doc.id } }).length > 0) return 'something was paid for it'
  if (creditLeft(store, versionId) !== store.value(version, 'copy').totals.total) return 'a credit note was written for it'
  return remindedAt(store, doc.id) ? 'they were reminded of it' : ''
}
/** An invoice nobody ever got is a draft again. Its number is used up. */
export function takeBack(store, versionId, now, came) {
  const why = whyNotBack(store, versionId, came)
  if (why) throw refuse('it cannot be taken back: ' + why)
  store.tx('Take invoice back', (t) => {
    for (const rec of store.list('message', { where: { version: versionId } })) if (store.value(rec, 'state') === 'failed') t.update(rec.id, { state: 'cancelled' })
    t.update(versionId, { back: new Date(now).toISOString() })
  }, { final: true })
}

// ---- payments ----

/** Money that came in for an invoice; below zero, money that went back. → its id */
export function addPayment(store, docId, { day, amount, way = null, note = null }) {
  if (!invoiceOf(store, docId)) throw refuse('nobody has this invoice yet')
  if (!Number.isInteger(amount) || amount === 0) throw refuse('say how much it was')
  if (!day) throw refuse('say which day it was')
  return store.tx(amount > 0 ? 'Enter payment' : 'Enter money paid back', (t) => t.create('payment', { document: docId, day, amount, way, note }))
}
export function removePayment(store, id) {
  live(store, id, 'payment')
  store.tx('Delete payment', (t) => t.remove(id))
}

/** Write down that a client was reminded of an invoice. */
export function noteReminder(store, docId, now) {
  const one = invoiceOf(store, docId)
  if (!one) throw refuse('nobody has this invoice yet')
  const client = one.client && store.get(one.client) ? one.client : null
  return store.tx('Note the reminder', (t) => t.create('activity', { customer: client, document: docId, kind: 'note', text: 'Reminded them of invoice ' + one.serial, at: new Date(now).toISOString() }))
}

// ---- the numbers of this computer ----

/** This computer gives numbers from `letter` on: a series that is there, or a new one. `next`: the number it goes on with. → its id */
export function setSeries(store, { series = null, next = null, name }) {
  const from = seriesFor(store, series)
  if (next !== null && (!Number.isInteger(next) || next <= from.last)) throw refuse('the next number is above ' + from.last + ', the last one given')
  return store.tx('Edit the numbers of invoices', (t) => {
    const id = from.series ? from.series.id : t.create('series', { letter: from.letter, last: from.last })
    t.update(id, { ...(next !== null ? { last: next - 1 } : {}), ...(name !== undefined ? { name } : {}) })
    return id
  })
}

// ---- a wrong invoice ----

/** A draft of a credit note for one version of an invoice, with its lines. → its id */
export function addCredit(store, versionId) {
  const version = live(store, versionId, 'version')
  if ((creditLeft(store, versionId) || 0) <= 0) throw refuse('it was taken back already')
  const copy = store.value(version, 'copy')
  return store.tx('New credit note', (t) => {
    const id = t.create('document', { kind: 'credit', customer: here(store, copy.client, 'customer'), contact: null, title: store.value(version, 'title'), taxRate: copy.taxRate, corrects: versionId })
    for (const one of copy.items) t.create('line', { document: id, role: 'item', text: one.text, detail: one.detail || null, quantity: one.quantity, unit: one.unit, price: one.price, minutes: one.minutes, untaxed: one.untaxed === true, project: here(store, one.project, 'project'), bills: one.bills, takes: one.id })
    return id
  })
}
/** The invoice once more, as a draft with the same lines. What was paid for the one it replaces counts for it (bill-read.js). → its id */
export function againInvoice(store, docId) {
  const one = invoiceOf(store, docId)
  if (!one) throw refuse('nobody has this invoice yet')
  const doc = one.doc
  const copy = store.value(one.last, 'copy')
  // The draft itself, when it is still there: it has the texts and headings between the items as well
  const LINE = ['role', 'text', 'detail', 'quantity', 'unit', 'price', 'minutes', 'untaxed', 'project', 'bills', 'times', 'included', 'expense']
  const kept = (line) => ({ ...line, project: here(store, line.project, 'project'), expense: here(store, line.expense, 'expense') })
  const lines = doc ? linesOf(store, doc.id).map((line) => ({ ...Object.fromEntries(LINE.map((field) => [field, store.value(line, field)])), from: line.id })).map(kept) : copy.items.map((item) => ({ role: 'item', ...Object.fromEntries(LINE.slice(1).map((field) => [field, item[field] === undefined ? null : item[field]])), untaxed: item.untaxed === true, bills: item.bills || 'else' })).map(kept)
  const client = one.client && store.get(one.client) ? { id: one.client } : null
  return store.tx('New invoice', (t) => putInvoice(t, store, { client, contact: doc ? here(store, store.value(doc, 'contact'), 'contact') : null, title: one.title, taxRate: copy.taxRate, lines, replaces: docId }))
}
/**
 * Take an invoice back in full. The credit note is given out at once, so no hour is on two invoices at any moment.
 * `again`: begin a new draft with the same lines. → { version, series, serial, draft: its id or null }
 */
export function correctInvoice(store, versionId, { again = true, ...how }) {
  const version = live(store, versionId, 'version')
  if (creditLeft(store, versionId) !== store.value(version, 'copy').totals.total) throw refuse('a part of it was credited already: write a credit note for the rest')
  const credit = addCredit(store, versionId)
  let given = null
  try {
    given = issue(store, credit, how)
  } catch (err) {
    store.tx('New credit note', (t) => t.remove(credit))
    throw err
  }
  return { ...given, draft: again ? againInvoice(store, store.value(version, 'document')) : null }
}

// ---- billed before this app, or elsewhere ----

/** Time and expenses up to `day` of these projects, as far as it is in the file now, and what is left of their price, count as billed. */
export function settleElsewhere(store, projectIds, { day, price = true }, now) {
  if (!day) throw refuse('say up to which day')
  const works = projectIds.map((id) => ({ project: live(store, id, 'project'), work: workOn(store, id) }))
  store.tx('Billed elsewhere', (t) => {
    for (const { project, work } of works) {
      const left = price && work && work.price ? work.price.left : 0
      t.update(project.id, { settled: day, settledAt: new Date(now).toISOString(), ...(left ? { settledPrice: (store.value(project, 'settledPrice') || 0) + left } : {}) })
    }
  })
}
