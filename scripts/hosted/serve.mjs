import http from 'node:http'
import {once} from 'node:events'

// Static files only, as the hosted edition has: `files` maps a path to {type, body}.
export async function serve(files,headers={}){
  const server=http.createServer((req,res)=>{
    const file=req.method==='GET'&&files.get(new URL(req.url,'http://localhost').pathname)
    for(const [name,value] of Object.entries(headers))res.setHeader(name,value)
    if(!file){res.statusCode=404;return res.end()}
    res.setHeader('Content-Type',file.type)
    res.end(file.body)
  }).listen(0,'127.0.0.1')
  await once(server,'listening')
  return {url:`http://127.0.0.1:${server.address().port}`,close:()=>{server.closeAllConnections();server.close()}}
}
