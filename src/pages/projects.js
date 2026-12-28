// The leads of "Sales", and the projects of "Work": open ones, and what is finished or lost.
import { reopenProject, startWork } from '../parts/crm-actions.js'
import { lastTouch, nameOf, nextFollowUp, projectsIn, stateOf } from '../parts/crm-read.js'
import { listPage } from '../shell/listpage.js'
import { leadRow, stateMarkOf, workRow } from './common.js'
import { csvButton } from './export.js'
import { newTimer } from './time-make.js'
import { billingWords, spentWords } from './time-work.js'
import { loseIt, newFollowUp, newLead, newProject } from './make.js'

const byName = (store) => (a, b) => nameOf(store, a).toLowerCase().localeCompare(nameOf(store, b).toLowerCase())
const begin = (ctx, id) => ctx.act('Start work', () => {
  startWork(ctx.store, id)
  ctx.sayUndo('It is an open project now', 'project')
})

export function mountLeads(ctx) {
  const { store } = ctx
  const row = (rec) => ({
    ...leadRow(ctx, rec),
    act: nextFollowUp(store, { type: 'project', id: rec.id }) ? null : { label: 'Plan next step', run: () => newFollowUp(ctx, { type: 'project', id: rec.id }) },
    menu: () => [{ label: 'Start work', icon: 'check', test: 'lead-start', run: () => begin(ctx, rec.id) }, { label: 'Plan a follow-up', icon: 'calendar', test: 'lead-follow', run: () => newFollowUp(ctx, { type: 'project', id: rec.id }) }, { label: 'Lost\u2026', icon: 'x', test: 'lead-lost', run: () => loseIt(ctx, rec.id) }],
  })
  return listPage(ctx, {
    test: 'leads', title: 'Leads',
    lead: () => 'Longest without contact first.',
    action: { label: 'New lead', icon: 'plus', test: 'leads-new', run: () => newLead(ctx) },
    others: [csvButton(ctx, 'leads-csv', 'projects', { name: 'Leads' })],
    read: () => ({ groups: [{ id: 'all', rows: projectsIn(store, 'lead').map((rec) => ({ rec, last: lastTouch(store, rec) })).sort((a, b) => (a.last < b.last ? -1 : a.last > b.last ? 1 : 0)).map(({ rec }) => row(rec)) }] }),
    empty: () => ({ title: 'No leads', text: 'Somebody asked about work? Write down who and what, and when to get back to them.', actions: [{ label: 'New lead', test: 'leads-first', icon: 'plus', run: () => newLead(ctx) }] }),
  })
}

/** A lead belongs to Sales, whatever became of it to Work. */
export const projectHome = (ctx, id) => (ctx && ctx.store.get(id) && stateOf(ctx.store, ctx.store.get(id)) === 'lead' ? 'sales' : 'work')

export function mountWork(ctx) {
  const { store } = ctx
  const again = (rec) => [{ label: 'Open again', icon: 'restore', test: 'done-again', run: () => ctx.act('Open project again', () => {
    reopenProject(store, rec.id)
    ctx.sayUndo('It is open again', 'project')
  }) }]
  const row = (rec) => {
    const state = stateOf(store, rec)
    if (state === 'open') return { ...workRow(ctx, rec), act: { label: 'Start timer', run: () => newTimer(ctx, { type: 'project', id: rec.id }) } }
    return { ...workRow(ctx, rec), done: true, state: stateMarkOf(store, rec), facts: state === 'lost' ? [store.value(rec, 'lost')] : [spentWords(ctx, rec), billingWords(ctx, rec)], menu: () => again(rec) }
  }
  return listPage(ctx, {
    test: 'work', title: 'Projects',
    action: { label: 'New project', icon: 'plus', test: 'work-new', run: () => newProject(ctx) },
    others: [csvButton(ctx, 'work-csv', 'projects', { name: 'Projects' })],
    filters: [{ id: 'which', label: 'Which', usual: 'open', options: [{ id: 'open', label: 'Open' }, { id: 'done', label: 'Finished' }, { id: 'lost', label: 'Lost' }] }],
    read: ({ which }) => ({ groups: [{ id: 'all', rows: projectsIn(store, which).sort(byName(store)).map(row) }] }),
    empty({ which }) {
      if (which === 'lost') return { title: 'Nothing was lost', text: 'A lead that came to nothing is kept here, with the reason.' }
      if (which === 'done') return { title: 'Nothing is finished yet', text: 'Projects that are finished are kept here.' }
      const waiting = projectsIn(store, 'lead').length
      return {
        title: 'No open projects', text: waiting ? 'A lead becomes one with \u201cStart work\u201d.' : 'Work that is agreed stands here.',
        actions: [{ label: 'New project', test: 'work-first', icon: 'plus', run: () => newProject(ctx) }, ...(waiting ? [{ label: 'See the leads', test: 'work-leads', run: () => ctx.go('sales/leads') }] : [])],
      }
    },
  })
}
