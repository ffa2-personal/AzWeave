import {setField} from './azweave-edit.mjs'
import {since} from './azweave.mjs'
import {upsertRecord} from './azweave-records.mjs'
import {findingTarget} from './records.mjs'
import {connectionPairs,endpoints,pairKey} from './traceability.mjs'

const prefix='# Workshop outcome: '
function header(text){
  const lines=text.split(/\r?\n/)
  const start=lines.findIndex(line=>since(line.match(/^\s*#\s*azweave:\s*(\S+)\s*$/i)?.[1],'0.2'))+1
  let end=start
  while(start&&lines[end]?.startsWith(prefix))end++
  return {lines,start,end}
}
export function outcome(text){
  const {lines,start,end}=header(text)
  return lines.slice(start,end).map(line=>line.slice(prefix.length)).join('\n')
}

export function editFields(text,fields,values,target={},inventory){
  for(const [field,raw] of Object.entries(values)){
    const value=raw.trim()||null
    if((fields[field]??null)!==value)text=setField(text,{...target,field,value},inventory).text
  }
  return text
}

export function editOutcome(text,value,fields,values){
  const {lines,start,end}=header(text)
  if(!start)throw Error('A supported v0.2 or later header is required.')
  if(value!==outcome(text)){
    lines.splice(start,end-start,...(value.trim()?value.split(/\r?\n/).map(s=>prefix+s):[]))
    text=lines.join(text.includes('\r\n')?'\r\n':'\n')
  }
  return editFields(text,fields,values)
}

export function edgeSelection({edges,model},edge){
  const [src,dst]=endpoints(edge)
  const pair=connectionPairs(edges,model.connections).get(pairKey(src,dst))
  const index=pair?.members.indexOf(edge)??-1
  if(pair?.matched&&index>=0)return {target:{edge:{src,dst,index}},fields:pair.found[index].connection}
}

export function trackFinding(text,f,flows){
  return upsertRecord(text,{kind:'question',base:f.id,label:f.question,
    fields:{on:findingTarget(f,flows),rule:f.id,status:'open'}})
}
// Summaries can show a decision by its title alone, so the title gives both the
// question and what was agreed. A longer answer stays complete in the rationale.
export function decisionDraft(q,value=''){
  const answer=value.trim(),text=q.text.trim(),[first]=answer.split('\n')
  return {title:first?text+(/[?.!:]$/.test(text)?' ':': ')+first.trim():text,rationale:answer.includes('\n')?answer:''}
}
export function answerQuestion(text,q,value,decide=false){
  const answer=value.trim()
  if(!answer)throw Error('Enter an answer.')
  const fields={answer,status:'answered'}
  if(decide){
    if(q.decision)throw Error('Already linked to a decision.')
    const {title,rationale}=decisionDraft(q,answer)
    const decision=upsertRecord(text,{kind:'decision',base:q.id,label:title,
      fields:{on:q.on,rule:q.rule,owner:q.owner,status:'agreed',rationale:rationale||undefined}})
    text=decision.text
    fields.decision=decision.id
  }
  return upsertRecord(text,{kind:'question',id:q.id,fields}).text
}
// A reopened question is undecided again. Its answer leaves the record, and an
// agreement it led to goes back to proposed and stays linked. Returns the new
// text and the ID of that decision, if there was one.
export function reopenQuestion(text,q,decisions=[]){
  const decision=decisions.find(d=>d.id===q.decision&&d.status==='agreed')?.id
  if(decision)text=upsertRecord(text,{kind:'decision',id:decision,fields:{status:'proposed'}}).text
  return {text:upsertRecord(text,{kind:'question',id:q.id,fields:{status:'open',answer:null}}).text,decision}
}
