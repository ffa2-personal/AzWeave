import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {drawingGeometry} from '../src/core/layout-check.mjs'

after(disposeD2)

// Every module a server.mjs action loads from the shared engine.
const modules=()=>[...readFileSync(new URL('../server.mjs',import.meta.url),'utf8')
  .matchAll(/import\('(\.\/src\/(?:core|intelligence)\/[^'?]+)/g)].map(match=>match[1])

test('engine modules use no Node APIs',async()=>{
  const names=[...new Set(modules())]
  assert.ok(names.length>10)
  const {errors,metafile}=await build({
    stdin:{contents:names.map(name=>`import '${name}'`).join('\n'),resolveDir:process.cwd()},
    bundle:true,platform:'browser',format:'esm',write:false,metafile:true,logLevel:'silent'
  })
  assert.deepEqual(errors,[])
  const own=Object.keys(metafile.inputs).filter(path=>/^(src|knowledge)\/.*\.m?js$/.test(path))
  assert.ok(own.length>20)
  const unsafe=own.filter(path=>/\bBuffer\.|\bprocess\.|from ['"]node:/.test(readFileSync(path,'utf8')))
  assert.deepEqual(unsafe,[])
})

test('geometry finds shapes whose IDs are not ASCII',async()=>{
  const result=await runD2({text:'# @layout elk\n"Zürich 東京" -> "Łódź"'})
  const {nodes,skipped}=drawingGeometry(result)
  assert.deepEqual(skipped,[])
  assert.deepEqual(nodes.map(node=>node.id).sort(),result.shapes.map(shape=>shape.id).sort())
})
