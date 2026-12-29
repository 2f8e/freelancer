// What changes papers. Each function is one step of undo, but for giving one out: that is final (docs/app/DESIGN.md,
// section 6). A mistake is refused with a PlanfileError before anything is changed. `now` and `today` are handed in.
import { PlanfileError } from '../core/errors.js'
import { clientOf, contactFor, copyOf, itemOf, numbered, titleOfPaper } from './paper-copy.js'
import { LAYOUT } from './paper-layout.js'
import { acceptedOf, answeredCopy, broughtBy, isExtra, lostRaise } from './extra-read.js'
import { linesOf, missingIn, standOf, versionsOf } from './paper-read.js'
import { paperMoney } from './paper-words.js'
import { linesOfTemplate, pricedOf, priceOn, sameName, savedNamed } from './saved-read.js'

const refuse = (message, info) => new PlanfileError('E_VALIDATION', message, info)
const live = (store, id, type) => {
  const rec = store.get(id)
  if (!rec || rec.type !== type) throw new PlanfileError('E_NOT_FOUND', 'it is not there any more', { id })
  return rec
}
const ws = (store, field) => (store.get('ws') ? store.value(store.get('ws'), field) : null)

/** What a spec begins with: a page to fill in. Headings nothing is written below do not come onto the paper. */
export const TEMPLATE = Object.freeze([
  ['heading', 'Goal'], ['text', null], ['heading', 'What you get'], ['item', null], ['heading', 'Not included'], ['text', null],
  ['heading', 'What I need from you'], ['text', null], ['heading', 'When'], ['text', null],
])
const LINE = ['role', 'text', 'detail', 'quantity', 'unit', 'price', 'minutes', 'optional']
const fieldsOf = (store, line, names) => Object.fromEntries(names.map((name) => [name, store.value(line, name)]))

/** The rate an hour of a project costs: its own, else the usual one of its client, else null. */
export function rateFor(store, project) {
  const own = project ? store.value(project, 'rate') : null
  const client = project && store.value(project, 'customer') ? store.get(store.value(project, 'customer')) : null
  return own !== null ? own : client ? store.value(client, 'rate') : null
}

/** Where a new paper belongs: a project that is there, or a new lead with the name `create`, for `client` as from a picker. Whom it is for is known by the project. */
function place(t, store, { project, client }) {
  if (!project) throw refuse('a paper belongs to a project')
  if (project.id) return { project: project.id, title: store.value(live(store, project.id, 'project'), 'name') }
  const customer = !client ? null : client.create ? t.create('customer', { name: client.create }) : client.id
  return { project: t.create('project', { name: project.create, customer, state: 'lead' }), title: project.create }
}

/** The blocks of the template `id`, of that kind of paper. */
function blocksOf(store, id, kind) {
  const rec = live(store, id, 'template')
  if (store.value(rec, 'kind') !== kind) throw refuse('it is a template of another kind of paper')
  return linesOfTemplate(store, rec)
}

/** A new spec, from the usual page or from the template `template` (saved-actions.js). → its id */
export function addSpec(store, { template = null, ...where }) {
  const blocks = template ? blocksOf(store, template, 'spec') : TEMPLATE.map(([role, text]) => ({ role, text }))
  return store.tx('New spec', (t) => {
    const id = t.create('document', { kind: 'spec', ...place(t, store, where) })
    for (const one of blocks) t.create('line', { ...one, document: id })
    return id
  })
}

/**
 * A new quote. `from`: a spec or a quote of the project, whose items come along, each knowing where it is from. From a
 * spec the items become lines to put a price on, and one whose name is in the price list has its price; from a quote
 * everything comes. `template`: it begins with that one instead, and is billed as that says. → its id
 */
