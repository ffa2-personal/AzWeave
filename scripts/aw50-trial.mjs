// Synthetic graph controls only. A matching map is not customer agreement.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const root = join(import.meta.dirname, '..')
const cases = [
  ['web', 'The browser must call the API directly.',
    'browser -> web\nweb -> api\napi -> db',
    'browser -> web\nbrowser -> api\napi -> db',
    ['browser web', 'web api', 'api db'], ['browser api', 'api db', 'browser web']],
  ['fabric', 'Reconcile the migrated totals before publishing.',
    'source -> model\nreport -> model',
    'source -> reconcile\nreconcile -> model\nreport -> model',
    ['source model', 'report model'], ['report model', 'source reconcile', 'reconcile model']],
  ['foundry', 'Require human approval before writing a ticket.',
    'agent -> search\nagent -> ticket',
    'agent -> search\nagent -> reviewer\nreviewer -> ticket',
    ['agent search', 'agent ticket'], ['agent search', 'agent reviewer', 'reviewer ticket']]
]

function map(pairs) {
  const edges = pairs.map(pair => {
    const [src, dst] = pair.split(' ')
    return {src, dst}
  })
  return {nodes:[...new Set(edges.flatMap(e => [e.src, e.dst]))], edges}
}

const dir = mkdtempSync(join(tmpdir(), 'aw50-trial-'))
const client = new Client({name:'aw50-trial', version:'1'})
async function call(name, args = {}) {
  const result = await client.callTool({name, arguments:args})
  if (result.isError) throw Error(name + ': ' + result.content[0].text)
  return result.structuredContent
}

try {
  await client.connect(new StdioClientTransport({command:process.execPath,
    args:[join(root, 'mcp.mjs'), '--read-only'], env:{AZWEAVE_DIR:dir}}))
  await call('get_agent_guide')
  for (const [id, statement, old, revised, previous, expected] of cases) {
    const spec = {schemaVersion:1, requirements:[{id, statement, kind:'functional',
      priority:'mandatory', status:'proposed', acceptance:statement}], links:[]}
    const before = map(previous), after = map(expected)
    const source = edges => '# azweave: 0.2\n' + after.nodes.join('\n') + '\n' + edges + '\n'
    // Hold the updated requirement fixed and vary the submitted map and candidate.
    for (const [stage, graph, reference, coverage] of [
      ['no map', old, null, 'unknown'], ['stale map', old, before, 'matched'],
      ['updated map', old, after, 'missing'], ['revised', revised, after, 'matched']
    ]) {
      const result = await call('propose_design', {text:source(graph), spec,
        proposal:reference ? {map:reference} : {}})
      console.log(id, stage, result.coverage, 'canCreate', result.canCreate)
      assert.equal(result.coverage, coverage)
      assert.equal(result.canCreate, coverage === 'matched')
    }
    const checked = await call('compile_azweave', {text:source(revised),
      expectedNodes:after.nodes, expectedEdges:after.edges})
    assert.equal(checked.expectationsMet, true)
  }
  const fixture = name => readFileSync(join(root, 'examples', name), 'utf8')
  const spec = JSON.parse(fixture('Orders API private.spec.json'))
  const text = fixture('Orders API.azweave').replace('protocol: TDS','protocol: TDS\n  connectivity: public')
  const draft = await call('propose_design', {spec, text, proposal:{map:map(['api db'])}})
  assert.equal(draft.canCreate, true)
  const review = await call('evaluate_architecture', {text, spec, format:'azweave'})
  const blockers = review.readiness.blockers
  assert.ok(blockers.some(b => b.requirement === 'sql-private' && b.code === 'check-violated'))
  assert.ok(blockers.some(b => b.id === 'audit-owner' && b.code === 'uncovered'))
  console.log('Orders: creatable, blocked by sql-private and audit-owner')
  assert.deepEqual(readdirSync(dir), [])
} finally {
  try { await client.close() } finally { rmSync(dir, {recursive:true, force:true}) }
}
