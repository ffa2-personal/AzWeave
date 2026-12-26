import {compileAzWeave,journeyIssue,operationId,fieldsFor,parseAzWeave,versionHeader,recordMaps,readScalar,readBlock,targetService,since,validateField} from './azweave.mjs'
import {splice,setInMap,removeEntry,preamble,valueEdit} from './azweave-edit.mjs'

// Source-preserving edits to the top-level decisions and questions maps of
// .azweave source. The editor and MCP share them, like setField in azweave-edit.mjs.
const kinds=Object.fromEntries(Object.entries(recordMaps).map(([name,table])=>[table.kind,{name,...table}]))
const multiline=['rationale','answer']
const literal=(value,previous)=>previous?.startsWith('"')||!/^[\w.-]+$/.test(value)?JSON.stringify(value):value
const read=raw=>raw.startsWith('|')?readBlock(raw):readScalar(raw)
const lineEnd=text=>text.includes('\r\n')?'\r\n':'\n'
function tableOf(kind){
  if(!Object.hasOwn(kinds,kind))throw Error('Use kind "decision" or "question".')
  return kinds[kind]
}
const mapsOf=(root,name)=>root.filter(e=>e.key===name&&e.children)
function plain(name,value,lines=false){
  if(typeof value!=='string'||!value.trim())throw Error(`${name}: provide non-empty text.`)
  value=value.replace(/\r\n?/g,'\n').trim()
  if(/[\x00-\x08\x0b-\x1f\x7f]/.test(value)||(!lines&&value.includes('\n')))throw Error(`${name}: use ${lines?'plain text':'a single line'}.`)
  return value
}

// A free kebab-case ID for a new record, e.g. "SQL auth?" gives sql-auth, then sql-auth-2.
export function nextRecordId(text,kind,base){
  const {name}=tableOf(kind)
  const taken=new Set(mapsOf(parseAzWeave(text).root,name).flatMap(map=>map.children.map(c=>c.key)))
  const [first,...words]=String(base??'').normalize('NFKD').toLowerCase().match(/[a-z0-9]+/g)||[kind]
  let stem=first.slice(0,40)
  for(const word of words){
    if(stem.length+word.length>=40)break
    stem+='-'+word
  }
  let id=stem
  for(let n=2;taken.has(id);n++)id=`${stem}-${n}`
  return id
}

