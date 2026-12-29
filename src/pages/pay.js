// Paying online as somebody uses it (docs/app/DESIGN.md, section 7): the tick in the window that sends an invoice, the card on its page, and
// the line in Settings. What asks the service is pay-out.js.
import { invoiceOf } from '../parts/bill-read.js'
import { hasPlace, linkOf, openOn, paidOnline, placed, unplaced } from '../parts/pay.js'
import { amount } from '../parts/time-words.js'
import { button, h } from '../shell/dom.js'
import { connectPay } from './pay-out.js'

const after = (run) => setTimeout(function later() {
  run() // once the window is gone
}, 0)
const LINE = 'You can pay online: [link]'

/**
 * For the window that sends an invoice. `cents`: what is open; `version`: when it is out already; `paper`: whether a PDF or a print goes out with
 * it for the first time; `was`: the email it begins with; `close()` closes the window.
 * → { on: whether there can be a link, fields, told(now, byMail), text(now, text): what is written down, wanted(now) }
 */
export function payPart(ctx, { cents, currency, version = null, paper = false, was = null, close }) {
  const { pay } = ctx.hooks
  const why = pay.cannot(cents, currency)
  const on = !!pay.ready() && cents > 0 && !why
  const there = version ? linkOf(ctx.store, version) : null
  const old = version ? ctx.store.value(version, 'payLink') : null // an email that did not go out may have it in its text
  const goes = (now, byMail) => byMail || (paper && ['pdf', 'print'].includes(now.how))
  const words = h('p', { class: 'fl-dim', test: 'pay-hint' }, why || 'They could pay it online by card, with a link of Stripe on the invoice and in the email.')
  const hint = h('div', { class: 'pf-stack' }, words, !why && h('div', null, button('Let them pay online\u2026', { class: 'pf-btn', test: 'pay-connect', onclick: () => {
    close()
    after(() => connectPay(ctx))
  } })))
  return {
    on, there,
    /** `byMail(now)`: whether the app sends it */
    fields: (byMail) => (cents <= 0 ? [] : on ? [{ id: 'pay', label: 'With a link to pay it online', kind: 'check', value: was ? was.pay === true : true, when: (now) => goes(now, byMail(now)) }] : [{ id: 'payhint', kind: 'own', el: hint, paint() {}, when: (now) => goes(now, byMail(now)) }]),
    told: (now, byMail) => (now.how === 'copy' ? (hasPlace(now.text) ? 'The line with [link] is left out: make a payment link on the page of the invoice first.' : '') : now.pay && goes(now, byMail) && !there ? (byMail ? 'The link takes the place of [link] when it leaves.' : 'The link is made now.') : ''),
    /** What the email says, with a place for the address or without a word of it. */
    text(now, before) {
      const text = old && old !== there ? placed(before, '[link]', old) : before
      if (!now.pay || !on) return unplaced(text, there)
      const full = hasPlace(text) || (there && String(text || '').includes(there)) ? text : (text || '') + '\n\n' + LINE
      return there ? placed(full, there) : full
    },
  }
}
/** A PDF or a print goes out now, with the link on it. → '' or the words that say that there is none, and why */
export async function linkOnPaper(ctx, versionId) {
  const got = await ctx.hooks.pay.make(versionId, { paper: true, again: true })
  return got.link || got.none ? '' : ' It has no link to pay online: ' + got.why + '.'
}

