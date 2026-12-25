import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {build} from 'esbuild'
import {serve} from './serve.mjs'

const sha=text=>createHash('sha256').update(text).digest('hex')
const note={id:'about',title:'Notes',kind:'markdown',content:'Private **note**',target:{node:'api'}}

export async function checkStore(browser){
  const {outputFiles}=await build({stdin:{contents:`export * from './src/browser/store.mjs'`,resolveDir:process.cwd()},
    bundle:true,format:'esm',platform:'browser',write:false})
  const site=await serve(new Map([['/',{type:'text/html',body:'<!doctype html><title>Store</title>'}],
    ['/store.js',{type:'text/javascript',body:outputFiles[0].text}]]))
  const context=await browser.newContext()
  try{
    const page=await context.newPage()
    await page.goto(site.url)
    // Errors cross the page boundary as data so status codes can be checked.
    const install=target=>target.evaluate(async()=>{
      const {openStore}=await import('/store.js')
      const store=openStore()
      window.call=async(action,data)=>{
        try{return {value:await store.api(action,data)}}catch(e){return {error:e.message,status:e.status}}
      }
    })
    await install(page)
    const call=(action,data,target=page)=>target.evaluate(([a,d])=>window.call(a,d),[action,data])
    const ok=async(...args)=>{
      const {value,error}=await call(...args)
      assert.equal(error,undefined,`${args[0]}: ${error}`)
      return value
    }

    const text='api -> db: Zürich'
    assert.deepEqual(await ok('list'),[])
    assert.deepEqual(await ok('legacy'),[])
    const made=await ok('create',{name:'Orders.d2',text})
    assert.deepEqual(made,{text,revision:sha(text)})
    assert.deepEqual(await ok('read',{name:'Orders.d2'}),{text,revision:sha(text)})
    assert.deepEqual(await call('create',{name:'ORDERS.d2',text}),{error:'Name already in use.',status:400})
    assert.deepEqual(await call('create',{name:'a/b.d2',text}),{error:'Choose a valid file name without a path.',status:400})
    assert.equal((await call('read',{name:'Missing.d2'})).status,404)
    assert.equal((await call('create',{name:'Old.mmd',text})).status,400)

    // A stale save is refused and changes nothing.
    const stale=await call('save',{name:'Orders.d2',text:'lost',revision:sha('other')})
    assert.equal(stale.status,409)
    assert.equal((await ok('read',{name:'Orders.d2'})).text,text)

    // Two tabs save from the same revision: exactly one wins.
    const second=await context.newPage()
    await second.goto(site.url)
    await install(second)
    const race=await Promise.all([page,second].map((tab,i)=>call('save',{name:'Orders.d2',text:'api -> db: '+i,revision:made.revision},tab)))
    assert.deepEqual(race.map(r=>r.status??200).sort(),[200,409])
    const winner=race.findIndex(r=>r.value)
    assert.equal((await ok('read',{name:'Orders.d2'})).text,'api -> db: '+winner)

    // Notes share the diagram's record and both revisions guard them.
    let {revision}=await ok('read',{name:'Orders.d2'})
    const empty=await ok('readDocumentation',{name:'Orders.d2'})
    assert.deepEqual(empty,{revision,documentationRevision:'none',items:[]})
    const noted=await ok('saveDocumentation',{name:'Orders.d2',revision,documentationRevision:'none',items:[note]})
    assert.equal(noted.documentationRevision,sha(JSON.stringify({version:1,items:[note]})+'\n'))
    assert.equal((await call('saveDocumentation',{name:'Orders.d2',revision,documentationRevision:'none',items:[]})).status,409)

    // A node move updates the diagram and its notes together, or neither.
    const moves=[{from:'api',to:'azure.api'}],moved='azure.api -> db'
    const wrong=await call('save',{name:'Orders.d2',text:moved,revision,nodeMoves:moves,documentationRevision:'none'})
    assert.equal(wrong.status,409)
    assert.equal((await ok('read',{name:'Orders.d2'})).revision,revision)
    assert.deepEqual((await ok('readDocumentation',{name:'Orders.d2'})).items[0].target,{node:'api'})
    ;({revision}=await ok('save',{name:'Orders.d2',text:moved,revision,nodeMoves:moves,documentationRevision:noted.documentationRevision}))
    assert.equal(revision,sha(moved))
    assert.deepEqual((await ok('readDocumentation',{name:'Orders.d2'})).items[0].target,{node:'azure.api'})

    // Renames keep the notes and the format; the letter case alone may change.
    await ok('create',{name:'Other.d2',text})
    assert.equal((await call('rename',{name:'Orders.d2',to:'other.d2',revision})).status,400)
    assert.equal((await call('rename',{name:'Orders.d2',to:'Orders.azweave',revision})).error,'Keep the original diagram format.')
    await ok('rename',{name:'Orders.d2',to:'ORDERS.d2',revision})
    await ok('rename',{name:'ORDERS.d2',to:'Sales.d2',revision})
    assert.deepEqual(await ok('list'),['Other.d2','Sales.d2'])
    assert.equal((await ok('readDocumentation',{name:'Sales.d2'})).items.length,1)

    // A workshop copy needs the D2 original it was previewed from.
    const copy={name:'Workshop.azweave',text:'# azweave: 0.7',workshopFrom:{name:'Sales.d2',revision:sha('older')}}
    assert.equal((await call('create',copy)).status,409)
    await ok('create',{...copy,workshopFrom:{name:'Sales.d2',revision}})

    assert.equal((await call('delete',{name:'Sales.d2',revision:sha('older')})).status,409)
    await ok('delete',{name:'Sales.d2',revision})
    assert.deepEqual(await ok('list'),['Other.d2','Workshop.azweave'])
    assert.equal((await call('folder')).error,'Unknown action.')
    // Everything reported as saved is there after a reload.
    await page.reload()
    await install(page)
    assert.deepEqual(await ok('read',{name:'Other.d2'}),{text,revision:sha(text)})

    // A full disk is reported as unsaved and the stored text survives. Chromium
    // caches the space left, so this profile has the limit from its first write.
    // Only Chromium lets a test set the limit.
    const small=browser.browserType().name()==='chromium'&&await browser.newContext()
    if(small)try{
      const tab=await small.newPage()
      await tab.goto(site.url)
      await (await small.newCDPSession(tab)).send('Storage.overrideQuotaForOrigin',{origin:site.url,quotaSize:2000000})
      await install(tab)
      await ok('create',{name:'Other.d2',text},tab)
      const full=await tab.evaluate(async revision=>window.call('save',{name:'Other.d2',revision,
        text:Array.from({length:800000},()=>Math.random().toString(36)).join('').slice(0,7000000)}),sha(text))
      assert.deepEqual(full,{error:'Browser storage is full. This change is not saved. Download the diagram to keep it.',status:507})
      assert.equal((await ok('read',{name:'Other.d2'},tab)).text,text)

      // No room for even the first diagram: work in memory and say why.
      const none=await tab.evaluate(async()=>{
        const {openStore}=await import('/store.js')
        const seed={'Big.d2':Array.from({length:800000},()=>Math.random().toString(36)).join('').slice(0,7000000)}
        const store=openStore({name:'fresh',seed})
        return [await store.api('list'),store.problem]
      })
      assert.deepEqual(none,[['Big.d2'],'full'])
    }finally{await small.close()}

    // After a rollback an older page can meet a newer library. It must not
    // look empty, so nothing opens in its place.
    const newer=await browser.newContext()
    try{
      const tab=await newer.newPage()
      await tab.goto(site.url)
      await tab.evaluate(()=>new Promise(resolve=>{
        const request=indexedDB.open('azweave',2)
        request.onsuccess=()=>{request.result.close();resolve()}
      }))
      await install(tab)
      assert.deepEqual(await call('list',{},tab),{error:'A newer version of AzWeave saved this library. Reload the page to open it.',status:503})
    }finally{await newer.close()}

    // Deleting waits for a tab that has not let go, and says so.
    const removal=await page.evaluate(async()=>{
      const {openStore}=await import('/store.js')
      const store=openStore({name:'shared'})
      await store.api('list')
      const held=await new Promise(resolve=>{
        const request=indexedDB.open('shared')
        request.onsuccess=()=>resolve(request.result)
      })
      let waited=0
      await store.remove(()=>{waited++;held.close()})
      return [waited,(await indexedDB.databases()).some(({name})=>name==='shared')]
    })
    assert.deepEqual(removal,[1,false])

    // A library that could not be opened is still deleted, or the refusal is
    // reported. It must not come back once storage opens again.
    const unopened=await page.evaluate(async()=>{
      const {openStore}=await import('/store.js')
      await openStore({name:'hidden'}).api('create',{name:'Private.d2',text:'a'})
      const {open,deleteDatabase}=IDBFactory.prototype
      IDBFactory.prototype.open=()=>{throw new DOMException('Failed','UnknownError')}
      const store=openStore({name:'hidden'})
      await store.api('list')
      IDBFactory.prototype.deleteDatabase=()=>{throw new DOMException('Failed','UnknownError')}
      const refused=await store.remove().then(()=>false,()=>true)
      IDBFactory.prototype.deleteDatabase=deleteDatabase
      await store.remove()
      IDBFactory.prototype.open=open
      return [store.problem,refused,await openStore({name:'hidden'}).api('list')]
    })
    assert.deepEqual(unopened,['unavailable',true,[]])

    // Some private or locked-down profiles refuse storage altogether. The
    // library then lasts as long as the page, under the same rules.
    const locked=await browser.newContext()
    try{
      const tab=await locked.newPage()
      await tab.addInitScript(()=>{IDBFactory.prototype.open=()=>{throw new DOMException('Denied','SecurityError')}})
      await tab.goto(site.url)
      await install(tab)
      const use=async(action,data)=>{
        const {value,error}=await call(action,data,tab)
        assert.equal(error,undefined,action)
        return value
      }
      assert.deepEqual(await use('list',{}),[])
      const first=await use('create',{name:'Draft.d2',text})
      assert.equal((await call('create',{name:'draft.d2',text},tab)).status,400)
      // Two saves from one revision, started together: exactly one wins.
      const results=await Promise.all(['one','two'].map(text=>call('save',{name:'Draft.d2',text,revision:first.revision},tab)))
      assert.deepEqual(results.map(r=>r.status),[undefined,409])
      await use('rename',{name:'Draft.d2',to:'Final.d2',revision:sha('one')})
      assert.equal((await use('read',{name:'Final.d2'})).text,'one')
      assert.deepEqual(await use('list',{}),['Final.d2'])
      await use('delete',{name:'Final.d2',revision:sha('one')})
      assert.deepEqual(await use('list',{}),[])
    }finally{await locked.close()}
  }finally{
    await context.close()
    site.close()
  }
}
