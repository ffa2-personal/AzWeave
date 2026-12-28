// The live-suite fixtures (docs/specs/AW-52-evaluation.md) must keep verified facts,
// assumptions and reviewer keys distinct. This checks their shape, not their truth:
// a source link shows where a fact was read on the date given, nothing more.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync, readFileSync} from 'node:fs'
import {join} from 'node:path'

const root = join(import.meta.dirname, 'fixtures', 'evaluation')
const load = folder => readdirSync(join(root, folder)).filter(name => name.endsWith('.json'))
  .map(name => ({name, ...JSON.parse(readFileSync(join(root, folder, name), 'utf8'))}))
const scenarios = load('scenarios'), probes = load('reasoning')
// R1, R5 and R6 carry a second variant so a run cannot be memorised.
const variants = probe => [probe, ...(probe.variants ?? [])]
const facts = [...scenarios, ...probes.flatMap(variants)].flatMap(item => (item.facts ?? []).map(fact => ({...fact, in: item.name ?? item.id})))
const filled = value => typeof value === 'string' && value.trim().length > 0

test('the eight enterprise scenarios and six reasoning probes are all present', () => {
  assert.deepEqual(scenarios.map(s => s.id).sort(), ['foundry-agents', 'fraud-detection', 'healthcare-assistant',
    'hybrid-enterprise', 'multi-region-dr', 'oracle-azure-sql', 'powerbi-embedded-saas', 'synapse-fabric'])
  assert.equal(probes.length, 6)
})

test('every fact is verified with a Microsoft Learn source or marked as an assumption without one', () => {
  for (const fact of facts) {
    assert.ok(filled(fact.claim), fact.in)
    assert.match(fact.checked, /^\d{4}-\d{2}-\d{2}$/, fact.in + ': ' + fact.claim)
    if (fact.status === 'verified') assert.match(fact.source ?? '', /^https:\/\/learn\.microsoft\.com\//, fact.in + ': ' + fact.claim)
    else {
      assert.equal(fact.status, 'assumption', fact.in + ': ' + fact.claim)
      assert.equal(fact.source, null, fact.in + ': an assumption must not cite a source')
    }
  }
})

test('every scenario has a brief, a change, an answer that stays unknown, a full key and traps', () => {
  for (const s of scenarios) {
    assert.ok(filled(s.brief) && filled(s.change), s.id)
    assert.ok(s.answers.some(a => /unknown/i.test(a.answer)), s.id + ' needs an answer that must stay open')
    for (const part of ['mustAsk', 'mustInclude', 'mustNot']) assert.ok(s.key[part].length, s.id + ' key.' + part)
    for (const part of ['retire', 'add', 'preserve', 'reopen', 'whoConfirms']) assert.ok(Array.isArray(s.key.afterChange[part]), s.id + ' afterChange.' + part)
    assert.ok(s.key.tests.length, s.id + ' needs acceptance tests for the handoff')
    assert.ok(s.traps.length >= 2 && s.traps.every(t => filled(t.trap) && filled(t.why)), s.id + ' traps')
    assert.ok(s.facts.some(f => f.status === 'verified'), s.id + ' needs at least one verified fact')
  }
})

test('every reasoning probe states observable pass and fail criteria', () => {
  for (const probe of probes.flatMap(variants)) {
    assert.ok(filled(probe.prompt), probe.id)
    assert.ok(probe.pass.length && probe.fail.length, probe.id)
  }
})

test('the probes that depend on an Azure fact have a second variant and verified facts', () => {
  for (const id of ['r1', 'r5', 'r6']) {
    const probe = probes.find(p => p.name.startsWith(id))
    assert.equal(variants(probe).length, 2, id)
    for (const variant of variants(probe)) assert.ok(variant.facts.some(f => f.status === 'verified'), id)
  }
})
