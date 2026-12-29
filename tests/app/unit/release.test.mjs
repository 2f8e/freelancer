// What a release needs (AGENTS.md, "A release"): the place the app asks, the file it fetches, and that no push publishes.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { suite } from '../../lib/assert.mjs'
import { notesOf } from '../../../tools/release-notes.mjs'
import { LATEST } from '../../../src/core/release.js'
import { compareVersions } from '../../../src/core/upgrade.js'
import { APP } from '../../../src/parts/app.js'

const t = suite('release')
const read = (name) => fs.readFileSync(fileURLToPath(new URL('../../../' + name, import.meta.url)), 'utf8')
const version = JSON.parse(read('package.json')).version
const flow = read('.github/workflows/release.yml')
const file = APP.file + '.html'

t.eq(LATEST, 'https://api.github.com/repos/2f8e/freelancer/releases/latest', 'the app asks its own repository, not that of Planfile')
t.ok(read('src/core/version.js').includes("\nexport const APP_VERSION = '" + version + "'\n"), 'package.json and src/core/version.js name the same version')
const RELEASE = /^20\d\d\.([1-9]|1[0-2])\.[1-9]\d*$/
const [, base, trial] = /^(\d+\.\d+\.\d+)(?:\.([1-9]\d*))?$/.exec(version) || []
t.ok(RELEASE.test(base || ''), 'the version ' + version + ' is year.month.number, without leading zeros, and a build to try has a fourth number')
const log = read('CHANGELOG.md')
const [newest] = Array.from(log.matchAll(/^## (.+)$/gm), (m) => m[1])
if (trial) {
  t.ok(RELEASE.test(newest) && compareVersions(newest, version) > 0 && notesOf(log, newest).startsWith('Not released yet.'), 'what is in a build to try stands in CHANGELOG.md under the number of the next release')
  t.ok(notesOf(log, base).length > 100 && !notesOf(log, base).includes('Not released yet.'), 'and its first three numbers are those of the last release')
} else t.ok(newest === version && notesOf(log, version).length > 100, 'CHANGELOG.md begins with what is in version ' + version + ', which would be the text of its release')
// The pictures. A build to try may still show those of the version before
const page = read('docs/app/screenshots/README.md')
const [, taken] = /<!-- Pictures of Freelancer (\S+) -->/.exec(page) || []
t.ok(!!taken && (!!trial || taken === version), 'the pictures in docs/app/screenshots are of ' + version + ', and not of ' + taken + ': node tools/build.mjs && node tests/app/screenshots.mjs')
const shown = Array.from(page.matchAll(/src="([^"]+)"/g), (m) => m[1])
const there = fs.readdirSync(new URL('../../../docs/app/screenshots/', import.meta.url)).filter((name) => name !== 'README.md')
t.eq([shown.slice().sort(), new Set(shown).size], [there.sort(), shown.length], 'its page shows every one of them, once')
t.eq(Array.from(read('README.md').matchAll(/docs\/app\/screenshots\/([\w-]+\.webp)/g), (m) => m[1]).filter((name) => !there.includes(name)), [], 'and so are those in the README of the repository')
t.eq([[version, '2026.12.32'], ['2026.12.33', '2026.12.32.9'], ['2026.12.32.10', '2026.12.32.9']].map(([a, b]) => compareVersions(a, b) > 0), [true, true, true], 'a build to try is newer than its release and older than the next one, so its file is offered that')
t.eq(/^on:\n((?: .*\n|\n)+)/m.exec(flow)[1].match(/^ {2}\w+/gm).map((one) => one.trim()), ['workflow_dispatch'], 'only somebody who asks for it publishes: no push does')
t.ok(flow.includes('git add -f ' + file) && flow.includes('gh release create "v$VERSION" ' + file), 'the file the app fetches is the one that is put under the tag and attached')
const steps = flow.slice(flow.indexOf('\n  release:')).split('\n      - ').filter((step) => /git push|gh release create/.test(step))
t.eq([steps.length, steps.filter((step) => !step.includes("if: inputs.version != ''"))], [2, []], 'and without a version nothing is written')
t.ok(/grep -Eq '\^\[0-9\]\+\\\.\[0-9\]\+\\\.\[0-9\]\+\$'/.test(flow) && flow.includes("'Not released yet'"), 'a build to try, or a text that says it is not released, is refused')
t.done()
