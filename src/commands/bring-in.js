// `bring-in`: the records of another workspace come into this file (src/parts/bring-in.js). What a page would ask is
// refused here with the way to say it, and nothing is written.
import { change, fail, oneLine } from '../cli/files.js'
import { mergeData } from '../core/merge.js'
import { parseDataText } from '../core/format.js'
import { hours } from '../parts/time-words.js'
import { bringIn, isEmpty, planOf, readOther, recordsFor, wordsOf } from '../parts/bring-in.js'

const count = (n, one, many) => n + ' ' + (n === 1 ? one : many)

function run(a, io) {
  const [file, from] = a._
  return change({ file, json: a.json }, io, (store, ctx) => {
    const now = ctx.now()
    let other
    try {
      other = readOther(ctx.read(from), now)
    } catch (err) {
      throw err.code === 'E_NOT_PLANFILE' || err.code === 'E_NEWER_SCHEMA' ? fail(err.code, from + ': ' + err.message) : err
    }
    const plan = planOf(store, other, now)
    if (plan.same) throw fail('E_STATE', from + ' is a copy of the same workspace: use merge')
    if (plan.currency) throw fail('E_VALIDATION', from + ' counts in ' + plan.currency.theirs + ' and ' + file + ' in ' + plan.currency.ours + ', and amounts are not converted')
    if (plan.pairs.length > 0 && !a['same-customers'] === !a['separate-customers']) {
      throw fail('E_VALIDATION', 'both files have ' + plan.pairs.map((pair) => '"' + oneLine(pair.name) + '"').join(', ') + ': say --same-customers or --separate-customers')
    }
    const choice = { join: a['same-customers'] ? plan.pairs.map((pair) => pair.theirs) : [], revive: !!a['bring-back'], billed: a.billed ? new Date(now).toISOString() : null }
    const lines = []
    if (!isEmpty(plan, choice)) {
      store.applyData(mergeData(store.data(), parseDataText(recordsFor(plan, choice)), { force: true }).data, 'merge')
      bringIn(store, plan, choice)
      const back = choice.revive ? plan.gone.length : 0
      lines.push('brought in ' + wordsOf(plan, choice).concat(back ? [count(back, 'entry', 'entries') + ' deleted here before'] : []).join(', ') + ' from ' + from + ', which is as it was')
    }
    if (plan.here) lines.push(count(plan.here, 'entry was', 'entries were') + ' here already and stayed as they are')
    if (plan.gone.length && !choice.revive) lines.push(count(plan.gone.length, 'entry was', 'entries were') + ' deleted here and stayed deleted (--bring-back brings them back)')
    if (plan.work && !choice.billed && !isEmpty(plan, choice)) lines.push(hours(plan.work.seconds) + ' h of billable time in it can be billed now (--billed says that it was)')
    if (plan.unread) lines.push(count(plan.unread, 'entry', 'entries') + ' of ' + from + ' could not be read and stayed there')
    if (plan.expiring) lines.push('note: ' + count(plan.expiring, 'archived card is', 'archived cards are') + ' older than this workspace keeps them, and will be deleted by its own setting')
    return { lines, ids: isEmpty(plan, choice) ? [] : plan.fresh.filter((rec) => !choice.join.includes(rec.id)).map((rec) => rec.id) }
  })
}

export const BRING_IN = {
  usage: 'bring-in <file> <other> [--same-customers | --separate-customers] [--bring-back] [--billed]',
  args: 2, flags: ['json', 'same-customers', 'separate-customers', 'bring-back', 'billed'], run,
}
export const BRING_IN_HELP = `Several files into one
  bring-in <file> <other> [--same-customers | --separate-customers] [--bring-back] [--billed]
        everything in a file of Planfile, Time or Freelancer comes into this one; the other file is only read
        --same-customers: customers with the same name are one; --bring-back: also what was deleted here before
        --billed: the billable time in it was billed already, and is not offered for an invoice

`
