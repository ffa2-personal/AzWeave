import {compareDesigns} from './semantic-diff.mjs'
import {parseSpec,declaredGoals} from './architecture-spec.mjs'
import {review} from '../intelligence/intelligence.mjs'

// Two designs for the same job, side by side: what differs, and which review
// questions only one of them raises (docs/specs/AW-11-alternatives.md). It
// never scores or picks one. Pure: callers supply the content of both sides.

export const comparisonScope='Review questions describe decisions to verify, not deployment failures. More questions do not make an alternative worse.'
const order=(a,b)=>a<b?-1:a>b?1:0
const by=pick=>(x,y)=>order(pick(x),pick(y))
const label=side=>side.toUpperCase()
const formatOf=({text,format})=>format??(/^\s*#\s*azweave:/i.test(text)?'azweave':'d2')
// What a requirement asks for. Its owner and source do not change the target.
const targetFields=['statement','kind','priority','status','verification','acceptance','goalRef']

async function read(input,side){
  if(typeof input?.text!=='string'||!input.text.trim())throw Error(`Alternative ${label(side)}: supply the design as text.`)
  const format=formatOf(input)
  if(input.spec!==undefined&&format!=='azweave')
    throw Error(`Alternative ${label(side)}: a requirements companion needs an .azweave design. A .d2 diagram has no model to read requirements against.`)
  try{return {format,...await review(input.text,{format})}}
  catch(e){throw Error(`Alternative ${label(side)}: ${e.message}`)}
}

// The diff reports a renamed shape as one shape, so findings follow the rename.
function renamer(pairs){
  const longest=[...pairs].sort((x,y)=>y.from.length-x.from.length)
  return id=>{
    const pair=longest.find(({from})=>id===from||id.startsWith(from+'.'))
    return pair?pair.to+id.slice(pair.from.length):id
  }
}
function matchFindings(a,b,rename){
  const key=(f,name=id=>id)=>JSON.stringify([f.id,f.ids.map(name).sort(),f.operation??null])
  const waiting=new Map()
  for(const finding of b){
    const id=key(finding)
    if(!waiting.has(id))waiting.set(id,[])
    waiting.get(id).push(finding)
  }
  const onlyA=[],shared=[],matched=new Set()
  for(const finding of a){
    const twin=waiting.get(key(finding,rename))?.shift()
    if(!twin){onlyA.push(finding);continue}
    matched.add(twin)
    // The same rule can ask a different question when the declared targets differ.
    const {question,evidence,ids}=twin
    const differs=question!==finding.question||evidence!==finding.evidence
    shared.push(differs?{...finding,inB:{question,evidence,ids}}:finding)
  }
  return {onlyA,onlyB:b.filter(f=>!matched.has(f)),shared}
}

function compareGoals(a,b){
  const [inA,inB]=[a,b].map(declaredGoals),same=[],differs=[],values={}
  for(const key of [...new Set([...Object.keys(inA),...Object.keys(inB)])].sort()){
    const [x,y]=[inA,inB].map(goals=>Object.hasOwn(goals,key)?goals[key]:null)
    if(x===y)same.push(key)
    else{
      differs.push(key)
      values[key]={a:x,b:y}
    }
  }
  return {same,differs,values}
}
function compareCompanions(a,b){
  const [inA,inB]=[a,b].map(spec=>new Map(spec.requirements.map(r=>[r.id,r])))
  const same=[],differs=[]
  for(const [id,was] of inA){
    const now=inB.get(id)
    if(!now)continue
    const fields=targetFields.filter(field=>was[field]!==now[field])
    if(fields.length)for(const field of fields)differs.push({id,field,a:was[field]??null,b:now[field]??null})
    else same.push(id)
  }
  return {same:same.sort(),differs:differs.sort(by(d=>d.id)),
    onlyA:[...inA.keys()].filter(id=>!inB.has(id)).sort(),onlyB:[...inB.keys()].filter(id=>!inA.has(id)).sort()}
}

// Each side is {text,format?,spec?}. A companion is read against its own side
// only, and one supplied for a single side is never assumed to cover both.
export async function compareAlternatives(a,b){
  const inA=await read(a,'a'),inB=await read(b,'b')
  const {warnings:compiled,...diff}=await compareDesigns({text:a.text,format:inA.format},{text:b.text,format:inB.format})
  const findings=matchFindings(inA.findings,inB.findings,renamer(diff.changes.shapes.renamed))
  const warnings=[],warn=(code,message)=>warnings.push({code,message})
  const modelled=!!inA.model&&!!inB.model

  let requirements=null
  if(modelled){
    requirements=compareGoals(inA.model,inB.model)
    if(requirements.differs.length){
      const shown=value=>value??'not declared'
      const list=requirements.differs.map(key=>`${key} (A: ${shown(requirements.values[key].a)}, B: ${shown(requirements.values[key].b)})`).join('; ')
      warn('different-goals',`The alternatives declare different targets: ${list}. A finding on one side can come from its target, not its services.`)
    }
  }else warn('graph-only','A .d2 design declares no requirements. This compares shapes, connections and icon-based review questions only.')

  // Diagnostics make a companion unusable, as they do everywhere else.
  const diagnostics=[],supplied=[a.spec!==undefined,b.spec!==undefined]
  let companions=null
  if(supplied.some(Boolean)){
    const specs=[[a,inA],[b,inB]].map(([{spec},{model}],i)=>supplied[i]?parseSpec(spec,model):null)
    const states=specs.map((spec,i)=>{
      if(!spec)return 'missing'
      for(const d of spec.diagnostics)diagnostics.push({side:i?'b':'a',...d})
      return spec.diagnostics.length?'unread':'read'
    })
    companions={a:states[0],b:states[1],comparison:null}
    for(const [i,side] of ['A','B'].entries()){
      if(states[i]==='missing')warn('missing-companion',`Alternative ${side} has no requirements companion. The two sides are not held to the same recorded requirements.`)
      if(states[i]==='unread')warn('unread-companion',`The requirements companion of alternative ${side} has errors. Its requirements were not compared.`)
    }
    if(states.every(state=>state==='read')){
      const found=companions.comparison=compareCompanions(...specs)
      const changed=[...new Set(found.differs.map(d=>d.id))],parts=[]
      if(changed.length)parts.push(`different wording or criteria for ${changed.join(', ')}`)
      if(found.onlyA.length)parts.push(`only in A: ${found.onlyA.join(', ')}`)
      if(found.onlyB.length)parts.push(`only in B: ${found.onlyB.join(', ')}`)
      if(parts.length)warn('different-requirements',`The companions set different requirements: ${parts.join('; ')}. Agree one set before comparing the designs.`)
    }
  }
  return {diff,...findings,requirements,companions,diagnostics,warnings,
    compileWarnings:compiled.map(({side,...w})=>({side:side==='before'?'a':'b',...w})),scope:comparisonScope}
}
