import http from 'node:http'
import fs from 'node:fs'
import {join, extname} from 'node:path'
import {spawn} from 'node:child_process'
import {api,dir,fail} from './src/server/store.mjs'
import {writer} from './src/server/history.mjs'
import {readDrawing,dropDrawing} from './src/server/drawing.mjs'
import {latestAzWeaveVersion} from './src/core/azweave.mjs'
import {setupInfo,install,testLocal} from './src/server/assistant-setup.mjs'

const root = import.meta.dirname
const port = Number(process.env.AZWEAVE_PORT||3789)
const host = `127.0.0.1:${port}`
const url = `http://${host}`
const opener=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open'
const open = target => spawn(opener,[target],{stdio:'ignore',detached:true}).on('error',e=>console.error(e.message)).unref()
// Finished TALA layouts are kept beside the diagrams. AZWEAVE_TALA_SECONDS
// bounds one background layout (default 180).
const tala={cache:join(dir,'.azweave-cache'),budget:(Number(process.env.AZWEAVE_TALA_SECONDS)||180)*1000,
  kept:{read:readDrawing,drop:dropDrawing}}
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png'}
// Every save made here is recorded in the save log as coming from Studio.
const server = http.createServer((req,res)=>writer.run({action:'studio'},async()=>{
  try {
    if(req.headers.host!==host || (req.headers.origin && req.headers.origin!==url)) fail('Forbidden',403)
    res.setHeader('Content-Security-Policy',`default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'`)
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('X-AzWeave-Version',latestAzWeaveVersion)
    if(req.method==='POST' && req.url.startsWith('/api/') && req.headers['content-type']==='application/json'){
      let body=''
      req.setEncoding('utf8')
      for await(const chunk of req) {
        body+=chunk
        if(body.length>8000000) fail('File too large.',413)
      }
      const action=req.url.slice(5)
      let result={}
      if(action==='folder')open(dir)
      else if(action==='studioPreview'){
        const {text,format,edit}=JSON.parse(body)
        const {visualEdit}=await import('./src/core/visual-schema.mjs')
        const {previewVisual}=await import('./src/core/visual-edits.mjs')
        if(!['d2','azweave'].includes(format)||typeof text!=='string')fail('Invalid diagram',400)
        result=await previewVisual({text,format},visualEdit.parse(edit))
      }
      else if(action==='proposal')result=await (await import('./src/core/design-proposal.mjs')).designProposal(JSON.parse(body))
      else if(action==='workshopSummary'){
        const {text}=JSON.parse(body)
        const {markdown}=await (await import('./src/core/summary.mjs')).designSummary(text,{format:'azweave',workshop:true})
        result={markdown}
      }
      else if(action==='d2')result=await (await import('./src/server/preview.mjs')).preview(JSON.parse(body),tala)
      // A slow optional comparison must not occupy the editor's compiler queue.
      else if(action==='compareLayout')result=await (await import('./src/core/d2-engine.mjs?comparison')).runD2(JSON.parse(body))
      else if(action==='convertMermaid')result=await (await import('./src/core/interchange.mjs')).convertMermaid(JSON.parse(body).text)
      else if(action==='exportMermaid')result=await (await import('./src/core/interchange.mjs')).exportMermaid(JSON.parse(body).text)
      else if(action==='setup')result=setupInfo(dir)
      else if(action==='review'||action==='checkDraft'){
        const {text,sourceFormat:format}=JSON.parse(body)
        result=action==='review'?await (await import('./src/intelligence/intelligence.mjs')).review(text,{format}):
          await (await import('./src/core/inspect.mjs')).inspectTopology(text,{format})
      }
      else if(action==='documentation')result=await (await import('./src/server/documentation.mjs')).documentation(JSON.parse(body))
      else if(action==='journey'||action==='objective'){
        const {text,...change}=JSON.parse(body)
        const {editJourney,editObjective}=await import('./src/core/azweave-records.mjs')
        result=action==='journey'?editJourney(text,change):editObjective(text,change)
      }
      else if(action==='workshopCopy')result=await (await import('./src/server/workshop-copy.mjs')).workshopCopy(JSON.parse(body))
      else if(action==='migration')result=await (await import('./src/core/migration.mjs')).previewMigration(JSON.parse(body))
      else if(action==='compare'){
        const {before,after}=JSON.parse(body)
        result=await (await import('./src/core/semantic-diff.mjs')).compareDesigns(before,after)
      }
      else if(action==='alternatives'){
        const {a,b}=JSON.parse(body)
        result=await (await import('./src/core/alternatives.mjs')).compareAlternatives(a,b)
      }
      // A small read-only drawing. ELK keeps it from waiting for, or cancelling, a TALA preview.
      else if(action==='thumbnail'){
        const {text,sourceFormat}=JSON.parse(body)
        result=await (await import('./src/core/d2-engine.mjs')).runD2({text,sourceFormat,baseOnly:true,previewLayout:'elk'})
      }
      else if(action==='summary'){
        const {text,sourceFormat:format,name,date,spec,policies,evidence,asOf}=JSON.parse(body)
        result=await (await import('./src/core/summary.mjs')).designSummary(text,{format,name,date,spec,policies,evidence,asOf})
      }
      else if(action==='buildContract'){
        const {snapshot,state,asOf}=JSON.parse(body)
        result=await (await import('./src/core/implementation-contract.mjs')).buildContract(snapshot,{state,asOf})
      }
      else if(action==='installAssistant'||action==='testAssistant'){
        if(req.headers.origin!==url)fail('Use Connect assistant in the local editor.',403)
        const options=JSON.parse(body)
        result=action==='installAssistant'?await install(dir,options):await testLocal(dir,options.write,options.all)
      }
      else if(['list','legacy','read','save','create','rename','delete'].includes(action)){
        const data=JSON.parse(body)
        if(action==='create'&&data.workshopFrom)fail('Use the Workshop copy preview to create this design.')
        if(action==='save'&&data.nodeMoves!==undefined)data.documentationRevision=await (await import('./src/server/documentation-moves.mjs')).verifyMoves(data)
        result=api(action,data)
      }else fail('Unknown action.')
      res.setHeader('Content-Type','application/json')
      return res.end(JSON.stringify(result))
    }
    const name=req.url==='/'?'index.html':req.url.slice(1)
    if(req.method!=='GET' || !/^[\w.-]+$/.test(name) || !types[extname(name)]) fail('Not found',404)
    const data=fs.readFileSync(join(root,'public',name))
    res.setHeader('Content-Type',types[extname(name)])
    res.end(data)
  } catch(e) {
    res.statusCode=e.status||400
    res.end(e.code==='EEXIST'?'Name already in use.':e.message)
  }
}))
const launch=process.argv.includes('--open')
server.on('error',async e=>{
  if(e.code==='EADDRINUSE' && launch && (await fetch(url)).headers.get('x-azweave')) return open(url)
  throw e
})
server.prependListener('request',(_,res)=>res.setHeader('X-AzWeave','local'))
server.listen(port,'127.0.0.1',()=>{
  console.log(`AzWeave is running at ${url}\nFiles: ${dir}\nKeep this window open while editing.`)
  if(launch) open(url)
})
