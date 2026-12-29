// Emails, read from what is stored and from what this browser noted (docs/app/DESIGN.md, section 7). Pure.
//
// Whether an email went out is only known when the service said so. Between "it was begun" and "it was answered" lies a
// moment in which a page can be closed or a connection can break. That moment is written down before it begins, twice: in the record
// (`tried`), for the other devices, and in this browser (`note`, mail-out.js), which nothing in the file can take back: not a
// draft that was discarded, an older state, or a copy of the file that was open in another tab. What was begun and not
// answered is never begun again by itself.
import { readEmail } from './crm-words.js'

/** How long an answer can take: until then what was begun is on its way, and after it nobody knows. */
export const GOING_MS = 60000
/** What waited longer than this wants somebody to say so: by now it may have been sent in another way. */
export const OLD_MS = 3 * 86400000

const num = (store, rec, field) => store.value(rec, field) || 0
/** Which try counts now. */
export const attemptOf = (store, rec) => num(store, rec, 'attempt') || 1

/**
 * Where an email stands: 'waiting', 'going', 'sent', 'failed', 'unsure' or 'cancelled'. `note`: what this browser noted about it,
 * { n, at, said }, or null.
 */
export function mailState(store, rec, now, note = null) {
  const state = store.value(rec, 'state')
  if (note && note.said && note.said.state === 'sent') return 'sent' // whatever the file says, and however often it was asked for
  if (state !== 'waiting') return state
  const n = attemptOf(store, rec)
  if (note && note.n >= n && note.said) return note.said.state
  const begun = note && note.n >= n ? note.at : num(store, rec, 'tried') >= n ? Date.parse(store.value(rec, 'triedAt')) || 0 : null
  if (begun === null) return 'waiting'
  return now - begun < GOING_MS && now >= begun - GOING_MS ? 'going' : 'unsure'
}
/** Whether it may go out without anybody pressing anything. */
export function goesByItself(store, rec, { now, device, note }) {
  return mailState(store, rec, now, note) === 'waiting' && store.value(rec, 'device') === device && now - (Date.parse(store.value(rec, 'at')) || 0) < OLD_MS
}
/**
 * Whether an email may have reached somebody, now or in an earlier try: it was sent, or it was begun and nobody said that it was refused.
 * One that was only cancelled, or refused each time, has not.
 */
export function mayHaveCome(store, rec) {
  const doubt = store.value(rec, 'doubt')
  return ['sent', 'unsure'].includes(store.value(rec, 'state')) || !!store.value(rec, 'doneAt') || doubt > 0 || (num(store, rec, 'tried') > 0 && doubt !== 0)
}
const byTime = (store) => (a, b) => ((store.value(b, 'at') || '') > (store.value(a, 'at') || '') ? 1 : -1)
/** All emails, the newest first. */
export const mailsOf = (store, where) => store.list('message', where ? { where } : undefined).sort(byTime(store))
/** The email that says whether they have this version: the newest one that was not cancelled, else the newest. null when it was handed over in another way. */
export function mailOf(store, versionId) {
  const all = mailsOf(store, { version: versionId }).filter((rec) => store.value(rec, 'kind') === 'paper')
  return all.find((rec) => store.value(rec, 'state') === 'sent') || all.find((rec) => store.value(rec, 'state') !== 'cancelled') || all[0] || null
}
/** Whether a version was given out by email, in one step with it (they have one stamp then), and in no other way since. One that was saved or printed first is with them already. */
export const leftByMail = (store, version) => !store.value(version, 'handed') && store.list('message', { where: { version: version.id } }).some((rec) => store.value(rec, 'kind') === 'paper' && rec.c === version.c)
/** When somebody was last reminded of an invoice by email, in milliseconds, or null. */
export const mailedReminder = (store, docId) => store.list('message', { where: { document: docId } }).filter((rec) => store.value(rec, 'kind') === 'reminder' && store.value(rec, 'state') === 'sent').reduce((last, rec) => Math.max(last || 0, Date.parse(store.value(rec, 'doneAt') || store.value(rec, 'at')) || 0) || null, null)

/** One or several addresses, typed with commas or spaces between them → { value: 'a@b.example, c@d.example' } or { problem }. */
export function readEmails(text) {
  const words = String(text).split(/[\s,;]+/).filter(Boolean)
  const all = words.map(readEmail)
  const wrong = all.findIndex((one) => one.problem)
  if (words.length === 0) return { value: null }
  return wrong < 0 ? { value: Array.from(new Set(all.map((one) => one.value))).join(', ') } : { problem: '\u201c' + words[wrong] + '\u201d is not an email address.' }
}
