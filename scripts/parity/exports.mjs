import {historical,lastClassic} from './rollback.mjs'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {comment,openDiagram,privateNote,seed,speakerNote,withMcp} from './documents.mjs'
import {omissionNotice} from '../../src/core/export-omissions.mjs'

const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
function publicContent(text,kind){
  for(const marker of [privateNote,speakerNote,comment])
    assert.ok(!text.includes(marker),kind+' disclosed '+marker)
}

async function capture(page,selector){
  const [file]=await Promise.all([page.waitForEvent('download'),page.click(selector)])
  return {file:file.suggestedFilename(),bytes:readFileSync(await file.path())}
}

// PNGs are drawn in tiles since the archived build, which can round an edge
// differently. The pictures must have the same size and no visible difference.
async function samePictures(browser,modern,classic){
  const page=await browser.newPage()
  try{
    for(const key of ['png','Briefing Png']){
      const {a,b,different,total}=await page.evaluate(async files=>{
        const [a,b]=await Promise.all(files.map(async data=>{
          const image=new Image()
          image.src='data:image/png;base64,'+data
          await image.decode()
          const c=document.createElement('canvas')
          c.width=image.naturalWidth
          c.height=image.naturalHeight
          const ctx=c.getContext('2d',{willReadFrequently:true})
          ctx.drawImage(image,0,0)
          return {size:[c.width,c.height],data:ctx.getImageData(0,0,c.width,c.height).data}
        }))
        let different=0
        for(let i=0;i<a.data.length;i++)if(Math.abs(a.data[i]-b.data[i])>32)different++
        return {a:a.size,b:b.size,different,total:a.data.length}
      },[modern[key].content,classic[key].content])
      assert.deepEqual(a,b,key+' size')
      assert.ok(different<total/2000,`${key}: ${different} of ${total} values differ visibly`)
      console.log('PASS',key,'picture matches,',different,'of',total,'values differ visibly')
      modern[key].content=classic[key].content
    }
  }finally{await page.close()}
}

async function presentation(page,html,doc){
  // Inspect the contents of every embedded image, not just the outer HTML.
  const slides=await page.evaluate(text=>{
    const deck=new DOMParser().parseFromString(text,'text/html')
    return [...deck.querySelectorAll('section')].map(section=>{
      const src=section.querySelector('img').getAttribute('src')
      const xml=decodeURIComponent(src.slice(src.indexOf(',')+1))
      const svg=new DOMParser().parseFromString(xml,'image/svg+xml')
      return {
        title:section.querySelector('h2').textContent,caption:section.querySelector('p').textContent,
        labels:[...svg.querySelectorAll('text')].map(el=>el.textContent).join(' '),
        links:[...svg.querySelectorAll('path.explanatory')].map(p=>p.style.opacity||'1'),
        flows:svg.querySelectorAll('path.connection').length,xml
      }
    })
  },html)
  assert.equal(slides.length,doc.scenes.length)
  for(const [i,slide] of slides.entries()){
    const scene=doc.scenes[i]
    assert.equal(slide.title,scene.title)
    if(!scene.openQuestions)assert.equal(slide.caption,scene.caption)
    publicContent(slide.xml,slide.title)
    assert.ok(slide.labels.includes('Orders API'),slide.title)
    assert.deepEqual(slide.links,scene.mode==='only'?[]:[scene.mode==='focus'?'0.13':'1'],slide.title)
    if(scene.view||scene.mode==='only')assert.ok(!slide.labels.includes('Orders DB'),slide.title)
    if(scene.mode==='only')assert.ok(!slide.labels.includes('Public scope'),slide.title)
    if(scene.view){
      assert.ok(slide.labels.includes('Public scope')&&!slide.labels.includes('##'),slide.title)
      assert.ok(slide.xml.includes('md-native'),slide.title)
    }
    delete slide.xml // camera bounds can differ between the two workspace layouts
  }
  return slides
}

