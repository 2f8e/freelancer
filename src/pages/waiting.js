// What waits for somebody, as cards of the queue on Home (docs/app/DESIGN.md, section 15): each says what it is, about whom,
// and has the button that does it. What is there is asked of the records, by the same code that counts it.
import { aboutOf, clientOf, lastTouch, nameOf, needsYou } from '../parts/crm-read.js'
import { boardName, cardName, cardsDue, projectOf } from '../parts/board-home.js'
import { billState, moneyNeeds, remindedAt } from '../parts/bill-read.js'
import { projectsBilled } from '../parts/round-read.js'
import { worthOf } from '../parts/paper-read.js'
import { dayOf } from '../parts/time-count.js'
import { agoWords, beenWords, dayWords } from '../parts/time-days.js'
import { amount } from '../parts/time-words.js'
import { setCardDone } from './board/actions.js'
import { billRow, troubleRow, workRow } from './bill-list.js'
import { enterPayment, workWords } from './bill-make.js'
import { dueState, followWords, markOf, pathOf } from './common.js'
import { finishFollowUp, openNote } from './feed.js'
import { mailRow, remindOf, unsentMails } from './mail.js'
import { newFollowUp } from './make.js'
import { worthWords } from './paper-list.js'
import { repeatsWaiting } from './repeat.js'
import { taxCards } from './taxes.js'
import { count, currencyOf, todayOf } from './time-common.js'

const MOST_CARDS = 5
const capital = (text) => text.slice(0, 1).toUpperCase() + text.slice(1)
const sentence = (...parts) => parts.filter(Boolean).map((one) => capital(one)).join('. ')

/** What a thing is about: the project with its client, or the client. → { name, line, mark, project } */
function whose(ctx, project, client, name = '') {
  const { store } = ctx
  const [first, second] = [project, client].filter(Boolean)
  return first ? { name: nameOf(store, first), line: second ? nameOf(store, second) : '', mark: markOf(ctx, first), project: project ? project.id : null } : { name, line: '', mark: name ? markOf(ctx, null, name) : null, project: null }
}

