// Brevo, Mailgun, Gmail, Outlook and Stripe (src/services/): what each is asked, and what is made of its answers. SMTP2GO is in mail.test.mjs.
// The network is played, with the answers their pages describe. None of them was tried with an account (docs/app/DESIGN.md, section 7).
import { execFileSync } from 'node:child_process'
import { suite } from '../../lib/assert.mjs'
import { createServices } from '../../../src/platform/services.js'
import { base64url, mimeOf } from '../../../src/services/letters.js'
import { SERVICES } from '../../../src/services/index.js'

const t = suite('services')
const PDF = 'JVBERi0xLjQK'
const LETTER = { fromName: 'Swift "S" Studio', replyTo: 'hello@swift.example', toName: 'Anna Smith', to: 'anna@smith.example', cc: ['b@smith.example'], subject: 'Quote', text: 'Hi Anna', files: [{ name: 'Quote.pdf', type: 'application/pdf', base64: PDF }] }

/** Services whose network is `play({ url, method, headers, body })` → { status, body } or null when nobody answers. */
function door(play) {
  const map = new Map()
  const asked = []
  const services = createServices(SERVICES, {
    online: () => true, storage: { getItem: (key) => map.get(key) ?? null, setItem: (key, text) => void map.set(key, text), removeItem: (key) => void map.delete(key) },
    fetch: async (url, init) => {
      const type = init.headers['Content-Type'] || ''
      const body = init.body instanceof FormData ? await Promise.all(Array.from(init.body, async ([name, one]) => [name, typeof one === 'string' ? one : { name: one.name, type: one.type, base64: Buffer.from(await one.arrayBuffer()).toString('base64') }])) : !init.body ? null : type.includes('json') ? JSON.parse(init.body) : Object.fromEntries(new URLSearchParams(init.body))
      const one = { url, method: init.method, headers: init.headers, body }
      asked.push(one)
      const answer = play(one)
      if (!answer) throw new TypeError('Failed to fetch')
      return { status: answer.status, ok: answer.status < 300, text: async () => (typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body ?? {})) }
    },
  })
  return { services, asked, kept: (id) => JSON.parse(map.get('planfile:service:' + id) || 'null'), put: (id, more) => map.set('planfile:service:' + id, JSON.stringify({ ...JSON.parse(map.get('planfile:service:' + id)), ...more })) }
}
const only = (said) => Object.keys(said).filter((key) => ['ok', 'refused', 'down', 'unknown', 'stopped', 'none'].includes(key)).join()

