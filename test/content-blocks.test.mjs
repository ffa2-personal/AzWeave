import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {blockInventory,remapExplanations,planBlock} from '../src/core/content-blocks.mjs'
import {previewVisual,renderVisual} from '../src/core/visual-edits.mjs'
import {writeViews} from '../src/core/named-views.mjs'
import {exportMermaid} from '../src/core/interchange.mjs'
import {visualEdit} from '../src/server/visual-schema.mjs'

after(disposeD2)
const marker='# @explain {"version":1,"links":[["brief","team.a"]]}'
const source='team: {a: Orders; b: Inventory}\nbrief: |md\n  ## Agenda\n|\nbrief -> team.a: Existing arrow\n'
const explain={kind:'explanation',action:{op:'add',from:'brief',to:'team.a'}}
const blocks=[{id:'brief',type:'text',language:'markdown',label:'## Agenda'}]
const get=text=>blockInventory(text,blocks,{services:[]})
test('literal comments, damaged records and unsupported versions stay intact',()=>{
  const literal='brief: |md\n'+marker+'\n|\n'
  assert.deepEqual(get(literal).explanations,[])
  assert.equal(remapExplanations(literal,()=> 'other'),literal)
  for(const token of [marker+'\n'+marker,'# @explain null',marker.replace('1','2'),marker.replace('brief','bad/id')]){
    const code=source+token
    assert.match(get(code).notice,/Preserved/)
    assert.equal(remapExplanations(code,()=> 'other'),code)
    assert.throws(()=>planBlock(code,{shapes:blocks},explain),/Preserved/)
  }
  assert.equal(get(marker).explanations[0].broken,true)
  assert.equal(blockInventory(marker,blocks,{services:[{id:'brief'}]}).blocks.length,0)
  assert.equal(remapExplanations(marker+'\r\n',id=>id==='team.a'?'orders':id),marker.replace('team.a','orders')+'\r\n')
})
test('invalid edits fail before changing source',()=>{
  for(const action of [{op:'resize',id:'brief',width:12},{op:'create',format:'code',id:'code',content:'x',position:[0,'0']}])
    assert.equal(visualEdit.safeParse({kind:'content',action}).success,false)
  assert.throws(()=>planBlock(source,{shapes:blocks},explain),/different existing/)
})
for(const format of ['d2','azweave']){
  const text=(format==='azweave'?'# azweave: 0.1\n':'')+'# @layout elk\n'+source
  test(format+' links follow renames and moves, preserve arrows and survive local render',async()=>{
    const next=await previewVisual({text,format},explain)
    assert.equal(next.text,text+marker+'\n')
    const result=await renderVisual(next,{})
    assert.match(result.svg,/class="explanatory"/)
    assert.equal(result.edges.length,1)
    assert.equal(result.edges[0].label,'Existing arrow')
    const rename=await runD2({sourceFormat:format,text:next.text,move:{ids:['team'],rename:'shop'}})
    const move=await runD2({sourceFormat:format,text:rename.text,move:{ids:['brief'],target:'shop'}})
    const after=await renderVisual({text:move.text,format},{})
    assert.deepEqual(after.content.explanations,[{from:'shop.brief',to:'shop.a',broken:false}])
    assert.equal(after.edges.length,1)
    assert.equal(after.edges[0].src,'shop.brief')
    assert.equal(after.edges[0].dst,'shop.a')
  })
  test(format+' projections keep explanations only between visible endpoints',async()=>{
    const view={id:'view-1',name:'Agenda',preset:'full',include:[],exclude:[],collapsed:[]}
    const project=options=>renderVisual({format,text:writeViews(text+marker+'\n',[{...view,...options}])},{view:view.id})
    const full=await project({})
    assert.match(full.svg,/class="explanatory"/)
    assert.equal(full.edges.length,1)
    assert.equal(full.edges[0].label,'Existing arrow')
    for(const options of [{exclude:['brief']},{exclude:['team.a']},{collapsed:['team']}]){
      const filtered=await project(options)
      assert.doesNotMatch(filtered.svg,/class="explanatory"/)
      assert.equal(filtered.edges.length,options.collapsed?1:0)
    }
  })
  test(format+' inherited boards keep explanations separate from arrows and independent layers',async()=>{
    const code=text+marker+'\nscenarios: {later: {task: Delivery}}\nsteps: {first: {task: Delivery}}\nlayers: {copy: {brief: Other; team.a: Other}}\n'
    const {boards}=await runD2({text:code,sourceFormat:format,boardDetails:'inventory'})
    assert.equal(boards.length,3)
    for(const board of boards){
      const inherited=board.kind!=='layer'
      assert.equal(board.svg.includes('class="explanatory"'),inherited,board.key)
      assert.equal(board.edges.length,inherited?1:0)
    }
  })
  test(format+' repeated width edits and removal protect comments, references and pins',async()=>{
    const pinned=text.replaceAll('\n','\r\n')+'# @azweave {"version":1,"positions":{"brief":[13,27]},"extra":true}\r\n'
    const block={kind:'content',action:{op:'create',format:'text',id:'user_note',content:'Summary',position:[14,28]}}
    const draft=await previewVisual({text:pinned,format},block)
    const width=value=>({kind:'content',action:{op:'resize',id:'user_note',width:value}})
    const resized=await previewVisual(await previewVisual(draft,width(310)),width(350))
    assert.equal(resized.text.match(/user_note\.width:/g).length,1)
    assert.match(resized.text,/user_note\.width: 350\r\n/)
    const remove={kind:'content',action:{op:'remove',id:'user_note'}}
    const linked=await previewVisual(resized,{kind:'explanation',action:{op:'add',from:'user_note',to:'team.a'}})
    await assert.rejects(previewVisual(linked,remove),/links or arrows/)
    await assert.rejects(previewVisual({...resized,text:resized.text+'# Keep user_note\r\n'},remove),/referenced/)
    const removed=await previewVisual(resized,remove)
    assert.equal(removed.text,pinned)
    await assert.rejects(previewVisual(removed,{kind:'content',action:{op:'remove',id:'brief'}}),/links or arrows/)
  })
  test(format+' code, notes and text preserve content, pinned position and source version',async()=>{
    let next={text,format}
    for(const [id,kind,content,language] of [['query','code',"SELECT 'a||b' AS name",'sql'],['sticky_note','note','Review'],['heading','text','Price $100']]){
      next=await previewVisual(next,{kind:'content',action:{op:'create',id,format:kind,content,language,position:[50,45]}})
      assert.ok(next.text.startsWith(text))
      assert.ok(next.shapeIds.includes(id))
      assert.equal(next.edgeIds.length,1)
    }
    const r=await renderVisual(next,{})
    assert.deepEqual(r.content.blocks.map(b=>b.format).sort(),['code','markdown','note','text'])
    assert.equal(r.shapes.find(b=>b.id==='query').pos.x,50)
  })
}

test('Mermaid reports omitted explanations without inventing runtime edges',async()=>{
  const converted=await exportMermaid(source+marker+'\n')
  assert.ok(converted.warnings.some(w=>w.includes('explanatory links')))
  assert.equal(converted.text.match(/-->/g)?.length,1)
  assert.doesNotMatch(converted.text,/@explain/)
})
