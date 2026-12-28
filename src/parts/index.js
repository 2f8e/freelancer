// What this app is made of. The order counts: it is the order of the record types in a file (F9). The board's come
// first, because Planfile writes them first and puts the types it does not know after them, as Time does.
import { BOARD } from './board.js'
import { CRM } from './crm.js'
import { PAPER } from './paper.js'
import { TIME } from './time.js'

// Here a person counts by cards and by time entries. The skeleton adds up all that is counted and takes the word of
// the first, so two cards and five times would be "7 cards", also where somebody is asked whether to delete a copy.
// `entry` is no type of record: it only gives the sum a word that is true of both.
const TOGETHER = Object.freeze({ name: 'together', counted: ['entry', 'card', 'time'], words: { entry: { one: 'entry', many: 'entries' } } })

// The files and the commands of Time say "customer". A person who works for somebody calls them a client, and so do the
// pages.
const CLIENT = Object.freeze({ ...TIME.words, customer: { one: 'client', many: 'clients' } })

export const PARTS = Object.freeze([{ ...BOARD, counted: [] }, { ...TIME, counted: [], words: CLIENT }, CRM, PAPER, TOGETHER])
