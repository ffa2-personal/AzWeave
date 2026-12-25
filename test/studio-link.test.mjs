import {test} from 'node:test'
import assert from 'node:assert/strict'
import {deflateRawSync} from 'node:zlib'
import {encodeLink,decodeLink,freeName,linkLimit} from '../src/core/studio-link.mjs'

const hash=url=>new URL(url).hash
const pack=(value,version=1)=>`#open=${version}.${deflateRawSync(typeof value==='string'?value:JSON.stringify(value)).toString('base64url')}`

test('a link returns the same name and source in both formats',async()=>{
  for(const doc of [
    {name:'Pédido 🚚.azweave',text:'# azweave: 0.4\r\napi: Olá 世界 {\r\n}\r\n'},
    {name:'Orders.d2',text:'api -> db: Read\n'}
  ]){
    const url=await encodeLink(doc)
    assert.ok(url.startsWith('https://azweave.com/#open=1.'))
    assert.match(url,/^[\x21-\x7e]+$/)
    assert.deepEqual(await decodeLink(hash(url)),doc)
  }
  assert.ok((await encodeLink({name:'a.d2',text:'a'},'http://127.0.0.1:1234/')).startsWith('http://127.0.0.1:1234/#open=1.'))
})
test('attached documentation travels only when given, in a link older versions refuse',async()=>{
  const items=[{id:'checks',kind:'code',language:'sql',title:'SQL checklist',content:'SELECT 1',target:{node:'api'}}]
  const doc={name:'a.d2',text:'api',documentation:items},url=await encodeLink(doc)
  assert.match(url,/#open=2\./)
  assert.deepEqual(await decodeLink(hash(url)),doc)
  assert.match(await encodeLink({...doc,documentation:[]}),/#open=1\./)
  assert.deepEqual(await decodeLink(pack(doc)),{name:'a.d2',text:'api'})
  for(const documentation of [undefined,[],{},[{...items[0],extra:1}],[...items,...items],[{...items[0],content:'x'.repeat(40000)}]])
    await assert.rejects(decodeLink(pack({...doc,documentation},2)),Error)
  let text=''
  for(let n=1;text.length<32000;n=n*48271%2147483647)text+=n.toString(36)
  const many=Array.from({length:50},(_,i)=>({...items[0],id:'n'+i,content:[...text].map((c,j)=>String.fromCharCode(97+(c.charCodeAt(0)*(i+7)+j*i)%26)).join('')}))
  await assert.rejects(encodeLink({...doc,documentation:many}),/documentation[\s\S]*too large|exceeds/)
})
test('other addresses are not links',async()=>{
  for(const value of ['','#','#other','#opened=1.a'])assert.equal(await decodeLink(value),null)
})
test('damaged and unsafe links are refused',async()=>{
  const good=pack({name:'a.d2',text:'a'})
  for(const value of ['#open=','#open=1.','#open=1.%%%',good.slice(0,-6),pack('not json'),pack([]),pack({name:'a.d2'}),pack({name:'a.d2',text:5})])
    await assert.rejects(decodeLink(value),/damaged or incomplete/)
  await assert.rejects(decodeLink(pack({name:'a.d2',text:'a'},3)),/newer version/)
  for(const name of ['../a.d2','C:\\a.d2','con.d2','a.mmd','a.html',' .d2'])
    await assert.rejects(decodeLink(pack({name,text:'a'})),Error,name)
})
test('size limits hold before and while unpacking',async()=>{
  const bomb=pack({name:'a.d2',text:'a'.repeat(9_000_000)})
  assert.ok(bomb.length<20_000)
  await assert.rejects(decodeLink(bomb),/too large/)
  await assert.rejects(decodeLink('#open=1.'+'A'.repeat(linkLimit)),/too large/)
  let text=''
  for(let n=1;text.length<1_200_000;n=n*48271%2147483647)text+=n.toString(36)
  await assert.rejects(encodeLink({name:'a.d2',text}),/too large for a link/)
  await assert.rejects(encodeLink({name:'../a.d2',text:'a'}))
})
test('a taken name gets the next free number',()=>{
  assert.equal(freeName('Orders.d2',[]),'Orders.d2')
  assert.equal(freeName('Orders.d2',['orders.d2','Orders 2.d2']),'Orders 3.d2')
  assert.equal(freeName('Orders.azweave',['Orders.d2']),'Orders.azweave')
})
