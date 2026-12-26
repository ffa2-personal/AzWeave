import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {D2} from '@d2lang/d2'
import {drawingGeometry,layoutIssues,portableSvg} from '../src/core/layout-check.mjs'
import {textWidth} from '../src/core/text-width.mjs'

after(disposeD2)
const example=direction=>`# @layout elk
direction: ${direction}
client: Client
azure: Azure {
  api: API {icon: "azure:app-services"}
  db: Azure SQL {icon: "azure:sql-database"}
  api -> db: Query
}
client -> azure.api: HTTPS`
async function check(text,sourceFormat='d2'){
  return layoutIssues(await runD2({text,sourceFormat}),text)
}
const summary=({issues})=>issues.map(i=>[i.kind,...i.shapes,...i.edges,i.action])

test('SVG geometry uses the same units as compiled shape positions',async()=>{
  const result=await runD2({text:example('down')})
  const {bounds,paths,labels,nodes,icons,skipped}=drawingGeometry(result)
  assert.deepEqual(skipped,[])
  assert.equal(paths.length,2)
  const client=nodes.find(n=>n.id==='client')
  assert.match(result.svg,new RegExp(`<rect x="${client.x}" y="${client.y}" width="${client.width}" height="${client.height}"`))
  // Each connection leaves its source's border and stops at its target's arrow tip.
  const gap=(p,b)=>Math.max(b.x-p.x,p.x-b.x-b.width,b.y-p.y,p.y-b.y-b.height)
  for(const path of paths){
    const from=gap(path.parts[0][0],nodes.find(n=>n.id===path.src)),to=gap(path.parts.at(-1)[1],nodes.find(n=>n.id===path.dst))
    assert.ok(from>=0&&from<=2,`${path.id} starts ${from} from ${path.src}`)
    assert.ok(to>=0&&to<=4,`${path.id} ends ${to} from ${path.dst}`)
    assert.equal(path.masked,true)
    const caption=labels.find(l=>l.id===path.id)
    assert.equal(caption.caption,true)
    const [a,b]=path.parts[0],x=caption.x+caption.width/2,y=caption.y+caption.height/2
    assert.ok(Math.abs(x-a.x)<1&&y>Math.min(a.y,b.y)&&y<Math.max(a.y,b.y),'caption sits on its line')
  }
  for(const item of [...nodes,...labels,...icons])
    assert.ok(item.x>=bounds.x&&item.y>=bounds.y&&item.x+item.width<=bounds.x+bounds.width&&item.y+item.height<=bounds.y+bounds.height)
  for(const icon of icons)assert.ok(icon.x>icon.node.x&&icon.y>icon.node.y&&icon.x+icon.width<icon.node.x+icon.node.width)
  const title=labels.find(l=>l.id==='azure'),group=result.shapes.find(s=>s.id==='azure')
  assert.ok(title.x>group.pos.x&&title.x+title.width<group.pos.x+group.width&&title.y>group.pos.y)
})

test('a connector through a container title is reported until the direction changes',async()=>{
  const crossed=await check(example('down'))
  assert.deepEqual(summary(crossed),[['label-crossed','azure','(client -> azure.api)[0]','direction']])
  assert.match(crossed.issues[0].fix,/direction: right/)
  assert.deepEqual((await check(example('right'))).issues,[])
  assert.deepEqual((await check(example('down').replace('Azure {','Azure {\n  label.near: top-left'))).issues,[])
})

