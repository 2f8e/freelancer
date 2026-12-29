// Links to pay an invoice online, as the service has them (docs/app/DESIGN.md, section 7): one is made when an invoice leaves or somebody
// asks for it, the service is asked whether it was paid, and a link that is for too much or too little is switched off. There is no server
// it could call, so the app asks while it is open. ctx.hooks.pay is what the pages use: see mountPay.
import { KIND } from '../parts/paper-copy.js'
import { amount } from '../parts/time-words.js'
import { keepLink, linkIsOff, linkOf, linksToAsk, openOn, putOnPaper, staleLinks, takePaid } from '../parts/pay.js'

const GROUP = 'Payments'
const FIRST_MS = 4000 // after the page was opened: a newer file may still be coming in
const AGAIN_MS = 600000 // as long as a link is open
const LOOKED_MS = 300000 // when the page is looked at again
const lower = (text) => String(text || 'nobody knows why').replace(/\.$/, '')

/** To the form of the payment service. It is where every way to connect one leads. */
export function connectPay(ctx) {
  const mine = ctx.services.list.filter((one) => one.group === GROUP)
  ctx.hooks.openSettings('connections', (ctx.services.of(GROUP) || (mine.length === 1 ? mine[0] : { id: GROUP })).id)
}

/**
 * A feature of SCREEN. It puts into ctx.hooks.pay:
 *   ready()                    the service that is connected in this browser, or null
 *   cannot(cents, currency)    why that cannot be paid online, in words, or ''
 *   make(id, { paper, again }) the link of this version: the one that is there, or a new one. `paper`: the paper goes out with it now;
 *                              `again`: although the service refused it. → { link } or { none } when nothing is open, or { why, refused }
 *   look()                     ask whether something was paid, and switch off what is stale
 *   off(id)                    nobody is to pay with it any more. It throws when that did not work
 *   state(id)                  { asked: when the service last said that it was not paid, why: what went wrong last }
 */
