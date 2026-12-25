import http from 'node:http'
import {once} from 'node:events'

// Static files only, as the hosted edition has: `files` maps a path to {type,
// body} and `headers(path)` gives the response headers.
export async function serve(files,headers=()=>({})){
  const server=http.createServer((req,res)=>{
    const {pathname}=new URL(req.url,'http://localhost'),file=req.method==='GET'&&files.get(pathname)
    for(const [name,value] of Object.entries(headers(pathname)))res.setHeader(name,value)
    if(!file){res.statusCode=404;return res.end()}
    res.setHeader('Content-Type',file.type)
    res.end(file.body)
  }).listen(0,'127.0.0.1')
  await once(server,'listening')
  return {url:`http://127.0.0.1:${server.address().port}`,close:()=>{server.closeAllConnections();server.close()}}
}
