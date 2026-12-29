// Bringing in a table of another program: clients with their contacts, or expenses (docs/app/DESIGN.md, "Lists from other
// programs"). Pure. The page shows the plan, lets somebody untick rows, and acts: one step of undo.
//
//   guess(table)                     what is in it, and which column is what
//   planPeople / planExpenses        row by row, what would come of it. Changes nothing
//   bringPeople / bringExpenses      do it for the rows that are ticked
//
// The same file twice brings nothing twice: a client or a contact is known by name or address, and an expense by a mark of
// its line (`origin`). What stands here is never overwritten, only filled in where nothing is.
import { CATEGORIES } from './spend-read.js'
import { markOf, readCents, readDays } from './table.js'

const bare = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
export const fold = (text) => String(text || '').replace(/\s+/g, ' ').trim().toLowerCase().normalize('NFC')

/** The columns there can be: [id, label, headings by which it is known]. A heading earlier in the list counts more. */
export const COLUMNS = Object.freeze({
  people: [
    ['id', 'Id', ['clientid']],
    ['client', 'Client or company', ['client', 'clientname', 'company', 'companyname', 'organization', 'organisation', 'organizationname', 'organization1name', 'business', 'businessname', 'firm', 'customer', 'customername', 'account', 'accountname']],
    ['contact', 'Name of the person', ['contact', 'contactname', 'contactperson', 'name', 'fullname', 'person', 'displayname', 'customer', 'customername']],
    ['first', 'First name', ['firstname', 'givenname', 'first']],
    ['last', 'Last name', ['lastname', 'familyname', 'surname', 'last']],
    ['role', 'Role', ['role', 'jobtitle', 'title', 'position', 'organizationtitle', 'organization1title']],
    ['email', 'Email', ['contactemail', 'email', 'emailaddress', 'email1value', 'email1', 'primaryemail', 'mail', 'emails', 'emailaddresses']],
    ['phone', 'Phone', ['contactphone', 'phone', 'phonenumber', 'phone1value', 'businessphone', 'mobilephone', 'mobile', 'telephone', 'cell', 'phonenumbers', 'homephone']],
    ['clientEmail', 'Email of the company', ['clientemail', 'companyemail', 'billingemail', 'invoiceemail']],
    ['clientPhone', 'Phone of the company', ['clientphone', 'companyphone', 'companymainphone']],
    ['website', 'Website', ['website', 'web', 'url', 'webpage', 'website1value', 'homepage']],
    ['address', 'Address', ['address', 'billingaddress', 'address1formatted', 'mailingaddress', 'fulladdress']],
    ['street', 'Street', ['street', 'streetaddress', 'businessstreet', 'addressline1', 'address1', 'address1street', 'billingstreet']],
    ['city', 'City', ['city', 'town', 'businesscity', 'address1city', 'billingcity']],
    ['region', 'State', ['state', 'region', 'province', 'businessstate', 'address1region', 'billingstate']],
    ['zip', 'ZIP code', ['zip', 'zipcode', 'postalcode', 'postcode', 'businesspostalcode', 'address1postalcode', 'billingzip']],
    ['country', 'Country', ['country', 'businesscountryregion', 'address1country', 'countryregion', 'billingcountry']],
    ['notes', 'Notes', ['notes', 'note', 'comments', 'comment', 'memo']],
  ],
  expenses: [
    ['id', 'Id', ['id', 'expenseid']],
    ['day', 'Day', ['date', 'day', 'expensedate', 'transactiondate', 'paidon', 'datepaid', 'purchasedate', 'posteddate', 'postingdate']],
    ['amount', 'Amount', ['amount', 'total', 'totalamount', 'amountusd', 'sum', 'cost', 'price', 'grandtotal', 'debit', 'value']],
    ['payee', 'Who was paid', ['payee', 'vendor', 'merchant', 'supplier', 'paidto', 'vendorname', 'merchantname', 'store', 'shop', 'who', 'name']],
    ['text', 'What for', ['what', 'description', 'memo', 'details', 'item', 'notes', 'note', 'purpose', 'reason']],
    ['category', 'Kind of cost', ['category', 'expensecategory', 'kind', 'type', 'expensetype', 'account', 'accountname']],
    ['way', 'How it was paid', ['way', 'paymentmethod', 'method', 'paidwith', 'paymenttype', 'paymentaccount', 'paidby']],
    ['project', 'Project', ['project', 'projectname', 'job']],
    ['receipt', 'Where the receipt is', ['receipt', 'receipturl', 'attachment']],
    ['billable', 'The client pays for it', ['billable', 'isbillable', 'rebillable', 'reimbursable']],
    ['currency', 'Currency', ['currency', 'currencycode']],
  ],
  bank: [
    ['id', 'Id', ['fitid']],
    ['day', 'Day', ['transactiondate', 'date', 'transdate', 'postingdate', 'posteddate', 'postdate', 'dateposted', 'bookingdate', 'day']],
    ['amount', 'Amount', ['amount', 'amountusd', 'transactionamount', 'value', 'gross']],
    ['out', 'Went out, when it has a column of its own', ['debit', 'debits', 'withdrawal', 'withdrawals', 'withdrawalamount', 'debitamount', 'moneyout', 'paidout']],
    ['in', 'Came in, when it has a column of its own', ['credit', 'credits', 'deposit', 'deposits', 'depositamount', 'creditamount', 'moneyin', 'paidin']],
    ['text', 'What the bank says', ['description', 'originaldescription', 'transactiondescription', 'bankdescription', 'payee', 'name', 'merchant', 'narrative', 'counterparty', 'memo', 'details']],
    ['more', 'What else it says', ['memo', 'extendeddetails', 'statementdescriptor', 'notes', 'note', 'reference', 'payee', 'name']],
    ['category', 'Kind of cost', ['category']],
    ['currency', 'Currency', ['currency', 'currencycode']],
  ],
})
const BANKS = ['balance', 'runningbal', 'runningbalance', 'availablebalance', 'debit', 'withdrawal', 'withdrawals', 'moneyout', 'postdate', 'postingdate', 'posteddate', 'checkorslip', 'fitid'] // headings that only a statement has

