// D2 stretches a person to the width of its name, so a long name draws a figure
// larger than the services around it. Give every person one size, in the
// proportions of D2's own figure (68.3 by 77.4). The rule comes first, so a size
// in the source still wins. It is only laid out, never saved.
const rule='***: {\n  &shape: person\n  width: 58\n  height: 66\n}\n'

const boardsOf=board=>[board,...['layers','scenarios','steps'].flatMap(kind=>(board[kind]||[]).flatMap(boardsOf))]
const meet=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height
// The name sits under the figure and can be wider than it. Not every layout
// keeps room for that, so look for names on top of each other or on a shape.
function namesCollide({shapes}){
  const names=new Map(shapes.filter(s=>s.type==='person').map(s=>[s.id,
    {x:s.pos.x+(s.width-s.labelWidth)/2,y:s.pos.y+s.height+5,width:s.labelWidth,height:s.labelHeight}]))
  return [...names].some(([id,name])=>shapes.some(other=>other.id!==id&&!id.startsWith(other.id+'.')&&
    (meet(name,{...other.pos,width:other.width,height:other.height})||names.has(other.id)&&meet(name,names.get(other.id)))))
}

export async function sizePeople(engine,text,options,compiled){
  if(!boardsOf(compiled.diagram).some(board=>board.shapes.some(s=>s.type==='person'))||
    compiled.graph.root.attributes?.shape?.value?.startsWith('sequence'))return compiled
  const sized=await engine.compile(rule+text,options)
  // A wide figure is better than names nobody can read.
  if(boardsOf(sized.diagram).some(namesCollide))return compiled
  // Edits slice the author's text, so keep the tree whose ranges match it.
  return {...sized,graph:{...sized.graph,ast:compiled.graph.ast}}
}