// ---- Brevo ----
{
  const KEY = 'xkeysib-0123456789abcdef'
  let senders = { status: 200, body: { senders: [{ id: 1, name: 'Me', email: 'Me@swift.example', active: true }, { id: 2, email: 'new@swift.example', active: false }] } }
  let domains = { status: 200, body: { domains: [{ domain_name: 'studio.example', authenticated: true }, { domain_name: 'half.example', authenticated: false }] } }
  let sent = { status: 201, body: { messageId: '<2026@relay>' } }
  const { services, asked, kept } = door(({ url }) => (url.endsWith('/v3/senders') ? senders : url.endsWith('/domains') ? domains : sent))
  const connect = (from) => services.connect('brevo', { key: KEY, from })
  t.eq([(await connect('me@swift.example')).ok, (await connect('any@studio.example')).ok], [true, true], 'Brevo: an address it knows, and one of a domain it knows')
  t.ok(/not confirmed this address/.test((await connect('new@swift.example')).why), 'Brevo: an address that waits for its code')
  t.ok(/does not know this address/.test((await connect('me@half.example')).why) && /does not know this address/.test((await connect('me@else.example')).why), 'Brevo: an address nobody there knows')
  senders = { status: 401, body: { code: 'unauthorized', message: 'Key not found' } }
  const bad = await connect('me@swift.example')
  t.ok(bad.refused && bad.field === 'key' && bad.why.startsWith('Brevo does not know this key'), 'Brevo: a wrong key', bad)
  senders = { status: 401, body: { code: 'unauthorized', message: 'We have detected you are using an unrecognised IP address 1.2.3.4' } }
  t.ok(/unrecognised IP address/.test((await connect('me@swift.example')).why), 'Brevo: a computer it has not seen is said in its own words')
  senders = { status: 200, body: { senders: [{ email: 'me@swift.example', active: true }] } }
  await connect('me@swift.example')
  t.eq(kept('brevo'), { key: KEY, from: 'me@swift.example' }, 'Brevo: what is kept')
  asked.length = 0
  t.eq(await services.run('Email', 'send', LETTER), { ok: true, id: '<2026@relay>', service: 'Brevo' }, 'Brevo: sent')
  t.eq(asked.map((one) => one.method + ' ' + one.url), ['GET https://api.brevo.com/v3/senders', 'POST https://api.brevo.com/v3/smtp/email'], 'Brevo: something harmless first')
  t.eq([asked[1].headers['api-key'], asked[1].body], [KEY, { sender: { email: 'me@swift.example', name: 'Swift "S" Studio' }, to: [{ email: 'anna@smith.example', name: 'Anna Smith' }], cc: [{ email: 'b@smith.example' }], replyTo: { email: 'hello@swift.example' }, subject: 'Quote', textContent: 'Hi Anna', attachment: [{ name: 'Quote.pdf', content: PDF }] }], 'Brevo: what is sent')
  await services.run('Email', 'send', { ...LETTER, toName: '', cc: [], replyTo: 'me@swift.example', files: [] })
  t.eq(Object.keys(asked[3].body), ['sender', 'to', 'subject', 'textContent'], 'Brevo: nothing empty is sent along')
  sent = { status: 400, body: { code: 'invalid_parameter', message: 'email is not valid, ' + KEY } }
  const no = await services.run('Email', 'send', LETTER)
  t.eq([only(no), no.why], ['refused', 'email is not valid, \u2022\u2022\u2022'], 'Brevo: refused in its words, without the key')
  for (const [name, answer] of [['no answer', null], ['an error page', { status: 200, body: '<html>' }], ['a failure there', { status: 503 }], ['201 without a number', { status: 201, body: {} }]]) {
    sent = answer
    t.eq(only(await services.run('Email', 'send', LETTER)), 'unknown', 'Brevo: ' + name + ', so nobody knows')
  }
  senders = null
  asked.length = 0
  t.eq([only(await services.run('Email', 'send', LETTER)), asked.length], ['down', 1], 'Brevo: not reached, so nothing left')
}

// ---- Mailgun ----
{
  const KEY = 'key-0123456789abcdef'
  let empty = { status: 400, body: { message: 'from parameter is missing' } }
  let sent = { status: 200, body: { id: '<2026@mg>', message: 'Queued. Thank you.' } }
  const { services, asked } = door(({ body }) => (body.length === 1 ? empty : sent))
  const connect = (more) => services.connect('mailgun', { key: KEY, domain: 'mg.swift.example', region: 'us', from: 'me@swift.example', ...more })
  t.eq([(await connect({ domain: 'swift' })).field, (await connect({ from: 'me' })).field, asked.length], ['domain', 'from', 0], 'Mailgun: what is no domain or address is not asked')
  empty = { status: 401, body: 'Forbidden' }
  t.eq((await connect()).field, 'key', 'Mailgun: a wrong key')
  empty = { status: 404, body: { message: 'Domain not found' } }
  t.eq((await connect()).field, 'domain', 'Mailgun: a domain that is not there')
  empty = { status: 400, body: { message: 'from parameter is missing' } }
  t.eq((await connect({ region: 'eu' })).ok, true, 'Mailgun: an email with nothing in it is refused, and that says that the key is good')
  t.eq([asked.at(-1).url, asked.at(-1).body, asked.at(-1).headers.Authorization], ['https://api.eu.mailgun.net/v3/mg.swift.example/messages', [['subject', '']], 'Basic ' + btoa('api:' + KEY)], 'Mailgun: what is asked, in Europe')
  asked.length = 0
  t.eq(await services.run('Email', 'send', LETTER), { ok: true, id: '<2026@mg>', message: undefined, service: 'Mailgun' }, 'Mailgun: sent')
  t.eq(asked[1].body, [['from', '"Swift \\"S\\" Studio" <me@swift.example>'], ['to', '"Anna Smith" <anna@smith.example>'], ['cc', 'b@smith.example'], ['subject', 'Quote'], ['text', 'Hi Anna'], ['h:Reply-To', 'hello@swift.example'], ['attachment', { name: 'Quote.pdf', type: 'application/pdf', base64: PDF }]], 'Mailgun: what is sent')
  sent = { status: 400, body: { message: "'to' parameter is not a valid address" } }
  t.eq((await services.run('Email', 'send', LETTER)).why, "'to' parameter is not a valid address", 'Mailgun: refused in its words')
  sent = null
  t.eq(only(await services.run('Email', 'send', LETTER)), 'unknown', 'Mailgun: no answer, so nobody knows')
  empty = { status: 401, body: 'Forbidden' }
  asked.length = 0
  t.eq([only(await services.run('Email', 'send', LETTER)), asked.length], ['refused', 1], 'Mailgun: a key taken back meanwhile')
  empty = null
  t.eq(only(await services.run('Email', 'send', LETTER)), 'down', 'Mailgun: not reached, so nothing left')
}

