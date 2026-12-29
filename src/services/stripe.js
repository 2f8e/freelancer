// Stripe: a page where a client pays one invoice, and whether they did (docs/app/DESIGN.md, section 7). Read on 2026-12-29:
// docs.stripe.com, "Payment Link", "Checkout Sessions", "Idempotent requests", "Supported currencies" and "Permissions reference".
// Stripe wants secret keys on a server. There is none here, so only a restricted key is taken, with two permissions.
import { str } from './letters.js'

const VERSION = '2025-07-30.basil' // the answers are read as that version gives them, whatever the account is set to
const WHOLE = ['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'VND', 'VUV', 'XAF', 'XOF', 'XPF'] // counted in whole units there
const EVEN = ['ISK', 'UGX'] // counted in hundredths that have to be whole units
const THOUSANDTHS = ['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']
const heads = (keys) => ({ Authorization: 'Bearer ' + keys.key, 'Stripe-Version': VERSION })
const said = (status, json) => str(json && json.error && json.error.message) || 'Stripe refused it (' + status + ').'
const CLOSED = 'This invoice was paid or changed. Please ask whoever sent it to you.'

/** Cents as Stripe counts them → { amount } or { why } it cannot be. */
export function stripeAmount(cents, currency) {
  if (THOUSANDTHS.includes(currency)) return { why: 'Payment links are not possible in ' + currency + ' yet.' }
  if ((WHOLE.includes(currency) || EVEN.includes(currency)) && cents % 100 !== 0) return { why: 'Stripe takes only whole amounts in ' + currency + '.' }
  return { amount: WHOLE.includes(currency) ? cents / 100 : cents }
}
const centsOf = (amount, currency) => (WHOLE.includes(currency) ? amount * 100 : amount)
const dayOf = (seconds) => {
  const d = new Date(seconds * 1000)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

export const STRIPE = {
  id: 'stripe',
  group: 'Payments',
  name: 'Stripe',
  about: 'Cards and more. Stripe keeps a fee of each payment',
  purpose: 'So that clients can pay an invoice online, and the app sees when they did. Without it you enter payments yourself.',
  hosts: ['api.stripe.com'],
  steps: [
    'Make an account at stripe.com, and finish what it asks for so that it can pay out to your bank.',
    'There, under Developers, \u201cAPI keys\u201d, press \u201cCreate restricted key\u201d. It is for use by yourself.',
    'Leave every permission at \u201cNone\u201d but two: Payment Links, \u201cWrite\u201d, and Checkout Sessions, \u201cRead\u201d.',
  ],
  fields: [{ id: 'key', label: 'Restricted key', secret: true, placeholder: 'rk_live_\u2026', required: 'Paste the restricted key from Stripe.' }],
  reach: 'For each invoice with a link Stripe learns its number, its title and the amount. Stripe advises to keep keys on a server, and this app has none: with these two permissions nobody can move your money, but whoever has the key can make payment links and see who paid.',
  cannot: (cents, currency) => stripeAmount(cents, currency).why || '',
  says: () => 'Makes payment links and sees what was paid',

  async check(request, keys) {
    if (/^sk_/.test(keys.key)) return { refused: true, field: 'key', why: 'This key can do everything in your account. Make a restricted one instead, it begins with \u201crk_\u201d.' }
    if (!/^rk_(live|test)_\w+$/.test(keys.key)) return { refused: true, field: 'key', why: 'A restricted key begins with \u201crk_live_\u201d.' }
    for (const [path, what] of [['/v1/payment_links?limit=1', 'Payment Links, \u201cWrite\u201d'], ['/v1/checkout/sessions?limit=1', 'Checkout Sessions, \u201cRead\u201d']]) {
      const { status, json } = await request(path, { method: 'GET', headers: heads(keys), harmless: true })
      if (status === 401) return { refused: true, field: 'key', why: 'Stripe does not know this key. Copy the whole of it.' }
      if (status === 403) return { refused: true, field: 'key', why: 'This key lacks a permission: ' + what + '.' }
      if (status !== 200 || !json) return { refused: true, field: 'key', why: said(status, json) }
    }
    // Whether it may write is seen with a link that does not exist: that changes nothing. "No such link" is the good answer
    const { status } = await request('/v1/payment_links/plink_none', { headers: heads(keys), form: { active: 'false' }, harmless: true })
    if (status === 403) return { refused: true, field: 'key', why: 'This key may only read payment links. It lacks a permission: Payment Links, \u201cWrite\u201d.' }
    return { ok: true }
  },

  actions: {
    /** `what`: { key: the same for the same link, cents, currency, name: what is paid, invoice: its number, version } → { ok, id, url } */
    async link(request, keys, what) {
      const { amount, why } = stripeAmount(what.cents, what.currency)
      if (why) return { refused: true, why }
      const { status, json } = await request('/v1/payment_links', { headers: { ...heads(keys), 'Idempotency-Key': what.key }, form: {
        'line_items[0][price_data][currency]': what.currency.toLowerCase(),
        'line_items[0][price_data][unit_amount]': amount,
        'line_items[0][price_data][product_data][name]': what.name,
        'line_items[0][quantity]': 1,
        'restrictions[completed_sessions][limit]': 1,
        inactive_message: CLOSED,
        submit_type: 'pay',
        'payment_intent_data[description]': what.name,
        'metadata[invoice]': what.invoice,
        'metadata[version]': what.version,
      } })
      if (status === 409 || status === 429) return { unknown: true, why: 'Stripe is busy with it' } // the same question from another tab, or too many
      if (status >= 400) return { refused: true, why: said(status, json) }
      const [id, url] = [str(json && json.id), str(json && json.url)]
      return status === 200 && id && /^https:\/\/[^\s"<>]+$/.test(url) ? { ok: true, id, url } : { unknown: true, why: 'Stripe did not say where the link is' }
    },
    /** Nobody can pay with it any more. Doing it twice changes nothing. */
    async off(request, keys, { id }) {
      const { status, json } = await request('/v1/payment_links/' + encodeURIComponent(id), { headers: heads(keys), form: { active: 'false', inactive_message: CLOSED } })
      if (status >= 400) return { refused: true, why: said(status, json) }
      return status === 200 && json && json.active === false ? { ok: true } : { unknown: true }
    },
    /** What was paid with a link → { ok, paid: [{ id, cents, currency, day }] } */
    async paid(request, keys, { id }) {
      const { status, json } = await request('/v1/checkout/sessions?limit=100&payment_link=' + encodeURIComponent(id), { method: 'GET', headers: heads(keys), harmless: true })
      if (status !== 200 || !json || !Array.isArray(json.data)) return { refused: true, why: said(status, json) }
      const paid = json.data.filter((one) => one && one.payment_status === 'paid' && str(one.id) && Number.isInteger(one.amount_total) && one.amount_total > 0)
      return { ok: true, paid: paid.map((one) => ({ id: one.id, cents: centsOf(one.amount_total, str(one.currency).toUpperCase()), currency: str(one.currency).toUpperCase(), day: dayOf(Number(one.created) || Date.now() / 1000) })) }
    },
  },
}
