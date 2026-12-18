import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {preview} from '../src/server/preview.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

after(disposeD2)
const stored=folder=>fs.existsSync(folder)?fs.readdirSync(folder):[]

test('a slow TALA preview shows ELK, finishes in the background and is then reused',async t=>{
  const cache=fs.mkdtempSync(join(tmpdir(),'azweave-tala-'))
  t.after(()=>fs.rmSync(cache,{recursive:true,force:true}))
  const text='# @layout tala\na -> b: Query'
  const interim=await preview({text},{timeout:1,cache})
  assert.equal(interim.layout,'elk')
  assert.equal(interim.pending,true)
  assert.match(interim.svg,/Query/)
  assert.match(interim.warnings.at(-1).message,/TALA is still arranging/)
  assert.deepEqual(stored(cache),[])
  // Asking again joins the running layout instead of restarting it.
  const [waited,again]=await Promise.all([preview({text,wait:true},{cache}),preview({text,wait:true},{cache})])
  assert.equal(waited.layout,'tala')
  assert.equal(waited.pending,undefined)
  assert.deepEqual(again,waited)
  assert.deepEqual(stored(cache).map(name=>/^[\da-f]{64}\.json$/.test(name)),[true])
  // The finished layout answers at once, even with no time allowed.
  assert.deepEqual(await preview({text},{timeout:1,cache}),waited)
  // After a restart the layout comes from disk: mark the file to prove it was read.
  const file=join(cache,stored(cache)[0])
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('"layout":"tala"','"layout":"stored"'))
  const restarted=await import('../src/server/preview.mjs?restarted')
  assert.equal((await restarted.preview({text},{timeout:1,cache})).layout,'stored')
  // Different source is a different layout, and a damaged file is laid out again.
  assert.equal((await restarted.preview({text:text+'\nb -> c'},{timeout:1,cache})).pending,true)
  fs.writeFileSync(file,'{')
  const repaired=await import('../src/server/preview.mjs?repaired')
  assert.equal((await repaired.preview({text,wait:true},{cache})).layout,'tala')
})

test('the newest TALA request wins and an interrupted one falls back without a stored layout',async t=>{
  const cache=fs.mkdtempSync(join(tmpdir(),'azweave-tala-'))
  t.after(()=>fs.rmSync(cache,{recursive:true,force:true}))
  const first='# @layout tala\nfirst -> b: Old',second='# @layout tala\nsecond -> b: New'
  const superseded=preview({text:first,wait:true},{cache})
  const current=await preview({text:second,sourceFormat:'azweave',wait:true},{cache})
  assert.equal(current.layout,'tala')
  assert.equal(current.compiledD2,second)
  assert.equal(current.model.connections.length,1)
  const old=await superseded
  assert.equal(old.layout,'elk')
  assert.equal(old.pending,undefined)
  assert.match(old.svg,/Old/)
  assert.match(old.warnings.at(-1).message,/interrupted or took too long/)
  assert.equal(stored(cache).length,1)
  // Over budget is the same outcome, and the worker is replaced for the next request.
  const late=await preview({text:first+'!',wait:true},{budget:1,cache})
  assert.equal(late.layout,'elk')
  assert.equal(stored(cache).length,1)
  assert.equal((await preview({text:first},{timeout:10000,cache})).layout,'tala')
})

test('errors surface, other layouts bypass TALA handling and an unusable cache folder is ignored',async t=>{
  await assert.rejects(preview({text:'# @layout tala\na -> {'},{timeout:10000}))
  assert.equal((await preview({text:'# @layout dagre\na -> b'})).layout,'dagre')
  const blocked=join(tmpdir(),`azweave-tala-file-${process.pid}`)
  fs.writeFileSync(blocked,'')
  t.after(()=>fs.rmSync(blocked,{force:true}))
  assert.equal((await preview({text:'# @layout tala\nc -> d'},{timeout:10000,cache:blocked})).layout,'tala')
  assert.equal((await preview({text:'# @layout tala\nc -> d'},{timeout:1,cache:blocked})).layout,'tala')
})
