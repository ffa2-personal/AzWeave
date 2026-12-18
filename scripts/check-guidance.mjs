import {sources} from '../src/intelligence/guidance-sources.mjs'
import {services} from '../src/intelligence/services.mjs'
import {referenceArchitectures} from '../src/server/reference-architectures.mjs'

const links=new Map(services.map(s=>[s.learn,s.icon]))
for(const s of Object.values(sources))links.set(s.url,s.id)
for(const r of referenceArchitectures)links.set(r.source,'reference:'+r.id)
const queue=[...links]
async function worker(){
  while(queue.length){
    const [url,id]=queue.shift()
    try{
      const response=await fetch(url,{headers:{accept:'text/markdown'},signal:AbortSignal.timeout(20000)})
      if(!response.ok||new URL(response.url).hostname!=='learn.microsoft.com')throw Error(`HTTP ${response.status}`)
      const article=await response.text()
      const title=article.match(/^title: (.+)$/m)?.[1]||article.match(/<title>(.*?)<\/title>/i)?.[1]
      if(!title||/404|not found/i.test(title))throw Error('Missing article')
      if(process.argv.includes('--verbose'))console.log(id,article.match(/^description: (.+)$/m)?.[1]||title)
      if(response.url!==url)console.log(id,'→',response.url)
    }catch(e){
      console.error(id,e.message,url)
      process.exitCode=1
    }
  }
}
await Promise.all(Array.from({length:5},worker))
console.log(`Checked ${links.size} Microsoft Learn URLs.`)
