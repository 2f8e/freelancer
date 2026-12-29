// Emails as somebody uses them (docs/app/DESIGN.md, section 7): the window that sends a paper or hands it over in another way, what
// became of it, and all of them in a list. How one leaves is the business of mail-out.js.
import { issue, noteReminder, takeBack, whyNotBack } from '../parts/bill-actions.js'
import { billCopy, invoiceOf, seriesFor, serialAfter } from '../parts/bill-read.js'
import { nameOf } from '../parts/crm-read.js'
import { arrivedMail, handedOver, keepMail, putMail } from '../parts/mail-actions.js'
import { mailOf, mailsOf, OLD_MS, readEmails } from '../parts/mail-read.js'
import { mailField, mailFor, mailValues } from '../parts/mail-words.js'
import { giveOut } from '../parts/paper-actions.js'
import { openOn, paperCopy, unplaced } from '../parts/pay.js'
import { businessName, clientOf, contactFor, KIND, numbered, saysOf, toWhom } from '../parts/paper-copy.js'
import { isBack, mayStillGo, standOf } from '../parts/paper-read.js'
import { dayOf } from '../parts/time-count.js'
import { beenWords } from '../parts/time-days.js'
import { button, fill, h } from '../shell/dom.js'
import { openFields, openForm } from '../shell/forms.js'
import { listPage } from '../shell/listpage.js'
import { notice } from '../shell/pieces.js'
import { HANDS, handOver, keepSeries, mySeries, pickedSeries, seriesFields } from './bill-make.js'
import { emailSmart, many, markOf } from './common.js'
import { mailMark } from './mail-marks.js'
import { openCopy } from './paper-list.js'
import { drawSheets, fileName, savePdf } from './paper-out.js'
import { connectPay } from './pay-out.js'
import { linkOnPaper, payPart } from './pay.js'
import { todayOf } from './time-common.js'

const NO_COPY = { type: 'text', mode: 'email', read: readEmails, show: (text) => text }
/** To the mail services, to choose one, or to the form of the one in use. It is where every way to connect email leads. */
export const connectEmail = (ctx) => ctx.hooks.openSettings('connections', (ctx.services.of('Email') || { id: 'Email' }).id)
const later = (run) => setTimeout(function after() {
  run() // once the window is gone
}, 0)

/** The paper that goes along: its name, and the pages when somebody wants to look. `copy()`: as it is now */
function attached(copy, when) {
  const name = h('span', { test: 'send-file' })
  const sheets = h('div', { class: 'fl-sheets', test: 'send-sheets', hidden: true })
  const look = button('Look at it', { class: 'pf-btn', test: 'send-look', 'aria-expanded': 'false', onclick: () => {
    sheets.hidden = !sheets.hidden
    look.setAttribute('aria-expanded', String(!sheets.hidden))
    if (!sheets.hidden) fill(sheets, drawSheets(copy()))
  } })
  const el = h('div', { class: 'pf-stack' }, h('div', { class: 'fl-line-from' }, name, look), sheets)
  return { id: 'paper', kind: 'own', el, when, paint: () => {
    name.textContent = 'Attached: ' + fileName(copy()) + '.pdf'
  } }
}

/**
 * The window. `spec`: { test, title, kind (of the paper, or 'reminder'), copy() as it would be or is, hows: the ways beside email, told(how, now), final(how)
 * the words of the button, extra: fields asked for in every way, was: an email to begin with, other(how, now) does it without email, make(now, mail) writes
 * version and email down and gives the email's id, pay: for an invoice, what payPart (pay.js) wants to know, ready(now) what is kept before the ten seconds, same() }
 */
