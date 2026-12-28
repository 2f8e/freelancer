// Where every piece of work stands between the first call and the money (docs/app/DESIGN.md, section 15), and what is needed
// to draw it. Pure, and nothing here is stored: a stage is worked out from the records each time.
import { PALETTE } from '../core/kinds.js'
import { billState, bookOf, owed, unbilled, worthBilling } from './bill-read.js'
import { nameOf, projectsIn, stateOf } from './crm-read.js'
import { linesOf, standOf, worthOf } from './paper-read.js'
import { yearOf } from './spend-read.js'

export const STAGES = Object.freeze(['lead', 'quote', 'work', 'bill', 'owed'])
const COLOURS = 7 // so many are told apart (src/css/tokens.css, --pf-draw-0 to -6)

const known = new WeakMap() // store → { version, order }: the place of each project in the order they were made
/** The colour a project is drawn in: its own, else one by the order the projects were made in. Deleted ones keep their place, so that no other changes its colour. */
export function colourOf(store, project) {
  if (PALETTE.includes(project.color)) return project.color // as it is in the record: a project without one would be given grey
  let now = known.get(store)
  if (!now || now.version !== store.version) {
    const all = store.list('project', { deleted: true, orphans: true }).sort((a, b) => (a.c < b.c ? -1 : a.c > b.c ? 1 : a.id < b.id ? -1 : 1))
    known.set(store, (now = { version: store.version, order: new Map(all.map((rec, i) => [rec.id, i % COLOURS])) }))
  }
  return now.order.get(project.id) || 0
}

/** The projects an invoice bills: of what somebody has, and of its draft. */
export const projectsBilled = (store, one) => Array.from(new Set([...one.versions.flatMap((version) => store.value(version, 'copy').items.map((item) => item.project)), ...(one.doc ? linesOf(store, one.doc.id).map((line) => store.value(line, 'project')) : [])].filter((id) => id && store.get(id))))

/**
 * [{ id, projects: [{ project, bill, invoice, quote }], amount }] for the five stages, in their order.
 *   lead    somebody asked, and nobody has a quote yet. amount: what they are expected to bring
 *   quote   a quote is out. amount: what the quotes come to
 *   work    it is being worked on. amount: null, for it is not known what it will bring
 *   bill    finished, or of a month that is over, and nobody was billed. amount: all that is not billed
 *   owed    an invoice is late, or all that is left to do is to be paid. amount: all that is owed, null in several currencies
 * A project stands in one stage only, the one that asks for something. `bill` is what could be billed of it, `invoice` the one that
 * waits longest, `quote` { doc, stand }.
 */
export function stagesOf(store, today) {
  const home = (store.get('ws') && store.value(store.get('ws'), 'currency')) || 'USD'
  const works = unbilled(store).filter(worthBilling)
  const work = new Map(works.map((one) => [one.key, one]))
  const waits = new Map() // project → its invoices that are not paid, the one due first in front
  for (const one of Array.from(bookOf(store).invoices.values()).filter((each) => each.open > 0).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))) for (const id of projectsBilled(store, one)) waits.set(id, (waits.get(id) || []).concat(one))
  const quotes = new Map()
  for (const doc of store.list('document').filter((one) => store.value(one, 'kind') === 'quote')) {
    const stand = standOf(store, doc, today)
    if (['out', 'late'].includes(stand.now)) quotes.set(store.value(doc, 'project') || doc.id, { doc, stand, worth: worthOf(store, doc, stand) })
  }
  const month = today.slice(0, 7) + '-01'
  const put = Object.fromEntries(STAGES.map((id) => [id, []]))
  for (const project of projectsIn(store, 'lead', 'open', 'done')) {
    const [state, bill, [invoice = null] = [], quote = null] = [stateOf(store, project), work.get(project.id) || null, waits.get(project.id), quotes.get(project.id)]
    const ripe = bill && (state === 'done' || (bill.since !== null && bill.since < month))
    const late = invoice && billState(invoice, today).now === 'late'
    const stage = state === 'lead' ? (quote ? 'quote' : 'lead') : late ? 'owed' : ripe ? 'bill' : invoice && (state === 'done' || !bill) ? 'owed' : state === 'open' ? 'work' : null
    if (stage) put[stage].push({ project, bill, invoice, quote })
  }
  const byName = (a, b) => (nameOf(store, a.project).toLowerCase() < nameOf(store, b.project).toLowerCase() ? -1 : 1)
  const sum = (list, of) => list.reduce((cents, one) => cents + (of(one) || 0), 0)
  const now = owed(store, today)
  const amounts = {
    lead: sum(put.lead, (one) => store.value(one.project, 'expected')),
    quote: sum(Array.from(quotes.values()), (one) => (one.worth && !one.worth.hourly && (one.worth.currency || home) === home ? one.worth.total : 0)),
    work: null,
    bill: sum(works, (one) => one.sum),
    owed: now.mixed || (now.currency && now.currency !== home) ? null : now.open,
  }
  return STAGES.map((id) => ({ id, projects: put[id].sort(byName), amount: amounts[id] }))
}

/** What came in and went out in the last months, the newest last: [{ month: '2027-01', came, spent }], without a gap. */
export function lastMonths(store, today, many = 6) {
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))]
  const ids = Array.from({ length: many }, (_, i) => {
    const at = year * 12 + month - 1 - (many - 1 - i)
    return Math.floor(at / 12) + '-' + String((at % 12) + 1).padStart(2, '0')
  })
  const years = Array.from(new Set(ids.map((id) => id.slice(0, 4))))
  const all = new Map(years.flatMap((one) => yearOf(store, Number(one)).months).map((one) => [one.month, one]))
  return ids.map((id) => ({ month: id, came: 0, spent: 0, ...all.get(id) }))
}
