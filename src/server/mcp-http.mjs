import {timingSafeEqual} from 'node:crypto'
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js'

// Room for the longest tool arguments: 8,000,000 characters of source at up to
// three bytes each, plus JSON escapes and the other arguments.
export const maxBody=32*1024*1024

// A browser page on another site can reach 127.0.0.1 under its own host name.
function local(host=''){
  try{return ['127.0.0.1','localhost','[::1]'].includes(new URL('http://'+host).hostname)}
  catch{return false}
}
// The body as text, or nothing once it passes the limit. The rest is discarded unread.
function read(req,limit){
  return new Promise((resolve,reject)=>{
    if(Number(req.headers['content-length'])>limit)return resolve()
    const chunks=[]
    let size=0
    const keep=chunk=>{
      size+=chunk.length
      if(size<=limit)return chunks.push(chunk)
      req.off('data',keep)
      resolve()
    }
    req.on('data',keep).on('end',()=>resolve(Buffer.concat(chunks).toString('utf8'))).on('error',reject)
  })
}
// A Node request listener for MCP over HTTP. Every refusal is a small JSON
// error. The token is checked before any of the body is read.
export function mcpHttp({token,origin,connect,limit=maxBody}){
  const expected=Buffer.from('Bearer '+token)
  const refuse=(res,status,message,code=-32000,headers)=>
    res.writeHead(status,{'Content-Type':'application/json',...headers}).end(JSON.stringify({jsonrpc:'2.0',error:{code,message},id:null}))
  return async(req,res)=>{
    try{
      if(!local(req.headers.host))return refuse(res,403,'Invalid Host header.')
      if(req.url.split('?')[0]!=='/mcp')return refuse(res,404,'Not found. The MCP endpoint is /mcp.')
      if(req.method!=='POST')return refuse(res,405,'Method not allowed. Use POST.',-32000,{Allow:'POST'})
      if(req.headers.origin&&req.headers.origin!==origin)return refuse(res,403,'Origin not allowed.')
      const auth=Buffer.from(req.headers.authorization||'')
      if(auth.length!==expected.length||!timingSafeEqual(auth,expected))return refuse(res,401,'Missing or wrong bearer token.')
      const text=await read(req,limit)
      if(text===undefined)return refuse(res,413,`Request body too large. The limit is ${limit} bytes.`)
      let body
      try{body=JSON.parse(text)}
      catch{return refuse(res,400,'Parse error. The request body is not valid JSON.',-32700)}
      const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true})
      const server=await connect(transport)
      res.on('close',()=>server.close())
      await transport.handleRequest(req,res,body)
    }catch{
      if(res.headersSent)res.destroy()
      else refuse(res,500,'Internal server error.',-32603)
    }
  }
}
