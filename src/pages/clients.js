// The page "Clients", and the page of one client.
import { clientsByUse, contactsOf, nameOf, nextFollowUp, projectsIn, stateOf } from '../parts/crm-read.js'
import { bookOf, invoicesFor, owed, unbilled, worthBilling } from '../parts/bill-read.js'
import { clientsAt, payTime } from '../parts/clients-read.js'
import { mailsOf } from '../parts/mail-read.js'
import { agoWords, daysBetween } from '../parts/time-days.js'
import { amount } from '../parts/time-words.js'
import { figureRow } from '../shell/charts.js'
import { button, h } from '../shell/dom.js'
import { createList, listPage } from '../shell/listpage.js'
import { recordField } from '../shell/pieces.js'
import { recordPage } from '../shell/recordpage.js'
import { daysSmart, dueState, emailSmart, followWords, leadRow, many, markOf, pathOf, stateMarkOf, workRow } from './common.js'
import { billsStep, mountClientBills } from './bill-list.js'
import { cashOf, newInvoice } from './bill-make.js'
import { mailRow } from './mail.js'
import { paperRow } from './paper-list.js'
import { newQuote } from './paper-make.js'
import { count, currencyOf, moneySmart, todayOf } from './time-common.js'
import { bringButton, bringFirst } from './bring-table.js'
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

/** What they owe, as the state and the amount of a row. */
const owes = (ctx, now) => (now.open <= 0 ? { state: null, amount: '' } : { state: now.late > 0 ? { word: 'Late', tone: 'bad' } : { word: 'Owes you', tone: 'info' }, amount: now.mixed ? '' : amount(now.open, now.currency || currencyOf(ctx)) })

