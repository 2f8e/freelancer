// What an email says. The words are the person's own when they wrote some in Settings, Business; what stands in brackets
// is filled in. Pure.
import { KIND } from './paper-copy.js'
import { paperDay, paperMoney } from './paper-words.js'

const END = '\n\nKind regards\n[business]'
/** The usual words, by the field of the workspace that takes their place. */
export const MAIL_TEXTS = Object.freeze({
  mailSpec: 'Hi [name],\n\nattached is what I wrote down about \u201c[title]\u201d. Please have a look whether it says what you have in mind.' + END,
  mailQuote: 'Hi [name],\n\nattached is the quote for \u201c[title]\u201d. It comes to [amount] and is valid until [until].\n\nIf it suits you, just answer this email.' + END,
  mailInvoice: 'Hi [name],\n\nattached is invoice [number] for \u201c[title]\u201d. It comes to [amount] and is due on [due].\n\n[pay]' + END,
  mailCredit: 'Hi [name],\n\nattached is credit note [number]. It takes [amount] off invoice [invoice].' + END,
  mailReminder: 'Hi [name],\n\na short reminder: invoice [number] of [day] was due on [due]. [open] is still open.\n\n[pay]\n\nIf you have paid it in the meantime, thank you, and please ignore this.' + END,
})
/** Which of them goes with a paper of this kind. */
export const mailField = (kind) => 'mail' + kind.slice(0, 1).toUpperCase() + kind.slice(1)

/** What can stand in brackets, and what it is for this copy of a paper. `open`: the cents still open, for a reminder.
 * `pay`: whether it can be paid online; the address takes the place of [link] when it leaves (pay.js) */
export function mailValues(copy, { business, open = null, pay = false }) {
  const cash = (cents) => paperMoney(cents, copy.currency)
  const total = copy.totals ? copy.totals.total - (copy.paid || 0) : 0
  return {
    name: (copy.to.contact || '').split(' ')[0] || copy.to.name || '', title: copy.paper.subject || '', number: copy.serial || '', amount: cash(total), open: cash(open === null ? total : open),
    day: copy.day ? paperDay(copy.day) : '', due: copy.due ? paperDay(copy.due) : '', until: copy.until ? paperDay(copy.until) : '', invoice: (copy.corrects && copy.corrects.serial) || '', business, pay: pay ? 'You can pay online: [link]' : '',
  }
}
export const MAIL_NAMES = Object.freeze(['name', 'title', 'number', 'amount', 'open', 'day', 'due', 'until', 'invoice', 'business', 'pay'])
/** A text with what is in brackets filled in. What nobody knows is left out, and with it the blank before it; a word in brackets that means nothing stays. */
export const fillIn = (text, values) => text.replace(/( ?)\[([a-z]+)\]/g, (all, blank, name) => (!Object.prototype.hasOwnProperty.call(values, name) ? all : values[name] ? blank + values[name] : '')).trim()

/** → { subject, text }. `own`: the words from the workspace, or null. `kind`: that of the paper, or 'reminder' */
export function mailFor(kind, own, values) {
  const what = kind === 'reminder' ? 'Reminder: invoice ' + values.number : [KIND[kind] + (values.number ? ' ' + values.number : ''), values.title].filter(Boolean).join(': ')
  const text = own || MAIL_TEXTS[mailField(kind)]
  // Without a link its line goes, and the empty one before it. Own words from before there were links get it at their end
  const full = !values.pay ? text.replace(/\s*\[pay\]/g, '') : text.includes('[pay]') ? text : text + '\n\n[pay]'
  return { subject: what.trim(), text: fillIn(full, values) }
}
