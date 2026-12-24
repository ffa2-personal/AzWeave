// Resolve the declared operation order, including repeated visits. Ownership
// belongs to the caller. Do not infer an owner from the destination or parent.
export function describeJourneys(model){
  if(!model?.journeys?.length)return []
  const owners=new Map([...(model.services??[]),...(model.boundaries??[])]
    .filter(n=>n.owner).map(n=>[n.id,n.owner]))
  const calls=new Map(model.connections.filter(c=>c.operation).map(c=>[c.operation,c]))
  return model.journeys.map(({line,steps,...journey})=>({
    ...journey,steps:steps.map(operation=>{
      const {src,dst}=calls.get(operation)
      const owner=owners.get(src)
      return {operation,src,dst,...(owner&&{owner})}
    })
  }))
}
