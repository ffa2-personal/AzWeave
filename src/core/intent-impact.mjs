// Both source and baseline comparisons use the declared relationships on
// each side of an edit. A removed dependency still matters to its reviewers.
export function intentChanges(changes,...models){
  const ids=section=>new Set(['added','removed','changed'].flatMap(key=>(section?.[key]??[]).map(item=>item.id)))
  const assets=ids(changes.assets),assumptions=ids(changes.assumptions)
  const journeys=new Set((changes.journeys?.changed??[]).filter(item=>item.field!=='title').map(item=>item.id))
  const results=new Map()
  function add(target,message){
    const item={target,message}
    results.set(JSON.stringify(item),item)
  }
  for(const model of models){
    if(!model)continue
    if(assets.size)for(const {operation,src,dst,reads,writes} of model.connections){
      for(const asset of [reads,writes])if(assets.has(asset))
        add({edge:{src,dst,operation}},`Asset ${asset} used by ${operation} changed`)
    }
    if(assumptions.size)for(const {id,decisions} of model.assumptions??[]){
      if(assumptions.has(id))for(const decision of decisions)
        add({decision},`Assumption ${id} supporting decision ${decision} changed`)
    }
    if(!journeys.size)continue
    const parents=Map.groupBy(model.journeys??[],journey=>journey.fallback)
    const affected=new Set(journeys)
    for(const id of affected)for(const parent of parents.get(id)??[])affected.add(parent.id)
    for(const {id,on} of model.objectives??[])if(affected.has(on.journey))
      add({goal:'objective:'+id},`Journey ${on.journey} or its fallback changed`)
  }
  return [...results.values()]
}
