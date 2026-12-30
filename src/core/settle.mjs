// One answer often covers several open items. The assistant says which, the user
// confirms, and this writes them: a question is marked answered, and a review
// finding gets an answered question that names its rule. Both link the decision.
// Every language version since 0.2 can hold that, so no file needs an upgrade.
import {upsertRecord} from './azweave-records.mjs'
import {findingTarget} from './records.mjs'
import {itemRef} from '../intelligence/priorities.mjs'

const list=refs=>refs.map(ref=>JSON.stringify(ref)).join(', ')
export function settle(text,settles,{report,decision,answer}){
  const {priorities:{items},findings,flows}=report,refs=settles.map(({item})=>item)
  const repeated=refs.filter((ref,i)=>refs.indexOf(ref)!==i)
  if(repeated.length)throw Error(`List each item once: ${list(repeated)}.`)
  const covers=ref=>items.filter(item=>itemRef(item)===ref||!item.record&&item.rule===ref)
  const unknown=refs.filter(ref=>!covers(ref).length)
  if(unknown.length)throw Error(`Nothing was saved. ${list(unknown)} ${unknown.length>1?'are':'is'} not open in this design. Open items: ${[...new Set(items.map(i=>i.record?itemRef(i):i.rule))].join(', ')||'none'}.`)
  const clash=refs.filter(ref=>covers(ref).some(item=>item.rank===0&&item.audience==='team'))
  if(clash.length)throw Error(`Nothing was saved. Declared values contradict each other for ${list(clash)}, so an answer cannot settle it. Change the design.`)
  for(const {item:ref,answer:own} of settles){
    const [item,...others]=covers(ref),fields={status:'answered',answer:own??answer,...(decision&&{decision})}
    if(item.record)text=upsertRecord(text,{kind:'question',id:item.record,fields}).text
    else{
      const finding=findings.find(f=>f.id===item.rule&&f.operation===item.operation&&f.ids.join()===item.ids.join())
      const one=ref!==item.rule
      text=upsertRecord(text,{kind:'question',base:item.rule,label:one||!others.length?finding.question:item.title,
        fields:{...fields,rule:item.rule,...(one&&{on:findingTarget(finding,flows)}),owner:null}}).text
    }
  }
  return text
}
