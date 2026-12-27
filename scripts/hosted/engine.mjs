import assert from 'node:assert/strict'
import fs from 'node:fs'
import {build} from 'esbuild'
import {serve} from './serve.mjs'
import {startLocal} from './local.mjs'

const loader={'.azweave':'text','.d2':'text'}
const examples=fs.readdirSync('examples').filter(name=>name.endsWith('.azweave'))
const example=name=>fs.readFileSync('examples/'+name,'utf8')
// TALA does not finish this drawing within its 180 seconds in either edition.
const beyondTala='Commerce landing zone.azweave'
const withLayout=(text,layout)=>`# @layout ${layout}\n`+text.replace(/^# @layout .*\r?\n/m,'')
const sourceFormat='azweave'
// Compile once for all browsers.
const bundles=Promise.all([
  build({entryPoints:['src/browser/engine-worker.mjs'],bundle:true,minify:true,format:'esm',platform:'browser',loader,write:false,logLevel:'silent'}),
  build({stdin:{contents:`export * from './src/browser/actions.mjs'`,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',loader,write:false,logLevel:'silent'})
]).then(results=>results.map(({outputFiles})=>outputFiles[0].text))

function requests(){
  const list=[]
  for(const name of examples){
    const text=example(name)
    for(const layout of name===beyondTala?['elk','dagre']:['elk','dagre','tala'])list.push(['d2',{text:withLayout(text,layout),sourceFormat,wait:true}])
    list.push(['review',{text,sourceFormat}],['summary',{text,sourceFormat,name,date:'2026-01-02',asOf:'2026-01-02'}],['thumbnail',{text,sourceFormat}])
  }
  const small='# @layout elk\napi: API\ndb: Orders\nbox: Azure {\n  web: Web\n}\napi -> db: Query\nbox.web -> api'
  const d2=data=>list.push(['d2',{text:small,sourceFormat:'d2',...data}])
  d2({nodeLabel:{id:'api',format:'plain',content:'Zürich API'},check:true,previewLayout:'elk'})
  d2({move:{ids:['api'],rename:'gateway'}})
  d2({move:{ids:['api','db'],target:'box'}})
  d2({format:true})
  d2({text:'a -> {'})
  const [one,two]=['Orders API (App Service).azweave','Orders API (Container Apps).azweave'].map(example)
  list.push(['compareLayout',{text:small,sourceFormat:'d2',compare:true}],
    ['checkDraft',{text:one,sourceFormat}],
    ['compare',{before:{text:one,format:sourceFormat},after:{text:two,format:sourceFormat}}],
    ['alternatives',{a:{name:'A',text:one},b:{name:'B',text:two}}],
    ['migration',{text:one}],
    ['workshopSummary',{text:one}],
    ['studioPreview',{text:small,format:'d2',edit:{kind:'connectionLabel',id:'(api -> db)[0]',label:'Read'}}],
    ['studioPreview',{text:small,format:'d2',edit:{kind:'nothing'}}],
    ['convertMermaid',{text:'flowchart LR\n A[Client] -->|HTTPS| B[API]'}],
    ['exportMermaid',{text:small}],
    ['journey',{text:one,op:'nothing'}],['objective',{text:one,op:'nothing'}],
    ['proposal',{spec:'# Orders\n\nUsers place orders.'}],
    ['buildContract',{snapshot:{source:one},state:'draft',asOf:'2026-01-02'}],['nothing',{}])
  return list
}
// One local server answers for every browser.
let expected
const answers=()=>expected??=(async()=>{
  const local=await startLocal()
  try{
    const all=[]
    for(const [action,data] of requests())all.push(await local.run(action,data))
    return all
  }finally{await local.close()}
})()

export async function checkEngine(browser){
  const [engine,page_]=await bundles
  const {globalHeaders}=JSON.parse(fs.readFileSync('web/staticwebapp.config.json','utf8'))
  const site=await serve(new Map([['/',{type:'text/html',body:'<!doctype html><title>Engine</title>'}],
    ['/engine.js',{type:'text/javascript',body:engine}],['/actions.js',{type:'text/javascript',body:page_}]]),()=>globalHeaders)
  const context=await browser.newContext()
  try{
    const page=await context.newPage()
    // Each part starts in a fresh tab with its own engines.
    const open=async()=>{
      await page.goto(site.url)
      await page.evaluate(async()=>{
        const {createRun}=await import('/actions.js')
        window.start=options=>{
          const run=createRun({engine:'/engine.js',...options})
          return async(action,data)=>{
            try{return {value:await run(action,data)}}catch(e){return {error:e.message,status:e.status}}
          }
        }
        window.run=start()
      })
    }
    await open()
    // The engine script loads at once, so a deployment can't remove it first.
    await page.waitForFunction(()=>performance.getEntriesByName(location.origin+'/engine.js').length,null,{timeout:5000})
    // One drawing is one message to the worker.
    const messages=await page.evaluate(async()=>{
      const post=Worker.prototype.postMessage
      let count=0
      Worker.prototype.postMessage=function(...args){count++;return post.apply(this,args)}
      await window.run('d2',{text:'# @layout elk\na -> b',sourceFormat:'d2'})
      Worker.prototype.postMessage=post
      return count
    })
    assert.equal(messages,1)
    const run=(action,data={})=>page.evaluate(([a,d])=>window.run(a,d),[action,data])
    const ok=async(action,data)=>{
      const {value,error}=await run(action,data)
      assert.equal(error,undefined,`${action}: ${error}`)
      return value
    }

    // Every action the local server offers is handled or explained.
    const server=fs.readFileSync('server.mjs','utf8')
    const names=new Set([...server.matchAll(/action==='(\w+)'/g)].map(m=>m[1]))
    for(const name of server.match(/\[('list',[^\]]+)\]\.includes/)[1].matchAll(/\w+/g))names.add(name[0])
    assert.ok(names.size>=29)
    for(const name of names){
      const {error}=await run(name)
      const local=['folder','setup','installAssistant','testAssistant'].includes(name)
      assert.equal(error==='Available in the local edition.',local,name)
      assert.notEqual(error,'Unknown action.',name)
    }

    // The same request gives the same answer as in the local edition.
    const want=await answers()
    let same=0
    for(const [i,[action,data]] of requests().entries()){
      const started=Date.now(),{value,error}=await run(action,data)
      if(process.env.AZWEAVE_TIMING&&Date.now()-started>1000)console.log(Date.now()-started,'ms',action,data.name??data.text?.slice(0,30))
      const label=`${action} ${data.name??data.text?.slice(0,60)??''}`
      assert.deepEqual(error===undefined?{value}:{error},want[i],label)
      if(want[i].value)same++
    }
    assert.ok(same>examples.length*6,'Most requests succeed.')

    // Saving a node move checks the diagram and carries its notes along.
    const text='# @layout elk\napi -> db',moved='# @layout elk\nazure.api -> db'
    let {revision}=await ok('create',{name:'Move.d2',text})
    const item={id:'about',title:'Notes',kind:'markdown',content:'Private',target:{node:'api'}}
    await ok('documentation',{action:'set',name:'Move.d2',revision,documentationRevision:'none',item})
    const nodeMoves=[{from:'api',to:'azure.api'}]
    assert.ok((await run('save',{name:'Move.d2',text,revision,nodeMoves})).error)
    await ok('save',{name:'Move.d2',text:moved,revision,nodeMoves})
    const {items}=await ok('documentation',{action:'list',name:'Move.d2'})
    assert.deepEqual([items[0].target,items[0].resolved],[{node:'azure.api'},true])
    // Only the Workshop preview may create a copy of a D2 original.
    assert.equal((await run('create',{name:'W.azweave',text,workshopFrom:{name:'Move.d2',revision}})).error,'Use the Workshop copy preview to create this design.')
    ;({revision}=await ok('workshopCopy',{name:'Move.d2'}))
    await ok('workshopCopy',{name:'Move.d2',revision,to:'Move.azweave'})

    // The newest TALA request wins; the older one never carries its text.
    const slow='# @layout tala\n'+Array.from({length:60},(_,i)=>`old${i} -> old${(i*7+3)%60}`).join('\n')
    await open()
    const [old,latest]=await page.evaluate(async slow=>{
      const run=start({timeout:60000})
      return Promise.all([run('d2',{text:slow,sourceFormat:'d2'}),
        new Promise(resolve=>setTimeout(resolve,100)).then(()=>run('d2',{text:'# @layout tala\nnew -> db',sourceFormat:'d2'}))])
    },slow)
    assert.equal(latest.error,undefined)
    assert.equal(latest.value.layout,'tala')
    assert.deepEqual(latest.value.shapes.map(s=>s.id).sort(),['db','new'])
    assert.equal(old.value.layout,'elk')
    assert.match(old.value.warnings.at(-1).message,/interrupted or took too long/)

    // A slow layout shows ELK at once, then the finished TALA drawing. TALA can
    // also finish while ELK is drawn, and is then the first answer. The unit
    // tests produce each case on demand; a larger diagram makes the first likely here.
    await open()
    const later='# @layout tala\n'+Array.from({length:12},(_,i)=>`g${i%3}.n${i} -> g${(i+1)%3}.n${(i*5+1)%12}: Later`).join('\n')
    const [interim,waited,again]=await page.evaluate(async text=>{
      const run=start({timeout:1}),data={text,sourceFormat:'d2'}
      return [await run('d2',data),await run('d2',{...data,wait:true}),await run('d2',data)]
    },later)
    if(interim.value.pending){
      assert.equal(interim.value.layout,'elk')
      assert.match(interim.value.warnings.at(-1).message,/TALA is still arranging this diagram. Showing ELK/)
    }else assert.equal(interim.value.layout,'tala')
    assert.equal(waited.value.layout,'tala')
    assert.deepEqual(again,waited)

    // A stopped engine explains itself and the next request starts a new one.
    await open()
    const [broken,retried]=await page.evaluate(async()=>{
      const fetcher=window.fetch
      window.fetch=()=>Promise.reject(TypeError('offline'))
      const run=start(),data={text:'# @layout elk\na',sourceFormat:'d2'}
      const first=await run('d2',data)
      window.fetch=fetcher
      return [first,await run('d2',data)]
    })
    assert.equal(broken.error,'The drawing engine did not load. Check your connection and try again.')
    assert.equal(retried.value.layout,'elk')

    // With storage blocked, notes still reach the library held by the page.
    await page.addInitScript(()=>{IDBFactory.prototype.open=()=>{throw new DOMException('Denied','SecurityError')}})
    await open()
    const {revision:draft}=await ok('create',{name:'Blocked.d2',text:'a -> b'})
    const note={id:'n',title:'Notes',kind:'markdown',content:'Kept in memory',target:{node:'a'}}
    await ok('documentation',{action:'set',name:'Blocked.d2',revision:draft,documentationRevision:'none',item:note})
    assert.equal((await ok('documentation',{action:'list',name:'Blocked.d2'})).items.length,1)
  }finally{
    await context.close()
    site.close()
  }
}
