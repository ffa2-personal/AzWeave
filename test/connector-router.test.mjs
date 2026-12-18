import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {D2} from '@d2lang/d2'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {labelBox,routeConnectors,routingInput} from '../src/core/connector-router.mjs'
import {routingOf,setRouting} from '../src/core/d2-source.mjs'
import {drawingGeometry,layoutIssues} from '../src/core/layout-check.mjs'
import {collisions,isConflict} from '../src/core/collisions.mjs'
import {preview} from '../src/server/preview.mjs'

// Synthetic architectures only, kept as D2 text so the runner does not count them as tests.
const fixture=name=>readFileSync(new URL(`./fixtures/${name}.d2`,import.meta.url),'utf8').trim()
const fixtures={nested:fixture('nested'),landingZone:fixture('landing-zone'),dataPlatform:fixture('data-platform')}

after(disposeD2)
const box=(id,x,y,width=80,height=60,extra={})=>({id,x,y,width,height,group:false,parent:null,round:false,...extra})
const parts=points=>points.slice(1).map((p,i)=>[points[i],p])
const side=(b,p)=>p.x===b.x?'left':p.x===b.x+b.width?'right':p.y===b.y?'top':p.y===b.y+b.height?'bottom':null
// Every span is level or upright, stays out of other boxes, and the first and
// last spans meet their box side at a right angle.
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
  assert.equal(text(routeConnectors(structuredClone(input))),text(once))
  assert.equal(text(routeConnectors({...input,edges:[...input.edges].reverse()})),text(once))
  // Pinned so that a change of platform or engine cannot shift a path unnoticed.
  assert.deepEqual(once.routes.get('3').points,[{x:80,y:30},{x:300,y:30}])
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
  const expected={INSIDE_TOP_CENTER:[390,105],INSIDE_TOP_RIGHT:[495,105],INSIDE_TOP_LEFT:[285,105],INSIDE_BOTTOM_CENTER:[390,364],
    INSIDE_MIDDLE_RIGHT:[495,234.5],OUTSIDE_TOP_CENTER:[390,64],OUTSIDE_TOP_LEFT:[275,64],OUTSIDE_TOP_RIGHT:[495,64],
    OUTSIDE_BOTTOM_LEFT:[285,405],OUTSIDE_LEFT_TOP:[195,105],OUTSIDE_RIGHT_BOTTOM:[585,364],OUTSIDE_RIGHT_MIDDLE:[585,234.5],
    BORDER_TOP_RIGHT:[495,84.5],BORDER_BOTTOM_CENTER:[390,384.5],BORDER_LEFT_MIDDLE:[240,234.5],BORDER_RIGHT_TOP:[540,105]}
  for(const [at,[x,y]] of Object.entries(expected))assert.deepEqual(labelBox(group(at)),{id:'g',x,y,width:120,height:31},at)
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
