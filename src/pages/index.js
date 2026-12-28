// The screen of Freelancer (docs/app/DESIGN.md, section 3): its places, what "New" makes and what Search finds. Time and
// Finances come with their screens (docs/app/SPEC.md, section 5): a place without screens is not shown.
import { aboutOf, clientOf, contactsOf, nameOf, needsCount, needsYou, projectsIn } from '../parts/crm-read.js'
import { mountDiagnostics } from '../shell/diagnostics.js'
import { FIRST_TABS, HISTORY_TAB, LAST_TABS, workspaceTab } from '../shell/settingspages.js'
import { mountBringIn } from './bring-in.js'
import { mountClient, mountClients } from './clients.js'
import { aboutLine, kindWords, pathOf } from './common.js'
import { newClient, newFollowUp, newLead, newNote, newProject } from './make.js'
import { mountProject } from './project.js'
import { mountDoneWork, mountLeads, mountOpenWork } from './projects.js'
import { mountToday } from './today.js'

export const SCREEN = {
  start: 'today',
  pages: [
    { id: 'today', label: 'Today', icon: 'sun', words: 'home overview follow-ups reminders', mount: mountToday, count: (ctx) => needsCount(ctx.store, ctx.now()) },
    { id: 'projects', label: 'Projects', icon: 'folder', words: 'jobs work', views: [
      { id: 'leads', label: 'Leads', words: 'requests inquiries prospects', mount: mountLeads, count: (ctx) => needsYou(ctx.store, ctx.now()).quiet.length },
      { id: 'open', label: 'Open', words: 'active current', mount: mountOpenWork },
      { id: 'done', label: 'Done', words: 'finished lost archive', mount: mountDoneWork },
    ] },
    { id: 'clients', label: 'Clients', icon: 'user', words: 'customers contacts people companies delete erase remove', mount: mountClients },
  ],
  records: { project: { page: 'projects', mount: mountProject }, customer: { page: 'clients', mount: mountClient } },
  make: [
    { id: 'lead', label: 'Lead', icon: 'bolt', run: newLead },
    { id: 'project', label: 'Project', icon: 'folder', run: newProject },
    { id: 'client', label: 'Client', icon: 'user', run: newClient },
    { id: 'follow', label: 'Follow-up', icon: 'calendar', run: newFollowUp },
    { id: 'note', label: 'Note or call', icon: 'comment', run: newNote },
  ],
  find: {
    customer: { icon: 'user', fields: ['name', 'email', 'phone', 'website', 'address', 'notes'], line: (ctx, rec) => contactsOf(ctx.store, rec.id).map((one) => nameOf(ctx.store, one)).join(', ') },
    project: { icon: 'folder', fields: ['name', 'asked', 'source'], line: aboutLine, more: (ctx, rec) => nameOf(ctx.store, clientOf(ctx.store, rec)), all: (ctx) => projectsIn(ctx.store, 'open', 'lead', 'done', 'lost') },
    contact: { icon: 'user', fields: ['name', 'role', 'email', 'phone'], line: (ctx, rec) => nameOf(ctx.store, ctx.store.get(rec.customer)), path: (ctx, rec) => 'customer/' + rec.customer + '/contacts' },
    activity: { icon: 'comment', fields: ['text'], title: (ctx, rec) => ctx.store.value(rec, 'text') || kindWords(ctx.store, rec), line: (ctx, rec) => nameOf(ctx.store, aboutOf(ctx.store, rec)), path: (ctx, rec) => (aboutOf(ctx.store, rec) ? pathOf(aboutOf(ctx.store, rec)) + '/activity' : 'today') },
  },
  features: [mountBringIn],
  tabs: [...FIRST_TABS, workspaceTab(), HISTORY_TAB, ...LAST_TABS],
  diagnostics: mountDiagnostics,
}
