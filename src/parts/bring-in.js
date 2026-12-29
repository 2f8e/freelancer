// Bringing the records of another workspace into this one: a file of boards and a file of time become one (SPEC,
// milestone 2). Pure: the page and the command line look at the other file, ask or say what is to be known, and act.
//
//   readOther(text, now)              the other file, as filled data
//   planOf(store, other)              what would come, and what a person has to know first. Changes nothing
//   recordsFor(plan, choice)          step 1: a data object to merge in. Its records lie in it as deleted
//   bringIn(store, plan, choice)      step 2: brings them to life, as one step of undo
//
// Why two steps: a merge keeps every record as it was made, with the time of each comment and each change, but it cannot
// be undone. A transaction can be undone, but gives all it makes the time of today. So the merge brings the records,
// where nobody sees them yet, and the transaction shows them. Undo hides them again. If the page is closed in between,
// they are deleted records like any other, and go with them.
import { createClock } from '../core/clock.js'
import { PlanfileError } from '../core/errors.js'
import { extractDataText, extractParts, parseDataText, serializeData } from '../core/format.js'
import { migrateData } from '../core/migrate.js'
import { fillMissing, normaliseData } from '../core/normalise.js'
import { canonRecord, valueOf } from '../core/record.js'
import { SCHEMA } from '../core/version.js'
import { CRM } from './crm.js'
import { PAPER } from './paper.js'
import { timesOf } from './paper-copy.js'
import { dayOfEntry, isRunning, secondsOf } from './time-count.js'

const DAY_MS = 86400000
const DETAILS = Object.keys(CRM.adds.customer)
const fold = (text) => String(text || '').replace(/\s+/g, ' ').trim().toLowerCase().normalize('NFC')
const byOrder = (a, b) => (a.pos < b.pos ? -1 : a.pos > b.pos ? 1 : a.id < b.id ? -1 : 1)
const wsOf = (records) => records.find((rec) => rec.id === 'ws') || { id: 'ws', type: 'workspace' }
const currencyOf = (ws) => valueOf(ws, 'currency') || 'USD'
/** Is there an amount among these records? Without one, the currency of a file means nothing yet. */
const hasMoney = (records) => records.some((rec) => ['customer', 'project', 'time', 'line', 'payment', 'expense'].includes(rec.type) && ['rate', 'price', 'expected', 'amount'].some((field) => typeof rec[field] === 'number'))

/** The other file: { app, data }. `app`: which app it holds, null for Planfile and for the data alone. */
export function readOther(text, now) {
  const found = extractDataText(text)
  let raw
  try {
    raw = parseDataText(found === null ? text : found)
  } catch {
    throw new PlanfileError('E_NOT_PLANFILE', 'it is not a file of Freelancer, Planfile or Time')
  }
  if (raw.schema > SCHEMA) throw new PlanfileError('E_NEWER_SCHEMA', 'it was saved by a newer app than this one')
  const { data } = normaliseData(migrateData(raw, SCHEMA).data)
  const clock = createClock({ now: () => now, client: '0ext' })
  for (const rec of data.records) for (const stamp of [rec.c, ...Object.values(rec.fu || {})]) clock.observe(stamp)
  const parts = found === null ? null : extractParts(text)
  return { app: parts && parts.app, data: fillMissing(data, clock.tick()).data }
}

/** Billable time on projects that come along, and that the other file does not know as billed. */
export function workIn(fresh, theirs) {
  const projects = new Map(fresh.filter((rec) => rec.type === 'project').map((rec) => [rec.id, rec]))
  const billed = new Set(theirs.flatMap((rec) => (rec.type === 'line' ? timesOf(rec.times) : rec.type === 'version' && !rec.back && rec.copy && Array.isArray(rec.copy.items) ? rec.copy.items.flatMap((item) => timesOf(item && item.times)) : [])).map(([id]) => id))
  const open = fresh.filter((rec) => rec.type === 'time' && rec.billable === true && projects.has(rec.project) && !isRunning(rec) && !billed.has(rec.id) && !((dayOfEntry(rec) || '') <= (projects.get(rec.project).settled || '')))
  const seconds = open.reduce((sum, rec) => sum + secondsOf(rec, 0), 0)
  return seconds === 0 ? null : { projects: Array.from(new Set(open.map((rec) => rec.project))), seconds, last: open.map((rec) => dayOfEntry(rec) || '').sort().pop() }
}

