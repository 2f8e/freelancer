// What changes the price list and the templates, and what puts something of them on a paper. Each function is one step of undo.
import { PlanfileError } from '../core/errors.js'
import { rateFor, TEMPLATE } from './paper-actions.js'
import { byHour, numbered } from './paper-copy.js'
import { isHourly, linesOf } from './paper-read.js'
import { headingOver, linesOfTemplate, pricedOf, priceOn, sameName, savedNamed, templateNamed } from './saved-read.js'

const refuse = (message, info) => new PlanfileError('E_VALIDATION', message, info)
const live = (store, id, type) => {
  const rec = store.get(id)
  if (!rec || rec.type !== type) throw new PlanfileError('E_NOT_FOUND', 'it is not there any more', { id })
  return rec
}
const FIELDS = ['text', 'detail', 'price', 'hourly', 'unit', 'minutes', 'untaxed']
const LINE = ['role', 'text', 'detail', 'quantity', 'unit', 'price', 'minutes', 'optional', 'untaxed']
const given = (text) => typeof text === 'string' && text.trim() !== ''

/** Keep an item or a text. One of that name takes the new words and price. → { id, was: 'new', 'changed' or 'same' } */
export function keepSaved(store, kind, fields) {
  if (!given(fields.text)) throw refuse('it needs a name')
  if (kind === 'text' && !given(fields.detail)) throw refuse('it has no words')
  const now = Object.fromEntries(FIELDS.filter((name) => fields[name] !== undefined).map((name) => [name, fields[name]]))
  now.text = now.text.trim()
  const old = savedNamed(store, kind, now.text)
  if (old) delete now.text // it is the same name, and stays written as it is
  if (!old) return { id: store.tx(kind === 'item' ? 'Add to price list' : 'Keep text', (t) => t.create('saved', { kind, ...now })), was: 'new' }
  const none = (value) => (value === undefined || value === false ? null : value)
  if (Object.entries(now).every(([name, value]) => none(store.value(old, name)) === none(value))) return { id: old.id, was: 'same' }
  store.tx(kind === 'item' ? 'Change price list' : 'Change kept text', (t) => t.update(old.id, now))
  return { id: old.id, was: 'changed' }
}
/** "3 pages" on a paper is "page" in the list: one of them is what is put on the next. It stands there to be put right. */
const oneOf = (unit) => (!unit ? null : /[^aeiou]ies$/i.test(unit) ? unit.slice(0, -3) + 'y' : /(x|z|ch|sh|ss)es$/i.test(unit) ? unit.slice(0, -2) : /[^aiosu]s$/i.test(unit) ? unit.slice(0, -1) : unit)
/** Keep a block of a paper. What belongs to this one paper stays there: the time an invoice bills, and the words about it. */
export function keepLine(store, lineId) {
  const line = live(store, lineId, 'line')
  const v = (field) => store.value(line, field)
  if (v('role') === 'text') {
    if (!given(v('text'))) throw refuse('it has no words')
    const first = v('text').trim().split('\n')[0].replace(/^- |\*\*/g, '')
    return keepSaved(store, 'text', { text: headingOver(store, line) || (first.length > 60 ? first.slice(0, 59).trimEnd() + '\u2026' : first), detail: v('text') })
  }
  if (v('role') !== 'item') throw refuse('a heading is not kept by itself')
  const doc = live(store, line.document, 'document')
  const [bill, hourly, spec] = [numbered(store.value(doc, 'kind')), byHour(store, doc, line), store.value(doc, 'kind') === 'spec']
  const old = spec ? savedNamed(store, 'item', v('text')) : null // a spec has no prices, so it takes none away
  return keepSaved(store, 'item', { text: v('text'), detail: bill && v('bills') !== 'else' ? null : v('detail'), minutes: bill ? null : v('minutes'), ...(old ? {} : { price: v('price'), hourly, unit: hourly ? null : v('quantity') === 100 ? v('unit') : oneOf(v('unit')), untaxed: v('untaxed') === true }) })
}
export function removeSaved(store, id) {
  const text = store.value(live(store, id, 'saved'), 'kind') === 'text'
  store.tx(text ? 'Delete kept text' : 'Delete from price list', (t) => t.remove(id))
}

// ---- onto a paper ----

const isBlank = (store, line) => {
  const v = (field) => store.value(line, field)
  if (v('role') !== 'item') return !given(v('text'))
  const doc = store.get(line.document)
  const rate = store.value(doc, 'kind') === 'quote' && isHourly(store, doc) // the rate stands there by itself
  return !given(v('text')) && !given(v('detail')) && v('quantity') === null && v('minutes') === null && (v('price') === null || rate) && v('bills') === 'else'
}
const USUAL = TEMPLATE.filter(([role]) => role === 'heading').map(([, text]) => text)
/** The blocks nobody has written in, with the usual headings that have nothing else below them. */
function blanksOf(store, docId) {
  const out = []
  let part = null
  const close = () => part && part.empty && out.push(part.id)
  for (const line of linesOf(store, docId)) {
    const text = store.value(line, 'text')
    if (store.value(line, 'role') === 'heading') {
      close()
      part = { id: line.id, empty: !given(text) || USUAL.includes(text) }
    } else if (isBlank(store, line)) out.push(line.id)
    else if (part) part.empty = false
  }
  close()
  return out
}
/** The terms every new quote gets from Settings, as long as nobody has changed them: the ids of the two blocks, or []. */
function usualTerms(store, docId) {
  const words = store.value(store.get('ws'), 'quoteTerms')
  const all = linesOf(store, docId)
  const at = words ? all.findIndex((line, i) => store.value(line, 'role') === 'heading' && store.value(line, 'text') === 'Terms' && all[i + 1] && store.value(all[i + 1], 'text') === words) : -1
  return at < 0 ? [] : [all[at].id, all[at + 1].id]
}

