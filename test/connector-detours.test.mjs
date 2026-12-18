import test from 'node:test'
import assert from 'node:assert/strict'
import {collisions,improveRoutes,insertDetour,pathPoints} from '../src/core/collisions.mjs'

const bounds={x:0,y:0,width:400,height:300}
function path(id,d){
  const lineOffsets=new Map(),points=pathPoints(d,lineOffsets)
  return {id,src:`${id}-from`,dst:`${id}-to`,lineOffsets,parts:points.slice(1).map((p,i)=>[points[i],p])}
}

test('a straight span between rounded corners detours without redrawing either curve',()=>{
  const d='M10 80 C10 100 25 100 40 100 L320 100 S350 100 350 120'
  const original=path('a',d),other=path('b','M180 70 L180 130')
  const edits=new Map()
  assert.deepEqual(collisions([original,other],[],[]),[{kind:'Crossing',ids:['a','b']}])
  const result=improveRoutes([original,other],[],[],bounds,edits)
  assert.deepEqual([...edits.keys()],['a'])
  const updated=insertDetour(d,edits.get('a'))
  assert.ok(updated.startsWith('M10 80 C10 100 25 100 40 100 '))
  assert.ok(updated.endsWith('L320 100 S350 100 350 120'))
  const routed=path('a',updated)
  assert.deepEqual(routed.parts,result.get('a'))
  assert.deepEqual(collisions([routed,other],[],[]),[])
})

test('a curve chord is never editable and an obstructed line stays visible',()=>{
  const curve=path('a','M10 100 C80 100 160 100 300 100')
  const label={id:'caption',x:140,y:90,width:20,height:20}
  const edits=new Map()
  assert.equal(improveRoutes([curve],[label],[],bounds,edits).size,0)
  const line=path('b','M10 100 L300 100')
  const wall={id:'wall',x:120,y:0,width:100,height:300}
  assert.equal(improveRoutes([line],[label],[wall],bounds,edits).size,0)
  assert.equal(edits.size,0)
  assert.deepEqual(collisions([line],[label],[wall]).map(i=>i.kind),['Line near label','Line through node'])
})
