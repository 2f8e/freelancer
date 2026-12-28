// The page of a project, from the first call to the end. Its steps are its parts; those that are not built yet are not
// shown (docs/app/SPEC.md, section 5).
import { backToLead, finishProject, removeWork, reopenProject, setBilling, startWork } from '../parts/crm-actions.js'
import { clientOf, contactOf, contactsOf, nameOf, nextFollowUp, stateOf } from '../parts/crm-read.js'
import { amount } from '../parts/crm-words.js'
import { button, h } from '../shell/dom.js'
import { recordField } from '../shell/pieces.js'
import { pickButton } from '../shell/picker.js'
import { recordPage } from '../shell/recordpage.js'
import { billingWords, currencyOf, dueState, followWords, lengthSmart, moneySmart, reachWords, spentWords, stateMarkOf } from './common.js'
import { finishFollowUp, mountFeed } from './feed.js'
import { clientOptions, loseIt, newContact, newFollowUp } from './make.js'

const HOME = { lead: { label: 'Leads', path: 'projects/leads' }, open: { label: 'Open projects', path: 'projects/open' }, done: { label: 'Done', path: 'projects/done' }, lost: { label: 'Done', path: 'projects/done' } }

export function mountProject(ctx, at) {
  const { store } = ctx
  const id = () => at.id
  const about = { type: 'project', id: at.id }
  const step = (label, run, words) => ctx.act(label, () => {
    run()
    ctx.sayUndo(words, 'project')
  })

  /** Whom it is for, on both steps: it is looked up and put right wherever somebody is. */
  function people() {
    const rec = () => store.get(at.id)
    const client = pickButton(ctx, {
      test: 'project-client', label: 'Client', placeholder: 'Choose, or type a new name', none: 'No client', options: () => clientOptions(ctx), create: (text) => 'New client \u201c' + text + '\u201d',
      text: () => (rec() && clientOf(store, rec()) ? nameOf(store, clientOf(store, rec())) : 'Choose a client'),
      onPick: (value) => ctx.act('Change client', () => store.tx('Change client', (t) => t.update(at.id, { customer: !value ? null : value.create ? t.create('customer', { name: value.create }) : value.id, contact: null }))),
    })
    const contact = pickButton(ctx, {
      test: 'project-contact', label: 'Contact', placeholder: 'Choose, or type a new name',
      options: () => (rec() && clientOf(store, rec()) ? contactsOf(store, clientOf(store, rec()).id).map((one) => ({ id: one.id, label: nameOf(store, one), line: store.value(one, 'role') || '' })) : []),
      create: (text) => 'New contact \u201c' + text + '\u201d',
      text: () => (rec() && contactOf(store, rec()) ? nameOf(store, contactOf(store, rec())) : 'Choose a contact'),
      onPick: (value) => ctx.act('Change contact', () => value && store.tx('Change contact', (t) => t.update(at.id, { contact: value.create ? t.create('contact', { customer: clientOf(store, rec()).id, name: value.create }) : value.id }))),
    })
    return {
      el: h('div', { class: 'pf-pair' }, client.el, contact.el),
      paint() {
        const has = !!clientOf(store, rec())
        client.paint()
        contact.paint()
        contact.el.hidden = !has
      },
    }
  }
  const card = (...parts) => ({ el: h('div', { class: 'pf-card pf-stack' }, parts.map((part) => part.el)), paint: () => parts.forEach((part) => part.paint()) })
  const pair = (...parts) => ({ el: h('div', { class: 'pf-pair' }, parts.map((part) => part.el)), paint: () => parts.forEach((part) => part.paint()) })

  function remove() {
    const { path } = HOME[stateOf(store, store.get(at.id))]
    removeWork(store, at.id)
    ctx.go(path)
    ctx.sayUndo('Project deleted. The time spent stays', 'project')
  }
  /** What is seldom done stands below everything else, but in sight. */
  function seldom() {
    const lead = button('Make it a lead again', { class: 'pf-btn pf-quiet', test: 'end-lead', icon: 'back', onclick: () => step('Back to the leads', () => backToLead(store, at.id), 'It is a lead again') })
    const el = h('div', { class: 'fl-end' }, lead, button('Delete project', { class: 'pf-btn pf-quiet', test: 'end-delete', icon: 'trash', onclick: () => ctx.act('Delete project', remove) }))
    return { el, paint() {
      el.hidden = ctx.frozen()
      lead.hidden = stateOf(store, store.get(at.id)) !== 'open'
    } }
  }

  function mountLead() {
    return card(
      people(),
      recordField(ctx, { id, field: 'asked', label: 'What they asked for', long: true, test: 'project-asked', placeholder: 'In their words' }),
      pair(
        recordField(ctx, { id, field: 'expected', label: 'What it could be worth', test: 'project-expected', ...moneySmart(ctx) }),
        recordField(ctx, { id, field: 'source', label: 'Where they came from', test: 'project-source', placeholder: 'Referral, website\u2026' }),
      ),
      seldom(),
    )
  }

  function mountWork() {
    const options = [['hourly', 'By the hour'], ['fixed', 'Fixed price']]
    const buttons = options.map(([one, label]) => h('button', { type: 'button', class: 'pf-seg-btn', test: 'project-' + one, onclick: () => ctx.act('Edit project', () => setBilling(store, at.id, one)) }, label))
    const billing = { el: h('div', { class: 'pf-field' }, h('span', { class: 'pf-field-label' }, 'Billed'), h('div', { class: 'pf-seg', role: 'group', 'aria-label': 'Billed' }, buttons)), paint() {
      const now = store.value(store.get(at.id), 'billing')
      buttons.forEach((el, i) => {
        el.setAttribute('aria-pressed', String(options[i][0] === now))
        el.disabled = ctx.frozen()
      })
    } }
    const rate = recordField(ctx, { id, field: 'rate', label: 'Rate per hour', test: 'project-rate', ...moneySmart(ctx) })
    const price = recordField(ctx, { id, field: 'price', label: 'Price', test: 'project-price', ...moneySmart(ctx) })
    const budget = recordField(ctx, { id, field: 'budget', label: 'Time it may take', test: 'project-budget', ...lengthSmart(ctx) })
    const spent = h('p', { class: 'fl-dim', test: 'project-spent' })
    const amounts = pair(rate, price, budget)
    return card(people(), billing, { el: amounts.el, paint() {
      amounts.paint()
      const fixed = store.value(store.get(at.id), 'billing') === 'fixed'
      rate.el.hidden = fixed
      price.el.hidden = !fixed
    } }, { el: spent, paint() {
      const words = spentWords(ctx, store.get(at.id))
      spent.hidden = !words
      spent.textContent = 'Time spent: ' + words
    } }, seldom())
  }

  /** What to do now: the follow-up that is planned, and what the state of the project leads to. */
  function next(rec) {
    const now = stateOf(store, rec)
    const follow = nextFollowUp(store, about)
    const due = follow && dueState(ctx, follow)
    const planned = follow && followWords(store, follow) + (due ? ', ' + due.word : '')
    const done = { label: 'Done', test: 'next-done', run: () => finishFollowUp(ctx, follow.id) }
    const plan = { label: 'Plan next step', test: 'next-plan', run: () => newFollowUp(ctx, about) }
    if (now === 'lead') {
      const others = [{ label: 'Start work', test: 'next-start', quiet: true, run: () => step('Start work', () => startWork(store, at.id), 'It is an open project now') }, { label: 'Lost\u2026', test: 'next-lost', quiet: true, run: () => loseIt(ctx, at.id) }]
      return follow ? { text: 'Next: ' + planned, tone: due ? due.tone : 'info', actions: [done, ...others] } : { text: 'Nothing is planned. When do you get back to them?', tone: 'warn', actions: [plan, ...others] }
    }
    if (now === 'open') {
      const finish = { label: 'Finish project', test: 'next-finish', quiet: true, run: () => step('Finish project', () => finishProject(store, at.id), 'Finished') }
      return follow ? { text: 'Next: ' + planned, tone: due ? due.tone : 'info', actions: [done, finish] } : { text: 'Work is under way.', actions: [finish] }
    }
    const again = { label: 'Open again', test: 'next-again', quiet: true, run: () => step('Open project again', () => reopenProject(store, at.id), 'It is open again') }
    if (now === 'done') return { text: 'This project is finished.', tone: 'good', actions: [again] }
    return { text: 'This came to nothing' + (store.value(rec, 'lost') ? ': ' + store.value(rec, 'lost') : '.'), actions: [{ label: 'Make it a lead again', test: 'next-lead', quiet: true, run: () => step('Back to the leads', () => backToLead(store, at.id), 'It is a lead again') }] }
  }

  return recordPage(ctx, at, {
    test: 'project-page',
    what: 'project',
    name: 'name',
    up(rec) {
      const client = clientOf(store, rec)
      return client ? { label: nameOf(store, client), path: 'customer/' + client.id } : HOME[stateOf(store, rec)]
    },
    state: (rec) => stateMarkOf(store, rec),
    facts(rec) {
      const expected = store.value(rec, 'expected')
      const lead = stateOf(store, rec) === 'lead'
      return [{ icon: 'user', text: reachWords(ctx, rec) }, { icon: 'tag', text: lead && expected !== null ? 'about ' + amount(expected, currencyOf(ctx)) : billingWords(ctx, rec) }, { icon: 'clock', text: spentWords(ctx, rec) }]
    },
    next,
    tabs: [
      { id: 'lead', label: 'Lead', mount: mountLead },
      { id: 'work', label: 'Work', state: (rec) => (spentWords(ctx, rec) || billingWords(ctx, rec) ? { word: spentWords(ctx, rec) || billingWords(ctx, rec) } : null), mount: mountWork },
      { id: 'activity', label: 'Activity', aside: true, mount: () => mountFeed(ctx, about) },
    ],
    first: (rec) => (['lead', 'lost'].includes(stateOf(store, rec)) ? 'lead' : 'work'),
    menu(rec) {
      const now = stateOf(store, rec)
      const client = clientOf(store, rec)
      return [
        { label: 'Plan a follow-up', icon: 'calendar', test: 'project-follow', run: () => newFollowUp(ctx, about) },
        client && { label: 'New contact at ' + nameOf(store, client), icon: 'user', test: 'project-new-contact', run: () => newContact(ctx, client.id) },
        now === 'open' && { label: 'Make it a lead again', icon: 'back', test: 'project-lead', run: () => step('Back to the leads', () => backToLead(store, at.id), 'It is a lead again') },
        { label: 'Delete project', icon: 'trash', danger: true, test: 'project-delete', run: () => ctx.act('Delete project', remove) },
      ]
    },
  })
}
