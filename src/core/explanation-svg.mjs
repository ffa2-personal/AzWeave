import {route} from './routing.mjs'

export function explainSvg(svg,shapes,links){
  if(!links?.length)return svg
  const nodes=new Map(shapes.map(n=>[n.id,n]))
  let budget=250000
  const spend=n=>(budget-=n)>0
  const paths=links.filter(x=>!x.broken).map(({from,to})=>{
    const a=nodes.get(from),b=nodes.get(to)
    const points=route(a,b,shapes,[],spend).map(p=>p.x+','+p.y).join(' L')
    return '<path class="explanatory" pointer-events="none" fill="none" stroke="#7359ba" stroke-dasharray="2 6" stroke-linecap="round" stroke-width="2.3" d="M'+points+'"/>'
  }).join('')
  return svg.replace(/<\/svg><\/svg>\s*$/,paths+'</svg></svg>')
}

// Apply after layout, without creating D2 arrows or mutating a cached drawing.
export function withExplanations(result,links){
  return links?.length?{...result,svg:explainSvg(result.svg,result.shapes,links)}:result
}
