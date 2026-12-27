import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {D2} from '@d2lang/d2'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {labelBox,rerouted,routeConnectors,routingInput} from '../src/core/connector-router.mjs'
import {routingOf,setRouting} from '../src/core/d2-source.mjs'
import {drawingGeometry,layoutIssues} from '../src/core/layout-check.mjs'
import {collisions,isConflict,pathPoints} from '../src/core/collisions.mjs'
import {preview} from '../src/server/preview.mjs'

// Synthetic architectures only, kept as D2 text so the runner does not count them as tests.
const fixture=name=>readFileSync(new URL(`./fixtures/${name}.d2`,import.meta.url),'utf8').trim()
const fixtures={nested:fixture('nested'),landingZone:fixture('landing-zone'),dataPlatform:fixture('data-platform')}

after(disposeD2)
const box=(id,x,y,width=80,height=60,extra={})=>({id,x,y,width,height,group:false,parent:null,round:false,...extra})
const parts=points=>points.slice(1).map((p,i)=>[points[i],p])
const side=(b,p)=>p.x===b.x?'left':p.x===b.x+b.width?'right':p.y===b.y?'top':p.y===b.y+b.height?'bottom':null
const away=(p,q,b)=>Math.hypot(Math.max(b.x-Math.max(p.x,q.x),Math.min(p.x,q.x)-b.x-b.width,0),Math.max(b.y-Math.max(p.y,q.y),Math.min(p.y,q.y)-b.y-b.height,0))
// No two line ends on one side of a box closer than 12 units.
function apart(boxes,edges,route){
  for(const b of boxes.filter(b=>!b.group)){
    const tips=edges.flatMap(e=>route(e)?[[e.src,route(e)[0],e.id],[e.dst,route(e).at(-1),e.id]]:[]).filter(([id])=>id===b.id)
    for(const [i,[,p,one]] of tips.entries())for(const [,q,other] of tips.slice(i+1))
      assert.ok(Math.abs(p.x-q.x)+Math.abs(p.y-q.y)>=12,`${one} and ${other} end ${Math.abs(p.x-q.x)+Math.abs(p.y-q.y)} apart on ${b.id}`)
  }
}
// Every span is level or upright, stays out of other boxes and, unless the
// route says no clear way was left (tier), at least 6 units from them. The
// first and last spans meet their box side at a right angle.
function sound({boxes,edges},routes){
  const byId=new Map(boxes.map(b=>[b.id,b]))
  for(const edge of edges){
    const route=routes.get(edge.id)
    if(!route)continue
    const pts=route.points,a=byId.get(edge.src),b=byId.get(edge.dst)
    for(const [p,q] of parts(pts)){
      assert.ok(p.x===q.x||p.y===q.y,`${edge.id} has a slanted span`)
      for(const other of boxes)if(!other.group&&other!==a&&other!==b)
        assert.ok(Math.max(p.x,q.x)<=other.x||Math.min(p.x,q.x)>=other.x+other.width||Math.max(p.y,q.y)<=other.y||Math.min(p.y,q.y)>=other.y+other.height,
          `${edge.id} passes through ${other.id}`)
      if(!route.tier)for(const other of boxes)if(!other.group&&other!==a&&other!==b)
        assert.ok(away(p,q,other)>=6,`${edge.id} runs ${away(p,q,other)} from ${other.id}`)
    }
    for(const [end,tip,next] of [[a,pts[0],pts[1]],[b,pts.at(-1),pts.at(-2)]]){
      const name=side(end,tip)
      assert.ok(name,`${edge.id} does not end on a side of ${end.id}`)
      assert.equal(name==='left'||name==='right',tip.y===next.y,`${edge.id} meets ${end.id} at a slant`)
    }
    if(!route.caption)continue
    const {x,y,width,height,percentage}=route.caption,cx=x+width/2,cy=y+height/2
    assert.ok(parts(pts).some(([p,q])=>cx>=Math.min(p.x,q.x)&&cx<=Math.max(p.x,q.x)&&cy>=Math.min(p.y,q.y)&&cy<=Math.max(p.y,q.y)),`${edge.id} caption is off its line`)
    assert.ok(percentage>0&&percentage<1)
  }
}
const conflicts=(input,routes)=>collisions(
  input.edges.filter(e=>routes.has(e.id)).map(e=>({id:e.id,src:e.src,dst:e.dst,masked:true,parts:parts(routes.get(e.id).points)})),
  [...(input.walls||[]),...[...routes].filter(([,r])=>r.caption).map(([id,r])=>({id,caption:true,...r.caption}))],
  input.boxes.filter(b=>!b.group)).filter(isConflict)

test('a route goes round a wall of boxes and keeps the two sides the author fixed',()=>{
  const input={boxes:[box('source',0,0),box('target',400,0),box('a',150,-50),box('b',150,10),box('c',150,70),box('d',270,-60)],
    edges:[{id:'e',src:'source',dst:'target',caption:{width:60,height:21}}],ports:new Map([['e',['right','left']]])}
  const {routes,unrouted}=routeConnectors(input)
  assert.deepEqual(unrouted,[])
  const {points}=routes.get('e')
  assert.deepEqual([side(input.boxes[0],points[0]),side(input.boxes[1],points.at(-1))],['right','left'])
  sound(input,routes)
  assert.deepEqual(conflicts(input,routes),[])
  for(const [pair,expected] of [[['top','bottom'],['top','bottom']],[['auto','top'],[null,'top']],[['bottom','auto'],['bottom',null]]]){
    const fixed=routeConnectors({...input,ports:new Map([['e',pair]])}).routes.get('e').points
    if(expected[0])assert.equal(side(input.boxes[0],fixed[0]),expected[0])
    if(expected[1])assert.equal(side(input.boxes[1],fixed.at(-1)),expected[1])
  }
})

test('parallel, reverse and self connectors each get their own port, at least 12 units apart',()=>{
  const input={boxes:[box('a',0,0,120,80),box('b',400,20,120,80)],edges:[
    {id:'1',src:'a',dst:'b',caption:{width:50,height:21}},{id:'2',src:'a',dst:'b'},{id:'3',src:'b',dst:'a',caption:{width:50,height:21}},
    {id:'4',src:'a',dst:'a',caption:{width:30,height:21}},{id:'5',src:'a',dst:'a'}]}
  const {routes,unrouted}=routeConnectors(input)
  assert.deepEqual(unrouted,[])
  sound(input,routes)
  assert.deepEqual(conflicts(input,routes),[])
  for(const b of input.boxes){
    const tips=input.edges.flatMap(e=>[[e.src,routes.get(e.id).points[0]],[e.dst,routes.get(e.id).points.at(-1)]]).filter(([id])=>id===b.id).map(([,p])=>p)
    for(const [i,p] of tips.entries())for(const q of tips.slice(i+1))
      assert.ok(side(b,p)!==side(b,q)||Math.abs(p.x-q.x)+Math.abs(p.y-q.y)>=12,`arrowheads stack on ${b.id}`)
  }
  for(const id of ['4','5']){
    const {points}=routes.get(id)
    assert.notEqual(side(input.boxes[0],points[0]),side(input.boxes[0],points.at(-1)))
    assert.equal(points.length,5)
  }
})

test('a group can be an endpoint, from outside and from one of its own children',()=>{
  const input={boxes:[{...box('g',200,0,300,240),group:true},box('g.x',260,90,80,60,{parent:'g'}),box('g.y',390,90,80,60,{parent:'g'}),box('out',0,90),
    {...box('h',600,0,200,240),group:true},box('h.z',660,90,80,60,{parent:'h'})],
    walls:[{id:'g',x:300,y:5,width:100,height:30},{id:'h',x:650,y:5,width:100,height:30}],
    edges:[{id:'in',src:'out',dst:'g'},{id:'own',src:'g',dst:'g.y'},{id:'up',src:'g.x',dst:'g'},{id:'across',src:'g',dst:'h'},{id:'deep',src:'out',dst:'h.z'}]}
  const {routes,unrouted}=routeConnectors(input)
  assert.deepEqual(unrouted,[])
  sound(input,routes)
  assert.deepEqual(conflicts(input,routes),[])
  const g=input.boxes[0],inside=p=>p.x>=g.x&&p.x<=g.x+g.width&&p.y>=g.y&&p.y<=g.y+g.height
  assert.ok(!inside(routes.get('in').points.at(-2)),'a line from outside stops at the border')
  assert.ok(routes.get('own').points.every(inside)&&routes.get('up').points.every(inside),'a line to a child stays inside')
  // A line through a group holding neither end pays for it and goes round when it can.
  const pass=routeConnectors({boxes:[box('a',0,100),box('b',500,100),{...box('g',200,60,120,140),group:true},box('g.x',220,160,80,30,{parent:'g'})],
    edges:[{id:'e',src:'a',dst:'b'}]})
  sound({boxes:[box('a',0,100),box('b',500,100),box('g.x',220,160,80,30)],edges:[{id:'e',src:'a',dst:'b'}]},pass.routes)
})

