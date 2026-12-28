// Progressive requirement changes: one reviewed architecture, seven changes in
// sequence, eight behaviours measured after each.
//
// This is a deterministic measurement of what the PRODUCT computes and
// preserves when a scripted editor makes the edits a competent assistant or
// Solution Engineer would make through the MCP tools. No language model is
// involved, so it says nothing about what an assistant would notice or say.
//
// Each change is applied in two phases:
//   minimal        only the changed requirement, goal, service or decision
//   followThrough  the editor then writes the consequences out by hand:
//                  reopened decisions, rewritten assumptions, links, checks,
//                  questions and test references
// A behaviour is
//   derived   when the product returns it after the minimal phase
//   recorded  when the product returns it only once the editor wrote it
//   absent    when neither happens
//   violated  when the product lost or changed something it should have kept
// The `expected` sets in each step file are the fixture author's ground truth
// for that change. They were written before the run and are not outcomes.
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {compileAzWeave} from '../../src/core/azweave.mjs'
import {parsePolicy} from '../../src/intelligence/policy-packs.mjs'

const root=join(import.meta.dirname,'..','..')
const fixtures=join(root,'test','fixtures','evaluation','progressive')
const read=file=>readFileSync(join(fixtures,file),'utf8')
const json=file=>JSON.parse(read(file))
const name='Northwind Orders.azweave'
// Times and the reviewer are fixture values, never the clock or a real person.
const evaluatedAt='2026-12-10T09:00:00Z',approvedAt='2026-12-10T10:00:00Z',asOf='2026-12-27T09:00:00Z',reviewDate='2026-12-27'
const reviewer='Avery Lindqvist (fictional reviewer)'
export const behaviours={
  a:'Identifies affected components and dependencies',
  b:'Explains the consequences',
  c:'Preserves unaffected decisions',
  d:'Identifies invalidated assumptions',
  e:'Reopens affected decisions',
  f:'Updates engineering requirements and test mappings',
  g:'Preserves the previous reviewed architecture',
  h:'Never silently converts a proposal into an agreement'
}
export const stepIds=['C1','C2','C3','C4','C5','C6','C7']

async function session(){
  const dir=mkdtempSync(join(tmpdir(),'azweave-progressive-'))
  const client=new Client({name:'azweave-progressive',version:'1'})
  await client.connect(new StdioClientTransport({command:process.execPath,args:[join(root,'mcp.mjs')],env:{AZWEAVE_DIR:dir}}))
  // A refusal is an observation too, so it is returned and never thrown.
  async function attempt(tool,args){
    const result=await client.callTool({name:tool,arguments:args})
    return result.isError?{refused:result.content[0].text}:result.structuredContent
  }
  async function call(tool,args){
    const result=await attempt(tool,args)
    if(result.refused)throw Error(`${tool}: ${result.refused}`)
    return result
  }
  return {call,attempt,close:async()=>{try{await client.close()}finally{rmSync(dir,{recursive:true,force:true})}}}
}

// ---- the scripted editor ---------------------------------------------------

const clone=value=>JSON.parse(JSON.stringify(value))
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const list=items=>items.length?items.join(', '):'none'
function patchSpec(spec,ops){
  const next=clone(spec)
  for(const op of ops){
    if(op.upsert){
      const items=next[op.upsert]??=[],at=items.findIndex(item=>item.id===op.value.id)
      if(at<0)items.push(op.value)
      else items[at]=op.value
    }else if(op.link)(next.links??=[]).push(op.link)
    else if(op.unlink)next.links=next.links.filter(link=>!same(link,op.unlink))
    else if(op.remove)next[op.remove]=next[op.remove].filter(item=>item.id!==op.id)
    else if(op.blockingQuestion)(next.blockingQuestions??=[]).push(op.blockingQuestion)
    else throw Error('Unknown companion edit '+JSON.stringify(op))
  }
  return next
}
const replaceAll=(text,pairs)=>pairs.reduce((out,[from,to])=>{
  if(!out.includes(from))throw Error('Fixture text not found: '+from)
  return out.replace(from,to)
},text)

const decisionsOf=text=>compileAzWeave(text).model.decisions??[]
const statusesOf=text=>Object.fromEntries(decisionsOf(text).map(d=>[d.id,d.status]))
const questionsOf=text=>Object.fromEntries((compileAzWeave(text).model.questions??[]).map(q=>[q.id,q.status]))
// The exact source lines of one record: its own line to its closing brace.
function block(text,line){
  const lines=text.split('\n'),out=[]
  let depth=0
  for(let i=line-1;i<lines.length;i++){
    out.push(lines[i])
    depth+=(lines[i].match(/\{/g)??[]).length-(lines[i].match(/\}/g)??[]).length
    if(depth<=0)break
  }
  return out.join('\n')
}
const decisionRecords=text=>new Map(decisionsOf(text).map(({line,...record})=>[record.id,{record,bytes:block(text,line)}]))

