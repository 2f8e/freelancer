// What stands on papers in numbers, and how people type it. Pure. Amounts and lengths are those of Time (time-words.js).
import { hours, money } from './time-words.js'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** A day as it stands on a paper, always with its year: "Jan 8, 2027". */
export function paperDay(day) {
  const [y, m, d] = day.split('-').map(Number)
  return MONTHS[m - 1] + ' ' + d + ', ' + y
}
/** An amount on a paper has its cents, so that a column of them reads well. A minus is a real one. */
export const paperMoney = (cents, currency) => money(cents, currency).replace(/^-/, '\u2013')
/** Minutes as hours on a paper: "12 h", "1:30 h". */
export const paperHours = (minutes) => hours(minutes * 60).replace(/:00$/, '') + ' h'

/** A tax rate: 5.5, 8.875 %, → { value: thousandths of a percent } or { problem }. Nothing or 0 is no tax. */
export function readRate(text) {
  const m = /^(\d{1,2})(?:[.,](\d{1,3}))?\s*%?$/.exec(String(text).trim())
  if (!m) return { problem: 'Not a rate. Try \u201c8.25\u201d.' }
  const value = Number(m[1]) * 1000 + Number((m[2] || '0').padEnd(3, '0'))
  return { value: value || null }
}
export const rateWords = (rate) => String(rate / 1000) + '%'

/** A quantity, with or without what is counted: 3, 2.5, 3 pages \u2192 { value: { quantity, unit } } or { problem }. */
export function readQuantity(text) {
  const m = /^(\d{1,6})(?:[.,](\d{1,2}))?(?:\s+(\S.*)|\s*([^\s\d.,].*))?$/.exec(String(text).trim())
  if (!m) return { problem: 'Not a quantity. Try \u201c3\u201d or \u201c3 pages\u201d.' }
  return { value: { quantity: Number(m[1]) * 100 + Number((m[2] || '0').padEnd(2, '0')), unit: (m[3] || m[4] || '').trim() || null } }
}
export const quantityWords = (quantity, unit) => String((quantity === null ? 100 : quantity) / 100) + (unit ? ' ' + unit : '')

/** Cents of a price for a quantity in hundredths, or for minutes at a price for an hour. Rounded once, per line. */
export const timesQuantity = (price, quantity) => Math.round((price * (quantity === null ? 100 : quantity)) / 100)
export const timesHours = (price, minutes) => Math.round((price * minutes) / 60)
export const taxOf = (cents, rate) => Math.round((cents * rate) / 100000)