function openSend(ctx, spec) {
  const { store } = ctx
  const mail = ctx.hooks.mail
  const service = mail.ready()
  const copy = spec.copy()
  const { contact, client, address } = spec.who
  const open = spec.kind === 'reminder' ? spec.open : null
  let sheet = null
  const pay = spec.pay ? payPart(ctx, { currency: copy.currency, ...spec.pay, was: spec.was, close: () => sheet.close() }) : null
  const words = mailFor(spec.kind, store.value(store.get('ws'), mailField(spec.kind)), mailValues(copy, { business: businessName(store), open, pay: !!pay && pay.on }))
  if (pay && pay.there) words.text = pay.text({ pay: true }, words.text)
  const was = spec.was || { to: address, cc: null, ...words }
  const byMail = (now) => now.how === 'email' && !!service
  const whose = contact || client
  const short = (to) => (to.length > 20 ? to.slice(0, 15) + '\u2026' : to) // the whole of it stands in the field, and the button has to fit a phone
  sheet = openForm(ctx, {
    test: spec.test, title: spec.title,
    submit: (now) => (now.how !== 'email' ? spec.final(now.how) : service ? 'Send' + (now.to ? ' to ' + short(now.to) : '') : 'Connect email\u2026'),
    fields: [
      { id: 'how', label: 'How do they get it?', kind: 'choice', value: service ? 'email' : spec.hows[0].id, options: [{ id: 'email', label: 'Email' }, ...spec.hows] },
      { id: 'connect', kind: 'own', when: (now) => now.how === 'email' && !service, paint() {}, el: h('p', { class: 'fl-dim', test: spec.test + '-connect' }, 'The app can send it itself, with the paper attached. That takes a mail service, or your own mailbox at Gmail or Outlook, connected once in this browser. The easiest one is for free and takes a few minutes to set up.') },
      ...spec.extra,
      { id: 'to', label: 'To', kind: 'smart', value: was.to, required: (whose ? nameOf(store, whose) : 'Your client') + ' has no email address yet. Type it here.', when: byMail, placeholder: 'anna@smith.example', ...emailSmart },
      ...(whose ? [{ id: 'keep', label: 'Keep this address for ' + nameOf(store, whose), kind: 'check', value: !address, when: (now) => byMail(now) && !!now.to && now.to !== address }] : []),
      { id: 'subject', label: 'Subject', value: was.subject, required: 'Say what it is about.', when: byMail },
      { id: 'text', label: 'What you write', kind: 'long', value: was.text, required: 'Write a word or two.', when: (now) => byMail(now) || now.how === 'copy' },
      ...(pay ? pay.fields(byMail) : []),
      ...(spec.more || []),
      attached(spec.copy, byMail),
      { id: 'cc', label: 'Copy to', kind: 'smart', value: was.cc, more: true, when: byMail, ...NO_COPY },
    ],
    // What was sent stands in the file afterwards. Without one, only this browser would know
    told: (now) => [spec.told(now.how, now, !!service), pay && pay.told(now, byMail(now)), byMail(now) && !/^(linked|error)$/.test(ctx.planfile.file.status.state) && 'This page is not connected to its file yet. Connect it, so that the file knows what was sent.'].filter(Boolean).join(' '),
    async run(now) {
      if (now.how === 'email' && !service) return void later(() => connectEmail(ctx))
      if (now.how !== 'email') return spec.other(now)
      if (now.keep && whose) store.tx('Edit email address', (t) => t.update(whose.id, { email: now.to }))
      if (spec.ready) spec.ready(now)
      const name = (contact || client) && nameOf(store, contact || client)
      const letter = { kind: spec.kind === 'reminder' ? 'reminder' : 'paper', toName: name || null, to: now.to, cc: now.cc, subject: now.subject, text: pay ? pay.text(now, now.text) : now.text, pay: !!pay && pay.on && now.pay === true }
      const before = spec.same ? spec.same() : ''
      mail.begin({ to: name || now.to, about: spec.about, same: () => (spec.same ? spec.same() : '') === before, make: () => spec.make(now, letter) })
    },
  })
}
/** Who gets a paper: { contact, client, address }, `address` null when nobody wrote one down. */
function peopleOf(store, doc, copy) {
  const [contact, client] = doc ? [contactFor(store, doc), clientOf(store, doc)] : [null, null]
  return { contact, client, address: (contact && store.value(contact, 'email')) || (client && store.value(client, 'email')) || (copy && copy.to.email) || null }
}
const TEN = 'You have ten seconds to take it back.'

