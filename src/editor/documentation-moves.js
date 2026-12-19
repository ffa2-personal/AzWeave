import {StateEffect} from '@codemirror/state'
import {invertedEffects} from '@codemirror/commands'

// Only structural edits supply a mapping. Never infer a rename from typing.
export const nodeMove=StateEffect.define()
export const undoNodeMove=invertedEffects.of(tr=>tr.effects.filter(e=>e.is(nodeMove))
  .map(e=>nodeMove.of(e.value.map(({from,to})=>({from:to,to:from})))))

// Multiple moves, or a move followed immediately by Undo, can share one autosave.
export function composeMoves(batches){
  const result=new Map()
  for(const moves of batches){
    const next=new Map(moves.map(({from,to})=>[from,to]))
    for(const [from,to] of result){
      if(!next.has(to))continue
      result.set(from,next.get(to))
      next.delete(to)
    }
    for(const [from,to] of next)result.set(from,to)
  }
  return [...result].filter(([from,to])=>from!==to).map(([from,to])=>({from,to}))
}