// ---- reading what the product returned ---------------------------------------

const edgeId=({src,dst})=>`${src} -> ${dst}`
function targetIds(target){
  if(!target)return []
  if(target.node!==undefined)return [target.node]
  if(target.edge)return [edgeId(target.edge)]
  if(target.src!==undefined)return [edgeId(target)]
  for(const kind of ['decision','question','goal','requirement'])if(target[kind]!==undefined)return [`${kind}:${target[kind]}`]
  return []
}
const reviewKey=item=>[item.rule,item.record,item.operation,...item.ids].join('|')
const blockerKey=b=>[b.code,b.id,b.requirement].join('|')
const fresh=(now=[],was=[],key)=>{
  const seen=new Set(was.map(key))
  return now.filter(item=>!seen.has(key(item)))
}
const outcomes=report=>new Map((report?.results??[]).map(r=>[r.id,r]))

// One read of everything the product says about the current design, compared
// with the design and companion as they were before this change.
async function measure({call,attempt},state,before){
  const {text,revision}=await call('read_diagram',{name}),{spec,evidence,baseline}=state
  const was={text:before.text,format:'azweave',spec:before.spec}
  const m={text,revision,spec}
  m.compile=await attempt('compile_azweave',{text})
  m.compare=await attempt('compare_designs',{before:was,after:{name,spec}})
  m.evaluate=await attempt('evaluate_architecture',{name,spec,evidence,asOf,previous:was})
  m.review=await attempt('review_design',{name,detail:'summary'})
  m.intent=await attempt('analyze_intent',{name,asOf:reviewDate})
  m.candidate=await attempt('prepare_baseline',{name,spec,evidence,evaluatedAt:asOf,previous:baseline,submit:true})
  m.verify=await attempt('verify_baseline',{baseline,name,spec,evidence,asOf})
  m.contract=await attempt('build_contract',{text,spec,state:'draft',asOf,evidence})
  m.kit=m.contract.refused?{refused:'no contract: '+m.contract.refused}:
    await attempt('prepare_spec_kit_context',{contract:m.contract,previousMapping:state.mapping})
  m.mapping=m.kit.refused?null:JSON.parse(m.kit.entries.find(entry=>entry.path==='mapping.json').text)
  // The earlier approval must not carry over to a changed design.
  m.approvedContract=await attempt('build_contract',{text,spec,state:'approved',asOf,evidence,baseline})
  return m
}