/** Which column is what: { <id>: index or null }. Each is taken once. */
export function guessColumns(kind, head) {
  const names = head.map(bare)
  const out = {}
  const taken = new Set()
  const find = (list) => {
    for (const name of list) {
      const at = names.findIndex((one, i) => one === name && !taken.has(i))
      if (at >= 0) return at
    }
    return null
  }
  for (const [id, , list] of COLUMNS[kind]) {
    out[id] = find(list)
    if (out[id] !== null) taken.add(out[id])
  }
  return out
}
/** What a table holds: { kind: 'people', 'expenses' or 'bank', columns: { people, expenses, bank } }. */
export function guess({ head, rows }) {
  const columns = Object.fromEntries(Object.keys(COLUMNS).map((kind) => [kind, guessColumns(kind, head)]))
  const has = (kind, ...ids) => ids.some((id) => columns[kind][id] !== null)
  if (head.every((name, i) => name === 'Column ' + (i + 1))) { // without headings, by what stands in them
    const some = rows.slice(0, 50)
    const mostly = (i, fits) => some.filter((cells) => cells[i] && fits(cells[i])).length > some.length / 2
    const free = head.map((_, i) => i)
    const take = (fits) => {
      const at = free.findIndex((i) => mostly(i, fits))
      return at < 0 ? null : free.splice(at, 1)[0]
    }
    Object.assign(columns.expenses, { day: take((cell) => readDays([cell]).days[0] !== null), amount: take((cell) => readCents(cell) !== null) })
    columns.people.email = take((cell) => /^\S+@\S+\.\S+$/.test(cell))
    const words = take((cell) => /[a-z]{2}/i.test(cell))
    columns.expenses.payee = words
    columns.people.contact = words
    Object.assign(columns.bank, { day: columns.expenses.day, amount: columns.expenses.amount, text: words })
  }
  const spent = has('expenses', 'day') && has('expenses', 'amount')
  const people = has('people', 'email', 'phone', 'first', 'last') || (has('people', 'client', 'contact') && !spent)
  const bank = has('bank', 'day') && has('bank', 'amount', 'out', 'in') && head.some((name) => BANKS.includes(bare(name)))
  return { kind: bank ? 'bank' : spent && !(people && columns.people.email !== null) ? 'expenses' : 'people', columns }
}

const cell = (columns, row, id) => (columns[id] === null || columns[id] === undefined ? '' : row[columns[id]] || '')
const words = (text) => (text.trim() === '' ? null : text.trim())
const live = (store, type) => store.list(type)

// ---- clients and contacts ----

