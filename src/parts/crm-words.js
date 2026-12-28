// Days, amounts and stretches of time as the pages show them, and as people type them. Pure: the day of today is handed
// in. What can be shown can be read back, so a field that is left as it was does not change.
import { money, readMoney } from './time-words.js'

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const two = (n) => String(n).padStart(2, '0')
const cap = (word) => word[0].toUpperCase() + word.slice(1, 3)
const parse = (day) => day.split('-').map(Number)
const dayFrom = (y, m, d) => {
  const at = new Date(Date.UTC(y, m, d))
  return at.getUTCFullYear() + '-' + two(at.getUTCMonth() + 1) + '-' + two(at.getUTCDate())
}
const real = (y, m, d) => dayFrom(y, m, d) === y + '-' + two(m + 1) + '-' + two(d)

/** The day `n` days after `day`. */
export function addDays(day, n) {
  const [y, m, d] = parse(day)
  return dayFrom(y, m - 1, d + n)
}
/** How many days `day` lies after `from`; below zero when before. */
export function daysBetween(from, day) {
  const [a, b] = [parse(from), parse(day)]
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000)
}

/** A day with its weekday: "Fri, Jan 8". The year stands with it unless it is a day of this year that is still to come. */
export function dayWords(day, today) {
  const [y, m, d] = parse(day)
  const week = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return cap(DAYS[week]) + ', ' + cap(MONTHS[m - 1]) + ' ' + d + (day >= today && day.slice(0, 4) === today.slice(0, 4) ? '' : ', ' + y)
}
/** A day that is over: the year only when it was another one. It is shown and never read back. */
export const pastWords = (day, today) => dayWords(day, day.slice(0, 4) + '-01-01').concat(day.slice(0, 4) === today.slice(0, 4) ? '' : ', ' + day.slice(0, 4))
/** The same in the words of today: "today", "tomorrow", "yesterday", "3 days late", else the day. */
export function dueWords(day, today) {
  const n = daysBetween(today, day)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n < 0) return n === -1 ? '1 day late' : -n + ' days late'
  return dayWords(day, today)
}
/** How long ago a day was: "today", "yesterday", "12 days ago". */
export function agoWords(day, today) {
  const n = daysBetween(day, today)
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'
}

/** A day that is to come: today, tomorrow, fri, in 3 days, +2w, jan 8, 8 jan 2028, 2027-01-08 → { value } or { problem }. */
export function readDue(text, today) {
  const word = String(text).trim().toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ')
  const problem = { problem: 'Not a day. Try \u201ctomorrow\u201d, \u201cfri\u201d, \u201cjan 8\u201d or \u201c2027-01-08\u201d.' }
  const [y] = parse(today)
  if (word === 'today') return { value: today }
  if (word === 'tomorrow') return { value: addDays(today, 1) }
  if (word === 'next week') return { value: addDays(today, 7) }
  let m = /^(?:in |\+) ?(\d{1,3}) ?(d|days?|w|weeks?)$/.exec(word)
  if (m) return { value: addDays(today, Number(m[1]) * (m[2][0] === 'w' ? 7 : 1)) }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(word)
  if (m) return real(+m[1], +m[2] - 1, +m[3]) ? { value: dayFrom(+m[1], +m[2] - 1, +m[3]) } : problem
  const named = (list, part) => (part.length < 3 ? -1 : list.findIndex((one) => one.startsWith(part)))
  const week = named(DAYS, word)
  if (week >= 0) {
    const [a, b, c] = parse(today)
    const ahead = (week - new Date(Date.UTC(a, b - 1, c)).getUTCDay() + 7) % 7
    return { value: addDays(today, ahead || 7) } // "friday", said on a Friday, is the next one
  }
  const parts = word.split(' ')
  if (parts.length > 2 && named(DAYS, parts[0]) >= 0) parts.shift()
  const month = parts.findIndex((part) => named(MONTHS, part) >= 0)
  const numbers = parts.filter((part, i) => i !== month)
  if (month < 0 || month > 1 || numbers.length < 1 || numbers.length > 2 || !numbers.every((part) => /^\d{1,4}$/.test(part)) || numbers[0].length > 2 || (numbers[1] && numbers[1].length !== 4)) return problem
  const [mm, dd] = [named(MONTHS, parts[month]), Number(numbers[0])]
  if (numbers[1]) return real(+numbers[1], mm, dd) ? { value: dayFrom(+numbers[1], mm, dd) } : problem
  for (const year of [y, y + 1]) if (real(year, mm, dd) && dayFrom(year, mm, dd) >= today) return { value: dayFrom(year, mm, dd) }
  return problem
}

/** An amount in short: "$4,800", "$90.50". */
export const amount = (cents, currency) => money(cents, currency).replace(/\.00$/, '')
/** An amount as it is typed, with or without the sign of the currency → { value: cents } or { problem }. */
export function readAmount(text) {
  const got = readMoney(String(text).trim().replace(/^(?:CA\$|A\$|[A-Za-z]{3} )\s*/, ''))
  return got.ok ? { value: got.cents } : { problem: 'Not an amount. Try \u201c90\u201d or \u201c1,250.50\u201d.' }
}
/** An email address, only as far as it can be told from looking → { value } or { problem }. */
export function readEmail(text) {
  const word = String(text).trim()
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(word) ? { value: word } : { problem: 'Not an email address. It looks like anna@smith.example.' }
}
/** A whole number of days → { value } or { problem }. */
export function readDays(text) {
  const m = /^(\d{1,3})(?: ?days?)?$/.exec(String(text).trim().toLowerCase())
  return m ? { value: Number(m[1]) } : { problem: 'Not a number of days. Try \u201c14\u201d.' }
}
