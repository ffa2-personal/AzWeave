// Reproducible digests for the Spec-driven Architecture track (docs/specs/SDA.md,
// "Reproducibility"): SHA-256 over UTF-8 canonical JSON, shared by the editor,
// CLI and MCP. Pure: nothing here reads the clock, the file system or the
// network, and nothing imports Node, so the module bundles for the browser.
//
// Three levels, each hashed on its own, so no value contains its own hash:
//   design     what was designed: graph, goals, decisions, questions, companion,
//              policy digests, catalog revision and evaluator version
//   candidate  one evaluation of a design: the design digest, evidence digests,
//              the report and the evaluation time the caller supplies
//   baseline   the approved record, which names the candidate it approves
// The exact source text is hashed separately by sourceDigest, so a
// formatting-only edit keeps the design digest and shows a new source hash.

// Bump when evaluation semantics or the design input below change, so a digest
// from an earlier evaluator is never taken for a current one.
export const evaluatorVersion=1

const isMap=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const isDigest=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)

// Unicode code point order. The default sort compares UTF-16 code units, which
// puts astral characters before U+E000 to U+FFFF.
export function byCodePoint(a,b){
  const length=Math.min(a.length,b.length)
  for(let i=0;i<length;i++){
    const x=a.codePointAt(i),y=b.codePointAt(i)
    if(x!==y)return x-y
    if(x>0xffff)i++
  }
  return a.length-b.length
}

// Compact JSON with object keys in code point order, arrays in their own order
// and no trailing newline. A property set to undefined is left out, as
// JSON.stringify does. Everything else JSON cannot hold is an error rather
// than a silent null or {}: non-finite numbers, undefined in an array or at
// the top, functions, symbols, bigints, cycles and objects that are not plain
// (Date, Map, class instances; toJSON is never called).
export function canonicalJson(value){
  const open=new Set()
  function write(value,path){
    const fail=what=>{throw new TypeError(`Canonical JSON cannot hold ${what} at ${path||'the top level'}.`)}
    if(value===null||typeof value==='boolean'||typeof value==='string')return JSON.stringify(value)
    if(typeof value==='number')return Number.isFinite(value)?JSON.stringify(value):fail('a non-finite number')
    if(typeof value!=='object')return fail(value===undefined?'undefined':`a ${typeof value}`)
    const list=Array.isArray(value),proto=Object.getPrototypeOf(value)
    if(!list&&proto!==Object.prototype&&proto!==null)fail('an object that is not plain')
    if(open.has(value))fail('a cycle')
    open.add(value)
    const parts=[]
    // Index the array so a hole is seen as undefined instead of skipped.
    if(list)for(let i=0;i<value.length;i++)parts.push(write(value[i],`${path}/${i}`))
    else for(const key of Object.keys(value).sort(byCodePoint))
      if(value[key]!==undefined)parts.push(JSON.stringify(key)+':'+write(value[key],`${path}/${key}`))
    open.delete(value)
    return list?`[${parts.join(',')}]`:`{${parts.join(',')}}`
  }
  return write(value,'')
}

const encoder=new TextEncoder()
const rounds=Uint32Array.from(('428a2f9871374491b5c0fbcfe9b5dba53956c25b59f111f1923f82a4ab1c5ed5d807aa9812835b01243185be550c7dc372be5d7480deb1fe9bdc06a7c19bf174'+
  'e49b69c1efbe47860fc19dc6240ca1cc2de92c6f4a7484aa5cb0a9dc76f988da983e5152a831c66db00327c8bf597fc7c6e00bf3d5a7914706ca635114292967'+
  '27b70a852e1b21384d2c6dfc53380d13650a7354766a0abb81c2c92e92722c85a2bfe8a1a81a664bc24b8b70c76c51a3d192e819d6990624f40e3585106aa070'+
  '19a4c1161e376c082748774c34b0bcb5391c0cb34ed8aa4a5b9cca4f682e6ff3748f82ee78a5636f84c878148cc7020890befffaa4506cebbef9a3f7c67178f2').match(/.{8}/g),hex=>parseInt(hex,16))
const rotr=(x,n)=>(x>>>n)|(x<<(32-n))

