// What changes clients, projects and what is written down about them. Each function is one step of undo. A mistake is
// refused with a PlanfileError before anything is changed. `now` is handed in.
import { PlanfileError } from '../core/errors.js'
import { TYPES } from '../core/registry.js'
import { isOpenFollowUp } from './crm-read.js'
import { givenOut, isBack } from './paper-read.js'

const refuse = (message, info) => new PlanfileError('E_VALIDATION', message, info)
const live = (store, id, type) => {
  const rec = store.get(id)
  if (!rec || rec.type !== type) throw new PlanfileError('E_NOT_FOUND', 'it is not there any more', { id })
  return rec
}
/** What a picker gives: { id }, { create: 'a new name' } or null → the id of the client, made if need be. */
const clientId = (t, pick) => (!pick ? null : pick.create ? t.create('customer', { name: pick.create }) : pick.id)

export function addClient(store, { name, contact = null, email = null, phone = null, ...rest }) {
  if (!name) throw refuse('a client needs a name')
  return store.tx('Add client', (t) => {
    // With a person to talk to, the address is theirs. Without one it is that of the client
    const id = t.create('customer', { name, ...rest, ...(contact ? {} : { email, phone }) })
    if (contact) t.create('contact', { customer: id, name: contact, email, phone })
    return id
  })
}
export function addContact(store, client, { name, ...rest }) {
  if (!name) throw refuse('a contact needs a name')
  return store.tx('Add contact', (t) => t.create('contact', { customer: clientId(t, client), name, ...rest }))
}

/** Somebody asks for work. `client` as from a picker, `person`: a new contact there, `followUp`: a day. → its id */
export function addLead(store, { name, client = null, person = null, asked = null, expected = null, source = null, followUp = null }) {
  if (!name) throw refuse('a lead needs a name')
  return store.tx('Add lead', (t) => {
    const customer = clientId(t, client)
    const contact = person && customer ? t.create('contact', { customer, name: person }) : null
    const id = t.create('project', { name, customer, contact, state: 'lead', asked, expected, source })
    if (followUp) t.create('activity', { project: id, kind: 'follow-up', due: followUp })
    return id
  })
}

/** A project that is agreed. Without an amount it is billed by the hour, at the usual rate of its client. */
export function addWork(store, { name, client = null, billing = 'hourly', rate = null, price = null, budget = null, due = null }) {
  if (!name) throw refuse('a project needs a name')
  const known = client && client.id ? store.value(live(store, client.id, 'customer'), 'rate') : null
  const bill = billing === 'fixed' ? { billing, price } : { billing: 'hourly', rate: rate === null ? known : rate }
  return store.tx('Add project', (t) => t.create('project', { name, customer: clientId(t, client), budget, due, ...bill }))
}

/** A lead is won: work begins. The usual rate of the client comes along when nothing else was agreed. */
export function startWork(store, id) {
  const project = live(store, id, 'project')
  const client = store.value(project, 'customer') === null ? undefined : store.get(store.value(project, 'customer'))
  const rate = store.value(project, 'billing') === 'hourly' && store.value(project, 'rate') === null && client ? store.value(client, 'rate') : null
  store.tx('Start work', (t) => t.update(id, { state: 'open', archived: false, lost: null, ...(rate === null ? {} : { rate }) }))
}
export function finishProject(store, id) {
  live(store, id, 'project')
  store.tx('Finish project', (t) => t.update(id, { state: 'done', archived: true }))
}
export function reopenProject(store, id) {
  live(store, id, 'project')
  store.tx('Open project again', (t) => t.update(id, { state: 'open', archived: false, lost: null }))
}
export function backToLead(store, id) {
  live(store, id, 'project')
  store.tx('Back to the leads', (t) => t.update(id, { state: 'lead', archived: false, lost: null }))
}
/** A lead came to nothing. What was planned for it is settled with it. `again`: a day to ask once more. → how many were */
export function loseLead(store, id, { why = null, again = null } = {}, now) {
  live(store, id, 'project')
  const open = store.list('activity', { where: { project: id } }).filter((rec) => isOpenFollowUp(store, rec))
  store.tx('Lead lost', (t) => {
    t.update(id, { state: 'lost', archived: true, lost: why })
    for (const rec of open) t.update(rec.id, { done: true, at: new Date(now).toISOString() })
    if (again) t.create('activity', { project: id, kind: 'follow-up', text: 'Ask again', due: again })
  })
  return open.length
}
export function removeWork(store, id) {
  live(store, id, 'project')
  store.tx('Delete project', (t) => t.remove(id))
}