/**
 * What bringing `other` in would do:
 *   name, app        of the other file
 *   same             it is a copy of this very workspace: merging is the thing to do, not this
 *   fresh            its live records that are not here, in the order of the file
 *   here             how many of its live records are here already. They stay as they are here
 *   gone             the ids of those that were here and are deleted
 *   pairs            [{ theirs, ours, name }]: a customer there and one here with the same name
 *   currency         { theirs, ours } when both count money and not in the same one, else null
 *   takesCurrency    the currency this workspace would take over, having no amounts of its own, or null
 *   takesName        the name it would take over, having none and nothing in it, or null
 *   business         what the other one has on its papers, for a workspace with nothing in it
 *   work             { projects, seconds, last }: time in it that nobody was billed for, as far as it knows, or null
 *   unread           entries of the other file that no app could read. They stay behind, in that file
 *   expiring         archived cards that this workspace would soon delete, by its own rule
 */
export function planOf(store, { app, data }, now) {
  const mine = store.data()
  const live = (records) => records.filter((rec) => rec.id !== 'ws' && rec.deleted !== true)
  const here = live(mine.records)
  const theirs = live(data.records)
  const known = new Map(mine.records.map((rec) => [rec.id, rec]))
  const fresh = theirs.filter((rec) => !known.has(rec.id))
  const gone = theirs.filter((rec) => known.has(rec.id) && known.get(rec.id).deleted === true).map((rec) => rec.id)
  const [ws, otherWs] = [wsOf(mine.records), wsOf(data.records)]
  const customers = here.filter((rec) => rec.type === 'customer' && fold(rec.name) !== '')
  const pairs = fresh.filter((rec) => rec.type === 'customer').flatMap((rec) => {
    const same = customers.filter((one) => fold(one.name) === fold(rec.name))
    const ours = same.find((one) => one.archived !== true) || same[0]
    return ours ? [{ theirs: rec.id, ours: ours.id, name: ours.name }] : []
  })
  const [a, b] = [currencyOf(ws), currencyOf(otherWs)]
  const [paid, theyPaid] = [hasMoney(here), hasMoney(theirs)]
  const days = Number((valueOf(ws, 'settings') || {}).archiveDays) || 0
  return {
    name: valueOf(otherWs, 'name') || '',
    app,
    same: typeof data.docId === 'string' && data.docId === store.docId,
    fresh,
    here: theirs.length - fresh.length - gone.length,
    gone,
    pairs,
    currency: a !== b && paid && theyPaid ? { theirs: b, ours: a } : null,
    takesCurrency: a !== b && !paid && theyPaid ? b : null,
    takesName: here.length === 0 && !valueOf(ws, 'name') ? valueOf(otherWs, 'name') || null : null,
    business: here.length === 0 ? Object.fromEntries(Object.keys(PAPER.workspace).filter((field) => otherWs[field] !== undefined && otherWs[field] !== null).map((field) => [field, otherWs[field]])) : {},
    work: workIn(fresh.length ? fresh : theirs.filter((rec) => gone.includes(rec.id)), theirs), // after an Undo all of it is known here
    unread: Array.isArray(data.quarantine) ? data.quarantine.length : 0,
    expiring: days > 0 ? fresh.filter((rec) => rec.type === 'card' && rec.archived === true && Date.parse(rec.archivedAt) < now - days * DAY_MS).length : 0,
  }
}

/** The records that come, by what the person chose. A customer that is one of ours does not come a second time. */
const coming = (plan, { join = [] }) => plan.fresh.filter((rec) => !join.includes(rec.id))

/**
 * Is there anything to do? `choice`: { join: ids of their customers that are ours, revive: also what was deleted here,
 * billed: when it was said that the time in it was billed already, or nothing }
 */
export const isEmpty = (plan, choice) => coming(plan, choice).length === 0 && !(choice.revive && plan.gone.length > 0)

/** Step 1: the text of a data object without an id of its own, to be merged into this workspace. */
export function recordsFor(plan, choice) {
  return serializeData({ format: 'planfile', schema: SCHEMA, docId: null, records: coming(plan, choice).map((rec) => canonRecord({ ...rec, deleted: true })), quarantine: [] })
}