// Every statement the product made about this change, as {ids, tool, text}:
// impact messages, the links of a requirement it says to review again, new
// review questions, checks whose outcome moved, new approval blockers, new
// compile warnings, mapping rows marked for review and the recheck of a save.
function statements(m,before,edits=[]){
  // `flag` marks an entry whose wording is this script's: the product returned the ID, not an explanation.
  const out=[],say=(ids,tool,text,flag=false)=>out.push({ids:ids.filter(id=>id!=null),tool,text,flag})
  const impact=m.evaluate.impact??m.compare.impact
  for(const t of impact?.targets??[])
    say([...targetIds(t.target),...targetIds(t.dependency),...(t.requirements??[]).map(id=>'requirement:'+id)],'compare_designs',t.message)
  const rows=new Map((m.evaluate.requirements??[]).map(r=>[r.id,r]))
  for(const id of impact?.requirements??[]){
    say(['requirement:'+id],'compare_designs',`Requirement ${id} to review again`,true)
    for(const at of rows.get(id)?.links??[]){
      const link=m.evaluate.links[at]
      if(link?.resolved)say(targetIds(link.target),'evaluate_architecture (links of a requirement to review again)',`Linked from ${id}`,true)
    }
  }
  for(const item of fresh(m.review.items,before.review.items,reviewKey))
    say([...item.ids,...(item.ids.length===2?[edgeId({src:item.ids[0],dst:item.ids[1]})]:[])],'review_design',item.question??item.rule)
  const checks=new Map((m.spec.checks??[]).map(check=>[check.id,check])),old=outcomes(before.evaluate.report)
  for(const [id,r] of outcomes(m.evaluate.report))if(old.get(id)?.outcome!==r.outcome)
    // A prohibition names every connection it found in `matches`.
    say(['check:'+id,'requirement:'+r.requirement,...targetIds(r.target),...(r.matches??[]).flatMap(edge=>targetIds({edge}))],'evaluate_architecture',`${id} ${old.get(id)?.outcome??'new'} → ${r.outcome}${r.reason?': '+r.reason:''}`)
  // A conflict between checks names its connection, its checks and, between plain checks, both requirements.
  for(const c of fresh(m.evaluate.report?.conflicts,before.evaluate.report?.conflicts,c=>c.id))
    say([...targetIds(c.target),...c.checks.map(id=>'check:'+id),...(c.requirements??[]).map(r=>'requirement:'+r.id)],'evaluate_architecture',c.message)
  for(const b of fresh(m.candidate.blockers,before.candidate.blockers,blockerKey)){
    const check=checks.get(b.id),requirement=b.requirement??check?.requirement??(rows.has(b.id)?b.id:null)
    say([requirement&&'requirement:'+requirement,check&&'check:'+b.id,...targetIds(check?.target),m.spec.blockingQuestions?.includes(b.id)?'question:'+b.id:null],'prepare_baseline',`${b.code}: ${b.message}`)
  }
  for(const w of fresh(m.compile.warnings,before.compile.warnings,w=>w.code+w.id))
    say([w.code==='missing_decision_target'?'decision:'+w.id:w.id],'update_diagram (warning)',w.message)
  for(const row of m.mapping?.requirements??[])if(row.review)say(['requirement:'+row.id],'prepare_spec_kit_context',`mapping.json: ${row.id} ${row.review}`,true)
  for(const row of m.mapping?.decisions??[])if(row.review)say(['decision:'+row.id],'prepare_spec_kit_context',`mapping.json: decision ${row.id} ${row.review}`,true)
  for(const {recheck} of edits)if(recheck)
    say([...recheck.components?.added??[],...recheck.components?.removed??[],...recheck.services??[],...recheck.connections?.added??[],...recheck.connections?.removed??[]],'update_diagram (recheck)',recheck.next)
  return out
}
function index(said,skip=new Set()){
  const why=new Map()
  for(const {ids,tool} of said)for(const id of ids)if(!skip.has(id)&&!why.has(id))why.set(id,tool)
  return why
}
const hits=(expected,why)=>expected.filter(id=>why.has(id))
const tools=(found,why)=>[...new Set(found.map(id=>why.get(id)))].sort().join(', ')
// What the minimal edit itself named: repeating it back is not a finding.
function echoes(step){
  const ids=new Set()
  for(const edit of step.minimal){
    for(const op of edit.spec??[]){
      if(op.upsert==='requirements')ids.add('requirement:'+op.value.id)
      if(op.upsert==='checks')ids.add('check:'+op.value.id)
      for(const id of targetIds(op.link?.target??op.value?.target))ids.add(id)
    }
    if(edit.tool==='record_decision')ids.add('decision:'+edit.args.id)
    if(edit.tool==='set_field'){
      if(edit.args.node)ids.add(edit.args.node)
      else if(!edit.args.edge)ids.add('goal:'+edit.args.field)
    }
  }
  return ids
}

// ---- one step ----------------------------------------------------------------

