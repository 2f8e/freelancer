// The data of a workspace as JSON, for another program. Pure. It is not the file format: that holds what is needed to
// merge two copies as well (deleted records, when each field was written, places between two others), and `export --json`
// of the command-line tool prints that. This is what somebody has who opens the app: the records that are there, each
// field under its name, in the order they stand in. To go on working somewhere else, "Download a copy" is the way.
import { stampTime } from '../core/clock.js'
import { TYPES } from '../core/registry.js'

/** What `format` counts: it goes up when a program that reads these files would have to be changed. */
export const DATA_FORMAT = 1

/** → { json, records, left }. `left`: how many records are of a kind this version does not know; they are not in it. */
export function dataJson(store, { at, app, version }) {
  const fieldsOf = (rec) => Object.fromEntries(Object.keys(TYPES[rec.type].fields).map((field) => [field, store.value(rec, field) ?? null]))
  const kinds = {}
  let records = 0
  for (const type of Object.keys(TYPES).sort()) {
    if (type === 'workspace') continue
    const list = store.list(type)
    if (list.length === 0) continue
    records += list.length
    kinds[type] = list.map((rec) => ({ id: rec.id, created: new Date(stampTime(rec.c)).toISOString(), ...fieldsOf(rec) }))
  }
  const out = {
    format: DATA_FORMAT, app, version, exported: at,
    units: { money: 'cents', rate: 'cents per hour', taxRate: 'thousandths of a percent', quantity: 'hundredths', minutes: 'minutes', budget: 'minutes', time: 'UTC' },
    workspace: fieldsOf(store.get('ws')),
    records: kinds,
  }
  return { json: JSON.stringify(out, null, 2) + '\n', records, left: store.data().quarantine.length }
}
