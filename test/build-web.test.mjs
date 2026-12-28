import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {homedir,tmpdir} from 'node:os'
import {join} from 'node:path'
import {symbol,wordmark,appIcon,embeddedMark} from '../src/editor/brand.js'
import {buildWeb} from '../scripts/build-web.mjs'

const dir=fs.mkdtempSync(join(tmpdir(),'azweave-web-'))
after(()=>fs.rmSync(dir,{recursive:true,force:true}))
const out=join(dir,'dist-web')
await buildWeb(out)
const files=fs.readdirSync(out,{recursive:true}).map(String).map(name=>name.replaceAll('\\','/'))
  .filter(name=>fs.statSync(join(out,name)).isFile()).sort()
const read=name=>fs.readFileSync(join(out,name),'utf8')

test('the web build contains only public files',()=>{
  const allowed=/^(index\.html|licenses\.txt|staticwebapp\.config\.json|(logo|wordmark)(-dark)?\.svg|favicon\.svg|(app-icon-(192|512)|apple-touch-icon|preview)\.png|robots\.txt|sitemap\.xml|[\w-]+\.(css|woff2)|assets\/(app|engine)-[\da-f]{16}\.js|assets\/offline-[\da-f]{16}\.html)$/
  assert.deepEqual(files.filter(name=>!allowed.test(name)),[])
  for(const name of ['index.html','licenses.txt','staticwebapp.config.json','studio.css','inter.woff2'])assert.ok(files.includes(name),name)
  assert.equal(files.filter(name=>name.startsWith('assets/')).length,3)
})
test('no file names this computer, a private library or a source map',()=>{
  const paths=[process.cwd(),homedir()].flatMap(path=>[path,path.replaceAll('\\','/'),path.replaceAll('\\','\\\\')])
  for(const name of files){
    const text=read(name).toLowerCase()
    for(const secret of [...paths,'Diagrams/','sourceMappingURL'])assert.ok(!text.includes(secret.toLowerCase()),`${name} contains ${secret}`)
  }
})
test('the scripts carry the version of package.json and nothing else from it',()=>{
  const {version,repository}=JSON.parse(fs.readFileSync('package.json','utf8'))
  for(const name of files.filter(name=>/^assets\/.*js$/.test(name))){
    const text=read(name)
    for(const part of [typeof repository==='string'?repository:repository.url,'"test:hosted"','node scripts/build'])assert.ok(!text.includes(part),`${name} contains ${part}`)
    assert.ok(text.includes(version))
  }
})
test('the build fits the Free plan',()=>{
  const sizes=files.map(name=>fs.statSync(join(out,name)).size)
  assert.ok(Math.max(...sizes)<25e6)
  assert.ok(sizes.reduce((a,b)=>a+b)<250e6)
  assert.ok(fs.statSync(join(out,'staticwebapp.config.json')).size<=20480)
})
test('the page loads the hashed app and speaks of the browser, not the disk',()=>{
  const html=read('index.html')
  const app=files.find(name=>name.startsWith('assets/app-')),engine=files.find(name=>name.startsWith('assets/engine-'))
  assert.ok(html.includes(`src="/${app}"`))
  assert.ok(read(app).includes(`/${engine}`))
  assert.match(html,/Saved in this browser/)
  assert.doesNotMatch(html,/id="setup"|Saved locally|local workspace|changed on disk|version on disk/i)
})
test('a shared link to the site describes AzWeave and shows a preview image',()=>{
  const html=read('index.html'),message='Turn a customer conversation into a reviewable Azure recommendation'
  const meta=name=>html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)">`))?.[1]
  assert.ok(html.includes(`<title>AzWeave · ${message}</title>`))
  for(const name of ['description','og:description'])assert.ok(meta(name)?.startsWith(message),name)
  assert.match(meta('description'),/not a Microsoft product/)
  assert.equal(meta('og:title'),`AzWeave · ${message}`)
  assert.equal(meta('og:url'),'https://azweave.com/')
  assert.equal(meta('twitter:card'),'summary_large_image')
  assert.equal(meta('og:image'),'https://azweave.com/preview.png')
  const image=fs.readFileSync(join(out,'preview.png'))
  assert.deepEqual([image.readUInt32BE(16),image.readUInt32BE(20)],[1200,630])
})
test('search engines can find, read and describe the site',()=>{
  const html=read('index.html'),url='https://azweave.com/'
  assert.equal(read('robots.txt'),`User-agent: *\nAllow: /\nSitemap: ${url}sitemap.xml\n`)
  assert.match(read('sitemap.xml'),new RegExp(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${url}</loc></url></urlset>`))
  assert.ok(html.includes(`<link rel="canonical" href="${url}">`))
  const data=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1])
  assert.equal(data['@type'],'SoftwareApplication')
  assert.equal(data.url,url)
  assert.equal(data.offers.price,'0')
  const text=html.match(/<noscript>([\s\S]*?)<\/noscript>/)[1]
  assert.match(text,/<h1>AzWeave: turn a customer conversation into a reviewable Azure recommendation<\/h1>/)
  assert.ok(text.includes('href="https://github.com/ffa2-personal/AzWeave"'))
})
test('a rebuild of the same source gives the same file names',async()=>{
  const again=join(dir,'again')
  await buildWeb(again)
  assert.deepEqual(fs.readdirSync(join(again,'assets')).sort(),fs.readdirSync(join(out,'assets')).sort())
})
test('distributed packages keep their licence texts',()=>{
  const text=read('licenses.txt')
  for(const name of ['@d2lang/d2','@codemirror/view','zod','lucide','dompurify'])assert.ok(text.includes(`\n${name}\n`),name)
  assert.match(text,/Mozilla Public License/)
})

test('hosted branding matches the source and offline exports carry their own mark',()=>{
  const html=read('index.html')
  for(const dark of [false,true]){
    const suffix=dark?'-dark.svg':'.svg'
    assert.equal(read('wordmark'+suffix).replaceAll('\r\n','\n'),wordmark(dark))
    assert.equal(read('logo'+suffix).replaceAll('\r\n','\n'),symbol(dark))
  }
  assert.equal(read('favicon.svg').replaceAll('\r\n','\n'),appIcon)
  assert.ok(html.includes('href="favicon.svg"')&&html.includes('href="apple-touch-icon.png"'))
  for(const size of [180,192,512]){
    const icon=fs.readFileSync(join(out,size===180?'apple-touch-icon.png':'app-icon-'+size+'.png'))
    assert.deepEqual([icon.readUInt32BE(16),icon.readUInt32BE(20)],[size,size])
  }
  assert.ok(read(files.find(f=>f.startsWith('assets/offline-'))).includes(embeddedMark))
})
