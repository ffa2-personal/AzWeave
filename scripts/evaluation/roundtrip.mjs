// Evaluation only: architecture source and round-trip integrity.
//
// Starts from the synthetic Fabrikam Field Service fixtures and drives the real
// code paths (the local MCP server over stdio in an isolated temporary library,
// plus the browser-safe core modules Studio shares) through nine transitions.
// For each transition and each of six properties it compares what went in with
// what came out and reports preserved, lost, changed, not-carried or untested.
//
// Nothing here is a product fix and no outcome is written by hand, except the
// rows marked untested, which name why they could not be observed.
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {decodeLink} from '../../src/core/studio-link.mjs'
import {stampCopy} from '../../src/core/studio-origin.mjs'
import {verifyContract} from '../../src/core/contract-verification.mjs'

export const properties=['identifiers','relationships','rationale','assumptions','decisionStatus','evidence']
const fixtures=new URL('../../test/fixtures/evaluation/roundtrip/',import.meta.url)
const fixture=name=>fs.readFileSync(new URL(name,fixtures),'utf8')
const stem='Fabrikam Field Service'
const asOf='2026-12-20T09:00:00Z'

// ---------------------------------------------------------------- facts
// A fact set holds one Map per property plus `extras` (labels, icons, service
// fields, goals, pins, comments) used only for the explicit loss lists. Keys are
// "kind|id". A property set to null means the format has no place for it.
const sorted=value=>Array.isArray(value)?value.map(sorted):value&&typeof value==='object'?
  Object.fromEntries(Object.keys(value).sort().map(key=>[key,sorted(value[key])])):value
const canon=value=>typeof value==='string'?value:JSON.stringify(sorted(value))
const empty=()=>({...Object.fromEntries(properties.map(p=>[p,new Map()])),extras:new Map()})
const describe=target=>target.node!==undefined?`node ${target.node}`:target.edge?`connection ${target.edge.src} -> ${target.edge.dst} [${target.edge.index??0}]`:
  target.decision!==undefined?`decision ${target.decision}`:target.question!==undefined?`question ${target.question}`:canon(target)
const without=(object,...keys)=>Object.fromEntries(Object.entries(object).filter(([key])=>!keys.includes(key)))

