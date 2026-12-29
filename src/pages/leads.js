// The page "Leads", the first of Sales (docs/app/DESIGN.md, section 15): what is open and what it could be worth, who has gone
// quiet, where work comes from, and below that every lead with its next step. On a small phone the list comes before the drawings.
import { isQuiet, leadsOf, quotesOf, QUIET, sourcesOf } from '../parts/sales-read.js'
import { clientOf, nameOf, projectsIn } from '../parts/crm-read.js'
import { startWork } from '../parts/crm-actions.js'
import { agoWords } from '../parts/time-days.js'
import { ageChart, barList, figureRow } from '../shell/charts.js'
import { h } from '../shell/dom.js'
import { listPage } from '../shell/listpage.js'
import { cashOf } from './bill-make.js'
import { dueState, followWords, many, markOf, pathOf } from './common.js'
import { csvButton } from './export.js'
import { loseIt, newFollowUp, newLead } from './make.js'
import { quoteFor } from './paper-make.js'
import { count, todayOf } from './time-common.js'

const begin = (ctx, id) => ctx.act('Start work', () => {
  startWork(ctx.store, id)
  ctx.sayUndo('It is an open project now', 'project')
})

export function mountLeads(ctx) {
  const { store } = ctx
  const cash = cashOf(ctx)
  let leads = []
  const plan = (id) => newFollowUp(ctx, { type: 'project', id })

  function row(lead) {
    const { project, quote, next, silent, worth } = lead
    const client = clientOf(store, project)
    const due = next && dueState(ctx, next)
    const words = next ? followWords(store, next) + (due ? ', ' + due.word : '') : quote ? 'Waiting for an answer' : 'Nothing planned'
    const idle = !next && (!quote || silent >= QUIET)
    return {
      id: project.id, title: nameOf(store, project), line: client ? nameOf(store, client) : 'No client yet', mark: markOf(ctx, project), path: pathOf(project),
      cells: {
        next: { text: words, tone: due ? due.tone : idle ? 'warn' : 'plain' },
        last: { text: agoWords(lead.last, todayOf(ctx)), tone: isQuiet(lead) ? 'warn' : 'plain' },
      },
      by: { next: next ? store.value(next, 'due') || '9998' : '9999', last: silent, state: quote ? 1 : 0, amount: worth ? worth.cents : null },
      state: !quote ? { word: 'Lead', tone: 'plain' } : quote.stand.now === 'late' ? { word: 'Quote expired', tone: 'warn' } : { word: 'Quote', tone: 'info' },
      amount: worth ? (worth.sure ? '' : '~') + cash(worth.cents) : '',
      words: store.value(project, 'asked') || '',
      act: idle ? { label: quote ? 'Plan a follow-up' : 'Plan next step', run: () => plan(project.id) } : null,
      menu: () => [
        quote ? { label: 'Open the quote', icon: 'text', test: 'lead-quote', run: () => ctx.go('document/' + quote.doc.id) } : { label: 'Make a quote', icon: 'text', test: 'lead-quote', run: () => quoteFor(ctx, project.id) },
        { label: 'Start work', icon: 'check', test: 'lead-start', run: () => begin(ctx, project.id) },
        { label: 'Plan a follow-up', icon: 'calendar', test: 'lead-follow', run: () => plan(project.id) },
        { label: 'Lost\u2026', icon: 'x', test: 'lead-lost', run: () => loseIt(ctx, project.id) },
      ],
    }
  }

  const figures = figureRow('leads-figures')
  const ages = ageChart({ test: 'leads-ages', label: 'For how long nobody has spoken' })
  const bars = barList('leads-sources')
  const from = h('span', { class: 'fl-dim' })
  const hint = h('p', { class: 'fl-dim', test: 'leads-hint' }, 'Write down where a lead came from, and this shows what brings you work.')
  const waits = h('section', { class: 'pf-card fl-over-main', test: 'leads-waits' }, h('header', { class: 'fl-card-head' }, h('h2', null, 'Who is waiting to hear from you'), h('span', { class: 'fl-dim' }, 'The further right, the longer the silence')), ages.el)
  const sources = h('section', { class: 'pf-card', test: 'leads-from' }, h('header', { class: 'fl-card-head' }, h('h2', null, 'Where work comes from'), from), bars.el, hint)
  const cards = h('div', { class: 'fl-over' }, waits, sources)

  function paintFigures() {
    const { out, won, answered, reply } = quotesOf(store, todayOf(ctx))
    const plainLeads = leads.filter((one) => !one.quote)
    const idle = plainLeads.filter((one) => !one.next).length
    const some = plainLeads.some((one) => one.worth)
    figures.paint([
      { id: 'leads', label: 'Leads', value: some ? cash(plainLeads.reduce((sum, one) => sum + (one.worth ? one.worth.cents : 0), 0)) : String(plainLeads.length), line: plainLeads.length ? [some && count(plainLeads.length, 'lead', 'leads'), idle ? idle + ' without a next step' : 'each has a next step'].filter(Boolean).join(', ') : 'nobody has asked lately', tone: idle ? 'warn' : null },
      { id: 'out', label: 'Quotes out', value: cash(out.cents), line: out.n ? [count(out.n, 'quote', 'quotes'), out.old && out.old + ' waiting too long'].filter(Boolean).join(', ') : 'nobody has one to answer', tone: out.old ? 'warn' : null, run: () => ctx.go('sales/quotes') },
      { id: 'won', label: 'Won this year', value: cash(won.cents), line: answered ? won.n + ' of ' + count(answered, 'quote', 'quotes') + ' accepted' : 'no quote was answered yet', run: () => ctx.go('sales/quotes') },
      { id: 'reply', label: 'From quote to yes', value: reply ? (reply.days ? count(reply.days, 'day', 'days') : 'Same day') : '\u2013', line: reply ? (reply.n > 1 ? 'the middle one of ' + reply.n : 'the only one so far') : 'no quote was accepted yet' },
    ])
  }
  function paintAges() {
    const longest = Math.max(0, ...leads.map((one) => one.silent))
    const most = Math.min(60, Math.max(14, longest))
    const greatest = Math.max(1, ...leads.map((one) => (one.worth ? one.worth.cents : 0)))
    const dot = (one) => ({
      id: one.project.id, ...markOf(ctx, one.project), name: nameOf(store, one.project), at: one.silent, share: one.worth ? Math.sqrt(one.worth.cents / greatest) : 0, run: () => ctx.go(pathOf(one.project)),
      words: [clientOf(store, one.project) && nameOf(store, clientOf(store, one.project)), 'last contact ' + agoWords(one.last, todayOf(ctx)), one.worth && (one.worth.sure ? '' : 'about ') + cash(one.worth.cents)].filter(Boolean).join(', '),
    })
    const lane = (id, label, all) => ({ id, label, dots: all.map(dot), more: () => ctx.state.set({ 'list:leads:which': id }) })
    ages.paint({
      most, from: QUIET, zone: 'gone quiet',
      lanes: [lane('lead', 'Leads', leads.filter((one) => !one.quote)), lane('quote', 'Quote is out', leads.filter((one) => one.quote))].filter((one) => one.dots.length),
      ticks: [0, QUIET, ...(most > 20 ? [Math.round((QUIET + most) / 2)] : []), most].map((at) => ({ at, label: at === 0 ? 'today' : at + (longest > 60 && at === most ? '+' : '') + ' days' })),
    })
  }
  function paintSources() {
    const all = sourcesOf(store)
    const money = all.some((one) => one.cents > 0)
    const known = all.filter((one) => one.source)
    from.textContent = known.length ? (money ? 'billed so far, before tax' : 'jobs so far') : ''
    const worth = (one) => (money ? Math.max(0, one.cents) : one.jobs)
    const top = known.slice(0, 5)
    const rest = known.slice(5)
    const sum = (list) => list.reduce((now, one) => ({ jobs: now.jobs + one.jobs, cents: now.cents + one.cents }), { jobs: 0, cents: 0 })
    const rows = [...top.map((one) => ({ ...one, label: one.source })), ...(rest.length ? [{ ...sum(rest), label: rest.length + ' others' }] : []), ...all.filter((one) => !one.source).map((one) => ({ ...one, label: 'Not written down' }))]
    bars.paint(known.length ? rows.map((one) => ({ id: one.label, label: one.label, words: money ? cash(one.cents) : count(one.jobs, 'job', 'jobs'), value: worth(one), colour: one.label === 'Not written down' ? null : 0 })) : [])
    bars.el.hidden = !known.length
    hint.hidden = known.length > 0
  }

  return listPage(ctx, {
    test: 'leads', title: 'Leads',
    lead() {
      const all = leads
      const sum = all.reduce((cents, one) => cents + (one.worth ? one.worth.cents : 0), 0)
      const quiet = all.filter(isQuiet).length
      return all.length === 0 ? '' : [many(all.length) + (all.length === 1 ? ' job is' : ' jobs are') + ' open' + (sum ? ', worth about ' + cash(sum) : '') + '.', quiet > 0 && (quiet === all.length ? (quiet === 1 ? 'It has gone quiet.' : 'All of them have gone quiet.') : many(quiet) + (quiet === 1 ? ' has' : ' of them have') + ' gone quiet.')].filter(Boolean).join(' ')
    },
    action: { label: 'New lead', icon: 'plus', test: 'leads-new', run: () => newLead(ctx) },
    others: [csvButton(ctx, 'leads-csv', 'projects', { name: 'Leads' })],
    above: h('div', { class: 'fl-above' }, figures.el, cards),
    paintAbove() {
      leads = leadsOf(store, todayOf(ctx))
      const began = projectsIn(store, 'open', 'done', 'lost').length > 0
      figures.el.hidden = !leads.length && !began
      waits.hidden = leads.length === 0
      sources.hidden = figures.el.hidden
      cards.setAttribute('data-one', String(waits.hidden))
      if (!figures.el.hidden) paintFigures()
      if (!waits.hidden) paintAges()
      if (!sources.hidden) paintSources()
    },
    search: 'Search leads',
    filters: [{ id: 'which', label: 'Which', usual: 'all', options: [{ id: 'all', label: 'All' }, { id: 'lead', label: 'No quote yet' }, { id: 'quote', label: 'Quote is out' }] }],
    columns: [{ id: 'title', label: 'Work' }, { id: 'state', label: 'Stage' }, { id: 'next', label: 'Next step' }, { id: 'last', label: 'Last contact', end: true, down: true }, { id: 'amount', label: 'Worth', down: true }],
    read({ which }) {
      const [plainLeads, asked] = [leads.filter((one) => !one.quote), leads.filter((one) => one.quote)]
      return { groups: [{ id: 'all', rows: (which === 'lead' ? plainLeads : which === 'quote' ? asked : leads).map(row) }], counts: { which: { all: leads.length, lead: plainLeads.length, quote: asked.length } } }
    },
    empty: ({ which }) => (leads.length ? { title: which === 'quote' ? 'No quote is out' : 'Everybody has a quote' } : { title: 'No leads', text: 'Somebody asked about work? Write down who and what, and when to get back to them.', actions: [{ label: 'New lead', test: 'leads-first', icon: 'plus', run: () => newLead(ctx) }] }),
  })
}
