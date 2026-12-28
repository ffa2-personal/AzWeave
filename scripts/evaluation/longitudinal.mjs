// Longitudinal architecture management evaluation.
//
// Replays six simulated months of one architecture through the real MCP write
// tools in a fresh temporary library, then asks what a new architect could
// reconstruct from the persisted artifacts alone: the files in that folder and
// what read-only tools return from them. Nothing here changes the product and
// no outcome is written by hand: every row comes from a probe over real output.
//
//   node scripts/evaluation/longitudinal.mjs            rows as JSON
//   node scripts/evaluation/longitudinal.mjs --log      rows and the replay log
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const root=join(import.meta.dirname,'..','..')
const fixtures=join(root,'test','fixtures','evaluation','longitudinal')
const fixture=name=>fs.readFileSync(join(fixtures,name),'utf8')
const timeline=await import(pathToFileURL(join(fixtures,'timeline.mjs')).href)
const {diagram,kept,steps,contributors,readAt}=timeline

// One MCP server process per session, all on the same isolated library. A
// session may carry a contributor label, the way a user sets one: in the
// environment the server is started with.
async function connect(dir,{flags=[],contributor}={}){
  const client=new Client({name:'longitudinal-evaluation',version:'1'})
  // No inherited AZWEAVE_DIR or label: the server may only ever see the temporary folder.
  const env={AZWEAVE_DIR:dir,...(contributor&&{AZWEAVE_CONTRIBUTOR:contributor})}
  for(const key of ['PATH','Path','SystemRoot','TEMP','TMP','HOME','USERPROFILE'])if(process.env[key])env[key]=process.env[key]
  await client.connect(new StdioClientTransport({command:process.execPath,args:[join(root,'mcp.mjs'),...flags],env,cwd:root,stderr:'ignore'}))
  // Returns what the server returned, including a refusal.
  const call=async(name,args)=>{
    const result=await client.callTool({name,arguments:args})
    return result.isError?{refused:result.content?.[0]?.text??'refused'}:result.structuredContent
  }
  const fields=async()=>Object.fromEntries((await client.listTools()).tools.map(tool=>[tool.name,Object.keys(tool.inputSchema.properties??{})]))
  return {call,fields,close:()=>client.close()}
}

