import {sha256} from '../core/digest.mjs'
import {isD2Name} from '../core/d2-source.mjs'
import {isAzWeave,nativeName,sourceFormat} from '../core/formats.mjs'
import {fail,checkName,checkText,encodeDocumentation,moveMap,remapDocumentation} from '../core/library-rules.mjs'

// The browser's diagram library, with the results and refusals of the disk
// store in src/server/store.mjs. A diagram and its documentation share one
// record, so they always change together. Keys ignore letter case, as Windows
// file names do.
const table='diagrams'
const answer=request=>new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result)
  request.onerror=()=>reject(request.error)
})
// The two kinds of library offer the same few operations on their records.
const stored=records=>({
  get:key=>answer(records.get(key)),
  has:async key=>await answer(records.getKey(key))!==undefined,
  put:(record,key)=>answer(records.put(record,key)),
  delete:key=>answer(records.delete(key)),
  // An index on the names lists the library without loading its diagrams.
  names:()=>new Promise((resolve,reject)=>{
    const names=[],request=records.index('name').openKeyCursor()
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>{
      const cursor=request.result
      if(!cursor)return resolve(names)
      names.push(cursor.key)
      cursor.continue()
    }
  })
})
// Used when the browser refuses storage: the library lasts as long as the page.
function openMemory(seed){
  let saved=new Map(Object.entries(seed).map(([name,text])=>[name.toLowerCase(),{name,text}])),last=Promise.resolve()
  // One at a time, and a failure changes nothing, as in a database transaction.
  return work=>{
    const job=last.then(async()=>{
      const records=new Map(saved)
      const result=await work({
        get:async key=>records.get(key),
        has:async key=>records.has(key),
        put:async(record,key)=>{records.set(key,record)},
        delete:async key=>{records.delete(key)},
        names:async()=>[...records.values()].map(({name})=>name)
      })
      saved=records
      return result
    })
    last=job.catch(()=>{})
    return job
  }
}
const storageError=error=>error?.name==='QuotaExceededError'?
  Object.assign(Error('Browser storage is full. This change is not saved. Download the diagram to keep it.'),{status:507}):
  error??Error('The browser did not save this change.')

function connect(name,seed){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(name,1)
    request.onupgradeneeded=()=>{
      const {transaction}=request
      // The request itself reports only that it was aborted, not why.
      transaction.onabort=()=>reject(transaction.error)
      const records=request.result.createObjectStore(table)
      records.createIndex('name','name')
      for(const [name,text] of Object.entries(seed))records.add({name,text,updated:Date.now()},name.toLowerCase())
    }
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
}
const reason=error=>error?.name==='QuotaExceededError'?'full':
  ['UnknownError','AbortError','TimeoutError','DataError'].includes(error?.name)?'unavailable':'blocked'
const notes=record=>record.documentation===undefined?{documentationRevision:'none',items:[]}:
  {documentationRevision:sha256(record.documentation),items:JSON.parse(record.documentation).items}

