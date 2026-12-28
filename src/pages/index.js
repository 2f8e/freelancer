// The screen of Freelancer (docs/app/DESIGN.md, section 3): its places, what "New" makes and what Search finds. A place
// without screens is not shown (docs/app/SPEC.md, section 5). The screens of Time are
// those of that app (time-*.js, unchanged: docs/app/SHARED.md).
import { aboutOf, clientOf, contactsOf, nameOf, needsCount, needsYou, projectsIn, stateOf } from '../parts/crm-read.js'
import { cardsDue } from '../parts/board-home.js'
import { bookOf, moneyCount, moneyNeeds } from '../parts/bill-read.js'
import { clientOf as paperFor, KIND } from '../parts/paper-copy.js'
import { standOf } from '../parts/paper-read.js'
import { entryView } from '../parts/time-report.js'
import { hours } from '../parts/time-words.js'
import { mountDiagnostics } from '../shell/diagnostics.js'
import { FIRST_TABS, HISTORY_TAB, LAST_TABS, workspaceTab } from '../shell/settingspages.js'
import { SERVICES } from '../services/index.js'
import { mountInvoices } from './bill-list.js'
import { paperHome } from './bill.js'
import { billMark, newInvoice, newPayment } from './bill-make.js'
import { BOARD_STATE, mountBoardPage, mountBoardStage } from './board.js'
import { BOARD_TABS } from './board-settings.js'
import { FIND_BOARDS, mountBoards, newBoard, newCard } from './boards.js'
import { mountBringIn } from './bring-in.js'
import { mountClient, mountClients } from './clients.js'
import { aboutLine, kindWords, pathOf } from './common.js'
import { mountEmails, openMail, sendVersion, unsentMails } from './mail.js'
import { mountMail } from './mail-out.js'
import { newClient, newFollowUp, newLead, newNote, newProject } from './make.js'
import { mountPaper } from './paper.js'
import { mountQuotes, paperState, quotesWaiting } from './paper-list.js'
import { BUSINESS_TAB, newQuote, newSpec } from './paper-make.js'
import { EXPORT_TAB, mountExport } from './export.js'
import { mountProject } from './project.js'
import { mountDoneWork, mountLeads, mountOpenWork } from './projects.js'
import { placeWords, todayOf } from './time-common.js'
import { mountEntries, mountReport } from './time-lists.js'
import { newTime, newTimer, openTime } from './time-make.js'
import { timeSettings } from './time-settings.js'
import { mountTimer } from './time-timer.js'
import { mountWeek } from './time-week.js'
import { expenseLine, expenseTitle, mountExpenses, newExpense, openExpense } from './spend.js'
import { mountToday } from './today.js'
import { mountYear } from './year.js'

/** What the screens of Time ask of this app (time-common.js): leads can be worked for as well, and stand last. */
function forTime(ctx) {
  const { store, hooks } = ctx
  hooks.timeProjects = () => [...projectsIn(store, 'open'), ...projectsIn(store, 'lead')]
  hooks.timeProjectLine = (rec) => (stateOf(store, rec) === 'lead' ? aboutLine(ctx, rec) : clientOf(store, rec) ? nameOf(store, clientOf(store, rec)) : '')
  hooks.timeNewProject = (client) => (client && store.value(store.get(client), 'rate') !== null ? { rate: store.value(store.get(client), 'rate') } : {})
}
/** Time that is on an invoice says so in Time's lists; what somebody was billed is not changed there. */
function billedTime(ctx) {
  ctx.hooks.timeHeld = (id) => {
    const book = bookOf(ctx.store)
    const [first] = book.claims.get(id) || []
    if (!first) return null
    const path = ctx.store.get(first.invoice) ? 'document/' + first.invoice : 'finances/invoices'
    return first.sent ? { mark: 'invoice ' + first.serial, firm: true, why: 'It is on invoice ' + first.serial + '. What somebody was billed stays as it is: correct the invoice, and this time can be changed and billed again.', label: 'Open the invoice', run: () => ctx.go(path) } : { mark: 'on a draft' }
  }
}
/** A window that made a paper hands it to the Send window, which knows that one (bill-make.js). */
const sendingLater = (ctx) => void (ctx.hooks.sendVersion = (id) => sendVersion(ctx, id))
const billOf = (ctx, rec) => bookOf(ctx.store).invoices.get(rec.id)
/** An entry as Search shows it. */
const entry = (ctx, rec) => entryView(ctx.store, rec, ctx.now())

