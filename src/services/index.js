// What Freelancer connects to over the network (docs/PARTS.md, "Services"), under Settings, Connections: the easiest first.
import { BREVO } from './brevo.js'
import { GMAIL } from './gmail.js'
import { MAILGUN } from './mailgun.js'
import { OUTLOOK } from './outlook.js'
import { SMTP2GO } from './smtp2go.js'
import { STRIPE } from './stripe.js'

export const SERVICES = [SMTP2GO, BREVO, MAILGUN, GMAIL, OUTLOOK, STRIPE]
