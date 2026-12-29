// What a release needs (AGENTS.md, "A release"): the place the app asks, the file it fetches, and that no push publishes.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { suite } from '../../lib/assert.mjs'
import { notesOf } from '../../../tools/release-notes.mjs'
import { LATEST } from '../../../src/core/release.js'
import { APP } from '../../../src/parts/app.js'

const t = suite('release')
const read = (name) => fs.readFileSync(fileURLToPath(new URL('../../../' + name, import.meta.url)), 'utf8')
const version = JSON.parse(read('package.json')).version
const flow = read('.github/workflows/release.yml')
const file = APP.file + '.html'

t.eq(LATEST, 'https://api.github.com/repos/2f8e/freelancer/releases/latest', 'the app asks its own repository, not that of Planfile')
t.ok(read('src/core/version.js').includes("\nexport const APP_VERSION = '" + version + "'\n"), 'package.json and src/core/version.js name the same version')
t.ok(/^20\d\d\.([1-9]|1[0-2])\.[1-9]\d*$/.test(version), 'the version ' + version + ' is year.month.number, without leading zeros')
t.ok(notesOf(read('CHANGELOG.md'), version).length > 100, 'CHANGELOG.md says what is in version ' + version + ', which would be the text of its release')
t.eq(/^on:\n((?: .*\n|\n)+)/m.exec(flow)[1].match(/^ {2}\w+/gm).map((one) => one.trim()), ['workflow_dispatch'], 'only somebody who asks for it publishes: no push does')
t.ok(flow.includes('git add -f ' + file) && flow.includes('gh release create "v$VERSION" ' + file), 'the file the app fetches is the one that is put under the tag and attached')
const steps = flow.slice(flow.indexOf('\n  release:')).split('\n      - ').filter((step) => /git push|gh release create/.test(step))
t.eq([steps.length, steps.filter((step) => !step.includes("if: inputs.version != ''"))], [2, []], 'and without a version nothing is written')
t.done()