function clientRow(ctx, rec, now) {
  const { store } = ctx
  const today = todayOf(ctx)
  const [contact] = contactsOf(store, rec.id)
  const reach = contact ? [store.value(contact, 'name'), store.value(contact, 'phone') || store.value(contact, 'email')] : [store.value(rec, 'phone') || store.value(rec, 'email')]
  return {
    id: rec.id, title: nameOf(store, rec), line: reach.filter(Boolean).join(' \u00b7 '), mark: markOf(ctx, rec), path: pathOf(rec), done: store.value(rec, 'archived') === true,
    cells: {
      work: [now.open > 0 && now.open + ' open', now.leads > 0 && count(now.leads, 'lead', 'leads')].filter(Boolean).join(', '),
      last: agoWords(now.last, today),
      billed: now.billed ? cashOf(ctx)(now.billed) : '',
    },
    by: { work: now.open * 1000 + now.leads || null, last: Math.max(0, daysBetween(now.last, today)), billed: now.billed || null, state: now.owes.late > 0 ? 0 : now.owes.open > 0 ? 1 : 2, amount: now.owes.open > 0 ? now.owes.open : null },
    ...owes(ctx, now.owes),
    words: contactsOf(store, rec.id).map((one) => store.value(one, 'name')).join(' '),
    menu: () => clientMenu(ctx, rec),
  }
}
export function mountClients(ctx) {
  const { store } = ctx
  const cash = cashOf(ctx)
  const figures = figureRow('clients-figures')
  let all = new Map() // what is known of each, as it was read last
  const active = () => clientsByUse(store)

  function paintFigures() {
    const known = active().map((rec) => ({ rec, now: all.get(rec.id) }))
    const billed = Array.from(all, ([id, now]) => ({ id, cents: now.lately })).filter((one) => one.cents > 0).sort((a, b) => b.cents - a.cents)
    const sum = billed.reduce((cents, one) => cents + one.cents, 0)
    const busy = known.filter(({ now }) => now.open > 0).length
    const pays = payTime(store, Array.from(bookOf(store).invoices.values()))
    const [most] = billed
    figures.paint([
      { id: 'clients', label: 'Clients', value: String(known.length), line: busy ? busy + ' with open work' : 'none with open work' },
      { id: 'billed', label: 'Billed in twelve months', value: cash(sum), line: billed.length ? 'to ' + count(billed.length, 'client', 'clients') : 'no invoice yet' },
      { id: 'most', label: 'Your biggest client', value: billed.length > 1 ? Math.round((most.cents / sum) * 100) + '%' : '\u2013', line: billed.length > 1 ? 'of that is ' + nameOf(store, store.get(most.id)) : 'once there are two', run: billed.length > 1 ? () => ctx.go('customer/' + most.id) : null },
      { id: 'pays', label: 'They pay after', value: pays ? (pays.days ? count(pays.days, 'day', 'days') : 'Same day') : '\u2013', line: pays ? (pays.n > 1 ? 'the middle one of ' + pays.n + ' invoices' : 'the only one so far') : 'no invoice is paid yet' },
    ])
  }
  return listPage(ctx, {
    test: 'clients', title: 'Clients',
    lead() {
      const now = owed(store, todayOf(ctx))
      const who = Array.from(all.values()).filter((one) => one.owes.open > 0).length
      if (!all.size) return ''
      if (!who) return 'Nobody owes you anything.'
      return many(who) + (who === 1 ? ' client owes' : ' clients owe') + ' you ' + (now.mixed ? 'money in several currencies' : amount(now.open, now.currency || currencyOf(ctx))) + (now.late > 0 && !now.mixed ? (now.late === now.open ? ', and it is late.' : ', ' + amount(now.late, now.currency || currencyOf(ctx)) + ' of it late.') : '.')
    },
    action: { label: 'New client', icon: 'plus', test: 'clients-new', run: () => newClient(ctx) },
    others: [bringButton(ctx, 'clients-bring', 'customer'), csvButton(ctx, 'clients-csv', 'clients')],
    above: figures.el,
    paintAbove() {
      all = clientsAt(store, todayOf(ctx))
      figures.el.hidden = all.size === 0
      if (all.size) paintFigures()
    },
    search: 'Search clients and contacts',
    filters: [{ id: 'which', label: 'Which', usual: 'active', options: [{ id: 'active', label: 'All' }, { id: 'work', label: 'With open work' }, { id: 'owe', label: 'Owe you' }, { id: 'away', label: 'Put away' }] }],
    columns: [{ id: 'title', label: 'Client' }, { id: 'work', label: 'Projects', down: true }, { id: 'last', label: 'Last contact', end: true, down: true }, { id: 'billed', label: 'Billed', end: true, down: true, wide: true }, { id: 'state', label: 'State' }, { id: 'amount', label: 'Owes you', down: true }],
    read({ which }) {
      const lists = {
        active: active(),
        away: store.list('customer').filter((rec) => store.value(rec, 'archived') === true),
      }
      lists.work = lists.active.filter((rec) => all.get(rec.id).open + all.get(rec.id).leads > 0)
      lists.owe = store.list('customer').filter((rec) => all.get(rec.id).owes.open > 0) // also who was put away
      const rows = lists[which].map((rec) => clientRow(ctx, rec, all.get(rec.id))).sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()))
      return { groups: [{ id: 'all', rows }], counts: { which: Object.fromEntries(Object.entries(lists).map(([id, list]) => [id, list.length])) } }
    },
    empty: ({ which }) => (which === 'away' ? { title: 'Nobody is put away', text: 'A client you no longer work for can be put away. Projects and time stay.' } : which === 'owe' ? { title: 'Nobody owes you anything', text: 'Clients with an invoice that is not paid stand here.' } : which === 'work' ? { title: 'No client has open work', actions: [{ label: 'New project', test: 'clients-project', icon: 'plus', run: () => newProject(ctx) }] } : { title: 'No clients yet', text: 'Everyone you work for, or might. They are added along with a lead or a project, too. If you have them in a spreadsheet or an address book, bring that in.', actions: [{ label: 'New client', test: 'clients-first', icon: 'plus', run: () => newClient(ctx) }, bringFirst(ctx, 'clients-first-bring')] }),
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
      { id: 'lead', title: 'Leads', rows: mine('lead').map((rec) => ({ ...leadRow(ctx, rec), mark: markOf(ctx, rec), line: '' })) },
      { id: 'open', title: 'Open', rows: mine('open').map((rec) => ({ ...workRow(ctx, rec), mark: markOf(ctx, rec), line: '' })) },
      { id: 'done', title: 'Done', rows: mine('done', 'lost').map((rec) => ({ ...workRow(ctx, rec), mark: markOf(ctx, rec), line: '', done: true, state: stateMarkOf(store, rec), facts: stateOf(store, rec) === 'lost' ? [store.value(rec, 'lost')] : workRow(ctx, rec).facts })) },
    ] }),
  })
  const quotes = () => store.list('document').filter((doc) => store.value(doc, 'kind') === 'quote' && [store.value(doc, 'customer'), store.value(store.get(store.value(doc, 'project') || '-'), 'customer')].includes(at.id)).sort((a, b) => (a.c < b.c ? 1 : -1))
  const mountQuotesOf = () => withAdd([{ label: 'New quote', test: 'client-new-quote', icon: 'plus', run: () => newQuote(ctx, about) }], {
    test: 'client-quotes',
    none: { title: 'No quotes yet', text: 'What they get and what it costs, before the work begins.' },
    read: () => ({ groups: [{ id: 'all', rows: quotes().map((doc) => ({ ...paperRow(ctx, doc), mark: markOf(ctx, store.get(store.value(doc, 'project') || '-') || null, store.value(doc, 'title') || 'Quote'), line: '' })) }] }),
  })
  const mountMails = () => createList(ctx, {
    test: 'client-emails',
    read: () => ({ groups: [{ id: 'all', rows: mailsOf(store, { customer: at.id }).map((rec) => ({ ...mailRow(ctx, rec), mark: null })) }] }),
    empty: () => ({ title: 'No emails yet', text: 'Open a quote or an invoice of theirs and press \u201cSend it\u201d. What was sent stands here, with what it said.' }),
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
  // What they are worth and what they owe, whatever tab is open
  const figures = figureRow('client-figures')
  function paintFigures() {
    const cash = cashOf(ctx)
    const mine = invoicesFor(store, at.id)
    const now = clientsAt(store, todayOf(ctx)).get(at.id)
    const left = unbilled(store).filter((one) => one.client === at.id && worthBilling(one)).reduce((sum, one) => sum + one.sum, 0)
    const pays = payTime(store, mine)
    const bills = () => ctx.go('customer/' + at.id + '/invoices')
    figures.el.hidden = !mine.length && !left
    if (figures.el.hidden || !now) return
    figures.paint([
      { id: 'owes', label: 'Owes you', value: now.owes.mixed ? 'Several' : amount(now.owes.open, now.owes.currency || currencyOf(ctx)), line: now.owes.late > 0 ? (now.owes.late === now.owes.open ? 'it is late' : now.owes.mixed ? 'some of it is late' : amount(now.owes.late, now.owes.currency) + ' of it is late') : now.owes.open > 0 ? 'none of it is late' : 'nothing is open', tone: now.owes.late > 0 ? 'bad' : null, run: bills },
      { id: 'left', label: 'Not billed yet', value: cash(left), line: left ? 'before tax' : 'nothing is left', run: bills },
      { id: 'billed', label: 'Billed so far', value: cash(now.billed), line: mine.length ? count(mine.length, 'invoice', 'invoices') : 'no invoice yet', run: bills },
      { id: 'pays', label: 'They pay after', value: pays ? (pays.days ? count(pays.days, 'day', 'days') : 'Same day') : '\u2013', line: !pays ? 'no invoice is paid yet' : pays.after > 0 ? count(pays.after, 'day', 'days') + ' too late' : pays.after < 0 ? count(-pays.after, 'day', 'days') + ' before it is due' : 'on the last day', tone: pays && pays.after > 7 ? 'warn' : null },
    ])
  }
  return recordPage(ctx, at, {
    test: 'client-page',
    what: 'client',
    name: 'name',
    up: () => ({ label: 'Clients', path: 'sales/clients' }),
    mark: (rec) => markOf(ctx, rec),
    above: { el: figures.el, paint: paintFigures },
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
      { id: 'quotes', label: 'Quotes', state: () => ({ word: quotes().length ? String(quotes().length) : 'none' }), mount: mountQuotesOf },
      { id: 'invoices', label: 'Invoices', state: () => billsStep(ctx, at.id), mount: () => mountClientBills(ctx, at.id) },
      { id: 'emails', label: 'Emails', state: () => ({ word: mailsOf(store, { customer: at.id }).length ? String(mailsOf(store, { customer: at.id }).length) : 'none' }), mount: mountMails },
      { id: 'contacts', label: 'Contacts', state: () => ({ word: contactsOf(store, at.id).length ? count(contactsOf(store, at.id).length, 'person', 'people') : 'nobody yet' }), mount: mountContacts },
      { id: 'details', label: 'Details', state: () => ({ word: 'address, rate' }), mount: mountDetails },
      { id: 'activity', label: 'Activity', aside: true, mount: () => mountFeed(ctx, about) },
    ],
    first: () => 'projects',
    menu: (rec) => [{ label: 'Plan a follow-up', icon: 'calendar', test: 'client-follow', run: () => newFollowUp(ctx, about) }, ...clientMenu(ctx, rec)],
  })
}
