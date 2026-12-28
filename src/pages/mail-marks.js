// How an email stands, in a word: for the lists of papers and invoices, and wherever else a paper is shown.
import { mailOf } from '../parts/mail-read.js'
import { dayOf } from '../parts/time-count.js'
import { beenWords } from '../parts/time-days.js'
import { todayOf } from './time-common.js'

const TONES = { waiting: ['Waiting', 'warn'], going: ['Sending\u2026', 'info'], sent: ['Sent', 'good'], failed: ['Not sent', 'bad'], unsure: ['Possibly sent', 'warn'], cancelled: ['Cancelled', 'plain'] }
export const mailMark = (ctx, rec) => {
  const [word, tone] = TONES[ctx.hooks.mail.stateOf(rec)]
  return { word, tone }
}
/** The state of a paper whose email is not through, for lists and for its page, or null. */
export function unsentMark(ctx, version) {
  const rec = version && mailOf(ctx.store, version.id)
  if (!rec) return null
  const state = ctx.hooks.mail.stateOf(rec)
  return state === 'sent' ? null : state === 'cancelled' ? { word: 'Not sent', tone: 'warn' } : mailMark(ctx, rec)
}
/** "sent to anna@smith.example today", or ''. */
export function sentWords(ctx, version) {
  const rec = version && mailOf(ctx.store, version.id)
  return rec && ctx.hooks.mail.stateOf(rec) === 'sent' ? 'sent to ' + ctx.store.value(rec, 'to') + ' ' + beenWords(dayOf(Date.parse(ctx.store.value(rec, 'doneAt') || ctx.store.value(rec, 'at'))), todayOf(ctx)) : ''
}