test('a connector clears a group title when rendered glyphs overhang its D2 width',()=>{
  const boxes=[box('g',-5,125,110,250,{group:true}),box('a',0,0,80,60,{round:true}),
    box('b',0,300,80,60,{round:true,parent:'g'})]
  const walls=[{id:'g',x:0,y:130,width:34,height:26}]
  const edges=[{id:'e',src:'a',dst:'b'}]
  const {routes,unrouted}=routeConnectors({boxes,walls,edges})
  assert.deepEqual(unrouted,[])
  // Chrome rendered a 40-unit group label almost three units wider in Explore.
  assert.deepEqual(conflicts({boxes,edges,walls:[{...walls[0],width:37}]},routes),[])
})

test('a round shape takes lines at the middle of a side, and close boxes join directly',()=>{
  const input={boxes:[box('oval',0,0,100,60,{round:true}),box('b',300,-40),box('c',300,80),box('near',0,74,100,40)],
    edges:[{id:'1',src:'oval',dst:'b'},{id:'2',src:'oval',dst:'c'},{id:'3',src:'near',dst:'oval'}]}
  const {routes,unrouted}=routeConnectors(input)
  assert.deepEqual(unrouted,[])
  for(const id of ['1','2']){
    const [p]=routes.get(id).points
    assert.ok((p.x===50&&(p.y===0||p.y===60))||(p.y===30&&(p.x===0||p.x===100)),`${id} leaves the oval off-centre`)
  }
  sound({...input,edges:input.edges.slice(0,2)},routes)
  const tight=routeConnectors({boxes:[box('a',0,0),box('b',90,10)],edges:[{id:'e',src:'a',dst:'b'}]})
  assert.deepEqual(tight.routes.get('e').points,[{x:80,y:35},{x:90,y:35}])
})

test('with no free path the connector is reported and the others are still routed',()=>{
  const input={boxes:[box('a',0,0),box('sealed',300,0),box('n',300,-62),box('s',300,62),box('w',238,0,60,60),box('e',382,0,60,60),box('c',0,200)],
    edges:[{id:'blocked',src:'a',dst:'sealed'},{id:'free',src:'a',dst:'c'}]}
  const {routes,unrouted}=routeConnectors(input)
  assert.deepEqual(unrouted,['blocked'])
  assert.ok(!routes.has('blocked')&&routes.has('free'))
})

test('identical input gives identical paths, whatever order the connectors arrive in',()=>{
  const input={boxes:[box('a',0,0),box('b',300,0),box('c',300,200),box('d',0,200),box('m',150,100,60,40)],
    edges:[['1','a','c'],['2','b','d'],['3','a','b'],['4','d','c'],['5','m','a'],['6','c','a']].map(([id,src,dst])=>({id,src,dst,caption:{width:40,height:21}}))}
  const text=r=>JSON.stringify([...r.routes].sort(([a],[b])=>a<b?-1:1))
  const once=routeConnectors(input)
  sound(input,once.routes)
  assert.deepEqual(conflicts(input,once.routes),[])
  assert.equal(text(routeConnectors(structuredClone(input))),text(once))
  assert.equal(text(routeConnectors({...input,edges:[...input.edges].reverse()})),text(once))
  // Pinned so that a change of platform or engine cannot shift a path unnoticed.
  const pinned={'1':[[80,48],[290,48],[290,212],[300,212]],'2':[[380,48],[390,48],[390,270],[68,270],[68,260]],'3':[[80,30],[300,30]],
    '4':[[80,230],[300,230]],'5':[[150,120],[68,120],[68,60]],'6':[[315,200],[315,150],[54,150],[54,60]]}
  for(const [id,points] of Object.entries(pinned))assert.deepEqual(once.routes.get(id).points.map(p=>[p.x,p.y]),points,id)
  assert.deepEqual([once.routes.get('3').caption.x,once.routes.get('5').caption.y],[170,109.5])
})

test('during a drag only the named connectors are routed, around the paths the others keep',()=>{
  const input={boxes:[box('a',0,0),box('b',300,0),box('c',300,200),box('d',0,200)],
    edges:[{id:'ab',src:'a',dst:'b'},{id:'ac',src:'a',dst:'c'},{id:'dc',src:'d',dst:'c',caption:{width:40,height:21}}]}
  const full=routeConnectors(input).routes
  const moved={...input,boxes:input.boxes.map(b=>b.id==='a'?{...b,x:20,y:-50}:b),
    edges:input.edges.map(e=>({...e,route:full.get(e.id).points,box:full.get(e.id).caption}))}
  const {routes}=routeConnectors(moved,{only:new Set(['ab','ac'])})
  assert.deepEqual([...routes.keys()].sort(),['ab','ac'])
  sound({...moved,edges:moved.edges.slice(0,2)},routes)
  const all=new Map([...routes,['dc',full.get('dc')]])
  assert.deepEqual(conflicts(moved,all),[])
})

// Every place D2 can put a shape's label: label.near value to labelPosition.
const sides=['top','bottom'],ends=['left','center','right'],flanks=['left','right'],levels=['top','center','bottom']
const nears=[...sides.flatMap(a=>ends.map(b=>`${a}-${b}`)),...ends.map(b=>`center-${b}`),
  ...['outside','border'].flatMap(k=>[...sides.flatMap(a=>ends.map(b=>`${k}-${a}-${b}`)),...flanks.flatMap(a=>levels.map(b=>`${k}-${a}-${b}`))])]
const positionOf=near=>{
  const [a,b,c]=near.toUpperCase().replaceAll('CENTER-','MIDDLE-').replace(/^(TOP|BOTTOM|MIDDLE)-/,'INSIDE-$1-').split('-')
  return [a,b,flanks.includes(b.toLowerCase())&&c==='CENTER'?'MIDDLE':c].join('_')
}

test('a title is kept clear wherever the layout engine puts it',()=>{
  const title={label:'Title here',labelWidth:80,labelHeight:31,fontSize:24,type:'rectangle'}
  const group=at=>({...title,id:'g',pos:{x:300,y:100},width:300,height:300,labelPosition:at})
  // 5 units inside the named corner, flush outside it, or astride the border.
  const expected={INSIDE_TOP_CENTER:[410,105],INSIDE_TOP_RIGHT:[515,105],INSIDE_TOP_LEFT:[305,105],INSIDE_BOTTOM_CENTER:[410,364],
    INSIDE_MIDDLE_RIGHT:[515,234.5],OUTSIDE_TOP_CENTER:[410,64],OUTSIDE_TOP_LEFT:[295,64],OUTSIDE_TOP_RIGHT:[515,64],
    OUTSIDE_BOTTOM_LEFT:[305,405],OUTSIDE_LEFT_TOP:[215,105],OUTSIDE_RIGHT_BOTTOM:[605,364],OUTSIDE_RIGHT_MIDDLE:[605,234.5],
    BORDER_TOP_RIGHT:[515,84.5],BORDER_BOTTOM_CENTER:[410,384.5],BORDER_LEFT_MIDDLE:[260,234.5],BORDER_RIGHT_TOP:[560,105]}
  // The check adds up the letters of this title to 94.944 units, more than
  // the 80 measured, so the box widens about the same centre.
  const wide=94.944,shift=(wide-80)/2
  for(const [at,[x,y]] of Object.entries(expected))assert.deepEqual(labelBox(group(at)),{id:'g',x:x-shift,y,width:wide,height:31},at)
  // A measured width that is the wider of the two is kept as it is.
  assert.deepEqual(labelBox({...group('INSIDE_TOP_CENTER'),labelWidth:120}),{id:'g',x:390,y:105,width:120,height:31})
  assert.equal(new Set(nears.map(positionOf)).size,33)
  const leaf=(id,x,y,extra)=>({id,pos:{x,y},width:80,height:60,type:'rectangle',label:id,labelWidth:20,labelHeight:21,labelPosition:'INSIDE_MIDDLE_CENTER',...extra})
  for(const at of nears.map(positionOf)){
    // Lines reach the box inside the group from all four sides, and a leaf
    // beside it carries the same label position.
    const diagram={shapes:[group(at),leaf('g.in',410,220),leaf('west',0,220),leaf('east',820,220),leaf('north',410,-200),leaf('south',410,640),
      leaf('tagged',0,-200,{label:'Tagged leaf',labelWidth:76,labelPosition:at})],
    connections:['west','east','north','south','tagged'].map(id=>({id:`(${id} -> g.in)[0]`,src:id,dst:'g.in',label:'Call',labelWidth:28,labelHeight:21}))}
    const input=routingInput(diagram),{routes,unrouted}=routeConnectors(input)
    // A group's title is always a wall; a leaf's is one unless it sits inside the box.
    assert.deepEqual(input.walls.map(w=>w.id),at.startsWith('INSIDE')?['g']:['g','tagged'],at)
    assert.deepEqual(unrouted,[],at)
    sound(input,routes)
    assert.deepEqual(conflicts(input,routes),[],at)
    for(const [id,route] of routes)for(const [p,q] of parts(route.points))for(const wall of input.walls)
      assert.ok(Math.max(p.x,q.x)<wall.x-4||Math.min(p.x,q.x)>wall.x+wall.width+4||Math.max(p.y,q.y)<wall.y-4||Math.min(p.y,q.y)>wall.y+wall.height+4,
        `${id} runs through the title of ${wall.id} at ${at}`)
  }
})

