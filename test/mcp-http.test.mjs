import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {z} from 'zod'
import {mcpHttp} from '../src/server/mcp-http.mjs'

const token='t'.repeat(40),origin='http://127.0.0.1:3790'
let connected=0
// One tool whose text is as long as update_diagram allows.
async function connect(transport){
  connected++
  const server=new McpServer({name:'http-test',version:'1'})
  server.registerTool('measure',{inputSchema:{text:z.string().max(8000000)}},({text})=>({content:[{type:'text',text:String(text.length)}]}))
  await server.connect(transport)
  return server
}
async function listen(t,options){
  const server=http.createServer(mcpHttp({token,origin,connect,...options}))
  await new Promise(done=>server.listen(0,'127.0.0.1',done))
  t.after(()=>{server.closeAllConnections();server.close()})
  return server.address().port
}
// A raw request, so a test can send a broken or unfinished body.
function send(port,{method='POST',path='/mcp',headers={},body='',chunked}={}){
  return new Promise((resolve,reject)=>{
    const req=http.request({host:'127.0.0.1',port,method,path,headers:{
      'Content-Type':'application/json',Accept:'application/json, text/event-stream',
      ...(chunked?{}:{'Content-Length':Buffer.byteLength(body)}),...headers}},res=>{
      const chunks=[]
      res.on('data',chunk=>chunks.push(chunk)).on('end',()=>resolve({status:res.statusCode,headers:res.headers,text:Buffer.concat(chunks).toString()}))
    })
    // The server may answer and stop reading before a large upload ends.
    req.on('error',e=>e.code==='EPIPE'||e.code==='ECONNRESET'?undefined:reject(e))
    req.end(body)
  })
}
const authorized={Authorization:'Bearer '+token}
const call=text=>JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'measure',arguments:{text}}})
// What a refusal may say: a JSON error, with no stack trace or local path.
function plain(response,status){
  assert.equal(response.status,status)
  assert.match(response.headers['content-type'],/^application\/json/)
  assert.doesNotMatch(response.text,/node_modules|[A-Za-z]:\\|\n\s+at |<html|<pre/i)
  const {error}=JSON.parse(response.text)
  assert.equal(typeof error.message,'string')
  return error
}

test('a request without the token is refused before its body is read',async t=>{
  const port=await listen(t,{limit:1000})
  const before=connected
  // Neither a broken body nor one over the limit is looked at.
  for(const body of ['{bad','x'.repeat(5000)])for(const headers of [{},{Authorization:'Bearer '+'u'.repeat(40)}])
    plain(await send(port,{body,headers}),401)
  assert.equal(connected,before)
})

test('a broken body is answered with a plain JSON error',async t=>{
  const port=await listen(t)
  for(const body of ['{bad','']){
    const error=plain(await send(port,{body,headers:authorized}),400)
    assert.equal(error.code,-32700)
  }
})

test('a tool call as long as the tool schemas allow is accepted',async t=>{
  const port=await listen(t)
  // Line breaks double in JSON, so this body is 16 MB.
  const response=await send(port,{body:call('\n'.repeat(8000000)),headers:authorized})
  assert.equal(response.status,200)
  assert.equal(JSON.parse(response.text).result.content[0].text,'8000000')
})

test('a body over the limit is answered with a plain JSON error, however it is sent',async t=>{
  const port=await listen(t,{limit:100000})
  for(const chunked of [false,true]){
    const error=plain(await send(port,{body:call('x'.repeat(150000)),headers:authorized,chunked}),413)
    assert.match(error.message,/100000 bytes/)
  }
  assert.equal((await send(port,{body:call('x'.repeat(90000)),headers:authorized})).status,200)
})

test('only POST /mcp from this machine and its own page is served',async t=>{
  const port=await listen(t)
  const body=call('a')
  const wrongMethod=plain(await send(port,{method:'GET',headers:authorized}),405)
  assert.ok(wrongMethod)
  assert.equal((await send(port,{method:'DELETE',headers:authorized})).headers.allow,'POST')
  plain(await send(port,{path:'/other',body,headers:authorized}),404)
  plain(await send(port,{body,headers:{...authorized,Host:'example.com'}}),403)
  plain(await send(port,{body,headers:{...authorized,Origin:'https://example.com'}}),403)
  assert.equal((await send(port,{body,headers:{...authorized,Origin:origin}})).status,200)
  assert.equal((await send(port,{body,headers:{...authorized,Host:'localhost:'+port}})).status,200)
})
