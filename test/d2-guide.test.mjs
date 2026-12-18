import test from 'node:test'
import assert from 'node:assert/strict'
import {topics} from '../src/core/d2-guide.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {snippets,starters} from '../src/core/d2-source.mjs'
import {inspect} from '../src/core/inspect.mjs'

test.after(disposeD2)
test('the D2 field guide and all assistant starters render in the bundled engine',async t=>{
  const programs=[...Object.entries(starters),...Object.entries(snippets).map(([k,v])=>[k,v.replaceAll('$id','sample')])]
  for(const {topic,markdown} of topics){
    const examples=[...markdown.matchAll(/```d2\r?\n([\s\S]*?)```/g)]
    assert.ok(examples.length,topic)
    for(const [,text] of examples)programs.push([topic,text])
  }
  for(const [label,text] of programs){
    await t.test(label,async()=>{
      const result=await runD2({text})
      assert.match(result.svg,/<svg /)
      if(label==='Story boards'){
        assert.equal(result.boards.length,4)
        for(const board of result.boards)assert.match(board.svg,/<svg /)
      }else assert.ok(result.shapes.length)
      const checked=await inspect(text)
      assert.deepEqual(checked.warnings,[])
      if(label==='boards')assert.equal(result.boards.length,4)
      if(label==='containers')assert.ok(result.edges.some(e=>e.src==='region.network.worker'&&e.dst==='region.store'))
    })
  }
})
