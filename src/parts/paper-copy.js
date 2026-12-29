// All that stands on a paper, as plain data: what a version keeps for ever, and what the preview of a draft is drawn
// from (paper-layout.js draws `paper`). Pure. What is in a copy is words and numbers, never a link to a record, so a
// client who moves, a rate that changes or a project that is deleted does not touch what somebody was sent.
import { paperDay, paperHours, paperMoney, quantityWords, rateWords, taxOf, timesHours, timesQuantity } from './paper-words.js'
import { addDays } from './time-days.js'

export const KIND = Object.freeze({ spec: 'Spec', quote: 'Quote', invoice: 'Invoice', credit: 'Credit note' })
export const QUOTE_DAYS = 30
export const PAY_DAYS = 14
const lines = (text) => String(text || '').split('\n').map((line) => line.trim()).filter(Boolean)
const rec = (store, id, type) => {
  const one = id ? store.get(id) : undefined
  return one && one.type === type ? one : null
}
const ws = (store, field) => (store.get('ws') ? store.value(store.get('ws'), field) : null)

/** The name on papers: that of the business, else that of the workspace, else ''. */
export const businessName = (store) => ws(store, 'business') || ws(store, 'name') || ''
export const titleOfPaper = (store, doc) => store.value(doc, 'title') || (rec(store, store.value(doc, 'project'), 'project') ? store.value(rec(store, store.value(doc, 'project'), 'project'), 'name') : '') || ''
/** Whom a paper is for: the client it names, else that of its project, else null. */
export function clientOf(store, doc) {
  const project = rec(store, store.value(doc, 'project'), 'project')
  return rec(store, store.value(doc, 'customer'), 'customer') || (project && rec(store, store.value(project, 'customer'), 'customer')) || null
}
/** Who of them it goes to: the person the paper or its project names, else the first one, else null. */
export function contactFor(store, doc) {
  const client = clientOf(store, doc)
  const project = rec(store, store.value(doc, 'project'), 'project')
  const all = client ? store.children(client.id, 'contact') : []
  const wanted = store.value(doc, 'contact') || (project && store.value(project, 'contact'))
  return all.find((one) => one.id === wanted) || all[0] || null
}
/** The name of that person, else of the client, else ''. */
export const toWhom = (store, doc) => [contactFor(store, doc), clientOf(store, doc)].map((one) => (one && store.value(one, 'name')) || '').find(Boolean) || ''
/** The last day to pay: the one written down, else so many days after the day on it, as agreed with the client or as usual. */
export function dueOf(store, doc, today) {
  const client = clientOf(store, doc)
  const theirs = client ? store.value(client, 'payDays') : null
  return store.value(doc, 'due') || addDays(store.value(doc, 'day') || today, theirs ?? ws(store, 'payDays') ?? PAY_DAYS)
}
/** The day a quote is valid until: the one written down, else so many days after the day on it. */
export const validUntil = (store, doc, today) => store.value(doc, 'until') || addDays(store.value(doc, 'day') || today, ws(store, 'quoteDays') ?? QUOTE_DAYS)

/** An item with what it comes to: { id, text, detail, minutes, quantity, unit, price, optional, sum } \u2014 sum is null without a price. */
export function itemOf(store, line, hourly) {
  const v = (field) => store.value(line, field)
  const [price, quantity, minutes] = [v('price'), v('quantity'), v('minutes')]
  const sum = price === null ? null : hourly ? (minutes === null ? null : timesHours(price, minutes)) : timesQuantity(price, quantity)
  return { id: line.id, text: v('text') || '', detail: v('detail') || '', minutes, quantity, unit: v('unit'), price, optional: v('optional') === true, ...(v('untaxed') === true ? { untaxed: true } : {}), sum }
}
export const numbered = (kind) => kind === 'invoice' || kind === 'credit'
/** Whether a line is counted by the hour: all of a quote that is, and on an invoice each line that has a length. */
export const byHour = (store, doc, line) => (numbered(store.value(doc, 'kind')) ? store.value(line, 'minutes') !== null : store.value(doc, 'kind') === 'quote' && store.value(doc, 'billing') === 'hourly')
/** The entries of time a line bills: [[id, seconds]]. A file may hold anything. */
export const timesOf = (times) => (times && typeof times === 'object' && !Array.isArray(times) ? Object.entries(times).filter(([, seconds]) => Number.isFinite(seconds) && seconds >= 0) : [])

