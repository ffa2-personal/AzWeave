import test from 'node:test'
import assert from 'node:assert/strict'
import {route} from '../src/core/routing.mjs'

test('routes around a wall without changing the two specified ports',()=>{
  const box=(id,x,y)=>({id,pos:{x,y},width:80,height:60})
  const a=box('source',0,0),b=box('target',400,0)
  const wall=[box('a',150,-50),box('b',150,10),box('c',150,70),box('d',270,-60)]
  const points=route(a,b,wall,['right','left'])
  assert.deepEqual(points[0],{x:80,y:30})
  assert.deepEqual(points.at(-1),{x:400,y:30})
  assert.ok(points[1].x>80&&points.at(-2).x<400)
  for(let i=1;i<points.length;i++){
    const p=points[i-1],q=points[i]
    assert.ok(p.x===q.x||p.y===q.y)
    for(const {pos:{x,y},width,height} of wall){
      assert.ok(Math.max(p.x,q.x)<x||Math.min(p.x,q.x)>x+width||
        Math.max(p.y,q.y)<y||Math.min(p.y,q.y)>y+height)
    }
  }
})
