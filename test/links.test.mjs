import test from 'node:test'
import assert from 'node:assert/strict'
import {inspect} from '../src/core/inspect.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'

test.after(disposeD2)
const links=async(text,format='d2')=>(await inspect(text,{format})).warnings.filter(w=>w.code==='unsupported-link')

test('a board link warns with the shape and the address as written',async()=>{
  const text='api: "Orders API" {link: layers.details}\ndb: "Orders DB"\napi -> db\nlayers: {\n  details: { note: "More detail" }\n}\n'
  const expected=[{code:'unsupported-link',id:'api',
    message:'The link "layers.details" on Orders API does not work in Studio. Only http and https links work.'}]
  assert.deepEqual(await links(text),expected)
  assert.deepEqual((await runD2({text})).warnings,expected)
})
test('web links do not warn, and other addresses do',async()=>{
  const found=await links('a: {link: https://example.com}\nb: {link: http://example.com/x}\nc: {link: "mailto:a@example.com"}\nd: {link: www.example.com}\ne: {link: ./notes.pdf}\nf: {link: ""}\n')
  assert.deepEqual(found.map(w=>w.id),['c','d','e'])
})
test('a password in a link is not repeated in the warning',async()=>{
  const [warning]=await links('a: {link: "https://user:secret@example.com"}')
  assert.equal(warning.id,'a')
  assert.match(warning.message,/user name or password/)
  assert.doesNotMatch(warning.message,/secret/)
})
test('links to missing boards warn although D2 drops them',async()=>{
  const found=await links('a: {link: layers.nope}\nb\nb.link: steps.gone\ng: {c: {link: layers.nope}}\n"x.y": {link: layers.nope}\na -> b: {link: layers.nope}\n')
  assert.deepEqual(found.map(w=>w.id).sort(),['"x.y"','(a -> b)[0]','a','b','g.c'])
  assert.match(found.find(w=>w.id==='a').message,/"layers\.nope" on a /)
})
test('connections, groups and boards are covered once each',async()=>{
  const found=await links('g: Group {link: layers.one; a}\nb\ng.a -> b: {link: layers.one}\nlayers: {\n  one: {n: Note {link: _}; m: {link: layers.nope}}\n}\nscenarios: {\n  s: {x: {link: "mailto:a@example.com"}}\n}\n')
  assert.deepEqual(found.map(w=>[w.id,w.board]),[
    ['g',undefined],['(g.a -> b)[0]',undefined],['n','["layers","one"]'],['m','["layers","one"]'],['x','["scenarios","s"]']
  ])
  assert.match(found[2].message,/"_" on Note in the board one /)
})
test('AzWeave source warns too',async()=>{
  const found=await links('# azweave: 0.7\napi: Orders {service: azure.app-service; link: layers.details}\nlayers: {details: {n: Note}}\n','azweave')
  assert.deepEqual(found.map(w=>w.id),['api'])
})