/** All of it, the most urgent first. Each is what createQueue takes, with `kind` and the id of its project, if it has one. */
export function waitingFor(ctx) {
  const { store } = ctx
  const today = todayOf(ctx)
  const { due, quiet, quotes } = needsYou(store, ctx.now())
  const { late, bill, trouble } = moneyNeeds(store, today)
  const only = (ids) => (ids.length === 1 ? store.get(ids[0]) || null : null)

  const troubles = trouble.map((one) => {
    const row = troubleRow(ctx, one)
    return { ...row, kind: 'trouble', text: row.facts.filter(Boolean).join(', '), act: row.act || { label: 'Look at it', run: row.open } }
  })
  const mails = unsentMails(ctx).map((rec) => {
    const row = mailRow(ctx, rec)
    return { ...row, kind: 'mail', title: 'Email not sent: ' + (row.line || 'no subject'), text: row.facts.filter(Boolean).join(', '), name: row.title, line: '', mark: markOf(ctx, null, row.title), act: row.act || { label: 'See the email', run: row.open } }
  })
  const follows = due.map((rec) => {
    const on = aboutOf(store, rec)
    const project = on && on.type === 'project' ? on : null
    return {
      id: rec.id, kind: 'due', title: followWords(store, rec), state: dueState(ctx, rec), ...whose(ctx, project, project ? clientOf(store, project) : on),
      ...(on ? { path: pathOf(on) } : { open: () => openNote(ctx, rec.id) }),
      act: { label: 'Done', icon: 'check', run: () => finishFollowUp(ctx, rec.id) },
      menu: () => [{ label: 'Change it, or another day\u2026', icon: 'calendar', test: 'wait-change', run: () => openNote(ctx, rec.id) }],
    }
  })
  /** Cards whose day has come. A board that was left alone may have a hundred: then the boards say how many. */
  const all = cardsDue(store, today)
  const cards = all.slice(0, MOST_CARDS).map(({ card, board }) => {
    const project = projectOf(store, board)
    const about = whose(ctx, project, null, boardName(store, board))
    return {
      id: card.id, kind: 'card', title: cardName(store, card), state: dueState(ctx, card), ...about, line: project ? boardName(store, board) : '', open: () => ctx.hooks.timeOpenCard(card.id),
      act: { label: 'Done', icon: 'check', run: () => ctx.act('Mark card done', () => {
        if (setCardDone(store, card.id, true, { now: ctx.now })) ctx.sayUndo('Card done', 'card')
      }) },
    }
  })
  if (all.length > cards.length) cards.push({ id: 'more-cards', kind: 'card', title: count(all.length - cards.length, 'more card is due', 'more cards are due'), text: 'Every board says how many of its cards are overdue.', act: { label: 'See the boards', icon: 'board', run: () => ctx.go('work/boards') } })
  const invoices = late.map((one) => {
    const row = billRow(ctx, one)
    const reminded = remindedAt(store, one.id)
    const days = billState(one, today).late
    const pay = { label: 'Enter payment', icon: 'check', run: () => enterPayment(ctx, one.id) }
    return {
      ...row, kind: 'late', title: 'Invoice ' + one.serial + ' is ' + count(days, 'day', 'days') + ' late', text: sentence(one.paid > 0 && amount(one.paid, one.currency) + ' of it is paid', reminded ? 'They were reminded ' + agoWords(dayOf(reminded), today) : 'Nobody was reminded yet'),
      state: null, ...whose(ctx, only(projectsBilled(store, one)), null, one.to), line: one.to,
      act: reminded ? pay : { label: 'Remind them\u2026', icon: 'mail', run: () => remindOf(ctx, one.id) },
      menu: () => [!reminded && { ...pay, test: 'bill-pay' }, ...row.menu()],
    }
  })
  const works = bill.map((one) => {
    const row = workRow(ctx, one)
    const project = only(one.works.filter((work) => work.project).map((work) => work.key))
    return {
      ...row, kind: 'bill', title: capital(workWords(ctx, one.works)) + ' not billed yet', text: sentence(one.since && 'since ' + beenWords(one.since, today), one.works.some((work) => work.unpriced > 0) && 'some of it has no rate'),
      ...whose(ctx, one.works.length === 1 ? project : null, one.client ? store.get(one.client) : null, row.title), act: { ...row.act, icon: 'bill' },
    }
  })
  const asked = quotes.map(({ doc, stand }) => {
    const project = store.get(store.value(doc, 'project') || '-') || null
    const title = store.value(doc, 'title')
    return {
      id: doc.id, kind: 'quote', path: 'document/' + doc.id, amount: worthWords(ctx, worthOf(store, doc, stand)),
      title: stand.now === 'late' ? 'Your quote was valid until ' + dayWords(stand.until, today) : 'No answer to your quote for ' + count(stand.waiting, 'day', 'days'), text: title && (!project || title !== nameOf(store, project)) ? title : '',
      ...whose(ctx, project, project ? clientOf(store, project) : store.get(store.value(doc, 'customer') || '-') || null, title || 'Quote'),
      act: project ? { label: 'Plan a follow-up', icon: 'calendar', run: () => newFollowUp(ctx, { type: 'project', id: project.id }) } : { label: 'Open the quote', icon: 'text', run: () => ctx.go('document/' + doc.id) },
      menu: project && (() => [{ label: 'Open the quote', icon: 'text', test: 'wait-quote', run: () => ctx.go('document/' + doc.id) }]),
    }
  })
  const leads = quiet.map((rec) => {
    const last = lastTouch(store, rec)
    const expected = store.value(rec, 'expected')
    return {
      id: rec.id, kind: 'quiet', title: 'Nothing is planned for this lead', text: last < today ? 'Last contact ' + agoWords(last, today) + '.' : '', amount: expected ? '~' + amount(expected, currencyOf(ctx)) : '',
      ...whose(ctx, rec, clientOf(store, rec)), path: pathOf(rec), act: { label: 'Plan next step', icon: 'calendar', run: () => newFollowUp(ctx, { type: 'project', id: rec.id }) },
    }
  })
  return [...troubles, ...mails, ...follows, ...cards, ...taxCards(ctx), ...invoices, ...repeatsWaiting(ctx, whose), ...works, ...asked, ...leads]
}

/** The same as a number, for the menu. */
export function waitingCount(ctx) {
  return waitingFor(ctx).length
}