// A first record must not reinterpret a D2 child or activate an ignored goal.
// Check the same maps the compiler visits, including repeated declarations.
function upgrade(text,eol,{maps,edges,requirements}){
  const {root,comments}=parseAzWeave(text)
  const drawn=root.find(e=>Object.hasOwn(recordMaps,e.key)&&e.children)
  if(drawn)throw Error(`This file draws "${drawn.key}" as a shape. Rename it in Code before recording decisions or questions.`)
  const old=fieldsFor('0.1'),next=fieldsFor('0.2')
  function check(entry,id,kind){
    const conflict=entry.children?.find(({key})=>next[kind].includes(key)&&!old[kind].includes(key))
    if(conflict)throw Error(`AzWeave 0.2 would treat "${conflict.key}" in "${id}" as a semantic field. Rename it or review the header in Code before recording decisions or questions.`)
  }
  for(const {entry,id,service,boundary} of maps){
    if(service)check(entry,id,'serviceFields')
    if(boundary)check(entry,id,'boundaryFields')
  }
  for(const {entry} of edges)check(entry,entry.key,'edgeFields')
  for(const entry of requirements)check(entry,entry.key,'goals')
  const first=root[0]?.start??Infinity
  const header=comments.findLast(([from,to])=>from<first&&versionHeader.test(text.slice(from,to).trimEnd()))
  if(!header)return '# azweave: 0.2'+eol+text
  const [from,to]=header
  return splice(text,from,to,text.slice(from,to).replace(/^(#\s*azweave:\s*)\S+/i,(_,start)=>start+'0.2'))
}

// Replace the value of a field, or a record's label up to its map. Keeps the
// space or carriage return before a trailing comment, brace or line end.
function setValue(text,entry,value,end=entry.end){
  const edit=valueEdit(text,entry,value,literal,end)
  return splice(text,edit.from,edit.to,edit.value)
}

// The compiler resolves `on` after it has seen all shape IDs. Only rewrite
// those value spans; record IDs, titles, answers and comments are independent.
export function mapTarget(on,to){
  if(on.service!==undefined)return {service:to(on.service)}
  if(on.operation)return {...on,src:to(on.src),dst:to(on.dst)}
  return on.node!==undefined?{node:to(on.node)}:{src:to(on.src),dst:to(on.dst)}
}
export function targetEdits(text,targets,to){
  const changes=[]
  for(const {entry,on} of targets){
    if(on.operation)continue // The declaration moves, its stable reference stays literal.
    const mapped=mapTarget(on,to)
    if(mapped.service!==undefined){
      if(mapped.service!==on.service)changes.push(valueEdit(text,entry,'service:'+mapped.service,value=>JSON.stringify(value)))
      continue
    }
    if(mapped.node===on.node&&mapped.src===on.src&&mapped.dst===on.dst)continue
    changes.push(valueEdit(text,entry,mapped.node??`${mapped.src} -> ${mapped.dst}`))
  }
  return changes
}

// Append one record to its map, on its own lines unless the map is written on one line.
export function append(text,map,head,fields,eol){
  const close=map.end-1,lineStart=text.lastIndexOf('\n',close-1)+1
  if(!text.slice(map.open+1,close).includes('\n')||text.slice(lineStart,close).trim()){
    let at=close
    while(at>map.open+1&&/[ \t]/.test(text[at-1]))at--
    const lead=!text.slice(map.open+1,at).trim()?'':text[at-1]===';'?' ':'; '
    return splice(text,at,at,lead+head+(fields.length?` {${fields.join('; ')}}`:''))
  }
  const outer=text.slice(lineStart,close),last=map.children.at(-1)
  const from=last?text.slice(last.start).search(/\S/)+last.start:-1
  const indent=last?text.slice(text.lastIndexOf('\n',from-1)+1,from).replace(/\S.*/,''):outer+'  '
  const unit=indent.length>outer.length&&indent.startsWith(outer)?indent.slice(outer.length):'  '
  return splice(text,lineStart,lineStart,block(head,fields,indent,unit,eol))
}
function block(head,fields,indent,unit,eol){
  if(!fields.length)return indent+head+eol
  return [`${head} {`,...fields.map(field=>unit+field),'}'].map(line=>indent+line+eol).join('')
}

// Add a new map after decisions (for questions) or requirements, otherwise
// after the header and leading comments.
export function addMap(text,name,head,fields,eol){
  const {root}=parseAzWeave(text)
  const map=`${name}: {${eol}${block(head,fields,'  ','  ',eol)}}${eol}`
  const anchor=(name==='questions'&&mapsOf(root,'decisions').at(-1))||mapsOf(root,'requirements').at(-1)
  const blank=at=>at<text.length&&text[at]!=='\r'&&text[at]!=='\n'?eol:''
  if(anchor){
    const nl=text.indexOf('\n',anchor.end)
    if(nl<0)return text+eol+eol+map
    return splice(text,nl+1,nl+1,eol+map+blank(nl+1))
  }
  const at=preamble(text)
  return splice(text,at,at,(at&&text[at-1]!=='\n'?eol:'')+map+blank(at))
}

// Create or update one decision or question in .azweave source, editing only
// the lines involved. Omit id to create a record named after base or the
// label. A field set to null is removed; an omitted field is left alone.
// Returns {text,id,upgraded,warnings}; upgraded reports a header changed to
// 0.2. Throws if the record would not land in the model as given.
export function upsertRecord(text,{kind,id,base,label,fields={}}){
  const table=tableOf(kind),{name}=table
  const unknown=Object.keys(fields).find(key=>!table.fields.includes(key))
  if(unknown)throw Error(`Unknown ${kind} field "${unknown}". Use ${table.fields.join(', ')}.`)
  if(label!==undefined)label=plain(table.label,label)
  const values={}
  for(const field of table.fields){
    let value=fields[field]
    if(value===undefined)continue
    if(field==='on'&&value&&typeof value==='object')value=value.operation?`operation:${value.operation}`:value.node??`${value.src} -> ${value.dst}`
    values[field]=value===null?null:plain(field,value,multiline.includes(field))
  }
  const before=compileAzWeave(text),eol=lineEnd(text)
  if(values.on?.startsWith('operation:')&&!since(before.model.version,'0.3'))
    throw Error('An operation target requires # azweave: 0.3. Review the header in Code first.')
  const upgraded=!since(before.model.version,'0.2')
  let next=upgraded?upgrade(text,eol,before.declarations):text
  id??=nextRecordId(next,kind,base??label)
  if(typeof id!=='string'||!/^[a-z0-9-]+$/.test(id))throw Error(`Use a ${kind} ID of lowercase letters, digits and hyphens, e.g. sql-auth.`)
  const find=()=>{
    const maps=mapsOf(parseAzWeave(next).root,name)
    return {map:maps.at(-1),entry:maps.flatMap(map=>map.children).findLast(c=>c.key===id)}
  }
  let {map,entry}=find()
  if(!entry){
    if(label===undefined)throw Error(`No ${kind} "${id}" in this file. Supply its ${table.label} to create it.`)
    // Review questions inherit the targeted service or caller's owner once.
    // Never reassign an existing record as a side effect of editing it.
    if(kind==='question'&&values.rule&&values.on&&!Object.hasOwn(values,'owner')){
      const owner=targetService(before.model,values.on)?.owner
      if(owner&&!validateField('owner',owner)&&!/[\x00-\x1f\x7f]/.test(owner))values.owner=owner
    }
    const head=`${id}: ${literal(label)}`
    const lines=Object.entries(values).filter(([,value])=>value!==null).map(([field,value])=>`${field}: ${literal(value)}`)
    next=map?append(next,map,head,lines,eol):addMap(next,name,head,lines,eol)
  }else{
    const current=entry.value?.startsWith('|')?'':readScalar(entry.value??'').trim()
    if(label!==undefined&&label!==current)next=setValue(next,entry,label,entry.children?entry.open:entry.end)
    for(const [field,value] of Object.entries(values)){
      ({entry}=find())
      const now=entry.children?.findLast(c=>c.key===field&&!c.children)
      if(value===null?!now:now?.value!=null&&read(now.value)===value)continue
      if(now&&value!==null)next=setValue(next,now,value)
      else if(entry.children)next=setInMap(next,entry,field,value,eol,literal)
      else{
        let at=entry.end
        while(at>entry.start&&/[ \t\r]/.test(next[at-1]))at--
        next=splice(next,at,at,`${entry.value===null?':':''} {${field}: ${literal(value)}}`)
      }
    }
  }
  const after=compileAzWeave(next)
  const rejected=({warnings})=>warnings.filter(w=>w.id===id&&['invalid-field','unknown-field','duplicate-field',table.missing].includes(w.code))
  if(rejected(after).length>rejected(before).length)throw Error(rejected(after).at(-1).message.replace(/^Line \d+: /,''))
  const record=after.model[name]?.findLast(r=>r.id===id)
  const landed=([field,value])=>field==='on'||(value===null?record[field]===undefined||record[field]===table.defaultStatus:record[field]===value)
  if(!record||(label!==undefined&&record[table.label]!==label)||!Object.entries(values).every(landed))
    throw Error(`Could not record this ${kind}. Edit it in Code.`)
  return {text:next,id,upgraded,warnings:after.warnings}
}

// Remove every record with this ID. Returns {text,removed}; comments and the map itself stay.
export function removeRecord(text,{kind,id}){
  const {name}=tableOf(kind),{root,version}=parseAzWeave(text)
  const entries=since(version,'0.2')?mapsOf(root,name).flatMap(map=>map.children.filter(c=>c.key===id)):[]
  const next=entries.reduceRight(removeEntry,text)
  if(entries.length)compileAzWeave(next)
  return {text:next,removed:entries.length>0}
}

// A journey edit never upgrades the header or synthesizes calls. Use the
// source offsets in reverse order to preserve comments and line endings.
export function editJourney(text,{id,title,steps,remove=false}){
  const {model,declarations}=compileAzWeave(text)
  if(!since(model.version,'0.4'))throw Error('Journeys require # azweave: 0.4. Preview the upgrade first.')
  if(typeof id!=='string'||!operationId.test(id)||id==='null')throw Error('Use a journey ID like checkout.')
  const maps=declarations.journeys
  const entry=maps.flatMap(map=>map.children).find(e=>e.key===id)
  const current=model.journeys?.find(j=>j.id===id)
  const eol=lineEnd(text)
  if(remove===true){
    if(!current||!entry)throw Error('Unknown journey: '+id)
    if(title!==undefined||steps!==undefined)throw Error('Remove a journey with its ID only.')
    const next=removeEntry(text,entry)
    if(compileAzWeave(next).model.journeys?.some(j=>j.id===id))throw Error('Could not remove the journey.')
    return {text:next,id}
  }
  if(remove!==false)throw Error('Use a boolean for remove.')
  title=plain('title',title)
  if(title.length>500)throw Error('Use at most 500 characters for the journey title.')
  if(!Array.isArray(steps)||steps.some(step=>typeof step!=='string'))throw Error('Provide an ordered list of operation IDs.')
  const issue=journeyIssue({id,title,steps},new Map(model.connections.map(c=>[c.operation,c])))
  if(issue)throw Error(issue)
  const list=steps.join(', ')
  let next=text
  if(entry){
    if(current.steps.join(', ')!==list)next=setValue(next,entry.children.find(e=>e.key==='steps'),list)
    if(current.title!==title)next=setValue(next,entry,title,entry.open)
  }else{
    const head=id+': '+JSON.stringify(title),fields=['steps: '+JSON.stringify(list)]
    next=maps.length?append(text,maps.at(-1),head,fields,eol):addMap(text,'journeys',head,fields,eol)
  }
  const saved=compileAzWeave(next).model.journeys?.find(j=>j.id===id)
  if(saved?.title!==title||saved.steps.join(', ')!==list)throw Error('Could not preserve the journey. Edit it in Code.')
  return {text:next,id}
}

// All objective edits use the compiler's scope, unit and conflict checks.
// Quote new values so that even invalid input cannot create D2 declarations.
export function editObjective(text,{id,on,latency,percentile,window,remove=false}){
  const {model,declarations}=compileAzWeave(text)
  if(!since(model.version,'0.5'))throw Error('Scoped objectives require # azweave: 0.5. Preview the upgrade first.')
  if(typeof id!=='string'||!operationId.test(id)||id==='null')throw Error('Use an objective ID like checkout-speed.')
  const maps=declarations.objectives
  const entry=maps.flatMap(map=>map.children).find(e=>e.key===id)
  const values={on,latency,percentile,window}
  if(remove===true){
    if(!entry)throw Error('Unknown objective: '+id)
    if(Object.values(values).some(v=>v!==undefined))throw Error('Remove an objective with its ID only.')
    const next=removeEntry(text,entry)
    if(compileAzWeave(next).model.objectives?.some(o=>o.id===id))throw Error('Could not remove objective.')
    return {text:next,id}
  }
  if(remove!==false)throw Error('Use a boolean for remove.')
  for(const key of Object.keys(values))values[key]=plain(key,values[key])
  const quote=(value,previous)=>previous?.startsWith('"')||!/^[a-z0-9.]+$/.test(value)?JSON.stringify(value):value
  let next=text
  if(!entry){
    const eol=lineEnd(text),head=id+':',lines=Object.entries(values).map(([key,value])=>key+': '+quote(value))
    next=maps.length?append(text,maps.at(-1),head,lines,eol):addMap(text,'objectives',head,lines,eol)
  }else{
    for(const child of [...entry.children].reverse()){
      if(readScalar(child.value)!==values[child.key]){
        const edit=valueEdit(next,child,values[child.key],quote)
        next=splice(next,edit.from,edit.to,edit.value)
      }
    }
  }
  const saved=compileAzWeave(next).model.objectives?.find(o=>o.id===id)
  if(!saved)throw Error('Could not save objective. Edit it in Code.')
  return {text:next,id}
}