/** A spec, a quote, an invoice or a credit note that nobody has yet, or the next version of a spec or a quote. */
export function sendPaper(ctx, id) {
  const { store } = ctx
  const doc = () => store.get(id)
  const kind = store.value(doc(), 'kind')
  const bill = numbered(kind)
  const today = todayOf(ctx)
  const who = toWhom(store, doc()) || 'your client'
  const number = standOf(store, doc(), today).versions.length + 1
  const day = store.value(doc(), 'day') || today
  const serial = (now) => serialAfter(seriesFor(store, pickedSeries(ctx, now)), day)
  const guess = bill ? serialAfter(seriesFor(store, mySeries(ctx)), day) : null
  const noPay = kind === 'invoice' && !store.value(store.get('ws'), 'howToPay')
  const how = () => ({ today: todayOf(ctx), now: ctx.now() })
  const draftSum = () => {
    const { totals, paid } = billCopy(store, doc(), { today: todayOf(ctx) })
    return totals.total - paid
  }
  const keepPay = (now) => {
    if (now.howToPay) store.tx('Edit how to pay', (t) => t.update('ws', { howToPay: now.howToPay }))
  }
  /** → the id of the version. `mail`: written down in the same step; then the id of the email is in `mail.made` */
  function make(now, mail = null) {
    const also = mail && ((t, version, given) => {
      const said = (text) => (given && guess && text ? text.split(guess).join(given) : text) // the number may have become another one meanwhile
      mail.made = putMail(t, store, version, { ...mail, subject: said(mail.subject), text: said(mail.text) }, { device: ctx.hooks.mail.device(), now: ctx.now() })
    })
    if (!bill) return giveOut(store, id, { ...how(), also })
    const got = issue(store, id, { ...how(), series: pickedSeries(ctx, now), name: now.name || null, also })
    keepSeries(ctx, got.series)
    return got.version
  }
  openSend(ctx, {
    test: bill ? 'issue' : 'give', title: 'Send it to ' + who, kind, about: id, who: peopleOf(store, doc()),
    copy: () => billCopy(store, doc(), { today: todayOf(ctx), number, serial: guess }),
    pay: kind === 'invoice' ? { cents: draftSum(), paper: true } : null,
    hows: [...HANDS, { id: 'none', label: 'They have it' }],
    final: () => (bill || number === 1 ? 'Make it final' : 'Make version ' + number + ' final'),
    told: (way, now, service) => [bill && 'Number ' + serial(now), way === 'email' ? service && TEN : bill ? 'It stays as it is from then on.' : 'What they get is kept as it is now, whatever you change later.'].filter(Boolean).join('. '),
    extra: [...(noPay ? [{ id: 'howToPay', label: 'How do they pay you?', kind: 'long', placeholder: 'Bank and account number, or who a check is made out to' }] : []), ...(bill ? seriesFields(ctx) : [])],
    async other(now) {
      keepPay(now)
      const id = make(now)
      const without = now.pay && now.how !== 'none' ? await linkOnPaper(ctx, id) : ''
      const version = store.get(id)
      const given = store.value(version, 'serial')
      ctx.layers.toast((handOver(ctx, version, now.how, who) || (given ? KIND[kind] + ' ' + given + ' is final.' : KIND[kind] + ' for ' + who + ': version ' + number + ' is kept.')) + without, { key: 'paper' })
    },
    ready: keepPay,
    same: () => (doc() ? saysOf(billCopy(store, doc(), { today: todayOf(ctx) })) + standOf(store, doc(), todayOf(ctx)).versions.length : 'gone'),
    make(now, mail) {
      make(now, mail)
      return mail.made
    },
  })
}

