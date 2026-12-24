import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {blankAzWeave} from '../src/core/azweave.mjs'
import {readViews,writeViews,namedProjection,resolveNamed} from '../src/core/named-views.mjs'
import {planBoard,removeBoard,verifyBoard} from '../src/core/visual-boards.mjs'
import {writeStory,readStory} from '../src/core/story-source.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'

after(disposeD2)
const view={id:'view-1',name:'Production',preset:'selection',include:['team.a','db'],exclude:[],collapsed:[]}
const scene={title:'Future',mode:'all',caption:'',notes:'',ids:[]}
const graph=({shapes,edges,model})=>({nodes:new Map(shapes.map(s=>[s.id,s])),edges,model})
const diagram='team: {a: Orders; b: Private}\ndb: Storage\nteam.a -> db: Read\nteam.b -> db: Secret\n'
test('named views preserve unrelated text and reject duplicate keys and ambiguous markers',()=>{
  const text=writeViews(diagram,[view])
  assert.equal(writeViews(text,[view]),text)
  assert.deepEqual(readViews(text.replaceAll('\n','\r\n')),[view])
  assert.throws(()=>writeViews(text,[view,view]),/IDs/)
  assert.throws(()=>readViews(text+text),/one @views/)
  assert.throws(()=>readViews('# @views null'),/IDs/)
  const code='note: |md\n# @views Text in Markdown\n|\n'
  assert.deepEqual(readViews(code),[])
})
for(const sourceFormat of ['azweave','d2']){
  const text=(sourceFormat==='azweave'?blankAzWeave:'')+diagram
  const render=(text,options={})=>runD2({text,sourceFormat,boardDetails:true,...options})
  test(sourceFormat+' selection, preset rules, folding, missing components and key rename',async()=>{
    const code=writeViews(text,[view]),base=graph(await render(code))
    assert.deepEqual([...resolveNamed(base,view).included],['team','team.a','db'])
    const dynamic={...view,preset:'full',include:[],exclude:['team.b']}
    assert.doesNotMatch(namedProjection(base,dynamic),/Secret|Private/)
    assert.match(namedProjection(base,{...view,collapsed:['team']}),/1 component/)
    const moved=await render(code,{move:{ids:['team.a'],rename:'orders'}})
    assert.deepEqual(readViews(moved.text)[0].include,['team.orders','db'])
    const stale=writeViews(text,[{...view,include:['gone']}])
    assert.match(resolveNamed(base,readViews(stale)[0]).notice,/gone/)
    assert.ok((await inspect(stale,{format:sourceFormat})).warnings.some(w=>w.code==='missing_view_node'))
  })
  test(sourceFormat+' scenarios stay independent, steps inherit in order and layers start empty',async()=>{
    const base=graph(await render(text))
    let code=text
    const add=async(kind,name,label,props={})=>{
      const plan=planBoard(code,{kind,name,label,...props})
      const board=verifyBoard(base,await render(plan.code),plan)
      code=plan.code
      return board.nodes.map(n=>n.label)
    }
    await add('scenarios','Blue','Worker',{from:'db',service:'azure.functions'})
    assert.ok(!(await add('scenarios','Green','Cache')).includes('Worker'))
    const updated=await add('scenarios','Blue','New name',{existing:true,target:'db'})
    assert.ok(updated.includes('New name')&&updated.includes('Worker'))
    assert.throws(()=>planBoard(code,{kind:'scenarios',name:'Blue',label:'Duplicate'}),/different/)
    assert.deepEqual(await add('layers','Independent','Queue'),['Queue'])
    await add('steps','Collect','Reader')
    const last=await add('steps','Publish','Dashboard')
    assert.ok(last.includes('Reader')&&!last.includes('Cache'))
    const board='["steps","Publish"]',linked=writeStory(code,true,[{...scene,board}])
    assert.throws(()=>removeBoard(linked,board),/story/)
    assert.throws(()=>removeBoard(linked,'["steps","Collect"]'),/Later steps/)
    const next=removeBoard(linked,board,true)
    assert.deepEqual(readStory(next),[scene])
    assert.ok(!(await render(next)).boards.some(b=>b.key===board))
  })
}