/** Step 2, after the merge of step 1: one step of undo. → how many records it brought */
export function bringIn(store, plan, choice) {
  if (plan.currency) throw new PlanfileError('E_VALIDATION', 'that file counts in ' + plan.currency.theirs + ' and this one in ' + plan.currency.ours + ', and amounts are not converted')
  const join = new Map(plan.pairs.filter((pair) => (choice.join || []).includes(pair.theirs)).map((pair) => [pair.theirs, pair.ours]))
  const records = coming(plan, choice)
  const ids = records.map((rec) => rec.id).concat(choice.revive ? plan.gone : [])
  const hadBoards = store.list('board').length > 0
  const taken = new Set(store.list('card').map((card) => card.num).filter((num) => num !== undefined))
  return store.tx('Bring in ' + (plan.name || 'a file'), (t) => {
    for (const id of ids) if (t.get(id, { deleted: true })) t.restore(id)
    // Their projects, contacts and notes belong to our customer now. What an entry of time says of itself stays as it was.
    for (const rec of records) {
      if (!join.has(rec.customer) || !t.get(join.get(rec.customer))) continue
      if (rec.type === 'contact') t.move(rec.id, { parent: join.get(rec.customer) })
      else t.update(rec.id, { customer: join.get(rec.customer) })
    }
    if (choice.billed && plan.work) for (const id of plan.work.projects) if (t.get(id)) t.update(id, { settled: plan.work.last, settledAt: choice.billed })
    // What they know of the customer and we do not, such as an address, is taken over. What stands here stays.
    for (const [theirs, ours] of join) {
      const [from, to] = [plan.fresh.find((rec) => rec.id === theirs), t.get(ours)]
      if (from && to) t.update(ours, Object.fromEntries(DETAILS.filter((field) => valueOf(to, field) === null && valueOf(from, field) !== null).map((field) => [field, from[field]])))
    }
    // Their boards stand after ours, in their own order.
    if (hadBoards) for (const rec of records.filter((one) => one.type === 'board').sort(byOrder)) t.move(rec.id, {})
    // The numbers people know here stay. A card that comes with one that is taken gets a new one.
    const cards = ids.map((id) => t.get(id)).filter((rec) => rec && rec.type === 'card' && typeof rec.num === 'number')
    let top = Math.max(valueOf(t.get('ws'), 'cardSeq') || 0, ...taken, ...cards.map((card) => card.num))
    for (const card of cards.sort((a, b) => a.num - b.num || (a.id < b.id ? -1 : 1))) {
      if (taken.has(card.num)) t.update(card.id, { num: ++top })
      else taken.add(card.num)
    }
    const ws = {}
    if (cards.length > 0 && top !== valueOf(t.get('ws'), 'cardSeq')) ws.cardSeq = top
    if (plan.takesCurrency) ws.currency = plan.takesCurrency
    if (plan.takesName) ws.name = plan.takesName
    // What stands on papers comes along where this workspace says nothing of it yet.
    for (const [field, value] of Object.entries(plan.business)) if (valueOf(t.get('ws'), field) === null) ws[field] = value
    t.update('ws', ws)
    return ids.length
  })
}

const WORDS = [['board', 'board', 'boards'], ['card', 'card', 'cards'], ['customer', 'client', 'clients'], ['contact', 'contact', 'contacts'], ['project', 'project', 'projects'], ['document', 'spec, quote or invoice', 'specs, quotes and invoices'], ['payment', 'payment', 'payments'], ['expense', 'expense', 'expenses'], ['activity', 'note or follow-up', 'notes and follow-ups'], ['time', 'time entry', 'time entries']]
/** What comes, in words: ["2 boards", "14 cards", …]. Lists, checklists and the like are what those are made of. */
export function wordsOf(plan, choice) {
  const all = coming(plan, choice)
  const said = WORDS.flatMap(([type, one, many]) => {
    const n = all.filter((rec) => rec.type === type).length
    return n ? [n + ' ' + (n === 1 ? one : many)] : []
  })
  return said.length || all.length === 0 ? said : [all.length + (all.length === 1 ? ' entry' : ' entries')]
}