test('the title place the router assumes is where D2 draws it, for every label position',async()=>{
  const text='# @layout elk\n'+nears.map((near,i)=>`g${i}: Group title ${i} { label.near: ${near}; a: A; b: B }\n`+
    `l${i}: Leaf ${i} { label.near: ${near}; width: 120; height: 80 }\n`).join('')+
    'picture: Picture { shape: image; icon: https://icons.terrastruct.com/essentials/004-picture.svg }\nsomeone: Someone { shape: person }\n'+
    'boxed: With icon { icon: https://icons.terrastruct.com/essentials/004-picture.svg; x: X }\n'
  const d2=new D2()
  try{
    const {diagram,renderOptions}=await d2.compile(text,{layout:'elk',pad:32})
    const svg=await d2.render(diagram,renderOptions)
    const shapes=diagram.shapes.filter(s=>!/\.[abx]$/.test(s.id))
    assert.deepEqual([...new Set(shapes.filter(s=>/^[gl]\d/.test(s.id)).map(s=>s.labelPosition))].sort(),[...new Set(nears.map(positionOf))].sort())
    for(const s of shapes){
      // D2 writes a title at its centre x, with the baseline one font size below its top.
      const [,x,y,size]=new RegExp(`<text x="([^"]+)" y="([^"]+)"[^>]*font-size:(\\d+)px[^>]*>${s.label}<`).exec(svg)
      const at=labelBox(s)
      assert.ok(Math.abs(at.x+at.width/2-x)<=1&&Math.abs(at.y+ +size-y)<=1,`${s.id} ${s.labelPosition}: expected ${at.x+at.width/2},${at.y+ +size}, drawn ${x},${y}`)
    }
  }finally{await d2.dispose()}
})

test('a title in the fixed-width font is kept clear as wide as the check measures it',()=>{
  const title={id:'t',label:'illicit little lilies',pos:{x:100,y:100},width:60,height:60,labelHeight:21,labelPosition:'OUTSIDE_BOTTOM_CENTER',fontSize:16,bold:true}
  // D2 sizes this title 200 wide in its fixed-width font and 110 in the usual one; 21 characters at 9.6 are 201.6.
  const usual=labelBox({...title,labelWidth:110}),fixed=labelBox({...title,labelWidth:200,fontFamily:'mono'})
  assert.deepEqual([usual.x,usual.width],[75,110])
  assert.ok(Math.abs(fixed.width-201.6)<1e-9&&Math.abs(fixed.x+fixed.width/2-130)<1e-9,`${fixed.x} ${fixed.width}`)
})

test('a line that runs beside a group border keeps a visible gap when there is room',()=>{
  // The straight line between the two boxes would run 10 units off the border for 200.
  const group={id:'g',x:150,y:120,width:300,height:200,group:true,parent:null,round:false}
  const input={boxes:[group,box('g.in',260,190,80,60,{parent:'g'}),box('a',100,0),box('b',100,380)],edges:[{id:'e',src:'a',dst:'b'}]}
  const beside=(routes,gap)=>[...routes.values()].flatMap(r=>parts(r.points)).filter(([p,q])=>p.x===q.x&&Math.abs(p.x-group.x)<gap&&
    Math.min(Math.max(p.y,q.y),group.y+group.height)-Math.max(Math.min(p.y,q.y),group.y)>0)
  const {routes,unrouted}=routeConnectors(input)
  assert.deepEqual(unrouted,[])
  sound(input,routes)
  assert.deepEqual(beside(routes,16),[])
  assert.equal(routes.get('e').points.length,2)
  // Without the border cost the centre track wins, 10 units from the border.
  assert.equal(beside(routeConnectors(input,{hug:0,along:0}).routes,16).length,1)
  // With boxes on both sides there is no room: the line is still drawn, off the border itself.
  const tight={...input,boxes:[...input.boxes,box('wall',-20,100,150,240)]}
  const squeezed=routeConnectors(tight)
  assert.deepEqual(squeezed.unrouted,[])
  sound(tight,squeezed.routes)
  assert.deepEqual(beside(squeezed.routes,6),[])
})

test('the routing choice is read from the source and defaults by format',()=>{
  assert.deepEqual([routingOf('a -> b'),routingOf('a -> b',true),routingOf('# @routing clear\na -> b'),routingOf('a\n# @routing engine\n',true),routingOf('#@routing clear')],
    ['engine','clear','clear','engine','engine'])
  assert.equal(setRouting('# @layout elk\na -> b','clear'),'# @routing clear\n# @layout elk\na -> b')
  assert.equal(setRouting('# @routing clear\n# @layout elk\na -> b','engine'),'# @layout elk\na -> b')
  assert.equal(setRouting('# azweave: 0.2\na -> b','engine',true),'# @routing engine\n# azweave: 0.2\na -> b')
  assert.equal(setRouting('# @routing engine\n# azweave: 0.2\na -> b','clear',true),'# azweave: 0.2\na -> b')
})

// The shared large-diagram fixture from scripts/browser-drag.mjs.
// A deterministic ceiling for both layouts. browser-drag measures elapsed time.
const SHARED_STEPS=400000
const id=i=>`region${i%3}.tier.apps.node${i}`
const shared=[fixtures.nested,`# @ports ${JSON.stringify({[`(${id(0)} -> ${id(1)})[0]`]:['right','left']})}`,
  `# @canvas ${JSON.stringify({locks:[id(0)]})}`,`# @azweave ${JSON.stringify({version:1,positions:{[id(0)]:[80,140]}})}`].join('\n')
const tally=issues=>{
  const count={}
  for(const {kind} of issues)count[kind]=(count[kind]||0)+1
  return count
}
const measured=result=>{
  const geometry=drawingGeometry(result)
  return {geometry,issues:collisions(geometry.paths,geometry.labels,geometry.nodes)}
}
for(const [name,body] of Object.entries({...fixtures,'shared Nested.d2':shared}))for(const layout of ['elk','dagre'])
  test(`${name} on ${layout} boxes: every connector routed, no conflict left, nothing else changed`,async()=>{
    const text=`# @layout ${layout}\n${body}`
    const engine=await runD2({text}),routed=await runD2({text:'# @routing clear\n'+text})
    const before=measured(engine),{geometry,issues}=measured(routed)
    console.log(`${name} ${layout}: ${JSON.stringify(tally(before.issues))} -> ${JSON.stringify(tally(issues))}`)
    assert.deepEqual(issues.filter(isConflict),[])
    assert.deepEqual(routed.routing.unrouted,[])
    assert.deepEqual([routed.routing.left,routed.routing.spent,routed.routing.hurried,routed.routing.close,routed.routing.relaxed,routed.routing.missed],[[],false,[],[],[],[]])
    apart(routed.routing.boxes,routed.routing.edges,e=>e.route)
    if(name.startsWith('shared'))assert.ok(routed.routing.work<SHARED_STEPS,`${routed.routing.work} steps`)
    assert.deepEqual(geometry.skipped,[])
    assert.equal(routed.routing.edges.filter(e=>e.route).length,engine.edges.length)
    // Boxes, endpoints, arrowheads and caption text are the layout engine's.
    assert.deepEqual(routed.shapes,engine.shapes)
    assert.deepEqual(routed.edges,engine.edges)
    const byId=new Map(geometry.nodes.map(n=>[n.id,n])),shapes=new Map(routed.shapes.map(s=>[s.id,{x:s.pos.x,y:s.pos.y,width:s.width,height:s.height}]))
    for(const path of geometry.paths){
      // D2 trims a drawn line by up to 4 units for its arrowhead.
      const gap=(p,b)=>Math.max(b.x-p.x,p.x-b.x-b.width,b.y-p.y,p.y-b.y-b.height)
      for(const [p,end] of [[path.parts[0][0],path.src],[path.parts.at(-1)[1],path.dst]]){
        const from=gap(p,byId.get(end)||shapes.get(end))
        assert.ok(from>=-.01&&from<=4,`${path.id} ends ${from} from ${end}`)
      }
      const label=geometry.labels.find(l=>l.id===path.id&&l.caption)
      if(!engine.edges.find(e=>e.id===path.id).label)continue
      const x=label.x+label.width/2,y=label.y+label.height/2
      assert.ok(path.parts.some(([p,q])=>x>=Math.min(p.x,q.x)-1&&x<=Math.max(p.x,q.x)+1&&y>=Math.min(p.y,q.y)-1&&y<=Math.max(p.y,q.y)+1),`${path.id} caption is off its line`)
    }
    for(const text of new Set(engine.edges.map(e=>e.label)))
      assert.equal(routed.svg.split(`>${text}</text>`).length,engine.svg.split(`>${text}</text>`).length)
    if(name.startsWith('shared')){
      const fixed=routed.routing.edges.find(e=>e.id===`(${id(0)} -> ${id(1)})[0]`).route
      const a=shapes.get(id(0)),b=shapes.get(id(1))
      assert.deepEqual([a.x,a.y],[80,140])
      assert.deepEqual([side(a,fixed[0]),side(b,fixed.at(-1))],['right','left'])
    }
    assert.equal((await runD2({text:'# @routing clear\n'+text})).svg,routed.svg)
  })

