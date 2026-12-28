// The save log: one JSON line per saved revision of a diagram, and per write
// refused for a stale revision, in <file>.history.jsonl beside the diagram.
// It holds revisions, a time, the action, typed labels and a one-line summary.
// It never holds source text, a diff or the content of a refused write.
import fs from 'node:fs'
import {AsyncLocalStorage} from 'node:async_hooks'
import {fail} from '../core/library-rules.mjs'

// Who is writing, for the store: {action, summary, client}. The MCP server sets
// it per tool call and Studio per request, so no caller passes it as data.
export const writer=new AsyncLocalStorage()
// The only clock the store reads. Tests replace now() with a fixed time.
export const clock={now:()=>new Date().toISOString()}

const breaks=/[\x00-\x1f\x7f\u0085\u2028\u2029]+/g
export const oneLine=(value,max=200)=>typeof value==='string'&&value.replace(breaks,' ').trim().slice(0,max)||null
const hash=value=>typeof value==='string'&&/^[\da-f]{64}$/.test(value)?value:null
export const historyFile=path=>path+'.history.jsonl'
const flags=fs.constants.O_NOFOLLOW??0

function regular(path){
  const stat=fs.lstatSync(path,{throwIfNoEntry:false})
  if(stat&&(!stat.isFile()||stat.nlink!==1))fail('History must be a regular file without links.')
  return stat
}
export const historyExists=path=>!!regular(path)

// A typed name for whoever started this server. Never verified, never invented.
const contributor=oneLine(process.env.AZWEAVE_CONTRIBUTOR)

// Append one line. Call it under the library write lock, after the diagram
// itself was written. Returns a warning instead of throwing: a log that cannot
// be written must not undo or hide a save that already happened.
export function appendHistory(path,{event,action,summary,fallback,held,...revisions}){
  try{
    regular(path)
    const context=writer.getStore()??{}
    const entry={time:clock.now(),event,action:oneLine(context.action,80)??action,...(event==='refused'&&{held:hash(held)}),...revisions,
      contributor,client:oneLine(context.client,100),summary:oneLine(summary??context.summary??fallback)}
    const fd=fs.openSync(path,fs.constants.O_RDWR|fs.constants.O_APPEND|fs.constants.O_CREAT|flags,0o600)
    try{
      // A line cut short by a crash must not swallow the next one.
      const {size}=fs.fstatSync(fd),last=Buffer.alloc(1)
      const torn=size>0&&fs.readSync(fd,last,0,1,size-1)===1&&last[0]!==10
      fs.writeSync(fd,(torn?'\n':'')+JSON.stringify(entry)+'\n')
    }finally{fs.closeSync(fd)}
  }catch(e){return `The diagram was saved, but its history line could not be written (${e.code??e.message}).`}
}

// Long logs are read from the end. 4 MiB holds more than ten thousand lines.
const window=4*1024*1024
const shown=entry=>{
  const text=key=>oneLine(entry[key])
  const base={time:text('time'),event:text('event'),action:text('action')}
  const revisions=entry.event==='refused'?{held:hash(entry.held),current:hash(entry.current)}:
    {previous:hash(entry.previous),revision:hash(entry.revision)}
  const from=entry.copiedFrom
  const label=text('contributor')
  return {...base,...revisions,
    ...(from&&typeof from==='object'&&{copiedFrom:{name:oneLine(from.name),revision:hash(from.revision)}}),
    // A label is a name someone typed. Nothing checks it.
    contributor:label&&{label,verified:false},client:text('client'),summary:text('summary')}
}
// Reads without a lock and never creates the file. A line that is not a
// history entry, such as one being written right now, is counted and skipped.
export function readHistory(path,limit=50){
  const stat=regular(path)
  if(!stat)return {total:0,returned:0,entries:[]}
  const fd=fs.openSync(path,fs.constants.O_RDONLY|flags)
  let text,cut
  try{
    const {size}=fs.fstatSync(fd),start=Math.max(0,size-window),data=Buffer.alloc(size-start)
    const read=fs.readSync(fd,data,0,data.length,start)
    text=data.toString('utf8',0,read)
    cut=start>0
  }finally{fs.closeSync(fd)}
  const lines=text.split('\n')
  if(cut)lines.shift()
  const entries=[]
  let unreadable=0
  for(const line of lines){
    if(!line.trim())continue
    try{
      const entry=JSON.parse(line)
      if(!entry||typeof entry!=='object'||Array.isArray(entry)||typeof entry.time!=='string'||typeof entry.event!=='string')throw Error()
      entries.push(entry)
    }catch{unreadable++}
  }
  const recent=entries.slice(-limit).map(shown)
  return {total:entries.length,returned:recent.length,
    ...(cut&&{truncated:'The log is longer than 4 MiB. total counts the entries in its last 4 MiB only.'}),
    ...(unreadable&&{unreadable}),entries:recent}
}

// A one-line summary of an MCP write: the tool and the IDs it addressed.
// Identifiers only. Values, labels, notes and source text are never copied.
export function describeCall(tool,args={}){
  const id=value=>oneLine(value,80)
  const edge=value=>value&&typeof value==='object'&&(value.operation?`operation ${id(value.operation)}`:`connection ${id(value.src)} -> ${id(value.dst)}`)
  const parts=[
    id(args.id)&&`id ${id(args.id)}`,
    id(args.node)&&`node ${id(args.node)}`,
    edge(args.edge),
    id(args.on)&&`on ${id(args.on)}`,
    id(args.field)&&`field ${id(args.field)}`,
    id(args.to)&&`to ${id(args.to)}`,
    id(args.kind)&&`kind ${id(args.kind)}`,
    args.item&&typeof args.item==='object'&&[id(args.item.kind),id(args.item.id)].filter(Boolean).join(' '),
    args.edit&&typeof args.edit==='object'&&id(args.edit.kind)&&`edit ${id(args.edit.kind)}`,
    Array.isArray(args.scenes)&&`${args.scenes.length} scenes`
  ].filter(Boolean)
  return oneLine([tool,...parts].join(', '))
}