/** What somebody has already, or should have: once more, or for the first time by email. `mailId`: the email that did not go out and is put right. */
export function sendVersion(ctx, versionId, mailId = null) {
  const { store } = ctx
  const version = store.get(versionId)
  const copy = paperCopy(store, version)
  const doc = store.get(store.value(version, 'document') || '-') || null
  const old = mailId ? store.get(mailId) : null
  const who = copy.to.contact || copy.to.name || 'your client'
  const reminder = !!old && store.value(old, 'kind') === 'reminder'
  openSend(ctx, {
    test: 'resend', title: 'Send ' + (copy.serial || KIND[store.value(version, 'kind')].toLowerCase()) + ' to ' + who, kind: reminder ? 'reminder' : store.value(version, 'kind'), about: doc ? doc.id : null, open: null,
    who: peopleOf(store, doc, copy), copy: () => copy, extra: [],
    was: old && { to: store.value(old, 'to'), cc: store.value(old, 'cc'), subject: store.value(old, 'subject'), text: store.value(old, 'text'), pay: store.value(old, 'pay') },
    pay: store.value(version, 'kind') === 'invoice' ? { cents: openOn(store, version), version } : null,
    hows: HANDS, final: (way) => (way === 'print' ? 'Print' : 'Save as PDF'),
    told: (way, now, service) => (way !== 'email' ? 'It is what they have, or should have: nothing about it changes.' : service ? TEN : ''),
    other(now) {
      if (old) ctx.hooks.mail.cancel(mailId)
      handedOver(store, versionId, ctx.now())
      ctx.layers.toast(handOver(ctx, version, now.how, who) || 'It is being printed.', { key: 'paper' })
    },
    make(now, mail) {
      if (!old || store.value(old, 'state') === 'cancelled') return keepMail(store, versionId, mail, { device: ctx.hooks.mail.device(), now: ctx.now() })
      ctx.hooks.mail.again(mailId, mail)
      return mailId
    },
  })
}

/** Somebody has not paid: an email with the invoice once more, or the words to put into one. */
export function remindOf(ctx, docId) {
  const { store } = ctx
  const one = invoiceOf(store, docId)
  if (!one) return
  const copy = paperCopy(store, one.last)
  openSend(ctx, {
    test: 'remind', title: 'Remind ' + (one.to || 'them') + ' of ' + one.serial, kind: 'reminder', about: docId, open: one.open, who: peopleOf(store, one.doc, copy), copy: () => copy, extra: [],
    pay: { cents: openOn(store, one.last), version: one.last },
    hows: [{ id: 'copy', label: 'Copy the text' }], final: () => 'Copy it',
    more: [{ id: 'pdf', label: 'Save the invoice as a PDF as well, to attach it', kind: 'check', value: true, when: (now) => now.how === 'copy' }],
    told: (way, now, service) => (way === 'copy' ? 'Copy it into an email of your own. That they were reminded is noted.' : service ? TEN : ''),
    async other(now) {
      try {
        await window.navigator.clipboard.writeText(unplaced(now.text) || '')
      } catch (err) {
        throw new Error('the browser does not allow copying. Select the text and press Ctrl+C.')
      }
      const name = now.pdf ? savePdf(ctx, copy, store.value(one.last, 'at')) : ''
      noteReminder(store, docId, ctx.now())
      ctx.layers.toast('Copied, and noted.' + (name ? ' \u201c' + name + '\u201d is among your downloads.' : ''), { key: 'paper' })
    },
    same: () => String((invoiceOf(store, docId) || {}).open), // they may have paid in these ten seconds
    make: (now, mail) => keepMail(store, one.last.id, mail, { device: ctx.hooks.mail.device(), now: ctx.now() }),
  })
}

// ---- what became of one ----