const through=`# @layout dagre
direction: right
app: App { web: Web; api: API; worker: Worker; data: Data { db: SQL; queue: Queue } }
ops: Ops { vault: Key Vault; monitor: Monitor }
app.web -> app.api: REST
app.api -> app.data.db: Query
app.api -> app.data.queue: Publish
app.data.queue -> app.worker: Consume
app.worker -> app.data.db: Write
app.api -> ops.vault: Secrets
app.web -> ops.monitor: Telemetry
app.worker -> ops.monitor: Logs
`
test('a line Dagre draws through a box is routed round it',async()=>{
  const before=layoutIssues(await runD2({text:through}),through)
  assert.ok(before.issues.some(i=>i.kind==='edge-through-node'))
  assert.match(before.notes.join(' '),/# @routing clear/)
  const text='# @routing clear\n'+through,after=layoutIssues(await runD2({text}),text)
  assert.deepEqual(after.issues,[])
  assert.deepEqual([after.routing,after.unrouted],['clear',[]])
})

// TALA puts container titles in corners and at the bottom, not only top-centre.
const corners=`# @layout tala
# @routing clear
direction: right
users: Customers
hub: "Hub virtual network" { firewall: Azure Firewall; dns: Private DNS resolver }
orders: "Orders spoke" {
  web: "Web front end"; api: "API service"
  data: "Data subnet" { db: "SQL database"; queue: "Service Bus" }
}
billing: "Billing spoke" { api: "API service"; db: "SQL database" }
users -> hub.firewall: HTTPS
hub.firewall -> orders.web: Forward
orders.web -> orders.api: REST
orders.api -> orders.data.db: Query
orders.api -> orders.data.queue: Publish
orders.api -> hub.dns: Resolve
hub.firewall -> billing.api: Forward
billing.api -> billing.db: Query
billing.api -> hub.dns: Resolve
orders.data.queue -> billing.api: Order placed
`
test('under TALA no line runs through a container title, wherever TALA put it',async()=>{
  const routed=await runD2({text:corners})
  assert.equal(routed.layout,'tala')
  const groups=routed.shapes.filter(s=>s.group),geometry=drawingGeometry(routed)
  assert.equal(groups.length,4)
  // The walls the router kept clear are the titles as drawn.
  const offCentre=[]
  for(const group of groups){
    const wall=routed.routing.walls.find(w=>w.id===group.id),drawn=geometry.labels.find(l=>l.id===group.id)
    assert.ok(Math.abs(wall.x+wall.width/2-drawn.x-drawn.width/2)<=1,`${group.id} title is drawn at ${drawn.x}, assumed at ${wall.x}`)
    assert.ok(drawn.y>=wall.y-1&&drawn.y+drawn.height<=wall.y+wall.height+1,`${group.id} title is drawn at y ${drawn.y}, assumed at ${wall.y}`)
    if(Math.abs(wall.x+wall.width/2-group.pos.x-group.width/2)>1||wall.y>group.pos.y+group.height/2)offCentre.push(group.id)
  }
  // Otherwise this diagram no longer exercises anything but a top-centre title.
  assert.ok(offCentre.length,'TALA placed every title top-centre')
  const check=layoutIssues(routed,corners)
  assert.deepEqual(check.issues,[])
  assert.deepEqual([check.routing,check.unrouted],['clear',[]])
  assert.deepEqual(geometry.skipped,[])
})

test('a connector with no free path keeps the route it had, stays visible and is named by the check',async()=>{
  // b sits exactly on c, so no side of b can be reached.
  const text='# @layout elk\na -> b: sealed\na -> d: open\nc\n# @azweave {"version":1,"positions":{"a":[0,0],"b":[300,0],"c":[300,0],"d":[0,200]}}\n'
  const engine=await runD2({text}),routed=await runD2({text:'# @routing clear\n'+text})
  assert.deepEqual(routed.routing.unrouted,['(a -> b)[0]'])
  const d=(result,id)=>drawingGeometry(result).paths.find(p=>p.id===id).parts
  assert.deepEqual(d(routed,'(a -> b)[0]'),d(engine,'(a -> b)[0]'))
  assert.ok(routed.svg.includes('>sealed</text>'))
  const check=layoutIssues(routed,text)
  assert.deepEqual(check.unrouted,['(a -> b)[0]'])
  assert.match(check.notes.join(' '),/No clear path for "\(a -> b\)\[0\]"/)
})

const azweave=`# azweave: 0.2
# @layout elk
cloud: { boundary: subscription; web: Web {service: azure.app-service}; db: Orders {service: azure.sql-database}; web -> db: Query }
user -> cloud.web: HTTPS
`
test('a .d2 file without the line, and any file with "# @routing engine", render exactly as D2 draws them',async()=>{
  const d2=new D2()
  try{
    for(const layout of ['elk','dagre']){
      const text=`# @layout ${layout}\n${fixtures.dataPlatform}`
      const {diagram,renderOptions}=await d2.compile(text,{layout,pad:32})
      const untouched=await d2.render(diagram,renderOptions)
      const plain=await runD2({text})
      assert.equal(plain.svg,untouched)
      assert.equal(plain.routing,undefined)
      assert.equal((await runD2({text:'# @routing engine\n'+text})).svg,untouched)
      assert.notEqual((await runD2({text:'# @routing clear\n'+text})).svg,untouched)
    }
  }finally{await d2.dispose()}
  // Manual positions and fixed ports still use the per-connector route.
  const manual=`# @layout elk\n${shared}`
  const legacy=await runD2({text:manual})
  assert.equal(legacy.routing,undefined)
  assert.equal((await runD2({text:'# @routing engine\n'+manual})).svg,legacy.svg)
  const off=await runD2({text:azweave.replace('# @layout elk','# @layout elk\n# @routing engine'),sourceFormat:'azweave',includeD2:true})
  assert.equal(off.routing,undefined)
  assert.equal(off.svg,(await runD2({text:'# @layout elk\n'+off.compiledD2})).svg)
})

test('an .azweave file is routed by default; preview, render and source agree',async()=>{
  const before=azweave
  const routed=await runD2({text:azweave,sourceFormat:'azweave'})
  assert.equal(routed.routing.engine,'clear')
  assert.equal(azweave,before)
  assert.deepEqual(layoutIssues(routed,azweave).issues,[])
  const off=await runD2({text:azweave.replace('# @layout elk','# @layout elk\n# @routing engine'),sourceFormat:'azweave'})
  assert.notEqual(routed.svg,off.svg)
  assert.deepEqual(routed.model,off.model)
  // The editor preview and MCP render_diagram both come from this one call.
  assert.equal((await preview({text:azweave,sourceFormat:'azweave'})).svg,routed.svg)
  // A check-only compile does no routing work.
  assert.equal((await runD2({text:azweave,sourceFormat:'azweave',check:true})).routing,undefined)
  assert.match(readFileSync(new URL('../CHANGELOG.md',import.meta.url),'utf8'),/\.azweave[^\n]*# @routing engine/)
  assert.match(readFileSync(new URL('../docs/AGENT_GUIDE.md',import.meta.url),'utf8'),/crossingTotal/)
})

test('layers, scenarios and steps are routed board by board',async()=>{
  const text=`# @layout dagre
direction: right
a: Alpha; b: Beta; c: Gamma
a -> b: one
a -> c: two
scenarios: { later: { d: Delta; b -> d: three; a -> d: four } }
steps: { first: { c -> b: back } }
layers: { detail: { x -> y: inner; y -> z; x -> z: skip } }
`
  const engine=await runD2({text}),routed=await runD2({text:'# @routing clear\n'+text})
  assert.deepEqual(routed.boards.map(b=>b.key),engine.boards.map(b=>b.key))
  assert.equal(routed.boards.length,3)
  const lines=svg=>[...svg.matchAll(/<path d="([^"]+)"[^>]*class="connection/g)].map(m=>m[1])
  for(const [i,board] of [routed,...routed.boards].entries()){
    const paths=lines(board.svg),original=lines([engine,...engine.boards][i].svg)
    assert.equal(paths.length,original.length)
    // Dagre draws curves; a routed board has straight spans and small rounded corners only.
    assert.ok(original.some(d=>/C/.test(d)))
    assert.ok(paths.every(d=>!/C/.test(d)),`${board.key||'base'} keeps a Dagre curve`)
  }
  assert.match(layoutIssues(routed,text).notes.join(' '),/Only the base board is checked/)
  // A sequence diagram, as a board or a shape, stays D2's to draw.
  const sequence='# @routing clear\nshape: sequence_diagram\na -> b: hi\n'
  assert.equal((await runD2({text:sequence})).svg,(await runD2({text:sequence.replace('# @routing clear\n','')})).svg)
  const mixed='# @layout elk\nq -> s\ns: { shape: sequence_diagram; x -> y: msg }\n'
  assert.deepEqual((await runD2({text:'# @routing clear\n'+mixed})).routing.unrouted,[])
})