// ---- Gmail and Outlook: the sign-in ----
const SIGN = [
  { id: 'gmail', name: 'Google', values: { client: 'me.apps.googleusercontent.com', secret: 'GOCSPX-0123456789', from: 'me@gmail.example' }, host: 'https://oauth2.googleapis.com/token', back: 'http://127.0.0.1:8765', scope: 'https://www.googleapis.com/auth/gmail.send', send: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', done: { status: 200, body: { id: '18c', threadId: '18c' } }, secret: 'GOCSPX-0123456789', kept: 'from,refresh,secret,until' },
  { id: 'outlook', name: 'Microsoft', values: { client: '01234567-89ab-cdef-0123-456789abcdef' }, host: 'https://login.microsoftonline.com/common/oauth2/v2.0/token', back: 'http://localhost', scope: 'offline_access https://graph.microsoft.com/Mail.Send', send: 'https://graph.microsoft.com/v1.0/me/sendMail', done: { status: 202, body: '' }, secret: undefined, kept: 'refresh,until' },
]
for (const one of SIGN) {
  let token = null
  let sent = one.done
  const { services, asked, kept, put } = door(({ url }) => (url === one.host ? token : sent))
  const good = (more) => ({ status: 200, body: { access_token: 'access-one', expires_in: 3600, refresh_token: 'refresh-one', scope: one.scope.replace('offline_access ', ''), token_type: 'Bearer', ...more } })
  const sign = async () => {
    const begun = await services.begin(one.id, one.values)
    const ask = new URL(begun.url).searchParams
    return { begun, ask, back: (more = {}) => begun.finish(one.back + '/?' + new URLSearchParams({ state: ask.get('state'), code: '4/0A&b', scope: one.scope, ...more })) }
  }
  const { ask, back } = await sign()
  t.eq([ask.get('client_id'), ask.get('redirect_uri'), ask.get('response_type'), ask.get('scope'), ask.get('code_challenge_method'), ask.has('client_secret')], [one.values.client, one.back, 'code', one.scope, 'S256', false], one.id + ': the page asks for sending and nothing else, and the secret is not in its address')
  token = { status: 400, body: { error: 'invalid_grant', error_description: 'Malformed auth code.\r\nTrace ID: 1' } }
  const bad = await back()
  t.ok(bad.refused && bad.why.includes('Malformed auth code.') && !bad.why.includes('Trace'), one.id + ': a code it does not take', bad)
  token = good({ scope: 'openid' })
  t.ok(/did not allow sending/.test((await back()).why), one.id + ': the box for sending was not ticked')
  token = good({ refresh_token: undefined })
  t.ok(/no lasting sign-in/.test((await back()).why), one.id + ': nothing that lasts')
  t.eq(services.of('Email'), null, one.id + ': none of that connects it')
  token = good()
  t.eq([only(await back()), services.of('Email').id], ['ok', one.id], one.id + ': signed in')
  const { body } = asked.at(-1)
  t.eq([body.grant_type, body.code, body.redirect_uri, body.client_id, body.client_secret, body.code_verifier.length >= 43], ['authorization_code', '4/0A&b', one.back, one.values.client, one.secret, true], one.id + ': what the code is changed with')
  t.eq(Object.keys(kept(one.id)).filter((key) => !['access', 'client'].includes(key)).sort().join(), one.kept, one.id + ': what is kept')

  asked.length = 0
  t.eq([only(await services.run('Email', 'send', LETTER)), asked.map((each) => each.url), asked[0].headers.Authorization], ['ok', [one.send], 'Bearer access-one'], one.id + ': sent, with the token that still holds')
  put(one.id, { until: String(Date.now() - 1000) })
  token = good({ access_token: 'access-two', refresh_token: 'refresh-two' })
  asked.length = 0
  await services.run('Email', 'send', LETTER)
  t.eq([asked[0].body.grant_type, asked[0].body.refresh_token, asked[1].headers.Authorization, kept(one.id).refresh, kept(one.id).access], ['refresh_token', 'refresh-one', 'Bearer access-two', 'refresh-two', 'access-two'], one.id + ': an old token is renewed first, and the new ones are kept')
  put(one.id, { until: '0' })
  token = good({ access_token: 'access-three', refresh_token: undefined })
  sent = null
  t.eq([only(await services.run('Email', 'send', LETTER)), kept(one.id).refresh, kept(one.id).access], ['unknown', 'refresh-two', 'access-three'], one.id + ': no answer, so nobody knows; without a new one the old one goes on')
  sent = { status: 403, body: { error: { code: 'x', message: 'Not for access-three' } } }
  t.eq((await services.run('Email', 'send', LETTER)).why, 'Not for \u2022\u2022\u2022', one.id + ': refused in its words, without the token')
  sent = { status: 401, body: { error: { code: 401, message: 'Invalid Credentials' } } }
  token = good({ access_token: 'access-four', refresh_token: undefined })
  put(one.id, { until: String(Date.now() + 3000000) })
  const stale = await services.run('Email', 'send', LETTER)
  sent = one.done
  asked.length = 0
  t.eq([only(stale), /Try again/.test(stale.why), only(await services.run('Email', 'send', LETTER)), asked.map((each) => each.url)], ['refused', true, 'ok', [one.host, one.send]], one.id + ': a token that is refused before its time is not used again')
  sent = one.done
  put(one.id, { until: '0' })
  token = { status: 400, body: { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' } }
  asked.length = 0
  const over = await services.run('Email', 'send', LETTER)
  t.ok(only(over) === 'down' && over.again === true && over.why.includes('sign-in to ' + one.name + ' has ended') && asked.length === 1, one.id + ': the sign-in is over: the email waits, and it is said', over)
  token = null
  const off = await services.run('Email', 'send', LETTER)
  t.eq([only(off), off.again], ['down', undefined], one.id + ': not reached is not over')
}

// ---- Outlook: what is sent ----
{
  const { services, asked } = door(({ url }) => (url.includes('/token') ? { status: 200, body: { access_token: 'access', expires_in: 3600, refresh_token: 'refresh', scope: 'Mail.Send' } } : { status: 202, body: '' }))
  const begun = await services.begin('outlook', { client: 'id' })
  await begun.finish('http://localhost/?code=1&state=' + new URL(begun.url).searchParams.get('state'))
  await services.run('Email', 'send', LETTER)
  t.eq(asked[1].body, { saveToSentItems: true, message: { subject: 'Quote', body: { contentType: 'Text', content: 'Hi Anna' }, toRecipients: [{ emailAddress: { address: 'anna@smith.example', name: 'Anna Smith' } }], ccRecipients: [{ emailAddress: { address: 'b@smith.example' } }], replyTo: [{ emailAddress: { address: 'hello@swift.example' } }], attachments: [{ '@odata.type': '#microsoft.graph.fileAttachment', name: 'Quote.pdf', contentType: 'application/pdf', contentBytes: PDF }] } }, 'outlook: what is sent')
  asked.length = 0
  const big = await services.run('Email', 'send', { ...LETTER, files: [{ ...LETTER.files[0], base64: 'A'.repeat(4.2 * 1024 * 1024) }] })
  t.eq([only(big), /3 MB/.test(big.why), asked.length], ['refused', true, 0], 'outlook: a paper that is too large is refused before anything leaves')
}

t.eq([SERVICES.map((one) => one.id), new Set(SERVICES.filter((one) => one.group === 'Email').map((one) => one.purpose)).size, /quotes and invoices/.test(SERVICES[0].purpose)], [['smtp2go', 'brevo', 'mailgun', 'gmail', 'outlook', 'stripe'], 1, true], 'the easiest stands first, and all of them say what this app sends')

// ---- Stripe ----
{
  const KEY = 'rk_live_0123456789abcdef'
  let answer = () => ({ status: 200, body: { object: 'list', data: [] } })
  const { services, asked } = door((one) => answer(one))
  const connect = (key = KEY) => services.connect('stripe', { key })
  t.ok(/can do everything/.test((await connect('sk_live_1')).why) && /begins with/.test((await connect('pk_live_1')).why) && asked.length === 0, 'Stripe: a key that can do everything is refused before it leaves this page')
  answer = () => ({ status: 401, body: { error: { type: 'invalid_request_error', message: 'Invalid API Key provided: rk_live_*cdef' } } })
  t.ok(/does not know this key/.test((await connect()).why), 'Stripe: a key it does not know')
  answer = ({ url }) => (url.includes('sessions') ? { status: 403, body: { error: { message: 'no' } } } : { status: 200, body: { data: [] } })
  t.ok(/Checkout Sessions/.test((await connect()).why), 'Stripe: a permission that is missing is named')
  answer = ({ method }) => (method === 'POST' ? { status: 403, body: { error: { message: 'no' } } } : { status: 200, body: { data: [] } })
  t.ok(/Payment Links, \u201cWrite\u201d/.test((await connect()).why), 'Stripe: a key that may only read links is refused, and not at the first invoice')
  answer = ({ method }) => (method === 'POST' ? { status: 404, body: { error: { code: 'resource_missing', message: 'No such payment link' } } } : { status: 200, body: { data: [] } })
  asked.length = 0
  t.eq([(await connect()).ok, asked.map((one) => one.method), asked[0].headers.Authorization, asked[2].url], [true, ['GET', 'GET', 'POST'], 'Bearer ' + KEY, 'https://api.stripe.com/v1/payment_links/plink_none'], 'Stripe: each permission is looked at, writing with a link that does not exist')
  const WHAT = { key: 'k1', cents: 480000, currency: 'USD', name: 'Invoice 2027-A001: Shop', invoice: '2027-A001', version: 'vs_1' }
  answer = () => ({ status: 200, body: { id: 'plink_1', url: 'https://buy.stripe.com/abc', active: true } })
  asked.length = 0
  t.eq(await services.run('Payments', 'link', WHAT), { id: 'plink_1', url: 'https://buy.stripe.com/abc', ok: true, service: 'Stripe' }, 'Stripe: a link')
  t.eq([asked.length, asked[0].url, asked[0].headers['Idempotency-Key'], asked[0].body['line_items[0][price_data][unit_amount]'], asked[0].body['line_items[0][price_data][currency]'], asked[0].body['restrictions[completed_sessions][limit]'], asked[0].body['metadata[version]']], [1, 'https://api.stripe.com/v1/payment_links', 'k1', '480000', 'usd', '1', 'vs_1'], 'Stripe: for this amount, to be paid once')
  await services.run('Payments', 'link', { ...WHAT, cents: 500000, currency: 'JPY' })
  t.eq(asked[1].body['line_items[0][price_data][unit_amount]'], '5000', 'Stripe: 5,000 yen are 5000 there, and not 500000')
  await services.run('Payments', 'link', { ...WHAT, cents: 500000, currency: 'UGX' })
  t.eq(asked[2].body['line_items[0][price_data][unit_amount]'], '500000', 'Stripe: shillings of Uganda are counted in hundredths all the same')
  for (const [cents, currency] of [[500050, 'JPY'], [50, 'ISK'], [1000, 'KWD']]) t.eq([only(await services.run('Payments', 'link', { ...WHAT, cents, currency })), asked.length], ['refused', 3], 'Stripe: ' + cents + ' ' + currency + ' is refused before it is asked')
  answer = () => ({ status: 400, body: { error: { message: 'The amount is below the minimum for ' + KEY } } })
  t.eq((await services.run('Payments', 'link', WHAT)).why, 'The amount is below the minimum for \u2022\u2022\u2022', 'Stripe: refused in its words, without the key')
  for (const [name, body] of [['no answer', null], ['an address that is none', { status: 200, body: { id: 'x', url: 'javascript:1' } }]]) {
    answer = () => body
    t.eq(only(await services.run('Payments', 'link', WHAT)), 'unknown', 'Stripe: ' + name)
  }
  const at = Math.floor(new Date(2027, 0, 25, 12).getTime() / 1000)
  answer = () => ({ status: 200, body: { data: [{ id: 'cs_1', payment_status: 'paid', amount_total: 480000, currency: 'usd', created: at }, { id: 'cs_2', payment_status: 'unpaid', amount_total: 480000, currency: 'usd', created: at }, { id: 'cs_3', payment_status: 'paid', amount_total: 5000, currency: 'jpy', created: at }] } })
  t.eq((await services.run('Payments', 'paid', { id: 'plink_1' })).paid, [{ id: 'cs_1', cents: 480000, currency: 'USD', day: '2027-01-25' }, { id: 'cs_3', cents: 500000, currency: 'JPY', day: '2027-01-25' }], 'Stripe: only what is paid counts, in our cents')
  t.ok(asked.at(-1).method === 'GET' && asked.at(-1).url.endsWith('payment_link=plink_1'), 'Stripe: asked for one link')
  answer = () => null
  t.eq(only(await services.run('Payments', 'paid', { id: 'plink_1' })), 'down', 'Stripe: not reached is not "nothing was paid"')
  answer = () => ({ status: 200, body: { id: 'plink_1', active: false } })
  t.eq([only(await services.run('Payments', 'off', { id: 'plink_1' })), asked.at(-1).body.active], ['ok', 'false'], 'Stripe: switched off')
}

// ---- a whole email, read by another program ----
{
  const read = (raw) => JSON.parse(execFileSync('python3', ['-I', '-c', `
import sys, json, base64
from email import message_from_bytes, policy
m = message_from_bytes(base64.urlsafe_b64decode(sys.stdin.read() + '==='), policy=policy.default)
one = lambda name: [[a.display_name, a.addr_spec] for a in m[name].addresses] if m[name] else None
print(json.dumps({ 'from': one('from'), 'to': one('to'), 'cc': one('cc'), 'reply': one('reply-to'), 'subject': m['subject'], 'text': m.get_body().get_content(), 'files': [[f.get_filename(), f.get_content_type(), base64.b64encode(f.get_content()).decode()] for f in m.iter_attachments()], 'defects': [str(d) for p in m.walk() for d in p.defects] }))
`], { input: base64url(raw), encoding: 'utf8' }))
  const plain = read(mimeOf({ ...LETTER, from: 'me@gmail.example' }, 'edge'))
  t.eq(plain, { from: [['Swift "S" Studio', 'me@gmail.example']], to: [['Anna Smith', 'anna@smith.example']], cc: [['', 'b@smith.example']], reply: [['', 'hello@swift.example']], subject: 'Quote', text: 'Hi Anna', files: [['Quote.pdf', 'application/pdf', PDF]], defects: [] }, 'a whole email')
  const long = 'Angebot für Größe, 東京 und \u{1f4d0} '.repeat(6).trim()
  const text = 'Grüße,\nzweite Zeile \u{1f600}\n.\nFrom here on'
  const odd = read(mimeOf({ ...LETTER, from: 'me@gmail.example', fromName: 'Müller & Söhne, "Büro"', toName: 'Zoë \u{1f600}', cc: ['a@x.example', 'b@x.example'], subject: long, text, files: [{ ...LETTER.files[0], name: 'Angebot "Größe".pdf', base64: PDF.repeat(40) }] }, 'edge'))
  t.eq([odd.from[0][0], odd.to[0][0], odd.cc.length, odd.subject, odd.text.replaceAll('\r\n', '\n'), odd.files, odd.defects], ['Müller & Söhne, "Büro"', 'Zoë \u{1f600}', 2, long, text, [['Angebot "Größe".pdf', 'application/pdf', PDF.repeat(40)]], []], 'letters of all kinds, in names, subject, text and the name of the file')
  const raw = mimeOf({ ...LETTER, from: 'me@gmail.example', toName: 'Anna\r\nBcc: spy@x.example', subject: 'Hi\r\nBcc: spy@x.example', to: 'a@x.example\r\nBcc: spy@x.example', cc: ['b@x.example\nBcc: spy@x.example'], replyTo: 'c@x.example\r\nBcc: spy@x.example' }, 'edge')
  t.ok(!/^Bcc:/m.test(raw) && raw.split('\r\n').every((line) => line.length <= 998 && /^[\x20-\x7e]*$/.test(line)), 'a line break in a name, a subject or an address brings no header of its own', raw)
}

t.done()
