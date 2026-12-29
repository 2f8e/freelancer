// The windows for something new, and for the few things that ask before they are done. They are opened by "New" in the
// bar, by the buttons of the pages and of empty lists: always the same window, with what is known already filled in.
import { addClient, addContact, addFollowUp, addLead, addNote, addWork, loseLead, removeClient } from '../parts/crm-actions.js'
import { clientOf, clientsByUse, contactsOf, nameOf, projectsIn, tracesOf } from '../parts/crm-read.js'
import { dayWords } from '../parts/time-days.js'
import { openForm, openMessage } from '../shell/forms.js'
import { aboutLine, daySmart, emailSmart } from './common.js'
import { budgetSmart, count, moneySmart, todayOf } from './time-common.js'
import { saidOf, sourceField } from './sources.js'

/** The client a new thing is for: the one on show, or that of the project on show. */
function clientAbout(ctx, about) {
  const rec = about && ctx.store.get(about.id)
  const client = !rec ? null : rec.type === 'customer' ? rec : rec.type === 'project' ? clientOf(ctx.store, rec) : null
  return client && { id: client.id, label: nameOf(ctx.store, client) }
}
export const clientOptions = (ctx) => clientsByUse(ctx.store).map((rec) => {
  const [contact] = contactsOf(ctx.store, rec.id)
  return { id: rec.id, label: nameOf(ctx.store, rec), line: contact ? ctx.store.value(contact, 'name') || '' : '' }
})
const clientField = (ctx, about, more = {}) => ({ id: 'client', label: 'Client', kind: 'pick', placeholder: 'Choose, or type a new name', value: clientAbout(ctx, about), options: () => clientOptions(ctx), create: (text) => 'New client \u201c' + text + '\u201d', ...more })

export function newLead(ctx, about) {
  openForm(ctx, {
    test: 'new-lead', title: 'New lead', submit: 'Add lead', intro: 'Somebody asked about work. Write down who and what.',
    fields: [
      { id: 'name', label: 'What is it about?', placeholder: 'Online shop', required: 'Give it a name, such as \u201cOnline shop\u201d.' },
      clientField(ctx, about),
      { id: 'followUp', label: 'Get back to them on', kind: 'smart', ...daySmart(ctx) },
      { id: 'person', label: 'Contact person', more: true, when: (now) => !!now.client },
      { id: 'asked', label: 'What they asked for', kind: 'long', more: true },
      { id: 'expected', label: 'What it could be worth', kind: 'smart', more: true, ...moneySmart(ctx) },
      sourceField(ctx),
    ],
    run: (values) => 'project/' + addLead(ctx.store, { ...values, source: saidOf(values.source) }),
  })
}

export function newProject(ctx, about) {
  openForm(ctx, {
    test: 'new-project', title: 'New project', submit: 'Add project',
    fields: [
      { id: 'name', label: 'Name', placeholder: 'Online shop', required: 'A project needs a name.' },
      clientField(ctx, about),
      { id: 'billing', label: 'Billed', kind: 'choice', value: 'hourly', options: [{ id: 'hourly', label: 'By the hour' }, { id: 'fixed', label: 'Fixed price' }] },
      { id: 'rate', label: 'Rate per hour', kind: 'smart', when: (now) => now.billing === 'hourly', ...moneySmart(ctx) },
      { id: 'price', label: 'Price', kind: 'smart', when: (now) => now.billing === 'fixed', ...moneySmart(ctx) },
      { id: 'due', label: 'Finish by', kind: 'smart', ...daySmart(ctx) },
      { id: 'budget', label: 'Time it may take', kind: 'smart', more: true, ...budgetSmart(ctx) },
    ],
    run: (values) => 'project/' + addWork(ctx.store, values),
  })
}

export function newClient(ctx) {
  openForm(ctx, {
    test: 'new-client', title: 'New client', submit: 'Add client',
    fields: [
      { id: 'name', label: 'Company or person', required: 'A client needs a name.' },
      { id: 'contact', label: 'Contact person' },
      { id: 'email', label: 'Email', kind: 'smart', ...emailSmart },
      { id: 'phone', label: 'Phone', type: 'tel' },
      { id: 'address', label: 'Address', kind: 'long', more: true },
      { id: 'website', label: 'Website', more: true },
      sourceField(ctx),
    ],
    run: (values) => 'customer/' + addClient(ctx.store, { ...values, source: saidOf(values.source) }),
  })
}

export function newContact(ctx, clientId) {
  openForm(ctx, {
    test: 'new-contact', title: 'New contact', submit: 'Add contact',
    fields: [
      { id: 'name', label: 'Name', required: 'A contact needs a name.' },
      { id: 'role', label: 'Role', placeholder: 'Owner, accounting\u2026' },
      { id: 'email', label: 'Email', kind: 'smart', ...emailSmart },
      { id: 'phone', label: 'Phone', type: 'tel' },
    ],
    run: (values) => void addContact(ctx.store, { id: clientId }, values),
  })
}

/** What a note or a follow-up is about. From a page of a project or client it is that one, and can be changed. */
function aboutField(ctx, about) {
  const { store } = ctx
  const rec = about && store.get(about.id)
  const options = () => [...projectsIn(store, 'lead', 'open'), ...clientsByUse(store), ...projectsIn(store, 'done', 'lost')].map((one) => ({ id: one.id, label: nameOf(store, one), line: aboutLine(ctx, one) }))
  return { id: 'about', label: 'About', kind: 'pick', placeholder: 'A project or a client', value: rec ? { id: rec.id, label: nameOf(store, rec) } : null, options, none: 'Nothing in particular' }
}
const chosen = (ctx, pick) => {
  const rec = pick && ctx.store.get(pick.id)
  return rec ? { type: rec.type, id: rec.id } : null
}