// A synthetic board: n boxes in rows, three connectors for every two boxes.
function board(n){
  const cols=Math.ceil(Math.sqrt(n*1.6)),boxes=[],edges=[]
  let seed=7
  const random=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648
  for(let i=0;i<n;i++)boxes.push(box('n'+i,(i%cols)*170+Math.floor(random()*30),Math.floor(i/cols)*130+Math.floor(random()*20)))
  for(let i=0;i<n*1.5;i++){
    const a=Math.floor(random()*n),b=Math.floor(random()*n)
    if(a!==b)edges.push({id:'e'+i,src:'n'+a,dst:'n'+b})
  }
  return {boxes,edges}
}
test('a board too large to route in full stops at its budget of search steps and names what it left',()=>{
  const input=board(300),started=performance.now()
  const full=routeConnectors(input)
  // The bound is the step count, which is the same everywhere. Three million
  // steps take 1 to 2 seconds on the developer machine; the time is only
  // checked loosely, for a search that no longer stops.
  assert.ok(full.spent&&full.work<=3000000,`${full.work} steps`)
  assert.ok(performance.now()-started<60000)
  assert.ok(full.unrouted.length>0&&full.routes.size>0)
  // Every line left is left for the budget, and lines drawn after it fell behind were hurried.
  assert.deepEqual([...new Set([...full.reasons.values()].map(r=>r.reason))],['budget'])
  assert.ok([...full.routes.values()].some(r=>r.hurried)&&[...full.routes.values()].some(r=>!r.hurried))
  assert.equal(full.routes.size+full.unrouted.length,input.edges.length)
  sound(input,full.routes)
  apart(input.boxes,input.edges,e=>full.routes.get(e.id)?.points)
  const text=r=>JSON.stringify([r.unrouted,[...r.routes].map(([id,route])=>[id,route.points])])
  const small=routeConnectors(input,{budget:200000})
  assert.ok(small.spent&&small.work<=200000&&small.unrouted.length>full.unrouted.length)
  assert.equal(text(routeConnectors(structuredClone(input),{budget:200000})),text(small))
  // A drag routes a few lines on every pointer move, with a smaller budget.
  const kept=input.edges.map(e=>({...e,route:full.routes.get(e.id)?.points}))
  const drag=routeConnectors({...input,edges:kept},{only:new Set(full.unrouted.slice(0,40)),budget:250000,passes:1})
  assert.ok(drag.spent&&drag.work<=250000,`${drag.work} steps`)
  // Every line of the moved box comes back and ends on its two boxes, whether
  // the router found it a path or, with nothing to spend, it took the plain route.
  const routing={boxes:input.boxes,walls:[],edges:kept},lines=b=>kept.filter(e=>e.route&&(e.src===b.id||e.dst===b.id))
  const moving=input.boxes.reduce((most,b)=>lines(b).length>lines(most).length?b:most),mover=moving.id,only=new Set(lines(moving).map(e=>e.id))
  assert.ok(only.size>1)
  const at=id=>id===mover?{...moving,x:moving.x+7,y:moving.y+5}:input.boxes.find(b=>b.id===id)
  for(const [options,most] of [[{},only.size-1],[{budget:1},only.size]]){
    const follow=rerouted(routing,new Set([mover]),7,5,new Map(),only,options),plain=[...follow.values()].filter(r=>r.plain).length
    assert.equal(follow.size,only.size)
    assert.ok(options.budget?plain===most:plain<=most,`${plain} of ${only.size} by the plain route`)
    for(const edge of kept)if(only.has(edge.id)){
      const {points}=follow.get(edge.id)
      assert.ok(side(at(edge.src),points[0])&&side(at(edge.dst),points.at(-1)),`${edge.id} is detached`)
    }
  }
  // A board with more tracks than the router will hold is left to the layout engine whole.
  const none=routeConnectors(input,{cells:1000})
  assert.deepEqual([none.routes.size,none.unrouted.length,none.spent],[0,input.edges.length,true])
})

test('line ends on one box never stack: a side gets a place for each, and a box with too few is reported',()=>{
  const fan=(extra,count)=>{
    const boxes=[box('hub',300,300,80,60,extra)],edges=[]
    for(let i=0;i<count;i++){
      boxes.push(box('t'+i,i*120-100,0))
      edges.push({id:'e'+i,src:'hub',dst:'t'+i})
    }
    return {boxes,edges}
  }
  const square=fan({},8),{routes,unrouted}=routeConnectors(square)
  assert.deepEqual(unrouted,[])
  sound(square,routes)
  apart(square.boxes,square.edges,e=>routes.get(e.id)?.points)
  assert.deepEqual(conflicts(square,routes),[])
  // An oval takes lines along its outline, and each ends on the outline itself.
  const oval=fan({round:true,outline:'ellipse'},6),curved=routeConnectors(oval)
  assert.deepEqual(curved.unrouted,[])
  apart(oval.boxes,oval.edges,e=>curved.routes.get(e.id)?.points)
  for(const {points:[p]} of curved.routes.values())
    assert.ok(Math.abs(((p.x-340)/40)**2+((p.y-330)/30)**2-1)<.02,`${p.x},${p.y} is off the oval`)
  // A shape that takes lines at mid-side only has four places: two of six lines are left to the engine.
  const round=fan({round:true},6),few=routeConnectors(round)
  assert.equal(few.unrouted.length,2)
  apart(round.boxes,round.edges,e=>few.routes.get(e.id)?.points)
  // Two lines told to use one mid-side place cannot both have it.
  const told={boxes:[box('a',0,0,80,60,{round:true}),box('b',300,-100),box('c',300,100)],edges:[{id:'1',src:'a',dst:'b'},{id:'2',src:'a',dst:'c'}],
    ports:new Map([['1',['right','auto']],['2',['right','auto']]])}
  assert.deepEqual(routeConnectors(told).unrouted,['2'])
})