// SHA-256 (FIPS 180-4) as lowercase hex, of a string encoded as UTF-8 or of
// bytes. Synchronous and written out here because the editor bundle cannot
// import node:crypto and Web Crypto is asynchronous. A lone surrogate hashes as
// U+FFFD, the bytes the text would be saved with.
export function sha256(input){
  const bytes=typeof input==='string'?encoder.encode(input):input
  if(!(bytes instanceof Uint8Array))throw new TypeError('Hash a string or a Uint8Array.')
  const length=bytes.length,padded=new Uint8Array(Math.ceil((length+9)/64)*64),view=new DataView(padded.buffer)
  padded.set(bytes)
  padded[length]=0x80
  view.setUint32(padded.length-8,Math.floor(length/0x20000000))
  view.setUint32(padded.length-4,(length<<3)>>>0)
  const state=Uint32Array.of(0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19),w=new Uint32Array(64)
  for(let offset=0;offset<padded.length;offset+=64){
    for(let i=0;i<16;i++)w[i]=view.getUint32(offset+i*4)
    for(let i=16;i<64;i++){
      const x=w[i-15],y=w[i-2]
      w[i]=w[i-16]+(rotr(x,7)^rotr(x,18)^(x>>>3))+w[i-7]+(rotr(y,17)^rotr(y,19)^(y>>>10))
    }
    let [a,b,c,d,e,f,g,h]=state
    for(let i=0;i<64;i++){
      const t1=(h+(rotr(e,6)^rotr(e,11)^rotr(e,25))+((e&f)^(~e&g))+rounds[i]+w[i])|0
      const t2=((rotr(a,2)^rotr(a,13)^rotr(a,22))+((a&b)^(a&c)^(b&c)))|0
      h=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0
    }
    for(const [i,value] of [a,b,c,d,e,f,g,h].entries())state[i]+=value
  }
  return Array.from(state,word=>word.toString(16).padStart(8,'0')).join('')
}

// The digest of any JSON value: SHA-256 of its canonical text.
export const digest=value=>sha256(canonicalJson(value))

// The source exactly as supplied. A byte order mark, line endings, comments and
// layout metadata all count; record it beside the design digest, never in it.
export function sourceDigest(text){
  if(typeof text!=='string')throw new TypeError('Source text is required.')
  return sha256(text)
}

// A supplied UTC time such as 2026-12-18T09:30:00Z, returned with milliseconds
// so one instant has one spelling. Offsets, local times and impossible dates
// are rejected. There is no default: this module never reads the clock.
export function utcTime(value,name='time'){
  const match=typeof value==='string'&&value.match(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,3}))?Z$/)
  const text=match?`${match[1]}.${(match[2]||'').padEnd(3,'0')}Z`:'',time=Date.parse(text)
  if(Number.isNaN(time)||new Date(time).toISOString()!==text)
    throw new TypeError(`${name}: provide a UTC time such as 2026-12-18T09:30:00Z. The clock is never read.`)
  return text
}

// Copies of the records without the keys that are not part of the design.
function records(items,what,...omit){
  if(!Array.isArray(items))throw new TypeError(`${what}: provide an array.`)
  return items.map((item,index)=>{
    if(!isMap(item))throw new TypeError(`${what}/${index}: provide an object.`)
    return Object.fromEntries(Object.entries(item).filter(([key])=>!omit.includes(key)))
  })
}

// A set in one order whatever order it was declared in: by ID when every
// record has one, by canonical text otherwise and between equal IDs.
function sorted(items){
  const keyed=items.every(item=>isMap(item)&&typeof item.id==='string')
  return items.map(item=>[keyed?item.id:'',canonicalJson(item),item])
    .sort((a,b)=>byCodePoint(a[0],b[0])||byCodePoint(a[1],b[1])).map(entry=>entry[2])
}

function digests(values,what){
  if(!Array.isArray(values)||!values.every(isDigest))throw new TypeError(`${what}: provide lowercase SHA-256 hex digests.`)
  return [...new Set(values)].sort()
}

// Layout alternatives wrap a caption by turning spaces into line breaks.
const caption=label=>typeof label==='string'?label.replace(/\n/g,' '):''
const pointed=arrow=>!!arrow&&arrow!=='none'

// Companion sections as parseSpec and later specs normalize them. Every section
// array is a set. An optional section that is empty reads like one left out,
// because optional arrays default to empty. `goals` and `diagnostics` are
// derived by parseSpec, not sections, and a companion that still has
// diagnostics was not read in full, so it has no digest.
function sections(companion){
  if(companion==null)return null
  if(!isMap(companion)||!Array.isArray(companion.requirements))
    throw new TypeError('companion: provide its parsed sections with a requirements array, or nothing.')
  if(Array.isArray(companion.diagnostics)&&companion.diagnostics.length)
    throw new TypeError('companion: resolve its diagnostics first. A companion that was not read in full has no digest.')
  const result={}
  for(const [name,value] of Object.entries(companion)){
    if(name==='goals'||name==='diagnostics')continue
    if(!Array.isArray(value))result[name]=value
    else if(value.length||name==='requirements')result[name]=sorted(value)
  }
  return result
}

const modelSections=['version','catalog','services','connections','boundaries','requirements','decisions','questions','journeys','objectives','assets','assumptions']

