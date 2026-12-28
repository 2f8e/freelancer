// Whom a project is for, to be looked up and put right wherever somebody is: on its steps and on its papers.
import { clientOf, contactOf, contactsOf, nameOf } from '../parts/crm-read.js'
import { h } from '../shell/dom.js'
import { pickButton } from '../shell/picker.js'
import { clientOptions } from './make.js'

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