const whom = (store, rec) => store.value(rec, 'toName') || store.value(rec, 'to')
/** { text, tone, actions }: how it stands and what can be done. The same on the paper, in the window and in the list. null for one that was sent */
export function mailNext(ctx, rec) {
  const { store } = ctx
  const mail = ctx.hooks.mail
  const state = mail.stateOf(rec)
  const v = (field) => store.value(rec, field) || ''
  const to = v('to')
  const other = v('deviceName') || 'another device'
  const connect = { label: mail.over() ? 'Sign in again\u2026' : 'Connect email\u2026', test: 'mail-connect', run: () => connectEmail(ctx) }
  const change = { label: 'Change it\u2026', test: 'mail-change', quiet: true, run: () => sendVersion(ctx, v('version'), rec.id) }
  const cancel = { label: 'Do not send it', test: 'mail-drop', quiet: true, run: () => ctx.act('Cancel email', () => {
    mail.cancel(rec.id)
    ctx.layers.toast('The email to ' + to + ' is not sent.', { key: 'mail' })
  }) }
  const again = (label, test) => ({ label, test, run: () => ctx.act('Send email', () => mail.again(rec.id)) })
  if (state === 'sent' || state === 'cancelled') return null
  if (state === 'going') return { text: mail.mine(rec) ? 'The email to ' + to + ' is on its way\u2026' : 'The email to ' + to + ' is being sent from ' + other + '.', tone: 'info', actions: [] }
  if (state === 'failed') return { text: 'Not sent to ' + to + ': ' + (v('answer') || 'the mail service refused it') + (/[.!?]$/.test(v('answer')) ? '' : '.'), tone: 'bad', actions: mail.ready() ? [again('Try again', 'mail-again'), change] : [connect, change] }
  if (state === 'unsure') {
    return { text: 'Nobody knows whether the email to ' + to + ' arrived: no answer came' + (mail.mine(rec) ? '' : ' on ' + other) + '. Look among the sent emails of your mail service, or ask them.', tone: 'warn', actions: [
      { label: 'It arrived', test: 'mail-arrived', icon: 'check', run: () => ctx.act('Email sent', () => arrivedMail(store, rec.id, ctx.now())) },
      { ...(mail.ready() ? again('Send it again', 'mail-again') : connect), quiet: true },
    ] }
  }
  if (!mayStillGo(store, rec)) return { text: 'The email to ' + to + ' does not go out: this invoice was taken back.', tone: 'plain', actions: [cancel] }
  if (!mail.mine(rec)) return { text: 'The email to ' + to + ' waits on ' + other + '. It goes out when the app is open there. If you send it from here, ' + other + ' could still send it as well.', tone: 'warn', actions: mail.ready() ? [{ ...again('Send from here instead', 'mail-here') }, cancel] : [cancel] }
  const lack = mail.linkless(rec)
  if (lack) {
    const none = !ctx.hooks.pay.ready()
    return { text: 'Not sent to ' + to + ' yet, since there is no link to pay online: ' + lack.why + '.' + (lack.refused || none ? '' : ' It is tried again by itself, while the app is open.'), tone: 'warn', actions: [
      none ? { label: 'Connect Stripe\u2026', test: 'mail-pay-connect', run: () => connectPay(ctx) } : { ...again('Try again', 'mail-again') },
      { label: 'Send it without', test: 'mail-without', quiet: true, run: () => ctx.act('Send email', () => mail.without(rec.id)) }, cancel,
    ] }
  }
  const old = ctx.now() - Date.parse(v('at')) >= OLD_MS
  if (mail.over()) return { text: 'Not sent to ' + to + ' yet: ' + (mail.why(rec) || 'your sign-in has ended') + '. ' + (old ? 'Sign in again first.' : 'Sign in again, and it goes out.'), tone: 'warn', actions: [connect, cancel] }
  const why = mail.why(rec)
  return { text: 'Not sent to ' + to + ' yet' + (why ? ': ' + why.replace(/\.$/, '') : old ? '. It waited so long that it only goes out when you say so' : '') + (why && mail.ready() && !old ? '. It goes out by itself when it can, while the app is open.' : '.'), tone: 'warn', actions: [mail.ready() ? again('Send now', 'mail-again') : connect, cancel] }
}
/**
 * What the page of a paper says about its last version while an email with it is not through, or null. `docId`: also what is about to go
 * out in the ten seconds.
 */