test('lines D2 draws on one shaft are still measured',async()=>{
  const d2=new D2()
  try{
    const {diagram,renderOptions}=await d2.compile('hub -> a\nhub -> b\nhub -> c\n',{layout:'elk',pad:32})
    const hub=diagram.shapes.find(s=>s.id==='hub'),x=hub.pos.x+hub.width/2,y=hub.pos.y+hub.height
    for(const edge of diagram.connections){
      const to=diagram.shapes.find(s=>s.id===edge.dst),tx=to.pos.x+to.width/2
      edge.route=[{x,y},{x,y:y+30},{x:tx,y:y+30},{x:tx,y:to.pos.y}]
    }
    const svg=await d2.render(diagram,renderOptions)
    assert.match(svg,/class="shared-shaft/)
    const geometry=drawingGeometry({svg,shapes:diagram.shapes,edges:diagram.connections})
    assert.deepEqual(geometry.skipped,[])
    assert.deepEqual(geometry.paths.map(p=>[p.id,p.masked]),diagram.connections.map(e=>[e.id,true]))
  }finally{await d2.dispose()}
})

test('a connector to a table or class is left to D2, which alone knows the row it ends on',async()=>{
  const text='# @layout elk\ndirection: right\nusers: { shape: sql_table; id: int; name: string; tenant: int }\n'+
    'orders: { shape: sql_table; id: int; total: int; user_id: int }\nkind: { shape: class; +name: string }\n'+
    'orders.user_id -> users.id\nx -> users.tenant\nx -> kind\nx -> y: plain\n'
  const engine=await runD2({text}),routed=await runD2({text:'# @routing clear\n'+text})
  const left=['(orders -> users)[0]','(x -> users)[0]','(x -> kind)[0]']
  assert.deepEqual([routed.routing.left,routed.routing.unrouted],[left,[]])
  const drawn=result=>new Map(drawingGeometry(result).paths.map(p=>[p.id,p.parts]))
  for(const id of left)assert.deepEqual(drawn(routed).get(id),drawn(engine).get(id),id)
  const fixed=await runD2({text:'# @routing clear\n# @ports '+JSON.stringify(Object.fromEntries(left.map(id=>[id,['right','left']])))+'\n'+text})
  for(const id of left)assert.deepEqual(drawn(fixed).get(id),drawn(engine).get(id),id)
  const users=engine.shapes.find(s=>s.id==='users')
  const pinned=await runD2({text:`# @routing clear\n# @azweave {"positions":{"users":[${users.pos.x+30},${users.pos.y+50}]}}\n`+text})
  for(const id of left.slice(0,2)){
    const before=drawn(engine).get(id).at(-1)[1],after=drawn(pinned).get(id).at(-1)[1]
    assert.ok(Math.abs(after.y-before.y-50)<4,id)
  }
  // Moving both tables together carries all bends and curve controls with them.
  const dagre=text.replace('@layout elk','@layout dagre')
  const before=await runD2({text:'# @routing clear\n'+dagre})
  const positions=Object.fromEntries(before.shapes.map(s=>[s.id,[s.pos.x,s.pos.y+500]]))
  const shifted=await runD2({text:`# @routing clear\n# @azweave ${JSON.stringify({positions})}\n`+dagre})
  const original=drawn(before).get(left[0]),translated=drawn(shifted).get(left[0])
  assert.ok(original.length>1)
  assert.equal(original.length,translated.length)
  for(const [i,[p,q]] of original.entries())for(const [j,point] of [p,q].entries()){
    assert.ok(Math.abs(translated[i][j].y-point.y-500)<.01)
  }
  assert.equal(routed.routing.edges.find(e=>e.id==='(x -> y)[0]').route.length>1,true)
  const check=layoutIssues(routed,text)
  assert.deepEqual(check.unrouted,[])
  assert.match(check.notes.join(' '),/left to the layout engine: "\(orders -> users\)\[0\]"/)
})

test('a line keeps 6 units from a box it does not join whenever a path allows it',()=>{
  // The straight line would pass 3 units above the box in between.
  const input={boxes:[box('s',0,0),box('t',300,0),box('o',150,33)],edges:[{id:'e',src:'s',dst:'t'}]}
  const {routes}=routeConnectors(input),{points,tier}=routes.get('e')
  assert.equal(tier,0)
  assert.ok(Math.min(...parts(points).map(([p,q])=>away(p,q,input.boxes[2])))>=6)
  sound(input,routes)
  assert.throws(()=>sound(input,new Map([['e',{points:[{x:80,y:30},{x:300,y:30}],tier:0}]])),/runs 3 from o/)
  // With boxes on every side the only way is a close one, and the route says so.
  const shut={boxes:[box('s',0,0),box('t',300,0),box('n',150,-70,80,94),box('o',150,34,80,76)],edges:[{id:'e',src:'s',dst:'t'}],ports:new Map([['e',['right','left']]])}
  const close=routeConnectors({...shut,boxes:[...shut.boxes,box('up',-40,-200,460,130),box('down',-40,110,460,130),box('west',-40,-70,30,180),box('east',390,-70,30,180)]})
  assert.deepEqual(close.unrouted,[])
  assert.ok(close.routes.get('e').tier>0)
})

test('each self-loop of a box has its own corner, ends and reach',()=>{
  for(const input of [{boxes:[box('a',0,0,120,80),box('n',125,-70,80,60)],edges:['1','2'].map(id=>({id,src:'a',dst:'a'}))},
    {boxes:[box('a',0,0,120,80)],edges:['1','2','3','4','5'].map(id=>({id,src:'a',dst:'a',caption:id<'3'?{width:30,height:21}:null}))}]){
    const {routes,unrouted}=routeConnectors(input)
    assert.deepEqual(unrouted,[])
    sound(input,routes)
    apart(input.boxes,input.edges,e=>routes.get(e.id).points)
    assert.equal(new Set([...routes.values()].map(r=>JSON.stringify(r.points[2]))).size,input.edges.length)
    assert.deepEqual(collisions(input.edges.map(e=>({id:e.id,src:e.src,dst:e.dst,masked:true,parts:parts(routes.get(e.id).points)})),[],input.boxes),[])
  }
})

test('a line too short for its caption is made longer',()=>{
  const input={boxes:[box('a',0,0),box('b',100,0)],edges:[{id:'e',src:'a',dst:'b',caption:{width:70,height:21}}]}
  const {routes}=routeConnectors(input),{points,caption}=routes.get('e')
  assert.ok(!caption.missed)
  assert.ok(parts(points).some(([p,q])=>p.y===q.y&&Math.abs(p.x-q.x)>=82&&caption.x>=Math.min(p.x,q.x)&&caption.x+70<=Math.max(p.x,q.x)))
  sound(input,routes)
  assert.deepEqual(conflicts(input,routes),[])
})

test('during a drag the title of a moved box moves with it',()=>{
  // The title of c is drawn above it. Where it was is free once c has moved.
  const boxes=[box('a',0,55),box('c',300,100)],walls=[{id:'c',x:320,y:74,width:40,height:21}]
  const edges=[{id:'e',src:'a',dst:'c'}],only=new Set(['e'])
  const routing={boxes,walls,edges:[{...edges[0],route:routeConnectors({boxes,walls,edges}).routes.get('e').points}]}
  const moved=rerouted(routing,new Set(['c']),300,-45,new Map(),only).get('e').points
  assert.deepEqual(moved,[{x:80,y:85},{x:600,y:85}])
  // Dropped where a line to its top must pass the title, the line goes beside it.
  const top=rerouted(routing,new Set(['c']),0,100,new Map([['e',['auto','top']]]),only).get('e').points
  const title={x:320,y:174,width:40,height:21}
  assert.equal(side({...boxes[1],y:200},top.at(-1)),'top')
  for(const [p,q] of parts(top))assert.ok(Math.max(p.x,q.x)<title.x-4||Math.min(p.x,q.x)>title.x+title.width+4||Math.max(p.y,q.y)<title.y-4||Math.min(p.y,q.y)>title.y+title.height+4)
})

test('advice to add the routing line is only given to a source that has not chosen',async()=>{
  for(const [line,advised] of [['',true],['# @routing engine\n',false]]){
    const text=line+through,check=layoutIssues(await runD2({text}),text)
    assert.ok(check.issues.length)
    assert.equal(/# @routing clear/.test(JSON.stringify([check.notes,check.issues.map(i=>i.fix)])),advised,line)
  }
  // The fix for a crossing on a bend names the line only while the source has none.
  const drawing={svg:'<svg viewBox="0 0 400 400"><g class="YQ=="><path d="M 0 100 L 200 100" class="connection"/></g>'+
    '<g class="Yg=="><path d="M 100 0 L 100 102 L 300 102" class="connection"/></g></svg>',shapes:[],edges:[{id:'a',src:'p',dst:'q'},{id:'b',src:'r',dst:'s'}]}
  const bend=text=>layoutIssues(drawing,text).issues.find(i=>i.kind==='crossing-on-bend')
  assert.deepEqual([bend('p -> q').action,bend('# @routing engine\np -> q').action],['routing','direction'])
})

test('each board reports its own connectors, and a fixed side follows a connector only where the board inherits it',async()=>{
  const body=`direction: right
a: Alpha; b: Beta
a -> b
scenarios: { later: { c: Gamma; b -> c } }
layers: {
  detail: { a: One; b: Two; a -> b; hub: { shape: cloud }; hub -> t1; hub -> t2; hub -> t3; hub -> t4; hub -> t5; hub -> t6 }
  talk: { shape: sequence_diagram; p -> q: hi }
}
`
  const ports='# @ports {"(a -> b)[0]":["bottom","top"]}\n',head='# @layout elk\n# @routing clear\n'
  const engine=await runD2({text:'# @layout elk\n'+body}),plain=await runD2({text:head+body}),fixed=await runD2({text:head+ports+body})
  const named=(result,name)=>result.boards.find(b=>b.title===name)
  assert.notEqual(fixed.svg,plain.svg)
  // The scenario inherits a -> b and its fixed sides; the layer's a -> b is another connector.
  assert.notEqual(named(fixed,'later').svg,named(plain,'later').svg)
  assert.equal(named(fixed,'detail').svg,named(plain,'detail').svg)
  // A cloud takes lines at mid-side only: four places for six lines.
  assert.deepEqual([plain.routing.unrouted,named(plain,'later').unrouted,named(plain,'detail').unrouted.length],[[],[],2])
  assert.match(layoutIssues(plain,head+body).notes.join(' '),/On board "detail": "hub" has limited attachment points. None were available for "\(hub -> t\d\)\[0\]", "\(hub -> t\d\)\[0\]"/)
  assert.deepEqual(Object.values(named(plain,'detail').reasons),[{reason:'places',box:'hub',shape:true},{reason:'places',box:'hub',shape:true}])
  // A board the router cannot take claims nothing and is drawn as D2 draws it.
  assert.equal(named(plain,'talk').svg,named(engine,'talk').svg)
  assert.ok(!('unrouted' in named(plain,'talk')))
  // Board by board: no conflict among the lines the router drew.
  const d2=new D2()
  try{
    const {diagram}=await d2.compile(body,{layout:'elk',pad:32})
    for(const child of [diagram,diagram.scenarios[0],diagram.layers[0]]){
      const input=routingInput(child),{routes}=routeConnectors(input)
      assert.ok(routes.size)
      sound(input,routes)
      assert.deepEqual(conflicts(input,routes),[],child.name)
      apart(input.boxes,input.edges,e=>routes.get(e.id)?.points)
    }
    assert.equal(routingInput(diagram.layers[1]),null)
  }finally{await d2.dispose()}
})

const pathOf=(result,id)=>drawingGeometry(result).paths.find(p=>p.id===id).parts
test('a file has one budget of search steps for all its boards, the base board first',async()=>{
  let body='direction: right\n'
  for(let g=0;g<3;g++)body+='g'+g+': Group '+g+' { '+[0,1,2,3].map(i=>'n'+i+': Service '+g+i).join('; ')+' }\n'
  const ids=[0,1,2].flatMap(g=>[0,1,2,3].map(i=>'g'+g+'.n'+i))
  for(let i=0;i<16;i++)body+=ids[i*5%12]+' -> '+ids[(i*7+3)%12]+(i%3?'':': Flow '+i)+'\n'
  body+='steps: {\n'+[0,1,2,3,4,5].map(i=>'  s'+i+': { extra'+i+': Extra '+i+'; extra'+i+' -> '+ids[i]+' }').join('\n')+'\n}\n'
  const text='# @layout elk\n# @routing clear\n'+body
  const spent=result=>result.routing.work+result.boards.reduce((sum,b)=>sum+b.work,0)
  const full=await runD2({text})
  assert.equal(full.boards.length,6)
  assert.deepEqual([full.routing.unrouted,...full.boards.map(b=>b.unrouted)],Array(7).fill([]))
  assert.ok(spent(full)<=3000000,spent(full)+' steps')
  // Too little for the file: the base board takes at most half, each step an
  // equal share of the rest, and what is left is said to be left for the budget.
  const routingBudget=Math.round(full.routing.work*.8),tight=await runD2({text,routingBudget})
  assert.ok(spent(tight)<=routingBudget,spent(tight)+' of '+routingBudget)
  assert.ok(tight.routing.work<=routingBudget/2&&tight.boards.every(b=>b.work<=routingBudget/6))
  const left=tight.boards.flatMap(b=>Object.values(b.reasons))
  assert.ok(left.length&&left.every(r=>r.reason==='budget'))
  const notes=layoutIssues(tight,text).notes.join(' ')
  assert.match(notes,/On board "s\d": the routing limit was reached: \d+ connections? kept the original route/)
  assert.doesNotMatch(notes,/no clear path/i)
  assert.equal((await runD2({text,routingBudget})).svg,tight.svg)
  // A caller that shows the base board alone has no other board routed or drawn.
  const alone=await runD2({text,baseOnly:true})
  assert.deepEqual([alone.boards,alone.svg===full.svg],[[],true])
  assert.deepEqual(alone.routing.unrouted,[])
  const limited=await runD2({text,baseOnly:true,routingBudget})
  assert.equal(limited.skippedBoards,6)
  assert.equal(limited.svg,tight.svg)
  assert.deepEqual(limited.routing,tight.routing)
  // A scenario that moves nothing keeps the lines its parent drew, for no further work.
  const still='# @layout elk\n# @routing clear\n'+body.slice(0,body.indexOf('steps: {'))+'scenarios: { hot: { g0.n0.style.stroke-dash: 3 } }\n'
  const kept=await runD2({text:still}),[hot]=kept.boards
  assert.deepEqual([hot.work,hot.reused,hot.unrouted],[0,16,[]])
  const lines=svg=>[...svg.matchAll(/<path d="([^"]+)"[^>]*class="connection/g)].map(m=>m[1])
  assert.deepEqual(lines(hot.svg).sort(),lines(kept.svg).sort())
})