export function addQuote(store, { from = null, billing = null, template = null, ...where }) {
  if (template) return quoteOf(store, template, where)
  const source = from ? live(store, from, 'document') : null
  const isQuote = !!source && store.value(source, 'kind') === 'quote'
  const at = source ? { project: { id: store.value(source, 'project') } } : where
  const known = at.project && at.project.id ? store.get(at.project.id) : null
  const way = billing || (source && isQuote ? store.value(source, 'billing') : known && store.value(known, 'billing') === 'hourly' && store.value(known, 'rate') !== null ? 'hourly' : 'fixed')
  return store.tx('New quote', (t) => {
    const { project, title } = place(t, store, at)
    const id = t.create('document', { kind: 'quote', project, from, ...(isQuote && isExtra(store, source) ? { extra: true } : {}), billing: way, title: (source && store.value(source, 'title')) || title, contact: source ? store.value(source, 'contact') : null, taxRate: isQuote ? store.value(source, 'taxRate') : ws(store, 'taxRate') })
    const rate = way === 'hourly' ? rateFor(store, known) : null
    const lines = source ? linesOf(store, source.id).filter((line) => isQuote || (store.value(line, 'role') === 'item' && store.value(line, 'text'))) : []
    for (const line of lines) {
      const fields = fieldsOf(store, line, LINE)
      if (fields.role === 'item' && fields.price === null) {
        const listed = savedNamed(store, 'item', fields.text)
        const theirs = listed ? pricedOf(store, listed) : null
        fields.price = theirs ? priceOn({ ...theirs, minutes: fields.minutes ?? theirs.minutes }, way === 'hourly', rate) : rate
        if (listed && store.value(listed, 'untaxed') === true) fields.untaxed = true
      }
      t.create('line', { ...fields, document: id, from: line.id })
    }
    if (!lines.some((line) => store.value(line, 'role') === 'item')) t.create('line', { document: id, role: 'item', price: rate })
    if (!isQuote) usualTerms(t, store, id)
    return id
  })
}
/** The terms from Settings, at the end of a new quote. */
function usualTerms(t, store, id) {
  if (!ws(store, 'quoteTerms')) return
  t.create('line', { document: id, role: 'heading', text: 'Terms' })
  t.create('line', { document: id, role: 'text', text: ws(store, 'quoteTerms') })
}
function quoteOf(store, template, where) {
  const blocks = blocksOf(store, template, 'quote')
  return store.tx('New quote', (t) => {
    const id = t.create('document', { kind: 'quote', ...place(t, store, where), billing: store.value(live(store, template, 'template'), 'billing'), taxRate: ws(store, 'taxRate') })
    for (const one of blocks) t.create('line', { ...one, document: id })
    if (!blocks.some((one) => one.role === 'item')) t.create('line', { document: id, role: 'item' })
    if (!blocks.some((one) => one.role === 'heading' && sameName(one.text, 'Terms'))) usualTerms(t, store, id)
    return id
  })
}

/** A new block: an item, 'hours' (an item of an invoice that is counted by the hour), a text or a heading. It stands after the line `after`, else at the end; an item below the last one there is, so that the terms stay at the end. An item of a quote by the hour begins with its rate. → its id */
export function addLine(store, docId, role, after = null) {
  const doc = live(store, docId, 'document')
  const hourly = store.value(doc, 'billing') === 'hourly' && store.value(doc, 'kind') === 'quote'
  const items = linesOf(store, docId).filter((line) => store.value(line, 'role') === 'item')
  const last = items[items.length - 1]
  const project = store.get(store.value(doc, 'project') || '-')
  const [item, timed] = [role === 'item' || role === 'hours', role === 'hours' ? items.filter((line) => store.value(line, 'minutes') !== null).pop() : null]
  const on = item && numbered(store.value(doc, 'kind')) && last ? store.value(last, 'project') : null
  const price = role === 'hours' ? (timed ? store.value(timed, 'price') : rateFor(store, store.get(on || '-'))) : item && hourly ? (last ? store.value(last, 'price') : rateFor(store, project)) : null
  return store.tx({ item: 'Add item', hours: 'Add hours', heading: 'Add heading', text: 'Add text' }[role], (t) => {
    const id = t.create('line', { document: docId, role: item ? 'item' : role, price, ...(role === 'hours' ? { minutes: 60 } : {}), ...(on ? { project: on } : {}) })
    const above = after || (item && last ? last.id : null)
    if (above) t.move(id, { after: above })
    return id
  })
}
export function removeLine(store, id) {
  live(store, id, 'line')
  store.tx('Delete ' + (store.value(store.get(id), 'role') === 'text' ? 'text' : store.value(store.get(id), 'role')), (t) => t.remove(id))
}
/** One place up (-1) or down (1). → whether there was one */
export function moveLine(store, id, by) {
  const line = live(store, id, 'line')
  const all = linesOf(store, line.document)
  const other = all[all.findIndex((one) => one.id === id) + by]
  if (!other) return false
  store.tx('Move ' + store.value(line, 'role'), (t) => t.move(id, by < 0 ? { before: other.id } : { after: other.id }))
  return true
}
/**
 * Whether a quote has a price for each item or is counted by the hour. A price is never taken for a rate: by the hour an
 * item gets the rate of the project, or without one what its price and its hours come to; and back, what its hours cost.
 * An item without hours has neither: it is left without a price, and the page asks for one.
 * → { changed, open }: how many items have another price now, and how many had one and have none
 */
