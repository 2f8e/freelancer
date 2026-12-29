// The page of a project, from the first call to the end. Its steps are its parts; those that are not built yet are not
// shown (docs/app/SPEC.md, section 5).
import { boardsIn } from '../parts/board-home.js'
import { backToLead, finishProject, removeWork, reopenProject, startWork } from '../parts/crm-actions.js'
import { clientOf, nameOf, nextFollowUp, stateOf } from '../parts/crm-read.js'
import { colourOf } from '../parts/time-colour.js'
import { billState, invoicesOn, workOn, worthBilling } from '../parts/bill-read.js'
import { papersIn, standOf } from '../parts/paper-read.js'
import { goesOn, repeatsOf } from '../parts/repeat-read.js'
import { running } from '../parts/time-actions.js'
import { spent } from '../parts/time-report.js'
import { beenWords } from '../parts/time-days.js'
import { amount } from '../parts/time-words.js'
import { button, h } from '../shell/dom.js'
import { recordField } from '../shell/pieces.js'
import { recordPage } from '../shell/recordpage.js'
import { dateWords, dueState, followWords, reachWords, stateMarkOf } from './common.js'
import { finishFollowUp, mountFeed } from './feed.js'
import { remindOf } from './mail.js'
import { loseIt, newContact, newFollowUp } from './make.js'
import { openReport } from './export.js'
import { mountPeople, mountReach } from './people.js'
import { planFields } from './ahead.js'
import { boardStep, mountProjectBoards } from './boards.js'
import { billStep, mountProjectBills } from './bill-list.js'
import { sourceButton } from './sources.js'
import { billIt, enterPayment } from './bill-make.js'
import { mountPapers, stepState } from './paper-list.js'
import { acceptIt, declineIt, quoteFor, specFor } from './paper-make.js'
import { canGrow, mountExtra, newExtra } from './extra.js'
import { mountRetainer, newRepeat } from './repeat.js'
import { mountBudget } from './time-budget.js'
import { currencyOf, moneySmart, todayOf } from './time-common.js'
import { mountProjectExpenses, newExpense, paidOut } from './spend.js'
import { newTime, newTimer, stopIt } from './time-make.js'
import { billingFields, billingWords, budgetState, colourField, mountProjectTime, mountTasks, projectMark, spentWords } from './time-work.js'

const HOME = { lead: { label: 'Leads', path: 'sales/leads' }, open: { label: 'Projects', path: 'work/projects' }, done: { label: 'Projects', path: 'work/projects' }, lost: { label: 'Projects', path: 'work/projects' } }