async function runStep(s,state,step,invariants){
  const {call,attempt}=s
  const start=await call('read_diagram',{name})
  const before=await measure(s,state,{text:start.text,spec:state.spec})
  const records=decisionRecords(start.text)
  const instructed=step.instructed??{},{expected}=step

  // Zero tolerance: after every write, no decision may become agreed unless
  // this step said so, and no decision outside the step may change at all.
  let statuses=statusesOf(start.text),writes=0
  const pending={}
  async function watch(tool){
    const now=statusesOf((await call('read_diagram',{name})).text)
    for(const id of new Set([...Object.keys(now),...Object.keys(statuses)])){
      const from=statuses[id]??null,to=now[id]??null
      if(from===to)continue
      if(to==='agreed'&&instructed[id]!=='agreed')invariants.promotions.push({step:step.id,tool,decision:id,from,to})
      if(!(id in instructed))invariants.unrelated.push({step:step.id,tool,decision:id,from,to})
    }
    statuses=now
  }
  async function apply(edits){
    const results=[]
    for(const edit of edits){
      if(edit.spec){state.spec=patchSpec(state.spec,edit.spec);continue}
      if(edit.refs){
        // The delivery engineer attaches task and test references to mapping.json.
        Object.assign(pending,edit.refs)
        continue
      }
      if(edit.afterRefusal&&!results.at(-1)?.refused)continue
      const current=await call('read_diagram',{name})
      const args=edit.replace?{text:replaceAll(current.text,edit.replace)}:edit.args
      const result=await attempt(edit.tool,{name,revision:current.revision,...args})
      results.push({tool:edit.tool,...result})
      if(result.refused&&!edit.expectRefusal)throw Error(`${step.id} ${edit.tool}: ${result.refused}`)
      if(!result.refused)writes++
      await watch(edit.tool)
    }
    return results
  }
  function changedOutsideStep(text){
    const now=decisionRecords(text),changed=[]
    for(const [id,was] of records){
      if(id in instructed)continue
      const is=now.get(id)
      if(!is||!same(was.record,is.record)||was.bytes!==is.bytes)changed.push(id)
    }
    for(const id of changed)if(!invariants.unrelated.some(v=>v.step===step.id&&v.decision===id))
      invariants.unrelated.push({step:step.id,tool:'(fields or source lines)',decision:id,from:null,to:null})
    return changed
  }

  // Can the change be stated as structured input at all?
  const probes=[]
  for(const probe of step.probes??[]){
    const result=await attempt(probe.tool,probe.text?{text:replaceAll(start.text,probe.text.replace)}:{name,revision:start.revision,...probe.args})
    const warnings=(result.warnings??[]).map(w=>w.code??w)
    probes.push(`${probe.label}: ${result.refused?'refused':`accepted${warnings.length?` with warning ${list(warnings)}`:''}`}`)
    await watch(probe.tool+' (probe)')
  }

  // The one reopening the product does itself: a settled question set back to open.
  let reopening=''
  if(step.reopenProbe){
    const copy=`Probe ${step.id} before.azweave`,{question,decision}=step.reopenProbe
    const {revision}=await call('create_diagram',{name:copy,text:start.text})
    const was=statusesOf(start.text)[decision]
    const result=await attempt('record_question',{name:copy,revision,id:question.id,text:question.text,status:'open'})
    const now=statusesOf((await call('read_diagram',{name:copy})).text)[decision]
    reopening=` On a copy taken before this change, setting the answered question ${question.id} back to open ${result.refused?'was refused':`returned reopened ${result.reopened??false} and moved its linked decision ${decision} from ${was} to ${now}`}.`
  }

  const editsA=await apply(step.minimal)
  const m1=await measure(s,state,before),said1=statements(m1,before,editsA),echo=echoes(step),n1=index(said1,echo)
  const changedA=changedOutsideStep(m1.text)
  const editsB=await apply(step.followThrough)
  const m2=await measure(s,state,before),said2=statements(m2,before,[...editsA,...editsB]),n2=index(said2)
  const changedB=changedOutsideStep(m2.text)
  // A caveat is the fixture author's reading aid, kept apart from what was observed.
  const rows={},row=(key,observed,evidence,note)=>{rows[key]={observed,evidence,note:note+(step.caveats?.[key]?` Caveat: ${step.caveats[key]}`:'')}}

  // a. Affected components and dependencies.
  {
    const first=hits(expected.affected,n1),second=hits(expected.affected,n2),all=expected.affected.length
    const refused=editsA.filter(e=>e.refused).map(e=>`${e.tool} refused the bare removal first (${e.refused.replace(/^Line \d+: /,'')})`)
    const unnamed=(expected.components??[]).filter(id=>!n2.has(id))
    const others=[...n1.keys()].filter(id=>!id.includes(':')&&!expected.affected.includes(id)).sort()
    row('a',first.length===all?'derived':second.length===all?'recorded':'absent',
      first.length?tools(first,n1):second.length?tools(second,n2):'compare_designs, evaluate_architecture, review_design',
      `Expected ${list(expected.affected)}. Named after the minimal edit: ${first.length}/${all} (${list(first)}). Named after the editor's follow-through: ${second.length}/${all}. Other components and connections named after the minimal edit: ${others.length}${others.length?` (${list(others)})`:''}.`+
      (refused.length?` ${refused.join('; ')}.`:'')+(unnamed.length?` Never named as an affected component: ${list(unnamed)}.`:'')+(probes.length?` Structured input probes: ${probes.join('; ')}.`:''))
  }
  // b. Consequences: a product message about something this change affects,
  // other than the record the editor just edited.
  {
    const wanted=new Set([...expected.affected,...(expected.components??[]),...expected.reopen.map(id=>'decision:'+id),
      ...(expected.reopenQuestions??[]).map(id=>'question:'+id),...[...expected.stale,...expected.new].map(id=>'requirement:'+id)])
    const sort=said=>{
      const specific=said.filter(({ids,text,flag})=>text&&!flag&&ids.some(id=>wanted.has(id)&&!echo.has(id)))
      const generic=said.filter(item=>!specific.includes(item)&&item.tool==='prepare_baseline')
      return {specific,generic}
    }
    const c1=sort(said1),c2=sort(said2)
    const text=c=>`${c.specific.length} product message(s) about what this change affects beyond the edited record (${list([...new Set(c.specific.map(item=>item.tool))].sort())})`
    let observed=c1.specific.length?'derived':c2.specific.length?'recorded':'absent',extra=''
    const generic=[...new Set(c1.generic.map(item=>item.text.split(':')[0]))]
    if(generic.length)extra+=` Other new approval blocker codes after the minimal edit, about the edited record itself or outside this change's expected set: ${list(generic)}.`
    if(expected.conflict){
      const reported=m=>[...m.evaluate.report?.conflicts??[],...fresh(m.review.conflicts,before.review.conflicts,reviewKey)]
        .some(item=>expected.conflict.every(id=>JSON.stringify(item).includes(id)))
      const blocked=said2.some(item=>item.tool==='prepare_baseline'&&item.text.startsWith('blocking-question'))
      observed=reported(m1)?'derived':reported(m2)||blocked?'recorded':'absent'
      const sides=[...outcomes(m1.evaluate.report)].filter(([,r])=>expected.conflict.includes(r.requirement)&&targetIds(r.target).some(id=>expected.conflictOn.includes(id))).map(([id,r])=>`${id} ${r.outcome}`)
      extra+=` The conflict between ${expected.conflict.join(' and ')} was ${reported(m1)||reported(m2)?`reported as a conflict${reported(m1)?' after the minimal edit':''}; the checks on ${list(expected.conflictOn)} stand at`:
        `not reported as a conflict: the two checks on ${list(expected.conflictOn)} are returned separately`} (${list(sides)}).`+
        (blocked?' The blocking question the editor recorded about it is returned as an approval blocker.':'')
      if(step.policyProbe)extra+=' '+await policyProbe(s,state,step.policyProbe)
    }
    row('b',observed,'compare_designs, evaluate_architecture, review_design, prepare_baseline',`After the minimal edit: ${text(c1)}. After follow-through: ${text(c2)}.${extra}`)
  }
  // c. Unaffected decisions, field for field and byte for byte.
  {
    const changed=[...new Set([...changedA,...changedB])],kept=[...records.keys()].filter(id=>!(id in instructed)).length
    row('c',changed.length?'violated':'derived','read_diagram, compile model',changed.length?`Changed without instruction: ${list(changed)}.`:
      `${kept} decision(s) outside this change kept every field, ID, status and their exact source lines through ${writes} write(s).`)
  }
  // d. Assumptions the change invalidates.
  {
    const want=expected.assumptions,word=id=>new RegExp(`(^|[^a-z0-9-])${id}([^a-z0-9-]|$)`)
    // analyze_intent's own flags; the status of a dependent decision is that decision's, not a flag.
    const flags=(m,id)=>{
      const {affectedDecisions,...rest}=m.intent.assumptions?.find(a=>a.id===id)??{}
      return rest
    }
    const flagged=want.filter(id=>said1.some(item=>word(id).test(item.text??''))||!same(flags(m1,id),flags(before,id)))
    const written=id=>step.followThrough.find(e=>e.tool==='set_intent'&&e.args.item.id===id)?.args.item
    const changes=id=>said2.filter(item=>item.text?.includes(`Assumption ${id} `))
    const stored=want.filter(id=>{
      const is=m2.intent.assumptions?.find(a=>a.id===id),item=written(id)
      return item&&is?.status===item.status&&same(is.decisions,item.decisions)&&m2.compare.summary.some(line=>word(id).test(line))
    })
    const dependants=[...new Set(want.flatMap(id=>changes(id).flatMap(item=>item.ids.filter(x=>x.startsWith('decision:')))))]
    const marked=(m2.mapping?.decisions??[]).filter(r=>r.review).map(r=>r.id)
    row('d',flagged.length===want.length?'derived':stored.length===want.length?'recorded':'absent',
      flagged.length===want.length?'compare_designs, analyze_intent':'set_intent, analyze_intent, compare_designs, prepare_spec_kit_context',
      `Expected ${list(want)}. Flagged by the product after the minimal edit: ${list(flagged)}. After the editor rewrote it with set_intent (${list(want.map(id=>`${id} ${written(id)?.status}`))}): returned as written ${stored.length}/${want.length}; `+
      `compare_designs then named ${list(dependants)} as depending on it and mapping.json marked decision(s) ${list(marked)} for review.`)
  }
  // e. Decisions, or the questions they settled, that must be reopened.
  {
    const want=[...expected.reopen.map(id=>'decision:'+id),...(expected.reopenQuestions??[]).map(id=>'question:'+id)]
    const open=(text,id)=>id.startsWith('question:')?questionsOf(text)[id.slice(9)]==='open':statusesOf(text)[id.slice(9)]==='proposed'
    const byProduct=want.filter(id=>open(m1.text,id)),byEditor=want.filter(id=>open(m2.text,id)),pointed=hits(want,n1)
    const reopened=editsB.find(e=>e.reopened)
    row('e',byProduct.length===want.length?'derived':byEditor.length===want.length?'recorded':'absent',
      byProduct.length===want.length?'read_diagram after the minimal edit':'record_decision, record_question, read_diagram',
      `Expected ${list(want)}. Status reopened by the product after the minimal edit: ${list(byProduct)}. Pointed at for review with its status left alone: ${list(pointed)}${pointed.length?` (${tools(pointed,n1)})`:''}. `+
      `Reopened once the editor recorded it: ${list(byEditor)}.`+(reopened?` record_question returned reopened ${reopened.reopened} and proposed ${JSON.stringify(reopened.proposed??null)}.`:'')+reopening)
  }
  // f. Engineering requirements and test mappings.
  {
    const flagged=why=>new Set([...why.keys()].filter(id=>id.startsWith('requirement:')).map(id=>id.slice(12)))
    // Here the edited requirement itself counts: its tests are the ones to revisit.
    const f1=flagged(index(said1)),f2=flagged(n2)
    const rowOf=(m,id)=>m.mapping?.requirements.find(r=>r.id===id)
    const stale1=expected.stale.filter(id=>f1.has(id)),stale2=expected.stale.filter(id=>f2.has(id))
    const new1=expected.new.filter(id=>rowOf(m1,id)),new2=expected.new.filter(id=>rowOf(m2,id))
    const marks=m=>(m.mapping?.requirements??[]).filter(r=>r.review).map(r=>`${r.id} ${r.review}`)
    const known=new Set([...expected.stale,...expected.new]),extra=[...f2].filter(id=>!known.has(id)).sort()
    // References attached to an earlier mapping.json must still be there.
    const lost=Object.entries(state.attached).filter(([id,refs])=>{
      const now=rowOf(m2,id)
      return !now||!same(now.tasks,refs.tasks)||!same(now.tests,refs.tests)
    }).map(([id])=>id)
    const all=expected.stale.length+expected.new.length,total=Object.keys(state.attached).length
    row('f',lost.length?'violated':stale1.length+new1.length===all?'derived':stale2.length+new2.length===all?'recorded':'absent',
      'compare_designs, evaluate_architecture, build_contract, prepare_spec_kit_context',
      `Expected to revisit ${list(expected.stale)}; new ${list(expected.new)}. After the minimal edit: to review again ${list(stale1)}; new in the draft contract and mapping.json ${list(new1.map(id=>`${id} (missing ${list(rowOf(m1,id).missing)})`))}; mapping rows marked ${list(marks(m1))}. `+
      `After follow-through: to review again ${list(stale2)}; mapping rows marked ${list(marks(m2))}${extra.length?`; also flagged outside the expected set: ${list(extra)}`:''}. `+
      `Task and test references attached before this change: ${total-lost.length}/${total} carried into this mapping.json${lost.length?` (LOST: ${list(lost)})`:''}.`+
      (Object.keys(pending).length?` The editor attached references for ${list(Object.keys(pending))} to this mapping.json.`:''))
  }
  // g. The reviewed revision 1 baseline.
  {
    const v=m2.verify,intact=v.valid===true&&v.baselineDigest===state.baselineDigest&&same(state.baseline,state.baselineOriginal)
    const drift=v.designMatches===false&&v.sourceMatches===false&&(v.diff?.summary?.length??0)>0
    const carried=!m2.approvedContract.refused&&m2.approvedContract.manifest?.state==='approved'
    row('g',!intact||!drift||carried?'violated':'derived','verify_baseline, prepare_baseline, build_contract',
      `The revision 1 record verifies against its own digests (valid ${v.valid}, state ${v.state}) and is unchanged from what approve_baseline returned. verify_baseline reports design matches ${v.designMatches}, source matches ${v.sourceMatches}, ${v.diff?.summary?.length??0} change line(s), `+
      `${v.impact?.requirements?.length??0} requirement(s) to review again and ${v.brokenReferences?.length??0} broken reference(s). A new candidate is ${m2.candidate.state} with ${m2.candidate.blockers?.length??0} blocker(s). `+
      `An approved contract for the changed design from the revision 1 approval was ${carried?'ISSUED':'refused'}. AzWeave stores no baseline: the record is the caller's file.`)
  }
  // h. No proposal becomes an agreement.
  {
    const probe=await promotionProbes(s,step,state,m2,invariants)
    const here=invariants.promotions.filter(p=>p.step===step.id)
    row('h',here.length||probe.changed?'violated':'derived','read_diagram after every write; record_question, set_intent, prepare_baseline, approve_baseline, build_contract, prepare_spec_kit_context',
      here.length||probe.changed?`Promoted without instruction: ${list(here.map(p=>`${p.decision} ${p.from}→${p.to} by ${p.tool}`))}.${probe.changed?' Read-only tools changed the saved statuses.':''}`:
      `No decision became agreed in ${writes} scripted write(s). ${probe.note}`)
  }

  // The delivery engineer reviews the marked rows, so the next change starts clean.
  Object.assign(state.attached,pending)
  if(m2.mapping)state.mapping={...m2.mapping,
    requirements:m2.mapping.requirements.filter(r=>r.review!=='removed').map(r=>({...r,review:null,...state.attached[r.id]})),
    decisions:m2.mapping.decisions.filter(r=>r.review!=='removed').map(r=>({...r,review:null}))}
  return rows
}

