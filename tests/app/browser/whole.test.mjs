// The whole way in one go, with nothing prepared (docs/app/DESIGN.md, section 15): somebody asks, has a quote, says yes, the
// work is done, and the invoice is paid. On a computer and on a small phone, only by what can be seen and pressed.
import { readFileSync } from 'node:fs'
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('whole')
const b = await launchApp()
const year = new Date().getFullYear()

async function wholeWay(on, opts) {
  const page = await b.open({ text: b.html, ...opts })
  page.setDefaultTimeout(4000)
  const T = (name) => page.locator(q(name))
  const seen = (name) => page.locator(q(name) + ':visible').first()
  const say = (words) => on + ': ' + words
  /** Every page and window on the way is looked at: does it fit, and is what is pressed large enough for a thumb? */
  const look = async (what) => {
    const wrong = await page.evaluate((touch) => {
      const out = Array.from(document.querySelectorAll('.pf-page')).filter((el) => el.scrollWidth > el.clientWidth + 1).map(() => 'page too wide')
      if (document.scrollingElement.scrollWidth > innerWidth) out.push('window too wide')
      if (touch) for (const el of document.querySelectorAll('.pf-page button.pf-btn, .pf-form button.pf-btn')) {
        // its own height, and not how large it is drawn while it comes in
        if (el.offsetHeight && el.offsetHeight < 40) out.push(el.getAttribute('data-test') + ' is ' + el.offsetHeight + ' px high')
      }
      return out
    }, !!opts.touch)
    t.eq(wrong, [], say(what + ' fits'))
  }
  const press = async (name) => {
    await (opts.touch ? seen(name).tap() : seen(name).click())
    await settled(page)
  }
  const type = async (name, text, key = 'Tab') => {
    await seen(name).fill(text)
    await seen(name).press(key)
    await settled(page)
  }
  /** The page is closed and opened again. One without a file has its work back when that is asked for. */
  const again = async () => {
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
    await page.reload()
    await press('draft-restore')
  }
  const state = () => seen('record-state').textContent()

  await look('welcome')
  await press('home-new-lead')
  await type('new-lead-name', 'Online shop')
  await type('new-lead-client', 'Smith Bakery', 'Enter')
  await look('new-lead')
  await press('new-lead-go')
  t.eq([await seen('record-name').inputValue(), await state()], ['Online shop', 'Lead'], say('somebody asked'))
  await look('lead')

  await press('next-quote')
  await look('quote')
  if (opts.touch) await press('tab-write')
  await type('line-text', 'Design and pages')
  await type('line-minutes', '20h')
  await type('line-price', '2400')
  await look('quote-lines')
  t.ok((await seen('paper-total').textContent()).includes('$2,400'), say('the quote has its total'), await seen('paper-total').textContent())
  if (opts.touch) await press('record-up')
  await press('paper-business')
  await type('biz-business', 'Swift Studio')
  await look('business')
  await press('business-close')
  await press('paper-give')
  await press('give-how-none')
  await look('give')
  await press('give-go')
  t.eq(await state(), 'With the client', say('they have the quote'))
  await again()

  await press('page-sales')
  await press(opts.touch ? 'viewtab-sales-quotes' : 'view-sales-quotes')
  await look('quotes')
  await press('row-open')
  await press('paper-accept')
  await look('accept')
  t.eq(await seen('accept-price').inputValue(), '$2,400', say('what they agreed to is filled in'))
  await press('accept-go')
  if (opts.touch) await press('record-up') // the steps of a project are pages of their own there, and this was the step Work
  t.eq(await state(), 'Open', say('they said yes, and it is a project'))
  await look('project')

  await press('next-timer')
  await look('timer')
  await press('start-timer-go')
  await T('next-stop').waitFor()
  await press('next-stop')
  await T('next-timer').waitFor()
  await press('next-finish')
  await T('next-bill').waitFor()
  t.ok((await T('next-bill').textContent()).includes('$2,400'), say('finished, it asks to be billed'), await T('next-bill').textContent())
  await look('finished')
  await again()

  await press('page-home')
  await look('home-to-bill')
  t.eq(await page.locator(q('figure') + '[data-id="bill"] ' + q('figure-value')).textContent(), '$2,400', say('Home says what is not billed yet'))
  await press('queue-act')
  await look('bill')
  await press('bill-go')
  t.eq(await state(), 'Draft', say('the invoice begins as a draft'))
  await look('invoice-draft')
  await press('bill-issue')
  await type('issue-howToPay', 'Bank transfer to 12 34')
  if (await T('issue-name').isVisible()) await type('issue-name', 'Desk')
  await look('issue')
  const [file] = await Promise.all([page.waitForEvent('download'), press('issue-go')])
  const pdf = readFileSync(await file.path(), 'latin1')
  t.eq([file.suggestedFilename(), ['Swift Studio', 'Smith Bakery', year + '-A001', '$2,400.00', 'Bank transfer to 12 34'].filter((one) => !pdf.includes('(' + one + ')'))], ['Invoice ' + year + '-A001, Smith Bakery.pdf', []], say('the PDF has both names, the number, the sum and how to pay'))
  t.eq(await state(), 'Open', say('the invoice is out'))
  await look('invoice-open')
  await again()

  await press('page-finance')
  await look('finance')
  t.ok((await page.locator('.pf-page').first().textContent()).includes('$2,400'), say('Finance has what is owed'))
  await press(opts.touch ? 'viewtab-finance-invoices' : 'view-finance-invoices')
  await look('invoices')
  await press('row-open')
  await press('bill-pay')
  await look('payment')
  t.eq(await T('payment-told').textContent(), 'It is paid with that', say('the whole sum is filled in'))
  await press('payment-go')
  t.eq(await state(), 'Paid', say('the money came in'))
  await look('invoice-paid')
  await press('bill-project')
  t.ok((await T('project-money').textContent()).includes('Paid$2,400'), say('the project has its money'), await T('project-money').textContent())
  await look('project-paid')

  await again()
  await press('page-home')
  await look('home-at-the-end')
  t.eq([await T('home-title').textContent(), await T('needs').locator(q('none')).isVisible()], ['Nothing waits for you.', true], say('and nothing waits any more'))
  t.eq(await page.evaluate(() => { const { store } = window.planfile; return ['customer', 'project', 'document', 'version', 'payment'].map((type) => store.list(type).length) }), [1, 1, 2, 2, 1], say('one client, one project, a quote, an invoice and a payment, and nothing twice'))
  t.eq(page.errors, [], say('no error in the console'))
}
await Promise.all([['on a computer', { width: 1440, height: 900 }], ['on a small phone', { width: 320, height: 640, touch: true }]].map(async ([on, opts]) => {
  try {
    await wholeWay(on, opts)
  } catch (err) {
    t.ok(false, on + ': ran to the end', String((err && err.stack) || err).replace(/\s+/g, ' ').slice(0, 900))
  }
}))
await b.close()
t.done()
