// "Pay now" (docs/app/DESIGN.md, section 7): a page of a payment service where one invoice can be paid, as it is kept on the version
// they have. Pure but for the four functions at the end. Who asks the service, and when, is pay-out.js.
//
// One link is for exactly what was open when it was made. As soon as something else is open, it is stale, and is switched off.
import { PlanfileError } from '../core/errors.js'
import { invoiceOf } from './bill-read.js'

/** So long after a link was switched off somebody could still have paid with it: a bank debit takes days. */
const LATE_MS = 15 * 86400000
const paperOf = (store, version) => store.value(version, 'document') || version.id
const words = (text) => String(text || '').split(' ').filter(Boolean)

/** The copy of a paper with the address where it is paid, above "How to pay". Without one it is the copy itself. */
export function withLink(copy, link) {
  if (!link) return copy
  const blocks = copy.paper.blocks.slice()
  blocks.splice(blocks.length - (copy.howToPay ? 2 : 0), 0, { kind: 'pay', text: 'Pay online', link })
  return { ...copy, paper: { ...copy.paper, blocks } }
}
/** What they have, or get: the copy of a version, and the link that stood on it when it left. */
export const paperCopy = (store, version) => withLink(store.value(version, 'copy'), store.value(version, 'payOn'))

/** What a link for this version would be for, in cents: what is open. 0 when nothing is, or when it is not the one invoice that counts. */
export function openOn(store, version) {
  const one = store.value(version, 'kind') === 'invoice' ? invoiceOf(store, paperOf(store, version)) : null
  return one && one.standing.length === 1 && one.standing[0].id === version.id ? Math.max(0, one.open) : 0
}
/** The link somebody can pay with, when it is for what is open, else null. */
export function linkOf(store, version) {
  const v = (field) => store.value(version, field)
  return v('payId') && !v('payOff') && v('payCents') === openOn(store, version) ? v('payLink') : null
}
/** Links that still work at the service, though something else is open now. Those of an erased client are among them. */
export const staleLinks = (store) => store.list('version').filter((one) => store.value(one, 'payId') && !store.value(one, 'payOff') && !linkOf(store, one))
const markOf = (id) => 'stripe ' + id
/** The links with which somebody may have paid, and nobody entered it: [{ version, id }]. */
export function linksToAsk(store, now) {
  const done = new Set(store.list('payment').map((one) => store.value(one, 'origin')))
  return store.list('version').flatMap((one) => {
    const off = Date.parse(store.value(one, 'payOff') || '')
    if (off && now - off > LATE_MS) return []
    return [store.value(one, 'payId'), ...words(store.value(one, 'payWas'))].filter((id) => id && !done.has(markOf(id))).map((id) => ({ version: one.id, id }))
  })
}
/** Whether money came in through a link, and with it a fee. */
export const paidOnline = (store, docId) => ((invoiceOf(store, docId) || {}).payments || []).some((one) => String(store.value(one, 'origin') || '').startsWith(markOf('')))

// ---- in an email ----

const PLACE = '[link]' // stands for the address until there is one
export const hasPlace = (text) => String(text || '').includes(PLACE)
/** `old`: an address that stands there from a try before. */
export const placed = (text, link, old = null) => [PLACE, old].filter(Boolean).reduce((all, one) => all.split(one).join(link), String(text || ''))
/** The text without the lines that speak of a link. */
export function unplaced(text, old = null) {
  const speaks = (line) => [PLACE, old].some((one) => one && line.includes(one))
  return speaks(String(text || '')) ? text.split('\n').filter((line) => !speaks(line)).join('\n').replace(/\n{3,}/g, '\n\n').trim() : text
}

// ---- what changes something. None of it is undone: the link is there, and the money came ----

const live = (store, id) => {
  const rec = store.get(id)
  if (!rec || rec.type !== 'version') throw new PlanfileError('E_NOT_FOUND', 'that invoice is not there any more', { id })
  return rec
}
/** There is a link: { id, url, cents }. `paper`: the paper goes out now and says so; one that somebody has stays as it is. */
export function keepLink(store, versionId, { id, url, cents }, paper = false) {
  const version = live(store, versionId)
  const was = store.value(version, 'payId')
  const before = [...words(store.value(version, 'payWas')), ...(was && was !== id ? [was] : [])].join(' ')
  store.tx('Payment link', (t) => t.update(versionId, { payId: id, payLink: url, payCents: cents, payOff: null, ...(before ? { payWas: before } : {}), ...(paper ? { payOn: url } : {}) }), { final: [versionId] })
}
/** The paper goes out with the link that is there already. */
export const putOnPaper = (store, versionId) => store.tx('Payment link', (t) => t.update(versionId, { payOn: store.value(live(store, versionId), 'payLink') }), { final: [versionId] })
/** Nobody can pay with it any more. */
export const linkIsOff = (store, versionId, now) => store.tx('Payment link off', (t) => t.update(live(store, versionId).id, { payOff: new Date(now).toISOString() }), { final: [versionId] })
/**
 * Somebody paid: `paid` of the service, [{ id, cents, currency, day }], for the link `linkId`. The id of a payment comes from that of the service,
 * so two devices write the same one, and one that was deleted does not come back. → { cents: what is new, foreign: whether something is in
 * another currency, which nobody can enter but a person }
 */
export function takePaid(store, versionId, linkId, paid, now) {
  const version = live(store, versionId)
  const currency = (store.value(version, 'copy') || {}).currency
  const mine = paid.filter((one) => !currency || one.currency === currency)
  let cents = 0
  if (mine.length > 0) store.tx('Paid online', (t) => {
    for (const one of mine) {
      try {
        t.create('payment', { document: paperOf(store, version), day: one.day, amount: one.cents, way: 'Stripe', origin: markOf(linkId) }, { id: 'y_' + one.id.replace(/\W/g, '').slice(-36) })
        cents += one.cents
      } catch (err) {
        if (err.code !== 'E_EXISTS') throw err
      }
    }
    if (store.value(version, 'payId') === linkId && !store.value(version, 'payOff')) t.update(versionId, { payOff: new Date(now).toISOString() }) // it is for one payment
  }, { final: [versionId] })
  return { cents, foreign: mine.length < paid.length }
}
