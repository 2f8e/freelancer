// The page "Clients", and the page of one client.
import { clientsByUse, contactsOf, nameOf, nextFollowUp, projectsIn, stateOf } from '../parts/crm-read.js'
import { owed } from '../parts/bill-read.js'
import { button, h } from '../shell/dom.js'
import { createList, listPage } from '../shell/listpage.js'
import { recordField } from '../shell/pieces.js'
import { recordPage } from '../shell/recordpage.js'
import { clientRow, daysSmart, dueState, emailSmart, followWords, leadRow, stateMarkOf, workRow } from './common.js'
import { billsStep, mountClientBills } from './bill-list.js'
import { newInvoice } from './bill-make.js'
import { count, moneySmart, todayOf } from './time-common.js'
import { csvButton } from './export.js'
import { finishFollowUp, mountFeed, openContact } from './feed.js'
import { sourceButton } from './sources.js'
import { deleteClient, newClient, newContact, newFollowUp, newLead, newProject } from './make.js'

const putAway = (ctx, id, away) => ctx.act(away ? 'Put client away' : 'Bring client back', () => {
  ctx.store.tx(away ? 'Put client away' : 'Bring client back', (t) => t.update(id, { archived: away }))
  ctx.sayUndo(away ? 'Put away. It is under \u201cPut away\u201d in Clients' : 'Among your clients again', 'client')
})
const clientMenu = (ctx, rec) => {
  const away = ctx.store.value(rec, 'archived') === true
  return [
    { label: 'New project', icon: 'plus', test: 'client-project', run: () => newProject(ctx, rec) },
    { label: 'New lead', icon: 'plus', test: 'client-lead', run: () => newLead(ctx, rec) },
    { label: 'New invoice', icon: 'plus', test: 'client-invoice', run: () => newInvoice(ctx, rec) },
    { label: away ? 'Bring back' : 'Put away', icon: away ? 'restore' : 'archive', test: 'client-away', run: () => putAway(ctx, rec.id, !away) },
    { label: 'Delete client\u2026', icon: 'trash', danger: true, test: 'client-delete', run: () => deleteClient(ctx, rec.id) },
  ]
}

export function mountClients(ctx) {
  const { store } = ctx
  return listPage(ctx, {
    test: 'clients', title: 'Clients',
    action: { label: 'New client', icon: 'plus', test: 'clients-new', run: () => newClient(ctx) },
    others: [csvButton(ctx, 'clients-csv', 'clients')],
    filters: [{ id: 'which', label: 'Which', usual: 'active', options: [{ id: 'active', label: 'All' }, { id: 'work', label: 'With open work' }, { id: 'owe', label: 'Owe you' }, { id: 'away', label: 'Put away' }] }],
    read({ which }) {
      const busy = new Set(projectsIn(store, 'open', 'lead').map((rec) => store.value(rec, 'customer')))
      const all = which === 'away' ? store.list('customer').filter((rec) => store.value(rec, 'archived') === true) : clientsByUse(store).filter((rec) => which === 'active' || (which === 'owe' ? owed(store, todayOf(ctx), rec.id).open > 0 : busy.has(rec.id)))
      const rows = all.map((rec) => ({ ...clientRow(ctx, rec), menu: () => clientMenu(ctx, rec) })).sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()))
      return { groups: [{ id: 'all', rows }], foot: rows.length > 5 ? count(rows.length, 'client', 'clients') : '' }
    },
    empty: ({ which }) => (which === 'away' ? { title: 'Nobody is put away', text: 'A client you no longer work for can be put away. Projects and time stay.' } : which === 'owe' ? { title: 'Nobody owes you anything', text: 'Clients with an invoice that is not paid stand here.' } : which === 'work' ? { title: 'No client has open work', actions: [{ label: 'New project', test: 'clients-project', icon: 'plus', run: () => newProject(ctx) }] } : { title: 'No clients yet', text: 'Everyone you work for, or might. They are added along with a lead or a project, too.', actions: [{ label: 'New client', test: 'clients-first', icon: 'plus', run: () => newClient(ctx) }] }),
  })
}

