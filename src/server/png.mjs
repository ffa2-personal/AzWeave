import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {brotliCompressSync,brotliDecompressSync} from 'node:zlib'
import {decodeXml} from '../core/svg-xml.mjs'

// D2 embeds WOFF2 subsets without a family name. A browser takes the name from
// the @font-face rule, but this renderer reads it from the font, so write it in.
const tables={cmap:0,name:5,glyf:10,loca:11},custom=63
const utf16=s=>Buffer.from(s,'utf16le').swap16()
function base128(value){
  const bytes=[value&127]
  while(value>>=7)bytes.unshift(value&127|128)
  return Buffer.from(bytes)
}
function nameTable(family){
  // Family, style, full name and PostScript name.
  const records=[[1,utf16(family)],[2,utf16('Regular')],[4,utf16(family)],[6,utf16(family)]]
  const head=Buffer.alloc(6+12*records.length)
  head.writeUInt16BE(records.length,2)
  head.writeUInt16BE(head.length,4)
  let offset=0
  records.forEach(([id,text],i)=>{
    // Windows, Unicode, US English.
    [3,1,0x409,id,text.length,offset].forEach((value,j)=>head.writeUInt16BE(value,6+12*i+2*j))
    offset+=text.length
  })
  return Buffer.concat([head,...records.map(([,text])=>text)])
}
// Code points the font can draw, or nothing for a table format not read here.
function characters(cmap){
  const found=new Set()
  let read=false
  for(let i=0;i<cmap.readUInt16BE(2);i++){
    const table=cmap.subarray(cmap.readUInt32BE(8+8*i)),format=table.readUInt16BE(0)
    if(format===12){
      read=true
      for(let g=0;g<table.readUInt32BE(12);g++){
        const [start,end,glyph]=[0,4,8].map(at=>table.readUInt32BE(16+12*g+at))
        for(let code=start;code<=end;code++)if(glyph+code-start)found.add(code)
      }
    }else if(format===4){
      read=true
      const size=table.readUInt16BE(6)
      for(let at=0;at<size;at+=2){
        const end=table.readUInt16BE(14+at),start=table.readUInt16BE(16+size+at)
        const delta=table.readUInt16BE(16+2*size+at),from=16+3*size+at,range=table.readUInt16BE(from)
        for(let code=start;code<=end&&code<0xffff;code++){
          const glyph=range?table.readUInt16BE(from+range+2*(code-start)):code
          if(glyph&&(glyph+delta&0xffff))found.add(code)
        }
      }
    }
  }
  return read?found:undefined
}
// D2's italic code font marks overlapping outlines in an optional bitmap after
// the glyph streams, and the renderer's WOFF2 reader crashes on it. It is only
// a drawing hint, so leave it out.
function plainGlyphs(table){
  if(!(table.readUInt16BE(2)&1))return table
  let end=36
  for(let i=0;i<7;i++)end+=table.readUInt32BE(8+4*i)
  const out=Buffer.from(table.subarray(0,end))
  out.writeUInt16BE(out.readUInt16BE(2)&~1,2)
  return out
}
export function namedFont(font,family){
  let at=48
  const number=()=>{
    let value=0,byte
    do{byte=font[at++];value=value*128+(byte&127)}while(byte&128)
    return value
  }
  const directory=Array.from({length:font.readUInt16BE(12)},()=>{
    const start=at,flags=font[at++],id=flags&63,version=flags>>6
    if(id===custom)at+=4
    const head=font.subarray(start,at),size=number(),mark=at
    // Glyph tables are stored transformed unless marked 3, others only if marked.
    const transformed=id===tables.glyf||id===tables.loca?version!==3:version!==0,stored=transformed?number():size
    return {id,head,size,stored,transformed,extra:font.subarray(mark,at)}
  })
  const raw=brotliDecompressSync(font.subarray(at,at+font.readUInt32BE(20))),name=nameTable(family)
  const head=[],data=[],aligned=n=>n+3&~3
  let offset=0,total=12,chars
  for(const {id,head:tag,size,stored,transformed,extra} of directory){
    const table=raw.subarray(offset,offset+=stored)
    if(id===tables.cmap)chars=characters(table)
    total+=16+aligned(id===tables.name?name.length:size)
    if(id===tables.name){
      head.push(tag,base128(name.length))
      data.push(name)
    }else if(id===tables.glyf&&transformed){
      const glyphs=plainGlyphs(table)
      head.push(tag,base128(size),base128(glyphs.length))
      data.push(glyphs)
    }else{
      head.push(tag,base128(size),extra)
      data.push(table)
    }
  }
  const packed=brotliCompressSync(Buffer.concat(data)),body=Buffer.concat([font.subarray(0,48),...head,packed])
  const out=Buffer.concat([body,Buffer.alloc(aligned(body.length)-body.length)])
  out.writeUInt32BE(out.length,8)
  out.writeUInt32BE(total,16)
  out.writeUInt32BE(packed.length,20)
  return {data:new Uint8Array(out),chars}
}

let renderer
// Loaded on first use, so a session that never asks for a PNG doesn't pay for it.
const load=()=>renderer??=(async()=>{
  const {Resvg,initWasm}=await import('@resvg/resvg-wasm')
  await initWasm(await readFile(fileURLToPath(import.meta.resolve('@resvg/resvg-wasm/index_bg.wasm'))))
  return Resvg
})()

const invisible=/[\s\p{Cc}\p{Cf}\p{Mn}]/u
export async function renderPng({svg,width}){
  const Resvg=await load()
  const fonts=[...svg.matchAll(/@font-face\s*\{\s*font-family:\s*["']?([^;"']+)["']?;\s*src:\s*url\(["']?data:[^,"')]*;base64,([^"')]+)/g)]
    .map(([,family,data])=>namedFont(Buffer.from(data,'base64'),family))
  const warnings=[]
  if(fonts.every(font=>font.chars)){
    const missing=new Set()
    for(const [,inner] of svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)){
      const label=decodeXml(inner.split('<').map((part,i)=>i?part.slice(part.indexOf('>')+1):part).join(''))
      if([...label].some(c=>!invisible.test(c)&&!fonts.some(font=>font.chars.has(c.codePointAt(0)))))missing.add(label.trim().slice(0,70))
    }
    if(missing.size)warnings.push(`The PNG shows empty boxes for characters its fonts lack: ${[...missing].slice(0,5).map(s=>JSON.stringify(s)).join(', ')}${
      missing.size>5?` and ${missing.size-5} more`:''}. The drawing itself is fine. Use output "svg" or the PNG export in Studio.`)
  }
  // 16 is the browser default, which D2's code blocks rely on.
  let drawing
  try{drawing=new Resvg(svg,{fitTo:{mode:'width',value:width},background:'white',font:{fontBuffers:fonts.map(font=>font.data),defaultFontSize:16}})
    const image=drawing.render()
    try{return {png:Buffer.from(image.asPng()),width:image.width,height:image.height,warnings}}
    finally{image.free()}
  }catch{
    // A crash inside the renderer says nothing useful, and the next drawing still works.
    throw Error('The PNG could not be drawn. Use output "svg", or the PNG export in Studio.')
  }finally{drawing?.free()}
}