export const SCREEN = {
  start: 'today',
  pages: [
    { id: 'today', label: 'Today', icon: 'sun', words: 'home overview follow-ups reminders', mount: mountToday, count: (ctx) => needsCount(ctx.store, ctx.now()) + cardsDue(ctx.store, todayOf(ctx)).length + moneyCount(ctx.store, todayOf(ctx)) + unsentMails(ctx).length },
    { id: 'projects', label: 'Projects', icon: 'folder', words: 'jobs work', views: [
      { id: 'leads', label: 'Leads', words: 'requests inquiries prospects export csv spreadsheet', mount: mountLeads, count: (ctx) => needsYou(ctx.store, ctx.now()).quiet.length },
      { id: 'open', label: 'Open', words: 'active current export csv spreadsheet', mount: mountOpenWork },
      { id: 'done', label: 'Done', words: 'finished lost archive export csv spreadsheet', mount: mountDoneWork },
      { id: 'boards', label: 'Boards', words: 'kanban cards lists planfile tasks to do timeline', mount: mountBoards },
    ] },
    { id: 'clients', label: 'Clients', icon: 'user', words: 'customers people', views: [
      { id: 'all', label: 'All', words: 'customers contacts people companies delete erase remove export csv spreadsheet', mount: mountClients },
      { id: 'emails', label: 'Emails', words: 'mail messages sent outbox sending smtp2go', mount: mountEmails, count: (ctx) => unsentMails(ctx).length },
    ] },
    { id: 'time', label: 'Time', icon: 'clock', words: 'hours', views: [
      { id: 'week', label: 'Week', words: 'timesheet table', mount: mountWeek },
      { id: 'entries', label: 'Entries', words: 'log list', mount: mountEntries },
      { id: 'report', label: 'Report', words: 'sums export csv spreadsheet print', mount: mountReport },
    ] },
    { id: 'finances', label: 'Finances', icon: 'tag', words: 'money', views: [
      { id: 'quotes', label: 'Quotes', words: 'offers estimates proposals prices export csv spreadsheet', mount: mountQuotes, count: quotesWaiting },
      { id: 'invoices', label: 'Invoices', words: 'bills payments owed paid overdue numbers credit notes export csv spreadsheet', mount: mountInvoices, count: (ctx) => moneyNeeds(ctx.store, todayOf(ctx)).late.length },
      { id: 'expenses', label: 'Expenses', words: 'costs spending receipts purchases paid export csv spreadsheet', mount: mountExpenses },
      { id: 'year', label: 'Year', words: 'income profit tax totals sums report export csv spreadsheet print accountant bookkeeping', mount: mountYear },
    ] },
  ],
  records: { board: { page: 'projects', mount: mountBoardPage }, project: { page: 'projects', mount: mountProject }, customer: { page: 'clients', mount: mountClient }, document: { page: paperHome, mount: mountPaper } },
  make: [
    { id: 'lead', label: 'Lead', icon: 'bolt', run: newLead },
    { id: 'project', label: 'Project', icon: 'folder', run: newProject },
    { id: 'client', label: 'Client', icon: 'user', run: newClient },
    { id: 'spec', label: 'Spec', icon: 'edit', run: newSpec },
    { id: 'quote', label: 'Quote', icon: 'tag', run: newQuote },
    { id: 'invoice', label: 'Invoice', icon: 'tag', run: newInvoice },
    { id: 'payment', label: 'Payment', icon: 'check', run: newPayment },
    { id: 'expense', label: 'Expense', icon: 'tag', run: newExpense },
    { id: 'time', label: 'Time', icon: 'clock', run: newTime },
    { id: 'timer', label: 'Start timer', icon: 'play', run: newTimer },
    { id: 'card', label: 'Card', icon: 'check', run: newCard },
    { id: 'board', label: 'Board', icon: 'board', run: newBoard },
    { id: 'follow', label: 'Follow-up', icon: 'calendar', run: newFollowUp },
    { id: 'note', label: 'Note or call', icon: 'comment', run: newNote },
  ],
  find: {
    customer: { icon: 'user', fields: ['name', 'email', 'phone', 'website', 'address', 'notes'], line: (ctx, rec) => contactsOf(ctx.store, rec.id).map((one) => nameOf(ctx.store, one)).join(', ') },
    project: { icon: 'folder', fields: ['name', 'asked', 'source'], line: aboutLine, more: (ctx, rec) => nameOf(ctx.store, clientOf(ctx.store, rec)), all: (ctx) => projectsIn(ctx.store, 'open', 'lead', 'done', 'lost') },
    document: { icon: 'tag', fields: ['title'], more: (ctx, rec) => ctx.store.list('version', { where: { document: rec.id } }).map((one) => ctx.store.value(one, 'serial') || '').join(' '), line: (ctx, rec) => [KIND[ctx.store.value(rec, 'kind')], (billOf(ctx, rec) ? billMark(billOf(ctx, rec), todayOf(ctx)) : paperState(ctx.store.value(rec, 'kind'), standOf(ctx.store, rec, todayOf(ctx)))).word, nameOf(ctx.store, paperFor(ctx.store, rec))].filter(Boolean).join(' \u00b7 ') },
    ...FIND_BOARDS,
    contact: { icon: 'user', fields: ['name', 'role', 'email', 'phone'], line: (ctx, rec) => nameOf(ctx.store, ctx.store.get(rec.customer)), path: (ctx, rec) => 'customer/' + rec.customer + '/contacts' },
    activity: { icon: 'comment', fields: ['text'], title: (ctx, rec) => ctx.store.value(rec, 'text') || kindWords(ctx.store, rec), line: (ctx, rec) => nameOf(ctx.store, aboutOf(ctx.store, rec)), path: (ctx, rec) => (aboutOf(ctx.store, rec) ? pathOf(aboutOf(ctx.store, rec)) + '/activity' : 'today') },
    task: { icon: 'check', fields: ['name'], line: (ctx, rec) => nameOf(ctx.store, ctx.store.get(rec.project)), path: (ctx, rec) => 'project/' + rec.project + '/work' },
    time: { icon: 'clock', fields: ['note', 'projectName', 'taskName'], title: (ctx, rec) => ctx.store.value(rec, 'note') || placeWords(entry(ctx, rec)), line: (ctx, rec) => [entry(ctx, rec).day, hours(entry(ctx, rec).seconds) + ' h', placeWords(entry(ctx, rec))].filter(Boolean).join(' \u00b7 '), path: () => 'time/entries', open: (ctx, rec) => openTime(ctx, rec.id) },
    message: { icon: 'comment', fields: ['subject', 'toName', 'to', 'text'], line: (ctx, rec) => 'Email to ' + ctx.store.value(rec, 'to'), path: () => 'clients/emails', open: (ctx, rec) => openMail(ctx, rec.id) },
    expense: { icon: 'tag', fields: ['payee', 'text', 'category', 'receipt', 'projectName'], title: expenseTitle, line: expenseLine, path: () => 'finances/expenses', open: (ctx, rec) => openExpense(ctx, rec.id) },
  },
  services: SERVICES,
  features: [forTime, billedTime, mountTimer, mountMail, sendingLater, mountBringIn, mountExport, mountBoardStage],
  state: BOARD_STATE,
  tabs: [...FIRST_TABS, workspaceTab(timeSettings), BUSINESS_TAB, ...BOARD_TABS, EXPORT_TAB, HISTORY_TAB, ...LAST_TABS],
  diagnostics: mountDiagnostics,
}