export function setWay(store, docId, billing) {
  const doc = live(store, docId, 'document')
  if (store.value(doc, 'billing') === billing) return { changed: 0, open: 0 }
  const rate = rateFor(store, store.get(store.value(doc, 'project') || '-'))
  let [changed, open] = [0, 0]
  store.tx('Change way of billing', (t) => {
    t.update(docId, { billing })
    for (const line of linesOf(store, docId)) {
      if (store.value(line, 'role') !== 'item') continue
      const now = itemOf(store, line, billing !== 'hourly')
      const price = billing !== 'hourly' ? now.sum : rate !== null ? rate : now.sum !== null && now.minutes ? Math.round((now.sum * 60) / now.minutes) : null
      if (now.price !== null) price === null ? open++ : changed++
      t.update(line.id, { price, quantity: null, unit: null })
    }
  })
  return { changed, open }
}
export function removePaper(store, id) {
  const kind = store.value(live(store, id, 'document'), 'kind')
  if (numbered(kind) && store.list('version', { where: { document: id } }).length > 0) throw refuse('somebody has it: what is wrong with it is put right with a credit note')
  store.tx('Delete ' + (kind === 'credit' ? 'credit note' : kind), (t) => t.remove(id))
}

/**
 * Give a paper out: a version is made, a complete copy that stays as it is. What was done to the paper until now can no
 * longer be undone. `also(t, id)`: what is written in the same step, such as the email that brings it. → the id of the version
 */
export function giveOut(store, docId, { today, now, also = null }) {
  const doc = live(store, docId, 'document')
  if (numbered(store.value(doc, 'kind'))) throw refuse('an invoice gets a number') // issue() of bill-actions.js
  const [missing] = missingIn(store, doc)
  if (missing) throw refuse(missing.words)
  const all = versionsOf(store, docId)
  const number = all.reduce((most, one) => Math.max(most, store.value(one, 'number') || 0), 0) + 1
  const copy = copyOf(store, doc, { today, number })
  const kind = store.value(doc, 'kind')
  const project = store.get(store.value(doc, 'project') || '-')
  // Whom and what it is about stays as well: Undo of "New quote" would otherwise take the client from under it
  const about = [project, clientOf(store, doc), contactFor(store, doc)].filter(Boolean).map((one) => one.id)
  return store.tx('Give out ' + kind, (t) => {
    // A new version asks anew: what was said about an older one stands in the activity
    if (store.value(doc, 'answer') === 'declined') t.update(docId, { answer: 'none', answerDay: null, answered: null })
    const version = t.create('version', { document: docId, kind, number, at: new Date(now).toISOString(), title: titleOfPaper(store, doc), customer: (clientOf(store, doc) || {}).id || null, project: store.value(doc, 'project'), layout: LAYOUT, copy })
    if (also) also(t, version)
    return version
  }, { final: [docId, ...linesOf(store, docId).map((line) => line.id), ...about] })
}

/** Somebody said yes to a spec. Nothing else follows from it. */
export function agreeSpec(store, docId, today) {
  const { last } = standOf(store, live(store, docId, 'document'), today)
  if (!last) throw refuse('nobody has it yet')
  store.tx('Spec agreed', (t) => t.update(docId, { answer: 'accepted', answerDay: today, answered: last.id }))
}
export function declinePaper(store, docId, today) {
  const { last } = standOf(store, live(store, docId, 'document'), today)
  if (!last) throw refuse('nobody has it yet')
  store.tx('Quote declined', (t) => t.update(docId, { answer: 'declined', answerDay: today, answered: last.id }))
}
/**
 * The answer was a mistake. What came of it, such as tasks, stays: it may have been worked on. But what a quote put on top of
 * what was agreed before goes off the price and the time again, or it would count twice once it is accepted after all.
 * → { price, minutes } that went off
 */