/** What the items come to: { net, tax, total, minutes, optional }. An optional one is not in the sum, and one without tax not in what is taxed. */
export function totalsOf(items, taxRate) {
  const add = (list, field) => list.reduce((sum, one) => sum + (one[field] || 0), 0)
  const [firm, extra] = [items.filter((one) => !one.optional), items.filter((one) => one.optional)]
  const net = add(firm, 'sum')
  const tax = taxRate ? taxOf(taxedOf(items), taxRate) : 0
  return { net, tax, total: net + tax, minutes: add(firm, 'minutes'), optional: add(extra, 'sum') }
}

const taxedOf = (items) => items.reduce((sum, one) => sum + (one.optional || one.untaxed ? 0 : one.sum || 0), 0)

/** What an item of an invoice bills, for the copy: what is billed is read from there (bill-read.js). */
function billsOf(store, line) {
  const bills = store.value(line, 'bills')
  const times = bills === 'time' ? timesOf(store.value(line, 'times')) : []
  const cameFrom = store.value(line, 'takes') || store.value(line, 'from')
  const expense = bills === 'expense' ? store.value(line, 'expense') : null
  return { project: store.value(line, 'project'), bills, ...(times.length ? { times: Object.fromEntries(times), ...(store.value(line, 'included') !== null ? { included: store.value(line, 'included') } : {}) } : {}), ...(expense ? { expense } : {}), ...(cameFrom ? { from: cameFrom } : {}) }
}

/** The blocks of a paper without those that say nothing: an empty text, and a heading with nothing below it. */
function filled(blocks) {
  const said = blocks.filter((block) => block.kind === 'heading' || (block.text || '').trim() || (block.detail || '').trim())
  return said.filter((block, i) => block.kind !== 'heading' || ((block.text || '').trim() && said[i + 1] && said[i + 1].kind !== 'heading'))
}

/**
 * The copy of a paper as it is now. `today`: the day it is given out, when it says no other. `number`: which version it
 * would be; null for a draft, which says so. For an invoice or a credit note also `serial`, the number on it, and `paid`:
 * the cents that came in for it already, because it replaces one that was paid in part.
 * → { size, currency, billing, day, until, taxRate, items, totals, to: { name, contact, email }, paper }, and for those two
 *   { serial, due, client, paid, replaces, corrects: { version, serial }, howToPay }. Their items say as well what they bill
 */