export function paperMail(ctx, docId, version) {
  const pending = ctx.hooks.mail.pending()
  if (pending && pending.about === docId) return { text: 'Sending to ' + pending.to + '\u2026', tone: 'info', actions: [{ label: 'Cancel', test: 'paper-mail-cancel', run: () => ctx.hooks.mail.takeBack() }] }
  const rec = version && mailOf(ctx.store, version.id)
  if (!rec) return null
  const state = ctx.hooks.mail.stateOf(rec)
  const back = ['cancelled', 'failed'].includes(state) && !whyNotBack(ctx.store, version.id, ctx.hooks.mail.came) ? [{ label: 'Take it back\u2026', test: 'mail-back', quiet: true, run: () => takeItBack(ctx, version) }] : []
  if (state === 'cancelled') return ctx.store.value(version, 'handed') ? null : { text: 'It is final, but the email to ' + ctx.store.value(rec, 'to') + ' was not sent.', tone: 'warn', actions: [{ label: 'Send it\u2026', test: 'mail-resend', run: () => sendVersion(ctx, version.id) }, ...back] }
  const next = mailNext(ctx, rec)
  return next && { ...next, actions: [...next.actions, ...back] }
}
/** An invoice nobody ever got is a draft again. What the app cannot know, the person says with the button. */
function takeItBack(ctx, version) {
  const { store } = ctx
  const serial = store.value(version, 'serial')
  const who = store.value(version, 'copy').to.name || 'your client'
  openForm(ctx, {
    test: 'back', title: 'Take back ' + serial, submit: 'Nobody has it, take it back',
    fields: [{ id: 'why', kind: 'own', paint() {}, el: h('p', { test: 'back-words' }, 'Its email was never sent. If you gave it to ' + who + ' in another way, close this and press \u201cCorrect\u201d instead: then they get a credit note.') }],
    told: () => 'It is a draft again, which you can change, send or delete. The number ' + serial + ' is not used again.',
    run() {
      takeBack(store, version.id, ctx.now(), ctx.hooks.mail.came)
      ctx.layers.toast(serial + ' is taken back. This is the draft.', { key: 'paper' })
    },
  })
}
/** One email, to be read, with what can be done about it. */
export function openMail(ctx, id) {
  const { store } = ctx
  const rec = () => store.get(id)
  const version = store.get(store.value(rec(), 'version') || '-') || null
  const v = (field) => store.value(rec(), field) || ''
  const now = notice('mail-how')
  const line = (label, test, text) => {
    const said = h('dd', { test: 'mail-' + test })
    return { el: [h('dt', null, label), said], paint() {
      said.textContent = text()
    } }
  }
  const lines = [
    line('To', 'to', () => (v('toName') && v('toName') !== v('to') ? v('toName') + ', ' : '') + v('to') + (v('cc') ? ', copy to ' + v('cc') : '')),
    line('Subject', 'subject', () => v('subject')),
    line('Sent', 'when', () => (ctx.hooks.mail.stateOf(rec()) === 'sent' ? beenWords(dayOf(Date.parse(v('doneAt') || v('at'))), todayOf(ctx)) + (v('service') ? ' with ' + v('service') : v('answer') ? '. ' + v('answer') : '') : 'No')),
  ]
  const text = h('p', { class: 'fl-mail-text', test: 'mail-text' })
  openFields(ctx, id, {
    test: 'mail-window', title: 'Email',
    fields: [
      { el: now.el, paint: () => now.paint(ctx.frozen() ? null : mailNext(ctx, rec())) },
      { el: h('dl', { class: 'fl-mail-facts' }, lines.map((one) => one.el)), paint: () => lines.forEach((one) => one.paint()) },
      { el: text, paint() {
        text.textContent = v('text')
      } },
    ],
    actions: version ? [{ label: 'What was attached', icon: 'text', test: 'mail-paper', always: true, run: () => openCopy(ctx, version) }, { label: 'Send it again\u2026', icon: 'comment', test: 'mail-resend', run: () => sendVersion(ctx, version.id) }].filter((one) => one.always || (['sent', 'cancelled'].includes(ctx.hooks.mail.stateOf(rec())) && !isBack(store, version))) : [],
  })
}

