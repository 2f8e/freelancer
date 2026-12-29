// How an email leaves (docs/app/DESIGN.md, section 7): ten seconds in which it can be taken back, then the version and the email
// are written down, then it goes out, once. What waits goes out when the app is open and there is a connection.
//
// Losing an email is bad, sending one twice is worse, and saying that one was sent when it was not is worst. So:
//   - what is begun is noted in this browser before it leaves, in one step that a closed page cannot come between
//   - two tabs ask for one lock for each email, and the second one looks again
//   - whoever begins keeps a second lock until its page is closed: what one tab notes may reach another late, or not at
//     all when the file was opened from disk, but the browser gives out a lock in one place. The other tabs are told as well
//   - without an answer nobody knows, and only a person can have it sent again
// ctx.hooks.mail is what the pages use: see mountMail.
import { APP } from '../parts/app.js'
import { askAgain, beginMail, cancelMail, linkMail, settleMail } from '../parts/mail-actions.js'
import { attemptOf, goesByItself, leftByMail, mailState, mailsOf, mayHaveCome } from '../parts/mail-read.js'
import { businessName } from '../parts/paper-copy.js'
import { mayStillGo } from '../parts/paper-read.js'
import { hasPlace, paperCopy } from '../parts/pay.js'
import { button, h } from '../shell/dom.js'
import { browserStorage } from '../shell/state.js'
import { mySeries } from './bill-make.js'
import { pdfFile } from './paper-out.js'

const KEY = APP.family + ':' + APP.app + ':'
const WAIT_MS = 10000 // so long it can be taken back
const FIRST_MS = 3000 // after the page was opened: a newer file may still be coming in
const AGAIN_MS = 60000 // what waits is tried again
const KEEP_MS = 400 * 86400000 // notes older than this are of no use any more

