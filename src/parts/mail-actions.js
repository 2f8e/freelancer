// What changes emails. None of it can be undone: an email that went out is out, and Undo must not make it wait again.
import { PlanfileError } from '../core/errors.js'
import { attemptOf } from './mail-read.js'
import { isBack } from './paper-read.js'
import { placed, unplaced } from './pay.js'

const refuse = (message) => new PlanfileError('E_VALIDATION', message)
const iso = (now) => new Date(now).toISOString()
function live(store, id) {
  const rec = store.get(id)
  if (!rec || rec.type !== 'message') throw refuse('that email is not there any more')
  return rec
}
/** The version an email brings, when it still can. */
function standing(store, version) {
  if (version && isBack(store, version)) throw refuse('this invoice was taken back. Send the draft, it gets a new number')
  return version
}
const change = (store, label, id, fields) => store.tx(label, (t) => t.update(id, fields), { final: true })

/** Write an email down in the same step as the version it brings, or in one of its own (`keepMail`). → its id */
export function putMail(t, store, versionId, mail, { device, now }) {
  const version = standing(store, t.get(versionId))
  const copy = store.value(version, 'copy')
  const projects = Array.from(new Set((copy.items || []).map((one) => one.project).filter(Boolean)))
  return t.create('message', {
    kind: mail.kind || 'paper', version: versionId, document: store.value(version, 'document'), customer: store.value(version, 'customer'), project: store.value(version, 'project') || (projects.length === 1 && store.get(projects[0]) ? projects[0] : null),
    toName: mail.toName || null, to: mail.to, cc: mail.cc || null, subject: mail.subject || null, text: mail.text || null, state: 'waiting', device: device.id, deviceName: device.name, at: iso(now), attempt: 1, pay: mail.pay === true,
  })
}
export const keepMail = (store, versionId, mail, how) => store.tx('Write email', (t) => putMail(t, store, versionId, mail, how), { final: true })

/** The address where it can be paid takes its place in the text; without one the email leaves without a word of it. `old`: the
 * address of an earlier try. */
export function linkMail(store, id, link, old = null) {
  const text = store.value(live(store, id), 'text')
  change(store, link ? 'Payment link' : 'Email without a payment link', id, link ? { text: placed(text, link, old) } : { text: unplaced(text, old), pay: false })
}
/** It is about to go out. From here on it counts as sent or not known, until an answer is there. */
export const beginMail = (store, id, now) => change(store, 'Send email', id, { tried: attemptOf(store, live(store, id)), triedAt: iso(now), doubt: store.value(live(store, id), 'doubt') || attemptOf(store, live(store, id)) })
/** What became of it. `said`: { state: 'sent' | 'failed' | 'unsure', service, answer, at } */
export function settleMail(store, id, said) {
  const rec = live(store, id)
  if (store.value(rec, 'state') === 'sent') return
  // Refused is only this try: when nobody knows about an earlier one, that stays so
  const [doubt, n] = [store.value(rec, 'doubt'), attemptOf(store, rec)]
  const left = said.state === 'failed' ? (doubt > 0 && doubt < n ? doubt : 0) : doubt || n
  change(store, said.state === 'sent' ? 'Email sent' : 'Email not sent', id, { doubt: left, state: said.state, service: said.service || null, answer: said.answer || null, ...(said.state === 'sent' ? { doneAt: iso(said.at) } : {}) })
}
/** Somebody wants it sent once more, or from this device instead, perhaps with other words. */
export function askAgain(store, id, { device, now, mail = null }) {
  const rec = live(store, id)
  if (store.value(rec, 'state') === 'sent') throw refuse('it was sent already')
  standing(store, store.get(store.value(rec, 'version') || '-'))
  change(store, 'Send email again', id, { ...(mail ? { to: mail.to, toName: mail.toName || null, cc: mail.cc || null, subject: mail.subject || null, text: mail.text || null, pay: mail.pay === true } : {}), state: 'waiting', attempt: attemptOf(store, rec) + 1, device: device.id, deviceName: device.name, at: iso(now), answer: null })
}
export const cancelMail = (store, id) => change(store, 'Cancel email', live(store, id).id, { state: 'cancelled' })
/** They said that it came. */
export const arrivedMail = (store, id, now) => settleMail(store, id, { state: 'sent', service: null, answer: 'You said that it arrived', at: now })
/** A version was given to them without an email: from then on they may have it. */
export const handedOver = (store, versionId, now) => store.tx('Hand over', (t) => t.update(versionId, { handed: iso(now) }), { final: true })