export function takeAnswerBack(store, docId) {
  const doc = live(store, docId, 'document')
  const project = store.get(store.value(doc, 'project') || '-')
  const raised = store.value(doc, 'kind') === 'quote' && store.value(doc, 'answer') === 'accepted' && project && (isExtra(store, doc) || acceptedOf(store, project.id).length > 1)
  const by = raised ? broughtBy(store, doc) : { price: 0, minutes: 0 }
  const off = {}
  const [price, budget] = project ? [store.value(project, 'price'), store.value(project, 'budget')] : [null, null]
  if (by.price && price !== null && store.value(project, 'billing') === 'fixed') off.price = Math.max(0, price - by.price)
  if (by.minutes && budget !== null) off.budget = Math.max(0, budget - by.minutes) || null
  store.tx('Take the answer back', (t) => {
    t.update(docId, { answer: 'none', answerDay: null, answered: null, addedPrice: null, addedBudget: null, priceBefore: null })
    if (Object.keys(off).length) t.update(project.id, off)
  })
  return { price: 'price' in off ? price - off.price : 0, minutes: 'budget' in off ? budget - (off.budget || 0) : 0 }
}

/** Two quotes were accepted at once on two devices, and the project has the price of one: put the other on top as well. */
export function addLost(store, projectId) {
  const project = live(store, projectId, 'project')
  const lost = lostRaise(store, projectId)
  if (!lost) return
  const budget = store.value(project, 'budget')
  store.tx('Add extra work to the price', (t) => t.update(projectId, { price: store.value(project, 'price') + lost.price, ...(budget !== null && lost.minutes ? { budget: budget + lost.minutes } : {}) }))
}

/** The id of the task that comes from a line: the same on every device, so that two that accept at once make one. */
export const taskIdOf = (lineId) => 'a' + lineId.slice(1)

/**
 * What accepting a quote would do, to be shown and changed before: { items, picked, first, billing, price, rate, budget, aside }.
 * `first`: nothing was agreed before. Else it comes on top: price and time are those of the project and this one together,
 * and the project stays billed as it is. Hours that are quoted beside a fixed price are added to it. `aside`: a fixed price
 * beside hours; there is no price it could be added to, so it is billed by itself.
 */
export function acceptPlan(store, docId, today, picked = null) {
  const doc = live(store, docId, 'document')
  const { last } = standOf(store, doc, today)
  if (!last) return null
  const copy = store.value(last, 'copy')
  const ids = picked || copy.items.filter((one) => !one.optional).map((one) => one.id)
  const items = copy.items.filter((one) => ids.includes(one.id))
  const project = store.get(store.value(doc, 'project') || '-')
  const now = (field) => (project ? store.value(project, field) : null)
  const others = project ? acceptedOf(store, project.id).filter((one) => one.id !== docId) : []
  const first = others.length === 0 && !(isExtra(store, doc) && (now('billing') === 'fixed' ? now('price') : now('rate')) !== null)
  const quoted = copy.billing === 'hourly' ? 'hourly' : 'fixed'
  const billing = first || !project ? quoted : now('billing')
  const sum = (field) => items.reduce((all, one) => all + (one[field] || 0), 0)
  const rates = new Set(items.map((one) => one.price))
  // One rate for the project: that of its items when they agree, else what they come to by the hour
  const rate = quoted !== 'hourly' ? null : rates.size === 1 ? [...rates][0] : sum('minutes') ? Math.round((sum('sum') * 60) / sum('minutes')) : null
  return {
    version: last, items, first, billing, quoted, total: sum('sum'), aside: billing === 'hourly' && quoted === 'fixed',
    price: billing === 'hourly' ? null : (first ? 0 : now('price') || 0) + sum('sum'),
    rate: billing !== 'hourly' ? null : first ? rate : now('rate') ?? rate,
    budget: first ? sum('minutes') || null : now('budget') === null ? null : now('budget') + sum('minutes'), // without a limit before, there is none now
  }
}

/**
 * A quote is accepted: its project is open, each item is a task with its estimate, and price or rate and the time it may
 * take are set. `picked`: the ids of the items taken; `price`, `rate`, `budget`: as somebody left them in the window;
 * `deposit`: cents of the price to begin an invoice with, or null; `bill`: begin an invoice for what is billed by itself.
 * → { tasks: how many were made, invoice: its id or null }
 */