/** One value kept in this browser, and in memory where the browser keeps nothing. */
function kept(name, usual) {
  let memory = null
  return {
    read() {
      try {
        const value = JSON.parse(browserStorage().getItem(KEY + name))
        if (value && typeof value === 'object') return value
      } catch (err) {
        // nothing is kept, or it cannot be read
      }
      return memory || usual()
    },
    write(value) {
      memory = value
      try {
        browserStorage().setItem(KEY + name, JSON.stringify(value))
      } catch (err) {
        // it holds until the page is closed; the keys of the mail service do not hold longer either then
      }
    },
  }
}
function browserName() {
  const agent = window.navigator.userAgent
  const which = [[/Edg\//, 'Edge'], [/OPR\//, 'Opera'], [/Firefox\//, 'Firefox'], [/Chrome\//, 'Chrome'], [/Safari\//, 'Safari']].find(([re]) => re.test(agent))
  const where = [[/Android/, 'Android'], [/iPhone|iPad/, 'iPhone'], [/Windows/, 'Windows'], [/Mac OS/, 'Mac'], [/Linux/, 'Linux']].find(([re]) => re.test(agent))
  return (which ? which[1] : 'A browser') + (where ? ' on ' + where[1] : '')
}

/**
 * A feature of SCREEN. It puts into ctx.hooks.mail:
 *   ready()                   the service that is connected in this browser, or null
 *   device()                  { id, name } of this browser
 *   stateOf(rec)              where an email stands (mail-read.js), as this browser knows it
 *   why(rec)                  why it still waits, in words, or ''
 *   over()                    whether the sign-in to the service has ended, so that nothing goes out before somebody signs in again
 *   came(rec)                 whether it may have reached them, as the file and this browser know it
 *   linkless(rec)             whether it waits for a payment link, and may go without one: { why, refused } or null
 *   without(id)               let it go without one
 *   mine(rec)                 whether it is this browser that sends it
 *   begin({ to, make, same, done })  send something in ten seconds. make() then writes the version and the email down and gives the
 *                             id of the email. same(): false when what was shown is not what is there any more
 *   pending()                 { to, left, about } while those ten seconds run, or null
 *   takeBack()                stop it
 *   cancel(id)                one that waits is not to go out at all
 *   again(id, mail)           have one sent that waits, failed, or of which nobody knows; `mail`: with other words
 */
export function mountMail(ctx) {
  const { store, services } = ctx
  const notes = kept('mails', () => ({}))
  const devices = kept('device', () => null)
  const live = new Set() // what this page is sending now
  const pressed = new Set() // what somebody wants to go out now, however old it is
  const reasons = new Map() // why the last try brought nothing
  const linkless = new Map() // emails that have no payment link yet, and why
  let over = false // the sign-in has ended: asking every minute would not bring it back
  let pending = null
  let timer = 0
  let next = 0

  function device() {
    let one = devices.read()
    if (!one || !one.id) devices.write((one = { id: Array.from(window.crypto.getRandomValues(new Uint8Array(9)), (n) => (n % 36).toString(36)).join('') }))
    const series = store.get(mySeries(ctx) || '-')
    return { id: one.id, name: (series && store.value(series, 'name')) || browserName() }
  }
  const noteOf = (id) => notes.read()[id] || null
  function note(id, value) {
    remember(id, value)
    ctx.peers.tell('mail', { id, value })
  }
  ctx.peers.hear('mail', ({ id, value }) => {
    const had = noteOf(id)
    if (had && (had.n > value.n || (had.n === value.n && had.said && !value.said))) return
    remember(id, value)
    ctx.schedule()
    wake()
  })
  /** Whether something that this browser began may have come. A later try that was refused, or a cancelling, does not settle an earlier one. */
  const inDoubt = (one) => !!one && (one.doubt === true || !one.said || ['sent', 'unsure'].includes(one.said.state))
  function remember(id, value) {
    const all = notes.read()
    const had = all[id]
    const settled = had && had.n === value.n && !had.doubt && value.said && value.said.state !== 'cancelled'
    if (inDoubt(had) && !settled) value = { ...value, doubt: true }
    for (const [key, one] of Object.entries(all)) if (!(ctx.now() - one.at < KEEP_MS)) delete all[key]
    notes.write({ ...all, [id]: value })
  }
  const stateOf = (rec) => {
    const state = mailState(store, rec, ctx.now(), noteOf(rec.id))
    return live.has(rec.id) && ['waiting', 'going', 'unsure'].includes(state) ? 'going' : state
  }
  const mine = (rec) => store.value(rec, 'device') === device().id
  const wanted = (rec) => mayStillGo(store, rec) && ((pressed.has(rec.id) && mine(rec) && mailState(store, rec, ctx.now(), noteOf(rec.id)) === 'waiting') || goesByItself(store, rec, { now: ctx.now(), device: device().id, note: noteOf(rec.id) }))
  /** Keep the file. That this fails does not hold an email back: the page says so by itself, and the note is in the browser. */
  const save = () => Promise.race([ctx.planfile.file.saveNow().catch(() => {}), new Promise((resolve) => {
    setTimeout(() => resolve(), 8000)
  })])

  // ---- one email goes out ----

  function letterOf(rec) {
    const version = store.get(store.value(rec, 'version') || '-')
    if (!version) throw new Error('what it is to bring along is not there any more')
    const v = (field) => store.value(rec, field) || ''
    return { fromName: businessName(store), replyTo: store.value(store.get('ws'), 'email') || '', toName: v('toName'), to: v('to'), cc: v('cc').split(', ').filter(Boolean), subject: v('subject'), text: v('text'), files: [pdfFile(paperCopy(store, version), store.value(version, 'at'))] }
  }
  /** Its payment link comes first: into the text, and onto the paper when nobody has that yet. → whether it can go */
  async function linked(rec) {
    const version = store.get(store.value(rec, 'version') || '-')
    if (!store.value(rec, 'pay') || !version) return true
    const old = store.value(version, 'payLink')
    const paper = leftByMail(store, version) && !mailsOf(store, { version: version.id }).some((one) => ctx.hooks.mail.came(one))
    const got = await ctx.hooks.pay.make(version.id, { paper, again: pressed.has(rec.id) })
    const now = store.get(rec.id)
    if (!now) return false
    if (!got.link && !got.none) {
      linkless.set(rec.id, got)
      if (got.refused) pressed.delete(rec.id) // only a press asks again
      return false
    }
    linkless.delete(rec.id)
    const text = store.value(now, 'text') || ''
    const stale = old && old !== got.link && text.includes(old) ? old : null
    if (got.none || hasPlace(text) || stale) linkMail(store, rec.id, got.link || null, stale)
    return true
  }
  async function send(id) {
    if (!store.get(id) || !wanted(store.get(id)) || !(await linked(store.get(id)))) return // another tab was faster, or Stripe has no link for it
    const rec = store.get(id)
    if (!rec || !wanted(rec)) return
    const n = attemptOf(store, rec)
    let letter
    try {
      letter = letterOf(rec)
    } catch (err) {
      return finish(id, n, { state: 'failed', answer: err.message })
    }
    const said = await services.run('Email', 'send', letter, { before: async () => {
      const now = store.get(id)
      if (!now || !wanted(now) || attemptOf(store, now) !== n) return false
      beginMail(store, id, ctx.now())
      await save()
      const giveBack = await ctx.peers.hold('mail:' + id + ':' + n)
      if (!giveBack) return false
      // The last thing before it leaves. Nothing waits between this look, this note and the request
      const last = store.get(id)
      if (!last || store.value(last, 'state') !== 'waiting' || attemptOf(store, last) !== n || (noteOf(id) && noteOf(id).n >= n)) {
        giveBack()
        return false
      }
      note(id, { n, at: ctx.now() })
      return true
    } })
    if (said.ok) return finish(id, n, { state: 'sent', service: said.service, answer: [said.id, said.note].filter(Boolean).join(', ') })
    if (said.refused) return finish(id, n, { state: 'failed', service: said.service, answer: said.why })
    if (said.unknown) return finish(id, n, { state: 'unsure', service: said.service, answer: said.why })
    if (said.down) reasons.set(id, said.why)
    if (said.down && said.again) over = true
  }
  function finish(id, n, said) {
    const all = { ...said, at: ctx.now() }
    note(id, { n, at: ctx.now(), said: all })
    pressed.delete(id)
    reasons.delete(id)
    linkless.delete(id)
    const rec = store.get(id)
    if (!rec) return
    settleMail(store, id, all)
    save()
    const to = store.value(rec, 'toName') || store.value(rec, 'to')
    if (all.state === 'sent') return void ctx.layers.toast('Sent to ' + to + '.', { key: 'mail' })
    const look = { kind: 'error', key: 'mail', action: 'Look', onAction: () => ctx.go('sales/emails') }
    ctx.layers.toast(all.state === 'failed' ? 'Not sent to ' + to + ': ' + all.answer : 'Nobody knows whether the email to ' + to + ' arrived: ' + all.answer + '. It is not sent again by itself.', look)
  }
  /** What another tab or an earlier page noted, and the file does not know yet. */
  function catchUp() {
    for (const rec of mailsOf(store)) {
      const one = noteOf(rec.id)
      if (!one || !one.said || live.has(rec.id)) continue
      const state = store.value(rec, 'state')
      if ((state === 'waiting' && one.n >= attemptOf(store, rec)) || (state !== 'sent' && one.said.state === 'sent')) settleMail(store, rec.id, one.said)
    }
  }
  function locked(id, task) {
    const locks = window.navigator.locks
    if (!locks) return task()
    return locks.request(KEY + 'mail:' + id, task).catch((err) => {
      if (err && err.name === 'SecurityError') return task() // no locks for this page: the note in the browser is there as well
      throw err
    })
  }

  let busy = false
  async function work() {
    if (busy || ctx.frozen()) return
    busy = true
    clearTimeout(next)
    try {
      catchUp()
      if (services.of('Email') && !over && window.navigator.onLine !== false) {
        for (const rec of mailsOf(store).filter(wanted).reverse()) {
          if (over) break
          live.add(rec.id)
          ctx.schedule()
          try {
            await locked(rec.id, () => send(rec.id))
          } finally {
            live.delete(rec.id)
            ctx.schedule()
          }
        }
      }
      if (mailsOf(store).some(wanted)) next = setTimeout(work, AGAIN_MS)
    } catch (err) {
      ctx.layers.toast('Sending did not work: ' + err.message, { kind: 'error', key: 'mail' })
    }
    busy = false
  }
  const wake = () => void work()
  /** Somebody signed in again, here or in another tab. */
  const anew = () => {
    over = false
    wake()
  }

  // ---- the ten seconds before ----

  function tick() {
    clearTimeout(timer)
    if (!pending) return
    ctx.schedule()
    const left = pending.until - ctx.now()
    if (left <= 0) return commit()
    timer = setTimeout(tick, left % 1000 || 1000)
  }
  function commit() {
    const one = pending
    pending = null
    clearTimeout(timer)
    ctx.act('Send', async () => {
      if (!one.same()) return void ctx.layers.toast('Not sent: it was changed in the meantime. Look at it and send it again.', { kind: 'error', key: 'mail' })
      const id = one.make()
      pressed.add(id)
      ctx.schedule()
      await save()
      wake()
    })
  }
  function begin({ to, about, make, same = () => true }) {
    if (pending) commit() // whoever sends the next one has not taken the last one back
    pending = { to, about, make, same, until: ctx.now() + WAIT_MS }
    tick()
  }
  function takeBack() {
    if (!pending) return
    pending = null
    clearTimeout(timer)
    ctx.layers.toast('Taken back. The email was not sent.', { key: 'mail' })
    ctx.schedule()
  }

  ctx.hooks.mail = {
    ready: () => services.of('Email'), device, stateOf, mine, begin, takeBack,
    linkless: (rec) => (store.value(rec, 'pay') && linkless.get(rec.id)) || null,
    without(id) {
      linkless.delete(id)
      linkMail(store, id, null)
      ctx.hooks.mail.again(id)
    },
    over: () => over && !!services.of('Email'),
    came: (rec) => mayHaveCome(store, rec) || inDoubt(noteOf(rec.id)),
    pending: () => pending && { to: pending.to, about: pending.about, left: Math.max(1, Math.ceil((pending.until - ctx.now()) / 1000)) },
    why: (rec) => (!mine(rec) ? '' : !services.of('Email') ? 'email is not connected in this browser' : window.navigator.onLine === false ? 'there is no connection' : reasons.get(rec.id) || ''),
    cancel(id) {
      const rec = store.get(id)
      if (stateOf(rec) === 'going') return
      note(id, { n: attemptOf(store, rec), at: ctx.now(), said: { state: 'cancelled', at: ctx.now() } }) // another tab may hold an older file
      cancelMail(store, id)
    },
    again(id, mail = null) {
      const rec = store.get(id)
      if (stateOf(rec) === 'going') return
      // One that waits on this browser only has to be let go; everything else counts as asked for anew
      if (mail || stateOf(rec) !== 'waiting' || !mine(rec)) askAgain(store, id, { device: device(), now: ctx.now(), mail })
      pressed.add(id)
      anew()
    },
  }

  // ---- in the bar, on every page ----

  const words = h('span', { test: 'mail-words' })
  const open = h('button', { type: 'button', class: 'fl-mail-open', test: 'mail-open', onclick: () => ctx.go('sales/emails') }, words)
  const stop = button('Do not send', { class: 'pf-btn', test: 'mail-cancel', onclick: takeBack })
  const el = h('div', { class: 'fl-mail', test: 'mail', role: 'group', 'aria-label': 'Emails', hidden: true }, open, stop)
  ctx.slot.append(el)
  ctx.onPaint(() => {
    const now = ctx.hooks.mail.pending()
    const all = mailsOf(store).map(stateOf)
    const going = all.filter((state) => state === 'going').length
    const left = all.filter((state) => ['waiting', 'failed', 'unsure'].includes(state)).length
    el.hidden = !now && !going && !left
    stop.hidden = !now
    el.toggleAttribute('data-now', !!now)
    const text = now ? 'Sending in ' + now.left : going ? 'Sending\u2026' : left + ' not sent'
    if (words.textContent !== text) words.textContent = text
    const about = now ? 'Sending to ' + now.to + ' in ' + now.left + ' seconds' : going ? 'An email is on its way' : left + (left === 1 ? ' email is' : ' emails are') + ' not sent: see them'
    open.title = about
    open.setAttribute('aria-label', about)
    el.setAttribute('data-tone', now || going ? 'plain' : 'warn')
  })

  // ---- when to look ----

  let soon = 0
  ctx.planfile.on('change', () => {
    clearTimeout(soon)
    soon = setTimeout(wake, 500)
  })
  services.onChange(anew)
  window.addEventListener('online', wake)
  window.addEventListener('focus', anew)
  window.addEventListener('beforeunload', (event) => {
    if (!pending && live.size === 0) return
    event.preventDefault()
    event.returnValue = ''
  })
  setTimeout(wake, FIRST_MS)
}
