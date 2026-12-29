// What was billed, what came in for it, and what is left to bill. Pure, and nothing here is stored: an invoice somebody
// has is read from its version alone, whatever became of its draft, its project or its client; a draft from its lines
// (docs/app/DESIGN.md, section 6). `today` is handed in.
import { stampTime } from '../core/clock.js'
import { clientOf, nameOf, stateOf } from './crm-read.js'
import { byHour, copyOf, itemOf, timesOf } from './paper-copy.js'
import { mailedReminder } from './mail-read.js'
import { linesOf, whole } from './paper-read.js'
import { timesHours } from './paper-words.js'
import { includedUntil } from './repeat-plan.js'
import { dayOfEntry, isRunning, secondsOf } from './time-count.js'
import { daysBetween } from './time-days.js'

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const has = (x) => x !== null && x !== undefined
const add = (map, key, n) => map.set(key, (map.get(key) || 0) + n)
const push = (map, key, one) => (map.has(key) ? map.get(key).push(one) : map.set(key, [one]))
/** When a field of a record was written last. */
const stampOf = (rec, field) => (rec.fu && rec.fu[field]) || rec.c

/** What a task or card is called now, as the lists of Time have it; once it is gone, what the entry kept. */
function named(store, entry, field, name, kept) {
  const rec = store.value(entry, field) === null ? undefined : store.get(store.value(entry, field))
  return (rec ? store.value(rec, name) : store.value(entry, kept)) || ''
}

const known = new WeakMap() // store → { version, book }: worked out once for each state of the workspace
/**
 * The whole book:
 *   invoices  Map: id of the paper → what somebody has of it: { id, doc (null: deleted), versions, standing (those no credit
 *             note took back), notes, payments, billed, credited, paid, open, day, due, serial, currency, to, client, title }
 *   drafts    the invoices nobody has yet, as records
 *   claims    Map: id of an entry of time → [{ invoice, line, seconds, sent, serial }], the one that counts first
 *   spent     Map: id of an expense → the same, without seconds
 *   price     Map: id of a project → { sent, draft }: cents of its fixed price that are billed
 *   paidFor   Map: id of a paper → the payments that count for it
 *   loose     payments that belong to nothing any more
 */
export function bookOf(store) {
  const before = known.get(store)
  if (before && before.version === store.version) return before.book
  const book = makeBook(store)
  known.set(store, { version: store.version, book })
  return book
}