async function offlineViewer(browser,base,bytes){
  const path=join(base,'viewer.html')
  writeFileSync(path,bytes)
  const page=await browser.newPage({offline:true})
  try{
    await page.goto(pathToFileURL(path).href)
    const links=page.locator('#exploreCanvas path.explanatory')
    const ready=()=>page.locator('#saveViewSvg:enabled').waitFor()
    await ready()
    assert.equal(await links.count(),1)
    // Logical hides standalone notes until the reader explicitly includes one.
    await page.selectOption('#perspective','logical')
    await ready()
    assert.equal(await links.count(),0)
    await page.fill('#findComponent','brief')
    await page.press('#findComponent','Enter')
    await ready()
    assert.equal(await links.count(),1)
    assert.equal(await page.locator('#exploreCanvas .md-native .md-text').first().textContent(),'Public scope')
    assert.equal(await page.locator('#exploreCanvas .md-native').count(),1)
  }finally{await page.close()}
}

async function downloads(browser,origin,doc,studio,base){
  const page=await openDiagram(browser,origin,doc.name)
  const results={},errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  const formats=['svg','png','story','html','mmd','md','portable','d2']
  if(doc.format==='azweave')formats.push('azweave','json')
  try{
    for(const format of formats){
      await page.click('#export')
      // A D2 file has no records, so its dialog says nothing about them.
      if(studio)assert.equal(await page.locator('#studioDialog [data-export-notice]').count(),doc.format==='azweave'?1:0)
      if(format==='html')page.once('dialog',d=>d.accept())
      let selector='#studioDialog [data-format='+format+']'
      if(format==='md'){
        await page.click(selector)
        selector='#studioDialog button.primary:has-text("Download Markdown")'
      }
      const {file,bytes}=await capture(page,selector)
      assert.ok(bytes.length>20,file)
      assert.ok(!bytes.includes(privateNote),file)
      const text=bytes.toString()
      if(format===doc.format)assert.equal(text,doc.text,'Native source must be exact')
      if(['svg','story','md','html','mmd','json'].includes(format))publicContent(text,file)
      if(format==='svg'){
        assert.ok(text.includes('Orders DB')&&text.includes('Public scope')&&text.includes('class="explanatory"'))
      }
      if(format==='html'){
        if(studio)await offlineViewer(browser,base,bytes)
        const data=await page.evaluate(html=>{
          const graph=new DOMParser().parseFromString(html,'text/html').querySelector('#viewerGraph')
          const {shapes,edges,explanations}=JSON.parse(graph.textContent)
          return {nodes:shapes.map(s=>s.id).sort(),edges:edges.map(e=>[e.id,e.src,e.dst]).sort(),explanations}
        },text)
        assert.deepEqual(data,{...doc.topology,explanations:[{from:'brief',to:doc.api}]})
      }
      if(format==='png')assert.equal(bytes.toString('ascii',1,4),'PNG')
      if(format==='json')assert.equal(JSON.parse(text).connections.length,doc.topology.edges.length)
      // The offline app embeds the stylesheet of its own build. Compare all
      // public graph data and rendered SVG, excluding the application shell.
      const content=format==='md'?text:format==='story'?await presentation(page,text,doc):
        format==='html'?JSON.parse(text.match(/id="viewerGraph">([^<]+)<\/script>/)[1]):format==='png'?bytes.toString('base64'):digest(bytes)
      results[format]={file,content}
    }
    await page.click(studio?'#modebar .front .outline':'#workspaces [data-page=explore]')
    await page.selectOption('#perspective','view-1')
    await page.locator('#saveViewSvg:enabled').waitFor()
    for(const format of ['Svg','Png']){
      const {file,bytes}=await capture(page,'#saveView'+format)
      if(format==='Svg'){
        const svg=bytes.toString()
        publicContent(svg,file)
        assert.ok(svg.includes('Orders API')&&svg.includes('Public scope')&&svg.includes('class="explanatory"'))
        assert.ok(!svg.includes('Orders DB'))
        assert.ok(svg.includes('md-native')&&!svg.includes('## Public scope'))
        assert.equal(await page.locator('#exploreList [data-component="brief"]').innerText(),'Public scope')
      }else assert.equal(bytes.toString('ascii',1,4),'PNG')
      results['Briefing '+format]={file,content:format==='Png'?bytes.toString('base64'):digest(bytes)}
    }
    assert.deepEqual(errors,[])
    return results
  }finally{await page.close()}
}