// Hand-built drawings pin down cases that layout engines avoid on small graphs.
const group=(id,inner)=>`<g class="${Buffer.from(id).toString('base64')}">${inner}</g>`
const drawing=(...parts)=>`<svg viewBox="0 0 440 240"><svg class="d2-1 d2-svg" width="440" height="240" viewBox="-20 -20 440 240"><style>g>rect{fill:red}</style>${parts.join('')}<mask id="m"><rect x="0" y="0" width="1" height="1" fill="black"/></mask></svg></svg>`
const shape=(id,x,y,width=40,height=40)=>({id,pos:{x,y},width,height,label:id,group:false})
const wash=(x,y,label)=>`<rect x="${x}" y="${y}" width="40" height="20" class="edge-label-wash fill-N7"/><text x="${x+20}" y="${y+15}" style="text-anchor:middle;font-size:13px">${label}</text>`
test('masked captions are skipped; other labels and unrelated nodes are reported with their IDs',()=>{
  const shapes=[shape('a',0,80),shape('b',360,80),shape('c',180,80),shape('d',100,0),shape('e',100,160)]
  const edges=[{id:'ab',src:'a',dst:'b',label:'go'},{id:'de',src:'d',dst:'e',label:'x'}]
  const line=mask=>group('ab',`<marker id="k"><path d="M0 0 L9 9" class="connection"/></marker><path d="M 40 100 L 360 100" class="connection stroke-B1"${mask}/>${wash(60,90,'go')}`)
  const down=group('de','<path d="M 120 40 C 120 80 120 120 120 160" class="connection"/>')
  const through=layoutIssues({svg:drawing(line(' mask="url(#m)"')),shapes,edges:edges.slice(0,1)})
  assert.deepEqual(summary(through),[['edge-through-node','c','ab','group']])
  assert.deepEqual(summary(layoutIssues({svg:drawing(line('')),shapes,edges:edges.slice(0,1)})).map(i=>i[0]),['label-crossed','edge-through-node'])
  const both=layoutIssues({svg:drawing(line(' mask="url(#m)"'),down),shapes,edges})
  // Two lines crossing on straight runs are information, not a conflict to fix.
  assert.deepEqual(summary(both),[['edge-through-node','c','ab','group']])
  assert.equal(both.total,1)
  assert.deepEqual(both.crossings,[{kind:'edge-crossing',shapes:[],edges:['ab','de'],message:'Connections "ab" and "de" cross.'}])
  assert.equal(both.crossingTotal,1)
  assert.match(both.notes.join(' '),/# @routing clear/)
  // The same crossing on a bend of either line is still a conflict.
  const corner=layoutIssues({svg:drawing(group('ab','<path d="M 40 100 L 200 100 L 200 20" class="connection"/>'),
    group('de','<path d="M 198 40 L 198 160" class="connection"/>')),shapes:shapes.filter(s=>s.id!=='c'),edges})
  assert.deepEqual(summary(corner),[['crossing-on-bend','ab','de','routing']])
  assert.equal(corner.crossingTotal,0)
  const moved=layoutIssues({svg:drawing(line(' mask="url(#m)"').replace(/x="60"/,'x="100"').replace(/x="80"/,'x="120"'),down),shapes,edges})
  assert.deepEqual(moved.issues.find(i=>i.kind==='label-crossed').edges,['de','ab'])
  assert.match(moved.issues.find(i=>i.kind==='label-crossed').message,/"de" runs through the label of connection "ab" \("go"\)/)
  const unknown=layoutIssues({svg:drawing(group('ab','<path d="M 40 100 L 360 100 Z" class="connection"/>')),shapes,edges:edges.slice(0,1)})
  assert.deepEqual(unknown.issues,[])
  assert.match(unknown.notes[0],/Not measured: "ab"/)
})

test('size heuristics flag explicit boxes and overlong titles, not default layouts',async()=>{
  assert.deepEqual(summary(await check('# @layout elk\nbox: Box {width: 900; height: 500; a; b; a -> b}')),[['oversized-container','box','resize']])
  assert.deepEqual(summary(await check('# @layout elk\nbox: Box {a; b; a -> b}\n# @canvas {"sizes":{"box":[900,600]}}')),[['oversized-container','box','resize']])
  assert.deepEqual(summary(await check('# @layout elk\nbox: "A very long container title that goes on and on and on and on and on" {a}')),[['oversized-container','box','shorten-label']])
  const icons=await check(`# @layout elk
api: API {icon: "azure:app-services"; width: 300; height: 200}
img: Standalone {icon: "azure:sql-database"; shape: image}
long: "Azure SQL Database for all orders" {icon: "azure:sql-database"}
db: Azure SQL {icon: "azure:sql-database"}
grp: Group {icon: "azure:app-services"; a}`)
  assert.deepEqual(summary(icons),[['tiny-icon','api','resize'],['tiny-icon','long','shorten-label']])
  assert.match(icons.issues[0].message,/64x64 icon of "api" sits in a 300x/)
})

test('pinned layouts suggest releasing the positions, and other formats are handled',async()=>{
  const pinned='a -> b: go\nc\n# @azweave {"version":1,"positions":{"a":[0,0],"b":[20,10],"c":[300,0]}}'
  const [overlap]=(await check(pinned)).issues
  assert.deepEqual([overlap.kind,overlap.shapes,overlap.action],['overlap',['a','b'],'unpin'])
  assert.match(overlap.fix,/Remove "a", "b" from the "# @azweave" positions line/)
  assert.deepEqual((await check(pinned.split('\n').slice(0,2).join('\n'))).issues,[])
  const semantic='# azweave: 0.2\n# @layout elk\ncloud: { boundary: subscription; web: Web {service: azure.app-service}; db: Orders {service: azure.sql-database}; web -> db: Query }\nuser -> cloud.web: HTTPS'
  // An .azweave drawing is routed clear of the title; "# @routing engine" restores ELK's line.
  const routed=await check(semantic,'azweave')
  assert.deepEqual([routed.issues,routed.routing,routed.unrouted],[[],'clear',[]])
  const engine=await check(semantic.replace('# @layout elk','# @layout elk\n# @routing engine'),'azweave')
  assert.deepEqual(summary(engine),[['label-crossed','cloud','(user -> cloud.web)[0]','direction']])
  assert.equal(engine.routing,undefined)
  assert.deepEqual(await check('shape: sequence_diagram\na -> b: hi'),{issues:[],total:0,crossings:[],crossingTotal:0,notes:['Sequence diagrams are not checked.']})
})

test('portable SVG inlines bundled icons, drops external images and caps the long side',async()=>{
  const {svg}=await runD2({text:example('right')+'\nlogo: Logo {icon: "https://example.com/a.png"}\nmissing: {icon: "azure:no-such-icon"}'})
  const image=portableSvg(svg,4)
  assert.equal(Math.max(image.width,image.height),1600)
  assert.ok(image.svg.includes(`<svg width="${image.width}" height="${image.height}" `))
  const links=[...image.svg.matchAll(/<image\b[^>]*?\bhref="([^"]*)"/g)].map(m=>m[1])
  assert.equal(links.filter(href=>href.startsWith('data:image/')).length,2)
  assert.deepEqual(links.filter(href=>!href.startsWith('data:image/')),['',''])
  assert.deepEqual(image.warnings,['Offline icon unavailable: https://example.com/a.png','Offline icon unavailable: azure:no-such-icon'])
  const small=portableSvg(svg)
  assert.ok(small.width<=1600&&small.width===Math.round(+/viewBox="0 0 (\d+)/.exec(svg)[1]))
})

test('a label is measured by its letters, not by how many there are',async()=>{
  // Many narrow letters: the title fits its box, so the lines that end there do not cross it.
  for(const label of ['Microsoft Entra ID (identity & access)','Storage account: static website, lifecycle rules, firewall','illicit little lilies illicitly'])
    for(const direction of ['right','down'])
      assert.deepEqual((await check(`direction: ${direction}\nb: Client\nc: Data\nb -> a\na: ${JSON.stringify(label)}\na -> c`)).issues,[],`${label}, ${direction}`)
  // A title beside its shape, with a line passing 60 units from the middle of the title.
  const shapes=[shape('a',0,80),shape('b',360,80),shape('t',180,170)],edges=[{id:'ab',src:'a',dst:'b',label:''}]
  const titled=label=>layoutIssues({svg:drawing(group('ab','<path d="M 40 100 L 260 100 L 260 220" class="connection"/>'),
    group('t',`<text x="200" y="150" class="text-bold" style="text-anchor:middle;font-size:16px">${label}</text>`)),shapes,edges})
  // Ten narrow letters end 22 units from the middle; ten wide ones reach 65.
  assert.deepEqual(titled('iiiiiiiiii').issues,[])
  assert.deepEqual(summary(titled('WWWWWWWWWW')),[['label-crossed','t','ab','direction']])
})

test('the width of a label agrees with the size D2 gives it',async()=>{
  const labels=['Microsoft Entra ID (identity & access)','Storage account: static website, lifecycle rules, firewall','illicit little lilies illicitly',
    'WAF + DDoS: HTTPS 443 / TCP 1433','Aplicação de pedidos','API Management (internal, zone-redundant) instance with developer portal','Web app']
  const d2=new D2()
  try{
    const {diagram}=await d2.compile(labels.map((label,i)=>`leaf${i}: ${JSON.stringify(label)}\ngroup${i}: ${JSON.stringify(label)} {inner${i}: x}`).join('\n'))
    for(const [i,label] of labels.entries())for(const s of [`leaf${i}`,`group${i}`].map(id=>diagram.shapes.find(s=>s.id===id))){
      const width=textWidth(label,s.fontSize,s.bold)
      assert.ok(Math.abs(width-s.labelWidth)<=Math.max(2,s.labelWidth*.02),`${s.id} ${label}: ${width} against ${s.labelWidth}`)
    }
  }finally{
    await d2.dispose?.()
  }
})

test('a label in the fixed-width font is measured at that font\'s width, as D2 sizes it',async()=>{
  const labels=['illicit little lilies','Azure Application Gateway','WWW iii 123 é','MMMMMMMMMM','iiiiiiiiii','Aplicação de pedidos']
  const styles=['style.font: mono','style.font: mono; style.bold: false; style.italic: true','style.font: mono; style.font-size: 24']
  const d2=new D2()
  try{
    const {diagram,renderOptions}=await d2.compile(labels.map((label,i)=>styles.map((style,j)=>`leaf${i}_${j}: ${JSON.stringify(label)} {${style}}`).join('\n')+
      `\ngroup${i}: ${JSON.stringify(label)} {style.font: mono; inner${i}: x}`).join('\n'))
    const titled=diagram.shapes.filter(s=>/^(leaf|group)\d+(_\d)?$/.test(s.id))
    assert.equal(titled.length,labels.length*(styles.length+1))
    for(const s of titled){
      assert.equal(s.fontFamily,'mono')
      // Every character has one width. D2 leaves the space beside the first and
      // last letters out, so it can be up to a quarter of an em narrower; the slant of italic adds up to 2.
      const over=textWidth(s.label,s.fontSize,s.bold,true)-s.labelWidth
      assert.ok(over>=-2&&over<=s.fontSize/4,`${s.id} ${s.label}: ${s.labelWidth+over} against ${s.labelWidth}`)
    }
    // The check reads the font from the drawing: a group title is at least as wide as D2 made it.
    const svg=await d2.render(diagram,renderOptions)
    assert.match(svg,/class="text-mono-bold /)
    assert.match(svg,/class="text-mono-italic /)
    const {labels:found}=drawingGeometry({svg,shapes:diagram.shapes.map(s=>({...s,group:/^group\d+$/.test(s.id)})),edges:[]})
    for(const s of titled.filter(s=>/^group/.test(s.id))){
      const over=found.find(l=>l.id===s.id).width-s.labelWidth
      assert.ok(over>=-1&&over<=s.fontSize/4,`${s.id} ${s.label}: drawn ${s.labelWidth+over} against ${s.labelWidth}`)
    }
  }finally{
    await d2.dispose?.()
  }
  // A title beside its shape, with a line passing 60 units from the middle of the title:
  // 21 letters end 50 from the middle in the usual font and 101 in the fixed-width one.
  const shapes=[shape('a',0,80),shape('b',360,80),shape('t',180,170)],edges=[{id:'ab',src:'a',dst:'b',label:''}]
  const titled=font=>layoutIssues({svg:drawing(group('ab','<path d="M 40 100 L 260 100 L 260 220" class="connection"/>'),
    group('t',`<text x="200" y="150" class="${font} fill-N1" style="text-anchor:middle;font-size:16px">illicit little lilies</text>`)),shapes,edges})
  assert.deepEqual(titled('text-bold').issues,[])
  for(const font of ['text-mono','text-mono-bold','text-mono-italic'])assert.deepEqual(summary(titled(font)),[['label-crossed','t','ab','direction']],font)
})
