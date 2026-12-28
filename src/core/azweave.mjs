import {resolveService,catalogRevision} from '../intelligence/services.mjs'
import {checks,patterns,modelChecks} from '../intelligence/guidance.mjs'
import {dependencyRules} from '../intelligence/dependency-rules.mjs'

const original={
  serviceFields:['service','identity','region','sku','redundancy'],
  boundaryFields:['boundary','address-space','region'],
  edgeFields:['authentication','connectivity','protocol'],
  goals:['availability','recovery-time','recovery-point','data-residency']
}
export const serviceFields=[...original.serviceFields,'owner','environment','tier']
export const boundaryFields=[...original.boundaryFields,'owner']
export const edgeFields=[...original.edgeFields,'data','encryption']
export const goals=[...original.goals,'latency','throughput']
const conversation={serviceFields,boundaryFields,edgeFields,goals}
const named={...conversation,edgeFields:[...edgeFields,'operation']}
const interactionFields=['interaction','delivery']
const interactions={...named,edgeFields:[...named.edgeFields,...interactionFields]}
const accessFields=['reads','writes'],permissionFields=['principal','action','scope']
export const intentFields=[...accessFields,...permissionFields]
export const failureFields=['failure-point','on-failure','fallback']
const intentRecords={assets:['classification','retention'],assumptions:['owner','due','status','decisions']}
const current={...interactions,edgeFields:[...interactions.edgeFields,...intentFields]}
const versions=['0.1','0.2','0.3','0.4','0.5','0.6','0.7']
export const latestAzWeaveVersion=versions.at(-1)
// A comment is a version header, well formed or not, only when "azweave" is
// followed by nothing, a separator or a number. Prose that merely starts with
// the product name ("# AzWeave export of ...") stays an ordinary comment.
export const versionHeader=/^#\s*azweave\s*(?:$|[:=]|v?\d)/i
export const blankAzWeave=`# azweave: ${latestAzWeaveVersion}\n`
export const interactionValues=['request','event','batch']
export const deliveryValues=['at-most-once','at-least-once','exactly-once']
export const operationId=/^[a-z][a-z0-9-]{0,63}$/
const validOperationId=value=>typeof value==='string'&&operationId.test(value)&&value!=='null'
export const maxJourneySteps=128
export function since(version,minimum){
  const index=versions.indexOf(minimum)
  return index>=0&&versions.indexOf(version)>=index
}
export function fieldsFor(version){
  if(since(version,'0.7'))return current
  if(since(version,'0.6'))return interactions
  if(since(version,'0.3'))return named
  return since(version,'0.2')?conversation:original
}
const d2Keywords=new Set(['label','icon','shape','layout','style','tooltip','link','near','width','height','direction','class','constraint','grid-rows','grid-columns','top','left'])
const reservedMaps=['vars','classes','layers','steps','scenarios','style','label','source-arrowhead','target-arrowhead']
// Top-level record maps, active from 0.2. `label` is the model key of the D2 label.
const records={
  decisions:{kind:'decision',label:'title',missing:'missing-title',statuses:['proposed','agreed','rejected','superseded'],
    fields:['status','on','owner','date','rationale','rule','supersedes']},
  questions:{kind:'question',label:'text',missing:'missing-text',statuses:['open','answered','dropped'],defaultStatus:'open',
    fields:['status','on','owner','due','answer','rule','decision']}
}
const blockFields=['rationale','answer'],dateFields=['date','due']
const guidanceIds=new Set([...checks,...modelChecks,...patterns,...dependencyRules].map(rule=>rule.id))

// Bound both parsing and expansion (one long scope or annotation can be
// repeated across thousands of short edges in the serialized model).
const maxDepth=128,maxItems=100_000,maxSource=4*1024*1024,maxExpansion=16*1024*1024

