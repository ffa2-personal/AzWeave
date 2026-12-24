import {blankAzWeave} from './azweave.mjs'
import {starters} from './d2-source.mjs'
import {blankFlow,mortgageFlow} from './flowchart.mjs'
import {blankSequence,loginSequence,loginSuccess} from './sequence.mjs'

// These drawings use portable D2 syntax in both source formats.
export const drawings={simple:starters.d2,workshop:starters.workshop,blankFlow,mortgageFlow,
  blankSequence,loginSuccess,loginSequence}

export function drawingSource(key,format='azweave',firstActor='Participant'){
  const body=key==='blankSequence'?blankSequence(firstActor):drawings[key]
  return (format==='d2'?'':blankAzWeave)+body
}
