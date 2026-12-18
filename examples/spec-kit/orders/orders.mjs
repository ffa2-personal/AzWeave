// Synthetic workshop only. The reviewer, times and drill below are fictional.
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {inspect} from '../../../src/core/inspect.mjs'
import {disposeD2} from '../../../src/core/d2-engine.mjs'
import {parseSpec} from '../../../src/core/architecture-spec.mjs'
import {checkReport} from '../../../src/intelligence/fitness.mjs'
import {prepareBaseline,approve} from '../../../src/core/baseline.mjs'
import {buildContract} from '../../../src/core/implementation-contract.mjs'
import {prepareSpecKitContext} from '../../../src/core/spec-kit-context.mjs'

export const source=readFileSync(new URL('Orders.azweave',import.meta.url),'utf8')
export const companion=JSON.parse(readFileSync(new URL('Orders.spec.json',import.meta.url),'utf8'))
export const asOf='2026-12-18T12:00:00Z'

export async function ordersContract(goal='30m'){
  const text=source.replace('30m',goal)
  const {model,shapes,edges}=await inspect(text,{format:'azweave'}),inventory={shapes,edges}
  const checks=checkReport(parseSpec(companion,model),model,inventory)
  const inputs={source:text,companion,model,inventory,checks,evaluatedAt:'2026-12-18T10:00:00Z'}
  const {designDigest}=prepareBaseline(inputs)
  inputs.evidence={schemaVersion:1,records:[{id:'demo',requirement:'restore-orders',designDigest,measuredMs:540000,
    method:'Synthetic drill',sourceRef:'Example only',capturedAt:'2026-12-18T09:00:00Z',expiresAt:'2027-01-01T00:00:00Z'}]}
  const candidate=prepareBaseline(inputs)
  const {record,blockers}=approve(candidate,{inputs,reviewer:'Example reviewer',action:'approve',
    approvedAt:'2026-12-18T11:00:00Z',acceptances:candidate.requirements.acceptance})
  if(!record)throw Error(JSON.stringify(blockers))
  return buildContract({...inputs,baseline:record},{state:'approved',asOf})
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const first=await ordersContract()
    if(process.argv[2]==='contract')console.log(JSON.stringify(first,null,2))
    else{
      const initial=prepareSpecKitContext(first)
      const previousMapping=JSON.parse(initial.entries.find(e=>e.path==='mapping.json').text)
      const restore=previousMapping.requirements.find(row=>row.id==='restore-orders')
      restore.tasks.push('T004')
      restore.tests.push('restore-drill')
      const next=prepareSpecKitContext(await ordersContract('15m'),{previousMapping})
      for(const {path,text} of next.entries)console.log(path+'\n\n'+text)
    }
  }finally{disposeD2()}
}