function makeBook(store) {
  const v = (rec, field) => store.value(rec, field)
  const versions = store.list('version').filter(whole(store)).sort((a, b) => byText(a.c, b.c))
  const papers = store.list('document')
  const invoices = new Map()
  const back = new Map() // id of a version → what credit notes took back of it: { total, items: Map }
  for (const note of versions.filter((one) => v(one, 'kind') === 'credit')) {
    const copy = v(note, 'copy')
    const id = copy.corrects && copy.corrects.version
    if (!id) continue
    if (!back.has(id)) back.set(id, { total: 0, items: new Map(), notes: [] })
    const one = back.get(id)
    one.total += copy.totals.total || 0
    one.notes.push(note)
    for (const item of copy.items) if (item.from) add(one.items, item.from, item.sum || 0)
  }
  const backOf = (id) => back.get(id) || { total: 0, items: new Map(), notes: [] }

  for (const version of versions.filter((one) => v(one, 'kind') === 'invoice')) {
    const key = v(version, 'document') || version.id
    if (!invoices.has(key)) invoices.set(key, { id: key, doc: store.get(key) || null, versions: [], standing: [], notes: [], payments: [], billed: 0, credited: 0, paid: 0 })
    const one = invoices.get(key)
    const copy = v(version, 'copy')
    const taken = backOf(version.id)
    one.versions.push(version)
    one.notes.push(...taken.notes)
    one.billed += copy.totals.total || 0
    one.credited += taken.total
    if (taken.notes.length === 0 || taken.total < copy.totals.total) one.standing.push(version)
  }
  for (const one of invoices.values()) {
    const last = one.standing[one.standing.length - 1] || one.versions[one.versions.length - 1]
    const copy = v(last, 'copy')
    Object.assign(one, { last, day: copy.day, due: copy.due || copy.day, currency: copy.currency, to: (copy.to && copy.to.name) || '', client: has(copy.client) ? copy.client : v(last, 'customer'), title: v(last, 'title') || copy.paper.subject || '', serial: (one.standing.length ? one.standing : one.versions).map((version) => v(version, 'serial')).filter(Boolean).join(', ') })
  }

  // ---- what came in ----
  // Payments follow a correction: they count for the invoice that took the place of the one that was taken back.
  const next = new Map()
  const replaces = [...Array.from(invoices.values()).flatMap((one) => one.versions.map((version) => [v(version, 'copy').replaces, one.id])), ...papers.filter((doc) => v(doc, 'kind') === 'invoice' && !invoices.has(doc.id)).sort((a, b) => byText(a.c, b.c)).map((doc) => [v(doc, 'replaces') || v(doc, 'from'), doc.id])]
  for (const [from, id] of replaces) if (from && !next.has(from)) next.set(from, id)
  const paidFor = new Map()
  const loose = []
  const live = new Set(papers.map((doc) => doc.id))
  for (const payment of store.list('payment')) {
    let id = v(payment, 'document')
    const seen = new Set()
    for (let one = invoices.get(id); one && one.standing.length === 0 && next.has(id) && !seen.has(id); one = invoices.get(id)) {
      seen.add(id)
      id = next.get(id)
    }
    if (invoices.has(id) || live.has(id)) push(paidFor, id, payment)
    else loose.push(payment)
  }
  for (const list of paidFor.values()) list.sort((a, b) => byText(v(a, 'day') || '', v(b, 'day') || '') || byText(a.c, b.c))
  for (const one of invoices.values()) {
    one.payments = paidFor.get(one.id) || []
    one.paid = sumOf(store, one.payments)
    one.open = one.billed - one.credited - one.paid
  }

  // ---- what is billed ----
  const claims = new Map()
  const spent = new Map()
  const price = new Map()
  const priced = (id) => {
    if (!price.has(id)) price.set(id, { sent: 0, draft: 0 })
    return price.get(id)
  }
  for (const one of invoices.values()) {
    for (const version of one.versions) {
      const taken = backOf(version.id)
      for (const item of v(version, 'copy').items) {
        const gone = taken.items.get(item.id) || 0
        if (item.bills === 'price' && item.project) priced(item.project).sent += (item.sum || 0) - gone
        if (taken.items.has(item.id) && gone >= (item.sum || 0)) continue // the time or the expense of a line that was taken back is free
        if (item.bills === 'expense' && item.expense) push(spent, item.expense, { invoice: one.id, version: version.id, line: item.id, sum: item.sum || 0, sent: true, serial: v(version, 'serial') || '' })
        for (const [id, seconds] of timesOf(item.times)) push(claims, id, { invoice: one.id, version: version.id, line: item.id, seconds, sent: true, serial: v(version, 'serial') || '' })
      }
    }
  }
  const drafts = papers.filter((doc) => v(doc, 'kind') === 'invoice' && !invoices.has(doc.id)).sort((a, b) => byText(b.c, a.c))
  const lines = drafts.flatMap((doc) => linesOf(store, doc.id).map((line) => ({ doc, line }))).sort((a, b) => byText(stampOf(b.line, 'times'), stampOf(a.line, 'times')) || byText(b.line.id, a.line.id))
  for (const { doc, line } of lines) {
    if (v(line, 'role') !== 'item') continue
    if (v(line, 'bills') === 'price' && v(line, 'project')) priced(v(line, 'project')).draft += itemOf(store, line, byHour(store, doc, line)).sum || 0
    if (v(line, 'bills') === 'expense' && v(line, 'expense')) push(spent, v(line, 'expense'), { invoice: doc.id, version: null, line: line.id, sum: 0, sent: false, serial: '' })
    if (v(line, 'bills') === 'time') for (const [id, seconds] of timesOf(v(line, 'times'))) push(claims, id, { invoice: doc.id, version: null, line: line.id, seconds, sent: false, serial: '' })
  }
  return { invoices, drafts, claims, spent, price, paidFor, loose, notes: versions.filter((one) => v(one, 'kind') === 'credit') }
}
/** What payments come to, in cents. What went back counts below zero. */
export const sumOf = (store, payments) => payments.reduce((sum, one) => sum + (store.value(one, 'amount') || 0), 0)
export const invoiceOf = (store, docId) => bookOf(store).invoices.get(docId) || null
/** The paper as it would be given out: for an invoice, with what was paid for it before. */
export const billCopy = (store, doc, how) => copyOf(store, doc, { ...how, paid: store.value(doc, 'kind') === 'invoice' ? Math.max(0, sumOf(store, bookOf(store).paidFor.get(doc.id) || [])) : 0 })

