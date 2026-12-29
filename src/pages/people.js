// Whom a project is for, to be looked up and put right wherever somebody is: on its steps and on its papers; and the people one
// talks to there, beside the page.
import { clientOf, contactOf, contactsOf, nameOf } from '../parts/crm-read.js'
import { button, h } from '../shell/dom.js'
import { createList } from '../shell/listpage.js'
import { initials } from '../shell/pieces.js'
import { pickButton } from '../shell/picker.js'
import { openContact } from './feed.js'
import { clientOptions, newContact } from './make.js'

/** The client and the contact of a project. → { el, paint() } */
export function mountPeople(ctx, projectId) {
  const { store } = ctx
  const rec = () => store.get(projectId())
  const client = pickButton(ctx, {
    test: 'project-client', label: 'Client', placeholder: 'Choose, or type a new name', none: 'No client', options: () => clientOptions(ctx), create: (text) => 'New client \u201c' + text + '\u201d',
    text: () => (rec() && clientOf(store, rec()) ? nameOf(store, clientOf(store, rec())) : 'Choose a client'),
    onPick: (value) => ctx.act('Change client', () => store.tx('Change client', (t) => t.update(projectId(), { customer: !value ? null : value.create ? t.create('customer', { name: value.create }) : value.id, contact: null }))),
  })
  const contact = pickButton(ctx, {
    test: 'project-contact', label: 'Contact', placeholder: 'Choose, or type a new name',
    options: () => (rec() && clientOf(store, rec()) ? contactsOf(store, clientOf(store, rec()).id).map((one) => ({ id: one.id, label: nameOf(store, one), line: store.value(one, 'role') || '' })) : []),
    create: (text) => 'New contact \u201c' + text + '\u201d',
    text: () => (rec() && contactOf(store, rec()) ? nameOf(store, contactOf(store, rec())) : 'Choose a contact'),
    onPick: (value) => ctx.act('Change contact', () => value && store.tx('Change contact', (t) => t.update(projectId(), { contact: value.create ? t.create('contact', { customer: clientOf(store, rec()).id, name: value.create }) : value.id }))),
  })
  const el = h('div', { class: 'pf-pair' }, client.el, contact.el)
  return {
    el,
    paint() {
      const has = !!rec() && !!clientOf(store, rec())
      el.hidden = !rec()
      client.paint()
      contact.paint()
      contact.el.hidden = !has
    },
  }
}

/** Who is there at the client of a project, the one of this project first: a press shows and changes how to reach them. → { el, paint() } */
export function mountReach(ctx, projectId) {
  const { store } = ctx
  const client = () => clientOf(store, store.get(projectId))
  const list = createList(ctx, {
    test: 'project-people',
    read() {
      const main = contactOf(store, store.get(projectId))
      const all = client() ? contactsOf(store, client().id) : []
      return { groups: [{ id: 'all', rows: [...all.filter((rec) => rec === main), ...all.filter((rec) => rec !== main)].map((rec) => ({
        id: rec.id, title: nameOf(store, rec), mark: { text: initials(nameOf(store, rec)), colour: 'gray' }, line: store.value(rec, 'role') || '', facts: [store.value(rec, 'phone'), store.value(rec, 'email')], open: () => openContact(ctx, rec.id),
      })) }] }
    },
    empty: () => ({ text: 'Whom do you talk to there?' }),
  })
  const add = button('Add contact', { class: 'pf-btn', test: 'people-add', icon: 'plus', onclick: () => newContact(ctx, client().id) })
  const el = h('section', { class: 'fl-people', 'aria-label': 'People' }, h('header', { class: 'pf-group-head' }, h('h2', null, 'People'), add), list.el)
  return { el, paint() {
    el.hidden = !client()
    add.hidden = ctx.frozen()
    if (!el.hidden) list.paint()
  } }
}