test('distant pins cannot exhaust the search budget by sampling a single caption',()=>{
  const input={boxes:[box('a',0,0),box('b',1e9,0)],edges:[{id:'e',src:'a',dst:'b',caption:{width:100,height:21}}]}
  const full=routeConnectors(input)
  assert.ok(full.work<2000)
  assert.deepEqual(full.unrouted,[])
  assert.ok(!full.routes.get('e').caption.missed)
  const limited=routeConnectors(input,{budget:2})
  assert.ok(limited.spent&&limited.work<=2)
  assert.equal(limited.reasons.get('e').reason,'budget')
})

test('reverse searches stop and account for work even with a tiny allocation',()=>{
  const input={boxes:[box('a',0,0),box('b',500,300)],edges:[{id:'e',src:'a',dst:'b'}]}
  const {work,spent,reasons}=routeConnectors(input,{budget:50})
  assert.deepEqual([work,spent,reasons.get('e').reason],[50,true,'budget'])
})

test('a connector the router leaves keeps the sides its ports line fixes, and Dagre draws it',async()=>{
  const body='p: { shape: parallelogram }\np -> b\nb -> c\n',ports='# @ports {"(p -> b)[0]":["left","auto"]}\n',id='(p -> b)[0]'
  for(const layout of ['elk','dagre']){
    const head='# @layout '+layout+'\n'
    const routed=await runD2({text:head+'# @routing clear\n'+ports+body}),engine=await runD2({text:head+ports+body}),free=await runD2({text:head+body})
    // A parallelogram has no straight left side, so the router leaves this line.
    assert.deepEqual([routed.routing.unrouted,routed.routing.reasons[id]],[[id],{reason:'places',box:'p',shape:true}])
    assert.deepEqual(pathOf(routed,id),pathOf(engine,id))
    assert.notDeepEqual(pathOf(routed,id),pathOf(free,id))
    assert.match(layoutIssues(routed,head).notes.join(' '),/"p" has limited attachment points. None were available for "\(p -> b\)\[0\]"/)
    // With boxes moved by hand it is still drawn, to where the boxes are now.
    const pinned='# @azweave {"version":1,"positions":{"p":[0,0],"b":[260,180],"c":[520,0]}}\n'
    const moved=await runD2({text:head+'# @routing clear\n'+ports+body+pinned})
    assert.deepEqual(moved.routing.unrouted,[id])
    assert.deepEqual(pathOf(moved,id),pathOf(await runD2({text:head+ports+body+pinned}),id))
  }
  // A person takes lines along its straight bottom edge, and on its outline at either side.
  const down=await runD2({text:'# @layout elk\n# @routing clear\nuser: { shape: person; width: 160; height: 66 }\nuser -> a\nuser -> b\nuser -> c\nuser -> d\n'})
  assert.deepEqual(down.routing.unrouted,[])
  const user=down.routing.boxes.find(b=>b.id==='user')
  assert.deepEqual(down.routing.edges.map(({route:[p]})=>p.y===user.y+user.height?'bottom':p.x<user.x+user.width/2?'left':'right'),['left','bottom','bottom','right'])
  const story=await runD2({text:'# @layout dagre\n# @routing clear\n'+ports+body+'steps: { next: { c -> d } }'})
  const step=story.boards[0]
  assert.deepEqual(step.unrouted,[id])
  const first=pathOf({...story,svg:step.svg},id)[0]
  assert.ok(first[0].x>first[1].x&&first[0].y===first[1].y,'the step still leaves the shape on the left')
  const limited=await runD2({text:'# @layout dagre\n# @routing clear\n'+ports+body,routingBudget:0})
  assert.deepEqual([limited.routing.work,limited.routing.spent,limited.routing.reasons[id].reason],[0,true,'budget'])
  const [start,end]=pathOf(limited,id)[0]
  assert.ok(start.x>end.x&&start.y===end.y)
})

test('a person takes lines on its outline at either side, so the title under it does not leave it one place',async()=>{
  const inside=(p,ring)=>ring.reduce((odd,a,i)=>{
    const b=ring[(i+1)%ring.length]
    return (a.y>p.y)!==(b.y>p.y)&&p.x<a.x+(p.y-a.y)*(b.x-a.x)/(b.y-a.y)?!odd:odd
  },false)
  const off=(p,a,b)=>{
    const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)))
    return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)
  }
  for(const direction of ['right','down'])for(const layout of ['elk','dagre'])for(const size of ['',' width: 60; height: 150;',' width: 220; height: 90;']){
    const text=`# azweave: 0.2\n# @layout ${layout}\ndirection: ${direction}\nusers: Customer {shape: person;${size}}\nusers -> a\nusers -> b\nusers -> c\n`
    const routed=await runD2({text,sourceFormat:'azweave'}),where=`${direction} ${layout}${size}`
    assert.deepEqual(routed.routing.unrouted,[],where)
    assert.deepEqual(layoutIssues(routed,text).issues,[],where)
    // The figure as D2 drew it. A line ends on it and nowhere runs inside it.
    const d=new RegExp(`<g class="${Buffer.from('users').toString('base64')}[^>]*><g class="shape"[^>]*><path d="([^"]+)"`).exec(routed.svg)[1]
    const ring=pathPoints(d.replace(/\s*Z\s*$/,''))
    for(const {id,route} of routed.routing.edges){
      const from=route[0]
      assert.ok(Math.min(...ring.map((a,i)=>off(from,a,ring[(i+1)%ring.length])))<=1.5,`${where}: ${id} starts off the figure at ${from.x},${from.y}`)
      for(const [p,q] of parts(route)){
        const length=Math.hypot(q.x-p.x,q.y-p.y)
        for(let at=p===from?2:0;at<=length;at+=2){
          const point={x:p.x+(q.x-p.x)*at/length,y:p.y+(q.y-p.y)*at/length}
          assert.ok(!inside(point,ring),`${where}: ${id} runs through the figure at ${point.x},${point.y}`)
        }
      }
    }
    // The title sits under the figure, so few places on the bottom edge are free.
    const users=routed.routing.boxes.find(b=>b.id==='users')
    assert.ok(routed.routing.walls.some(w=>w.id==='users'&&w.y>=users.y+users.height),where)
  }
})

test('a plain .d2 file on Dagre with moved boxes or fixed sides is drawn, not refused',async()=>{
  const pinned='# @layout dagre\na -> b: one\nb -> c\na -> a\n# @azweave {"version":1,"positions":{"a":[0,0],"b":[200,150],"c":[400,0]}}\n'
  const moved=await runD2({text:pinned})
  assert.equal(moved.routing,undefined)
  assert.equal(drawingGeometry(moved).paths.length,3)
  const fixed=await runD2({text:'# @layout dagre\n# @ports {"(a -> b)[0]":["bottom","bottom"]}\na -> b: one\nb -> c\n'})
  const [first,last]=[pathOf(fixed,'(a -> b)[0]')[0][0],pathOf(fixed,'(a -> b)[0]').at(-1)[1]]
  const a=fixed.shapes.find(s=>s.id==='a'),b=fixed.shapes.find(s=>s.id==='b')
  assert.ok(Math.abs(first.y-a.pos.y-a.height)<=4&&Math.abs(last.y-b.pos.y-b.height)<=4)
})

