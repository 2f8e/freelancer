// What the pages read from clients and projects. Pure, and nothing here is stored: it is worked out from the records each
// time, so it can never contradict them. `now` is handed in.
import { stampTime } from '../core/clock.js'
import { isBack, standOf, unanswered } from './paper-read.js'
import { dayOf } from './time-count.js'

const has = (x) => x !== null && x !== undefined
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
export const nameOf = (store, rec) => (rec ? store.value(rec, 'name') || 'No name' : '')

/**
 * Where a project stands: 'lead', 'open', 'done' or 'lost'. Time knows only `archived`. A project that was put away
 * there is done here, a lead that was put away is lost, and one that was brought back there is open again.
 */
export function stateOf(store, project) {
  const said = store.value(project, 'state')
  if (store.value(project, 'archived') === true) return said === 'lost' || said === 'lead' ? 'lost' : 'done'
  return said === 'lead' ? 'lead' : 'open'
}
export const projectsIn = (store, ...states) => store.list('project').filter((rec) => states.includes(stateOf(store, rec)))

/** The client of a project, or null: there is none, or it was deleted. */
export function clientOf(store, project) {
  const id = store.value(project, 'customer')
  const rec = has(id) ? store.get(id) : undefined
  return rec && rec.type === 'customer' ? rec : null
}
export const contactsOf = (store, clientId) => store.children(clientId, 'contact')
/** Who to talk to about a project: the contact it names, else the first of its client, else null. */
export function contactOf(store, project) {
  const client = clientOf(store, project)
  if (!client) return null
  const all = contactsOf(store, client.id)
  return all.find((rec) => rec.id === store.value(project, 'contact')) || all[0] || null
}

/** The clients, those with the newest work first: whoever is looked for is mostly one of them. */
export function clientsByUse(store) {
  const last = new Map(store.list('customer').map((rec) => [rec.id, rec.c]))
  for (const project of store.list('project')) {
    const id = store.value(project, 'customer')
    if (last.has(id) && project.c > last.get(id)) last.set(id, project.c)
  }
  return store.list('customer').filter((rec) => store.value(rec, 'archived') !== true).sort((a, b) => byText(last.get(b.id), last.get(a.id)))
}

// ---- notes, calls and follow-ups ----

export const isFollowUp = (store, rec) => store.value(rec, 'kind') === 'follow-up'
export const isOpenFollowUp = (store, rec) => isFollowUp(store, rec) && store.value(rec, 'done') !== true
/** When something happened, in milliseconds: the time written down, else when it was written down. */
export const timeOf = (store, rec) => (has(store.value(rec, 'at')) ? Date.parse(store.value(rec, 'at')) : stampTime(rec.c))
const byDue = (store) => (a, b) => byText(store.value(a, 'due') || '9999', store.value(b, 'due') || '9999') || byText(a.c, b.c)

/** All that was written down about a record. For a client, also what was written down about each project of theirs. */
export function activitiesOf(store, { type, id }) {
  if (type === 'project') return store.list('activity', { where: { project: id } })
  const projects = new Set(store.list('project', { where: { customer: id } }).map((rec) => rec.id))
  return store.list('activity').filter((rec) => store.value(rec, 'customer') === id || projects.has(store.value(rec, 'project')))
}
/** What a note is about: the project, else the client, else null. */
export function aboutOf(store, activity) {
  for (const field of ['project', 'customer']) {
    const id = store.value(activity, field)
    const rec = has(id) ? store.get(id) : undefined
    if (rec) return rec
  }
  return null
}
/** What is still to be done, the most urgent first, and what happened, the newest first. */
export function feedOf(store, about) {
  const all = activitiesOf(store, about)
  return {
    open: all.filter((rec) => isOpenFollowUp(store, rec)).sort(byDue(store)),
    past: all.filter((rec) => !isOpenFollowUp(store, rec)).sort((a, b) => timeOf(store, b) - timeOf(store, a) || byText(b.c, a.c)),
  }
}
export const nextFollowUp = (store, about) => feedOf(store, about).open[0] || null
/** The day somebody was last in touch about a project: what was written down last, else the day it was added. */
export function lastTouch(store, project) {
  const last = feedOf(store, { type: 'project', id: project.id }).past[0]
  return dayOf(last ? timeOf(store, last) : stampTime(project.c))
}

/**
 * What needs somebody today:
 *   due      follow-ups for today or before, the oldest first
 *   quotes   quotes without an answer for a week, or whose last day is over, unless a follow-up is planned
 *   quiet    leads that nothing is planned for and that no quote is out for, the longest quiet first: they are the ones that get forgotten
 *   coming   follow-ups of the seven days after, and those without a day
 */
export function needsYou(store, now) {
  const today = dayOf(now)
  const week = dayOf(new Date(now).setDate(new Date(now).getDate() + 7))
  const open = store.list('activity').filter((rec) => isOpenFollowUp(store, rec)).sort(byDue(store))
  const day = (rec) => store.value(rec, 'due')
  const planned = new Set(open.map((rec) => store.value(rec, 'project')))
  const asked = new Set(store.list('document').filter((rec) => store.value(rec, 'kind') === 'quote' && ['out', 'late'].includes(standOf(store, rec, today).now)).map((rec) => store.value(rec, 'project')))
  return {
    quotes: unanswered(store, today).filter(({ doc }) => !planned.has(store.value(doc, 'project'))),
    due: open.filter((rec) => has(day(rec)) && day(rec) <= today),
    quiet: projectsIn(store, 'lead').filter((rec) => !planned.has(rec.id) && !asked.has(rec.id)).map((rec) => ({ rec, last: lastTouch(store, rec) })).sort((a, b) => byText(a.last, b.last)).map((one) => one.rec),
    coming: open.filter((rec) => !has(day(rec)) || (day(rec) > today && day(rec) <= week)),
  }
}
export function needsCount(store, now) {
  const { due, quiet, quotes } = needsYou(store, now)
  return due.length + quiet.length + quotes.length
}

/** What deleting a client would leave behind and take along, so that it can be said before. */
export function tracesOf(store, clientId) {
  const projects = store.list('project', { where: { customer: clientId } })
  const ids = new Set(projects.map((rec) => rec.id))
  return {
    projects: projects.length,
    contacts: contactsOf(store, clientId).length,
    sent: store.list('version').filter((rec) => !['invoice', 'credit'].includes(store.value(rec, 'kind')) && (store.value(rec, 'customer') === clientId || ids.has(store.value(rec, 'project')))).length,
    invoices: store.list('version').filter((rec) => ['invoice', 'credit'].includes(store.value(rec, 'kind')) && store.value(rec, 'customer') === clientId && !isBack(store, rec)).length,
    notes: store.list('activity', { where: { customer: clientId } }).length,
    projectNotes: store.list('activity').filter((rec) => ids.has(store.value(rec, 'project'))).length,
    boards: store.list('board').filter((rec) => ids.has(store.value(rec, 'project'))).length,
    times: store.list('time').filter((rec) => ids.has(store.value(rec, 'project'))).length,
    expenses: store.list('expense').filter((rec) => ids.has(store.value(rec, 'project'))).length,
  }
}