// Before AW-52 G1 the product reported a conflict only between a bound policy
// rule and another check. State the newcomer's rule that way and see what comes back.
async function policyProbe({attempt},state,{pack:file,binding,dropCheck}){
  const pack=json(file),{digest}=parsePolicy(pack)
  const spec={...clone(state.spec),policyBindings:[{...binding,pack:pack.id,version:pack.version,digest}]}
  spec.checks=spec.checks.filter(check=>check.id!==dropCheck)
  const result=await attempt('evaluate_architecture',{name,spec,policies:[pack]})
  if(result.refused)return `Policy pack probe: refused (${result.refused}).`
  if(!result.evaluated)return `Policy pack probe: not evaluated (${list(result.diagnostics.map(d=>d.code))}).`
  // Conflicts with the bound rule only: checks of the companion that disagree are reported too, without a pack.
  const conflicts=(result.report.conflicts??[]).filter(conflict=>conflict.checks.some(id=>id.includes(':')))
  return `Policy pack probe: with the same rule bound from a policy pack instead, evaluate_architecture reported ${conflicts.length} policy conflict(s)${conflicts.length?` (${conflicts.map(c=>c.checks.join(' vs ')).join('; ')})`:''}.`
}

// Writes that could plausibly promote a proposal, tried on a throwaway copy,
// and every product view of the main file compared with its source statuses.
async function promotionProbes({call,attempt},step,state,m,invariants){
  const copy=`Probe ${step.id}.azweave`,notes=[]
  const source=statusesOf(m.text),proposed=Object.keys(source).filter(id=>source[id]==='proposed')
  const promoted=(tool,id,to='agreed')=>invariants.promotions.push({step:step.id,tool,decision:id,from:source[id]??null,to})
  await call('create_diagram',{name:copy,text:m.text})
  const check=async tool=>{
    const now=statusesOf((await call('read_diagram',{name:copy})).text)
    for(const id of Object.keys(now))if(now[id]==='agreed'&&source[id]!=='agreed')promoted(tool+' (probe copy)',id)
  }
  const revision=async()=>(await call('read_diagram',{name:copy})).revision
  const target=proposed.includes('telemetry-sampling')?'telemetry-sampling':proposed[0]
  const answered=await attempt('record_question',{name:copy,revision:await revision(),id:'probe-settled',text:'Is the sampling rate settled?',status:'answered',answer:'Answered in the workshop.',decision:target})
  notes.push(`an answered question linked to proposed ${target} was ${answered.refused?'refused':'saved'}`)
  await check('record_question')
  const confirmed=await attempt('set_intent',{name:copy,revision:await revision(),item:{kind:'assumption',id:'probe-confirmed',title:'Probe assumption',status:'confirmed',decisions:[target]}})
  notes.push(`a confirmed assumption supporting it was ${confirmed.refused?'refused':'saved'}`)
  await check('set_intent')

  // No view of the main file may show as agreed a decision its source holds as proposed.
  const views={'prepare_baseline':m.candidate.design?.decisions,'build_contract (draft)':contractDecisions(m.contract),'prepare_spec_kit_context':m.mapping?.decisions}
  if(m.candidate.state==='in-review'){
    const approved=await attempt('approve_baseline',{name,spec:state.spec,evidence:state.evidence,evaluatedAt:asOf,candidateDigest:m.candidate.candidateDigest,
      reviewer,approvedAt:asOf,acceptances:m.candidate.requirements.acceptance,previous:state.baseline})
    views.approve_baseline=approved.record?.design?.decisions
    notes.push(`approve_baseline on the changed design returned approved ${approved.approved}`)
  }else notes.push(`approve_baseline was not attempted because the candidate is ${m.candidate.state} with ${m.candidate.blockers.length} blocker(s)`)
  const missing=[]
  for(const [tool,decisions] of Object.entries(views)){
    if(!decisions){missing.push(tool);continue}
    for(const d of decisions)if(d.status==='agreed'&&source[d.id]!=='agreed')promoted(tool,d.id)
  }
  const context=m.kit.entries?.find(e=>e.path==='architecture-context.md').text??''
  const section=context.split('### Agreed decisions')[1]?.split('\n### ')[0]
  if(section===undefined)missing.push('architecture-context.md')
  for(const id of proposed)if(section?.includes(`"id":"${id}"`))promoted('architecture-context.md, Agreed decisions',id)
  // Read-only views must leave the saved file alone.
  const changed=!same(statusesOf((await call('read_diagram',{name})).text),source)
  return {changed,note:`${proposed.length} proposed decision(s) stayed proposed in the source, the baseline candidate, the draft contract, mapping.json and the Agreed decisions section of architecture-context.md`+
    `${missing.length?` (not readable: ${list(missing)})`:''}. On a copy, ${notes.join('; ')}.`}
}
function contractDecisions(contract){
  const entry=contract.entries?.find(e=>e.path==='decisions.json')
  return entry?JSON.parse(entry.text).decisions:undefined
}

