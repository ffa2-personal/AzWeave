import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sameDependencies} from '../scripts/parity/rollback.mjs'

test('older snapshots accept added packages but no changed ones',()=>{
  const lock=()=>({'':{name:'a',dependencies:{x:'^1'},devDependencies:{y:'^1'}},'node_modules/x':{version:'1.0.0'},'node_modules/y':{version:'1.0.0'}})
  const changed=edit=>{
    const now=lock()
    edit(now)
    return ()=>sameDependencies(lock(),now)
  }
  assert.doesNotThrow(changed(()=>{}))
  assert.doesNotThrow(changed(now=>{now[''].dependencies['@s/new']='^2';now['node_modules/@s/new']={version:'2.0.0'}}))
  // A release changes AzWeave's own version, not what it depends on.
  assert.doesNotThrow(changed(now=>{now[''].version='2.0.0'}))
  for(const edit of [now=>{now['node_modules/x'].version='1.0.1'},now=>{delete now['node_modules/y']},now=>{now[''].dependencies.x='^2'},
    now=>{now['node_modules/x/node_modules/y']={version:'2.0.0'}}])assert.throws(changed(edit),/Historical dependency versions differ/)
})
