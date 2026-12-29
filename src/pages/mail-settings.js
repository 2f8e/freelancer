// The words of emails, in Settings, Business.
import { MAIL_NAMES, MAIL_TEXTS } from '../parts/mail-words.js'
import { h } from '../shell/dom.js'
import { recordField } from '../shell/pieces.js'

/** → { el, paint() } */
export function mailFields(ctx) {
  const field = (name, label) => recordField(ctx, { id: () => 'ws', field: name, label, what: 'words of emails', long: true, test: 'set-biz-' + name, value: (ws) => ctx.store.value(ws, name) || MAIL_TEXTS[name] })
  const all = [field('mailQuote', 'With a quote'), field('mailInvoice', 'With an invoice'), field('mailReminder', 'As a reminder'), field('mailSpec', 'With a spec'), field('mailCredit', 'With a credit note')]
  const el = h('section', { class: 'pf-stack', test: 'set-biz-mails' }, h('h2', { class: 'fl-set-head' }, 'What your emails say'), h('p', { class: 'fl-dim' }, 'You see and change every email before it is sent. What stands in brackets is filled in: ' + MAIL_NAMES.map((name) => '[' + name + ']').join(', ') + '. Empty a field to have the usual words back. [pay] is the line with the link to pay online, when an invoice has one.'), all.map((one) => one.el))
  return { el, paint: () => all.forEach((one) => one.paint()) }
}
