const terms=s=>s.toLowerCase().match(/[\w-]+/g)||[]
const common=['with','the','and','how','to','in','d2','azweave','for']

// Headings are the topics, so a new section needs no list to update.
export function guideChapters(guide){
  return guide.replaceAll('\r\n','\n').split(/^(?=##+ )/m).map(chunk=>{
    const title=chunk.match(/^#+ (.+)/)[1]
    return {topic:chunk.startsWith('# ')?'overview':title.toLowerCase().replace(/[^a-z\d]+/g,'-').replace(/^-|-$/g,''),title,markdown:chunk.trim()}
  })
}

// Topic lookup and ranked search over the chapters of an offline guide.
export function guideTopics(chapters,usage){
  const index=chapters.map(({topic,title})=>({topic,title}))
  return {topics:chapters,index,lookup({topic,query}){
    if(topic)return chapters.find(t=>t.topic===topic)
    if(!query)return {topics:index,usage}
    const words=[...new Set(terms(query))].filter(w=>w.length>1&&!common.includes(w))
    const hits=chapters.map(item=>{
      const title=terms(item.topic+' '+item.title),body=terms(item.markdown)
      const score=words.reduce((sum,w)=>sum+(title.some(t=>t.startsWith(w))?8:body.some(t=>t.startsWith(w))?1:0),0)
      return {score,item}
    }).filter(h=>h.score).sort((a,b)=>b.score-a.score)
    return hits.length?{results:hits.slice(0,3).map(h=>h.item)}:{results:[],topics:index}
  }}
}