export function copyOf(store, doc, { today, number = null, serial = null, paid = 0 }) {
  const kind = store.value(doc, 'kind')
  const quote = kind === 'quote'
  const bill = numbered(kind)
  const hourly = quote && store.value(doc, 'billing') === 'hourly'
  const currency = ws(store, 'currency') || 'USD'
  const project = rec(store, store.value(doc, 'project'), 'project')
  const client = clientOf(store, doc)
  const contact = contactFor(store, doc)
  const value = (one, field) => (one ? store.value(one, field) || '' : '')
  const taxRate = quote || bill ? store.value(doc, 'taxRate') : null
  const day = store.value(doc, 'day') || today
  const until = quote ? validUntil(store, doc, today) : null
  const due = kind === 'invoice' ? dueOf(store, doc, today) : null
  const wrong = kind === 'credit' ? rec(store, store.value(doc, 'corrects'), 'version') : null

  const was = wrong && !client ? store.value(wrong, 'copy') : null // the client is deleted: it goes to whom the invoice went to

  const parts = store.children(doc.id, 'line')
  const items = parts.filter((line) => store.value(line, 'role') === 'item').map((line) => (bill ? { ...itemOf(store, line, byHour(store, doc, line)), ...billsOf(store, line) } : itemOf(store, line, hourly))).filter((one) => one.text.trim() || one.detail.trim() || one.sum !== null)
  const known = new Map(items.map((one) => [one.id, one]))
  const priced = (quote || bill) && items.some((one) => one.price !== null)
  const totals = totalsOf(items, taxRate)

  const cash = (cents) => paperMoney(cents, currency)
  const many = items.some((one) => (bill && one.minutes !== null) || (one.quantity !== null && (one.quantity !== 100 || one.unit)))
  const timed = hourly || (bill && items.length > 0 && items.every((one) => one.minutes !== null))
  const columns = !priced ? [] : timed ? ['Hours', 'Rate', 'Amount'] : many ? ['Quantity', 'Price', 'Amount'] : ['Amount']
  const cells = (one) => {
    const sum = one.sum === null ? '' : cash(one.sum)
    if (!priced) return []
    if (timed) return [one.minutes === null ? '' : paperHours(one.minutes), one.price === null ? '' : cash(one.price), sum]
    return many ? [bill && one.minutes !== null ? paperHours(one.minutes) : one.price === null ? '' : quantityWords(one.quantity, one.unit), one.price === null ? '' : cash(one.price), sum] : [sum]
  }
  const blocks = filled(parts.map((line) => {
    const role = store.value(line, 'role')
    if (role !== 'item') return { kind: role, text: value(line, 'text') }
    const one = known.get(line.id)
    return one ? { kind: 'item', text: (one.text || 'Item') + (one.optional ? ' (optional)' : ''), detail: one.detail, cells: cells(one) } : { kind: 'text', text: '' }
  }))
  if (priced) {
    const rows = [
      taxRate ? { label: 'Subtotal', value: cash(totals.net) } : null,
      taxRate ? { label: (ws(store, 'taxName') || 'Tax') + ' ' + rateWords(taxRate) + (taxedOf(items) === totals.net ? '' : ' of ' + cash(taxedOf(items))), value: cash(totals.tax) } : null,
      { label: hourly ? 'Estimated total' : kind === 'credit' ? 'Total credited' : 'Total', value: cash(totals.total), strong: true },
      paid > 0 ? { label: 'Already paid', value: cash(-paid) } : null,
      paid > 0 ? { label: 'To pay', value: cash(totals.total - paid), strong: true } : null,
      totals.optional > 0 ? { label: 'Optional, not included', value: cash(totals.optional) } : null,
    ]
    const last = blocks.map((block) => block.kind).lastIndexOf('item')
    blocks.splice(last + 1, 0, { kind: 'totals', rows: rows.filter(Boolean) })
  }
  if (quote) blocks.push({ kind: 'sign', labels: ['Accepted by', 'Date'] })
  const howToPay = kind === 'invoice' ? (ws(store, 'howToPay') || '').trim() : ''
  if (howToPay) blocks.push({ kind: 'heading', text: 'How to pay' }, { kind: 'text', text: howToPay })

  const name = businessName(store)
  const title = titleOfPaper(store, doc)
  const reach = [ws(store, 'email'), ws(store, 'phone')].filter(Boolean).join(' \u00b7 ')
  return {
    ...(bill ? { serial, due, client: client ? client.id : was ? was.client : null, paid, replaces: kind === 'invoice' ? store.value(doc, 'replaces') || store.value(doc, 'from') : null, corrects: wrong && { version: wrong.id, serial: store.value(wrong, 'serial') }, howToPay } : {}),
    size: ws(store, 'paperSize') || 'letter', currency, billing: hourly ? 'hourly' : 'fixed', day, until, taxRate, items, totals,
    to: was ? was.to : { name: value(client, 'name'), contact: value(contact, 'name'), email: value(contact, 'email') || value(client, 'email') },
    paper: {
      title: KIND[kind],
      mark: number === null ? 'Draft' : !bill && number > 1 ? 'Version ' + number : null,
      from: { name, lines: [...lines(ws(store, 'address')), reach, ws(store, 'website'), ws(store, 'taxNumber')].filter(Boolean) },
      to: was ? { ...was.paper.to, label: 'For' } : { label: kind === 'invoice' ? 'Bill to' : 'For', name: value(client, 'name') || value(contact, 'name'), lines: [value(client, 'name') && value(contact, 'name') !== value(client, 'name') ? value(contact, 'name') : '', ...lines(value(client, 'address'))].filter(Boolean) },
      facts: [serial && ['Number', serial], ['Date', paperDay(day)], quote && ['Valid until', paperDay(until)], due && ['Due', paperDay(due)], wrong && ['For invoice', store.value(wrong, 'serial') || '']].filter(Boolean),
      subject: title,
      columns, blocks,
      foot: [name, KIND[kind] + (serial ? ' ' + serial : ''), title].filter(Boolean).join(' \u00b7 '),
    },
  }
}
/** What a paper says, apart from its day and who writes to whom: two copies that agree in this are the same offer. */
export const saysOf = (copy) => JSON.stringify([copy.paper.subject, copy.billing, copy.taxRate, copy.paper.blocks])
