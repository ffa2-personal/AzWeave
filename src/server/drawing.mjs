// The picture a customer has seen, kept beside the design as
// <file>.layout.json, so that a later change draws on it instead of moving
// every box. It holds geometry and labels only, and losing it costs nothing but
// a new arrangement. Studio reads it when it opens the file, and Reapply layout
// removes it.
import fs from 'node:fs'
import {join} from 'node:path'
import {Worker} from 'node:worker_threads'
import {dir,readOnly} from './store.mjs'
import {layoutOf} from '../core/d2-source.mjs'
import {compileAzWeave} from '../core/azweave.mjs'
import {sha256} from '../core/digest.mjs'

const limit=8*1024*1024,patience=30000
export const drawingFile=name=>join(dir,name+'.layout.json')
export function readDrawing(name){
  try{
    const path=drawingFile(name),stat=fs.lstatSync(path)
    if(!stat.isFile()||stat.size>limit)return null
    const data=JSON.parse(fs.readFileSync(path,'utf8'))
    return data?.version===1&&data.arrangement?.shapes?data:null
  }catch{return null}
}
export function dropDrawing(name){
  if(readOnly)return
  try{fs.rmSync(drawingFile(name),{force:true})}catch{}
}
function writeDrawing(name,text,arrangement){
  if(readOnly)return
  const data=JSON.stringify({version:1,text:sha256(text),arrangement}),path=drawingFile(name),temporary=`${path}.${process.pid}.tmp`
  if(data.length>limit)return dropDrawing(name)
  // The design is saved by now: a full disk must not turn that into an error.
  try{fs.writeFileSync(temporary,data);fs.renameSync(temporary,path)}catch{try{fs.rmSync(temporary,{force:true})}catch{}}
}

// TALA cannot be cancelled and takes minutes on some large diagrams. Ending
// the worker stops it, and the design is then simply arranged again.
function draw(request,ms=patience){
  return new Promise(resolve=>{
    const worker=new Worker(new URL('./tala-worker.mjs',import.meta.url)),timer=setTimeout(()=>end(null),ms)
    const end=result=>{clearTimeout(timer);resolve(result);worker.terminate()}
    worker.once('message',({result})=>end(result??null))
    worker.once('error',()=>end(null))
    worker.postMessage({baseOnly:true,...request})
  })
}
const tala=text=>layoutOf(text)==='tala'

// The arrangement of a saved design as it was last drawn: the kept one, or the
// one TALA gives its source, which is always the same.
export async function savedDrawing({name,text,format}){
  if(!tala(text))return []
  const kept=readDrawing(name)?.arrangement
  if(kept)return [kept]
  const arrangement=(await draw({text,sourceFormat:format,arrangement:true}))?.arrangement
  return arrangement?[arrangement]:[]
}

// What reaches the drawing: the source without records, notes and comments.
function drawn(text,format){
  try{
    const source=format==='azweave'?compileAzWeave(text).text:text
    return source.split(/\r?\n/).map(line=>line.trim()).filter(line=>line&&(!line.startsWith('#')||/^# @(?:azweave |layout|canvas|routing|flowchart|port)/.test(line))).join('\n')
  }catch{return text}
}
// Before a save: can the new source be drawn on the picture of the old one?
// Returns what to do once it is saved, or nothing when the drawing is the same.
export async function planDrawing({name,before,after,format}){
  if(readOnly||drawn(before,format)===drawn(after,format)||!tala(after))return
  const candidates=await savedDrawing({name,text:before,format})
  const result=candidates.length?await draw({text:after,sourceFormat:format,candidates,arrangement:true,keepOnly:true}):null
  return {kept:!!result?.positions,store(){result?.positions?writeDrawing(name,after,result.arrangement):dropDrawing(name)}}
}