export function mountProject(ctx, at) {
  const { store } = ctx
  const id = () => at.id
  const about = { type: 'project', id: at.id }
  const step = (label, run, words) => ctx.act(label, () => {
    run()
    ctx.sayUndo(words, 'project')
  })

  /** Whom it is for, on both steps: it is looked up and put right wherever somebody is. */
  const people = () => mountPeople(ctx, id)
  const card = (...parts) => ({ el: h('div', { class: 'pf-card pf-stack' }, parts.map((part) => part.el)), paint: () => parts.forEach((part) => part.paint()) })
  const pair = (...parts) => ({ el: h('div', { class: 'pf-pair' }, parts.map((part) => part.el)), paint: () => parts.forEach((part) => part.paint()) })

  function remove() {
    const { path } = HOME[stateOf(store, store.get(at.id))]
    const kept = paidOut(store, at.id) > 0
    const boards = [false, true].some((archived) => boardsIn(store, { archived, project: at.id }).length > 0)
    removeWork(store, at.id)
    ctx.go(path)
    ctx.sayUndo('Project deleted. ' + (boards ? 'Its boards stay, and so does the time spent' + (kept ? ' and expenses' : '') : kept ? 'Time and expenses stay' : 'The time spent stays'), 'project')
  }
  /** What is seldom done stands below everything else, but in sight. */
  function seldom() {
    const lead = button('Make it a lead again', { class: 'pf-btn pf-quiet', test: 'end-lead', icon: 'back', onclick: () => step('Back to the leads', () => backToLead(store, at.id), 'It is a lead again') })
    const report = button('Report for somebody else\u2026', { class: 'pf-btn pf-quiet', test: 'end-report', icon: 'text', onclick: () => openReport(ctx, at.id) })
    const gone = button('Delete project', { class: 'pf-btn pf-quiet', test: 'end-delete', icon: 'trash', onclick: () => ctx.act('Delete project', remove) })
    return { el: h('div', { class: 'fl-end' }, report, lead, gone), paint() {
      gone.hidden = ctx.frozen()
      lead.hidden = ctx.frozen() || stateOf(store, store.get(at.id)) !== 'open'
    } }
  }

  function mountLead() {
    return card(
      people(),
      recordField(ctx, { id, field: 'asked', label: 'What they asked for', long: true, test: 'project-asked', placeholder: 'In their words' }),
      pair(
        recordField(ctx, { id, field: 'expected', label: 'What it could be worth', test: 'project-expected', ...moneySmart(ctx) }),
        sourceButton(ctx, at.id, 'project-source'),
      ),
      pair(...planFields(ctx, id)),
      colourField(ctx, at.id),
      seldom(),
    )
  }

  const stack = (parts) => ({ el: h('div', { class: 'pf-stack' }, parts.map((part) => part.el)), paint: () => parts.forEach((part) => part.paint()) })
  /** How far it is stands first. The tasks and the time are the skeleton of the work; whom it is for and what it costs stand between them. */
  function mountWork() {
    return stack([mountRetainer(ctx, at.id), mountBudget(ctx, at.id), mountTasks(ctx, at.id), mountExtra(ctx, at.id), mountProjectBoards(ctx, at.id), card(people(), billingFields(ctx, at.id), pair(...planFields(ctx, id)), colourField(ctx, at.id)), mountProjectTime(ctx, at.id), mountProjectExpenses(ctx, at.id), seldom()])
  }
  /** What each step says on its tab: what became of it, and that it is over. */
  function leadStep(rec) {
    const now = stateOf(store, rec)
    const source = store.value(rec, 'source')
    if (now === 'lead' || now === 'lost') return source ? { word: source } : null
    return { word: source || 'Won', done: true }
  }
  function workStep(rec) {
    const word = spentWords(ctx, rec) || billingWords(ctx, rec)
    const budget = store.value(rec, 'budget')
    const done = stateOf(store, rec) === 'done'
    return word || done ? { word: word || 'Finished', tone: (budgetState(ctx, rec) || {}).tone, done, part: budget ? (spent(store).get(rec.id) || 0) / (budget * 60) : null, colour: colourOf(store, rec) } : null
  }

  /** What to do now: the follow-up that is planned, and what the state of the project leads to. */
  function next(rec) {
    const now = stateOf(store, rec)
    const follow = nextFollowUp(store, about)
    const due = follow && dueState(ctx, follow)
    const planned = follow && followWords(store, follow) + (due ? ', ' + due.word : '')
    const done = { label: 'Done', test: 'next-done', run: () => finishFollowUp(ctx, follow.id) }
    const plan = { label: 'Plan next step', test: 'next-plan', run: () => newFollowUp(ctx, about) }
    const quotes = papersIn(store, at.id, 'quote').map((doc) => ({ doc, stand: standOf(store, doc, todayOf(ctx)) }))
    const waits = quotes.find(({ stand }) => ['out', 'late'].includes(stand.now))
    const draft = quotes.find(({ stand }) => stand.now === 'draft')
    const specs = papersIn(store, at.id, 'spec')
    const quote = waits ? [] : draft ? [{ label: 'Finish the quote', test: 'next-quote-draft', quiet: true, run: () => ctx.go('document/' + draft.doc.id) }] : [{ label: specs.length ? 'Make the quote' : 'Make a quote', test: 'next-quote', quiet: true, run: () => quoteFor(ctx, at.id) }]
    if (waits && !(due && due.tone !== 'plain')) { // what they answer decides what comes next, unless something is due before
      const days = beenWords(store.value(waits.stand.last, 'copy').day, todayOf(ctx))
      return { text: 'They have the quote since ' + days + (waits.stand.now === 'late' ? ', and its last day is over.' : '.') + (follow ? ' Next: ' + planned + '.' : ''), tone: waits.stand.now === 'late' ? 'warn' : 'info', actions: [{ label: 'Accepted\u2026', test: 'next-accept', icon: 'check', run: () => acceptIt(ctx, waits.doc.id) }, { label: 'Declined', test: 'next-decline', quiet: true, run: () => declineIt(ctx, waits.doc.id) }, follow ? { ...done, quiet: true } : { ...plan, label: 'Plan a follow-up', quiet: true }] }
    }
    // Money that is late comes before everything but what is due today
    const { sent, drafts } = invoicesOn(store, at.id)
    const slow = sent.map((one) => ({ one, state: billState(one, todayOf(ctx)) })).filter(({ state }) => state.now === 'late').sort((a, b) => b.state.late - a.state.late)[0]
    if (slow && !(due && due.tone !== 'plain')) {
      return { text: 'Invoice ' + slow.one.serial + ' is ' + (slow.state.late === 1 ? 'a day' : slow.state.late + ' days') + ' late: ' + amount(slow.one.open, slow.one.currency) + '.', tone: 'bad', actions: [{ label: 'Enter a payment', test: 'next-pay', icon: 'check', run: () => enterPayment(ctx, slow.one.id) }, { label: 'Remind them\u2026', test: 'next-remind', quiet: true, run: () => remindOf(ctx, slow.one.id) }] }
    }
    const work = workOn(store, at.id)
    const bill = drafts.length ? { label: 'Finish the invoice', test: 'next-bill-draft', run: () => ctx.go('document/' + drafts[0].id) } : work && worthBilling(work) ? { label: 'Make an invoice' + (work.sum ? ' (' + amount(work.sum, currencyOf(ctx)) + ')' : ''), test: 'next-bill', run: () => billIt(ctx, { project: at.id }) } : null
    const settled = !bill && sent.length > 0 && sent.every((one) => one.open <= 0) && !repeatsOf(store, at.id).some((one) => goesOn(store, one))
    if (now === 'lead') {
      const others = [...(specs.length || quotes.length ? [] : [{ label: 'Write the spec', test: 'next-spec', quiet: true, run: () => specFor(ctx, at.id) }]), ...quote, { label: 'Start work', test: 'next-start', quiet: true, run: () => step('Start work', () => startWork(store, at.id), 'It is an open project now') }, { label: 'Lost\u2026', test: 'next-lost', quiet: true, run: () => loseIt(ctx, at.id) }]
      return follow ? { text: 'Next: ' + planned, tone: due ? due.tone : 'info', actions: [done, ...others] } : { text: 'Nothing is planned. When do you get back to them?', tone: 'warn', actions: [plan, ...others] }
    }
    if (now === 'open') {
      const [run] = running(store).filter((entry) => entry.project === at.id)
      const timer = run ? { label: 'Stop the timer', test: 'next-stop', icon: 'stop', run: () => stopIt(ctx, run.id) } : { label: 'Start the timer', test: 'next-timer', icon: 'play', run: () => newTimer(ctx, about) }
      const finish = { label: 'Finish project', test: 'next-finish', quiet: true, run: () => step('Finish project', () => finishProject(store, at.id), 'Finished') }
      return follow ? { text: 'Next: ' + planned, tone: due ? due.tone : 'info', actions: [done, { ...timer, quiet: true }, ...(bill ? [{ ...bill, quiet: true }] : []), finish] } : settled && !run ? { text: 'Everything is billed and paid.', tone: 'good', actions: [{ ...finish, quiet: false }, { ...timer, quiet: true }] } : { text: run ? 'The timer runs.' : 'Work is under way.', actions: [timer, ...(bill ? [{ ...bill, quiet: true }] : []), finish] }
    }
    const again = { label: 'Open again', test: 'next-again', quiet: true, run: () => step('Open project again', () => reopenProject(store, at.id), 'It is open again') }
    if (now === 'done') return bill ? { text: drafts.length ? 'This project is finished, but an invoice was not given out.' : 'This project is finished, but not all of it is billed.', tone: 'warn', actions: [bill, again] } : { text: 'This project is finished.', tone: 'good', actions: [again] }
    return { text: 'This came to nothing' + (store.value(rec, 'lost') ? ': ' + store.value(rec, 'lost') : '.'), actions: [{ label: 'Make it a lead again', test: 'next-lead', quiet: true, run: () => step('Back to the leads', () => backToLead(store, at.id), 'It is a lead again') }] }
  }

  return recordPage(ctx, at, {
    test: 'project-page',
    what: 'project',
    name: 'name',
    up(rec) {
      const client = clientOf(store, rec)
      return client ? { label: nameOf(store, client), path: 'customer/' + client.id } : HOME[stateOf(store, rec)]
    },
    mark: (rec) => projectMark(ctx, rec),
    state: (rec) => stateMarkOf(store, rec),
    facts(rec) {
      const expected = store.value(rec, 'expected')
      const lead = stateOf(store, rec) === 'lead'
      return [{ icon: 'user', text: reachWords(ctx, rec) }, { icon: 'tag', text: lead && expected !== null ? 'about ' + amount(expected, currencyOf(ctx)) : billingWords(ctx, rec) }, { icon: 'clock', text: spentWords(ctx, rec) + (budgetState(ctx, rec) ? ', ' + budgetState(ctx, rec).word : '') }, { icon: 'calendar', text: store.value(rec, 'due') && ['lead', 'open'].includes(stateOf(store, rec)) ? 'finish by ' + dateWords(store.value(rec, 'due'), todayOf(ctx)) : '' }]
    },
    next(rec) {
      const now = next(rec)
      const board = boardStep(ctx, at.id)
      return board ? { ...now, actions: [...now.actions, board] } : now
    },
    tabs: [
      { id: 'lead', label: 'Lead', state: leadStep, mount: mountLead },
      { id: 'spec', label: 'Spec', state: () => stepState(ctx, at.id, 'spec'), mount: () => mountPapers(ctx, at.id, 'spec') },
      { id: 'quote', label: 'Quote', state: () => stepState(ctx, at.id, 'quote'), mount: () => mountPapers(ctx, at.id, 'quote') },
      { id: 'work', label: 'Work', state: workStep, mount: mountWork },
      { id: 'invoices', label: 'Invoices', state: () => billStep(ctx, at.id), mount: () => mountProjectBills(ctx, at.id) },
      { id: 'activity', label: 'Activity', aside: true, mount: () => stack([mountReach(ctx, at.id), mountFeed(ctx, about)]) },
    ],
    first: (rec) => (['lead', 'lost'].includes(stateOf(store, rec)) ? 'lead' : 'work'),
    menu(rec) {
      const now = stateOf(store, rec)
      const client = clientOf(store, rec)
      return [
        ['lead', 'open'].includes(now) && { label: 'Add time', icon: 'clock', test: 'project-menu-time', run: () => newTime(ctx, about) },
        ['lead', 'open'].includes(now) && { label: 'Add expense', icon: 'tag', test: 'project-menu-expense', run: () => newExpense(ctx, about) },
        canGrow(ctx, rec) && { label: 'Quote extra work\u2026', icon: 'plus', test: 'project-menu-extra', run: () => newExtra(ctx, at.id) },
        ['lead', 'open'].includes(now) && { label: 'Repeating invoice or retainer\u2026', icon: 'repeat', test: 'project-menu-repeat', run: () => newRepeat(ctx, about) },
        { label: 'Plan a follow-up', icon: 'calendar', test: 'project-follow', run: () => newFollowUp(ctx, about) },
        { label: 'Report for somebody else\u2026', icon: 'text', test: 'project-report', run: () => openReport(ctx, at.id) },
        client && { label: 'New contact at ' + nameOf(store, client), icon: 'user', test: 'project-new-contact', run: () => newContact(ctx, client.id) },
        now === 'open' && { label: 'Make it a lead again', icon: 'back', test: 'project-lead', run: () => step('Back to the leads', () => backToLead(store, at.id), 'It is a lead again') },
        { label: 'Delete project', icon: 'trash', danger: true, test: 'project-delete', run: () => ctx.act('Delete project', remove) },
      ]
    },
  })
}