function topology(f,shapes,edges){
  const ids=new Set(shapes.map(s=>s.id))
  for(const s of shapes){
    f.identifiers.set('component|'+s.id,'1')
    const parts=s.id.split('.')
    let parent='(root)'
    for(let i=parts.length-1;i>0;i--)if(ids.has(parts.slice(0,i).join('.'))){parent=parts.slice(0,i).join('.');break}
    f.relationships.set('nesting|'+s.id,parent)
    if(s.label!==undefined)f.extras.set('component label|'+s.id,s.label)
    if(s.icon)f.extras.set('icon|'+s.id,s.icon)
    if(s.type&&s.type!=='rectangle')f.extras.set('shape type|'+s.id,s.type)
  }
  const seen=new Map()
  for(const e of edges){
    const pair=`${e.src} -> ${e.dst}`,index=seen.get(pair)??0
    seen.set(pair,index+1)
    const key=`${pair} [${index}]`
    f.identifiers.set('connection|'+key,'1')
    f.relationships.set('connection endpoints|'+key,`${e.src} ${e.arrow??(e.srcArrow==='none'&&e.dstArrow==='triangle'?'->':`${e.srcArrow}/${e.dstArrow}`)} ${e.dst}`)
    if(e.label!==undefined)f.relationships.set('connection label|'+key,e.label??'')
  }
  return f
}
function semantic(f,model){
  const seen=new Map()
  for(const c of model.connections??[]){
    const pair=`${c.src} -> ${c.dst}`,index=seen.get(pair)??0
    seen.set(pair,index+1)
    f.relationships.set(`connection fields|${pair} [${index}]`,canon(without(c,'src','dst','line')))
    if(c.operation)f.identifiers.set('operation|'+c.operation,'1')
  }
  for(const s of model.services??[])f.extras.set('service fields|'+s.id,canon(without(s,'id','line')))
  for(const b of model.boundaries??[])f.extras.set('boundary fields|'+b.id,canon(without(b,'id','line')))
  for(const [goal,value] of Object.entries(model.requirements??model.goals??{}))f.extras.set('workload goal|'+goal,canon(value?.value??value))
  for(const a of model.assets??[]){
    f.identifiers.set('asset|'+a.id,'1')
    f.extras.set('data asset|'+a.id,canon(without(a,'id','line')))
  }
  for(const j of model.journeys??[]){
    f.identifiers.set('journey|'+j.id,'1')
    f.relationships.set('journey steps|'+j.id,canon(without(j,'id','title','line')))
  }
  for(const o of model.objectives??[]){
    f.identifiers.set('objective|'+o.id,'1')
    f.relationships.set('objective scope|'+o.id,canon(without(o,'id','line')))
  }
  return f
}
function records(f,{decisions=[],questions=[],assumptions=[]}){
  for(const d of decisions){
    f.identifiers.set('decision|'+d.id,'1')
    f.decisionStatus.set('decision|'+d.id,d.status)
    if(d.on)f.relationships.set('decision target|'+d.id,canon(without(d.on,'line')))
    if(d.supersedes)f.relationships.set('decision supersedes|'+d.id,d.supersedes)
    if(d.rationale)f.rationale.set('decision rationale|'+d.id,d.rationale)
    f.extras.set('decision title|'+d.id,d.title)
  }
  for(const q of questions){
    f.identifiers.set('question|'+q.id,'1')
    f.decisionStatus.set('question|'+q.id,q.status)
    if(q.on)f.relationships.set('question target|'+q.id,canon(without(q.on,'line')))
    if(q.decision)f.relationships.set('question settled by|'+q.id,q.decision)
    if(q.answer)f.rationale.set('question answer|'+q.id,q.answer)
    f.extras.set('question text|'+q.id,q.text)
  }
  for(const a of assumptions){
    f.identifiers.set('assumption|'+a.id,'1')
    f.assumptions.set('assumption|'+a.id,canon(without(a,'id','line')))
  }
  return f
}
function evidenceOf(f,{requirements=[],links=[],checks=[],results=[],records:bundle=[],states={},coverage,blocking=[]}){
  for(const r of requirements)for(const field of ['statement','kind','priority','status','verification','acceptance','owner','goalRef'])
    if(r[field]!==undefined)f.evidence.set(`requirement ${field}|${r.id}`,r[field])
  for(const l of links){
    const key=`${l.requirement} → ${describe(l.target)}`
    f.evidence.set('requirement link|'+key,'1')
    if(l.resolved!==undefined)f.evidence.set('link resolution|'+key,l.resolved?'resolved':'unresolved')
  }
  for(const c of checks)f.evidence.set('check definition|'+c.id,canon({requirement:c.requirement,target:describe(c.target),field:c.field,op:c.op,expected:c.expected}))
  for(const r of results){
    if(r.basis==='observation'){
      f.evidence.set('observation outcome|'+r.requirement,r.outcome)
      f.evidence.set('observation measurement|'+r.requirement,String(r.observed??'none'))
    }else{
      f.evidence.set('check outcome|'+r.id,r.outcome)
      f.evidence.set('check observed value|'+r.id,canon(r.observed??'none'))
    }
  }
  for(const record of bundle){
    f.evidence.set('evidence record|'+record.id,canon(without(record,'id','designDigest')))
    if(states[record.id])f.evidence.set('evidence record state|'+record.id,states[record.id])
  }
  if(coverage)f.evidence.set('coverage|agreed mandatory requirements traced',`${coverage.traced}/${coverage.eligible}`)
  for(const id of blocking)f.evidence.set('blocking question|'+id,'1')
  return f
}
// What only the source text holds: comments, notes, links, pins.
function textual(f,text,comment='#'){
  const lines=text.split(/\r?\n/)
  lines.filter(line=>line.startsWith(comment+' ')&&!line.startsWith(comment+' @')&&!/^#\s*azweave\s*:/i.test(line))
    .forEach((line,i)=>f.extras.set('source comment|'+(i+1),line.slice(comment.length+1)))
  const meta=name=>lines.filter(line=>line.startsWith(`${comment} @${name} `)).map(line=>{try{return JSON.parse(line.slice(comment.length+name.length+3))}catch{return null}}).filter(Boolean)
  for(const ref of meta('ref'))f.extras.set('reference link|'+ref.title,canon(without(ref,'title')))
  for(const scenes of meta('story'))for(const scene of scenes){
    f.extras.set('story scene|'+scene.title,scene.caption??'')
    if(scene.notes)f.extras.set('presenter note|'+scene.title,scene.notes)
  }
  for(const pinned of meta('azweave'))for(const [id,position] of Object.entries(pinned.positions??{}))f.extras.set('manual position|'+id,canon(position))
  for(const name of ['layout','routing']){
    const found=lines.find(line=>line.startsWith(`${comment} @${name} `))
    if(found)f.extras.set('editor setting|'+name,found.split(' ')[2])
  }
  return f
}

// ---------------------------------------------------------------- comparison
const kindOf=key=>key.slice(0,key.indexOf('|'))
const group=keys=>{
  const kinds=new Map()
  for(const key of keys){
    const kind=kindOf(key)
    kinds.set(kind,[...(kinds.get(kind)??[]),key.slice(kind.length+1)])
  }
  return [...kinds].map(([kind,ids])=>`${kind} (${ids.length}): ${ids.join('; ')}`)
}
const brief=value=>value.length>90?value.slice(0,87)+'…':value
// A lost fact still counts as readable text when its prose appears verbatim, or, for a bare
// identifier, when a compound ID (with a hyphen or a dot) appears as a whole token. A plain word
// such as "dispatch" or a short value such as a status is never rescued.
const escaped=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const token=id=>new RegExp(`(?<![\\w.-])${escaped(id)}(?![\\w-]|\\.\\w)`)
const distinctive=(id,corpus)=>/^[\w.-]*[.-][\w.-]*$/.test(id)&&token(id).test(corpus)
const readable=(key,value,corpus)=>!corpus?false:value==='1'?distinctive(key.slice(key.indexOf('|')+1),corpus):
  value.length>=12&&/\s/.test(value)&&!/^[[{]/.test(value)&&(corpus.includes(value)||corpus.includes(JSON.stringify(value).slice(1,-1)))
// before/after: Map. map renames expected keys and values. intended: key → expected new value, or null when removed on purpose.
// Values of these kinds name other items by ID, so an ID map applies to them too. Labels and prose are left alone.
const namesIds=new Set(['nesting','connection endpoints','connection fields','decision target','question target','objective scope','reference link','attached documentation','check definition'])
function diff(before,after,{map=s=>s,intended=new Map(),corpus=''}={}){
  const lost=[],changed=[],textOnly=[],rewritten=[]
  for(const [key,value] of before){
    const next=map(key),want=intended.has(next)?intended.get(next):namesIds.has(kindOf(key))?map(value):value
    if(want===null)continue
    if(next!==key)rewritten.push(`${key.slice(key.indexOf('|')+1)} → ${next.slice(next.indexOf('|')+1)}`)
    if(!after.has(next)){
      if(readable(next,want,corpus))textOnly.push(next)
      else lost.push(key)
    }else if(after.get(next)!==want)changed.push(`${next}: ${brief(want)} → ${brief(after.get(next))}`)
  }
  const expected=new Set([...before.keys()].map(map))
  return {lost,changed,textOnly,rewritten,added:[...after.keys()].filter(key=>!expected.has(key)),total:before.size}
}
// One row per property. `declared` lets an edit transition say that rewritten IDs were asked for.
function compare(transition,label,before,after,options={}){
  const {corpus='',notes={},renamesIntended=false,intended={},unmapped=[]}=options
  const rows=[],detail={}
  for(const property of properties){
    const was=before[property],now=after[property]
    let observed,lost=[],changed=[],note=''
    if(was===null){
      observed='not-carried'
      note='The source format has no place for this, so there was nothing to carry.'
    }else if(now===null){
      const found=[...was].filter(([key,value])=>readable(key,value,corpus)).map(([key])=>key)
      if(!was.size){
        observed='not-carried'
        note='The target has no place for this and the source held none.'
      }else if(!found.length){
        observed='not-carried'
        lost=group([...was.keys()])
        note=`The target has no place for this. None of the ${was.size} source values appears in it, even as plain text.`
      }else{
        observed='changed'
        lost=group([...was.keys()].filter(key=>!found.includes(key)))
        changed=group(found).map(line=>'plain text only, no structure: '+line)
        note=`The target has no structured place for this. ${found.length} of ${was.size} source values appear as plain text.`
      }
    }else{
      const d=diff(was,now,{map:unmapped.includes(property)?undefined:options.map,intended:intended[property],corpus})
      detail[property]=d
      lost=group(d.lost)
      changed=[...d.changed,...group(d.textOnly).map(line=>'plain text only, no structure: '+line),
        ...(d.rewritten.length&&!renamesIntended?[property==='identifiers'?`identifiers rewritten (${d.rewritten.length}): ${d.rewritten.join('; ')}`:
          `${d.rewritten.length} facts are keyed by rewritten identifiers (listed under identifiers)`]:[])]
      observed=d.lost.length?'lost':changed.length?'changed':'preserved'
      note=!was.size?'The source held none, so nothing could be lost.':
        `${was.size-d.lost.length-d.changed.length-d.textOnly.length} of ${was.size} source facts carried unchanged${d.rewritten.length&&renamesIntended?` (${d.rewritten.length} follow the requested rename)`:''}.`+
        (d.added.length?` Added: ${group(d.added).join(' | ')}.`:'')
    }
    if(notes[property])note=(note+' '+notes[property]).trim()
    if(notes.all)note=(note+' '+notes.all).trim()
    rows.push({suite:'roundtrip',id:`${transition}.${property}`,transition:`${transition} ${label}`,property,observed,lost,changed,note})
  }
  return {rows,detail}
}
// Everything the source held that the target does not, by kind, for the explicit loss lists.
function losses(before,after,{map=s=>s,corpus='',unmapped=[]}={}){
  const out=[]
  for(const part of [...properties,'extras']){
    const was=before[part]
    if(!was?.size)continue
    const now=after[part]??new Map(),d=diff(was,now,{map:unmapped.includes(part)?undefined:map,corpus:''})
    const kinds=new Map()
    for(const key of was.keys()){
      const entry=kinds.get(kindOf(key))??{total:0,lost:[],changed:[],text:0}
      entry.total++
      kinds.set(kindOf(key),entry)
    }
    for(const key of d.lost){
      const entry=kinds.get(kindOf(key))
      entry.lost.push(key.slice(key.indexOf('|')+1))
      if(readable(key,was.get(key),corpus))entry.text++
    }
    for(const line of d.changed)kinds.get(kindOf(line)).changed.push(line.slice(line.indexOf('|')+1))
    for(const [kind,{total,lost,changed,text}] of kinds){
      if(lost.length)out.push(`${kind}: ${lost.length} of ${total} lost${text?` (${text} still readable as plain text)`:''} — ${lost.join('; ')}`)
      if(changed.length)out.push(`${kind}: ${changed.length} of ${total} changed — ${changed.join('; ')}`)
    }
    if(d.rewritten.length&&part==='identifiers')out.push(`identifiers rewritten: ${d.rewritten.length} — ${d.rewritten.join('; ')}`)
  }
  return out
}
const renamer=(from,to)=>text=>text.replace(new RegExp(`(?<![\\w.-])${from.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?![\\w-])`,'g'),to)
const mapper=ids=>{
  const pairs=Object.entries(ids).filter(([from,to])=>from!==to).sort((a,b)=>b[0].length-a[0].length)
  if(!pairs.length)return s=>s
  const pattern=new RegExp(`(?<![\\w.-])(${pairs.map(([from])=>from.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')})(?![\\w-]|\\.\\w)`,'g')
  return text=>text.replace(pattern,id=>ids[id])
}

// ---------------------------------------------------------------- harness
async function start(){
  const root=fs.mkdtempSync(join(tmpdir(),'azweave-roundtrip-')),dir=join(root,'library'),temp=join(root,'temp')
  fs.mkdirSync(dir)
  fs.mkdirSync(temp)
  const client=new Client({name:'roundtrip-evaluation',version:'1'})
  await client.connect(new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL('../../mcp.mjs',import.meta.url))],stderr:'ignore',
    env:{...process.env,AZWEAVE_DIR:dir,TMP:temp,TEMP:temp,TMPDIR:temp,HOME:temp,USERPROFILE:temp,AZWEAVE_STUDIO_URL:'http://127.0.0.1:9/',AZWEAVE_OPENER:JSON.stringify(['azweave-no-such-program'])}}))
  const call=async(name,args)=>{
    const result=await client.callTool({name,arguments:args})
    return result.isError?{error:result.content[0].text}:result.structuredContent
  }
  const must=async(name,args)=>{
    const result=await call(name,args)
    if(result.error)throw Error(`${name}: ${result.error}`)
    return result
  }
  const put=(name,text)=>fs.writeFileSync(join(dir,name),text)
  const close=async()=>{
    await client.close()
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5})
  }
  return {call,must,put,close,dir}
}

