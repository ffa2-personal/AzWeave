import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {blankAzWeave} from '../src/core/azweave.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {connectionPairs,pairKey} from '../src/core/traceability.mjs'
import {planEntity,readDesign,addRelationship,removeRelationship,verifyDesign,relations} from '../src/core/designers.mjs'

after(disposeD2)

const tables=`users: Users {
  shape: sql-table
  # keep key history
  id: int {constraint: primary-key}
  code: int {constraint: unique}
}
orders: Orders {shape: sql-table; customer: int; manager: int}
orders.customer -> users.id: Lookup # retained
orders.manager -> users.code: Lookup
start -> finish
`
const classes='Order: {shape: class; +id: int; -submit(): void}\nRecord: {shape: class; "#id": int}\n'
for(const sourceFormat of ['azweave','d2']){
  const header=sourceFormat==='azweave'?blankAzWeave:''
  const check=text=>runD2({text,sourceFormat,check:true,includeMembers:true,previewLayout:'elk'})
  test(sourceFormat+' keeps parallel column links distinct through rename and removal',async()=>{
    const text=header+tables
    const before=await check(text)
    assert.deepEqual(before.edges.slice(0,2).map(e=>[e.srcMember,e.dstMember]),[['customer','id'],['manager','code']])
    if(before.model){
      assert.deepEqual(before.warnings,[])
      const pairs=connectionPairs(before.edges,before.model.connections)
      const pair=pairs.get(pairKey('orders.manager','users.code'))
      assert.equal(pair.matched,true)
      assert.equal(pair.members[0].id,'(orders -> users)[1]')
      assert.equal(pair.found[0].index,1)
      const reverse=await check(text.replace('customer ->','customer <-'))
      assert.deepEqual(reverse.warnings,[])
    }
    const original=readDesign(text,false).entities[0]
    const draft={...original,members:[{...original.members[0],name:'user_id'},original.members[1]]}
    const plan=planEntity(text,false,original,draft)
    assert.deepEqual(plan.affected,['Update orders.customer -> users.id'])
    assert.match(plan.text,/# keep key history/)
    assert.match(plan.text,/orders.customer -> users.user_id: Lookup # retained/)
    assert.match(plan.text,/orders.manager -> users.code: Lookup/)
    verifyDesign(before,await check(plan.text),{draft,plan,uml:false})
    const reduced={...original,members:original.members.slice(1)}
    const removal=planEntity(text,false,original,reduced)
    assert.deepEqual(removal.affected,['Remove orders.customer -> users.id'])
    assert.match(removal.text,/orders.manager -> users.code: Lookup/)
    assert.match(removal.text,/# retained/)
    verifyDesign(before,await check(removal.text),{draft:reduced,plan:removal,uml:false})
  })
  test(sourceFormat+' validates class members, independent method identity and relationships',async()=>{
    const text=header+classes
    const before=await check(text)
    const original=readDesign(text,true).entities[0]
    const members=[...original.members,{...original.members[1],field:null,name:'submit(amount: int)',visibility:'#'}]
    const draft={...original,members}
    const plan=planEntity(text,true,original,draft)
    verifyDesign(before,await check(plan.text),{draft,plan,uml:true})
    assert.throws(()=>planEntity(text,true,original,{...draft,members:[...members,members[0]]}),/Duplicate/)
    for(const kind of Object.keys(relations).filter(k=>k!=='References')){
      const next=addRelationship(text,true,'Order','Record',kind,'relation')
      const linked=await check(next)
      verifyDesign(before,linked,{added:['Order','Record']})
      assert.equal(linked.edges[0].label,'relation')
      const removed=removeRelationship(next,readDesign(next,true).links[0])
      verifyDesign(linked,await check(removed),{deleted:['Order','Record']})
    }
  })
}
test('ambiguous class member references and unresolved relationships cannot be rewritten',()=>{
  const text=classes+'Order.+id -> Record\n'
  const original=readDesign(text,true).entities[0]
  assert.throws(()=>planEntity(text,true,original,{...original,members:original.members.slice(1)}),/references/)
  assert.throws(()=>verifyDesign({},{warnings:[{code:'unmatched-connection'}]},{}),/ambiguous/)
  assert.throws(()=>addRelationship(tables,false,'orders.customer','users.unknown','References',''),/endpoints/)
})
