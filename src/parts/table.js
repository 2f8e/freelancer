// Reading a table that another program saved as CSV: its bytes, its cells, and what a cell can be. Pure, and it knows nothing
// of clients or money of ours (table-in.js does). Every program writes such files a little differently, so what can be seen
// from the whole table is not asked: which sign parts the cells, whether 3/4 is in March or in April.
const two = (n) => String(n).padStart(2, '0')
const refuse = (words) => new Error(words)

/** The text of a file: UTF-8, UTF-16 with its mark, or what Excel on Windows writes. */
export function textOfBytes(bytes) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3) throw refuse('it is an Excel workbook. Open it there and save it as CSV')
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw refuse('it is an old Excel workbook. Open it there and save it as CSV')
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44) throw refuse('it is a PDF. Look for \u201cExport\u201d or \u201cCSV\u201d where you got it')
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** The cells of a text, for one sign between them. A cell in quotes can hold that sign, line ends, and quotes written twice. */
export function cellsOf(text, sign) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (text[i + 1] === '"') cell += text[++i]
      else quoted = false
    } else if (ch === '"' && cell.trim() === '') [quoted, cell] = [true, '']
    else if (ch === sign) row = [...row, cell], (cell = '')
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      rows.push([...row, cell])
      ;[row, cell] = [[], '']
    } else cell += ch
  }
  if (cell !== '' || row.length) rows.push([...row, cell])
  return rows.map((cells) => cells.map((one) => one.trim().replace(/^'(?=[=+\-@])/, ''))).filter((cells) => cells.some(Boolean)) // the ' is what keeps a spreadsheet from computing it
}
const isDay = (cell) => readDays([cell]).days[0] !== null
const looksLikeData = (cell) => /@.+\./.test(cell) || isDay(cell) || (/\d/.test(cell) && readCents(cell) !== null)

/** What a bank saves for Quicken or Money (OFX, QFX): each movement once, with an id of its own, and what was spent below zero. */
function readOfx(text) {
  const rows = text.split(/<STMTTRN>/i).slice(1).map((part) => {
    const at = (name) => ((new RegExp('<' + name + '>([^<\\r\\n]*)', 'i').exec(part) || [])[1] || '').trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    return [at('DTPOSTED').slice(0, 8), at('TRNAMT'), at('NAME') || at('MEMO'), at('NAME') ? at('MEMO') : '', at('CHECKNUM'), at('FITID')]
  })
  return { head: ['Date', 'Amount', 'Description', 'Memo', 'Check', 'FITID'], rows, signed: true }
}

/**
 * A table: { head: names of the columns, rows: [[cell]] }. What stands above its headings, as banks write it, is left out.
 * Without headings the columns are called "Column 1" and so on. signed: it is known that what was spent stands below zero.
 */
export function readTable(text) {
  const clean = text.replace(/^\ufeff/, '').replace(/^sep=(.)\r?\n/i, '')
  if (/^\s*BEGIN:VCARD/i.test(clean)) throw refuse('it is a file of address cards. Export the contacts as CSV instead')
  if (/<STMTTRN>/i.test(clean)) return readOfx(clean)
  if (/^\s*</.test(clean)) throw refuse('it is not a table')
  const start = clean.slice(0, 20000)
  const widths = (sign) => cellsOf(start, sign).slice(0, 40).map((cells) => cells.length)
  const usual = (list) => { // how many rows are as wide as most of them, and how wide that is
    const n = new Map()
    for (const width of list) if (width > 1) n.set(width, (n.get(width) || 0) + 1)
    return Array.from(n).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] || [1, 0]
  }
  const [sign] = [',', ';', '\t', '|'].map((one) => [one, ...usual(widths(one))]).sort((a, b) => b[2] - a[2] || b[1] - a[1])[0]
  const all = cellsOf(clean, sign)
  if (all.length === 0) throw refuse('there is nothing in it')
  const wide = Math.max(1, usual(all.slice(0, 200).map((cells) => cells.length))[0])
  const full = (cells) => cells.filter(Boolean).length
  const dated = all.findIndex((cells) => cells.some(isDay))
  const above = dated > 0 && full(all[dated - 1]) > 1 && !all[dated - 1].some(looksLikeData) ? dated - 1 : -1 // a bank writes sums above its headings: those are the row before the first day
  const from = above >= 0 ? above : Math.max(0, all.findIndex((cells) => full(cells) >= Math.max(1, Math.ceil(wide / 2))))
  const first = all[from]
  const named = !first.some(looksLikeData)
  const rows = all.slice(named ? from + 1 : from)
  const width = rows.reduce((most, cells) => Math.max(most, cells.length), first.length)
  const seen = new Map()
  const head = Array.from({ length: width }, (_, i) => {
    const name = (named && first[i]) || 'Column ' + (i + 1)
    seen.set(name, (seen.get(name) || 0) + 1)
    return seen.get(name) > 1 ? name + ' (' + seen.get(name) + ')' : name
  })
  return { head, rows: rows.map((cells) => Array.from({ length: width }, (_, i) => cells[i] || '')) }
}

// ---- days ----

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
function dayFrom(y, m, d) {
  const year = y < 100 ? 2000 + y : y
  const at = new Date(Date.UTC(year, m - 1, d))
  return year >= 1970 && year < 2200 && at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? year + '-' + two(m) + '-' + two(d) : null
}
/**
 * The days in the cells of a column: { days: ['2027-01-15' or null], unsure }. `order`: 'mdy' or 'dmy' for 3/4/2027, else
 * it is seen from the others. unsure: it could be either, and was read with the month first.
 */
export function readDays(cells, order = null) {
  const numbers = cells.map((cell) => /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})(?:[ T,].*)?$/.exec(cell.trim()))
  const [a, b] = [numbers.some((m) => m && Number(m[1]) > 12), numbers.some((m) => m && Number(m[2]) > 12)]
  const dots = cells.some((cell) => /^\d{1,2}\.\d{1,2}\.\d{2,4}/.test(cell.trim()))
  const way = order || (a && !b ? 'dmy' : b && !a ? 'mdy' : dots ? 'dmy' : 'mdy')
  const unsure = !order && !dots && a === b && numbers.some((m) => m && m[1] !== m[2])
  const days = cells.map((cell, i) => {
    const text = cell.trim()
    const m = numbers[i]
    if (m) return way === 'dmy' ? dayFrom(Number(m[3]), Number(m[2]), Number(m[1])) : dayFrom(Number(m[3]), Number(m[1]), Number(m[2]))
    const iso = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})(?:[ T].*)?$/.exec(text)
    if (iso) return dayFrom(Number(iso[1]), Number(iso[2]), Number(iso[3]))
    const words = /^(?:[a-z]{3,9}\.?,?\s+)?([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i.exec(text) || null
    const other = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3,9})\.?,?[\s-]+(\d{4}|\d{2})$/i.exec(text)
    const month = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1
    if (words && month(words[1])) return dayFrom(Number(words[3]), month(words[1]), Number(words[2]))
    if (other && month(other[2])) return dayFrom(Number(other[3]), month(other[2]), Number(other[1]))
    return null
  })
  return { days, unsure }
}