/**
 * Where an invoice stands: { now, open, late }. now: 'open', 'part' (some of it is paid), 'late' (its last day is over),
 * 'paid', 'over' (more came in than was billed) or 'back' (a credit note took it back). late: by how many days.
 */
export function billState(one, today) {
  const late = one.due < today ? daysBetween(one.due, today) : 0
  const now = one.open < 0 ? 'over' : one.standing.length === 0 ? 'back' : one.open === 0 ? 'paid' : late ? 'late' : one.paid > 0 ? 'part' : 'open'
  return { now, open: one.open, late: now === 'late' ? late : 0 }
}

// ---- what is not billed ----

/** Minutes and cents of entries at one rate, as they stand on a line: whole minutes, rounded once. */
export function hoursAt(entries, rate) {
  const minutes = Math.round(entries.reduce((sum, one) => sum + one.seconds, 0) / 60)
  return { minutes, sum: rate === null ? null : timesHours(rate, minutes) }
}
/** Entries by their rate, the one with the most of them first: [{ rate, entries, minutes, sum }]. */
export function byRate(entries) {
  const rates = new Map()
  for (const one of entries) push(rates, one.rate, one)
  return Array.from(rates, ([rate, mine]) => ({ rate, entries: mine, ...hoursAt(mine, rate) })).sort((a, b) => b.minutes - a.minutes)
}
/** Whether an entry or expense of a project was billed elsewhere, as somebody said (settleElsewhere). */
export const settledBefore = (store, project, entry, day) => {
  const [till, at] = [store.value(project, 'settled'), store.value(project, 'settledAt')]
  return has(till) && has(at) && day <= till && stampTime(entry.c) <= Date.parse(at)
}

/**
 * What could be billed, project by project: [{ key, project (null: deleted), name, client (its id, or null), state, entries,
 * expenses, price, minutes, sum, unpriced, since }].
 *   entries   the time nobody was billed for: { id, seconds, rate, day, task, taskName, note, cardTitle, usual }. Not usual: it is
 *             covered by a fixed price or belongs to work that was lost, so it is offered and not proposed
 *   expenses  what was paid for them and is billable: { id, amount, day, payee, text, usual }
 *   price     { whole, before, left } of a fixed price of which something is left, else null
 *   sum       what is proposed comes to, in cents, before tax. unpriced: how many of its entries have no rate
 *   since     the day of the oldest entry or expense that is proposed
 */