// ---- notes, calls and follow-ups ----

const target = (about) => (!about ? {} : about.type === 'project' ? { project: about.id } : { customer: about.id })

/** Write down what was said or done. */
export function addNote(store, about, { kind = 'note', text }, now) {
  if (!text) throw refuse('there is nothing to write down')
  return store.tx(kind === 'note' ? 'Add note' : 'Add ' + kind, (t) => t.create('activity', { ...target(about), kind, text, at: new Date(now).toISOString() }))
}
/** Plan the next step. */
export function addFollowUp(store, about, { text = null, due }) {
  if (!due) throw refuse('a follow-up needs a day')
  return store.tx('Add follow-up', (t) => t.create('activity', { ...target(about), kind: 'follow-up', text, due }))
}
export function setDone(store, id, done, now) {
  live(store, id, 'activity')
  store.tx(done ? 'Follow-up done' : 'Follow-up not done', (t) => t.update(id, { done, at: done ? new Date(now).toISOString() : null }))
}
export function removeNote(store, id) {
  live(store, id, 'activity')
  store.tx('Delete note', (t) => t.remove(id))
}

// ---- a client goes ----

const KEYS = ['id', 'type', 'c', 'pos', 'deleted']
/** Every field of a record that may be empty, emptied. What it was is then no longer in the file. */
const blank = (rec) => Object.fromEntries(Object.entries(TYPES[rec.type].fields).filter(([name, def]) => !KEYS.includes(name) && !def.required && rec[name] !== undefined).map(([name]) => [name, null]))

/**
 * Delete a client, with the contacts and what was written down about them. Their projects stay without a client, unless
 * `projects` is true. The time spent always stays, and so do the papers they were sent.
 * `erase`: somebody asked to be removed. A record that is only deleted is kept for some months, to be brought back. This
 * empties it first, also the specs and quotes they were sent, the emails and drafts of invoices, and takes the name out of the time
 * spent. Invoices and credit notes somebody has, and payments, stay: they are records of the business. Undo works until the page is closed, and then nothing
 * in this file knows it. Copies of the file elsewhere are not reached: the page says which there may be
 */
