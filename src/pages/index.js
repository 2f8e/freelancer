// The screen of Freelancer (docs/app/DESIGN.md, section 3): its places, what "New" makes and what Search finds. A place
// without screens is not shown (docs/app/SPEC.md, section 5). The screens of Time are
// those of that app (time-*.js, unchanged: docs/app/SHARED.md).
import { aboutOf, clientOf, contactsOf, nameOf, needsYou, projectsIn, stateOf } from '../parts/crm-read.js'
import { bookOf, moneyNeeds } from '../parts/bill-read.js'
import { clientOf as paperFor, KIND } from '../parts/paper-copy.js'
import { standOf } from '../parts/paper-read.js'
import { repeatsDue } from '../parts/repeat-read.js'
import { beenWords } from '../parts/time-days.js'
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
import { aboutLine, kindWords, markOf, pathOf } from './common.js'
import { mountEmails, openMail, sendVersion, unsentMails } from './mail.js'
import { mountMail } from './mail-out.js'
import { mountPay } from './pay-out.js'
import { newClient, newFollowUp, newLead, newNote, newProject } from './make.js'
import { mountPaper } from './paper.js'
import { mountQuotes, paperState, quotesWaiting } from './paper-list.js'
import { BUSINESS_TAB, newQuote, newSpec } from './paper-make.js'
import { EXPORT_TAB, mountExport } from './export.js'
import { mountProject } from './project.js'
import { mountWork, projectHome } from './projects.js'
import { mountLeads } from './leads.js'
import { placeWords, projectMark, todayOf } from './time-common.js'
import { mountEntries, mountReport } from './time-lists.js'
import { newTime, newTimer, openTime } from './time-make.js'
import { timeSettings } from './time-settings.js'
import { mountTimer } from './time-timer.js'
import { mountWeek } from './time-week.js'
import { expenseLine, expenseTitle, mountExpenses, newExpense, openExpense } from './spend.js'
import { mountHome } from './home.js'
import { mountAhead } from './ahead.js'
import { mountFinance } from './finance.js'
import { newExtra } from './extra.js'
import { mountRepeats, newRepeat } from './repeat.js'
import { mountSaved, openSaved, openTemplate } from './saved.js'
import { mountTaxes, taxCards } from './taxes.js'
import { mountYear } from './year.js'
import { waitingCount } from './waiting.js'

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
    const path = ctx.store.get(first.invoice) ? 'document/' + first.invoice : 'finance/invoices'
    return first.sent ? { mark: 'invoice ' + first.serial, firm: true, why: 'It is on invoice ' + first.serial + '. What somebody was billed stays as it is: correct the invoice, and this time can be changed and billed again.', label: 'Open the invoice', run: () => ctx.go(path) } : { mark: 'on a draft' }
  }
}
/** A window that made a paper hands it to the Send window, which knows that one (bill-make.js). */
const sendingLater = (ctx) => void (ctx.hooks.sendVersion = (id) => sendVersion(ctx, id))
/** The lists of invoices offer to plan one, and the plans show invoices. */
const repeatingLater = (ctx) => void (ctx.hooks.newRepeat = (about) => newRepeat(ctx, about))
/** The quotes of a project offer extra work, whose card shows quotes. */
const extraLater = (ctx) => void (ctx.hooks.newExtra = (project) => newExtra(ctx, project))
const billOf = (ctx, rec) => bookOf(ctx.store).invoices.get(rec.id)
/** An entry as Search shows it. */
const entry = (ctx, rec) => entryView(ctx.store, rec, ctx.now())

