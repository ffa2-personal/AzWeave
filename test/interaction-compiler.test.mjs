import test from 'node:test'
import assert from 'node:assert/strict'
import {
  compileAzWeave,edgeFields,fieldsFor,validateField,interactionIssue,interactionValues,deliveryValues
} from '../src/core/azweave.mjs'
import schema from '../schemas/azweave-model.schema.json' with {type:'json'}

const header='# azweave: 0.6\n'
const compile=fields=>compileAzWeave(header+'api -> queue: {\n  '+fields+'\n}')

test('interaction and delivery are opt-in without changing the interpretation of older files',()=>{
  const source='api -> queue: {interaction: event; delivery: at-most-once}'
  for(const version of ['', '0.1','0.2','0.3','0.4','0.5']){
    const original=version?'# azweave: '+version+'\n'+source:source
    const {text,model}=compileAzWeave(original)
    assert.equal(text,original)
    assert.deepEqual(model.connections,[{src:'api',dst:'queue',arrow:'->'}])
    assert.ok(!fieldsFor(model.version).edgeFields.includes('interaction'))
    assert.ok(!fieldsFor(model.version).edgeFields.includes('delivery'))
  }
  assert.deepEqual(fieldsFor('0.6').edgeFields,[...edgeFields,'operation','interaction','delivery'])
  const ordinary=header+'delivery: "Delivery"\ninteraction: |md\n  delivery: at-most-once\n|\n'
  assert.equal(compileAzWeave(ordinary).text,ordinary)
})

test('parallel connections preserve their own intent, transport and direction',()=>{
  const source=(header+`shop: {
  api -> queue: Check {interaction: request; protocol: HTTPS}
  queue <- api: Publish {
    delivery: "at-least-once" # Business intent
    operation: publish; interaction: event; protocol: HTTPS
  }
  api -> queue: Sync {interaction: batch}
  api -> queue: Other {protocol: HTTPS}
}`).replaceAll('\n','\r\n')
  const {model,text,warnings,mapOffset}=compileAzWeave(source)
  const forward={src:'shop.api',dst:'shop.queue',arrow:'->'}
  assert.deepEqual(model.connections,[
    {...forward,interaction:'request',protocol:'HTTPS'},
    {...forward,arrow:'<-',operation:'publish',interaction:'event',delivery:'at-least-once',protocol:'HTTPS'},
    {...forward,interaction:'batch'},
    {...forward,protocol:'HTTPS'}
  ])
  assert.deepEqual(warnings,[])
  assert.doesNotMatch(text,/interaction:|delivery:|at-least-once/)
  assert.match(text,/# Business intent\r\n/)
  assert.equal(mapOffset(text.indexOf('Other')),source.indexOf('Other'))
})

test('interaction validation rejects ambiguous connection declarations at the affected line',()=>{
  for(const field of ['interaction: event','delivery: exactly-once']){
    for(const declaration of ['a -> b -> c','a <-> b','a -- b','a -> *','* -> b','(a -> b)[0]']){
      assert.throws(()=>compileAzWeave(header+declaration+': {\n  '+field+'\n}'),/Line 3: .*explicit directed connection/)
    }
    assert.throws(()=>compileAzWeave(header+'*: {a -> b: {'+field+'}}'),/Line 2: .*wildcards/)
    assert.throws(()=>compileAzWeave(header+'(a -> b)[0].'+field),/Line 2: .*indexed overrides/)
  }
})

test('delivery requires an explicit event or batch and each field may appear only once',()=>{
  for(const fields of ['delivery: at-most-once','delivery: exactly-once; interaction: request'])
    assert.throws(()=>compile(fields),/Line 3: delivery requires interaction: event or interaction: batch/)
  assert.throws(()=>compile('interaction: event\ninteraction: request'),/Line 4: .*one interaction/)
  assert.throws(()=>compile('interaction: batch; delivery: exactly-once\ndelivery: exactly-once'),/Line 4: .*one delivery/)
  for(const bad of ['','null','{}','EVENT','stream','once','at least once']){
    assert.throws(()=>compile('interaction: '+bad),/Line 3: interaction: use/)
    assert.throws(()=>compile('interaction: event\ndelivery: '+bad),/Line 4: delivery: use/)
  }
})

test('schema, field validation and contract checks agree on interaction and delivery values',()=>{
  const {properties}=schema.properties.connections.items
  assert.ok(schema.properties.version.enum.includes('0.6'))
  assert.deepEqual(properties.interaction.enum,interactionValues)
  assert.deepEqual(properties.delivery.enum,deliveryValues)
  assert.equal(interactionIssue({arrow:'--'}),undefined)
  for(const interaction of interactionValues){
    assert.equal(validateField('interaction',interaction),undefined)
    assert.equal(interactionIssue({arrow:'<-',interaction}),undefined)
    for(const delivery of deliveryValues){
      assert.equal(validateField('delivery',delivery),undefined)
      const edge={arrow:'->',interaction,delivery}
      assert.ok(interactionIssue({...edge,arrow:'<->'}))
      if(interaction==='request')assert.ok(interactionIssue(edge))
      else{
        assert.equal(interactionIssue(edge),undefined)
        assert.deepEqual(compile('interaction: '+interaction+'; delivery: '+delivery).model.connections[0],
          {src:'api',dst:'queue',...edge})
      }
    }
  }
  for(const invalid of [null,'unknown',{},[],42,{toString:null}]){
    assert.ok(interactionIssue({arrow:'->',interaction:invalid}))
    assert.ok(interactionIssue({arrow:'<-',interaction:'event',delivery:invalid}))
  }
})