/** Put an item or a text on a paper, as a copy. → the id of its block */
export function putSaved(store, docId, savedId) {
  const doc = live(store, docId, 'document')
  const rec = live(store, savedId, 'saved')
  const v = (field) => store.value(rec, field)
  const all = linesOf(store, docId)
  if (v('kind') === 'text') {
    const spot = all.find((line) => store.value(line, 'role') === 'text' && isBlank(store, line) && sameName(headingOver(store, line), v('text')))
    return store.tx('Add text', (t) => {
      if (!spot) return t.create('line', { document: docId, role: 'text', text: v('detail') })
      t.update(spot.id, { text: v('detail') })
      return spot.id
    })
  }
  const kind = store.value(doc, 'kind')
  const items = all.filter((line) => store.value(line, 'role') === 'item')
  const last = items[items.length - 1]
  const priced = pricedOf(store, rec)
  const fields = { role: 'item', text: v('text'), detail: v('detail') }
  if (kind === 'spec') Object.assign(fields, { minutes: priced.minutes })
  else {
    const hourly = numbered(kind) ? priced.hourly : isHourly(store, doc)
    const project = numbered(kind) ? last && store.value(last, 'project') : null
    const rate = rateFor(store, store.get(store.value(doc, 'project') || project || '-') || null)
    Object.assign(fields, { price: priceOn(priced, hourly, rate), untaxed: v('untaxed') === true }, project ? { project } : {})
    if (hourly) fields.minutes = priced.minutes ?? (numbered(kind) ? 60 : null)
    else Object.assign(fields, v('unit') ? { quantity: 100, unit: v('unit') } : {}, numbered(kind) ? {} : { minutes: priced.minutes })
  }
  return store.tx('Add item', (t) => {
    const id = t.create('line', { ...fields, document: docId })
    if (last) t.move(id, { after: last.id })
    for (const line of items) if (isBlank(store, line)) t.remove(line.id)
    return id
  })
}

// ---- templates ----

/** Keep a spec or a quote as something to begin with. One of that name gives way to it. → { id, was: 'new' or 'changed' } */
export function keepTemplate(store, docId, name) {
  const doc = live(store, docId, 'document')
  const kind = store.value(doc, 'kind')
  if (kind !== 'spec' && kind !== 'quote') throw refuse('a template is one of a spec or of a quote')
  if (!given(name)) throw refuse('it needs a name')
  const lines = linesOf(store, docId).map((line) => Object.fromEntries((store.value(line, 'role') === 'item' ? LINE : ['role', 'text']).map((field) => [field, store.value(line, field)])))
  if (!lines.some((one) => given(one.text))) throw refuse('there is nothing in it yet')
  const old = templateNamed(store, kind, name)
  const fields = { lines, billing: store.value(doc, 'billing') }
  return { id: store.tx('Save as a template', (t) => (old ? (t.update(old.id, fields), old.id) : t.create('template', { kind, name: name.trim(), ...fields }))), was: old ? 'changed' : 'new' }
}
/** Put all of a template on a paper of its kind. What nobody has written in gives way. */
export function putTemplate(store, docId, templateId) {
  const doc = live(store, docId, 'document')
  const rec = live(store, templateId, 'template')
  if (store.value(rec, 'kind') !== store.value(doc, 'kind')) throw refuse('it is a template of another kind of paper')
  const lines = linesOfTemplate(store, rec)
  const blank = blanksOf(store, docId)
  const terms = usualTerms(store, docId)
  const again = terms.length > 0 && lines.some((one) => one.role === 'heading' && sameName(one.text, 'Terms'))
  const gone = again ? [...blank, ...terms] : blank
  const left = linesOf(store, docId).filter((line) => !gone.includes(line.id) && store.value(line, 'role') === 'item')
  const quote = store.value(doc, 'kind') === 'quote'
  const theirs = store.value(rec, 'billing') === 'hourly'
  const hourly = left.length ? isHourly(store, doc) : theirs // with nothing in it, the paper is billed as the template says
  const rate = rateFor(store, store.get(store.value(doc, 'project') || '-') || null)
  store.tx('Use a template', (t) => {
    if (quote && hourly !== isHourly(store, doc)) t.update(docId, { billing: hourly ? 'hourly' : 'fixed' })
    for (const one of lines) {
      const changed = quote && one.role === 'item' && hourly !== theirs ? { price: priceOn({ ...one, hourly: theirs }, hourly, rate), quantity: null, unit: null } : {}
      const id = t.create('line', { ...one, ...changed, document: docId })
      if (terms.length && !again) t.move(id, { before: terms[0] }) // the terms stay at the end
    }
    for (const id of gone) t.remove(id)
  })
}
export function removeTemplate(store, id) {
  live(store, id, 'template')
  store.tx('Delete template', (t) => t.remove(id))
}