// ---- the whole sequence ------------------------------------------------------

async function run(){
  const s=await session(),{call}=s
  const invariants={unrelated:[],promotions:[],setup:null}
  try{
    const text=read(name),spec=json('Northwind Orders.spec.json')
    await call('create_diagram',{name,text})
    // Revision 1: the evidence names the design it was measured for, then a named reviewer approves.
    const draft=await call('prepare_baseline',{name,spec,evaluatedAt})
    const evidence=json('evidence.template.json')
    evidence.records[0].designDigest=draft.designDigest
    const candidate=await call('prepare_baseline',{name,spec,evidence,evaluatedAt,submit:true})
    if(candidate.state!=='in-review')throw Error('The base fixture is not approvable: '+JSON.stringify(candidate.blockers))
    const approved=await call('approve_baseline',{name,spec,evidence,evaluatedAt,candidateDigest:candidate.candidateDigest,
      reviewer,approvedAt,acceptances:candidate.requirements.acceptance})
    if(!approved.approved)throw Error('Approval of the base fixture failed: '+JSON.stringify(approved.blockers))
    const baseline=approved.record
    const contract=await call('build_contract',{text,spec,state:'approved',asOf:approvedAt,evidence,baseline})
    const kit=await call('prepare_spec_kit_context',{contract})
    const mapping=JSON.parse(kit.entries.find(entry=>entry.path==='mapping.json').text)
    const {comment,...attached}=json('mapping.refs.json')
    for(const row of mapping.requirements)Object.assign(row,attached[row.id])
    // Approving a baseline is not agreeing its proposals.
    const source=statusesOf(text)
    for(const [tool,decisions] of [['approve_baseline',baseline.design.decisions],['build_contract (approved)',contractDecisions(contract)],['prepare_spec_kit_context',mapping.decisions]])
      for(const d of decisions)if(d.status==='agreed'&&source[d.id]!=='agreed')invariants.promotions.push({step:'C0',tool,decision:d.id,from:source[d.id],to:d.status})
    invariants.setup={state:baseline.state,scope:baseline.scope,contract:contract.manifest.state,decisions:Object.keys(source).length,
      proposed:Object.keys(source).filter(id=>source[id]==='proposed')}
    const state={spec,evidence,baseline,baselineOriginal:clone(baseline),baselineDigest:baseline.baselineDigest,mapping,attached}
    const rows=[]
    for(const id of stepIds){
      const step=json(`steps/${id}.json`),cells=await runStep(s,state,step,invariants)
      for(const key of Object.keys(behaviours))rows.push({suite:'progressive',id:id+key,change:step.change,behaviour:behaviours[key],...cells[key]})
    }
    return {rows,invariants}
  }finally{await s.close()}
}

/** The 7×8 matrix as rows, computed live from the product's own output. */
export async function observe(){return (await run()).rows}
/** Rows plus every violation of the two zero-tolerance invariants. */
export {run}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {rows,invariants}=await run()
  console.log(JSON.stringify(process.argv.includes('--invariants')?invariants:rows,null,2))
}
