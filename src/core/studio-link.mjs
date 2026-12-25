import {checkName,checkText,encodeDocumentation,fail} from './library-rules.mjs'
import {nativeName,stem} from './formats.mjs'

// A design travels after the # of an address, which browsers never send to the
// server: #open=1.<base64url of raw deflate of {name,text} as JSON>. Version 2
// adds `documentation`, so a Studio that would drop the items refuses the link.
export const studioUrl='https://azweave.com/'
export const linkLimit=1_000_000
const prefix='#open='
// Room for 8,000,000 characters of source at up to three bytes each.
const unpackedLimit=25_000_000
const damaged='This link is damaged or incomplete. Ask for a new one.'

const through=(bytes,stream)=>new Blob([bytes]).stream().pipeThrough(stream)
function encode(bytes){
  let text=''
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(text).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
function check(name,text){
  checkName(name)
  if(!nativeName(name))fail('Links open .d2 and .azweave files only.')
  checkText(text)
}

export async function encodeLink({name,text,documentation=[]},base=studioUrl){
  check(name,text)
  if(documentation.length)encodeDocumentation(documentation)
  const doc={name,text,...(documentation.length&&{documentation})}
  const packed=through(new TextEncoder().encode(JSON.stringify(doc)),new CompressionStream('deflate-raw'))
  const url=new URL(base).href+prefix+(doc.documentation?2:1)+'.'+encode(new Uint8Array(await new Response(packed).arrayBuffer()))
  if(url.length>linkLimit)fail(doc.documentation?'This design and its attached documentation are too large for a link. Leave out the documentation, or import the file in Studio instead.':'This design is too large for a link. Import its file in Studio instead.')
  return url
}

// Returns null when the address holds no design. The content is untrusted.
export async function decodeLink(hash){
  if(!hash.startsWith(prefix))return null
  if(hash.length>linkLimit)fail('The design in this link is too large.')
  const [,format,data]=/^(\d+)\.([\w-]+)$/.exec(hash.slice(prefix.length))??[]
  if(!format)fail(damaged)
  if(!['1','2'].includes(format))fail('This link was made by a newer version of AzWeave. Reload the page and try again.')
  let doc,size=0
  try{
    const bytes=Uint8Array.from(atob(data.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
    const decoder=new TextDecoder('utf-8',{fatal:true}),reader=through(bytes,new DecompressionStream('deflate-raw')).getReader()
    let json=''
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.length
      if(size>unpackedLimit){await reader.cancel();break}
      json+=decoder.decode(value,{stream:true})
    }
    if(size<=unpackedLimit)doc=JSON.parse(json+decoder.decode())
  }catch{fail(damaged)}
  if(size>unpackedLimit||doc?.text?.length>8_000_000)fail('The design in this link is too large.')
  if(typeof doc?.name!=='string'||typeof doc.text!=='string')fail(damaged)
  check(doc.name,doc.text)
  if(format==='1')return {name:doc.name,text:doc.text}
  if(!Array.isArray(doc.documentation)||!doc.documentation.length)fail(damaged)
  encodeDocumentation(doc.documentation)
  return {name:doc.name,text:doc.text,documentation:doc.documentation}
}

export function freeName(name,names){
  const taken=new Set(names.map(other=>other.toLowerCase())),base=stem(name),extension=name.slice(base.length)
  let free=name
  for(let n=2;taken.has(free.toLowerCase());n++)free=`${base} ${n}${extension}`
  return free
}