export function mountPay(ctx) {
  const { store, services } = ctx
  const refused = new Map() // version → { why, n }: asked again with the same key the service would only say the same again
  const making = new Map() // version → the promise of its link
  const said = new Map() // version → { asked, why }
  const ready = () => services.of(GROUP)
  const noService = () => 'Stripe is not connected in this browser'
  const say = (id, what) => {
    said.set(id, { ...said.get(id), ...what })
    ctx.schedule()
  }

  // ---- a link ----

  async function create(id, version, cents) {
    const copy = store.value(version, 'copy')
    const before = refused.get(id)
    const n = before ? before.n : 0
    // The same key for the same link, also from another tab or device: then the service gives the one it made, and not a second
    const key = ['freelancer', id, cents, store.value(version, 'payId') || '', n || ''].filter(Boolean).join('-')
    const serial = store.value(version, 'serial') || ''
    const got = await services.run(GROUP, 'link', { key, cents, currency: copy.currency, name: [KIND.invoice + ' ' + serial, copy.paper.subject].filter(Boolean).join(': ').slice(0, 200), invoice: serial, version: id })
    if (got.ok) {
      refused.delete(id)
      if (!store.get(id)) return { none: true }
      keepLink(store, id, { id: got.id, url: got.url, cents })
      say(id, { asked: 0, why: '' })
      return { link: got.url }
    }
    if (got.refused) refused.set(id, { why: lower(got.why), n: n + 1 })
    return { why: got.none ? noService() : lower(got.why), refused: got.refused === true }
  }
  /** The link before this one goes first: nobody is to pay an amount that is not open any more. What came through it counts. */
  async function instead(id) {
    const old = store.value(store.get(id), 'payId')
    if (old && !store.value(store.get(id), 'payOff')) {
      const got = await ask({ version: id, id: old })
      const why = got.ok ? (store.get(id) && !store.value(store.get(id), 'payOff') ? await switchOff(id, old) : '') : said.get(id).why
      if (why) return { why: 'the one before could not be switched off: ' + why, refused: false }
    }
    const version = store.get(id)
    const cents = version ? openOn(store, version) : 0
    return cents ? create(id, version, cents) : { none: true }
  }
  async function make(id, { paper = false, again = false } = {}) {
    while (making.has(id)) await making.get(id).catch(() => {})
    const version = store.get(id)
    if (!version || ctx.frozen()) return { none: true }
    const had = linkOf(store, version)
    let got = had ? { link: had } : null
    if (!got) {
      if (!openOn(store, version)) return { none: true }
      if (!ready()) return { why: noService(), refused: false }
      if (refused.has(id) && !again) return { why: refused.get(id).why, refused: true }
      const task = instead(id)
      making.set(id, task)
      try {
        got = await task
      } finally {
        making.delete(id)
      }
    }
    if (got.link && paper && store.value(store.get(id), 'payOn') !== got.link) putOnPaper(store, id)
    return got
  }

  // ---- what came of it ----

  /** → whether the service gave an answer */
  async function ask({ version, id }) {
    const got = await services.run(GROUP, 'paid', { id })
    if (!store.get(version)) return got
    if (!got.ok) say(version, { why: got.none ? noService() : lower(got.why) })
    else {
      const { cents, foreign } = takePaid(store, version, id, got.paid, ctx.now())
      say(version, { asked: ctx.now(), why: foreign ? 'something was paid in another currency. Look at Stripe, and enter it yourself' : '' })
      if (cents > 0) {
        const rec = store.get(version)
        const copy = store.value(rec, 'copy')
        const doc = store.value(rec, 'document')
        ctx.layers.toast((copy ? copy.to.name || copy.to.contact || 'Somebody' : 'Somebody') + ' paid ' + amount(cents, copy ? copy.currency : 'USD') + ' online' + (store.value(rec, 'serial') ? ', for ' + store.value(rec, 'serial') : '') + '.', { key: 'pay', ...(doc && store.get(doc) ? { action: 'Look', onAction: () => ctx.go('document/' + doc) } : {}) })
      }
    }
    return got
  }
  /** → '' or why it did not work */
  async function switchOff(version, id) {
    const got = await services.run(GROUP, 'off', { id })
    const rec = store.get(version)
    if (!rec || store.value(rec, 'payId') !== id) return ''
    if (got.ok) linkIsOff(store, version, ctx.now())
    say(version, { why: got.ok ? '' : got.none ? noService() : lower(got.why) })
    return got.ok ? '' : said.get(version).why
  }

  const failed = (err) => void ctx.layers.toast('Asking Stripe did not work: ' + err.message, { kind: 'error', key: 'pay' })
  let round = null
  let last = 0
  let next = 0
  let tried = '' // the stale links of the last round: those that could not be switched off wait for the next one
  const staleKey = () => staleLinks(store).map((one) => store.value(one, 'payId')).join(' ')
  const some = () => linksToAsk(store, ctx.now()).length > 0 || staleLinks(store).length > 0
  async function goRound() {
    last = ctx.now()
    const silent = new Set()
    for (const one of linksToAsk(store, ctx.now())) {
      const got = await ask(one)
      if (!got.ok) silent.add(one.id)
      if (got.down || got.none) return // nobody answers: the others need not be tried
    }
    for (const rec of staleLinks(store)) {
      const id = store.value(rec, 'payId')
      if (!silent.has(id)) await switchOff(rec.id, id) // somebody may have paid with it: that is asked first
    }
  }
  function look() {
    clearTimeout(next)
    next = 0
    if (!round && (ctx.frozen() || !ready())) return Promise.resolve()
    if (!round) round = goRound().catch(failed).finally(() => {
      round = null
      tried = staleKey()
      clearTimeout(next)
      next = some() ? setTimeout(look, AGAIN_MS) : 0
      ctx.schedule()
    })
    return round
  }

  ctx.hooks.pay = {
    ready, make, look,
    cannot: (cents, currency) => (ready() && ready().cannot ? ready().cannot(cents, currency) : ''),
    async off(id) {
      await round
      const link = store.value(store.get(id), 'payId')
      const got = await ask({ version: id, id: link })
      if (!got.ok) throw new Error(said.get(id).why)
      if (store.value(store.get(id), 'payOff')) return // somebody has paid with it
      const why = await switchOff(id, link)
      if (why) throw new Error(why)
    },
    state: (id) => ({ asked: 0, why: '', ...said.get(id) }),
    busy: () => round !== null,
  }

  /** What the app does by itself. Without a service there is nothing to do, and a mistake here is told and stops nothing else. */
  const byItself = (run) => {
    if (!ready() || ctx.frozen()) return
    try {
      run()
    } catch (err) {
      failed(err)
    }
  }
  let soon = 0
  ctx.planfile.on('change', () => {
    clearTimeout(soon)
    soon = setTimeout(() => byItself(() => {
      if (staleLinks(store).length > 0 && staleKey() !== tried) look()
      else if (!next && some()) next = setTimeout(look, AGAIN_MS)
    }), 1500)
  })
  services.onChange(() => {
    refused.clear()
    look()
  })
  window.addEventListener('focus', () => byItself(() => {
    if (some() && ctx.now() - last > LOOKED_MS) look()
  }))
  setTimeout(() => byItself(() => {
    if (some()) look()
  }), FIRST_MS)
}