export function removeClient(store, id, { projects = false, erase = false } = {}) {
  live(store, id, 'customer')
  const theirs = store.list('project', { where: { customer: id } })
  const ids = new Set(theirs.map((rec) => rec.id))
  const papersOf = (project) => store.list('document', { where: { project } }).flatMap((doc) => [doc, ...store.children(doc.id, 'line')])
  const book = (rec) => rec.kind === 'invoice' || rec.kind === 'credit'
  const sent = store.list('version').filter((rec) => !book(rec) && (rec.customer === id || ids.has(rec.project))) // complete copies, with name and address
  const drafts = store.list('document', { where: { customer: id } }).filter((doc) => book(doc) && !givenOut(store, doc.id))
  const mails = (rec) => rec.customer === id || ids.has(rec.project) // what was written to them by email, with the address
  const gone = [
    ...store.children(id, 'contact'),
    ...(erase ? store.list('message').filter(mails) : []),
    ...store.list('activity').filter((rec) => store.value(rec, 'customer') === id || (projects && ids.has(store.value(rec, 'project')))),
    ...(projects ? theirs.concat(theirs.flatMap((rec) => [...store.children(rec.id, 'task'), ...papersOf(rec.id)])) : []),
    ...(erase ? sent.concat(drafts.flatMap((doc) => [doc, ...store.children(doc.id, 'line')])) : []),
  ]
  // An invoice that was taken back is nobody's: of it only the number stays. One that came after all is an invoice, also without its emails
  const backs = erase ? store.list('version').filter((rec) => rec.customer === id && store.value(rec, 'back')).map((rec) => [rec.id, isBack(store, rec)]) : []
  store.tx(erase ? 'Erase client' : 'Delete client', (t) => {
    for (const [one, gone] of backs) t.update(one, gone ? { title: null, customer: null, project: null, document: null, copy: null } : { back: null })
    if (erase) {
      // What was deleted before is still in the file, with all it said: it is brought back, emptied and deleted again.
      const was = (type, fits) => store.list(type, { deleted: true, orphans: true }).filter((rec) => rec.deleted === true && fits(rec))
      const oldWork = was('project', (rec) => rec.customer === id)
      const work = new Set([...oldWork.map((rec) => rec.id), ...(projects ? ids : [])])
      const old = [...oldWork, ...was('contact', (rec) => rec.customer === id), ...was('activity', (rec) => rec.customer === id || work.has(rec.project)), ...was('task', (rec) => work.has(rec.project)), ...was('message', (rec) => mails(rec) || work.has(rec.project)), ...was('repeat', (rec) => rec.customer === id), ...was('version', (rec) => !book(rec) && (rec.customer === id || work.has(rec.project)))]
      const papers = was('document', (rec) => rec.customer === id || work.has(rec.project))
      const sheets = new Set(papers.map((rec) => rec.id))
      old.push(...papers, ...was('line', (rec) => sheets.has(rec.document)))
      for (const rec of old) t.restore(rec.id)
      for (const rec of old) t.update(rec.id, blank(rec))
      for (const rec of old.reverse()) t.remove(rec.id)
      for (const rec of [store.get(id), ...gone]) t.update(rec.id, blank(rec))
      // The hours stay, without the name. An entry is theirs when its project is, or was before it was deleted. One whose
      // project nobody knows any more is told by the name it kept.
      const name = store.value(store.get(id), 'name')
      const known = (project) => !!store.get(project, { deleted: true })
      const times = [...store.list('time'), ...was('time', () => true)].filter((rec) => ids.has(rec.project) || work.has(rec.project) || (rec.customerName === name && !known(rec.project)))
      for (const rec of times) {
        const dead = rec.deleted === true
        if (dead) t.restore(rec.id)
        t.update(rec.id, { customerName: null, ...(dead || work.has(rec.project) ? { projectName: null, taskName: null, note: null } : {}) })
        if (dead) t.remove(rec.id)
      }
      // An expense stays, as the invoices do: books need it. It no longer names their project
      for (const rec of [...store.list('expense'), ...was('expense', () => true)].filter((one) => ids.has(one.project) || work.has(one.project))) {
        const dead = rec.deleted === true
        if (dead) t.restore(rec.id)
        if (dead || work.has(rec.project)) t.update(rec.id, { projectName: null, ...(dead ? { text: null } : {}) })
        if (dead) t.remove(rec.id)
      }
    }
    if (erase) for (const rec of [...sent, ...drafts, ...gone.filter((one) => one.type === 'message')]) t.remove(rec.id)
    // An invoice that comes again ends with them. It stays, without what it said: its hours are included, and nobody is to be billed for them
    for (const rec of store.list('repeat').filter((one) => one.customer === id)) {
      if (store.value(rec, 'through') === null) {
        if (erase) t.update(rec.id, blank(rec))
        t.remove(rec.id)
      } else t.update(rec.id, { customer: null, contact: null, until: store.value(rec, 'through'), ...(erase ? { title: null, lines: null } : {}) })
    }
    if (projects) for (const rec of theirs) t.remove(rec.id)
    else for (const rec of theirs) t.update(rec.id, { customer: null, contact: null })
    t.remove(id)
  })
}