// G9: a Mermaid or compiled D2 export carries the picture and none of the
// records. Studio must say so in the export dialog with the counts MCP
// returns, and both must hand over the same text.
async function omissions(browser,origin,call){
  const name='Fabrikam Field Service.azweave'
  const text=readFileSync(new URL('../../test/fixtures/evaluation/roundtrip/'+name,import.meta.url),'utf8')
  await call('create_diagram',{name,text})
  const chart=await call('export_mermaid',{name}),drawing=await call('compile_azweave',{text})
  assert.deepEqual(chart.omitted,{decisions:5,questions:3,assumptions:2,requirementLinks:'unknown'})
  assert.deepEqual(drawing.omitted,chart.omitted)
  const page=await openDiagram(browser,origin,name)
  try{
    await page.click('#export')
    const notice=await page.locator('#studioDialog [data-export-notice]').innerText()
    assert.equal(notice,'Mermaid and compiled D2 carry the picture only. '+omissionNotice(chart.omitted)+' '+drawing.notice)
    assert.match(notice,/5 decisions, 3 questions and 2 assumptions are not included\./)
    const mmd=await capture(page,'#studioDialog [data-format=mmd]')
    assert.equal(mmd.bytes.toString(),chart.text)
    await page.click('#export')
    const d2=await capture(page,'#studioDialog [data-format=d2]')
    assert.equal(d2.bytes.toString(),drawing.d2)
    // The notice is true: the private comment and presenter note do travel.
    assert.match(drawing.d2,/PRIVATE-COMMENT[\s\S]*PRIVATE-PRESENTER-NOTE/)
    console.log('PASS Studio and MCP agree on the records a Mermaid or compiled D2 export leaves out')
  }finally{await page.close()}
}

export default async function exports({browser,origin,dir,env,base}){
  await withMcp(env,async call=>{
    for(const format of ['d2','azweave']){
      const doc=await seed(call,dir,format)
      let classic
      // Downloads are compared byte for byte, so both interfaces draw with today's packages.
      await historical(base,dir,lastClassic,async previous=>{
        classic=await downloads(browser,previous,doc,false,base)
      },{today:true})
      const modern=await downloads(browser,origin,doc,true,base)
      // The summary now lists the notes on the drawing. Require that exact
      // section once and compare the rest of the original summary unchanged.
      const notes='## Notes on the drawing\n\n### Public scope\n\n'
      assert.equal(modern.md.content.split(notes).length,2)
      assert.ok(!classic.md.content.includes('## Notes on the drawing'))
      const at=modern.md.content.indexOf(notes)
      classic.md.content=classic.md.content.slice(0,at)+notes+classic.md.content.slice(at)
      // Phase 11C qualifies workload targets. Require that exact wording and
      // compare every other character of the original summary unchanged.
      if(format==='azweave'){
        const header='| Requirement | Target | Meaning |'
        assert.ok(classic.md.content.includes(header))
        // AW-55 asks these two in words that fit a design that is not built yet.
        for(const [before,after] of [
          ['When was recovery tested against these targets?','How does each data store meet these targets, and who will test a restore?'],
          ['Which availability target justifies zone redundancy and redundant dependencies?','How much of the time must the web application be available, and what does an outage cost?'],
        ]){
          assert.equal(classic.md.content.split(before).length,2)
          classic.md.content=classic.md.content.replace(before,after)
        }
        const expected=classic.md.content.replace(header,
          'Provisional design targets. Confirm scope, load and test conditions with the customer unless already covered by an approved baseline.\n\n'+
          '| Requirement | Provisional target | Meaning |')
        assert.equal(modern.md.content,expected)
        const summary=await call('design_summary',{name:doc.name,date:expected.match(/^Prepared (\d{4}-\d{2}-\d{2})$/m)?.[1]})
        assert.equal(summary.markdown,expected)
        console.log('PASS exact Phase 11C target wording in Studio and MCP, all other summary text unchanged')
        classic.md.content=expected
      }
      await samePictures(browser,modern,classic)
      assert.deepEqual(modern,classic)
      assert.equal(readFileSync(join(dir,doc.name),'utf8'),doc.text)
      const result=await call('render_diagram',{name:doc.name,view:'view-1'})
      assert.ok(result.visible.includes('brief')&&result.visible.includes(doc.api)&&!result.visible.includes(doc.hidden))
      console.log('PASS',Object.keys(classic).length,'downloads checked against archived Classic for',doc.name)
    }
    await omissions(browser,origin,call)
  })
}