export function newNote(ctx, about) {
  openForm(ctx, {
    test: 'new-note', title: 'New note', submit: 'Add note',
    fields: [
      { id: 'text', label: 'What was said or done?', kind: 'long', required: 'There is nothing to write down yet.' },
      { id: 'kind', label: 'It was a', kind: 'choice', value: 'note', options: [{ id: 'note', label: 'Note' }, { id: 'call', label: 'Call' }, { id: 'meeting', label: 'Meeting' }] },
      aboutField(ctx, about),
    ],
    run({ text, kind, about: pick }) {
      addNote(ctx.store, chosen(ctx, pick), { kind, text }, ctx.now())
      ctx.sayUndo('Written down' + (pick ? ' for ' + pick.label : ''), 'note')
    },
  })
}

export function newFollowUp(ctx, about) {
  openForm(ctx, {
    test: 'new-follow', title: 'New follow-up', submit: 'Plan it', intro: 'It stands on Home when the day has come.',
    fields: [
      { id: 'text', label: 'What is the next step?', placeholder: 'Call Anna about the price' },
      { id: 'due', label: 'When?', kind: 'smart', required: 'Say when, such as \u201ctomorrow\u201d or \u201cfri\u201d.', ...daySmart(ctx) },
      aboutField(ctx, about),
    ],
    run({ text, due, about: pick }) {
      addFollowUp(ctx.store, chosen(ctx, pick), { text, due })
      ctx.sayUndo('Planned for ' + dayWords(due, todayOf(ctx)), 'note')
    },
  })
}

export function loseIt(ctx, id) {
  openForm(ctx, {
    test: 'lose', title: 'It came to nothing', submit: 'Mark as lost', intro: 'It moves to Done, where it can be looked up and opened again.',
    fields: [
      { id: 'why', label: 'Why?', placeholder: 'Too expensive, no time, no answer\u2026' },
      { id: 'again', label: 'Ask again on', kind: 'smart', ...daySmart(ctx) },
    ],
    run(values) {
      const settled = loseLead(ctx.store, id, values, ctx.now())
      ctx.sayUndo('Marked as lost' + (settled ? ', and ' + count(settled, 'follow-up', 'follow-ups') + ' settled' : ''), 'project')
    },
  })
}

/** Deleting a client says first what goes along and what stays. Somebody who asked to be removed can be erased. */
export function deleteClient(ctx, id) {
  const { store } = ctx
  const name = nameOf(store, store.get(id))
  const { projects, contacts, notes, times, expenses, boards, sent, invoices } = tracesOf(store, id)
  const along = [contacts && count(contacts, 'contact', 'contacts'), notes && count(notes, 'note', 'notes')].filter(Boolean).join(' and ')
  const stays = [projects && count(projects, 'project', 'projects'), boards && count(boards, 'board', 'boards'), times && count(times, 'time entry', 'time entries'), expenses && count(expenses, 'expense', 'expenses'), sent && count(sent, 'paper they were given', 'papers they were given'), invoices && count(invoices, 'invoice', 'invoices') + ' with what was paid'].filter(Boolean).join(' and ')
  openForm(ctx, {
    test: 'delete-client', title: 'Delete ' + name + '?', submit: 'Delete client',
    intro: [along && 'Deleted along with it: ' + along + '.', stays && 'What stays, without a client: ' + stays + '.', 'It can be brought back with Undo.'].filter(Boolean).join(' '),
    fields: [
      ...(projects ? [{ id: 'projects', label: 'Also delete ' + (projects === 1 ? 'the project' : 'the ' + projects + ' projects') + '. ' + ['The time spent', expenses && 'expenses', boards && 'boards'].filter(Boolean).join(' and ') + (expenses || boards ? ' stay' : ' stays'), kind: 'check' }] : []),
      { id: 'erase', label: 'Erase everything about them, because they asked to be removed' + (invoices ? '. Invoices stay: your books need them' : ''), kind: 'check' },
    ],
    run({ projects: also = false, erase }) {
      removeClient(store, id, { projects: also, erase })
      if (erase) erased(ctx, name, projects > 0 && !also, invoices > 0)
      else ctx.sayUndo('Client deleted', 'client')
      return 'sales/clients'
    },
  })
}

/** After erasing: what this page cannot reach, and where that is. */
const erased = (ctx, name, projectsStay, invoicesStay) => openMessage(ctx, {
  test: 'erased',
  title: name + ' is erased here',
  text: 'Undo brings them back until this page is closed. After that, this file does not know them any more. Older copies may:',
  points: [
    'Earlier states in Settings, History, in this browser and on your other computers',
    'Other computers and online storages, until they have taken over this change',
    'Backups, and files you copied or sent to somebody',
    ...(projectsStay ? ['Their projects, which you kept: names and notes in them may mention somebody'] : []),
    'Cards on boards, and the time spent on them, where a name may have been written',
    ...(invoicesStay ? ['Invoices they were given, with the name and address on them: they are part of your books'] : []),
  ],
  action: { label: 'Open History', icon: 'history', test: 'erased-history', run: () => ctx.hooks.openSettings('history') },
})