// ---- amounts ----

/** The cents of a cell: "$1,234.50", "1.234,50 €", "(45.00)", "45.00-", "1234.5". null: it is no amount. */
export function readCents(cell) {
  let text = cell.trim().replace(/\u2212/g, '-').replace(/[\s\u00a0']/g, '')
  if (!/\d/.test(text) || text.replace(/(CR|DR)$/i, '').replace(/[^\p{L}]/gu, '').length > 3) return null // beside its digits an amount has the code of its currency at most
  const minus = /^\(.*\)$/.test(text) || /^[^\d.,]*-/.test(text) || /-$/.test(text) || /DR$/i.test(text)
  text = text.replace(/^[^\d.,]+|[^\d.,]+$/g, '')
  if (!/^[\d.,]+$/.test(text)) return null
  const last = Math.max(text.lastIndexOf('.'), text.lastIndexOf(','))
  let [whole, part] = [text, '']
  if (last >= 0) {
    const [sign, after] = [text[last], text.length - last - 1]
    const both = text.includes('.') && text.includes(',')
    // Of two signs the last parts the cents. Of one, it does unless it stands more than once or three digits follow it
    if (both ? true : text.indexOf(sign) === last && after !== 3) [whole, part] = [text.slice(0, last), text.slice(last + 1)]
  }
  if (part.length > 4 || !/^\d*$/.test(part)) return null
  const groups = whole.split(/[.,]/)
  if (groups.length > 1 && !(groups[0].length > 0 && groups[0].length <= 3 && groups.slice(1).every((one) => one.length === 3))) return null
  const cents = Math.round(Number(groups.join('') + '.' + (part || '0')) * 100)
  return Number.isSafeInteger(cents) ? (minus ? -cents : cents) : null
}

/** A short mark of some words, the same on every computer: for telling whether a line was brought in before. It keeps nothing secret. */
export function markOf(words) {
  let [a, b] = [0xdeadbeef, 0x41c6ce57]
  for (const ch of words) {
    const n = ch.codePointAt(0)
    a = Math.imul(a ^ n, 2654435761)
    b = Math.imul(b ^ n, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}