export function acceptQuote(store, docId, { picked, billing, price = null, rate = null, budget = null, tasks = true, deposit = null, bill = false }, today) {
  const plan = acceptPlan(store, docId, today, picked)
  if (!plan) throw refuse('nobody has it yet')
  if (plan.items.length === 0) throw refuse('nothing of it was taken')
  const doc = store.get(docId)
  const project = store.get(store.value(doc, 'project') || '-')
  const before = (field) => (plan.first ? 0 : store.value(project, field) || 0)
  let made = 0
  let invoice = null
  store.tx('Quote accepted', (t) => {
    t.update(docId, { answer: 'accepted', answerDay: today, answered: plan.version.id, ...(project ? { addedPrice: billing === 'fixed' && price !== null ? price - before('price') : null, addedBudget: budget !== null ? budget - before('budget') : null, priceBefore: billing === 'fixed' && !plan.first ? before('price') : null } : {}) })
    if (!project) return
    t.update(project.id, { state: 'open', archived: false, lost: null, budget, billing, ...(billing === 'fixed' ? { price } : { rate }) })
    const copy = store.value(plan.version, 'copy')
    const name = store.value(project, 'name') || 'the project'
    const begin = (title) => t.create('document', { kind: 'invoice', customer: store.value(project, 'customer'), contact: store.value(project, 'contact'), title, taxRate: copy.taxRate })
    if (deposit && billing === 'fixed') {
      const share = (deposit * 100) / plan.total
      invoice = begin(name)
      t.create('line', { document: invoice, role: 'item', project: project.id, bills: 'price', price: deposit, text: 'Deposit for ' + name, detail: (Number.isInteger(share) ? share + '% of ' : 'Part of ') + paperMoney(plan.total, copy.currency) })
    } else if (bill && plan.aside) {
      invoice = begin(titleOfPaper(store, doc) || name)
      for (const one of plan.items) t.create('line', { document: invoice, role: 'item', project: project.id, text: one.text || 'Item', detail: one.detail || null, price: one.price, quantity: one.quantity, unit: one.unit, untaxed: one.untaxed === true })
    }
    if (!tasks) return
    for (const one of plan.items) {
      const id = taskIdOf(one.id)
      const there = t.get(id, { deleted: true })
      if (there && there.deleted === true) t.restore(id)
      if (there) continue
      t.create('task', { project: project.id, name: one.text || 'Item', estimate: one.minutes, billable: !plan.aside }, { id })
      made++
    }
  })
  return { tasks: made, invoice }
}

/**
 * A quote for what comes on top of what was agreed: small, and billed as its project is. What is in the price list has its
 * price, its time and its details from there, unless they are said. → its id
 */
export function addExtra(store, projectId, { text, detail = null, price = null, minutes = null }) {
  const project = live(store, projectId, 'project')
  if (!text || !text.trim()) throw refuse('say what it is')
  const hourly = store.value(project, 'billing') === 'hourly' && store.value(project, 'rate') !== null
  const listed = savedNamed(store, 'item', text)
  const from = listed ? pricedOf(store, listed) : { price: null, hourly: false, minutes: null }
  const length = minutes ?? from.minutes
  const first = acceptedOf(store, projectId).map((doc) => answeredCopy(store, doc)).find(Boolean)
  return store.tx('New quote', (t) => {
    const id = t.create('document', { kind: 'quote', project: projectId, extra: true, billing: hourly ? 'hourly' : 'fixed', title: store.value(project, 'name') + ': ' + text.trim(), taxRate: first ? first.taxRate ?? null : ws(store, 'taxRate') })
    t.create('line', { document: id, role: 'item', text: listed ? store.value(listed, 'text') : text.trim(), detail: detail ?? (listed ? store.value(listed, 'detail') : null), minutes: length, untaxed: !!listed && store.value(listed, 'untaxed') === true, price: hourly ? store.value(project, 'rate') : price ?? priceOn({ ...from, minutes: length }, false) })
    usualTerms(t, store, id)
    return id
  })
}

/** A deleted paper comes back with its lines. When its project was deleted before, it stands without one. */
export function restorePaper(store, id) {
  const doc = store.get(id, { deleted: true })
  if (!doc) throw new PlanfileError('E_NOT_FOUND', 'it is not there any more', { id })
  store.tx('Bring the paper back', (t) => t.restore(id))
}
