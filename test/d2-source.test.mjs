import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {pins,pin,setRouting} from '../src/core/d2-source.mjs'
import {canvasState,setCanvasState} from '../src/core/canvas-source.mjs'
import {readStory,writeStory} from '../src/core/story-source.mjs'
import {flowRoles,flowLanes} from '../src/core/flowchart.mjs'
import {runD2,inspectD2,disposeD2} from '../src/core/d2-engine.mjs'

after(disposeD2)
const bareLf=/(?<!\r)\n/

test('malformed metadata comments name their line and comment instead of a raw JSON error',async()=>{
  const cases=[
    ['a -> b\n# @azweave {"version":1,"positions":{"a":[1,2]}',pins,/^Line 2: Check the @azweave JSON in Code\.$/],
    ['a -> b\r\n\r\n# @azweave {"version":1,"positions":{"a":[1,2]\r\n',pins,/^Line 3: Check the @azweave JSON in Code\.$/],
    ['# @azweave {"version":1,\na -> b',pins,/^Line 1: Check the @azweave JSON in Code\.$/],
    ['a: A\n# @story [oops\n',readStory,/^Line 2: Check the @story JSON in Code\.$/],
    ['a: A\n%% @story null\n',readStory,/^Line 2: Check the @story JSON in Code\.$/],
    ['# @flowchart null\na: A\n',flowRoles,/^Line 1: Check the @flowchart JSON in Code\.$/],
    ['# @flowchart null\na: A\n',flowLanes,/^Line 1: Check the @flowchart JSON in Code\.$/],
    ['a: A\n# @flowchart {"version":1,\n',flowRoles,/^Line 2: Check the @flowchart JSON in Code\.$/]
  ]
  for(const [text,read,message] of cases)assert.throws(()=>read(text),{name:'Error',message},text)
  const broken='a -> b\n# @azweave {"version":1,"positions":{"a":[1,2]}'
  await assert.rejects(runD2({text:broken}),/^Error: Line 2: Check the @azweave JSON in Code\.$/)
  await assert.rejects(inspectD2(broken,'d2'),/^Error: Line 2: Check the @azweave JSON in Code\.$/)
  // Valid metadata still reads, with or without CRLF.
  assert.deepEqual(pins('a\r\n# @azweave {"version":1,"positions":{"a":[1,2],"b":"x"}}\r\n'),{a:[1,2]})
  assert.deepEqual(pins('a -> b'),{})
  assert.deepEqual(readStory('a\r\n# @story []\r\n'),[])
  assert.deepEqual([...flowRoles('# @flowchart {"version":1,"roles":{"a":"Start"}}\r\na: A {shape: oval}\r\n')],[['a','Start']])
})

test('routing, canvas, position and story metadata keep CRLF line endings',()=>{
  assert.equal(setRouting('# @routing clear\r\na: b\r\n','engine',true),'# @routing engine\r\na: b\r\n')
  assert.equal(setRouting('a: b\r\n','clear'),'# @routing clear\r\na: b\r\n')
  assert.equal(setRouting('# @routing clear\r\na: b\r\n','engine'),'a: b\r\n')
  assert.equal(setRouting('a: b\n','clear'),'# @routing clear\na: b\n')
  const none={sizes:new Map(),locks:new Set()},locked={sizes:new Map([['a',[80,60]]]),locks:new Set(['a'])}
  assert.equal(setCanvasState('a: b\r\n\r\n\r\n',true,none),'a: b\r\n\r\n\r\n')
  const set=setCanvasState('a: b\r\n',true,locked)
  assert.equal(set,'a: b\r\n# @canvas {"sizes":{"a":[80,60]},"locks":["a"]}\r\n')
  assert.deepEqual([...canvasState(set).locks],['a'])
  assert.equal(setCanvasState(set,true,none),'a: b\r\n')
  assert.equal(setCanvasState(set.replaceAll('\r\n','\n'),true,none),'a: b\n')
  assert.equal(pin('a: b\r\n',{a:[1,2]}),'a: b\r\n# @azweave {"version":1,"positions":{"a":[1,2]}}\r\n')
  assert.equal(pin('a: b\n',{a:[1,2]}),'a: b\n# @azweave {"version":1,"positions":{"a":[1,2]}}\n')
  const scene={mode:'only',ids:['a'],title:'t',caption:'c',notes:'n'}
  const story=writeStory('a: b\r\n',true,[scene])
  assert.equal(story,'a: b\r\n# @story '+JSON.stringify([scene])+'\r\n')
  assert.equal(writeStory(story+'c: d\r\n',true,[{...scene,title:'u'}]),'a: b\r\n# @story '+JSON.stringify([{...scene,title:'u'}])+'\r\nc: d\r\n')
})

test('renaming a node in a CRLF file keeps every metadata line ending',async()=>{
  const text='api: API\r\ndb: DB\r\napi -> db\r\n# @ref {"title":"T","url":"https://x.test/","node":"api"}\r\n'+
    '# @azweave {"version":1,"positions":{"api":[1,2],"db":[3,4]}}\r\n'+
    '# @story [{"mode":"only","ids":["api"],"title":"t","caption":"c","notes":"n"}]\r\n# @canvas {"sizes":{},"locks":["api"]}\r\n'
  const renamed=(await runD2({text,move:{ids:['api'],rename:'gw'}})).text
  assert.doesNotMatch(renamed,bareLf)
  assert.deepEqual(pins(renamed),{gw:[1,2],db:[3,4]})
  assert.deepEqual(readStory(renamed)[0].ids,['gw'])
  assert.deepEqual([...canvasState(renamed).locks],['gw'])
  assert.equal(renamed.split('\r\n').sort().join('\n'),text.replace(/\bapi\b/g,'gw').replace('gw: API','gw: API').split('\r\n').sort().join('\n'))
})
