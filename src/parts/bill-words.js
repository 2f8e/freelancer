// How a share of a price is typed, and what a reminder says. Pure.
import { paperDay, paperMoney } from './paper-words.js'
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

/** What somebody can write to a client whose invoice is late. */
export function reminderText({ contact, serial, day, due, total, open, currency, from }) {
  const cash = (cents) => paperMoney(cents, currency)
  return [
    'Hi' + (contact ? ' ' + contact.split(' ')[0] : '') + ',',
    '',
    'a short reminder: invoice ' + serial + ' of ' + paperDay(day) + ' was due on ' + paperDay(due) + '. ' + (open < total ? cash(open) + ' of ' + cash(total) + ' is still open.' : 'It comes to ' + cash(total) + '.'),
    '',
    'If you have paid it in the meantime, thank you, and please ignore this.',
    '',
    'Kind regards',
    from,
  ].join('\n').trimEnd()
}