// `seed` maps names to text for a library that does not exist yet. `written`
// is called after every change to the library.
export function openStore({name:database='azweave',seed={},written}={}){
  let connection,opened=false,memory=null,problem=null
  async function open(){
    const db=await (connection??=connect(database,seed).catch(e=>{
      connection=null
      if(e?.name==='VersionError')fail('A newer version of AzWeave saved this library. Reload the page to open it.',503)
      // Never swap a library that was already open for an empty one.
      if(opened)fail('This browser stopped giving access to saved diagrams. Reload the page to try again.',503)
      problem=reason(e)
      memory??=openMemory(seed)
    }))
    if(!db)return null
    opened=true
    // Let a newer version of the app upgrade the database, then reconnect.
    db.onversionchange=()=>{db.close();connection=null}
    db.onclose=()=>{connection=null}
    return db
  }
  // `work` may await only requests of this transaction: anything else lets it
  // commit early. The result counts once the whole transaction has completed.
  async function transaction(mode,work){
    const db=memory?null:await open()
    if(!db)return memory(work)
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(table,mode,{durability:mode==='readwrite'?'strict':'default'})
      let result,error
      tx.oncomplete=()=>resolve(result)
      tx.onabort=()=>reject(storageError(error??tx.error))
      work(stored(tx.objectStore(table))).then(value=>{result=value},e=>{
        error=e
        try{tx.abort()}catch{reject(storageError(e))}
      })
    })
  }
  const key=name=>name.toLowerCase()
  async function find(records,name){
    return await records.get(key(name))??fail('Diagram not found. It may have been renamed or deleted.',404)
  }
  const list=()=>transaction('readonly',async records=>(await records.names()).sort((a,b)=>a.localeCompare(b)))

  async function create(records,{name,text,workshopFrom,documentation,origin}){
    if(workshopFrom){
      if(!isD2Name(workshopFrom.name)||!isAzWeave(name))fail('Workshop needs a D2 original and a new .azweave file.')
      if(sha256((await find(records,workshopFrom.name)).text)!==workshopFrom.revision)
        fail('The D2 file changed. Reopen the latest diagram and preview again.',409)
    }
    if(await records.has(key(name)))
      workshopFrom?fail('Name already in use. Choose another name for the copy.',409):fail('Name already in use.')
    // `origin` is the saved version a design from a link was copied from.
    await records.put({name,text,updated:Date.now(),...(documentation?.length&&{documentation:encodeDocumentation(documentation)}),...(origin&&{origin})},key(name))
    return {text,revision:sha256(text)}
  }
  async function change(records,action,{name,text,revision,to,documentationRevision,items,nodeMoves}){
    const record=await find(records,name)
    if(sha256(record.text)!==revision)fail('The diagram changed in another tab. Read the latest version before updating.',409)
    const put=(update,at=name)=>records.put({...record,updated:Date.now(),...update},key(at))
    if(action==='saveDocumentation'){
      if(notes(record).documentationRevision!==documentationRevision)
        fail('Documentation changed in another tab. Read it again before updating.',409)
      const documentation=encodeDocumentation(items)
      await put({documentation})
      return {revision,documentationRevision:sha256(documentation),items}
    }
    if(action==='save'){
      const update={text}
      if(nodeMoves!==undefined&&moveMap(nodeMoves).size){
        const current=notes(record)
        if(documentationRevision!==undefined&&current.documentationRevision!==documentationRevision)
          fail('Documentation changed while checking node moves. Retry the save.',409)
        const moved=remapDocumentation(current.items,nodeMoves)
        if(moved)update.documentation=encodeDocumentation(moved)
      }
      await put(update)
      return {revision:sha256(text)}
    }
    if(action==='rename'){
      checkName(to)
      if(!nativeName(to)||sourceFormat(name)!==sourceFormat(to))fail('Keep the original diagram format.')
      if(key(to)!==key(name)){
        if(await records.has(key(to)))fail('Name already in use.')
        await records.delete(key(name))
      }
      await put({name:to},to)
    }else await records.delete(key(name))
    return {}
  }

  async function api(action,data={}){
    if(action==='list')return list()
    // Mermaid files are converted on import and never stored here.
    if(action==='legacy')return []
    if(!['read','readDocumentation','create','save','saveDocumentation','rename','delete'].includes(action))fail('Unknown action.')
    checkName(data.name)
    if(action==='read')return transaction('readonly',async records=>{
      const {text,origin}=await find(records,data.name)
      return {text,revision:sha256(text),...(origin&&{origin})}
    })
    if(!nativeName(data.name))fail('Mermaid originals are read-only. Convert to a new .d2 file.')
    if(action==='readDocumentation')return transaction('readonly',async records=>{
      const record=await find(records,data.name)
      return {revision:sha256(record.text),...notes(record)}
    })
    if(action==='create'||action==='save')checkText(data.text)
    const result=await transaction('readwrite',records=>action==='create'?create(records,data):change(records,action,data))
    written?.()
    return result
  }
  // Other tabs close their connection when asked. `waiting` is called if one
  // does not, for example because the browser has frozen it. A library that
  // could not be opened may still be stored, so this never trusts `memory`.
  async function remove(waiting){
    const request=indexedDB.deleteDatabase(database)
    request.onblocked=()=>waiting?.()
    await answer(request)
  }
  // Why the library is only in memory, known once a request has been answered:
  // 'blocked', 'full', 'unavailable' or null.
  return {api,remove,get problem(){return problem}}
}