export const SCREEN = {
  start: 'home',
  pages: [
    { id: 'home', label: 'Home', icon: 'home', words: 'today overview dashboard follow-ups reminders waiting', mount: mountHome, count: waitingCount },
    { id: 'sales', label: 'Sales', icon: 'filter', words: 'crm customers', views: [
      { id: 'leads', label: 'Leads', icon: 'bolt', words: 'requests inquiries prospects export csv spreadsheet', mount: mountLeads, count: (ctx) => needsYou(ctx.store, ctx.now()).quiet.length },
      { id: 'quotes', label: 'Quotes', icon: 'text', words: 'offers estimates proposals prices export csv spreadsheet', mount: mountQuotes, count: quotesWaiting },
      { id: 'clients', label: 'Clients', icon: 'users', words: 'customers contacts people companies address book delete erase remove import export csv spreadsheet', mount: mountClients },
      { id: 'emails', label: 'Emails', icon: 'mail', words: 'mail messages sent outbox sending smtp2go brevo mailgun gmail outlook', mount: mountEmails, count: (ctx) => unsentMails(ctx).length },
      { id: 'prices', label: 'Price list', icon: 'star', words: 'items services products rates catalog templates texts snippets terms saved reuse', mount: mountSaved },
    ] },
    { id: 'work', label: 'Work', icon: 'folder', words: 'jobs', views: [
      { id: 'projects', label: 'Projects', icon: 'folder', words: 'jobs open active current done finished lost archive export csv spreadsheet', mount: mountWork },
      { id: 'boards', label: 'Boards', icon: 'board', words: 'kanban cards lists planfile tasks to do timeline', mount: mountBoards },
      { id: 'ahead', label: 'Ahead', icon: 'eye', words: 'plan planning capacity workload hours a week free time off holiday vacation forecast expected money months deadline schedule', mount: mountAhead },
    ] },
    { id: 'time', label: 'Time', icon: 'clock', words: 'hours', views: [
      { id: 'week', label: 'Week', icon: 'calendar', words: 'timesheet table', mount: mountWeek },
      { id: 'entries', label: 'Entries', icon: 'text', words: 'log list', mount: mountEntries },
      { id: 'report', label: 'Report', icon: 'print', words: 'sums export csv spreadsheet print', mount: mountReport },
    ] },
    { id: 'finance', label: 'Finance', icon: 'wallet', words: 'money finances', views: [
      { id: 'overview', label: 'Overview', icon: 'chart', words: 'income costs cash flow profit money dashboard bank statement import ofx qfx csv', mount: mountFinance },
      { id: 'invoices', label: 'Invoices', icon: 'bill', words: 'bills payments pay online card stripe link owed paid overdue numbers credit notes export csv spreadsheet', mount: mountInvoices, count: (ctx) => moneyNeeds(ctx.store, todayOf(ctx)).late.length },
      { id: 'repeating', label: 'Repeating', icon: 'repeat', words: 'recurring monthly subscription retainer hosting maintenance plan', mount: mountRepeats, count: (ctx) => repeatsDue(ctx.store, todayOf(ctx)).length },
      { id: 'expenses', label: 'Expenses', icon: 'wallet', words: 'costs spending receipts purchases paid import export csv spreadsheet', mount: mountExpenses },
      { id: 'year', label: 'Year', icon: 'calendar', words: 'income profit tax totals sums report export csv spreadsheet print accountant bookkeeping', mount: mountYear },
      { id: 'taxes', label: 'Taxes', icon: 'bill', words: 'tax irs schedule c 1040 estimated quarterly set aside self-employment deductions mileage miles home office 1099 accountant zip package', mount: mountTaxes, count: (ctx) => taxCards(ctx).length },
    ] },
  ],
  // Until 2026.12 the pages were Today, Projects, Clients, Time and Finances. What somebody kept leads there still.
  moved: {
    today: 'home', projects: 'work/projects', 'projects/leads': 'sales/leads', 'projects/open': 'work/projects', 'projects/done': 'work/projects', 'projects/boards': 'work/boards',
    clients: 'sales/clients', 'clients/all': 'sales/clients', 'clients/emails': 'sales/emails',
    finances: 'finance/invoices', 'finances/quotes': 'sales/quotes', 'finances/invoices': 'finance/invoices', 'finances/expenses': 'finance/expenses', 'finances/year': 'finance/year',
  },
  records: { board: { page: 'work', mount: mountBoardPage }, project: { page: projectHome, mount: mountProject }, customer: { page: 'sales', mount: mountClient }, document: { page: paperHome, mount: mountPaper } },
  make: [
    { id: 'lead', label: 'Lead', icon: 'bolt', run: newLead },
    { id: 'project', label: 'Project', icon: 'folder', run: newProject },
    { id: 'client', label: 'Client', icon: 'user', run: newClient },
    { id: 'spec', label: 'Spec', icon: 'text', run: newSpec },
    { id: 'quote', label: 'Quote', icon: 'tag', run: newQuote },
    { id: 'invoice', label: 'Invoice', icon: 'bill', run: newInvoice },
    { id: 'repeat', label: 'Repeating invoice', icon: 'repeat', run: newRepeat },
    { id: 'payment', label: 'Payment', icon: 'check', run: newPayment },
    { id: 'expense', label: 'Expense', icon: 'wallet', run: newExpense },
    { id: 'time', label: 'Time', icon: 'clock', run: newTime },
    { id: 'timer', label: 'Start timer', icon: 'play', run: newTimer },
    { id: 'card', label: 'Card', icon: 'check', run: newCard },
    { id: 'board', label: 'Board', icon: 'board', run: newBoard },
    { id: 'follow', label: 'Follow-up', icon: 'calendar', run: newFollowUp },
    { id: 'note', label: 'Note or call', icon: 'comment', run: newNote },
  ],
  find: {
    customer: { icon: 'users', mark: (ctx, rec) => markOf(ctx, rec), fields: ['name', 'email', 'phone', 'website', 'address', 'notes'], line: (ctx, rec) => contactsOf(ctx.store, rec.id).map((one) => nameOf(ctx.store, one)).join(', ') },
    project: { icon: 'folder', mark: (ctx, rec) => markOf(ctx, rec), fields: ['name', 'asked', 'source'], line: aboutLine, more: (ctx, rec) => nameOf(ctx.store, clientOf(ctx.store, rec)), all: (ctx) => projectsIn(ctx.store, 'open', 'lead', 'done', 'lost') },
    document: { icon: 'tag', fields: ['title'], more: (ctx, rec) => ctx.store.list('version', { where: { document: rec.id } }).map((one) => ctx.store.value(one, 'serial') || '').join(' '), line: (ctx, rec) => [KIND[ctx.store.value(rec, 'kind')], (billOf(ctx, rec) ? billMark(billOf(ctx, rec), todayOf(ctx)) : paperState(ctx.store.value(rec, 'kind'), standOf(ctx.store, rec, todayOf(ctx)))).word, nameOf(ctx.store, paperFor(ctx.store, rec))].filter(Boolean).join(' \u00b7 ') },
    ...FIND_BOARDS,
    contact: { icon: 'user', fields: ['name', 'role', 'email', 'phone'], line: (ctx, rec) => nameOf(ctx.store, ctx.store.get(rec.customer)), path: (ctx, rec) => 'customer/' + rec.customer + '/contacts' },
    activity: { icon: 'comment', fields: ['text'], title: (ctx, rec) => ctx.store.value(rec, 'text') || kindWords(ctx.store, rec), line: (ctx, rec) => nameOf(ctx.store, aboutOf(ctx.store, rec)), path: (ctx, rec) => (aboutOf(ctx.store, rec) ? pathOf(aboutOf(ctx.store, rec)) + '/activity' : 'home') },
    task: { icon: 'check', fields: ['name'], line: (ctx, rec) => nameOf(ctx.store, ctx.store.get(rec.project)), path: (ctx, rec) => 'project/' + rec.project + '/work' },
    time: { icon: 'clock', mark: (ctx, rec) => projectMark(ctx, rec.project, entry(ctx, rec).projectName), fields: ['note', 'projectName', 'taskName'], title: (ctx, rec) => ctx.store.value(rec, 'note') || placeWords(entry(ctx, rec)), line: (ctx, rec) => [entry(ctx, rec).day && beenWords(entry(ctx, rec).day, todayOf(ctx)), hours(entry(ctx, rec).seconds) + ' h', placeWords(entry(ctx, rec))].filter(Boolean).join(' \u00b7 '), path: () => 'time/entries', open: (ctx, rec) => openTime(ctx, rec.id) },
    message: { icon: 'mail', fields: ['subject', 'toName', 'to', 'text'], line: (ctx, rec) => 'Email to ' + ctx.store.value(rec, 'to'), path: () => 'sales/emails', open: (ctx, rec) => openMail(ctx, rec.id) },
    saved: { icon: 'star', fields: ['text', 'detail'], line: (ctx, rec) => (ctx.store.value(rec, 'kind') === 'text' ? 'Text in your price list' : 'Item in your price list'), path: () => 'sales/prices', open: (ctx, rec) => openSaved(ctx, rec.id) },
    template: { icon: 'star', fields: ['name'], line: (ctx, rec) => 'Template of a ' + ctx.store.value(rec, 'kind'), path: () => 'sales/prices', open: (ctx, rec) => openTemplate(ctx, rec.id) },
    expense: { icon: 'wallet', fields: ['payee', 'text', 'category', 'receipt', 'projectName'], title: expenseTitle, line: expenseLine, path: () => 'finance/expenses', open: (ctx, rec) => openExpense(ctx, rec.id) },
  },
  services: SERVICES,
  features: [forTime, billedTime, mountTimer, mountPay, mountMail, sendingLater, repeatingLater, extraLater, mountBringIn, mountExport, mountBoardStage],
  state: { ...BOARD_STATE, usual: { ...(BOARD_STATE.usual || {}), accent: 'orange' } },
  tabs: [...FIRST_TABS, workspaceTab(timeSettings, 'currency money week monday sunday timer forgotten'), BUSINESS_TAB, ...BOARD_TABS, EXPORT_TAB, HISTORY_TAB, ...LAST_TABS],
  diagnostics: mountDiagnostics,
}
