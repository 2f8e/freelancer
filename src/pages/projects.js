// The projects of "Work": open ones, and what is finished or lost. The leads are in leads.js.
import { reopenProject } from '../parts/crm-actions.js'
import { nameOf, projectsIn, stateOf } from '../parts/crm-read.js'
import { listPage } from '../shell/listpage.js'
import { stateMarkOf, workRow } from './common.js'
import { csvButton } from './export.js'
import { newTimer } from './time-make.js'
import { billingWords, spentWords } from './time-work.js'
import { newProject } from './make.js'

const byName = (store) => (a, b) => nameOf(store, a).toLowerCase().localeCompare(nameOf(store, b).toLowerCase())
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
