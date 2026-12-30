// What Freelancer connects to over the network (docs/PARTS.md, "Services"), under Settings, Connections: the easiest first. The mail services are
// the skeleton's part "mail", unchanged; Stripe is this app's own.
import { mailServices } from './mail.js'
import { STRIPE } from './stripe.js'

const ORDER = ['smtp2go', 'brevo', 'mailgun', 'gmail', 'outlook']
const MAIL = mailServices('So that the app sends your quotes and invoices itself. Without it you save them as a PDF and send them from your own mailbox.')

export const SERVICES = [...MAIL.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)), STRIPE]
