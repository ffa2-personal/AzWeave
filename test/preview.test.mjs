import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {preview} from '../src/server/preview.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'

after(disposeD2)
const stored=folder=>fs.existsSync(folder)?fs.readdirSync(folder):[]
// A file has no undefined fields.
const plain=value=>JSON.parse(JSON.stringify(value))

test('a slow TALA preview shows ELK, finishes in the background and is then reused',async t=>{
  const cache=fs.mkdtempSync(join(tmpdir(),'azweave-tala-'))
  t.after(()=>fs.rmSync(cache,{recursive:true,force:true}))
  const text='# @layout tala\na -> b: Query'
  // The stand-in is ready at once, so TALA cannot have finished before it.
  const elk=await runD2({text,previewLayout:'elk'}),drawn=[]
  const interim=await preview({text},{timeout:1,cache,draw:async request=>{drawn.push(request);return structuredClone(elk)}})
  assert.deepEqual(drawn,[{text,previewLayout:'elk'}])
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

test('the answer says what TALA did while the stand-in was drawn',async t=>{
  const cache=fs.mkdtempSync(join(tmpdir(),'azweave-tala-'))
  t.after(()=>fs.rmSync(cache,{recursive:true,force:true}))
  // TALA finishes first: its layout is the answer, with nothing left to wait for.
  const text='# @layout tala\nfinished -> b: Done'
  const finished=await preview({text},{timeout:1,cache,draw:async request=>{
    await preview({text,wait:true},{cache})
    return runD2(request)
  }})
  assert.equal(finished.layout,'tala')
  assert.equal(finished.pending,undefined)
  assert.doesNotMatch(JSON.stringify(finished.warnings??[]),/still arranging/)
  assert.equal(stored(cache).length,1)
  assert.deepEqual(await preview({text},{timeout:1,cache}),finished)
  // A newer request stops TALA: asking again would restart it and stop the newer one.
  const stopped='# @layout tala\nstopped -> b: Halted',newer='# @layout tala\nnewer -> b'
  let other
  const interrupted=await preview({text:stopped},{timeout:1,cache,draw:request=>{
    other=preview({text:newer,wait:true},{cache})
    return runD2(request)
  }})
  assert.equal(interrupted.layout,'elk')
  assert.equal(interrupted.pending,undefined)
  assert.match(interrupted.svg,/Halted/)
  assert.match(interrupted.warnings.at(-1).message,/interrupted or took too long/)
  assert.equal((await other).layout,'tala')
  assert.equal(stored(cache).length,2)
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

test('a stored TALA layout carries the routes of the clear connector router',async t=>{
  const cache=fs.mkdtempSync(join(tmpdir(),'azweave-tala-'))
  t.after(()=>fs.rmSync(cache,{recursive:true,force:true}))
  const body='# @layout tala\ndirection: right\ng: Group { a: A; b: B }\nc: C\ng.a -> g.b: Call\ng.b -> c: Reply\nc -> g.a'
  const lines=svg=>[...svg.matchAll(/<path d="([^"]+)"[^>]*class="connection/g)].map(m=>m[1])
  const text='# @routing clear\n'+body
  const routed=await preview({text,wait:true},{cache})
  assert.equal(routed.layout,'tala')
  assert.equal(routed.routing.engine,'clear')
  assert.deepEqual(routed.routing.unrouted,[])
  assert.equal(stored(cache).length,1)
  // The file holds the drawing and the routes the editor reroutes from while dragging,
  // and the TALA arrangement a later move is drawn on. The editor never receives it.
  const {arrangement,...file}=JSON.parse(fs.readFileSync(join(cache,stored(cache)[0]),'utf8'))
  assert.deepEqual(file,plain(routed))
  assert.deepEqual(Object.keys(arrangement.shapes).sort(),routed.shapes.map(s=>s.id).sort())
  assert.equal(file.routing.edges.length,3)
  for(const [i,edge] of file.routing.edges.entries()){
    assert.ok(edge.route.length>1)
    // Each stored path starts and ends where its route does; D2 trims up to 4 units for an arrowhead.
    const d=lines(file.svg)[i].match(/-?[\d.]+/g).map(Number),ends=[edge.route[0],edge.route.at(-1)]
    for(const [k,p] of [[0,ends[0]],[d.length-2,ends[1]]])assert.ok(Math.abs(d[k]-p.x)+Math.abs(d[k+1]-p.y)<=4,`${edge.id} is not drawn along its route`)
  }
  // A restart answers from the file, routes included, with no time to lay out again.
  const restarted=await import('../src/server/preview.mjs?routed')
  assert.deepEqual(await restarted.preview({text},{timeout:1,cache}),plain(routed))
  // Only the "# @routing" line differs: another layout is stored, with the engine's own lines.
  const engine=await preview({text:'# @routing engine\n'+body,wait:true},{cache})
  assert.equal(engine.layout,'tala')
  assert.equal(engine.routing,undefined)
  assert.equal(stored(cache).length,2)
  assert.deepEqual(engine.shapes,routed.shapes)
  assert.notDeepEqual(lines(engine.svg),lines(routed.svg))
  assert.equal((await preview({text:body,wait:true},{cache})).routing,undefined)
  assert.equal(stored(cache).length,3)
  // An .azweave source is routed without the line, and stored that way.
  const semantic=await preview({text:body,sourceFormat:'azweave',wait:true},{cache})
  assert.equal(semantic.routing.engine,'clear')
  assert.deepEqual(lines(semantic.svg),lines(routed.svg))
  assert.equal(stored(cache).length,4)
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
