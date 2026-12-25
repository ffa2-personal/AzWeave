import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {portableSvg} from '../src/core/layout-check.mjs'
import {blankIcon} from '../src/core/blank-icon.mjs'
import {d2Icon} from '../src/core/azure.js'
import {renderPng} from '../src/server/png.mjs'

after(()=>disposeD2())
const draw=async(text,scale)=>portableSvg((await runD2({text:'# @layout elk\n'+text,baseOnly:true})).svg,scale)

test('PNG text uses the fonts in the drawing',async()=>{
  for(const text of ['a: Orders API','a: |sql\n  SELECT 1 -- all of them\n|','a: |md\n  # Title\n  *slanted* and **strong**\n|']){
    const image=await draw(text),{png,width,height,warnings}=await renderPng(image)
    assert.equal(png.toString('latin1',1,4),'PNG')
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[width,height])
    assert.equal(width,image.width)
    assert.ok(Math.abs(height-image.height)<=1)
    assert.deepEqual(warnings,[])
    // Every embedded face is found: taking any one away changes the picture.
    // D2 also draws code for dark themes and hides it. That copy comes last.
    const shown=image.svg.split('class="dark-code"')[0]
    const faces=[...image.svg.matchAll(/\.(text[\w-]*)\{font-family:(d2-[\w-]+)\}/g)].filter(([,name])=>new RegExp(`class="[^"]*\\b${name}[ "]`).test(shown))
    assert.ok(faces.length)
    const blank=await renderPng({...image,svg:image.svg.replace(/<text\b[\s\S]*?<\/text>/g,'')})
    assert.notDeepEqual(png,blank.png,text)
    for(const [,,family] of faces){
      const face=new RegExp(`@font-face\\s*\\{\\s*font-family:\\s*${family};[^}]*\\}`)
      assert.match(image.svg,face)
      const lost=await renderPng({...image,svg:image.svg.replace(face,'')})
      assert.notDeepEqual(png,lost.png,family)
    }
  }
})
test('PNG code blocks use the size a browser gives them',async()=>{
  const image=await draw('a: |sql\n  SELECT 1\n|'),sized=image.svg.replaceAll('<text class="text-mono"','<text style="font-size:16px" class="text-mono"')
  assert.notEqual(sized,image.svg)
  assert.deepEqual((await renderPng(image)).png,(await renderPng({...image,svg:sized})).png)
})
test('a drawing the renderer rejects gives a clear error and the next one works',async()=>{
  await assert.rejects(renderPng({svg:'<svg',width:10}),/could not be drawn.*svg/)
  assert.ok((await renderPng(await draw('a: Fine'))).png.length)
})
test('PNG names labels with characters the fonts lack',async()=>{
  assert.deepEqual((await renderPng(await draw('a: "Café Zürich → Ångström – 25 €"'))).warnings,[])
  const {warnings}=await renderPng(await draw('a: 東京 & <Osaka>\nb: Plain\na -> b'))
  assert.equal(warnings.length,1)
  assert.match(warnings[0],/"東京 & <Osaka>"\. .*svg/)
  assert.doesNotMatch(warnings[0],/Plain/)
})
test('PNG keeps the 1600 pixel limit and concurrent renders work',async()=>{
  const image=await draw('a -> b -> c -> d',4)
  const all=await Promise.all([1,2,3].map(()=>renderPng(image)))
  for(const {width,height} of all)assert.ok(Math.max(width,height)===1600)
})
test('blank icons are reported',async()=>{
  const {svg}=await runD2({text:'a: A {icon: "azure:sql-database"}\nb: B {icon: "azure:sql-database"}'})
  assert.deepEqual(portableSvg(svg).warnings,[])
  const icon=d2Icon('azure:sql-database'),src=icon.src
  try{
    icon.src=blankIcon
    const {warnings}=portableSvg(svg)
    assert.equal(warnings.length,1)
    assert.match(warnings[0],/blank.*azure:sql-database\..*[Rr]estart/)
  }finally{icon.src=src}
})