export function mountClient(ctx, at) {
  const { store } = ctx
  const id = () => at.id
  const about = { type: 'customer', id: at.id }
  /** A list with the button that adds to it above. An empty one has that button itself. */
  function withAdd(add, spec) {
    const list = createList(ctx, { ...spec, empty: () => ({ ...spec.none, actions: add }) })
    const bar = h('div', { class: 'fl-adds' }, add.map((one, i) => button(one.label, { class: 'pf-btn' + (i ? ' pf-quiet' : ''), test: one.test + '-more', icon: 'plus', onclick: () => one.run() })))
    return { el: h('div', { class: 'pf-stack' }, bar, list.el), paint() {
      list.paint()
      bar.hidden = ctx.frozen() || !spec.read().groups.some((group) => group.rows.length)
    } }
  }
  const mine = (...states) => projectsIn(store, ...states).filter((rec) => store.value(rec, 'customer') === at.id)
  const mountProjects = () => withAdd([{ label: 'New project', test: 'client-new-project', icon: 'plus', run: () => newProject(ctx, about) }, { label: 'New lead', test: 'client-new-lead', run: () => newLead(ctx, about) }], {
    test: 'client-projects',
    none: { title: 'No projects yet', text: 'What you do for them, or might.' },
    read: () => ({ groups: [
      { id: 'lead', title: 'Leads', rows: mine('lead').map((rec) => ({ ...leadRow(ctx, rec), line: '' })) },
      { id: 'open', title: 'Open', rows: mine('open').map((rec) => ({ ...workRow(ctx, rec), line: '' })) },
      { id: 'done', title: 'Done', rows: mine('done', 'lost').map((rec) => ({ ...workRow(ctx, rec), line: '', done: true, state: stateMarkOf(store, rec), facts: stateOf(store, rec) === 'lost' ? [store.value(rec, 'lost')] : workRow(ctx, rec).facts })) },
    ] }),
  })
  const mountContacts = () => withAdd([{ label: 'New contact', test: 'client-new-contact', icon: 'plus', run: () => newContact(ctx, at.id) }], {
    test: 'client-contacts',
    none: { title: 'No contacts yet', text: 'The people you talk to there. The first one is the main one.' },
    read: () => ({ groups: [{ id: 'all', rows: contactsOf(store, at.id).map((rec, i) => ({
      id: rec.id, title: nameOf(store, rec), line: store.value(rec, 'role') || '', facts: [store.value(rec, 'email'), store.value(rec, 'phone')], open: () => openContact(ctx, rec.id),
      state: i === 0 && contactsOf(store, at.id).length > 1 ? { word: 'Main contact' } : null,
      act: i === 0 ? null : { label: 'Make main contact', run: () => ctx.act('Make main contact', () => store.tx('Make main contact', (t) => t.move(rec.id, { before: contactsOf(store, at.id)[0].id }))) },
    })) }] }),
  })
  function mountDetails() {
    const field = (name, label, more = {}) => recordField(ctx, { id, field: name, label, test: 'client-' + name.toLowerCase(), ...more })
    const pairs = [
      [field('email', 'Email', emailSmart), field('phone', 'Phone', { type: 'tel' })],
      [field('website', 'Website'), sourceButton(ctx, at.id, 'client-source')],
      [field('rate', 'Usual rate per hour', moneySmart(ctx)), field('payDays', 'Days to pay an invoice', daysSmart)],
    ]
    const [address, notes] = [field('address', 'Address', { long: true }), field('notes', 'Notes', { long: true })]
    const all = [address, ...pairs.flat(), notes]
    const card = h('div', { class: 'pf-card pf-stack' }, address.el, pairs.map((two) => h('div', { class: 'pf-pair' }, two.map((one) => one.el))), notes.el)
    const isAway = () => store.value(store.get(at.id), 'archived') === true
    const awayWords = h('span')
    const away = button('', { class: 'pf-btn', test: 'details-away', icon: 'archive', onclick: () => putAway(ctx, at.id, !isAway()) })
    away.append(awayWords)
    const end = h('div', { class: 'pf-card', test: 'details-end' }, h('h2', null, 'No longer a client?'), h('p', { class: 'fl-dim' }, 'Put away, they are out of the lists, and all of it stays. Delete them, or erase them for good when they asked to be removed.'), h('div', { class: 'pf-fs-actions fl-end' }, away, button('Delete or erase\u2026', { class: 'pf-btn', test: 'details-delete', icon: 'trash', onclick: () => deleteClient(ctx, at.id) })))
    return { el: h('div', { class: 'pf-stack' }, card, end), paint() {
      all.forEach((one) => one.paint())
      end.hidden = ctx.frozen()
      const words = isAway() ? 'Bring back' : 'Put away'
      if (awayWords.textContent !== words) awayWords.textContent = words
    } }
  }
  return recordPage(ctx, at, {
    test: 'client-page',
    what: 'client',
    name: 'name',
    up: () => ({ label: 'Clients', path: 'sales/clients' }),
    state: (rec) => (store.value(rec, 'archived') === true ? { word: 'Put away' } : null),
    facts(rec) {
      const [contact] = contactsOf(store, at.id)
      const reach = (field) => store.value(rec, field) || (contact && store.value(contact, field)) || ''
      return [{ icon: 'user', text: contact ? nameOf(store, contact) : '' }, { icon: 'text', text: reach('email') }, { icon: 'comment', text: reach('phone') }]
    },
    next() {
      const follow = nextFollowUp(store, about)
      const due = follow && dueState(ctx, follow)
      return follow ? { text: 'Next: ' + followWords(store, follow) + (due ? ', ' + due.word : ''), tone: due ? due.tone : 'info', actions: [{ label: 'Done', test: 'next-done', run: () => finishFollowUp(ctx, follow.id) }] } : null
    },
    tabs: [
      { id: 'projects', label: 'Projects', state: () => ({ word: mine('open').length ? mine('open').length + ' open' : mine('lead').length ? count(mine('lead').length, 'lead', 'leads') : 'none open' }), mount: mountProjects },
      { id: 'invoices', label: 'Invoices', state: () => billsStep(ctx, at.id), mount: () => mountClientBills(ctx, at.id) },
      { id: 'contacts', label: 'Contacts', state: () => ({ word: contactsOf(store, at.id).length ? count(contactsOf(store, at.id).length, 'person', 'people') : 'nobody yet' }), mount: mountContacts },
      { id: 'details', label: 'Details', state: () => ({ word: 'address, rate' }), mount: mountDetails },
      { id: 'activity', label: 'Activity', aside: true, mount: () => mountFeed(ctx, about) },
    ],
    first: () => 'projects',
    menu: (rec) => [{ label: 'Plan a follow-up', icon: 'calendar', test: 'client-follow', run: () => newFollowUp(ctx, about) }, ...clientMenu(ctx, rec)],
  })
}