/** What an email was about: "Invoice 2026-A012", "Quote, version 2", "Reminder, 2026-A012". */
function aboutMail(store, rec) {
  const version = store.get(store.value(rec, 'version') || '-') || null
  const v = (field) => (version ? store.value(version, field) : null)
  const reminder = store.value(rec, 'kind') === 'reminder'
  if (!version) return reminder ? 'Reminder' : ''
  if (reminder) return 'Reminder, ' + (v('serial') || 'no number')
  return KIND[v('kind')] + (numbered(v('kind')) ? ' ' + (v('serial') || '') : v('number') > 1 ? ', version ' + v('number') : '')
}
/** The row of an email. */
export function mailRow(ctx, rec) {
  const { store } = ctx
  const next = ctx.frozen() ? null : mailNext(ctx, rec)
  const [first] = next ? next.actions : []
  const project = store.get(store.value(rec, 'project') || '-') || null
  const at = Date.parse(store.value(rec, 'doneAt') || store.value(rec, 'at')) || 0
  return {
    id: rec.id, title: whom(store, rec), line: store.value(rec, 'subject') || '', mark: markOf(ctx, project, project ? undefined : whom(store, rec)),
    facts: [aboutMail(store, rec), beenWords(dayOf(at), todayOf(ctx))],
    cells: { what: aboutMail(store, rec), when: beenWords(dayOf(at), todayOf(ctx)) },
    by: { when: at }, words: [store.value(rec, 'to'), store.value(rec, 'cc'), store.value(rec, 'text')].filter(Boolean).join(' '),
    state: mailMark(ctx, rec), open: () => openMail(ctx, rec.id),
    act: first && !first.quiet ? { label: first.label, run: first.run } : null,
  }
}
/** What did not go out, the newest first. */
export const unsentMails = (ctx) => mailsOf(ctx.store).filter((rec) => ['waiting', 'failed', 'unsure'].includes(ctx.hooks.mail.stateOf(rec)))

/** The view "Emails" of Clients. */
export function mountEmails(ctx) {
  const { store } = ctx
  const how = notice('emails-connect')
  return listPage(ctx, {
    test: 'emails', title: 'Emails',
    lead() {
      const service = ctx.hooks.mail.ready()
      const left = unsentMails(ctx).length
      return [left > 0 && many(left) + (left === 1 ? ' has' : ' have') + ' not gone out.', service && service.says(ctx.services.info(service.id).keys) + ', with ' + service.name + '.'].filter(Boolean).join(' ')
    },
    above: how.el,
    paintAbove: () => how.paint(ctx.hooks.mail.ready() || ctx.frozen() ? null : { tone: 'info', text: 'Email is not connected in this browser. Once it is, the app sends your quotes and invoices itself.', actions: [{ label: 'Connect email\u2026', test: 'emails-connect-go', run: () => connectEmail(ctx) }] }),
    search: 'Search emails',
    filters: [{ id: 'which', label: 'Which', usual: 'all', options: [{ id: 'all', label: 'All' }, { id: 'left', label: 'Not sent' }, { id: 'sent', label: 'Sent' }, { id: 'dropped', label: 'Cancelled' }] }],
    columns: [{ id: 'title', label: 'To' }, { id: 'what', label: 'About', wide: true }, { id: 'when', label: 'When', down: true }, { id: 'state', label: 'State' }],
    read({ which }) {
      const all = mailsOf(store)
      const of = (...states) => all.filter((rec) => states.includes(ctx.hooks.mail.stateOf(rec))).map((rec) => mailRow(ctx, rec))
      const groups = [
        { id: 'left', title: 'Not sent', rows: of('waiting', 'failed', 'unsure', 'going') },
        { id: 'sent', title: 'Sent', rows: of('sent') },
        { id: 'dropped', title: 'Cancelled', rows: of('cancelled') },
      ]
      return { groups: which === 'all' ? groups : groups.filter((one) => one.id === which).map((one) => ({ ...one, title: '' })), counts: { which: { all: all.length, ...Object.fromEntries(groups.map((one) => [one.id, one.rows.length])) } } }
    },
    empty: ({ which }) => (mailsOf(store).length ? { title: { left: 'Every email went out', sent: 'No email was sent yet', dropped: 'No email was cancelled' }[which] } : { title: 'No emails yet', text: 'Open a quote or an invoice and press \u201cSend it\u201d. The paper goes along as a PDF, and here stands whether it was sent.', actions: [{ label: 'To the quotes', test: 'emails-quotes', run: () => ctx.go('sales/quotes') }, { label: 'To the invoices', test: 'emails-invoices', run: () => ctx.go('finance/invoices') }] }),
  })
}