export function unbilled(store) {
  const book = bookOf(store)
  if (book.work) return book.work
  const works = new Map()
  const v = (rec, field) => store.value(rec, field)
  const workOf = (id, entry) => {
    if (!works.has(id)) {
      const project = store.get(id) || null
      const was = project || store.get(id, { deleted: true }) || null
      const client = project ? clientOf(store, project) : was && has(was.customer) ? store.get(was.customer) || null : null
      works.set(id, { key: id, project: project && id, name: project ? nameOf(store, project) : (entry && v(entry, 'projectName')) || 'Deleted project', client: client && client.id, state: project ? stateOf(store, project) : 'done', entries: [], expenses: [], price: null })
    }
    return works.get(id)
  }
  const times = store.list('time')
  const covered = includedUntil(store, times.reduce((last, entry) => ((dayOfEntry(entry) || '') > last ? dayOfEntry(entry) : last), ''))
  for (const entry of times) {
    const id = v(entry, 'project')
    if (!id || v(entry, 'billable') !== true || isRunning(entry) || book.claims.has(entry.id)) continue
    const seconds = secondsOf(entry, 0)
    if (seconds === 0) continue
    const project = store.get(id)
    const day = dayOfEntry(entry) || ''
    if (project && (settledBefore(store, project, entry, day) || covered(id, day))) continue
    const fixed = !!project && v(project, 'billing') === 'fixed'
    const own = v(entry, 'rate')
    if (own === null && (fixed || !project)) continue // the price covers it, or nobody knows any more what it was worth
    const rate = own !== null ? own : v(project, 'rate') ?? null
    const work = workOf(id, entry)
    work.entries.push({ id: entry.id, seconds, rate, day, task: v(entry, 'task'), taskName: named(store, entry, 'task', 'name', 'taskName'), note: v(entry, 'note') || '', cardTitle: named(store, entry, 'card', 'title', 'cardTitle'), usual: !fixed && work.state !== 'lost' })
  }
  for (const expense of store.list('expense')) {
    const id = v(expense, 'project')
    const amount = v(expense, 'amount') || 0
    if (!id || v(expense, 'billable') !== true || amount <= 0 || book.spent.has(expense.id)) continue
    const day = v(expense, 'day') || ''
    if (store.get(id) && settledBefore(store, store.get(id), expense, day)) continue
    const work = workOf(id, expense)
    work.expenses.push({ id: expense.id, amount, day, payee: v(expense, 'payee') || '', text: v(expense, 'text') || '', usual: work.state !== 'lost' })
  }
  for (const project of store.list('project')) {
    const whole = v(project, 'billing') === 'fixed' ? v(project, 'price') : null
    if (!whole || !['open', 'done'].includes(stateOf(store, project))) continue
    const { sent, draft } = book.price.get(project.id) || { sent: 0, draft: 0 }
    const before = sent + draft + (v(project, 'settledPrice') || 0)
    if (whole > before) workOf(project.id).price = { whole, before, left: whole - before }
  }
  for (const work of works.values()) {
    work.entries.sort((a, b) => byText(a.day, b.day) || byText(a.id, b.id))
    work.expenses.sort((a, b) => byText(a.day, b.day) || byText(a.id, b.id))
    const usual = work.entries.filter((one) => one.usual)
    const paid = work.expenses.filter((one) => one.usual)
    const rates = byRate(usual)
    work.minutes = rates.reduce((sum, one) => sum + one.minutes, 0)
    work.sum = rates.reduce((sum, one) => sum + (one.sum || 0), 0) + (work.price ? work.price.left : 0) + paid.reduce((sum, one) => sum + one.amount, 0)
    work.unpriced = usual.filter((one) => one.rate === null).length
    work.since = [...usual.slice(0, 1), ...paid.slice(0, 1)].map((one) => one.day).sort()[0] ?? null
  }
  book.work = Array.from(works.values()).sort((a, b) => byText(a.name.toLowerCase(), b.name.toLowerCase()) || byText(a.key, b.key))
  return book.work
}
/** Whether there is something somebody would want to bill. */
export const worthBilling = (work) => work.sum > 0 || work.unpriced > 0
export const workOn = (store, projectId) => unbilled(store).find((one) => one.key === projectId) || null
/** The same by client: [{ client (id or null), works, sum, minutes, since }], those with the most first. */
export function workByClient(store, works = unbilled(store).filter(worthBilling)) {
  const clients = new Map()
  for (const one of works) push(clients, one.client, one)
  const oldest = (all) => all.map((one) => one.since).filter(Boolean).sort()[0] || null
  return Array.from(clients, ([client, mine]) => ({ client, works: mine, sum: mine.reduce((sum, one) => sum + one.sum, 0), minutes: mine.reduce((sum, one) => sum + one.minutes, 0), since: oldest(mine) })).sort((a, b) => b.sum - a.sum)
}

// ---- a project, a client, the business ----

const parts = (store, one, projectId) => {
  const v = (rec, field) => store.value(rec, field)
  const net = (rec, only) => v(rec, 'copy').items.reduce((sum, item) => sum + (!only || item.project === only ? item.sum || 0 : 0), 0)
  const of = (only) => one.versions.reduce((sum, rec) => sum + net(rec, only), 0) - one.notes.reduce((sum, rec) => sum + net(rec, only), 0)
  return { mine: of(projectId), all: of(null) }
}
/** What an invoice bills of one project: { mine: cents before tax, less what was taken back, whole: it bills nothing of another one }. */
export const shareOf = (store, one, projectId) => ({ mine: parts(store, one, projectId).mine, whole: !one.versions.some((rec) => store.value(rec, 'copy').items.some((item) => item.project && item.project !== projectId)) })
/** The invoices that bill something of a project, and its drafts, the newest first. */
export function invoicesOn(store, projectId) {
  const { invoices, drafts } = bookOf(store)
  const names = (rec) => store.value(rec, 'copy').items.some((item) => item.project === projectId)
  return {
    sent: Array.from(invoices.values()).filter((one) => one.versions.some(names)).reverse(),
    drafts: drafts.filter((doc) => linesOf(store, doc.id).some((line) => store.value(line, 'project') === projectId)),
  }
}
/** What a project brought: { billed, paid }, in cents before tax, less what was taken back. What was paid for an invoice is shared among its projects. */
export function moneyOf(store, projectId) {
  return invoicesOn(store, projectId).sent.reduce((sum, one) => {
    const { mine, all } = parts(store, one, projectId)
    const due = one.billed - one.credited
    return { billed: sum.billed + mine, paid: sum.paid + (all > 0 && due > 0 ? Math.round((mine * Math.min(one.paid, due)) / due) : 0) }
  }, { billed: 0, paid: 0 })
}
export const invoicesFor = (store, clientId) => Array.from(bookOf(store).invoices.values()).filter((one) => one.client === clientId).reverse()
/** What is owed, by anybody or by one client: { open, late, currency (null: more than one) } */
export function owed(store, today, clientId = null) {
  const all = Array.from(bookOf(store).invoices.values()).filter((one) => one.open > 0 && (clientId === null || one.client === clientId))
  const sum = (list) => list.reduce((cents, one) => cents + one.open, 0)
  const currencies = new Set(all.map((one) => one.currency))
  return { open: sum(all), late: sum(all.filter((one) => billState(one, today).now === 'late')), currency: currencies.size === 1 ? all[0].currency : null, mixed: currencies.size > 1 }
}
/** What came in from one day to another, by the day it did, less what went back. */
export const cameIn = (store, first, last) => sumOf(store, store.list('payment').filter((one) => (store.value(one, 'day') || '') >= first && (store.value(one, 'day') || '') <= last))