function addressOf(at) {
  const whole = at('address')
  if (whole) return whole
  const line = [at('city'), [at('region'), at('zip')].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  return [at('street'), line, at('country')].filter(Boolean).join('\n')
}
/** What is known in `from` and not on the record, as fields to write. */
const missing = (store, rec, from) => Object.fromEntries(Object.entries(from).filter(([field, value]) => value !== null && store.value(rec, field) === null))

/**
 * Row by row: { key, title, line, state, why, client, contact }. state: 'new'; 'fills' when the client or contact is here
 * and gets what is missing; 'here' when all of it is; 'bad' when there is no name. `solo`: somebody without a company is
 * a client of that name; else they are left out ('alone').
 */
export function planPeople(store, table, columns, { solo = true } = {}) {
  const clients = live(store, 'customer')
  const byId = new Map(clients.map((rec) => [rec.id, rec]))
  const byName = new Map()
  for (const rec of clients) {
    const name = fold(store.value(rec, 'name'))
    if (name && (!byName.has(name) || store.value(byName.get(name), 'archived') === true)) byName.set(name, rec)
  }
  const contacts = live(store, 'contact')
  const byMail = new Map(contacts.filter((rec) => store.value(rec, 'email')).map((rec) => [fold(store.value(rec, 'email')), rec]))
  const seen = new Set()
  return table.rows.map((row, i) => {
    const at = (id) => cell(columns, row, id)
    const person = at('contact') || [at('first'), at('last')].filter(Boolean).join(' ')
    const [email, phone] = [words(at('email')), words(at('phone'))]
    const known = !at('client') && email ? byMail.get(fold(email)) : undefined // somebody we know, though it does not say where they work
    const alone = !at('client') && !known
    const name = at('client') || (known ? '' : person)
    const out = { key: 'r' + i, title: person || name || email || '', line: [alone ? '' : name, person || name ? email : '', phone].filter(Boolean).join(' \u00b7 ') }
    if (!name && !known) return { ...out, title: out.title || 'Row ' + (i + 1), state: 'bad', why: 'No name' }
    if (alone && !solo) return { ...out, state: 'alone', why: 'No company' }
    const client = known ? store.get(known.customer) : byId.get(at('id')) || byName.get(fold(name)) || null
    const contact = !person && !known ? null : known || (client ? store.children(client.id, 'contact').find((rec) => (email && fold(store.value(rec, 'email')) === fold(email)) || fold(store.value(rec, 'name')) === fold(person)) : null) || null
    const forContact = person || known ? { name: person || null, role: words(at('role')), email, phone } : null
    const forClient = { email: words(at('clientEmail')) || (forContact ? null : email), phone: words(at('clientPhone')) || (forContact ? null : phone), website: words(at('website')), address: words(addressOf(at)), notes: words(at('notes')) }
    const twice = [fold(name) || (client && client.id), fold(person), fold(email)].join('|')
    if (seen.has(twice)) return { ...out, state: 'here', why: 'Twice in it' }
    seen.add(twice)
    const fill = { client: client ? missing(store, client, forClient) : forClient, contact: contact ? missing(store, contact, forContact) : forContact }
    const fills = [client && Object.keys(fill.client).length, contact && Object.keys(fill.contact).length].some(Boolean)
    const state = !client || (forContact && !contact) ? 'new' : fills ? 'fills' : 'here'
    return { ...out, state, name: name || null, clientId: client ? client.id : null, contactId: contact ? contact.id : null, fill }
  })
}
/** `rows`: those of the plan that are to come. → { clients, contacts, filled }: how many were made, and how many got something */
export function bringPeople(store, rows) {
  const made = new Map()
  const done = { clients: 0, contacts: 0, filled: 0 }
  store.tx('Bring in clients', (t) => {
    const some = (fields) => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null))
    const lacks = (id, fields) => { // two rows of one client: the second gives what the first did not
      const rec = t.get(id)
      return Object.fromEntries(Object.entries(some(fields)).filter(([field]) => rec[field] === undefined || rec[field] === null))
    }
    for (const { state, name, clientId, contactId, fill } of rows) {
      if (state !== 'new' && state !== 'fills') continue
      let id = clientId || made.get(fold(name))
      let changed = false
      if (!id) {
        id = t.create('customer', { name, ...some(fill.client) })
        made.set(fold(name), id)
        done.clients++
      } else {
        const more = lacks(id, fill.client)
        if (Object.keys(more).length) t.update(id, more), (changed = true)
      }
      if (fill.contact && !contactId) t.create('contact', { customer: id, ...some(fill.contact) }), done.contacts++
      else if (fill.contact) {
        const more = lacks(contactId, fill.contact)
        if (Object.keys(more).length) t.update(contactId, more), (changed = true)
      }
      if (changed && state === 'fills') done.filled++
    }
  })
  return done
}

// ---- expenses ----

