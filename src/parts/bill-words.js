// How a share of a price is typed, and what an invoice says of the hours of a retainer. Pure.
import { paperHours } from './paper-words.js'
import { readAmount } from './time-words.js'

/** A share of a price: "50%", "half", "1/3", or an amount → { value: cents } or { problem }. Never more than is left of it. */
export function readShare(text, whole, left) {
  const word = String(text).trim().toLowerCase()
  const percent = /^(\d{1,3})(?:[.,](\d{1,2}))?\s*%$/.exec(word)
  const broken = /^([1-9])\s*\/\s*([1-9])$/.exec(word)
  const got = word === 'half' ? { value: Math.round(whole / 2) } : percent ? { value: Math.round((whole * Number(percent[1] + '.' + (percent[2] || '0'))) / 100) } : broken ? { value: Math.round((whole * Number(broken[1])) / Number(broken[2])) } : readAmount(text)
  if (got.problem) return { problem: 'Not an amount. Try \u201c50%\u201d or \u201c1,200\u201d.' }
  if (got.value <= 0) return { problem: 'That is nothing.' }
  return got.value > left ? { problem: 'Only ' + (left / 100).toFixed(2) + ' of it is left to bill.' } : { value: got.value }
}

/** The hours of a retainer on its invoice, in minutes: "18 h, all included", "23:30 h, of which 20 h are included". */
export const hoursDetail = (minutes, included) => paperHours(minutes) + (minutes <= included ? ', all included' : included > 0 ? ', of which ' + paperHours(included) + ' are included' : '')
