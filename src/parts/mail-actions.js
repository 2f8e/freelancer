// What changes emails. None of it can be undone: an email that went out is out, and Undo must not make it wait again.
import { PlanfileError } from '../core/errors.js'
import { attemptOf } from './mail-read.js'

const refuse = (message) => new PlanfileError('E_VALIDATION', message)
const iso = (now) => new Date(now).toISOString()
function live(store, id) {
  const rec = store.get(id)
  if (!rec || rec.type !== 'message') throw refuse('that email is not there any more')
  return rec
}
const change = (store, label, id, fields) => store.tx(label, (t) => t.update(id, fields), { final: true })

/** Write an email down in the same step as the version it brings, or in one of its own (`keepMail`). → its id */
export function putMail(t, store, versionId, mail, { device, now }) {
  const version = t.get(versionId)
  const copy = store.value(version, 'copy')
  const projects = Array.from(new Set((copy.items || []).map((one) => one.project).filter(Boolean)))
  return t.create('message', {
    kind: mail.kind || 'paper', version: versionId, document: store.value(version, 'document'), customer: store.value(version, 'customer'), project: store.value(version, 'project') || (projects.length === 1 && store.get(projects[0]) ? projects[0] : null),
    toName: mail.toName || null, to: mail.to, cc: mail.cc || null, subject: mail.subject || null, text: mail.text || null, state: 'waiting', device: device.id, deviceName: device.name, at: iso(now), attempt: 1,
  })
}
export const keepMail = (store, versionId, mail, how) => store.tx('Write email', (t) => putMail(t, store, versionId, mail, how), { final: true })

/** It is about to go out. From here on it counts as sent or not known, until an answer is there. */
export const beginMail = (store, id, now) => change(store, 'Send email', id, { tried: attemptOf(store, live(store, id)), triedAt: iso(now) })
/** What became of it. `said`: { state: 'sent' | 'failed' | 'unsure', service, answer, at } */
export function settleMail(store, id, said) {
  const rec = live(store, id)
  if (store.value(rec, 'state') === 'sent') return
  change(store, said.state === 'sent' ? 'Email sent' : 'Email not sent', id, { state: said.state, service: said.service || null, answer: said.answer || null, ...(said.state === 'sent' ? { doneAt: iso(said.at) } : {}) })
}
/** Somebody wants it sent once more, or from this device instead, perhaps with other words. */
export function askAgain(store, id, { device, now, mail = null }) {
  const rec = live(store, id)
  if (store.value(rec, 'state') === 'sent') throw refuse('it was sent already')
  change(store, 'Send email again', id, { ...(mail ? { to: mail.to, toName: mail.toName || null, cc: mail.cc || null, subject: mail.subject || null, text: mail.text || null } : {}), state: 'waiting', attempt: attemptOf(store, rec) + 1, device: device.id, deviceName: device.name, at: iso(now), answer: null })
}
export const cancelMail = (store, id) => change(store, 'Cancel email', live(store, id).id, { state: 'cancelled' })
/** They said that it came. */
export const arrivedMail = (store, id, now) => settleMail(store, id, { state: 'sent', service: null, answer: 'You said that it arrived', at: now })