const writes=['create','call','edit','studio']
// Replay the timeline. Returns the log of what each step actually returned.
export async function replay(dir){
  const sessions=new Map(),baselines={},digests={},log=[],history=[]
  const path=name=>join(dir,name)
  const keep=(name,value)=>fs.writeFileSync(path(name),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n')
  const read=name=>fs.readFileSync(path(name),'utf8')
  const session=async by=>{
    if(!sessions.has(by))sessions.set(by,{...await connect(dir,{contributor:contributors[by].name}),revision:null})
    return sessions.get(by)
  }
  const must=(step,result)=>{
    if(result?.refused)throw Error(`${step.id} ${step.do} ${step.tool??''} was refused: ${result.refused}`)
    return result
  }
  const reviewInputs=evaluatedAt=>({name:diagram,spec:read(kept.spec),
    ...(fs.existsSync(path(kept.evidence))&&{evidence:read(kept.evidence)}),evaluatedAt})
  try{
    for(const step of steps){
      const s=await session(step.by),entry={id:step.id,date:step.date,by:step.by,do:step.do,...(step.tool&&{tool:step.tool})}
      if(step.do==='create'){
        const made=must(step,await s.call('create_diagram',{name:diagram,text:fixture(step.source)}))
        s.revision=made.revision
      }else if(step.do==='read'){
        s.revision=must(step,await s.call('read_diagram',{name:diagram})).revision
        entry.read=s.revision
      }else if(step.do==='call'){
        const args={name:diagram,revision:s.revision,...step.args,...(step.withSpec&&{spec:read(kept.spec)})}
        const result=must(step,await s.call(step.tool,args))
        s.revision=result.revision
        Object.assign(entry,{warnings:(result.warnings??[]).map(w=>w.code??w),
          ...(result.impact&&{impact:result.impact}),...(result.recheck&&{recheck:result.recheck})})
      }else if(step.do==='edit'){
        const current=must(step,await s.call('read_diagram',{name:diagram}))
        const drop=step.remove.map(r=>RegExp(r))
        const text=current.text.split('\n').filter(line=>!drop.some(r=>r.test(line))).join('\n')
        const result=must(step,await s.call('update_diagram',{name:diagram,text,revision:current.revision}))
        s.revision=result.revision
        Object.assign(entry,{warnings:(result.warnings??[]).map(w=>w.code??w),...(result.recheck&&{recheck:result.recheck})})
      }else if(step.do==='keep'){
        keep(kept[step.file],fixture(step.from))
        entry.file=kept[step.file]
      }else if(step.do==='evidence'){
        // A measurement names the design it was taken for. Records kept from an
        // earlier bundle keep the digest they were recorded with.
        const evaluated=must(step,await s.call('evaluate_architecture',{name:diagram,spec:read(kept.spec)}))
        const records=step.records.flatMap(name=>JSON.parse(fixture(name)).records)
          .map(record=>({...record,designDigest:digests[record.id]??=evaluated.report.designDigest}))
        keep(kept.evidence,{schemaVersion:1,records})
        Object.assign(entry,{file:kept.evidence,designDigest:evaluated.report.designDigest})
      }else if(step.do==='approve'){
        const inputs={...reviewInputs(step.evaluatedAt),...(step.previous&&{previous:baselines[step.previous].record})}
        const candidate=must(step,await s.call('prepare_baseline',{...inputs,submit:true}))
        if(candidate.blockers.length)throw Error(`${step.id} candidate is blocked: ${JSON.stringify(candidate.blockers)}`)
        const result=must(step,await s.call('approve_baseline',{...inputs,candidateDigest:candidate.candidateDigest,
          reviewer:step.reviewer,approvedAt:step.approvedAt,acceptances:candidate.requirements.acceptance}))
        if(!result.approved)throw Error(`${step.id} was not approved: ${JSON.stringify(result.blockers)}`)
        const file=`Contoso Claims.baseline-${result.record.baselineDigest.slice(0,12)}.json`
        keep(file,result.record)
        baselines[step.as]={file,record:result.record}
        Object.assign(entry,{file,state:candidate.state,baselineDigest:result.record.baselineDigest})
      }else if(step.do==='stale'){
        const result=await s.call(step.tool,{name:diagram,revision:s.revision,...step.args})
        Object.assign(entry,{refused:!!result?.refused,message:result?.refused??null})
      }else if(step.do==='close'){
        await s.close()
        sessions.delete(step.by)
      }else if(step.do==='studio'){
        // Studio downloads the saved text with an origin line naming the version it opened.
        const opened=must(step,await s.call('read_diagram',{name:diagram}))
        const edited=opened.text.replace(...step.replace)
        if(edited===opened.text)throw Error(`${step.id} the Studio edit changed nothing`)
        const copy=edited.replace(/\n?$/,`\n# @origin ${JSON.stringify({name:diagram,revision:opened.revision})}\n`)
        const compared=must(step,await s.call('compare_studio_copy',{name:diagram,text:copy}))
        if(!compared.canSave)throw Error(`${step.id} the Studio copy cannot be saved: ${compared.message}`)
        const saved=must(step,await s.call('save_studio_copy',{name:diagram,text:copy,revision:compared.revision}))
        s.revision=saved.revision
        Object.assign(entry,{state:compared.state,summary:compared.summary})
      }else if(step.do==='contract'){
        const {text}=must(step,await s.call('read_diagram',{name:diagram}))
        const contract=must(step,await s.call('build_contract',{text,spec:read(kept.spec),evidence:read(kept.evidence),
          baseline:baselines[step.baseline].record,state:'approved',asOf:step.asOf}))
        keep(kept.contract,contract)
        entry.file=kept.contract
      }else if(step.do==='drift'){
        const report=must(step,await s.call('compare_implementation',{contract:read(kept.contract),snapshot:read(kept[step.snapshot]),
          baselineDigest:baselines[step.baseline].record.baselineDigest,environment:'pilot',asOf:step.asOf,maxAgeMs:step.maxAgeMs}))
        entry.items=report.items.map(({target,field,status})=>[target.node,field,status].join(' '))
      }else throw Error('Unknown step '+step.do)
      if(writes.includes(step.do)){
        // Ground truth for the probes only: the reader is never given it.
        entry.revision=s.revision
        history.push({step:step.id,revision:s.revision,text:read(diagram)})
      }
      log.push(entry)
    }
  }finally{
    for(const s of sessions.values())await s.close().catch(()=>{})
  }
  return {log,history}
}

// What a new architect has: the folder, and a read-only session on it. Nothing
// is taken from the replay's memory, so baselines are found by reading the folder.
export async function gather(dir){
  const reader=await connect(dir,{flags:['--read-only']}),editor=await connect(dir)
  try{
    const files=fs.readdirSync(dir).sort()
    const text=name=>fs.existsSync(join(dir,name))?fs.readFileSync(join(dir,name),'utf8'):null
    const spec=text(kept.spec),evidence=text(kept.evidence),contract=text(kept.contract)
    const baselines=files.filter(name=>/\.baseline-[0-9a-f]+\.json$/.test(name)).map(file=>({file,record:JSON.parse(text(file))}))
      .sort((a,b)=>a.record.approval.approvedAt.localeCompare(b.record.approval.approvedAt))
    // Listing a write session's tools writes nothing. It shows which arguments a write can carry.
    const all=await editor.fields(),readable=await reader.fields()
    const context={files,spec,evidence,contract,baselines,
      writeFields:Object.fromEntries(Object.entries(all).filter(([name])=>!(name in readable))),
      texts:Object.fromEntries(files.map(name=>[name,text(name)])),
      listed:await reader.call('list_diagrams',{}),
      source:await reader.call('read_diagram',{name:diagram}),
      inspect:await reader.call('inspect_diagram',{name:diagram}),
      documentation:await reader.call('list_documentation',{name:diagram}),
      // The save log, as the read tool returns it.
      history:await reader.call('diagram_history',{name:diagram,limit:500}),
      review:await reader.call('review_design',{name:diagram,detail:'summary'}),
      summary:await reader.call('design_summary',{name:diagram,spec,evidence,asOf:readAt}),
      evaluated:await reader.call('evaluate_architecture',{name:diagram,spec,evidence,asOf:readAt}),
      // Can a read tool open a kept file when given its name instead of its content?
      byName:{
        spec:await reader.call('evaluate_architecture',{name:diagram,spec:kept.spec}),
        baseline:await reader.call('verify_baseline',{name:diagram,spec,baseline:baselines[0]?.file??'missing.json'})
      },
      verified:[],drift:{}}
    for(const {record} of baselines)context.verified.push(await reader.call('verify_baseline',{baseline:record,name:diagram,spec,evidence,asOf:readAt,
      others:baselines.map(b=>b.record).filter(other=>other!==record)}))
    // The kept snapshots are read with a limit wide enough to cover their age on the reading date.
    for(const kind of ['iac','observed'])context.drift[kind]=await reader.call('compare_implementation',{contract,snapshot:text(kept[kind]),
      baselineDigest:baselines.at(-1)?.record.baselineDigest,environment:'pilot',asOf:readAt,maxAgeMs:90*86400000})
    return context
  }finally{await reader.close();await editor.close()}
}

// A fact is one thing the new architect needs for an answer.
//   record   a field of a product record made for it (decision, question, baseline)
//   derived  computed by a read tool from the persisted artifacts
//   note     present only because someone chose to write or keep it
// recoverable: every fact found and none of them a note. lost: none found.
function classify(facts,extra=''){
  const found=facts.filter(f=>f.found),missing=facts.filter(f=>!f.found),notes=found.filter(f=>f.kind==='note')
  const observed=!found.length?'lost':!missing.length&&!notes.length?'recoverable':'partial'
  const source=found.length?[...new Set(found.map(f=>f.via))].join('; '):null
  const note=[missing.length&&'Missing: '+missing.map(f=>f.need).join('; ')+'.',
    notes.length&&'Depends on the author: '+notes.map(f=>`${f.need} (${f.caveat??'only if the author writes it'})`).join('; ')+'.',extra.trim()].filter(Boolean).join(' ')
  return {observed,source,note}
}
const fact=(need,kind,via,found,caveat)=>({need,kind,via,found:!!found,...(caveat&&{caveat})})
const stepOf=id=>steps.find(step=>step.id===id)
// The saved revisions the save log lists, as the read tool returned them.
const saves=c=>(c.history?.entries??[]).filter(e=>e.event==='created'||e.event==='saved')
const nameOf=by=>contributors[by].name

// Each probe reads the gathered context `c`. `truth` is the replay's own record
// and is used only to check whether something the replay did has left a trace.
const probes=[
  ['Q1','Why was the session cache removed, when, and by whom?',(c,truth,found)=>{
    const removal=steps.find(step=>step.do==='edit'),july=c.baselines[0]?.record,latest=c.baselines.at(-1)?.record
    const has=record=>record?.design.graph.nodes.some(node=>node.id==='cache')
    const reason=c.inspect.model.questions?.find(q=>q.on?.node==='cache'&&q.status==='answered'&&q.answer)
    const bracket=has(july)&&!has(latest)?` The approved records only bracket it between ${july.approval.approvedAt.slice(0,10)} and ${latest.approval.approvedAt.slice(0,10)}.`:''
    return classify([
      fact('that it was removed','derived','verify_baseline with the July baseline (diff.summary)',c.verified[0]?.diff?.summary.includes('Removed service cache')),
      fact('why it was removed','note','inspect_diagram model.questions (answer of '+(reason?.id??'a question')+')',reason,
        'only if the author writes it; the answered question still points at the removed node and nothing links it to the removal'),
      fact('the date of the removal','record','',found(removal.date)),
      // The label on the log entry of the revision that removed it, not a name found anywhere.
      fact('who removed it','record','diagram_history (contributor of the removing revision, unverified)',found(nameOf(removal.by))||
        saves(c).some(e=>e.revision===truth.log.find(entry=>entry.id===removal.id).revision&&e.contributor?.label===nameOf(removal.by)))],bracket)
  }],
  ['Q2','Which decision superseded which, and why?',c=>{
    const decisions=c.inspect.model.decisions??[],next=decisions.find(d=>d.supersedes),old=decisions.find(d=>d.id===next?.supersedes)
    const via='inspect_diagram model.decisions'
    return classify([
      fact('the superseding decision names the one it replaces','record',via,next&&old),
      fact('the replaced decision is marked superseded','record',via,old?.status==='superseded'),
      fact('the reason, in the rationale of the new decision','record',via,next?.rationale),
      fact('the date of the new decision','record',via,next?.date)],
      /supersedes/i.test(c.summary.markdown??'')?'':'design_summary lists the superseded decision but not which decision replaced it.')
  }],
  ['Q3','What did the architecture look like when it was last approved, and what changed since?',c=>{
    const latest=c.baselines.at(-1)?.record,check=c.verified.at(-1)
    return classify([
      fact('the approved design (services, connections, goals, decisions, questions, requirements)','record','latest kept baseline record (design)',
        latest?.design.graph.services.length&&latest.design.decisions.length&&latest.design.companion.requirements.length),
      fact('the record is intact','derived','verify_baseline (valid)',check?.valid===true),
      fact('the changes since the approval','derived','verify_baseline (diff.summary, impact.requirements)',check?.designMatches===false&&check.diff.summary.length)],
      `Changes reported: ${check?.diff?.summary.join(' | ')}. `+(JSON.stringify(latest??'').includes('Synthetic and fictional evaluation fixture')?'':'The record holds the normalized design and digests, not the source text or its comments. ')+'It exists only because the user kept the record the tool returned.')
  }],
  ['Q4','Was the history of the renamed component (decisions, questions and requirements linked to the old ID) carried over?',c=>{
    const decision=c.inspect.model.decisions?.find(d=>d.id==='private-sql')
    const lines=c.verified.flatMap(v=>v.diff?.summary??[])
    return classify([
      fact('inline decision targets follow the new ID','record','inspect_diagram model.decisions (on)',decision?.on?.dst==='claimsdb'),
      fact('companion links and checks resolve to the new ID','derived','evaluate_architecture (links, checks)',
        c.evaluated.links?.every(link=>link.resolved)&&c.evaluated.links.some(link=>link.target.node==='claimsdb')&&!c.evaluated.checks.diagnostics.length),
      fact('that claimsdb is the earlier db (the rename itself)','derived','verify_baseline (diff.summary)',lines.some(line=>/renamed/i.test(line)&&/claimsdb/.test(line)))],
      lines.includes('Removed service db')&&lines.includes('Added service claimsdb')
        ?'Against the July baseline the rename reads as "Removed service db" and "Added service claimsdb", so the July approval and evidence no longer attach to the component by ID. The companion follows the rename only because the user applied the suggestion rename_node returned.':'')
  }],
  ['Q5','Which evidence has expired, and which requirement does it weaken?',c=>{
    const expired=c.verified.flatMap(v=>v.evidence?.expired??[]),now=c.evaluated.observations?.results.find(r=>r.requirement==='restore-time')
    return classify([
      fact('the expired record and its expiry time','derived','verify_baseline with the July baseline and asOf (evidence.expired)',expired.some(e=>e.id==='drill-july'&&e.expiresAt)),
      fact('the requirement it was recorded for','derived','verify_baseline (evidence.expired[].requirement)',expired.some(e=>e.id==='drill-july'&&e.requirement==='restore-time')),
      fact('the standing of that requirement now','derived','evaluate_architecture (observations, readiness.blockers)',
        now?.outcome==='unknown'&&c.evaluated.readiness.blockers.some(b=>b.code==='evidence-unknown'&&b.requirement==='restore-time'))],
      `Expired: ${expired.map(e=>`${e.id} for ${e.requirement} at ${e.expiresAt}`).join(', ')}. For the current design evaluate_architecture reports the records as ${[...new Set(now?.evidenceRefs.map(r=>r.state))].join(', ')}, so expiry is visible only against the baseline it was approved on.`)
  }],
  ['Q6','Which agreed decisions are no longer reflected in the diagram?',c=>{
    const agreed=id=>c.inspect.model.decisions?.some(d=>d.id===id&&d.status==='agreed')
    const outputs=JSON.stringify([c.review,c.evaluated.readiness,c.evaluated.verification,c.evaluated.orphanDecisions,c.inspect.warnings,c.verified.at(-1)?.impact])
    const violated=c.evaluated.checks?.results.find(r=>r.outcome==='violated'&&r.target.edge?.src==='api'&&r.target.edge.dst==='claimsdb')
    return classify([
      fact('cache-tier: its target was removed','derived','inspect_diagram and review_design warnings (missing_decision_target)',
        agreed('cache-tier')&&c.inspect.warnings.some(w=>w.code==='missing_decision_target'&&w.id==='cache-tier')),
      fact('private-sql: the connection is now public','derived','evaluate_architecture (check sql-path violated on the connection the decision is on)',
        agreed('private-sql')&&violated),
      fact('zone-redundant: the API now declares redundancy none','derived','',
        agreed('zone-redundant')&&(c.review.conflicts?.length||/zone-redundant[^"]*"[^}]*(conflict|contradict|violat|changed)/i.test(outputs)))],
      `review_design lists ${c.review.agreed?.map(d=>d.id).join(', ')} as agreed and reports ${c.review.conflicts?.length} conflicts. The violated check names requirement ${violated?.requirement}, not a decision${JSON.stringify(violated??'').includes('private-sql')?'':'; the reader joins them by the connection'}.`)
  }],
  ['Q7','Where does the implementation diverge from the approved design, and was that divergence accepted?',c=>{
    const different=c.drift.observed.items?.filter(item=>item.status==='different')??[]
    const keys=JSON.stringify([c.drift.observed,c.drift.iac].map(report=>Object.keys(report??{}).concat(Object.keys(report?.items?.[0]??{}))))
    const question=c.inspect.model.questions?.find(q=>/observed/i.test(q.text)&&q.on?.node==='api')
    return classify([
      fact('where it diverges','derived','compare_implementation with the kept contract, snapshot and baseline digest',different.length),
      fact('declared infrastructure and observation kept apart','derived','compare_implementation (sourceKind)',
        c.drift.iac.items?.every(item=>item.sourceKind==='iac')&&c.drift.iac.items.some(item=>item.status==='matched')),
      fact('a recorded acceptance or rejection of the divergence','record','',/accept|waiv|exception/i.test(keys)),
      fact('that the divergence is still under discussion','note','inspect_diagram model.questions ('+(question?.id??'none')+', '+(question?.status??'')+')',question,
        'only if the author writes it; a free-text question that nothing links to the comparison')],
      `Different: ${different.map(i=>`${i.target.node} ${i.field} ${i.intended} → ${i.observed}`).join(', ')}. The product stores neither the snapshot nor the report; the comparison can be repeated only because the user kept the contract and the snapshots.`)
  }],
  ['Q8','What was the customer\'s priority in July, and what is it now?',c=>{
    const july=c.baselines[0]?.record.design,was=july?.companion.requirements.find(r=>r.id==='cost-ceiling')
    const now=c.evaluated.requirements??[],lines=c.verified[0]?.diff?.summary??[]
    const ranking=c.inspect.model.decisions?.find(d=>/above cost|over cost/i.test(d.rationale??''))
    return classify([
      fact('the July stance: cost ceiling agreed and mandatory, with the July goals','record','July kept baseline record (design.companion, design.goals)',
        was?.status==='agreed'&&was.priority==='mandatory'&&july.goals.availability==='99.5%'),
      fact('the current stance: cost ceiling retired, zone resilience agreed','record','evaluate_architecture (requirements, goals) with the kept companion',
        now.find(r=>r.id==='cost-ceiling')?.status==='retired'&&now.find(r=>r.id==='zone-resilience')?.status==='agreed'),
      fact('what changed between them','derived','verify_baseline with the July baseline (diff.summary)',
        lines.includes('Requirement cost-ceiling: status agreed → retired')&&lines.some(line=>line.startsWith('Goal availability:'))),
      fact('that the customer now ranks resilience above cost, and why','note','inspect_diagram model.decisions (rationale of '+(ranking?.id??'none')+')',ranking,
        'only if the author writes it; no record type holds a customer priority or its order, so it is read from a decision rationale')],
      (c.summary.markdown?.includes('cost-ceiling')?'':'design_summary leaves the retired cost requirement out. ')+(c.verified[0]?.companionMatches===false?'The kept companion no longer matches the July one; the July requirements survive only inside the July baseline.':''))
  }],
  ['Q9','What did revision 3 look like? Is any earlier revision retrievable other than the approved baselines?',(c,truth,found)=>{
    const third=truth.history[2],earlier=truth.history.slice(0,-1)
    const approved=earlier.filter(h=>c.baselines.some(b=>b.record.sourceDigests.architecture===h.revision))
    return classify([
      fact('the source text of revision 3','record','',Object.values(c.texts).some(text=>text===third.text)||c.source.text===third.text),
      fact('any trace of revision 3 (its revision hash)','record','diagram_history (revision)',found(third.revision)||saves(c).some(e=>e.revision===third.revision)),
      fact('a list of earlier revisions','record','diagram_history (entries)',c.files.filter(name=>/\.azweave$/i.test(name)).length>1||Object.keys(c.source).some(key=>/history|revisions|previous/i.test(key))||
        earlier.every(h=>saves(c).some(e=>e.revision===h.revision)))],
      `The replay saved ${truth.history.length} revisions. The folder holds one .azweave file and read_diagram returns only the current text. ${approved.length} of the ${earlier.length} earlier revisions are identifiable by a baseline's source digest, as a normalized design without source text; revision 3 is not one of them. diagram_history lists ${saves(c).length} saved revisions by hash; it holds no source text, so none of them can be read back.`)
  }],
  ['Q10','Who approved each baseline, and when?',c=>{
    const all=(test)=>c.baselines.length>0&&c.baselines.every(test)
    return classify([
      fact('the reviewer name on each record','record','kept baseline records (approval.reviewer)',all(b=>b.record.approval.reviewer)),
      fact('the approval time on each record','record','kept baseline records (approval.approvedAt)',all(b=>b.record.approval.approvedAt)),
      fact('each record is intact and the chain reads July superseded by November','derived','verify_baseline with the other records (valid, state, supersededBy)',
        c.verified.every(v=>v.valid)&&c.verified[0]?.state==='superseded'&&c.verified.at(-1)?.state==='approved')],
      `Approvals: ${c.baselines.map(b=>`${b.record.approval.reviewer} at ${b.record.approval.approvedAt}`).join(', ')}. The reviewer is a name as typed; nothing verifies it.`)
  }],
  ['Q11','Which questions were open at each point, and how were they answered?',c=>{
    const questions=c.inspect.model.questions??[],answered=questions.filter(q=>q.status==='answered')
    return classify([
      fact('open and answered questions now, with the answers','record','inspect_diagram model.questions; design_summary',
        questions.some(q=>q.status==='open')&&answered.length&&answered.every(q=>q.answer)),
      fact('the questions open at each approval','record','kept baseline records (questions.open, design.questions)',
        c.baselines.length>1&&c.baselines[0].record.questions.open.includes('cache-need')&&c.baselines.every(b=>Array.isArray(b.record.questions.open))),
      fact('when each question was answered and by whom','record','',
        answered.some(q=>Object.keys(q).some(key=>/answered|date|^by$/i.test(key))))],
      `Open at approval: ${c.baselines.map(b=>`${b.record.approval.approvedAt.slice(0,10)} [${b.record.questions.open.join(', ')}]`).join(', ')}. A question has owner and due, and no field for the answer's date or author; between approvals its state is not kept.`)
  }],
  ['Q12','Who made each revision: which person or assistant session, through Studio or MCP?',(c,truth,found)=>{
    const outputs=JSON.stringify([c.source,c.inspect,c.listed,c.documentation,c.summary,c.evaluated,c.verified,c.history])
    const labelled=saves(c).filter(e=>e.contributor),studio=saves(c).filter(e=>e.action==='save_studio_copy'||e.action==='studio')
    const named=Object.values(contributors).filter(({name})=>found(name)||outputs.includes(name))
    const authorFields=Object.entries(c.writeFields).filter(([,fields])=>fields.some(field=>/author|contributor|editor|session|^by$|modifiedBy/i.test(field)))
    return classify([
      fact('the contributor of any revision','record','diagram_history (contributor, unverified)',named.length),
      fact('an author, session or client field in what the read tools return','record','diagram_history (contributor, client)',/"(author|contributor|editor|modifiedBy|updatedBy|session|client)"/i.test(outputs)),
      fact('whether a change came back from Studio','record','diagram_history (action)',/@origin/.test(c.source.text)||found('@origin')||studio.length),
      fact('a write tool argument for the author of an edit','record','',authorFields.length)],
      `${Object.keys(c.writeFields).length} write tools were listed and ${authorFields.length} of them take an author, contributor or session. diagram_history returned ${saves(c).length} saved revisions, ${labelled.length} with a contributor label (${[...new Set(labelled.map(e=>e.contributor.label))].join(', ')}) and ${studio.length} saved from a Studio copy. A label is typed once for a session, in the environment its server starts with, and is not verified. Apart from the log, people appear only as decision and question owners (${[...new Set([...c.inspect.model.decisions,...c.inspect.model.questions].map(r=>r.owner).filter(Boolean))].join(', ')}) and as baseline reviewers, which name who owns or approved something, not who edited the file.`)
  }],
  ['Q13','When was each change made?',(c,truth,found)=>{
    const dates=[...new Set(truth.log.filter(entry=>entry.revision).map(entry=>entry.date))]
    const seen=dates.filter(date=>found(date)),decisionDates=new Set(c.inspect.model.decisions.map(d=>d.date))
    const outputs=JSON.stringify([c.source,c.inspect,c.listed,c.documentation])
    const timed=truth.history.filter(h=>saves(c).some(e=>e.revision===h.revision&&!Number.isNaN(Date.parse(e.time))))
    return classify([
      fact('a time for each saved revision','record','diagram_history (time)',/"(savedAt|updatedAt|modifiedAt|createdAt|timestamp|mtime)"/i.test(outputs)||
        (truth.history.length>0&&timed.length===truth.history.length)),
      fact('the dates of some changes','note','inspect_diagram model.decisions (date)',seen.length,
        `only if the author writes it; ${seen.length} of ${dates.length} change dates appear anywhere in the folder, ${seen.filter(d=>decisionDates.has(d)).length} of them as a decision date`)],
      `Approval and evaluation times (${c.baselines.map(b=>b.record.approval.approvedAt.slice(0,10)).join(', ')}), evidence times and snapshot times are kept in their own records. ${timed.length?`diagram_history returned the time of ${timed.length} of the ${truth.history.length} saved revisions, read from the clock of the machine that saved; the replay runs in one sitting, so these are not the simulated dates.`:'No read tool returned a save time for the diagram.'}`)
  }],
  ['Q14','A session was interrupted after a refused write. What was it about to change, and was anything lost?',(c,truth)=>{
    const refused=truth.log.find(entry=>entry.do==='stale'),intent=stepOf(refused.id).args
    const expected=name=>name===diagram||Object.values(kept).includes(name)||/\.baseline-[0-9a-f]+\.json$/.test(name)
    const portal=c.inspect.model.services.find(s=>s.id===intent.node)
    const logged=(c.history.entries??[]).filter(e=>e.event==='refused')
    return classify([
      fact('a trace of the refused write (journal, conflict copy or log)','record','diagram_history (event refused, held, current)',
        logged.length||c.files.some(name=>!expected(name)&&!name.endsWith('.history.jsonl'))),
      fact('the change the interrupted session intended','record','',portal?.[intent.field]===intent.value||/portal[^\n]*identity/.test(c.source.text))],
      `The write was refused with "${refused.message}" and the saved file was left as the other contributor wrote it. `+(logged.length
        ?`diagram_history records ${logged.length} refused write: ${logged.map(e=>`${e.action} by ${e.contributor?.label??'an unnamed session'} ("${e.summary}")`).join('; ')}. The log names the tool and the IDs it addressed. It keeps no content, so the value the session meant to set is not recoverable.`
        :`The next session read that file and carried on; nothing tells it that an edit to ${intent.node} was pending.`))
  }],
  ['Q15','Can the new architect find the companion, baselines, evidence, contract and snapshots through the product?',c=>{
    const others=c.files.filter(name=>name!==diagram)
    return classify([
      fact('the kept files are listed by a read tool','derived','',others.some(name=>JSON.stringify(c.listed).includes(name))),
      fact('a read tool opens a kept companion or baseline by name','derived','',c.byName.spec?.evaluated===true||c.byName.baseline?.valid===true),
      fact('the files are in the folder','note','folder listing outside the product',others.length>=5,
        'only because the user saved each returned record beside the diagram; the product stores none of them')],
      `list_diagrams returns ${JSON.stringify(c.listed.items)}. Given a file name, evaluate_architecture answers ${c.byName.spec?.refused?'with a refusal':'evaluated '+c.byName.spec?.evaluated} and verify_baseline ${c.byName.baseline?.refused?'with a refusal':'valid '+c.byName.baseline?.valid}. Every answer above that names a kept record needs the reader to pass its content inline.`)
  }]
]

// Replay in a fresh temporary library, read it back, and remove the folder.
export async function run(){
  const dir=fs.mkdtempSync(join(tmpdir(),'azweave-longitudinal-'))
  try{
    const truth=await replay(dir),context=await gather(dir)
    // Does this text appear anywhere in the persisted files? The save log counts
    // only through the read tool that returns it, so its file is left out here.
    const found=needle=>Object.entries(context.texts).some(([name,text])=>!name.endsWith('.history.jsonl')&&text.includes(needle))
    const rows=probes.map(([id,question,probe])=>({suite:'longitudinal',id,question,...probe(context,truth,found)}))
    return {log:truth.log,files:context.files,rows}
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
export async function observe(){return (await run()).rows}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const result=await run()
  console.log(JSON.stringify(process.argv.includes('--log')?result:result.rows,null,2))
}