// Facts of a design as the product reads it. evidence is the user's bundle as it stands.
async function factsOf({call,must},{name,text,format,spec,evidence}){
  if(name){
    text=(await must('read_diagram',{name})).text
    format=/\.azweave$/.test(name)?'azweave':'d2'
  }
  const f=empty()
  if(format==='d2'){
    const {shapes,edges}=await must('validate_d2',{text})
    topology(f,shapes,edges)
    for(const property of properties.slice(2))f[property]=null
    return {...textual(f,text),text,format}
  }
  const {model,shapes,edges}=await must('compile_azweave',{text})
  records(semantic(topology(f,shapes,edges),model),model)
  let evaluation
  if(spec){
    evaluation=await must('evaluate_architecture',{text,format:'azweave',spec,...(evidence&&{evidence,asOf})})
    const results=[...evaluation.checks?.results??[],...evaluation.observations?.results??[]]
    const states=Object.fromEntries(results.flatMap(r=>r.evidenceRefs??[]).map(ref=>[ref.id,ref.state]))
    evidenceOf(f,{requirements:evaluation.requirements,links:evaluation.links,checks:spec.checks,results,records:evidence?.records,states,
      coverage:evaluation.coverage,blocking:spec.blockingQuestions})
  }
  if(name){
    const docs=await call('list_documentation',{name})
    for(const item of docs.items??[])f.extras.set('attached documentation|'+item.id,canon({target:item.target,resolved:item.resolved}))
  }
  const companion=!evaluation?'not evaluated':evaluation.evaluated?'evaluated':`not evaluated, the companion no longer reads against this design (${[...new Set(evaluation.diagnostics.map(d=>d.code))].join(', ')})`
  return {...textual(f,text),text,format,digest:evaluation?.report?.designDigest,companion}
}
// The contract as its own verifier reads it.
function contractFacts(contract){
  const {model,records:recorded,spec,traceability,report,brief}=verifyContract(contract)
  const f=empty()
  topology(f,model.nodes??traceability.components.map(c=>({id:c.id})),
    (model.edges??[]).map(e=>({src:e.src,dst:e.dst,label:e.label,arrow:e.direction})))
  semantic(f,model)
  records(f,{...recorded,assumptions:model.assumptions})
  const unresolved=new Set((traceability.unresolved??[]).map(l=>canon(l.target??l)))
  evidenceOf(f,{requirements:spec.requirements,links:traceability.links.map(l=>({...l,resolved:!unresolved.has(canon(l.target))})),checks:spec.checks,
    results:report.results,coverage:traceability.coverage,blocking:spec.blockingQuestions})
  return {...f,corpus:contract.entries.map(e=>e.text).join('\n'),model,brief}
}
// Spec Kit output: mapping.json plus the JSON lines and labelled lines of the two Markdown files.
function specKitFacts(output){
  const entry=path=>output.entries.find(e=>e.path===path).text
  const mapping=JSON.parse(entry('mapping.json')),context=entry('architecture-context.md')
  const f=empty(),objects=[],sections=new Map(),questions=[]
  // Walk the context: headings, fenced blocks, one JSON record per line inside a block.
  let heading='',fenced=false,block=[],pending=null
  for(const line of context.split('\n')){
    if(line.startsWith('#')&&!fenced)heading=line.replace(/^#+\s*/,'')
    if(line.startsWith('```')){
      if(fenced){
        const section=/^([a-z0-9-]+) · \S+ · \S+$/.exec(heading)
        if(section&&!sections.has(section[1]))sections.set(section[1],block)
        if(pending&&!block[0]?.startsWith('{')){questions.push({...pending,text:block.join('\n')});pending=null}
        block=[]
      }
      fenced=!fenced
      continue
    }
    if(!fenced)continue
    block.push(line)
    if(line.startsWith('{'))try{
      const value=JSON.parse(line)
      if(value.question!==undefined)pending={id:value.question,on:value.on,owner:value.owner,decision:value.decision,answer:value.answer,status:value.status??(/unresolved/i.test(heading)?'open':undefined)}
      else objects.push({heading:heading.toLowerCase(),value})
    }catch{/* prose */}
  }
  const of=test=>objects.filter(({heading,value})=>test(value,heading)).map(({value})=>value)
  const connections=of(v=>v.src!==undefined&&v.dst!==undefined&&v.arrow!==undefined)
  const services=of(v=>v.service!==undefined),boundaries=of(v=>v.boundary!==undefined)
  const components=[...services,...boundaries].map(({id})=>({id}))
  topology(f,components,connections.map(({src,dst,arrow})=>({src,dst,arrow})))
  // Only declared services and boundaries are listed; a dotted ID still names its group.
  for(const {id} of components)f.relationships.set('nesting|'+id,id.includes('.')?id.slice(0,id.lastIndexOf('.')):'(root)')
  semantic(f,{connections,services,boundaries,journeys:of(v=>v.journey!==undefined).map(v=>v.journey),objectives:of(v=>v.objective!==undefined).map(v=>v.objective),
    assets:of(v=>v.classification!==undefined),goals:of(v=>v.goals!==undefined)[0]?.goals})
  const stated=of((v,h)=>v.title!==undefined&&v.status!==undefined)
  records(f,{decisions:stated.filter(v=>!Array.isArray(v.decisions)&&v.due===undefined),questions,assumptions:of((v,h)=>v.title!==undefined&&h.includes('assumption'))})
  for(const d of mapping.decisions??[]){
    f.identifiers.set('decision|'+d.id,'1')
    f.decisionStatus.set('decision|'+d.id,d.status)
  }
  const requirements=new Map(mapping.requirements.map(r=>[r.id,{id:r.id,status:r.status,priority:r.priority,verification:r.verification,goalRef:r.goal?.name}]))
  for(const record of of(v=>v.statement!==undefined))Object.assign(requirements.get(record.id)??{},without(record,'status','priority','verification','goalRef'))
  for(const [id,lines] of sections){
    const row=requirements.get(id)
    if(!row)continue
    row.statement=lines[0]
    for(const [field,label] of [['acceptance','Acceptance: '],['owner','Owner: ']]){
      const found=lines.find(line=>line.startsWith(label))
      if(found)row[field]=found.slice(label.length)
    }
    for(const line of lines){
      const outcome=/^Model check (\S+) at export: (\S+)/.exec(line)
      if(outcome)f.evidence.set('check outcome|'+outcome[1],outcome[2])
      const observed=/^User-supplied observation at export: (\S+)/.exec(line)
      if(observed)f.evidence.set('observation outcome|'+id,observed[1])
      const check=/^Check (\S+): (node|connection) (.+?) · (\S+) (eq|in) (.+)$/.exec(line)
      if(check)try{
        f.evidence.set('check definition|'+check[1],canon({requirement:id,target:`${check[2]} ${check[3].replace('→','->')}`,field:check[4],op:check[5],expected:JSON.parse(check[6])}))
      }catch{/* left as text */}
    }
  }
  const links=mapping.requirements.flatMap(r=>(r.targets??[]).map(target=>({requirement:r.id,target})))
  evidenceOf(f,{requirements:[...requirements.values()],links})
  for(const blocker of of(v=>v.code==='blocking-question'))f.evidence.set('blocking question|'+blocker.id,'1')
  return {...f,corpus:output.entries.map(e=>e.text).join('\n'),mapping}
}
// The subset of Mermaid flowchart text that export_mermaid writes and the fixture uses.
function mermaidFacts(text){
  const f=empty(),shapes=[],edges=[],stack=[]
  for(const raw of text.split('\n')){
    const line=raw.trim()
    let m
    if((m=/^subgraph (\w+)\["(.*)"\]$/.exec(line))){shapes.push({id:m[1],label:m[2],parent:stack.at(-1)});stack.push(m[1])}
    else if(line==='end')stack.pop()
    else if((m=/^(\w+)\s*(-->|---|<-->)\s*(?:\|"?(.*?)"?\|)?\s*(\w+)$/.exec(line)))edges.push({src:m[1],dst:m[4],label:m[3]??'',arrow:m[2]==='-->'?'->':m[2]})
    else if((m=/^(\w+)(\[\(|\(\[|\(\(|\{\{|\[|\{)"(.*)"(\)\]|\]\)|\)\)|\}\}|\]|\})$/.exec(line)))shapes.push({id:m[1],label:m[3],parent:stack.at(-1),type:m[2]==='[('?'cylinder':'rectangle'})
    else if((m=/^%% @icon (\w+) (\S+)$/.exec(line)))f.extras.set('icon|'+m[1],m[2])
  }
  topology(f,shapes,edges)
  for(const s of shapes)f.relationships.set('nesting|'+s.id,s.parent??'(root)')
  for(const property of properties.slice(2))f[property]=null
  return {...textual(f,text,'%%'),text,format:'mermaid'}
}
const blocks=text=>{
  // Source text of each decision, question and assumption record, by "map/id".
  const out=new Map(),lines=text.split('\n')
  let map=null,id=null,depth=0,from=0
  lines.forEach((line,i)=>{
    const top=/^(decisions|questions|assumptions): \{$/.exec(line)
    if(top){map=top[1];return}
    if(map&&line==='}'){map=null;return}
    if(!map)return
    if(id===null){
      const head=/^  ([a-z0-9-]+): /.exec(line)
      if(!head)return
      id=head[1];from=i;depth=0
    }
    depth+=(line.match(/\{/g)??[]).length-(line.match(/\}/g)??[]).length
    if(depth<=0){out.set(`${map}/${id}`,lines.slice(from,i+1).join('\n'));id=null}
  })
  return out
}
const untested=(transition,label,reason)=>properties.map(property=>({suite:'roundtrip',id:`${transition}.${property}`,transition:`${transition} ${label}`,property,
  observed:'untested',lost:[],changed:[],note:reason}))

// ---------------------------------------------------------------- transitions
export async function observeAll(){
  const ctx=await start(),{call,must,put}=ctx
  const rows=[],explicitLosses={},findings=[]
  try{
    const source=fixture(stem+'.azweave'),d2Source=fixture(stem+'.d2'),spec=JSON.parse(fixture(stem+'.spec.json')),docs=fixture(stem+'.azweave.docs.json')
    // The fixture bundle carries a placeholder digest. Bind it to the design the product computes.
    const blank=await must('evaluate_architecture',{text:source,format:'azweave',spec})
    const evidence=JSON.parse(fixture(stem+'.evidence.json'))
    for(const record of evidence.records)record.designDigest=blank.report.designDigest
    const seed=name=>{put(name,source);put(name+'.docs.json',docs)}
    const origin=await factsOf(ctx,{text:source,format:'azweave',spec,evidence})

    // T1 ------------------------------------------------------------------
    rows.push(...untested('T1','natural language → AzWeave','Needs a language model to write the source. No model is called in this evaluation and the step is not simulated.'))

    // T2 ------------------------------------------------------------------
    {
      const name=stem+' T2.azweave'
      seed(name)
      const before=await factsOf(ctx,{name,spec,evidence})
      const visual=await must('inspect_visual',{name}),api=visual.shapes.find(s=>s.id==='azure.app.api')
      const to=[api.pos.x+60,api.pos.y+40]
      const moved=await must('apply_visual_edit',{name,revision:visual.revision,edit:{kind:'size',id:api.id,action:{op:'set',width:api.width,height:api.height,position:to}}})
      const placed=await factsOf(ctx,{name,spec,evidence})
      const labelled=await must('apply_visual_edit',{name,revision:moved.revision,edit:{kind:'connectionLabel',id:'azure.(app.api -> stores.files)[0]',label:'Upload job photo'}})
      const middle=await factsOf(ctx,{name,spec,evidence})
      const adding=await call('preview_visual_edit',{name,edit:{kind:'connection',action:{op:'add',src:'field.dispatcher',dst:'azure.app.api',label:'Check schedule'}}})
      const renamed=await must('rename_node',{name,revision:labelled.revision,id:'azure.stores.db',to:'orders_db',spec})
      const after=await factsOf(ctx,{name,spec,evidence})
      const map=renamer('azure.stores.db','azure.stores.orders_db')
      const intended={relationships:new Map([['connection label|azure.app.api -> azure.stores.files [0]','Upload job photo']])}
      const place=(await must('inspect_visual',{name})).shapes.find(s=>s.id==='azure.app.api').pos
      // The companion is a separate file the product never rewrites: evaluate it as the user still holds it.
      const differing=to=>{const d=diff(before.evidence,to.evidence);return d.lost.length+d.changed.length}
      const suggested=structuredClone(spec),swap=target=>renamed.impact.targets.find(t=>t.suggest&&canon(t.target)===canon(target))?.suggest??target
      for(const item of [...suggested.links,...suggested.checks])item.target=swap(item.target)
      const repaired=await factsOf(ctx,{name,spec:suggested,evidence})
      const {rows:made,detail}=compare('T2','AzWeave → Studio visual edits (shared core)',before,after,{map,intended,unmapped:['evidence'],renamesIntended:true,notes:{
        all:'Shared edit core over MCP (apply_visual_edit, rename_node), not a browser session; the Studio browser walkthrough is untested here.',
        identifiers:`Move kept every ID; the moved component reads back at the requested position: ${place.x===to[0]&&place.y===to[1]}. The rename changed only azure.stores.db. No shared edit adds a connection: preview_visual_edit answered "${brief(adding.error??'accepted')}", so an added connection is untested in T2 and exercised in T4.`,
        relationships:'The one relabelled connection shows the new caption; decision, question, permission scope, reference and documentation targets followed the rename.',
        evidence:`Companion and evidence bundle are separate files that no edit rewrites. Evidence facts differing from the start: ${differing(placed)} after the move, ${differing(middle)} after the relabel (the design digest ${placed.digest===before.digest?'kept':'changed'} on the move and ${middle.digest===placed.digest?'kept':'changed'} on the relabel, and the evidence record is bound to the digest), ${differing(after)} after the rename. rename_node reported ${renamed.impact.requirements.length} affected requirements and ${renamed.impact.targets.filter(t=>t.suggest).length} suggested link targets; with those applied by hand ${[...repaired.evidence].filter(([key,value])=>key.startsWith('link resolution|')&&value==='resolved').length} of ${spec.links.length} links resolve.`}})
      rows.push(...made)
      const pins=key=>[...key.extras.keys()].filter(k=>k.startsWith('manual position|')).length
      findings.push({transition:'T2',fact:'manual positions',before:pins(before),after:pins(after),
        attachedDocumentationResolved:[...after.extras].filter(([k,v])=>k.startsWith('attached documentation|')&&JSON.parse(v).resolved).length,
        lostExtras:group(diff(before.extras,after.extras,{map}).lost),detail:Object.fromEntries(Object.entries(detail).map(([p,d])=>[p,{lost:d.lost.length,changed:d.changed.length}]))})
    }

    // T3 ------------------------------------------------------------------
    {
      const name=stem+' T3.azweave',other=stem+' T3 other.azweave'
      seed(name)
      put(other,source)
      const before=await factsOf(ctx,{name,spec,evidence})
      const opened=await must('open_in_studio',{name,includeLink:true})
      const payload=await decodeLink(new URL(opened.link).hash)
      const withDocs=await decodeLink(new URL((await must('open_in_studio',{name,includeLink:true,includeDocumentation:true})).link).hash)
      const carried=JSON.stringify(payload)
      const travels={payloadKeys:Object.keys(payload).sort(),sourceVerbatim:payload.text===before.text,
        companionRequirementIds:spec.requirements.filter(r=>carried.includes(r.id)).length,evidenceRecordIds:evidence.records.filter(r=>carried.includes(r.id)).length,
        privateComment:carried.includes('PRIVATE-COMMENT'),presenterNote:carried.includes('PRIVATE-PRESENTER-NOTE'),
        documentationByDefault:payload.documentation?.length??0,documentationWhenAsked:withDocs.documentation?.length??0}
      // The edit a user would make in Studio, then the download Studio stamps with its origin.
      const edited=payload.text.replace('files: "Job photos"','files: "Job photo store"')
        .replace('  second-region:','  studio-added: "Keep the dispatcher console on the public gateway" {\n    status: proposed\n    rationale: "Recorded during the walkthrough."\n  }\n  second-region:')
      const copy=stampCopy(edited,{name,revision:opened.revision})
      const compared=await must('compare_studio_copy',{name,text:copy})
      const wrong=await must('compare_studio_copy',{name:other,text:copy})
      const wrongSave=await call('save_studio_copy',{name:other,text:copy,revision:wrong.revision})
      const saved=await must('save_studio_copy',{name,text:copy,revision:compared.revision})
      const stale=await must('compare_studio_copy',{name,text:stampCopy(edited.replace('Job photo store','Job photo vault'),{name,revision:opened.revision})})
      const staleSave=await call('save_studio_copy',{name,text:stampCopy(edited.replace('Job photo store','Job photo vault'),{name,revision:opened.revision}),revision:stale.revision})
      const after=await factsOf(ctx,{name,spec,evidence})
      const untouched=await factsOf(ctx,{name:other})
      // The .d2 variant of the same return.
      const d2Name=stem+' T3.d2'
      put(d2Name,d2Source)
      const d2Before=await factsOf(ctx,{name:d2Name})
      const d2Opened=await must('open_in_studio',{name:d2Name,includeLink:true})
      const d2Edited=(await decodeLink(new URL(d2Opened.link).hash)).text.replace('files: "Job photos"','files: "Job photo store"')
      const d2Copy=stampCopy(d2Edited,{name:d2Name,revision:d2Opened.revision})
      const d2Compared=await must('compare_studio_copy',{name:d2Name,text:d2Copy})
      await must('save_studio_copy',{name:d2Name,text:d2Copy,revision:d2Compared.revision})
      const d2After=await factsOf(ctx,{name:d2Name})
      const d2Diff=properties.slice(0,2).map(p=>diff(d2Before[p],d2After[p]))
      const {rows:made}=compare('T3','Studio → MCP (Studio link out, stamped copy back)',before,after,{notes:{
        all:`Link decoded with the shared studio-link core; the Studio edit is applied to the decoded source and stamped as a Studio download, with no browser. Compare said ${compared.state}, canSave ${compared.canSave}; saved text equals the edited copy: ${after.text===edited}. The same return on the .d2 fixture: ${d2Compared.state}, ${d2Diff[0].lost.length} identifiers and ${d2Diff[1].lost.length+d2Diff[1].changed.length} relationships lost or changed, saved text equals the edited copy: ${d2After.text===d2Edited}.`,
        identifiers:`A copy stamped for this file was refused against another file with identical contents (canSave ${wrong.canSave}, save ${wrongSave.error?'refused':'ACCEPTED'}, other file unchanged ${untouched.text===source}); a second return on the stale revision was ${stale.state} and ${staleSave.error?'refused':'ACCEPTED'}.`,
        evidence:`The link carries ${travels.payloadKeys.join(' + ')} only: ${travels.companionRequirementIds} of ${spec.requirements.length} companion requirement IDs and ${travels.evidenceRecordIds} of ${evidence.records.length} evidence records travel. Attached documentation: ${travels.documentationByDefault} items by default, ${travels.documentationWhenAsked} when asked. The companion stays beside the saved file and is evaluated against the returned design; the evidence record is bound to the earlier design digest.`,
        rationale:`Private source comment travels in the link: ${travels.privateComment}; presenter note travels: ${travels.presenterNote}.`}})
      rows.push(...made)
      findings.push({transition:'T3',travels,d2Variant:{state:d2Compared.state,identifiersLost:d2Diff[0].lost.length,relationshipsLost:d2Diff[1].lost.length,
        relationshipsChanged:d2Diff[1].changed.length,savedEqualsEdited:d2After.text===d2Edited},
        documentationAfterSave:[...after.extras].filter(([k])=>k.startsWith('attached documentation|')).map(([k,v])=>`${k.slice(k.indexOf('|')+1)} resolved ${JSON.parse(v).resolved}`),
        unresolvedDocumentationReported:saved.unresolvedDocumentation??[]})
    }

    // T4 ------------------------------------------------------------------
    {
      const name=stem+' T4.azweave'
      seed(name)
      const before=await factsOf(ctx,{name,spec,evidence})
      const first=(await must('read_diagram',{name})).revision
      const steps=[]
      let revision=first
      const step=async(tool,args)=>{
        // Each write is first tried with a revision that is no longer current.
        if(revision!==first){
          const was=(await must('read_diagram',{name})).text
          const refused=await call(tool,{name,revision:first,...args})
          steps.push({tool,staleRefused:!!refused.error,unchangedAfterRefusal:(await must('read_diagram',{name})).text===was})
        }
        const done=await must(tool,{name,revision,...args})
        revision=done.revision
        return done
      }
      await step('set_field',{node:'azure.stores.files',field:'redundancy',value:'zone-redundant'})
      const renamed=await step('rename_node',{id:'azure.app.bus',to:'events',spec})
      await step('record_decision',{id:'photo-access',title:'Keep photo uploads on a public endpoint with SAS during the pilot',status:'agreed'})
      await step('record_decision',{id:'retry-policy',title:'Retry dispatch delivery three times',status:'proposed',on:'operation:deliver-dispatch',rationale:'Bounded retries keep the queue draining.'})
      const current=(await must('read_diagram',{name})).text
      const line='azure.app.api -> azure.stores.files: "Store job photo"'
      const draft=current.replace(line,'field.dispatcher -> azure.app.api: "Check schedule" {operation: check-schedule; protocol: HTTPS}\n'+line)
      await step('update_diagram',{text:draft})
      const moved=(await must('inspect_visual',{name})).shapes.find(s=>s.id==='azure.app.api')
      const staleField=await call('set_field',{name,revision:first,node:'azure.stores.files',field:'sku',value:'Standard_GRS'})
      steps.push({tool:'set_field',staleRefused:!!staleField.error,unchangedAfterRefusal:(await must('read_diagram',{name})).text===draft})
      const stalePreview=await call('apply_visual_edit',{name,revision:first,edit:{kind:'size',id:moved.id,action:{op:'set',width:moved.width,height:moved.height}}})
      steps.push({tool:'apply_visual_edit',staleRefused:!!stalePreview.error,unchangedAfterRefusal:(await must('read_diagram',{name})).text===draft})
      const after=await factsOf(ctx,{name,spec,evidence})
      const map=renamer('azure.app.bus','azure.app.events')
      const intended={decisionStatus:new Map([['decision|photo-access','agreed']])}
      const extrasIntended=new Map([['service fields|azure.stores.files',canon({...JSON.parse(before.extras.get('service fields|azure.stores.files')),redundancy:'zone-redundant'})]])
      const was=blocks(before.text),now=blocks(after.text)
      const touched=new Set(['decisions/photo-access','decisions/event-buffer'])
      const equal=[...was].filter(([key,text])=>!touched.has(key)&&now.get(key)===text).length
      const differing=[...was].filter(([key,text])=>!touched.has(key)&&now.get(key)!==text).map(([key])=>key)
      const beforeLines=before.text.split('\n'),afterLines=new Map()
      for(const l of after.text.split('\n'))afterLines.set(l,(afterLines.get(l)??0)+1)
      const gone=beforeLines.filter(l=>{const n=afterLines.get(l)??0;afterLines.set(l,n-1);return n<=0})
      const {rows:made}=compare('T4','MCP → revised architecture (revision-checked writes)',before,after,{map,intended,unmapped:['evidence'],renamesIntended:true,notes:{
        all:`set_field, rename_node, record_decision ×2, update_diagram in sequence. Stale revision refused for ${steps.filter(s=>s.staleRefused&&s.unchangedAfterRefusal).length} of ${steps.length} writes tried (${steps.map(s=>s.tool).join(', ')}).`,
        identifiers:`${equal} of ${was.size-touched.size} untouched decision, question and assumption records are byte-equal in the source${differing.length?`; differing: ${differing.join(', ')}`:''}. ${gone.length} of ${beforeLines.length} source lines changed, all on the renamed node, the edited field or the edited record: ${gone.every(l=>/\bbus\b|files: "Job photos"|status: proposed/.test(l))}.`,
        decisionStatus:'photo-access moved proposed → agreed as asked, with its rationale block left as written.',
        evidence:`Companion and evidence bundle are separate files that no write changes. rename_node reported ${renamed.impact.requirements.length} affected requirements for a node no link names.`}})
      rows.push(...made)
      findings.push({transition:'T4',steps,changedSourceLines:gone,recordsByteEqual:`${equal}/${was.size-touched.size}`,
        lostExtras:group(diff(before.extras,after.extras,{map,intended:extrasIntended}).lost),changedExtras:diff(before.extras,after.extras,{map,intended:extrasIntended}).changed})
    }

    // T5 ------------------------------------------------------------------
    const contract=await must('build_contract',{text:source,spec,state:'draft',asOf,evidence})
    const packaged=contractFacts(contract)
    {
      const sentinels=['PRIVATE-COMMENT','PRIVATE-PRESENTER-NOTE','PRIVATE-EVIDENCE-METHOD','PRIVATE-DOC-NOTE','FAB-OPS-0042','example.invalid'].filter(s=>packaged.corpus.includes(s))
      const {rows:made}=compare('T5','architecture → implementation contract',origin,packaged,{corpus:packaged.corpus,notes:{
        all:`Draft contract (${contract.manifest.state}) built by build_contract and read back through verifyContract. An approved contract was not built: approval needs a named reviewer.`,
        evidence:`By design the package excludes raw evidence: sentinels found in any entry: ${sentinels.length?sentinels.join(', '):'none'} of 6 planted (source comment, presenter note, evidence method, evidence reference, attached note, reference link).`}})
      rows.push(...made)
      findings.push({transition:'T5',lossList:losses(origin,packaged,{corpus:packaged.corpus}),privateSentinelsInContract:sentinels})
    }

    // T6 ------------------------------------------------------------------
    const kit=await must('prepare_spec_kit_context',{contract})
    const planned=specKitFacts(kit)
    {
      const {rows:made}=compare('T6','implementation contract → Spec Kit',packaged,planned,{corpus:planned.corpus,notes:{
        all:`prepare_spec_kit_context on the draft contract: ${kit.entries.map(e=>e.path).join(', ')}. One-way adapter; structured facts come from mapping.json and the record lines of the Markdown, everything else counts only as plain text.`}})
      rows.push(...made)
      findings.push({transition:'T6',lossList:losses(packaged,planned,{corpus:planned.corpus})})
    }

    // T7 ------------------------------------------------------------------
    {
      // A developer has mapped work to two requirements; then the requirements are revised.
      const previous=structuredClone(planned.mapping)
      const mapped={'sql-private':{tasks:['T014'],tests:['tests/sql-private.test.ts']},'api-region':{tasks:['T015'],tests:['tests/region.test.ts']},
        'no-passwords':{tasks:['T016'],tests:['tests/identity.test.ts']},'job-speed':{tasks:['T020'],tests:['tests/latency.test.ts']}}
      for(const r of previous.requirements)if(mapped[r.id])Object.assign(r,mapped[r.id])
      const revised=structuredClone(spec)
      const req=id=>revised.requirements.find(r=>r.id===id)
      req('sql-private').acceptance='The save and read connections both declare private-endpoint.'
      revised.checks.find(c=>c.id==='api-in-region').expected=['westeurope']
      req('job-speed').status='retired'
      revised.requirements=revised.requirements.filter(r=>r.id!=='fax-export')
      revised.requirements.push({id:'photo-retention',statement:'Keep job photos in West Europe.',kind:'constraint',priority:'mandatory',status:'agreed',
        acceptance:'The photo store declares westeurope.',verification:'model'})
      revised.links.push({requirement:'photo-retention',target:{node:'azure.stores.files'}})
      revised.checks.push({id:'photo-region',requirement:'photo-retention',target:{node:'azure.stores.files'},field:'region',op:'eq',expected:'westeurope'})
      const second=await must('build_contract',{text:source,spec:revised,state:'draft',asOf,evidence})
      const again=await must('prepare_spec_kit_context',{contract:second,previousMapping:previous})
      const next=specKitFacts(again),mapping=next.mapping
      const digest=contract=>verifyContract(contract).contractDigest
      const refuses=fn=>{try{fn();return false}catch{return true}}
      const pinned=await call('prepare_spec_kit_context',{contract,expectedDigest:digest(second)})
      const unpinned=await call('prepare_spec_kit_context',{contract})
      // Expected facts come from the revised companion and the developer's earlier mapping.
      const expected=empty(),actual=empty()
      const row=id=>mapping.requirements.find(r=>r.id===id)
      for(const r of revised.requirements){
        expected.identifiers.set('requirement|'+r.id,'1')
        expected.relationships.set('requirement targets|'+r.id,canon(revised.links.filter(l=>l.requirement===r.id).map(l=>describe(l.target)).sort()))
        expected.decisionStatus.set('requirement status|'+r.id,r.status)
        expected.evidence.set('requirement checks|'+r.id,canon(revised.checks.filter(c=>c.requirement===r.id).map(c=>c.id).sort()))
      }
      for(const [id,refs] of Object.entries(mapped)){
        expected.identifiers.set('task and test references|'+id,canon(refs))
        expected.evidence.set('flagged for review|'+id,canon(['sql-private','api-region','job-speed'].includes(id)))
      }
      expected.identifiers.set('removed requirement kept for review|fax-export','1')
      for(const c of revised.checks)expected.evidence.set('check definition|'+c.id,canon({requirement:c.requirement,target:describe(c.target),field:c.field,op:c.op,expected:c.expected}))
      expected.evidence.set('stale contract refused|with the new trusted digest','true')
      expected.evidence.set('mapping names the new contract|contractDigest','true')
      for(const part of ['rationale','assumptions'])for(const [key,value] of planned[part])expected[part].set(key,value)
      for(const [key,value] of planned.decisionStatus)expected.decisionStatus.set(key,value)
      for(const r of mapping.requirements){
        const removed=!revised.requirements.some(x=>x.id===r.id)
        if(removed){actual.identifiers.set('removed requirement kept for review|'+r.id,'1');continue}
        actual.identifiers.set('requirement|'+r.id,'1')
        actual.relationships.set('requirement targets|'+r.id,canon((r.targets??[]).map(describe).sort()))
        actual.decisionStatus.set('requirement status|'+r.id,r.status)
        actual.evidence.set('requirement checks|'+r.id,canon([...r.checks??[]].sort()))
      }
      for(const id of Object.keys(mapped))if(row(id)){
        actual.identifiers.set('task and test references|'+id,canon({tasks:row(id).tasks,tests:row(id).tests}))
        actual.evidence.set('flagged for review|'+id,canon(row(id).review!==null&&row(id).review!==undefined))
      }
      for(const [key,value] of next.evidence)if(key.startsWith('check definition|'))actual.evidence.set(key,value)
      actual.evidence.set('stale contract refused|with the new trusted digest',String(!!pinned.error&&refuses(()=>verifyContract(contract,{expectedDigest:digest(second)}))))
      actual.evidence.set('mapping names the new contract|contractDigest',String(mapping.contractDigest===digest(second)&&mapping.contractDigest!==previous.contractDigest))
      for(const part of ['rationale','assumptions','decisionStatus'])for(const [key,value] of next[part])actual[part].set(key,value)
      const outcomes=id=>`${planned.evidence.get('observation outcome|'+id)} → ${next.evidence.get('observation outcome|'+id)}`
      const {rows:made}=compare('T7','revised requirements → updated engineering mappings',expected,actual,{notes:{
        all:'Companion revised (one acceptance reworded, one check tightened, one requirement retired, one removed, one added), contract rebuilt, Spec Kit context prepared with the earlier mapping.json holding task and test references.',
        identifiers:`Removed requirement fax-export in the new mapping: ${JSON.stringify(mapping.requirements.find(r=>r.id==='fax-export')?.review??mapping.removed??null)}.`,
        decisionStatus:`Review flags: ${mapping.requirements.filter(r=>r.review).map(r=>`${r.id}=${typeof r.review==='string'?r.review:JSON.stringify(r.review)}`).join('; ')||'none'}.`,
        evidence:`The earlier contract alone still verifies as intact (${!unpinned.error}); it is refused only against the new trusted digest (${!!pinned.error}). Observation restore-time at export: ${outcomes('restore-time')}, because the evidence record names the earlier design digest.`}})
      rows.push(...made)
      findings.push({transition:'T7',reviewFlags:mapping.requirements.map(r=>({id:r.id,review:r.review,tasks:r.tasks,tests:r.tests,missing:r.missing})),
        staleContract:{verifiesAlone:!unpinned.error,refusedWithNewDigest:!!pinned.error,message:pinned.error??null}})
    }

    // T8 ------------------------------------------------------------------
    {
      // a. AzWeave → Mermaid
      const exported=await must('export_mermaid',{text:source,format:'azweave'})
      const chart=mermaidFacts(exported.text)
      const a=compare('T8a','AzWeave → Mermaid export',origin,chart,{map:mapper(exported.idMap),corpus:exported.text,notes:{all:`export_mermaid warnings: ${exported.warnings.join(' | ')}`}})
      rows.push(...a.rows)
      // b. D2 → Mermaid
      const plain=await factsOf(ctx,{text:d2Source,format:'d2'})
      const d2Exported=await must('export_mermaid',{text:d2Source,format:'d2'})
      const b=compare('T8b','D2 → Mermaid export',plain,mermaidFacts(d2Exported.text),{map:mapper(d2Exported.idMap),corpus:d2Exported.text,notes:{all:`export_mermaid warnings: ${d2Exported.warnings.join(' | ')}`}})
      rows.push(...b.rows)
      // c. Mermaid → D2
      const mmd=fixture(stem+'.mmd'),drawn=mermaidFacts(mmd)
      const imported=await must('convert_mermaid',{text:mmd})
      const landed=await factsOf(ctx,{text:imported.text,format:'d2'})
      const c=compare('T8c','Mermaid → D2 import',drawn,landed,{map:mapper(imported.idMap),corpus:imported.text,notes:{all:`convert_mermaid warnings: ${imported.warnings.join(' | ')||'none'}. Import always yields D2; there is no direct Mermaid → AzWeave conversion.`}})
      rows.push(...c.rows)
      // d. AzWeave → Mermaid → D2 → AzWeave (Workshop copy)
      const back=await must('convert_mermaid',{text:exported.text})
      const circle=stem+' circle.d2',adopted=stem+' circle.azweave'
      const created=await must('create_diagram',{name:circle,text:back.text})
      const preview=await must('migrate_azweave',{name:circle})
      const copy=preview.text?await call('create_diagram',{name:adopted,text:preview.text,workshopFrom:{name:circle,revision:created.revision}}):{error:preview.blockers.join(' ')}
      const returned=copy.error?await factsOf(ctx,{text:back.text,format:'d2'}):await factsOf(ctx,{name:adopted,spec,evidence})
      const both=Object.fromEntries(Object.entries(exported.idMap).map(([from,via])=>[from,back.idMap[via]??via]))
      const d=compare('T8d','AzWeave → Mermaid → D2 → AzWeave full circle',origin,returned,{map:mapper(both),unmapped:copy.error?[]:['evidence'],corpus:returned.text,notes:{
        all:`export_mermaid, convert_mermaid, then the Workshop copy (migrate_azweave + create_diagram workshopFrom): ${copy.error?'blocked: '+copy.error:'created'}. The original companion against the returned design: ${returned.companion??'no model to evaluate'}.`}})
      rows.push(...d.rows)
      explicitLosses.T8={
        'AzWeave → Mermaid export':losses(origin,chart,{map:mapper(exported.idMap),corpus:exported.text}),
        'D2 → Mermaid export':losses(plain,mermaidFacts(d2Exported.text),{map:mapper(d2Exported.idMap),corpus:d2Exported.text}),
        'Mermaid → D2 import':losses(drawn,landed,{map:mapper(imported.idMap),corpus:imported.text}),
        'AzWeave → Mermaid → D2 → AzWeave':losses(origin,returned,{map:mapper(both),corpus:returned.text,unmapped:['evidence']})}
    }

    // T9 ------------------------------------------------------------------
    {
      // a. .azweave → compiled D2
      const compiled=(await must('compile_azweave',{text:source})).d2
      const drawing=await factsOf(ctx,{text:compiled,format:'d2'})
      const a=compare('T9a','AzWeave → compiled D2',origin,drawing,{corpus:compiled,notes:{all:'compile_azweave d2 output, read back with validate_d2.'}})
      rows.push(...a.rows)
      // b. .d2 → .azweave Workshop copy
      const name=stem+' T9.d2',to=stem+' T9.azweave'
      const created=await must('create_diagram',{name,text:d2Source})
      const plain=await factsOf(ctx,{name})
      const preview=await must('migrate_azweave',{name})
      const made=preview.text?await call('create_diagram',{name:to,text:preview.text,workshopFrom:{name,revision:created.revision}}):{error:preview.blockers.join(' ')}
      const workshop=made.error?plain:await factsOf(ctx,{name:to})
      const kept=await factsOf(ctx,{name})
      const b=compare('T9b','D2 → AzWeave Workshop copy',plain,workshop,{corpus:workshop.text,notes:{
        all:`migrate_azweave preview then create_diagram workshopFrom: ${made.error?'blocked: '+made.error:`created with prefix ${JSON.stringify(preview.prefix)}`}; the original .d2 is unchanged: ${kept.text===d2Source}. Decision, assumption and question text written as D2 comments travels as comments: ${['Decision (agreed','Assumption (pending','Open question:'].every(s=>workshop.text.includes(s))}.`}})
      rows.push(...b.rows)
      // c. .azweave → compiled D2 → saved .d2 → Workshop copy → .azweave
      const flat=stem+' compiled.d2',revived=stem+' compiled.azweave'
      const stored=await call('create_diagram',{name:flat,text:compiled})
      const attempt=stored.error?{blockers:[stored.error]}:await must('migrate_azweave',{name:flat})
      const stripped=compiled.replace(/^# azweave: .*\r?\n/,'')
      let route=`as compiled: ${attempt.text?'accepted':'blocked — '+attempt.blockers.join(' ')}`,final
      if(attempt.text){
        const done=await must('create_diagram',{name:revived,text:attempt.text,workshopFrom:{name:flat,revision:stored.revision}})
        final=await factsOf(ctx,{name:revived,spec,evidence})
        route+=`; ${done.shapes} shapes`
      }else{
        const alt=stem+' compiled stripped.d2',second=await must('create_diagram',{name:alt,text:stripped})
        const retry=await must('migrate_azweave',{name:alt})
        route+=`; with the header comment removed by hand: ${retry.text?'accepted':'blocked — '+retry.blockers.join(' ')}`
        if(retry.text){
          await must('create_diagram',{name:revived,text:retry.text,workshopFrom:{name:alt,revision:second.revision}})
          final=await factsOf(ctx,{name:revived,spec,evidence})
        }else final=await factsOf(ctx,{text:stripped,format:'d2'})
      }
      const c=compare('T9c','AzWeave → compiled D2 → Workshop copy → AzWeave full circle',origin,final,{corpus:final.text,notes:{all:`Workshop copy of the compiled D2 ${route}. The original companion against the returned design: ${final.companion??'no model to evaluate'}.`}})
      rows.push(...c.rows)
      // What a .d2 file refuses that an .azweave file holds.
      const revision=(await must('read_diagram',{name})).revision
      const refusals={}
      for(const [tool,args] of [['record_decision',{name,revision,title:'Use managed identity',status:'proposed'}],['record_question',{name,revision,text:'Who owns the database?'}],
        ['set_field',{name,revision,node:'azure.app.api',field:'region',value:'westeurope'}],['evaluate_architecture',{name,spec}],
        ['set_journey',{name,revision,id:'complete-job',title:'Complete a job',steps:['submit-update']}],
        ['set_intent',{name,revision,item:{kind:'assumption',id:'pilot-size',title:'The pilot stays small',status:'pending'}}]]){
        const result=await call(tool,args)
        refusals[tool]=result.error?'refused: '+brief(result.error):'accepted'
      }
      const docsOnD2=await call('list_documentation',{name})
      explicitLosses.T9={
        'AzWeave → compiled D2':losses(origin,drawing,{corpus:compiled}),
        'D2 → AzWeave Workshop copy':losses(plain,workshop,{corpus:workshop.text}),
        'AzWeave → compiled D2 → Workshop copy → AzWeave':losses(origin,final,{corpus:final.text}),
        'what a .d2 file cannot hold (tool answers on the .d2 fixture)':Object.entries(refusals).map(([tool,answer])=>`${tool}: ${answer}`),
        'what a .d2 file can hold':[`components and nesting: ${plain.identifiers.size} identifiers`,`labels and icons: ${[...plain.extras.keys()].filter(k=>/^(component label|icon)\|/.test(k)).length} values`,
          `comments, reference links and manual positions: ${[...plain.extras.keys()].filter(k=>/^(source comment|reference link|manual position)\|/.test(k)).length} values`,
          `attached documentation companion: ${docsOnD2.error?'refused':'supported'}`]}
      findings.push({transition:'T9',compiledD2KeepsPrivateText:{sourceComment:compiled.includes('PRIVATE-COMMENT'),presenterNote:compiled.includes('PRIVATE-PRESENTER-NOTE')},route})
    }
    return {rows,explicitLosses,findings}
  }finally{
    await ctx.close()
  }
}
export async function observe(){
  return (await observeAll()).rows
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const all=process.argv.includes('--all')
  const result=await observeAll()
  console.log(JSON.stringify(all?result:result.rows,null,2))
}
