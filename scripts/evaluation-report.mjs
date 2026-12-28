// Print what the automated evaluation suites observe (docs/specs/AW-52-evaluation.md).
// Every row is computed by replaying the fixtures; nothing here is hand-entered.
// Usage: node scripts/evaluation-report.mjs [--json] [suite ...]
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'

const suites = ['progressive', 'negative', 'longitudinal', 'roundtrip']
const args = process.argv.slice(2)
const json = args.includes('--json')
const wanted = args.filter(a => !a.startsWith('--'))
const unknown = wanted.filter(name => !suites.includes(name))
if (unknown.length) throw Error('Unknown suite: ' + unknown.join(', ') + '. Choose from ' + suites.join(', '))

const tally = rows => rows.reduce((counts, row) => ({...counts, [row.observed]: (counts[row.observed] ?? 0) + 1}), {})
const all = []
for (const name of wanted.length ? wanted : suites) {
  const {observe} = await import(pathToFileURL(join(import.meta.dirname, 'evaluation', name + '.mjs')))
  const rows = await observe()
  all.push(...rows)
  if (json) continue
  console.log('\n' + name + ' · ' + JSON.stringify(tally(rows)))
  console.table(rows.map(({suite, ...row}) => Object.fromEntries(Object.entries(row).map(([key, value]) =>
    [key, Array.isArray(value) ? value.join('; ') : typeof value === 'string' && value.length > 90 ? value.slice(0, 87) + '...' : value]))))
}
if (json) console.log(JSON.stringify(all, null, 2))
// The observers keep the D2 engine alive. Everything is printed: end here.
process.exit(0)
