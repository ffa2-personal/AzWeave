// Renames, shared by the source comparison (semantic-diff.mjs), the baseline
// comparison (baseline.mjs) and the MCP rename tool. Pure and deterministic.
// A rename found here is inferred, never read from the source: callers say so.

const order=(a,b)=>a<b?-1:a>b?1:0
const depth=id=>id.split('.').length

// The ID after the given {from, to} pairs, applied in order. A renamed
// container carries its children.
export function carry(pairs,id){
  for(const {from,to} of pairs){
    if(id===from)id=to
    else if(id.startsWith(from+'.'))id=to+id.slice(from.length)
  }
  return id
}

// One removed and one added shape with the same signature is a rename. The
// match must be unique on both sides: two candidates are never guessed between.
// A renamed container carries its children, so outer shapes are matched first.
// `before` and `after` are lists of {id}; `signature` gives the text two shapes
// must share. Returns `pairs` as {from, to} with the IDs as written on each
// side, sorted, and `rename`, which maps an earlier ID to its current one.
export function inferRenames(before,after,signature){
  const pairs=[],rename=id=>carry(pairs,id)
  const next=new Set(after.map(s=>s.id))
  for(;;){
    const previous=new Set(before.map(s=>rename(s.id)))
    const removed=before.filter(s=>!next.has(rename(s.id))),added=after.filter(s=>!previous.has(s.id))
    const match=removed.sort((a,b)=>depth(a.id)-depth(b.id)||order(a.id,b.id)).map(old=>{
      const twins=added.filter(s=>signature(s)===signature(old))
      return twins.length===1&&removed.filter(s=>signature(s)===signature(old)).length===1&&{from:rename(old.id),to:twins[0].id,id:old.id}
    }).find(Boolean)
    if(!match)return {pairs:pairs.map(({id,to})=>({from:id,to})).sort((a,b)=>order(a.from,b.from)),rename}
    pairs.push(match)
  }
}

const isMap=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
// The sections of a requirements companion whose records name a target.
const targeted=['links','checks','policyBindings']

// A copy of a requirements companion, as its JSON value, with every node and
// connection target moved to its renamed ID. `rename` maps an ID to its new
// one. Only targets are read: requirement, decision and question IDs, prose
// and unknown fields stay as written, and so does a connection index. Returns
// the copy and `rewritten`, the JSON pointers of the targets that changed.
export function renameTargets(companion,rename){
  const copy=structuredClone(companion),rewritten=[]
  if(!isMap(copy))return {companion:copy,rewritten}
  for(const section of targeted){
    if(!Array.isArray(copy[section]))continue
    copy[section].forEach((item,index)=>{
      const target=isMap(item)?item.target:null
      if(!isMap(target))return
      let changed=false
      const move=(holder,key)=>{
        if(typeof holder[key]!=='string')return
        const id=rename(holder[key])
        if(id!==holder[key]){holder[key]=id;changed=true}
      }
      move(target,'node')
      if(isMap(target.edge)){move(target.edge,'src');move(target.edge,'dst')}
      if(changed)rewritten.push(`/${section}/${index}/target`)
    })
  }
  return {companion:copy,rewritten}
}
