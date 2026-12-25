// Checks the hosted edition in every installed Edge and Chrome, or in
// AZWEAVE_BROWSER, which may also be an installed Firefox.
// Names on the command line select groups, e.g. `node scripts/browser-hosted.mjs store`.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {chromium,firefox} from 'playwright-core'
import {checkLinks} from './hosted/links.mjs'
import {checkStore} from './hosted/store.mjs'
import {checkEngine} from './hosted/engine.mjs'
import {checkBlocked,checkStudio} from './hosted/studio.mjs'
import {checkUnsafe,checkUpdate} from './hosted/updates.mjs'

const groups={store:checkStore,engine:checkEngine,studio:checkStudio,blocked:checkBlocked,update:checkUpdate,unsafe:checkUnsafe,links:checkLinks}
const names=process.argv.slice(2).filter(name=>!name.startsWith('--'))
for(const name of names)assert.ok(groups[name],`Unknown group ${name}. Use ${Object.keys(groups).join(', ')}.`)
const candidates=process.env.AZWEAVE_BROWSER?[process.env.AZWEAVE_BROWSER]:[
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium','/usr/bin/google-chrome']
const browsers=candidates.filter(path=>fs.existsSync(path))
assert.ok(browsers.length,'Install Chrome/Edge or set AZWEAVE_BROWSER to its executable.')

const results=await Promise.allSettled(browsers.map(async executablePath=>{
  const browser=await (/firefox/i.test(executablePath)?firefox.launch({channel:'moz-firefox',executablePath,headless:true}):
    chromium.launch({executablePath,headless:true}))
  try{
    for(const [name,check] of Object.entries(groups)){
      if(names.length&&!names.includes(name))continue
      const started=Date.now()
      await check(browser)
      console.log(`${executablePath.split('/').pop()} ${browser.version()} · ${name} passed in ${Date.now()-started} ms`)
    }
  }finally{await browser.close()}
}))
const failed=results.filter(result=>result.status==='rejected')
for(const {reason} of failed)console.error(reason)
process.exit(failed.length?1:0)