// Read only structural punctuation. Keep source offsets so ordinary D2 never
// goes through a formatter, including quoted keys, comments and code blocks.
function parse(text){
  const root=[],stack=[root],comments=[],lines=[0]
  let version=versions[0]
  for(let i=0;i<text.length;i++)if(text[i]==='\n')lines.push(i+1)
  let start=0,colon=-1,arrows=[],arrayDepth=0,items=0,tokenStart=true,indexed=false,wildcard=false
  function line(i){
    let lo=0,hi=lines.length
    while(lo<hi){
      const mid=(lo+hi)>>>1
      if(lines[mid]<=i)lo=mid+1
      else hi=mid
    }
    return lo
  }
  function fail(i,message){
    throw new SyntaxError(`Line ${line(i)}: ${message}`)
  }
  function finish(end){
    const key=text.slice(start,colon<0?end:colon).trim()
    const entry={start,end,key,keyEnd:colon<0?end:colon,arrows,indexed,wildcard,value:colon<0?null:text.slice(colon+1,end).trim()}
    if(key&&++items>maxItems)fail(start,'Too many AzWeave entries.')
    if(key)stack.at(-1).push(entry)
    colon=-1
    arrows=[]
    indexed=false
    wildcard=false
    tokenStart=true
    start=end+1
    return entry
  }
  for(let i=0;i<text.length;i++){
    const c=text[i]
    if(/\s/.test(c)&&c!=='\n')continue
    const first=tokenStart
    tokenStart=false
    if(c==='\\'){i++;continue}
    if(first&&text.startsWith('"""',i)){
      const close=text.indexOf('"""',i+3)
      if(close<0)fail(i,'Close the block comment with """.')
      if(!arrayDepth)finish(i)
      if(++items>maxItems)fail(i,'Too many AzWeave entries.')
      comments.push([i,close+3])
      i=close+2
      if(!arrayDepth)start=i+1
    }else if(c==='#'){
      if(!arrayDepth)finish(i)
      const nl=text.indexOf('\n',i)
      const end=nl<0?text.length:nl
      if(++items>maxItems)fail(i,'Too many AzWeave entries.')
      comments.push([i,end])
      if(!arrayDepth&&stack.length===1&&!root.length){
        const header=text.slice(i,end).trimEnd()
        if(versionHeader.test(header)){
          version=header.match(/^#\s*azweave:\s*(\S+)$/i)?.[1]
          if(!versions.includes(version))
            fail(i,`Unsupported AzWeave version or malformed header. Use # azweave: ${versions.slice(0,-1).join(', ')} or ${versions.at(-1)}.`)
        }
      }
      if(!arrayDepth)start=end+1
      i=end
      tokenStart=true
    }else if((c==='"'||c==="'")&&first){
      const at=i
      while(++i<text.length){
        if(c==='"'&&text[i]==='\\'){i++;continue}
        if(text[i]===c){
          if(c==="'"&&text[i+1]===c){i++;continue}
          break
        }
      }
      if(i>=text.length)fail(at,`Close the ${c} string.`)
    }else if(c==='|'&&colon>=0&&first){
      const [,fence,tag]=text.slice(i).match(/^\|([^\s\p{L}\p{Nd}_]*)(\S*)/u)
      const terminator=fence+'|'
      const close=text.indexOf(terminator,i+1+fence.length+tag.length)
      if(close<0)fail(i,`Close the block string with ${terminator}.`)
      i=close+fence.length-1
    }else if(c==='$'&&text[i+1]==='{'){
      const close=text.indexOf('}',i+2)
      if(close<0)fail(i,'Close the variable reference with }.')
      i=close
    }else if(c==='['&&colon>=0&&first){
      if(++arrayDepth>maxDepth)fail(i,'Array nesting is too deep.')
      tokenStart=true
    }else if(c===']'&&arrayDepth)arrayDepth--
    else if(arrayDepth)tokenStart=c===';'||c==='\n'||c===':'
    else if(c===':'&&colon<0){colon=i;tokenStart=true}
    else if(c==='.'&&colon<0)tokenStart=true
    else if(c==='('&&colon<0&&first)indexed=true
    else if(c==='*'&&colon<0)wildcard=true
    else if(c==='\n'||c===';')finish(i)
    else if(c==='{'){
      const entry=finish(i)
      if(!entry.key)fail(i,'Give this map a D2 key.')
      if(stack.length>maxDepth)fail(i,'Map nesting is too deep.')
      entry.children=[]
      entry.open=i
      stack.push(entry.children)
    }else if(c==='}'){
      finish(i)
      if(stack.length===1)fail(i,'Unexpected closing brace.')
      stack.pop()
      stack.at(-1).at(-1).end=i+1
    }else if(colon<0&&(c==='-'||c==='<')){
      const arrow=text.slice(i).match(/^(?:<-*>?|-+>|--+)/)?.[0]
      if(arrow){
        if(++items>maxItems)fail(i,'Too many AzWeave connections.')
        const left=arrow.startsWith('<'),right=arrow.endsWith('>')
        arrows.push([i,i+arrow.length,left?(right?'<->':'<-'):(right?'->':'--')])
        tokenStart=true
        i+=arrow.length-1
      }
    }
  }
  if(arrayDepth)fail(start,'Close the array with ].')
  finish(text.length)
  if(stack.length>1)fail(stack.at(-2).at(-1).start,'Close this map with }.')
  return {root,comments,version,line}
}

// Damerau–Levenshtein, including transpositions followed by another edit.
// Only compare keys within two characters of a known field to bound the matrix.
function distance(a,b){
  const rows=[Array.from({length:b.length+1},(_,j)=>j)],last=new Map()
  for(let i=1;i<=a.length;i++){
    const row=[i],previous=rows[i-1]
    let match=0
    for(let j=1;j<=b.length;j++){
      const same=a[i-1]===b[j-1],at=last.get(b[j-1])
      row[j]=Math.min(previous[j]+1,row[j-1]+1,previous[j-1]+(same?0:1))
      if(at&&match)row[j]=Math.min(row[j],rows[at-1][match-1]+(i-at)+(j-match)-1)
      if(same)match=j
    }
    rows.push(row)
    last.set(a[i-1],i)
  }
  return rows[a.length][b.length]
}

function suggestField({key,value,children},fields){
  if(children||!value||/^(null$|\[|\|)/.test(value)||key.length<4||d2Keywords.has(key)||key.startsWith('style.'))return
  let best,score=3
  for(const field of fields){
    if(Math.abs(key.length-field.length)>=score)continue
    const d=distance(key,field)
    if(!d)return
    if(d<score){best=field;score=d}
  }
  return best
}

function unescapeD2(raw){
  return raw.replace(/\\(\r?\n[ \t]*|.)/g,(_,c)=>{
    if(c.includes('\n'))return ''
    return c==='n'?'\n':c==='t'?'\t':c==='r'?'\r':c
  })
}

function scalar(raw){
  if(!raw)return ''
  if(raw.startsWith('"'))return unescapeD2(raw.slice(1,-1))
  if(raw.startsWith("'"))return raw.slice(1,-1).replaceAll("''","'")
  return raw
}

export const classifications=['public','internal','confidential','restricted']
const durations=['recovery-time','recovery-point','latency']
const duration=/^(?:0|(?:\d+(?:\.\d+)?\s*(?:ms|s|m|h|d|seconds?|minutes?|hours?|days?)\s*)+|PT(?:\d+[HMS])+)$/i
function validate(key,value){
  if((accessFields.includes(key)||key==='action')&&!validOperationId(value))
    return 'use one lowercase ID of 1–64 letters, digits or hyphens starting with a letter'
  if(key==='interaction'&&!interactionValues.includes(value))return `use one of ${interactionValues.join(', ')}`
  if(key==='delivery'&&!deliveryValues.includes(value))return `use one of ${deliveryValues.join(', ')}`
  if(key==='operation'&&!validOperationId(value))
    return 'use an operation ID of 1–64 lowercase letters, digits and hyphens starting with a letter, e.g. write-order'
  if(typeof value!=='string'||!value.trim()||/^(null$|\[)/.test(value)||(value.startsWith('|')&&!blockFields.includes(key)))return 'provide a non-empty scalar value'
  if(key==='availability'&&(!/^\d+(?:\.\d+)?%?$/.test(value)||parseFloat(value)>100))
    return 'use a percentage from 0 to 100, e.g. 99.95%'
  if(durations.includes(key)&&(!duration.test(value)||key!=='latency'&&/ms/i.test(value)))
    return key==='latency'?'use a duration such as 200ms or 1s':'use a duration such as 15m, 4h or PT1H'
  if(key==='throughput'&&!/^\d+(?:\.\d+)?\s*\/\s*[smh]$/.test(value))
    return 'use a rate per second, minute or hour, e.g. 500/s, 30/m or 1.5/h'
  if(key==='data'&&!classifications.includes(value))return `use one of ${classifications.join(', ')}`
  if(key==='address-space'){
    const match=value.match(/^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/)
    if(!match||match[1].split('.').some(n=>Number(n)>255)||Number(match[2])>32)
      return 'use an IPv4 CIDR such as 10.0.0.0/16'
  }
}

// Delivery is declared intent. The protocol and service type imply no default.
export function interactionIssue(connection){
  if(!connection||!interactionFields.some(key=>Object.hasOwn(connection,key)))return
  if(!['->','<-'].includes(connection.arrow))return 'Use one explicit directed connection (-> or <-) for interaction and delivery.'
  for(const key of interactionFields){
    if(!Object.hasOwn(connection,key))continue
    const issue=validate(key,connection[key])
    if(issue)return `${key}: ${issue}.`
  }
  if(connection.delivery&&!['event','batch'].includes(connection.interaction))
    return 'delivery requires interaction: event or interaction: batch on the same connection.'
}

// Recovery goals retain their original units; only latency accepts ms.
export function durationSeconds(value,goal='latency'){
  if(typeof value!=='string'||!durations.includes(goal)||validate(goal,value))return null
  const units={s:1,m:60,h:3600,d:86400}
  let total=0
  for(const [,amount,unit] of value.matchAll(/(\d+(?:\.\d+)?)\s*(ms|[a-z])/gi))
    total+=unit.length===2?amount/1000:amount*units[unit.toLowerCase()]
  return total
}

// Block string body without its fence and tag, dedented like D2.
function block(raw){
  const [open,fence]=raw.match(/^\|([^\s\p{L}\p{Nd}_]*)\S*/u)
  const lines=raw.slice(open.length,raw.indexOf(fence+'|',open.length)).split(/\r?\n/)
  const indent=Math.min(...lines.filter(line=>line.trim()).map(line=>line.search(/\S/)))
  return lines.map(line=>line.slice(indent)).join('\n').trim()
}

export function isDate(value){
  if(typeof value!=='string')return false
  const time=/^\d{4}-\d\d-\d\d$/.test(value)?Date.parse(value+'T00:00:00Z'):NaN
  return !Number.isNaN(time)&&new Date(time).toISOString().startsWith(value)
}

// A record target is one node key or one directed connection, in D2 key syntax.
function readTarget(value){
  let parsed
  try{parsed=parse(value)}catch{return}
  const [entry,...rest]=parsed.root
  if(!entry||rest.length||parsed.comments.length||entry.value!==null||entry.children||entry.indexed)return
  const {arrows:[arrow,...chain]}=entry
  if(!arrow)return [entry.key]
  if(chain.length||arrow[2]!=='->')return
  const ends=[value.slice(entry.start,arrow[0]).trim(),value.slice(arrow[1],entry.keyEnd).trim()]
  if(ends.every(Boolean))return ends
}

// Match a new question to the same service as the compiled record, even
// when its author changes the case or adds optional D2 quotes to a key.
export function targetService(model,value){
  if(since(model.version,'0.3')&&value?.startsWith('operation:')){
    const operation=value.slice('operation:'.length)
    const caller=model.connections.find(c=>c.operation===operation)?.src
    return model.services.find(s=>s.id===caller)
  }
  const [key]=readTarget(value)??[]
  if(!key)return
  const id=pathOf([],key).join('.').toLowerCase()
  return model.services.find(s=>s.id.toLowerCase()===id)
}

// D2 removes optional quotes from IDs, but quotes literal dots and other
// structural characters. Parent references pop segments, not whole maps.
function pathOf(scope,key){
  const path=scope.slice()
  let start=0,quote='',relative=true,first=true
  for(let i=0;i<=key.length;i++){
    const c=key[i]
    if(c==='\\'&&quote!=="'"){first=false;i++;continue}
    if(quote){
      if(c===quote){
        if(c==="'"&&key[i+1]===c)i++
        else quote=''
      }
    }else if(first&&(c==='"'||c==="'")){quote=c;first=false}
    else if(c==='.'||i===key.length){
      const raw=key.slice(start,i).trim()
      start=i+1
      first=true
      if(relative&&raw==='_'&&c==='.'){path.pop();continue}
      relative=false
      const name=/^["']/.test(raw)?scalar(raw):unescapeD2(raw)
      const quoted=/[.#:;()[\]{}<>|*@&\\'"\n]|--|-$|^\s|\s$/.test(name)
      if(name.includes('"')&&!name.includes('\n'))path.push(`'${name.replaceAll("'","''")}'`)
      else path.push(quoted?JSON.stringify(name):name)
      if(path.length>maxDepth)throw new SyntaxError('AzWeave path nesting is too deep.')
    }else if(!/\s/.test(c))first=false
  }
  return path
}

// Validate the same ordered path for compiled source and imported contracts.
// A repeated operation is valid when the path actually returns to its caller.
export function journeyIssue(journey,operationsById){
  const {id,title,steps}=journey??{}
  if(!validOperationId(id))return `Invalid journey ID "${typeof id==='string'?id:''}". Use 1–64 lowercase letters, digits and hyphens starting with a letter.`
  const name=`Journey "${id}"`
  if(typeof title!=='string'||!title.trim()||title!==title.trim())return `${name}: give the journey a nonempty title.`
  if(!Array.isArray(steps)||!steps.length)return `${name}: provide steps in order, e.g. steps: "submit-order, write-order".`
  if(steps.length>maxJourneySteps)return `${name}, step ${maxJourneySteps+1}: a journey can contain at most ${maxJourneySteps} steps.`
  let previous
  for(const [i,operation] of steps.entries()){
    const where=`${name}, step ${i+1}`
    if(!validOperationId(operation))return `${where}: use a valid operation ID, e.g. write-order.`
    const call=operationsById instanceof Map&&operationsById.get(operation)
    if(typeof call?.src!=='string'||typeof call.dst!=='string')return `${where}: unknown operation "${operation}". Declare it on a directed connection.`
    if(previous&&previous.dst!==call.src)
      return `${where}: "${steps[i-1]}" ends at "${previous.dst}" but "${operation}" starts at "${call.src}".`
    previous=call
  }
}

// Compare decimal targets without rounding a fraction of a second to a
// floating-point number of milliseconds. Keep the original units in the model.
function decimalKey(value,shift=0){
  const [whole,part='']=value.split('.')
  const digits=(whole+part).replace(/^0+/,'')
  let end=digits.length
  while(end&&digits[end-1]==='0')end--
  return digits.slice(0,end)+'e'+(shift-part.length+digits.length-end)
}

// One validator per model, shared with contract verification. Check all
// scopes against declarations, never labels or implicit D2 nodes.
export function objectiveValidator(model){
  const services=new Set(model.services.map(s=>s.id)),journeys=new Set((model.journeys??[]).map(j=>j.id))
  const ids=new Set(),targets=new Map()
  return (objective,issue=(_,message)=>message)=>{
    const {id,on,latency,percentile,window}=objective??{}
    if(!validOperationId(id))return issue('id',`Invalid objective ID "${typeof id==='string'?id:''}". Use 1–64 lowercase letters, digits and hyphens starting with a letter.`)
    if(ids.has(id))return issue('id',`Duplicate objective "${id}". Give each objective a unique ID.`)
    const name=`Objective "${id}"`
    const keys=on&&typeof on==='object'?Object.keys(on):[]
    const [kind]=keys
    if(keys.length!==1||!['service','journey'].includes(kind)||typeof on[kind]!=='string'||!on[kind])
      return issue('on',`${name}: use on: "service:cloud.api" or on: "journey:checkout".`)
    if(!(kind==='service'?services:journeys).has(on[kind]))
      return issue('on',`${name}: unknown ${kind} "${on[kind]}". Use the exact declared ID.`)
    const limit=typeof latency==='string'&&latency.match(/^(\d+(?:\.\d+)?)(ms|s)$/)
    if(!limit||!/[1-9]/.test(limit[1]))
      return issue('latency',`${name}: latency must be positive in ms or s, e.g. 250ms.`)
    if(typeof percentile!=='string'||!/^p(?:[1-9]\d?(?:\.\d+)?|100(?:\.0+)?)$/.test(percentile))
      return issue('percentile',`${name}: percentile must be p1 through p100, e.g. p99.9.`)
    const period=typeof window==='string'&&window.match(/^(\d+)([mhd])$/)
    const minutes=period&&Number(period[1])*({m:1,h:60,d:1440})[period[2]]
    if(!Number.isSafeInteger(minutes)||minutes<1)
      return issue('window',`${name}: window must be positive whole minutes, hours or days, e.g. 30d.`)
    const key=JSON.stringify([kind,on[kind],decimalKey(percentile.slice(1)),minutes])
    const value=decimalKey(limit[1],limit[2]==='s'?3:0)
    const prior=targets.get(key)
    if(prior&&prior.value!==value)
      return issue('latency',`${name}: latency conflicts with "${prior.id}" for the same scope, percentile and window.`)
    ids.add(id)
    if(!prior)targets.set(key,{id,value})
  }
}

// Process fallback chains from the terminal journey back to callers. An
// operation used anywhere on the active fallback path cannot be its trigger.
// The explicit stack keeps long paths safe and visits each journey once.
function failureIssue(journeys,fail){
  if(!journeys.some(j=>failureFields.some(key=>Object.hasOwn(j,key))))return
  const byId=new Map(journeys.map(j=>[j.id,j])),callers=new Map(),stack=[]
  for(const journey of journeys){
    const {id,steps,'failure-point':point,'on-failure':mode,fallback}=journey
    const error=(key,message)=>fail(journey,key,`Journey "${id}": ${message}`)
    if(Object.hasOwn(journey,'failure-point')||Object.hasOwn(journey,'on-failure')){
      if(!validOperationId(point)||!steps.includes(point))
        return error(Object.hasOwn(journey,'failure-point')?'failure-point':'on-failure','failure-point must name one operation in steps.')
      if(!['stop','degrade'].includes(mode))
        return error(Object.hasOwn(journey,'on-failure')?'on-failure':'failure-point','use on-failure: stop or on-failure: degrade with the failure-point.')
    }
    if(!Object.hasOwn(journey,'fallback')){stack.push({journey});continue}
    if(mode!=='degrade')return error('fallback','fallback requires on-failure: degrade.')
    if(!validOperationId(fallback)||!byId.has(fallback))
      return error('fallback',`unknown fallback journey "${typeof fallback==='string'?fallback:''}". Use a declared journey ID.`)
    if(!callers.has(fallback))callers.set(fallback,[])
    callers.get(fallback).push(journey)
  }
  const active=new Map()
  while(stack.length){
    const {journey,leaving}=stack.pop()
    const point=journey['failure-point']
    if(!leaving){
      if(active.get(point))return fail(journey,'fallback',`Journey "${journey.id}": fallback still uses failed operation "${point}".`)
      byId.delete(journey.id)
      stack.push({journey,leaving:true})
      for(const caller of callers.get(journey.id)??[])stack.push({journey:caller})
    }
    for(const step of journey.steps)active.set(step,(active.get(step)??0)+(leaving?-1:1))
  }
  if(byId.size){
    const journey=byId.values().next().value
    return fail(journey,'fallback',`Journey "${journey.id}": fallback leads to a cycle. Choose a path that terminates.`)
  }
}

// Shared with contract import after validating base connection and journey
// shapes. Source locations belong to the compiler, never the records.
export function intentIssue(model,fail=(_,key,message)=>message){
  const assets=new Map(),assumptions=new Set()
  const decisions=new Set((model.decisions??[]).map(d=>d.id)),services=new Set(model.services.map(s=>s.id))
  for(const [name,index] of [['assets',assets],['assumptions',assumptions]]){
    if(model[name]===undefined)continue
    if(!Array.isArray(model[name])||!model[name].length)return `Expected a nonempty array of ${name}.`
    const kind=name==='assets'?'Asset':'Assumption'
    for(const item of model[name]){
      const {id,title}=item??{}
      if(!validOperationId(id))return fail(item,'id',`Invalid ${kind.toLowerCase()} ID. Use a lowercase ID starting with a letter.`)
      if(index.has(id))return fail(item,'id',`Duplicate ${kind.toLowerCase()} "${id}". Give each a unique ID.`)
      const error=(key,message)=>fail(item,key,`${kind} "${id}": ${message}`)
      if(typeof title!=='string'||!title.trim()||title!==title.trim())return error('title','give it a nonempty title.')
      if(name==='assets'){
        if(!classifications.includes(item.classification))return error('classification',`classification must be one of ${classifications.join(', ')}.`)
        if(Object.hasOwn(item,'retention')&&(typeof item.retention!=='string'||!/^[1-9]\d{0,4}d$/.test(item.retention)||parseInt(item.retention,10)>36500))
          return error('retention','retention must be whole days from 1d through 36500d.')
        assets.set(id,item)
      }else{
        if(!['pending','confirmed','rejected'].includes(item.status))return error('status','use status pending, confirmed or rejected.')
        if(Object.hasOwn(item,'owner')&&(typeof item.owner!=='string'||!item.owner.trim()))return error('owner','provide a nonempty owner.')
        if(Object.hasOwn(item,'due')&&(typeof item.due!=='string'||!isDate(item.due)))return error('due','use a real YYYY-MM-DD due date.')
        if(!Array.isArray(item.decisions)||new Set(item.decisions).size!==item.decisions.length)
          return error('decisions','list each decision ID only once.')
        for(const ref of item.decisions)if(typeof ref!=='string'||!decisions.has(ref))
          return error('decisions',`unknown decision "${typeof ref==='string'?ref:''}". Use existing decision IDs.`)
        assumptions.add(id)
      }
    }
  }
  for(const connection of model.connections){
    const has=key=>Object.hasOwn(connection,key)
    const field=intentFields.find(has)
    if(!field)continue
    if(!validOperationId(connection.operation)||!['->','<-'].includes(connection.arrow))
      return fail(connection,field,`${field} requires a named directed connection. Declare operation: on this connection.`)
    const error=(key,message)=>fail(connection,key,`Operation "${connection.operation}": ${message}`)
    for(const key of accessFields){
      if(!has(key))continue
      const asset=assets.get(connection[key])
      if(!asset)return error(key,`${key} references an unknown asset "${typeof connection[key]==='string'?connection[key]:''}". Use one declared asset ID.`)
      if(has('data')&&connection.data!==asset.classification)
        return error(key,`${key} "${asset.id}" has classification ${asset.classification}, which conflicts with data on this connection.`)
    }
    const permission=permissionFields.find(has)
    if(permission){
      if(!permissionFields.every(has))return error(permission,'declare principal, action and scope together.')
      if(!validOperationId(connection.action))return error('action','use one lowercase action ID, e.g. insert.')
      for(const key of ['principal','scope'])if(typeof connection[key]!=='string'||!connection[key].trim()||!services.has(connection[key]))
        return error(key,`${key} references an unknown service "${typeof connection[key]==='string'?connection[key]:''}". Use the exact declared service ID.`)
    }
  }
  return failureIssue(model.journeys??[],fail)
}

export function compileAzWeave(text){
  if(typeof text!=='string')throw new TypeError('AzWeave source must be a string.')
  if(text.length>maxSource)throw new RangeError('AzWeave source is too large.')
  const {root,comments,version,line}=parse(text)
  const {serviceFields,boundaryFields,edgeFields,goals}=fieldsFor(version)
  const operations=since(version,'0.3')?new Map():null
  const intent=since(version,'0.7'),locations=new Map()
  const directedFields=edgeFields.filter(key=>interactionFields.includes(key)||intentFields.includes(key))
  const semanticFields=[...new Set([...serviceFields,...boundaryFields,...edgeFields])]
  const model={version,catalog:catalogRevision,services:[],connections:[],boundaries:[],requirements:{}}
  const warnings=[],edits=[]
  // Source locations of semantic maps, for structured edits (azweave-edit.mjs).
  const declarations={maps:[],edges:[],requirements:[],targets:[]}
  if(since(version,'0.4'))declarations.journeys=[]
  if(since(version,'0.5'))declarations.objectives=[]
  if(intent)for(const name of Object.keys(intentRecords))declarations[name]=[]
  const serviceById=new Map(),boundaryById=new Map(),pendingIcons=new Map(),names=new Map(),drafts=new Map()
  let remaining=maxExpansion,hasRequirements=false,nameCount=0
  function charge(size){
    remaining-=size
    if(remaining<0)throw new RangeError('Expanded AzWeave model is too large.')
  }
  function resolve(scope,key){
    const path=pathOf(scope,key)
    charge(path.reduce((size,part)=>size+part.length+1,0))
    // Like D2, retain the first spelling of each key within its parent.
    let siblings=names
    for(let i=0;i<path.length;i++){
      const folded=path[i].toLowerCase()
      if(!siblings.has(folded)){
        if(++nameCount>maxItems)throw new RangeError('Too many AzWeave path segments.')
        siblings.set(folded,{name:path[i],children:new Map()})
      }
      const node=siblings.get(folded)
      path[i]=node.name
      siblings=node.children
    }
    return path
  }
  function warn(code,id,entry,message){
    charge(id.length+message.length)
    warnings.push({code,id,message:`Line ${line(entry.start)}: ${message}`})
  }
  function semanticError(entry,message){
    throw new SyntaxError(`Line ${line(entry.start)}: ${message}`)
  }
  function replace(entry,replacement=''){
    let {start,end}=entry
    while(start<end&&/\s/.test(text[start]))start++
    if(!replacement&&text[end]===';')end++
    // Preserve comments and line numbers even inside a removed requirements map.
    function change(until){
      for(const match of text.slice(start,until).matchAll(/[^\r\n]+/g)){
        const at=start+match.index
        if(edits.length>=maxItems)throw new RangeError('Too many AzWeave source edits.')
        edits.push({start:at,end:at+match[0].length,replacement})
        replacement=''
      }
    }
    if(entry.children){
      let commentIndex=0,hi=comments.length
      while(commentIndex<hi){
        const mid=(commentIndex+hi)>>>1
        if(comments[mid][0]<start)commentIndex=mid+1
        else hi=mid
      }
      while(commentIndex<comments.length){
        const [from,to]=comments[commentIndex]
        if(from>=end)break
        commentIndex++
        change(from)
        start=to
      }
    }
    change(end)
  }
  function merge(index,record,entry){
    const previous=index.get(record.id)
    if(previous){
      warn('duplicate-id',record.id,entry,`Repeated declaration of "${record.id}"; later fields override earlier values.`)
      Object.assign(previous,record)
    }else index.set(record.id,record)
  }
  function readFields(entries,keys,id,requirements=false){
    const fields=requirements?model.requirements:{},seen=new Set()
    for(const entry of entries){
      const {key}=entry
      if(!keys.includes(key)){
        if(!keys.length)continue
        const suggestion=suggestField(entry,requirements?goals:semanticFields)
        const hint=suggestion?` Did you mean "${suggestion}"?`:''
        if(requirements)warn('unknown-requirement',id,entry,`Unknown requirement "${key}". Use ${goals.join(', ')}.${hint}`)
        else if(suggestion)warn('unknown-field',id,entry,`"${key}" is not an AzWeave field and will render as a D2 child.${hint}`)
        continue
      }
      const value=scalar(entry.value)
      const issue=entry.children?'use a scalar instead of a map':validate(key,value)
      if(key==='operation'){
        if(issue)semanticError(entry,`operation: ${issue}.`)
        if(seen.has(key))semanticError(entry,'Declare only one operation ID per connection.')
        if(operations.has(value))semanticError(entry,`Duplicate operation "${value}". Give each operation a unique ID in this file.`)
      }
      if(directedFields.includes(key)){
        if(issue)semanticError(entry,`${key}: ${issue}.`)
        if(seen.has(key))semanticError(entry,`Declare only one ${key} per connection.`)
      }
      if(issue)warn('invalid-field',id,entry,`${key}: ${issue}.`)
      if(seen.has(key))warn('duplicate-field',id,entry,`Keep only one ${key}; the last value wins.`)
      seen.add(key)
      // Invalid classifications and performance targets must not enter review
      // or leave an earlier value in effect.
      if(issue&&['data','latency','throughput'].includes(key))delete fields[key]
      else fields[key]=value
      if(!requirements&&key!=='service')replace(entry)
    }
    return fields
  }
  // Collect drafts only. Targets and cross-references resolve after the walk,
  // so a record above the diagram cannot decide the spelling of a shape ID.
  function readRecords(entry,{kind,missing,fields,statuses,defaultStatus}){
    if(!drafts.has(entry.key))drafts.set(entry.key,new Map())
    const index=drafts.get(entry.key)
    for(const item of entry.children){
      const id=item.key
      if(!/^[a-z0-9-]+$/.test(id)){
        warn('invalid-field',id,item,`Use a ${kind} ID of lowercase letters, digits and hyphens, e.g. sql-auth: "Text" {...}.`)
        continue
      }
      const text=item.value?.startsWith('|')?'':scalar(item.value).trim(),values={}
      if(!text)warn(missing,id,item,`Give ${kind} "${id}" its text as the label, e.g. ${id}: "Text" {...}.`)
      for(const field of item.children||[]){
        const name=field.key
        if(!fields.includes(name)){
          const suggestion=suggestField(field,fields)
          warn('unknown-field',id,field,`"${name}" is not a ${kind} field and is ignored. Use ${fields.join(', ')}.${suggestion?` Did you mean "${suggestion}"?`:''}`)
          continue
        }
        if(Object.hasOwn(values,name))warn('duplicate-field',id,field,`Keep only one ${name}; the last value wins.`)
        delete values[name]
        const fenced=field.value?.startsWith('|')
        let issue=field.children?'use a scalar instead of a map':validate(name,fenced?field.value:scalar(field.value))
        let value=issue?'':fenced?block(field.value):scalar(field.value)
        if(!issue&&!value.trim())issue='provide a non-empty scalar value'
        else if(!issue&&name==='status'&&!statuses.includes(value))issue=`use one of ${statuses.join(', ')}`
        else if(!issue&&dateFields.includes(name)&&!isDate(value))issue='use a date as YYYY-MM-DD, e.g. 2026-12-10'
        else if(operations&&name==='on'&&/^operation\s*:/.test(value)){
          const problem=validate('operation',value.slice('operation:'.length))
          if(problem)semanticError(field,`on: ${problem}.`)
        }else if(!issue&&name==='on'&&!(value=readTarget(value)))issue='use a node ID or one connection such as "api -> db"'
        if(issue){
          warn('invalid-field',id,field,`${name}: ${issue}.`)
          continue
        }
        if(name==='rule'&&!guidanceIds.has(value))
          warn('unknown-rule',id,field,`Unknown guidance ID "${value}". Search architecture_guidance or Intelligence → Guidance for rule IDs.`)
        charge(value.length)
        values[name]={value,field}
      }
      if(!values.status){
        if(defaultStatus)values.status={value:defaultStatus}
        else if(!item.children?.some(field=>field.key==='status'))warn('invalid-field',id,item,`status: use one of ${statuses.join(', ')}.`)
      }
      if(index.has(id))warn(`duplicate-${kind}`,id,item,`Repeated ${kind} "${id}"; the last one wins.`)
      index.delete(id)
      charge(id.length+text.length)
      index.set(id,{text,values,line:line(item.start)})
    }
  }
  // A semantic-looking scalar can be ordinary D2. Leave it in place and
  // explain where the author can declare the fact in the base model.
  function checkScope(entry,context){
    const {key,value,children,arrows,indexed}=entry
    const field=key.slice(key.lastIndexOf('.')+1).trim()
    if(!children&&value!==null&&(!arrows.length||indexed)&&(semanticFields.includes(field)||goals.includes(field))){
      const where=edgeFields.includes(field)?'an explicit connection':goals.includes(field)?'the top-level requirements map':
        boundaryFields.includes(field)?(serviceFields.includes(field)?'a service or boundary map':'a boundary map'):'a service map'
      warn('unsupported-scope',key,entry,`"${field}" ${context??'in this scope'} is outside the base model. Declare it directly in ${where} in the base diagram.`)
    }
    if(context)for(const child of children??[])checkScope(child,context)
  }
  const sequence=root.some(e=>e.key==='layout'&&e.value==='sequence'||e.key==='shape'&&e.value==='sequence-diagram')
  function walk(entries,scope,wildcardScope=false,edgeScope=scope){
    for(const entry of entries){
      const {key,children=[],arrows}=entry
      if(!scope.length&&entry.children&&(key==='objectives'&&declarations.objectives||intent&&Object.hasOwn(intentRecords,key))){
        if(entry.value)semanticError(entry,`Use ${key}: { ... } without a label.`)
        declarations[key].push(entry)
        replace(entry)
        continue
      }
      if(!scope.length&&key==='journeys'&&entry.children&&declarations.journeys){
        declarations.journeys.push(entry)
        replace(entry)
        continue
      }
      if(!scope.length&&key==='requirements'&&entry.children){
        if(hasRequirements)warn('duplicate-requirements',key,entry,'Use one requirements map; later fields override earlier values.')
        hasRequirements=true
        declarations.requirements.push(entry)
        readFields(children,goals,key,true)
        replace(entry)
        continue
      }
      if(!scope.length&&Object.hasOwn(records,key)&&entry.children&&since(version,'0.2')){
        readRecords(entry,records[key])
        replace(entry)
        continue
      }
      const prefix=key.split('.',1)[0].trim()
      if(operations&&arrows.length){
        if(entry.indexed||entry.wildcard||wildcardScope||arrows.length!==1||!['->','<-'].includes(arrows[0][2])){
          const field=children.find(c=>c.key==='operation'||directedFields.includes(c.key))
          const indexedField=entry.indexed&&directedFields.find(name=>name===key.slice(key.lastIndexOf('.')+1).trim())
          if(field||indexedField){
            const name=field?.key==='operation'?'an operation':field?.key||indexedField
            semanticError(field||entry,`Declare ${name} on one explicit directed connection (-> or <-), outside chains, wildcards and indexed overrides.`)
          }
        }
      }
      if(reservedMaps.includes(prefix)||entry.indexed){
        checkScope(entry,entry.indexed?'in an indexed override':`inside "${prefix}"`)
        continue
      }
      if(entry.wildcard&&(arrows.length||children.some(c=>semanticFields.includes(c.key)||c.arrows.length)))
        warn('unsupported-scope',key,entry,'The base model does not expand D2 wildcards. Declare each semantic node and connection explicitly.')
      checkScope(entry)
      if(arrows.length){
        let from=entry.start
        const endpoints=arrows.map(([at,after])=>{
          const name=text.slice(from,at).trim()
          from=after
          return resolve(edgeScope,name).join('.')
        })
        endpoints.push(resolve(edgeScope,text.slice(from,entry.keyEnd).trim()).join('.'))
        declarations.edges.push({endpoints,arrows:arrows.map(([,,arrow])=>arrow),entry,connection:model.connections.length})
        const fields=readFields(children,edgeFields,key)
        if(fields.delivery){
          const issue=interactionIssue({arrow:arrows[0][2],...fields})
          if(issue)semanticError(children.find(child=>child.key==='delivery'),issue)
        }
        charge(arrows.length*Object.values(fields).reduce((size,value)=>size+value.length,0))
        for(const [i,[,,arrow]] of arrows.entries()){
          const [src,dst]=arrow==='<-'?[endpoints[i+1],endpoints[i]]:[endpoints[i],endpoints[i+1]]
          const connection={src,dst,arrow,...fields}
          if(intent&&intentFields.some(key=>Object.hasOwn(fields,key))){
            locations.set(connection,entry)
            for(const child of children){
              if(child.key==='principal'||child.key==='scope')declarations.targets.push({entry:child,on:{node:fields[child.key]}})
            }
          }
          model.connections.push(connection)
          if(connection.operation)operations.set(connection.operation,connection)
        }
        continue
      }
      const path=resolve(scope,key)
      if(!children.length)continue
      const id=path.join('.')
      const serviceKeys=children.filter(child=>child.key==='service')
      const service=serviceKeys.some(child=>!child.children&&child.value!==null)
      const boundary=children.some(child=>child.key==='boundary'&&!child.children&&child.value!==null)
      declarations.maps.push({id,entry,service,boundary})
      const keys=[...(service?serviceFields:[]),...(boundary?boundaryFields:[])]
      const fields=readFields(children,keys,id)
      const select=keys=>Object.fromEntries(Object.entries(fields).filter(([key])=>keys.includes(key)))
      if(service){
        const {entry:known,resourceType=null,candidates,suggestion}=resolveService(fields.service)
        const icon=known?.icon??null,at=serviceKeys.at(-1)
        if(candidates?.length>1)warn('shared-resource-type',id,at,`${resourceType} is used by ${candidates.join(', ')}. Use one of these catalog IDs for an icon and review rules.`)
        else if(candidates?.length&&!known)warn('shared-resource-type',id,at,`${resourceType} is also used by products outside the catalog. Use ${candidates[0]} if that is the intended product, for an icon and review rules.`)
        else if(known&&resourceType&&fields.service.includes('/'))warn('catalog-service',id,at,`${resourceType} is the resource type of ${known.service}; prefer service: ${known.service}.`)
        else if(known&&known.service!==fields.service)warn('alias-service',id,at,`"${fields.service}" is an alias; prefer ${known.service}.`)
        else if(!known&&!resourceType)warn('unknown-service',id,at,`Unknown service "${fields.service}". `+(suggestion?`Did you mean ${suggestion}?`:
          `Use a catalog ID such as azure.app-service, or an Azure resource type such as Microsoft.Cache/redis.`))
        merge(serviceById,{id,...select(serviceFields),icon,catalogId:known?.service??null,resourceType},entry)
        if(pendingIcons.has(id))replace(pendingIcons.get(id))
        pendingIcons.delete(id)
        for(const declaration of serviceKeys.slice(0,-1))replace(declaration)
        if(icon&&!children.some(child=>child.key==='icon'))pendingIcons.set(id,serviceKeys.at(-1))
        else replace(serviceKeys.at(-1))
      }
      if(boundary)merge(boundaryById,{id,...select(boundaryFields)},entry)
      // Sequence edge groups organize messages. Participants still belong to the sequence.
      const group=sequence&&children.some(e=>e.key==='shape'&&e.value==='edge-group')
      walk(children.filter(child=>!keys.includes(child.key)),path,wildcardScope||entry.wildcard,group?edgeScope:path)
    }
  }
  walk(root,[])
  // Resolve forward references only once all directed calls are known.
  if(declarations.journeys?.length){
    const seen=new Set(),journeys=[]
    for(const map of declarations.journeys){
      for(const item of map.children){
        const id=item.key
        if(seen.has(id))semanticError(item,`Duplicate journey "${id}". Give each journey a unique ID in this file.`)
        seen.add(id)
        const title=/^(?:null$|\[|\|)/.test(item.value??'')?'':scalar(item.value).trim()
        let field
        const failure={}
        for(const child of item.children??[]){
          if(intent&&failureFields.includes(child.key)){
            if(child.children||Object.hasOwn(failure,child.key))semanticError(child,`Journey "${id}": provide one scalar value for ${child.key}.`)
            failure[child.key]=scalar(child.value)
            continue
          }
          if(child.key!=='steps')semanticError(child,`Journey "${id}": unknown field "${child.key}". Use steps.`)
          if(field)semanticError(child,`Journey "${id}": declare steps only once.`)
          field=child
        }
        const list=field?.children?'':scalar(field?.value).trim()
        const steps=list?list.split(',',maxJourneySteps+1).map(step=>step.trim()):[]
        const journey={id,title,steps,...failure,line:line(item.start)}
        if(intent)locations.set(journey,item)
        const issue=journeyIssue(journey,operations)
        if(issue)semanticError(field&&title&&validOperationId(id)?field:item,issue)
        charge(id.length+title.length+list.length)
        journeys.push(journey)
      }
    }
    if(journeys.length)model.journeys=journeys
  }
  model.services=Array.from(serviceById.values())
  model.boundaries=Array.from(boundaryById.values())
  if(declarations.objectives?.length){
    const check=objectiveValidator(model),objectives=[]
    for(const map of declarations.objectives){
      for(const item of map.children){
        const id=item.key,fields=new Map()
        if(item.value)semanticError(item,`Objective "${id}": use a field map without a label.`)
        for(const child of item.children??[]){
          const key=child.key
          if(!['on','latency','percentile','window'].includes(key))
            semanticError(child,`Objective "${id}": unknown field "${key}". Use on, latency, percentile and window.`)
          if(fields.has(key)||child.children)semanticError(child,`Objective "${id}": provide one scalar value for ${key}.`)
          fields.set(key,child)
        }
        const value=key=>scalar(fields.get(key)?.value)
        const target=value('on'),scope=target.match(/^(journey|service):(.+)$/)
        const on=scope?{[scope[1]]:scope[2]}:{}
        const objective={id,on,latency:value('latency'),percentile:value('percentile'),window:value('window'),line:line(item.start)}
        check(objective,(field,message)=>semanticError(fields.get(field)??item,message))
        charge(id.length+target.length+objective.latency.length+objective.percentile.length+objective.window.length)
        if(on.service)declarations.targets.push({entry:fields.get('on'),on})
        objectives.push(objective)
      }
    }
    if(objectives.length)model.objectives=objectives
  }
  const known=(name,id)=>drafts.get(name)?.has(id)
  for(const name of Object.keys(records)){
    if(!drafts.has(name))continue
    const {kind,label,fields}=records[name]
    model[name]=Array.from(drafts.get(name),([id,{text,values,line}])=>{
      const record={id}
      if(text)record[label]=text
      for(const field of fields){
        if(!values[field])continue
        const {value}=values[field]
        if(field!=='on')record[field]=value
        else{
          if(typeof value==='string'){
            const operation=value.slice('operation:'.length)
            const connection=operations.get(operation)
            if(!connection)semanticError(values.on.field,`Unknown operation "${operation}". Declare operation: ${operation} on one directed connection.`)
            const {src,dst}=connection
            charge(src.length+dst.length)
            record.on={operation,src,dst}
          }else{
            const [src,dst]=value.map(end=>resolve([],end).join('.'))
            record.on=dst===undefined?{node:src}:{src,dst}
          }
          declarations.targets.push({entry:values.on.field,on:record.on})
        }
      }
      const {supersedes,decision,answer}=values
      if(supersedes&&!known('decisions',supersedes.value))
        warn('unknown-supersedes',id,supersedes.field,`No decision "${supersedes.value}" in this file for ${kind} "${id}" to supersede.`)
      if(decision&&!known('decisions',decision.value))
        warn('unknown-decision',id,decision.field,`No decision "${decision.value}" in this file. Record it under decisions or remove the reference.`)
      if(answer&&record.status!=='answered')
        warn('answer-without-status',id,answer.field,`${kind} "${id}" has an answer but is ${record.status}. Set status: answered.`)
      return {...record,line}
    })
  }
  if(intent){
    for(const [name,keys] of Object.entries(intentRecords)){
      const kind=name==='assets'?'Asset':'Assumption',items=[]
      for(const map of declarations[name]){
        for(const entry of map.children){
          const id=entry.key,title=/^(?:null$|\[|\|)/.test(entry.value??'')?'':scalar(entry.value).trim()
          const record={id,title}
          for(const child of entry.children??[]){
            const {key}=child
            if(!keys.includes(key))semanticError(child,`${kind} "${id}": unknown field "${key}". Use ${keys.join(', ')}.`)
            if(child.children||Object.hasOwn(record,key))semanticError(child,`${kind} "${id}": provide one scalar value for ${key}.`)
            const value=scalar(child.value)
            if(validate(key,value))semanticError(child,`${kind} "${id}": provide a nonempty scalar for ${key}.`)
            if(key==='decisions'){
              const refs=value.split(',',maxItems+1)
              if(refs.length>maxItems)semanticError(child,`Assumption "${id}": too many decision references.`)
              record.decisions=refs.map(ref=>ref.trim())
            }else record[key]=value
            charge(value.length)
          }
          if(name==='assumptions'){
            record.status??='pending'
            record.decisions??=[]
          }
          charge(id.length+title.length)
          locations.set(record,entry)
          items.push(record)
        }
      }
      if(items.length)model[name]=items
    }
    intentIssue(model,(record,key,message)=>{
      const item=locations.get(record)
      semanticError(item.children?.find(child=>child.key===key)??item,message)
    })
  }
  for(const [id,entry] of pendingIcons)replace(entry,`icon: "${serviceById.get(id).icon}"`)
  let output='',cursor=0
  for(const edit of edits.sort((a,b)=>a.start-b.start)){
    output+=text.slice(cursor,edit.start)
    edit.offset=output.length
    output+=edit.replacement
    cursor=edit.end
  }
  output+=text.slice(cursor)
  // UTF-16 offsets, like String.slice. Prefer the surviving token on the
  // right of a deletion; generated tokens point at their source declaration.
  function mapOffset(offset){
    if(!Number.isInteger(offset)||offset<0||offset>output.length)throw new RangeError('Invalid compiled offset.')
    let lo=0,hi=edits.length
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2)
      if(edits[mid].offset<=offset)lo=mid+1
      else hi=mid
    }
    if(!lo)return offset
    const edit=edits[lo-1]
    const delta=offset-edit.offset-edit.replacement.length
    return delta<0?edit.start:edit.end+delta
  }
  return {text:output,model,warnings,mapOffset,declarations}
}

// Formatting and layout previews move record lines without changing the design.
export const modelSignature=model=>JSON.stringify(model,(key,value)=>key==='line'?undefined:value)

// Internal: the parser and record tables for structured edits (azweave-records.mjs).
export {parse as parseAzWeave,records as recordMaps,scalar as readScalar,block as readBlock,validate as validateField}
