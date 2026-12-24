import test from 'node:test'
import assert from 'node:assert/strict'
import {readStory,withoutPresenterNotes} from '../src/core/story-source.mjs'

test('editable handoff clears every presenter note without rewriting drawings, captions or line endings',()=>{
  const scene={mode:'only',title:'Pilot',caption:'Two regions',ids:['api'],notes:'Internal\npricing "$&"',openQuestions:true}
  const source='# azweave: 0.2\r\n# Preserve this comment\r\napi: Orders\r\n'
  const line=JSON.stringify([scene,{...scene,mode:'all',notes:'More notes'}])
  const original=source+'# @story '+line+'\r\n%% @story '+line+'\n'
  const copy=withoutPresenterNotes(original)
  assert.equal(copy,original.replaceAll(JSON.stringify(scene.notes),'""').replaceAll('"More notes"','""'))
  assert.deepEqual(readStory(copy),readStory(original).map(s=>({...s,notes:''})))
  assert.equal(readStory(original)[0].notes,scene.notes)
  assert.equal(withoutPresenterNotes(copy),copy)
  assert.equal(withoutPresenterNotes(source),source)
  assert.throws(()=>withoutPresenterNotes(original+'# @story [{"notes":"secret"}]'),/Cannot remove presenter notes/)
})
