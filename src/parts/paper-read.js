// What the pages read from papers. Pure, and nothing here is stored: whether something was sent, agreed or has run out
// is worked out from the records each time. `today` is handed in.
import { byHour, copyOf, itemOf, numbered, saysOf, titleOfPaper, totalsOf } from './paper-copy.js'
import { mayHaveCome } from './mail-read.js'
import { daysBetween } from './time-days.js'

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
export const papersIn = (store, projectId, kind) => store.list('document', { where: { project: projectId } }).filter((rec) => store.value(rec, 'kind') === kind).sort((a, b) => byText(a.c, b.c))
/**
 * Invoices that were taken back since nobody ever got them (docs/app/DESIGN.md, section 6). `back` alone does not make one so: when an email
 * of it may have come after all, or a credit note was written for it, on another device, it counts. → (version) => whether it is one
 */
function backs(store) {
  let counts = null
  return (version) => {
    if (!store.value(version, 'back')) return false
    if (!counts) counts = new Set([...store.list('message').filter((rec) => mayHaveCome(store, rec)).map((rec) => store.value(rec, 'version')), ...store.list('version').map((one) => ((store.value(one, 'copy') || {}).corrects || {}).version)])
    return !counts.has(version.id)
  }
}
export const isBack = (store, version) => backs(store)(version)
/** Their numbers are used up, and stand in the lists. The oldest first. The copy is null when the client was erased. */
export const takenBack = (store) => store.list('version').filter(backs(store)).sort((a, b) => byText(a.c, b.c))
/** Whether an email still brings something that counts. */
export const mayStillGo = (store, rec) => !(store.get(store.value(rec, 'version') || '-') && isBack(store, store.get(store.value(rec, 'version'))))
/** Whether somebody was given it out, for versions of a paper that count: any but those taken back. */
export const givenOut = (store, docId) => store.list('version', { where: { document: docId } }).some((one) => !isBack(store, one))
/** The versions that count. */
export const whole = (store) => {
  const gone = backs(store)
  return (one) => fits(store.value(one, 'copy')) && !gone(one)
}
function fits(copy) {
  return !!copy && Array.isArray(copy.items) && !!copy.totals && !!copy.paper && Array.isArray(copy.paper.blocks) // a file may hold anything
}
/** The versions of a paper, the first one first. */
export const versionsOf = (store, docId) => store.list('version', { where: { document: docId } }).filter(whole(store)).sort((a, b) => (store.value(a, 'number') || 0) - (store.value(b, 'number') || 0) || byText(a.c, b.c))
export const linesOf = (store, docId) => store.children(docId, 'line')
export const isHourly = (store, doc) => store.value(doc, 'kind') === 'quote' && store.value(doc, 'billing') === 'hourly'
export const itemsOf = (store, doc) => linesOf(store, doc.id).filter((line) => store.value(line, 'role') === 'item').map((line) => itemOf(store, line, byHour(store, doc, line)))

/**
 * Where a paper stands:
 *   now       'draft', 'out' (somebody has it), 'late' (a quote whose last day is over), 'accepted' or 'declined'
 *   versions, last   all of them, and the newest or null
 *   answered  the version the answer is about, or null
 *   changed   it goes on being written: what stands here is not what the last version says
 *   until, waiting   the last day of a quote, and for how many days somebody has had it
 */
export function standOf(store, doc, today) {
  const versions = versionsOf(store, doc.id)
  const last = versions[versions.length - 1] || null
  const answer = store.value(doc, 'answer')
  const copy = last && store.value(last, 'copy')
  const until = copy ? copy.until : null
  const now = answer !== 'none' ? answer : !last ? 'draft' : until && until < today ? 'late' : 'out'
  return {
    now, versions, last, until,
    answered: (answer !== 'none' && versions.find((one) => one.id === store.value(doc, 'answered'))) || null,
    changed: !!copy && !numbered(store.value(doc, 'kind')) && saysOf(copy) !== saysOf(copyOf(store, doc, { today })),
    waiting: copy ? Math.max(0, daysBetween(copy.day, today)) : 0,
  }
}

/** What a quote comes to: what somebody was sent or accepted, else what is written now. → { total, currency, hourly } or null without a price */
export function worthOf(store, doc, stand) {
  const held = stand.answered || stand.last
  if (held) {
    const copy = store.value(held, 'copy')
    return copy.items.some((one) => one.sum !== null) ? { total: copy.totals.total, currency: copy.currency, hourly: copy.billing === 'hourly' } : null
  }
  const items = itemsOf(store, doc)
  return items.some((one) => one.sum !== null) ? { total: totalsOf(items, store.value(doc, 'taxRate')).total, currency: null, hourly: isHourly(store, doc) } : null
}

/** What is missing before a paper can be given to somebody: [{ what, words }], the most important first. */
export function missingIn(store, doc) {
  const copy = copyOf(store, doc, { today: '2000-01-01' })
  const kind = store.value(doc, 'kind')
  const priced = kind === 'quote' || numbered(kind)
  const says = copy.paper.blocks.filter((block) => block.kind !== 'sign')
  return [
    !copy.paper.from.name && { what: 'business', words: 'Your name or that of your business is missing.' },
    !copy.paper.to.name && { what: 'client', words: 'It does not say who it is for.' },
    !numbered(kind) && !titleOfPaper(store, doc) && { what: 'title', words: 'It has no title.' },
    priced && copy.items.length === 0 && { what: 'items', words: 'There is nothing in ' + { quote: 'the quote', invoice: 'the invoice', credit: 'the credit note' }[kind] + ' yet.' },
    priced && copy.items.some((one) => one.sum === null) && { what: 'price', words: copy.items.length === 1 ? 'The item has no price.' : 'An item has no price: ' + (copy.items.find((one) => one.sum === null).text || 'no name') + '.' },
    !priced && says.length === 0 && { what: 'text', words: 'There is nothing in it yet.' },
  ].filter(Boolean)
}

/** Quotes somebody has had for a week without an answer, or whose last day is over, the oldest first. */
export const unanswered = (store, today) => store.list('document').filter((doc) => store.value(doc, 'kind') === 'quote').map((doc) => ({ doc, stand: standOf(store, doc, today) })).filter(({ stand }) => stand.now === 'late' || (stand.now === 'out' && stand.waiting >= 7)).sort((a, b) => b.stand.waiting - a.stand.waiting)
/** Versions whose paper was deleted. They stay, and can be looked at. */
export const orphanVersions = (store, kind) => store.list('version').filter(whole(store)).filter((one) => store.value(one, 'kind') === kind && !store.get(store.value(one, 'document') || '-'))
