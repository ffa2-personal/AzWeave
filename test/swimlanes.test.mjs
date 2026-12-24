import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {flowLanes,mortgageFlow,planFlow,blankFlow} from '../src/core/flowchart.mjs'
import {laneBlocker,validateLanes} from '../src/core/swimlanes.mjs'

after(disposeD2)
const lanes=[
  {id:'lane_1',name:'Applicant',steps:['submit']},
  {id:'lane_2',name:'Intake',steps:['complete','request']},
  {id:'lane_3',name:'Underwriting',steps:['review']}
]
const owned=mortgageFlow.replace('}}','},"lanes":'+JSON.stringify(lanes)+'}')+
  '# @ref {"node":"review","url":"https://example.org","title":"Review"}\n'+
  '# @azweave {"version":1,"positions":{"submit":[27,48]}}\n'
async function graph(text){
  const result=await runD2({text})
  return {...result,nodes:new Map(result.shapes.map(n=>[n.id,n]))}
}
async function edit(text,action){
  const current=await graph(text)
  const plan=planFlow(text,current,action)
  const result=await graph(plan.code)
  plan.verify(result)
  assert.deepEqual(current.edges,result.edges)
  assert.deepEqual(current.baseRefs,result.baseRefs)
  return plan.code
}

test('B1: ownership edits leave D2 keys, order, endpoints, references and pins untouched',async()=>{
  const moved=await edit(owned,{op:'laneMove',id:'review',target:'lane_2'})
  assert.equal(moved.slice(moved.indexOf('\n')),owned.slice(owned.indexOf('\n')))
  assert.deepEqual(flowLanes(moved)[1].steps,['complete','request','review'])
  assert.deepEqual(flowLanes(moved)[2].steps,[])
  const renamed=await edit(moved,{op:'laneRename',lane:'lane_2',name:'Intake <A> & "B"'})
  const result=await graph(renamed)
  assert.match(result.svg,/Intake &lt;A&gt; &amp; &#34;B&#34;/)
  assert.equal(result.nodes.size,6)
  assert.equal(result.edges.length,6)
})
test('B2: lane alignment, header clearance and order are identical in both SVG orientations',async()=>{
  const reordered=await edit(owned,{op:'laneOrder',lane:'lane_2',delta:-1})
  for(const direction of ['down','right']){
    const text=reordered.replace('direction: down','direction: '+direction)
    const {svg,nodes}=await graph(text)
    const frames=[...svg.matchAll(/<g data-lane="([^"]*)"[^>]*translate\((\d+) (\d+)\)"><rect width="(\d+)" height="(\d+)"[^>]*><rect width="(\d+)" height="(\d+)"/g)]
    assert.deepEqual(frames.map(m=>m[1]),['lane_2','lane_1','lane_3',''])
    for(const [,id,...bounds] of frames){
      const [x,y,w,h,hw,hh]=bounds.map(Number)
      const down=direction==='down'
      assert.equal(down?y:x,0)
      for(const step of lanes.find(l=>l.id===id)?.steps||['begin','finish']){
        const {pos,width,height}=nodes.get(step)
        assert.ok(pos.x>=x&&pos.y>=y&&pos.x+width<=x+w&&pos.y+height<=y+h)
        assert.ok(down?pos.y>=y+hh:pos.x>=x+hw)
      }
    }
  }
})
test('B3: removal requires a destination and stale dependencies cannot be silently moved',async()=>{
  const current=await graph(owned)
  assert.throws(()=>planFlow(owned,current,{op:'laneRemove',lane:'lane_2'}),/Choose where/)
  const removed=await edit(owned,{op:'laneRemove',lane:'lane_2',target:'lane_3'})
  assert.deepEqual(flowLanes(removed)[1].steps,['review','complete','request'])
  const unassigned=await edit(owned,{op:'laneRemove',lane:'lane_2',target:''})
  assert.deepEqual(flowLanes(unassigned).map(l=>l.id),['lane_1','lane_3'])
  const broken=owned.replace('"node":"review"','"node":"obsolete"')
  const g=await graph(broken)
  assert.throws(()=>planFlow(broken,g,{op:'laneMove',id:'submit',target:'lane_2'}),/Unresolved reference .*obsolete/)
  assert.throws(()=>validateLanes([...lanes,{id:'lane_4',name:'Other',steps:['submit']}]),/only one/)
})
test('Empty lanes remain visible and ordinary groups stay ordinary',async()=>{
  const empty=await edit(blankFlow,{op:'laneAdd',name:'Applicant'})
  assert.match((await graph(empty)).svg,/>Applicant<\/text>/)
  const grouped=await graph('boundary: { a: Submit }\n')
  assert.match(laneBlocker(grouped.nodes,'down'),/flat/)
  assert.doesNotMatch(grouped.svg,/data-lane=/)
})
