// What is used again on papers: items and texts, and templates (docs/app/DESIGN.md, section 6). Pure. What is put on a paper
// is a copy, so nothing here knows which papers have it.
import { linesOf } from './paper-read.js'

const byName = (field) => (store) => (a, b) => String(store.value(a, field) || '').localeCompare(String(store.value(b, field) || ''), 'en', { sensitivity: 'base', numeric: true }) || (a.id < b.id ? -1 : 1)
/** Those of a kind ('item', 'text'), or all, by their names. */
export const savedOf = (store, kind = null) => store.list('saved').filter((rec) => !kind || store.value(rec, 'kind') === kind).sort(byName('text')(store))
export const templatesOf = (store, kind = null) => store.list('template').filter((rec) => !kind || store.value(rec, 'kind') === kind).sort(byName('name')(store))

const same = (text) => String(text || '').trim().replace(/\s+/g, ' ').toLowerCase()
export const sameName = (a, b) => same(a) !== '' && same(a) === same(b)
/** The one of a kind with that name, or null. */
export const savedNamed = (store, kind, name) => savedOf(store, kind).find((rec) => sameName(store.value(rec, 'text'), name)) || null
export const templateNamed = (store, kind, name) => templatesOf(store, kind).find((rec) => sameName(store.value(rec, 'name'), name)) || null

const words = (one) => (typeof one === 'string' && one.trim() !== '' ? one : null)
const whole = (one) => (Number.isSafeInteger(one) ? one : null)
/** The blocks of a template. A file may hold anything: what is not a block is left out. */
export function linesOfTemplate(store, rec) {
  const all = store.value(rec, 'lines')
  return (Array.isArray(all) ? all : []).filter((one) => one && ['item', 'text', 'heading'].includes(one.role)).map((one) => (one.role !== 'item'
    ? { role: one.role, text: words(one.text) }
    : { role: 'item', text: words(one.text), detail: words(one.detail), quantity: whole(one.quantity), unit: words(one.unit), price: whole(one.price), minutes: whole(one.minutes), optional: one.optional === true, untaxed: one.untaxed === true }))
}

/**
 * What an item costs on a paper that has fixed prices, or is counted by the hour (`byHour`). `one`: { price, hourly,
 * minutes }. A price is never taken for a rate. `rate`: that of the project, or null. → cents or null
 */
export function priceOn({ price, hourly, minutes }, byHour, rate = null) {
  if (price === null) return byHour ? rate : null
  if (byHour) return hourly ? price : rate !== null ? rate : minutes ? Math.round((price * 60) / minutes) : null
  return !hourly ? price : minutes ? Math.round((price * minutes) / 60) : null
}
export const pricedOf = (store, rec) => ({ price: store.value(rec, 'price'), hourly: store.value(rec, 'hourly') === true, minutes: store.value(rec, 'minutes') })

/** The heading a text of a paper stands below, or ''. */
export function headingOver(store, line) {
  let above = ''
  for (const one of linesOf(store, line.document)) {
    if (one.id === line.id) return above
    if (store.value(one, 'role') === 'heading') above = store.value(one, 'text') || ''
  }
  return ''
}