/** When a client was reminded of an invoice last, in milliseconds, or null. */
export const remindedAt = (store, docId) => Math.max(mailedReminder(store, docId) || 0, notedReminder(store, docId) || 0) || null
const notedReminder = (store, docId) => store.list('activity').filter((rec) => store.value(rec, 'document') === docId).reduce((last, rec) => Math.max(last || 0, store.value(rec, 'at') ? Date.parse(store.value(rec, 'at')) : 0) || null, null)

// ---- numbers ----

const SERIAL = /^(\d{4})-([A-Z]+)(\d+)$/
/** What gave numbers: [{ letter, last, series (the record, or null), name }], by their letter. A number on a paper counts also when nobody knows who gave it. */
export function seriesOf(store) {
  const all = new Map()
  const at = (letter) => {
    if (!all.has(letter)) all.set(letter, { letter, last: 0, series: null })
    return all.get(letter)
  }
  for (const rec of store.list('version', { deleted: true })) {
    const m = SERIAL.exec(rec.serial || '')
    if (m) at(m[2]).last = Math.max(at(m[2]).last, Number(m[3]))
  }
  for (const rec of store.list('series', { deleted: true }).sort((a, b) => byText(a.c, b.c))) {
    const letter = store.value(rec, 'letter')
    if (!/^[A-Z]+$/.test(letter || '')) continue
    const one = at(letter)
    one.last = Math.max(one.last, store.value(rec, 'last') || 0)
    if (!one.series && rec.deleted !== true) one.series = rec // of two that took the same letter, the first one has it
  }
  return Array.from(all.values()).sort((a, b) => a.letter.length - b.letter.length || byText(a.letter, b.letter))
}
/** A, B, … Z, AA, AB, … */
const letterAt = (n) => (n < 26 ? '' : letterAt(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26))
/** The series a computer goes on with, when it is still its own; else a new one with the first letter nobody has: { letter, last, series } */
export function seriesFor(store, id) {
  const all = seriesOf(store)
  const mine = id && all.find((one) => one.series && one.series.id === id)
  if (mine) return mine
  let n = 0
  while (all.some((one) => one.letter === letterAt(n))) n++
  return { letter: letterAt(n), last: 0, series: null }
}
export const serialAfter = (one, day) => day.slice(0, 4) + '-' + one.letter + String(one.last + 1).padStart(3, '0')

// ---- what does not fit together ----

/**
 * What two computers did at once, or another app did later: [{ id, kind, words, invoice }]. Nothing is put right by itself.
 *   number  two invoices have the same one           twice   one draft was given out from two computers
 *   hours   the same time is on two invoices         loose   a payment whose invoice nobody has any more
 *   spent   the same expense is on two invoices
 */