/** The marks of lines, each with its number when the same line stands there more than once: two coffees on one day are two. */
export function originsOf(lines) {
  const n = new Map()
  return lines.map((parts) => {
    const mark = markOf(parts.map((one) => fold(one)).join('|'))
    n.set(mark, (n.get(mark) || 0) + 1)
    return mark + '-' + n.get(mark)
  })
}
/** The marks that are here: { live, gone }: on a record that is there, or on one that was deleted. */
export function knownOrigins(store) {
  const [live, gone] = [new Set(), new Set()]
  for (const rec of store.data().records) if ((rec.type === 'expense' || rec.type === 'payment') && rec.origin) (rec.deleted === true ? gone : live).add(rec.origin)
  return { live, gone }
}
export const yes = (text) => /^(yes|y|true|1|x|billable)$/i.test(text.trim())

/**
 * Row by row: { key, title, line, state, why, amount, fields }. state: 'new'; 'here' when this very line was brought in
 * before, or stands here with its id; 'gone' when what came of it was deleted; 'like' when an expense of that day and
 * amount is here; 'back' for money that came back; 'bad' when the day or the amount is missing. → { rows, unsure }: whether
 * 3/4 could be either
 */
export function planExpenses(store, table, columns, { order = null, currency = 'USD' } = {}) {
  const { days, unsure } = readDays(table.rows.map((row) => cell(columns, row, 'day')), order)
  const cents = table.rows.map((row) => readCents(cell(columns, row, 'amount')))
  const flip = cents.some((one) => one < 0) && cents.filter((one) => one < 0).length >= cents.filter((one) => one > 0).length // a bank writes what was spent below zero
  const known = knownOrigins(store)
  const expenses = live(store, 'expense')
  const ids = new Set(expenses.map((rec) => rec.id))
  const byHand = expenses.filter((rec) => !store.value(rec, 'origin'))
  const used = new Set()
  const projects = new Map(live(store, 'project').map((rec) => [fold(store.value(rec, 'name')), rec]))
  const kinds = new Map([...CATEGORIES, ...expenses.map((rec) => store.value(rec, 'category')).filter(Boolean)].map((one) => [fold(one), one]))
  const origins = originsOf(table.rows.map((row, i) => [days[i] || '', String(cents[i]), cell(columns, row, 'payee'), cell(columns, row, 'text')]))
  const rows = table.rows.map((row, i) => {
    const at = (id) => cell(columns, row, id)
    const [day, amount] = [days[i], cents[i] === null ? null : flip ? -cents[i] : cents[i]]
    const [payee, text] = [words(at('payee')), words(at('text'))]
    const kind = words(at('category'))
    const project = projects.get(fold(at('project'))) || null
    const out = { key: 'r' + i, title: payee || text || kind || 'Row ' + (i + 1), line: [payee && text, kind].filter(Boolean).join(' \u00b7 '), day, amount }
    const foreign = words(at('currency'))
    if (!day) return { ...out, state: 'bad', why: 'No day' }
    if (amount === null || amount === 0) return { ...out, state: 'bad', why: 'No amount' }
    if (foreign && foreign.toUpperCase() !== currency) return { ...out, state: 'bad', why: 'In ' + foreign.toUpperCase() }
    if (amount < 0) return { ...out, state: 'back', why: 'Came back' }
    const fields = { day, amount, payee, text, category: kind ? kinds.get(fold(kind)) || kind : null, way: words(at('way')), receipt: words(at('receipt')), project: project ? project.id : null, projectName: project ? store.value(project, 'name') : words(at('project')), billable: !!project && yes(at('billable')), origin: origins[i] }
    if (known.live.has(origins[i]) || ids.has(at('id'))) return { ...out, state: 'here', fields }
    if (known.gone.has(origins[i])) return { ...out, state: 'gone', fields }
    const like = byHand.find((rec) => !used.has(rec.id) && store.value(rec, 'day') === day && store.value(rec, 'amount') === amount)
    if (like) used.add(like.id)
    return { ...out, state: like ? 'like' : 'new', fields }
  })
  return { rows, unsure }
}
/** → how many came */
export function bringExpenses(store, rows) {
  const some = rows.filter((one) => one.fields)
  store.tx('Bring in expenses', (t) => {
    for (const { fields } of some) t.create('expense', Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null)))
  })
  return some.length
}

/** Whether a row comes when nobody says anything. After an Undo all of them were deleted: then those are meant. */
export const usual = (rows) => {
  const again = !rows.some((one) => one.state === 'new' || one.state === 'fills')
  return (row) => row.state === 'new' || row.state === 'fills' || (again && row.state === 'gone')
}
/** Whether somebody can tick it at all. */
export const canCome = (row) => ['new', 'fills', 'gone', 'like'].includes(row.state)