/** The card on the page of an invoice that is out: { el, paint() }. */
export function payCard(ctx, docId) {
  const { store } = ctx
  const { pay } = ctx.hooks
  const last = () => (invoiceOf(store, docId) || {}).last || null
  const text = h('p', { class: 'fl-dim', test: 'pay-words' })
  const link = h('p', { class: 'fl-pay-link', test: 'pay-link' })
  const how = h('p', { class: 'fl-dim', test: 'pay-how', role: 'status' })
  const act = (label, run) => () => ctx.act(label, run)
  const connect = button('Connect Stripe\u2026', { class: 'pf-btn', test: 'pay-card-connect', onclick: () => connectPay(ctx) })
  const make = button('Make a payment link', { class: 'pf-btn', test: 'pay-make', icon: 'plus', onclick: act('Payment link', async () => {
    const got = await pay.make(last().id, { again: true })
    if (got.why) throw new Error(got.why)
  }) })
  const copy = button('Copy the link', { class: 'pf-btn', test: 'pay-copy', onclick: act('Copy the link', async () => {
    try {
      await window.navigator.clipboard.writeText(link.textContent)
    } catch (err) {
      throw new Error('the browser does not allow copying. Select the link and press Ctrl+C.')
    }
    ctx.layers.toast('Copied. Paste it wherever they read it.', { key: 'pay' })
  }) })
  const ask = button('Ask Stripe now', { class: 'pf-btn', test: 'pay-ask', onclick: act('Ask Stripe', () => pay.look()) })
  const off = button('Switch it off', { class: 'pf-btn', test: 'pay-off', onclick: act('Switch the link off', () => pay.off(last().id)) })
  const el = h('section', { class: 'pf-card', test: 'pay-card' }, h('h2', null, 'Pay online'), text, link, how, h('div', { class: 'fl-adds' }, connect, make, copy, ask, off))
  const put = (node, words) => {
    node.hidden = !words
    if (node.textContent !== words) node.textContent = words
  }
  return { el, paint() {
    const version = last()
    const cents = version ? openOn(store, version) : 0
    const currency = version ? store.value(version, 'copy').currency : 'USD'
    const live = version && linkOf(store, version)
    const stale = !!version && !live && !!store.value(version, 'payId') && !store.value(version, 'payOff')
    const [service, cannot] = [pay.ready(), pay.cannot(cents, currency)]
    const { asked, why } = version ? pay.state(version.id) : { asked: 0, why: '' }
    const paid = paidOnline(store, docId)
    el.hidden = !version || (!live && !stale && !(cents > 0 && !ctx.frozen()) && !paid)
    if (el.hidden) return
    const cash = amount(cents, currency)
    put(text, live ? 'With this link they can pay the ' + cash + ', once.' + (live.includes('/test_') ? ' It is one of Stripe\u2019s test mode: no money moves.' : '')
      : stale ? 'Its link is for ' + amount(store.value(version, 'payCents') || 0, currency) + ', and that is not what is open any more. It is being switched off.'
        : cents <= 0 ? 'They paid online. Stripe keeps a fee of each payment: enter it as an expense when you see how much it was.'
          : !service ? 'With Stripe they could pay it by card, and it would say so here by itself.' : cannot || 'With a link they can pay it by card. You can copy it into a message.')
    put(link, live || '')
    const at = asked ? new Date(asked).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''
    put(how, !live && !stale ? '' : !service ? 'Stripe is not connected in this browser, so nobody sees here whether they paid.' : pay.busy() ? 'Asking Stripe\u2026' : why ? 'That did not work: ' + why + '.' : at && live ? 'Not paid yet, Stripe said at ' + at + '. A bank debit can take days.' : live ? 'The app asks Stripe by itself while it is open.' : '')
    const can = !ctx.frozen()
    connect.hidden = !can || !!service
    make.hidden = !can || !service || !!live || stale || cents <= 0 || !!cannot
    copy.hidden = !live
    ask.hidden = !can || !service || !(live || stale)
    off.hidden = !can || !service || !live
  } }
}

/** The line in Settings, Business, below "How to pay": { el, paint() } */
export function paySetting(ctx) {
  const words = h('span', { test: 'set-biz-pay' })
  const go = button('', { class: 'pf-btn', test: 'set-biz-pay-go', onclick: () => connectPay(ctx) })
  return { el: h('div', { class: 'fl-line-from' }, words, go), paint() {
    const service = ctx.hooks.pay.ready()
    words.textContent = service ? 'Clients can pay online, with ' + service.name + '.' : 'Clients could pay online by card, with Stripe.'
    go.textContent = service ? 'Change\u2026' : 'Connect Stripe\u2026'
  } }
}
