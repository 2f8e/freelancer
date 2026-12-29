// Extra work on a project (docs/app/DESIGN.md, section 6): the card on its page that says what was agreed on the way, and the
// window that makes a small quote of what comes on top.
import { acceptedOf, broughtBy, isExtra, lostRaise } from '../parts/extra-read.js'
import { savedNamed } from '../parts/saved-read.js'
import { nameOf, stateOf } from '../parts/crm-read.js'
import { addExtra, addLost } from '../parts/paper-actions.js'
import { papersIn } from '../parts/paper-read.js'
import { paperHours } from '../parts/paper-words.js'
import { button, h } from '../shell/dom.js'
import { openForm } from '../shell/forms.js'
import { createList } from '../shell/listpage.js'
import { notice } from '../shell/pieces.js'
import { cashOf } from './bill-make.js'
import { paperRow } from './paper-list.js'
import { budgetSmart, moneySmart } from './time-common.js'

const v = (ctx, rec, field) => ctx.store.value(rec, field)
/** Whether something can come on top of it: it is open, and billed somehow. */
export const canGrow = (ctx, project) => !!project && stateOf(ctx.store, project) === 'open'

export function newExtra(ctx, projectId) {
  const { store } = ctx
  const project = store.get(projectId)
  if (!project) return
  const cash = cashOf(ctx)
  const hourly = v(ctx, project, 'billing') === 'hourly' && v(ctx, project, 'rate') !== null
  const [price, budget] = [v(ctx, project, 'price'), v(ctx, project, 'budget')]
  openForm(ctx, {
    test: 'new-extra', title: 'Extra work on ' + nameOf(store, project), submit: 'Make the quote',
    intro: 'A small quote for what was not agreed before. Nothing changes until it is accepted.',
    fields: [
      { id: 'text', label: 'What is it?', required: 'Say what it is.', placeholder: 'A blog, two more pages\u2026' },
      !hourly && { id: 'price', label: 'Price', kind: 'smart', ...moneySmart(ctx) },
      { id: 'minutes', label: hourly ? 'How long will it take?' : 'How long it may take, only for you', kind: 'smart', ...budgetSmart(ctx) },
      { id: 'detail', label: 'Details', kind: 'long', more: true, placeholder: 'What stands below it' },
    ].filter(Boolean),
    told(now) {
      const listed = now.text && now.price === null && !hourly ? savedNamed(store, 'item', now.text) : null
      if (listed) return 'It has its price from your price list.'
      const said = [
        now.price && v(ctx, project, 'billing') === 'fixed' && price !== null && 'the price goes from ' + cash(price) + ' to ' + cash(price + now.price),
        now.minutes && budget !== null && 'the time from ' + paperHours(budget) + ' to ' + paperHours(budget + now.minutes),
        hourly && now.minutes && 'it comes to about ' + cash(Math.round((v(ctx, project, 'rate') * now.minutes) / 60)),
      ].filter(Boolean)
      return said.length ? 'Once they accept, ' + said.join(', and ') + '.' : ''
    },
    run: (now) => 'document/' + addExtra(store, projectId, { text: now.text, price: now.price ?? null, minutes: now.minutes, detail: now.detail }),
  })
}

/** On the page of a project that is open. → { el, paint() } */
export function mountExtra(ctx, projectId) {
  const { store } = ctx
  const docs = () => papersIn(store, projectId, 'quote').filter((doc) => isExtra(store, doc)).reverse()
  const says = h('p', { class: 'fl-dim', test: 'extra-says' })
  const list = createList(ctx, {
    test: 'project-extra',
    read: () => ({ groups: [{ id: 'all', rows: docs().map((doc) => ({ ...paperRow(ctx, doc), line: '' })) }] }),
    empty: () => null,
  })
  const lost = notice('extra-lost')
  const add = button('Quote extra work', { class: 'pf-btn', test: 'extra-new', icon: 'plus', onclick: () => newExtra(ctx, projectId) })
  const el = h('section', { class: 'pf-card pf-stack', test: 'extra' }, h('header', { class: 'fl-card-head' }, h('h2', null, 'Extra work')), says, lost.el, list.el, h('div', { class: 'fl-adds' }, add))
  return { el, paint() {
    const project = store.get(projectId)
    const mine = docs()
    el.hidden = !project || (!canGrow(ctx, project) && mine.length === 0)
    if (el.hidden) return
    const cash = cashOf(ctx)
    const price = v(ctx, project, 'billing') === 'fixed' ? v(ctx, project, 'price') : null
    const more = acceptedOf(store, projectId).filter((doc) => isExtra(store, doc)).reduce((sum, doc) => sum + broughtBy(store, doc).price, 0)
    says.textContent = mine.length === 0 ? 'They want something that was not agreed? Quote it before you do it. Once they accept, price and time go up by it.' : price !== null && more > 0 && price > more ? cash(price - more) + ' was agreed first, and ' + cash(more) + ' on top: ' + cash(price) + '.' : ''
    says.hidden = !says.textContent
    const gone = lostRaise(store, projectId)
    lost.paint(!gone ? null : { tone: 'warn', text: 'Two of them were accepted at the same time on two devices, and the price has only one of them: ' + cash(gone.price) + ' is missing.', actions: ctx.frozen() ? [] : [{ label: 'Make it ' + cash(price + gone.price), test: 'extra-add-lost', run: () => ctx.act('Add extra work to the price', () => {
      addLost(store, projectId)
      ctx.sayUndo('The price has both now', 'project')
    }) }] })
    list.el.hidden = mine.length === 0
    list.paint()
    add.hidden = ctx.frozen() || !canGrow(ctx, project)
  } }
}