export function troubles(store) {
  const { invoices, claims, spent, loose } = bookOf(store)
  const out = []
  const numbers = new Map()
  const standing = Array.from(invoices.values()).flatMap((one) => one.standing.map((version) => ({ one, version, serial: store.value(version, 'serial') })))
  for (const each of standing) if (each.serial) push(numbers, each.serial, each)
  for (const [serial, all] of numbers) if (all.length > 1) out.push({ id: 'number-' + serial, kind: 'number', invoice: all[all.length - 1].one.id, words: 'Two invoices have the number ' + serial + ': for ' + all.map((each) => each.one.to || 'nobody').join(' and ') })
  for (const one of invoices.values()) if (one.standing.length > 1) out.push({ id: 'twice-' + one.id, kind: 'twice', invoice: one.id, words: (one.to || 'Your client') + ' got the same invoice twice, as ' + one.standing.map((version) => store.value(version, 'serial')).join(' and ') })
  const pairs = new Map()
  const sentOn = (list) => Array.from(new Map(list.filter((each) => each.sent).map((each) => [each.invoice, each])).values())
  for (const list of claims.values()) {
    const sent = sentOn(list)
    if (sent.length > 1) {
      const key = sent.map((each) => each.serial).join(' and ')
      pairs.set(key, { seconds: (pairs.has(key) ? pairs.get(key).seconds : 0) + sent[1].seconds, invoice: sent[sent.length - 1].invoice })
    }
  }
  for (const [key, one] of pairs) out.push({ id: 'hours-' + key, kind: 'hours', invoice: one.invoice, minutes: Math.round(one.seconds / 60), words: 'The same time is on ' + key })
  for (const [id, list] of spent) {
    const sent = sentOn(list)
    if (sent.length > 1) out.push({ id: 'spent-' + id, kind: 'spent', invoice: sent[sent.length - 1].invoice, amount: sent[1].sum, words: 'The same expense is on ' + sent.map((each) => each.serial).join(' and ') })
  }
  for (const payment of loose) out.push({ id: 'loose-' + payment.id, kind: 'loose', payment: payment.id, amount: store.value(payment, 'amount') || 0, words: 'A payment belongs to no invoice' })
  return out
}

/**
 * How the time of a line is now: { gone, changed, taken, minutes }. gone, changed: ids of entries that were deleted, or have
 * another length than on the paper. taken: those another invoice has. minutes: what it would be with what is there now
 */
export function timeOn(store, line) {
  const { claims } = bookOf(store)
  const out = { gone: [], changed: [], taken: [], minutes: 0 }
  let seconds = 0
  for (const [id, was] of timesOf(line.times)) {
    const entry = store.get(id)
    const [first] = claims.get(id) || []
    if (!entry || entry.type !== 'time') out.gone.push(id)
    else if (first && first.line !== line.id) out.taken.push({ id, invoice: first.invoice, serial: first.serial })
    else {
      const now = secondsOf(entry, 0)
      if (now !== was) out.changed.push(id)
      seconds += now
    }
  }
  out.minutes = Math.max(0, Math.round(seconds / 60) - (line.included || 0))
  return out
}

/**
 * How the expense of a line is now, or null when the line fits it: { now: 'gone' }, { now: 'taken', serial } when another
 * invoice has it, or { now: 'changed', amount } when its amount was put right after the line got its price. A price that
 * was changed on the invoice itself is what somebody wants to bill, and nothing to speak of.
 */
export function expenseOn(store, line) {
  const id = store.value(line, 'bills') === 'expense' ? store.value(line, 'expense') : null
  if (!id) return null
  const expense = store.get(id)
  const [first] = bookOf(store).spent.get(id) || []
  if (!expense || expense.type !== 'expense') return { now: 'gone' }
  if (first && first.line !== line.id) return { now: 'taken', serial: first.serial }
  const amount = store.value(expense, 'amount') || 0
  return amount !== store.value(line, 'price') && stampOf(expense, 'amount') > stampOf(line, 'price') ? { now: 'changed', amount } : null
}

// ---- what needs somebody ----

/**
 * late: invoices whose last day to pay is over, the oldest first. bill: clients with work nobody was billed for, when it is
 * of a month that is over or its project is finished. trouble: what does not fit together
 */
export function moneyNeeds(store, today) {
  const month = today.slice(0, 7) + '-01'
  const ripe = unbilled(store).filter((one) => worthBilling(one) && (one.state === 'done' || (one.since !== null && one.since < month)))
  return {
    late: Array.from(bookOf(store).invoices.values()).filter((one) => billState(one, today).now === 'late').sort((a, b) => byText(a.due, b.due)),
    bill: workByClient(store, ripe),
    trouble: troubles(store),
  }
}
export function moneyCount(store, today) {
  const { late, bill, trouble } = moneyNeeds(store, today)
  return late.length + bill.length + trouble.length
}