test('a side offers every place that fits 12 units apart, and a line that needs the middle gets it',()=>{
  const targets=[0,1,2,3].map(i=>box('t'+i,300,i*100-150))
  const input={boxes:[box('hub',0,0,100,60),...targets],edges:targets.map((t,i)=>({id:'e'+i,src:'hub',dst:t.id})),ports:new Map(targets.map((t,i)=>['e'+i,['right','auto']]))}
  const {routes,unrouted}=routeConnectors(input)
  assert.deepEqual(unrouted,[])
  assert.deepEqual([...routes.values()].map(r=>r.points[0]).sort((p,q)=>p.y-q.y),[12,24,36,48].map(y=>({x:100,y})))
  sound(input,routes)
  assert.deepEqual(conflicts(input,routes),[])
})
test('a line fixed to a side whose middle another line took is still routed',async()=>{
  // b is 39 wide: two places on its bottom side, or the middle alone.
  const text='# @layout elk\n# @routing clear\n# @ports {"(a -> b)[0]":["bottom","bottom"]}\na -> b: base\nb -> c\n'
  const routed=await runD2({text}),b=routed.routing.boxes.find(box=>box.id==='b')
  assert.deepEqual(routed.routing.unrouted,[])
  const ends=routed.routing.edges.map(e=>e.src==='b'?e.route[0]:e.route.at(-1))
  assert.ok(ends.every(p=>p.y===b.y+b.height)&&Math.abs(ends[0].x-ends[1].x)>=12)
  assert.deepEqual(layoutIssues(routed,text).issues,[])
})

test('two fixed ends on a short side can displace a midpoint, including one inherited from a parent',async()=>{
  const head='# @layout dagre\n# @routing clear\n'
  const text=head+'# @ports {"(a -> b)[0]":["bottom","top"],"(a -> b)[1]":["bottom","top"]}\na -> b\na -> b'
  const parallel=await runD2({text})
  assert.deepEqual(parallel.routing.unrouted,[])
  apart(parallel.routing.boxes,parallel.routing.edges,e=>e.route)
  assert.deepEqual(layoutIssues(parallel,text).issues,[])
  const story=head+'# @ports {"(a -> b)[0]":["bottom","bottom"],"(b -> c)[0]":["bottom","auto"]}\na -> b\nscenarios: { later: { b -> c } }'
  const result=await runD2({text:story}),[later]=result.boards
  assert.deepEqual([later.reused,later.unrouted,later.relaxed],[0,[],[]])
  const first=pathOf({...result,svg:later.svg},'(a -> b)[0]').at(-1)[1]
  const next=pathOf({...result,svg:later.svg,edges:[{id:'(b -> c)[0]',src:'b',dst:'c'}]},'(b -> c)[0]')[0][0]
  assert.ok(Math.abs(first.x-next.x)>=12)
})

test('nearby tracks on misaligned boxes leave space for four parallel lines',()=>{
  const edges=[0,1,2,3].map(i=>({id:`e${i}`,src:'a',dst:'b'}))
  for(const y of [1,2,4]){
    const input={boxes:[box('a',0,0),box('b',300,y)],edges,ports:new Map(edges.map(e=>[e.id,['right','left']]))}
    const {routes,unrouted}=routeConnectors(input)
    assert.deepEqual(unrouted,[])
    apart(input.boxes,edges,e=>routes.get(e.id).points)
    assert.deepEqual(conflicts(input,routes),[])
  }
})

test('a self-loop chooses a different corner when the first crosses another caption',async()=>{
  const text='# @layout elk\n# @routing clear\n# @azweave {"positions":{"a":[0,0],"b":[152,0]}}\n'+
    'a: { width: 80; height: 60 }\nb: { width: 80; height: 60 }\na -> b: "Azure\\nAzure"\na -> a'
  const result=await runD2({text})
  assert.deepEqual(result.routing.unrouted,[])
  assert.deepEqual(layoutIssues(result,text).issues,[])
  assert.equal(result.routing.edges[1].route[0].x,0)
})

test('a caption wider or taller than the gap between two close boxes gets a span made for it',()=>{
  for(const [name,boxes,caption] of [['40 apart, 150 wide',[box('a',100,100),box('b',220,100)],{width:150,height:24}],
    ['20 apart upright, 24 high',[box('a',100,100),box('b',100,180)],{width:120,height:24}]]){
    const input={boxes,edges:[{id:'e',src:'a',dst:'b',caption}]},{routes,unrouted}=routeConnectors(input)
    assert.deepEqual(unrouted,[],name)
    assert.ok(!routes.get('e').caption.missed,name)
    sound(input,routes)
    assert.deepEqual(conflicts(input,routes),[],name)
  }
})

test('a self-loop with no free corner is listed, loop ends never crowd, and other lines choose first',()=>{
  const loops=n=>Array.from({length:n},(_,i)=>({id:'l'+i,src:'a',dst:'a'}))
  for(const [name,a,count,expected] of [['5 on 200x40',box('a',0,0,200,40),5,4],['8 on 80x60',box('a',0,0,80,60),8,6],['12 on 200x120',box('a',0,0,200,120),12,12]]){
    const input={boxes:[a],edges:loops(count)},{routes,unrouted,reasons}=routeConnectors(input)
    assert.equal(routes.size,expected,name)
    assert.equal(routes.size+unrouted.length,count,name)
    for(const id of unrouted)assert.deepEqual(reasons.get(id),{reason:'places',box:'a',loop:true})
    apart(input.boxes,input.edges,e=>routes.get(e.id)?.points)
    sound(input,routes)
    assert.deepEqual(collisions(input.edges.filter(e=>routes.has(e.id)).map(e=>({id:e.id,src:'a',dst:'a',masked:true,parts:parts(routes.get(e.id).points)})),[],[]),[],name)
  }
  // Boxes 10 units away on every side leave no corner free.
  const around=[[0,-70],[0,70],[-90,0],[90,0],[90,-70],[-90,-70],[90,70],[-90,70]].map(([x,y],i)=>box('n'+i,x,y))
  const hemmed=routeConnectors({boxes:[box('a',0,0),...around],edges:loops(1)})
  assert.deepEqual([hemmed.routes.size,hemmed.unrouted],[0,['l0']])
  // The lines to other boxes are all drawn; the loops share what is left.
  const busy={boxes:[box('a',0,0,60,40),box('b',300,-100),box('c',300,0),box('d',300,100),box('e',-300,0)],
    edges:[...loops(4),{id:'1',src:'a',dst:'b'},{id:'2',src:'a',dst:'c'},{id:'3',src:'a',dst:'d'},{id:'4',src:'e',dst:'a'}]}
  const mixed=routeConnectors(busy)
  assert.ok(['1','2','3','4'].every(id=>mixed.routes.has(id)))
  assert.ok(mixed.unrouted.length&&mixed.unrouted.every(id=>id.startsWith('l')))
  apart(busy.boxes,busy.edges,e=>mixed.routes.get(e.id)?.points)
  sound(busy,mixed.routes)
})

test('a search that ran out of steps does not make the next line skip its closer path',()=>{
  // x is a direct line whose caption search stops at 30 steps. y can only
  // leave s between two boxes 5 units either side, which is a tier 1 path.
  const input={boxes:[box('a',0,-1000),box('b',90,-990),box('s',0,0),box('t',300,0),box('k',82,35,40,40),box('k2',82,-15,40,40)],
    edges:[{id:'x',src:'a',dst:'b',caption:{width:70,height:21}},{id:'y',src:'s',dst:'t'}],ports:new Map([['y',['right','left']]])}
  const {routes}=routeConnectors(input,{strict:30})
  assert.ok(routes.get('x').caption.missed)
  assert.deepEqual([routes.get('y').tier,routes.get('y').relaxed],[1,false])
})

test('what the router could not do is told for every board, each kind in its own words',async()=>{
  const drawing={svg:'<svg viewBox="0 0 10 10"></svg>',shapes:[],edges:[],routing:{engine:'clear',unrouted:['a','b','c','d'],
    reasons:{a:{reason:'budget'},b:{reason:'path'},c:{reason:'places',box:'x'},d:{reason:'places',box:'x',loop:true}},left:[],close:[],relaxed:[],missed:[],hurried:['h']},
  boards:[{title:'later',unrouted:[],reasons:{},left:[],close:['near'],relaxed:['over'],missed:['cap'],hurried:[]},{title:'talk'}]}
  const {notes}=layoutIssues(drawing,'# @routing clear\n')
  assert.deepEqual(notes,['No clear path for "b". It is drawn as without the router.',
    'No available attachment point on "x" for "c" with 12 units between line ends. It is drawn as without the router.',
    'No free corner of "x" for the self-connection "d". It is drawn as without the router.',
    'The routing limit was reached: 1 connection kept the original route. Consider splitting the diagram into smaller files.',
    'To stay within the routing budget, 1 connection was routed with a quicker search and may bend more than needed.',
    'On board "later": check "near" for gaps of less than 6 units from a shape.',
    'On board "later": check "over" for shared lines, tight bends or obscured captions.',
    'On board "later": no room on the line for the caption of "cap".',
    'Only the base board is checked.'])
  // A line that must pass close to a shape on a step is named for that step.
  const text='# @layout elk\n# @routing clear\ndirection: right\ns -> t\nsteps: { one: { n; o } }\n'+
    '# @ports {"(s -> t)[0]":["right","left"]}\n'
  const routed=await runD2({text})
  for(const board of [routed.routing,...routed.boards])
    for(const key of ['unrouted','left','close','relaxed','missed','hurried'])assert.ok(Array.isArray(board[key]),key)
  assert.equal(typeof routed.boards[0].reasons,'object')
})
