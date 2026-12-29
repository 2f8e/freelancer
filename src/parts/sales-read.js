// What the page "Leads" says about work that is not agreed yet: what is open, what it could be worth, for how long nobody
// has spoken, how quotes went, and where work comes from. Pure, and nothing here is stored: it is worked out from the records
// each time. `today` is handed in.
import { bookOf } from './bill-read.js'
import { clientOf, lastTouch, nextFollowUp, projectsIn } from './crm-read.js'
import { mailsOf } from './mail-read.js'
import { standOf, versionsOf, worthOf } from './paper-read.js'
import { dayOf } from './time-count.js'
import { daysBetween } from './time-days.js'

export const QUIET = 7 // after so many days without a word somebody has gone quiet
const has = (x) => x !== null && x !== undefined
const latest = (days) => days.reduce((last, day) => (day && day > last ? day : last), '')
const quotesIn = (store) => store.list('document').filter((doc) => store.value(doc, 'kind') === 'quote')
const homeOf = (store) => (store.get('ws') && store.value(store.get('ws'), 'currency')) || 'USD'
/** Cents of a quote that can be added up: one by the hour is only an estimate, and another currency is another sum. */
const summed = (worth, home) => (worth && !worth.hourly && (worth.currency || home) === home ? worth.total : null)

/** The day somebody heard from you last about a project, or you from them: what was written down, a paper that went out, an email. */
export function lastWord(store, project) {
  const papers = store.list('document', { where: { project: project.id } }).flatMap((doc) => versionsOf(store, doc.id)).map((one) => store.value(one, 'copy').day)
  const mails = mailsOf(store).filter((rec) => store.value(rec, 'project') === project.id && store.value(rec, 'state') === 'sent').map((rec) => dayOf(Date.parse(store.value(rec, 'doneAt') || store.value(rec, 'at'))))
  return latest([lastTouch(store, project), ...papers, ...mails])
}

/**
 * The leads, those that nobody spoke about for longest first:
 * [{ project, quote: { doc, stand } or null, next (the follow-up that is planned, or null), last (a day), silent (days), worth }].
 * `worth`: { cents, sure }: what the quote says, else what is expected (not sure); null when neither is known.
 */
export function leadsOf(store, today) {
  const home = homeOf(store)
  const quotes = new Map()
  for (const doc of quotesIn(store)) {
    const stand = standOf(store, doc, today)
    if (['out', 'late'].includes(stand.now) && has(store.value(doc, 'project'))) quotes.set(store.value(doc, 'project'), { doc, stand })
  }
  return projectsIn(store, 'lead').map((project) => {
    const quote = quotes.get(project.id) || null
    const asked = quote && summed(worthOf(store, quote.doc, quote.stand), home)
    const expected = store.value(project, 'expected')
    const last = lastWord(store, project)
    return { project, quote, next: nextFollowUp(store, { type: 'project', id: project.id }), last, silent: Math.max(0, daysBetween(last, today)), worth: has(asked) ? { cents: asked, sure: true } : has(expected) ? { cents: expected, sure: false } : null }
  }).sort((a, b) => b.silent - a.silent || (a.project.c < b.project.c ? -1 : 1))
}
export const isQuiet = (lead) => lead.silent >= QUIET && !lead.next

const middle = (list) => {
  const all = list.slice().sort((a, b) => a - b)
  const at = Math.floor(all.length / 2)
  return all.length === 0 ? null : all.length % 2 ? all[at] : Math.round((all[at - 1] + all[at]) / 2)
}
/**
 * How quotes went: { out: { n, cents, old }, won: { n, cents }, answered, reply }.
 *   out       quotes somebody has: how many, what they come to, and how many of them are without an answer for a week or have run out
 *   won       accepted in the year of `today`; `answered`: all that were answered in it
 *   reply     { days, n }: from the day a quote went out to the day it was accepted, the middle one of all; null without one
 * Sums leave out what is by the hour or in another currency.
 */
export function quotesOf(store, today) {
  const home = homeOf(store)
  const all = quotesIn(store).map((doc) => ({ doc, stand: standOf(store, doc, today), day: store.value(doc, 'answerDay') }))
  const sum = (list) => list.reduce((cents, { doc, stand }) => cents + (summed(worthOf(store, doc, stand), home) || 0), 0)
  const out = all.filter(({ stand }) => ['out', 'late'].includes(stand.now))
  const answered = all.filter(({ stand, day }) => ['accepted', 'declined'].includes(stand.now) && day && day.slice(0, 4) === today.slice(0, 4))
  const won = answered.filter(({ stand }) => stand.now === 'accepted')
  const days = all.filter(({ stand, day }) => stand.now === 'accepted' && day && (stand.answered || stand.last)).map(({ stand, day }) => Math.max(0, daysBetween(store.value(stand.answered || stand.last, 'copy').day, day)))
  return {
    out: { n: out.length, cents: sum(out), old: out.filter(({ stand }) => stand.now === 'late' || stand.waiting >= QUIET).length },
    won: { n: won.length, cents: sum(won) },
    answered: answered.length,
    reply: days.length ? { days: middle(days), n: days.length } : null,
  }
}

/** What every project was billed before tax, less what was taken back: Map id → cents. In the currency of the workspace only. */
function billedBy(store) {
  const home = homeOf(store)
  const sums = new Map()
  for (const one of bookOf(store).invoices.values()) {
    for (const [papers, sign] of [[one.versions, 1], [one.notes, -1]]) {
      for (const paper of papers) {
        const copy = store.value(paper, 'copy')
        if ((copy.currency || home) !== home) continue
        for (const item of copy.items) if (item.project) sums.set(item.project, (sums.get(item.project) || 0) + sign * (item.sum || 0))
      }
    }
  }
  return sums
}
const plainly = (text) => String(text || '').trim().replace(/\s+/g, ' ')
/** Where a project came from: what is written on it, else on its client. */
export const sourceOf = (store, project) => plainly(store.value(project, 'source')) || plainly(clientOf(store, project) && store.value(clientOf(store, project), 'source'))
/**
 * Where work comes from: [{ source, jobs, cents }] for everything that became work, what brought most first; "referral" and
 * "Referral" are one, in the words that were used last. `source` is '' for those nobody wrote it down for, and stands last.
 */
export function sourcesOf(store) {
  const billed = billedBy(store)
  const all = new Map()
  for (const project of projectsIn(store, 'open', 'done')) {
    const source = sourceOf(store, project)
    const key = source.toLowerCase()
    const one = all.get(key) || { source, jobs: 0, cents: 0 }
    all.set(key, { source: source || one.source, jobs: one.jobs + 1, cents: one.cents + (billed.get(project.id) || 0) })
  }
  return Array.from(all.values()).sort((a, b) => (a.source === '') - (b.source === '') || b.cents - a.cents || b.jobs - a.jobs || (a.source < b.source ? -1 : 1))
}
/** What was written as a source before, the newest first, each once: to choose from. */
export function sourcesUsed(store) {
  const said = [...store.list('project'), ...store.list('customer')].sort((a, b) => (a.c < b.c ? 1 : -1)).map((rec) => plainly(store.value(rec, 'source'))).filter(Boolean)
  return said.filter((one, i) => said.findIndex((other) => other.toLowerCase() === one.toLowerCase()) === i)
}