// The normalized description of a design that designDigest hashes, built from
// values the caller has already computed:
//   model             compileAzWeave(...).model, or nothing for plain D2
//   inventory         {shapes, edges} of the base graph, as runD2 with check or
//                     inspect returns them, or nothing before anything is drawn
//   companion         the parsed companion sections ({requirements, links, ...}),
//                     or nothing when no companion was supplied
//   policyDigests     SHA-256 digests of the effective policy packs
//   catalogRevision   defaults to model.catalog
//   evaluatorVersion  defaults to the constant above
// Kept: every model field of each service, boundary and connection, node IDs
// with their parent container and caption, edges with endpoints, direction and
// caption, goals, decisions, questions and the companion. Services, boundaries,
// nodes, decisions, questions and companion sections are sets and are sorted.
// Connections and edges keep their compiled order, because links address
// parallel edges by index. Left out: record `line` numbers, service icons,
// positions, sizes, shape types, arrowhead styles, edge IDs (they follow the
// scope an edge was written in) and everything else in the source, such as
// comments, pins, ports, locks and layout. Only the base graph is covered;
// layers, scenarios and steps are not.
// No companion (null) differs from an empty one, since a reviewer chooses to
// bind one. No policies and an empty list are the same empty set, and so are
// undeclared and empty decisions or questions. The result is a detached copy.
export function designInput({model,inventory,companion,policyDigests=[],catalogRevision=model?.catalog,evaluatorVersion:evaluator=evaluatorVersion}={}){
  if(model!=null&&!isMap(model))throw new TypeError('model: provide the compiled model, or nothing for a plain D2 source.')
  // A section this module does not know could change the design without changing the digest.
  for(const key of Object.keys(model||{}))
    if(!modelSections.includes(key))throw new TypeError(`model: unknown section "${key}". Add it to the design input in digest.mjs before hashing.`)
  if(typeof catalogRevision!=='string'||!catalogRevision)throw new TypeError('catalogRevision: provide the catalog revision the design was compiled with.')
  if(!Number.isSafeInteger(evaluator)||evaluator<1)throw new TypeError('evaluatorVersion: provide a positive integer.')
  if(model?.requirements!=null&&!isMap(model.requirements))throw new TypeError('model.requirements: provide an object.')
  const set=(key,...omit)=>sorted(records(model?.[key]??[],'model.'+key,'line',...omit))
  const shapes=records(inventory?.shapes??[],'inventory.shapes'),ids=new Set(shapes.map(shape=>shape.id))
  const nodes=shapes.map(({id,label},index)=>{
    if(typeof id!=='string')throw new TypeError(`inventory.shapes/${index}: id is required.`)
    // Like the engine: dots inside quoted key segments do not introduce an ancestor.
    let end=id.lastIndexOf('.')
    while(end>0&&!ids.has(id.slice(0,end)))end=id.lastIndexOf('.',end-1)
    return {id,parent:end>0?id.slice(0,end):null,label:caption(label)}
  })
  const edges=records(inventory?.edges??[],'inventory.edges').map(({src,dst,label,srcArrow,dstArrow},index)=>{
    if(typeof src!=='string'||typeof dst!=='string')throw new TypeError(`inventory.edges/${index}: src and dst are required.`)
    const direction=pointed(srcArrow)?(pointed(dstArrow)?'<->':'<-'):pointed(dstArrow)?'->':'--'
    return {src,dst,direction,label:caption(label)}
  })
  return JSON.parse(canonicalJson({
    evaluatorVersion:evaluator,catalogRevision,
    graph:{language:model?.version??null,nodes:sorted(nodes),edges,services:set('services','icon'),boundaries:set('boundaries'),
      connections:records(model?.connections??[],'model.connections','line'),
      ...(model?.journeys!==undefined&&{journeys:set('journeys')}),
      ...(model?.objectives!==undefined&&{objectives:set('objectives')}),
      ...(model?.assets!==undefined&&{assets:set('assets')}),
      ...(model?.assumptions!==undefined&&{assumptions:set('assumptions')})},
    goals:{...model?.requirements},decisions:set('decisions'),questions:set('questions'),
    companion:sections(companion),policyDigests:digests(policyDigests,'policyDigests')
  }))
}

// Takes the same parts as designInput: digest(designInput(parts)).
export const designDigest=parts=>digest(designInput(parts))

// One evaluation of a design. `evidenceDigests` is a set of SHA-256 digests and
// defaults to empty. `report` is any JSON value, kept as given; nothing (null)
// means no evaluation ran and never equals a report. `evaluatedAt` is required.
export function candidateInput({designDigest:design,evidenceDigests=[],report=null,evaluatedAt}={}){
  if(!isDigest(design))throw new TypeError('designDigest: provide the digest of the design that was evaluated.')
  return JSON.parse(canonicalJson({designDigest:design,evidenceDigests:digests(evidenceDigests,'evidenceDigests'),report,
    evaluatedAt:utcTime(evaluatedAt,'evaluatedAt')}))
}

export const candidateDigest=parts=>digest(candidateInput(parts))

// The digest of an approved record, whose other fields belong to the approval
// workflow. It must name its candidate and cannot contain its own hash; a
// reference to the baseline it supersedes is an ordinary field.
export function baselineDigest(record){
  if(!isMap(record)||!isDigest(record.candidateDigest))throw new TypeError('Approved record: reference the candidate by its candidateDigest.')
  if(Object.hasOwn(record,'baselineDigest'))throw new TypeError('Approved record: leave out baselineDigest. A record cannot contain its own hash.')
  return digest(record)
}
