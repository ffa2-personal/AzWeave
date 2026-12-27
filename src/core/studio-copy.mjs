import {sha256} from './digest.mjs'
import {compareDesigns} from './semantic-diff.mjs'
import {readCopy} from './studio-origin.mjs'

const lines=text=>text.replace(/\r\n/g,'\n')
function overview({shapes,edges,services,boundaries,connections,decisions,questions}){
  const ids=(...lists)=>[...new Set(lists.flat().map(item=>item.id))].sort()
  const group=(main,...more)=>({added:ids(main.added),removed:ids(main.removed),changed:ids(main.changed,...more.map(s=>s.changed))})
  return {components:{...group(shapes,services,boundaries),renamed:shapes.renamed},connections:group(edges,connections),
    decisions:group(decisions),questions:group(questions)}
}
const states={
  identical:'The copy matches the saved design. There is nothing to save.',
  'studio-changed':'Only the Studio copy changed. It can replace the saved design once the user agrees.',
  'saved-changed':'Only the saved design changed since the copy was opened. There is nothing to bring back.',
  'both-changed':'Both copies changed since the design was opened in Studio, so nothing was saved. Show the differences and ask which edits to keep. Merge them into the saved design with update_diagram, or keep the copy as a new file with create_diagram.',
  unknown:'This copy does not say which saved version it came from, so edits to the saved design could be lost and nothing was saved. Pass openedRevision if open_in_studio returned it. Otherwise show the differences and ask which edits to keep.'
}
// saved: {name,text,revision,format}. The changes run from the saved design to
// the copy, so with both changed they include the saved design's own edits.
export async function compareCopy(saved,source,openedRevision){
  const {text:plain,origin}=readCopy(source)
  // Studio edits with \n alone. Keep the saved file's line breaks.
  const text=/\r\n/.test(saved.text)&&!/(^|[^\r])\n/.test(saved.text)?lines(plain).replaceAll('\n','\r\n'):plain
  const opened=origin?.revision??openedRevision
  const state=lines(text)===lines(saved.text)?'identical':!opened?'unknown':opened===saved.revision?'studio-changed':
    [plain,text].some(version=>sha256(version)===opened)?'saved-changed':'both-changed'
  const {summary,changes,storyChanged,warnings}=await compareDesigns(saved,{text,format:saved.format})
  // Revisions identify content. Two independently named designs can share one.
  const mismatch=origin&&origin.name!==saved.name
  const message=mismatch
    ? `This copy was opened from ${origin.name}. It cannot replace ${saved.name}. Compare it with the original or keep it as a new design.`
    : states[state]
  if(state!=='identical'&&!summary.length)
    warnings.push({side:'after',message:'Source changed outside the summary. Review the source differences locally before saving, including comments and layout.'})
  if(mismatch)warnings.push({side:'after',message})
  return {text,result:{name:saved.name,state,canSave:!mismatch&&state==='studio-changed',message,revision:saved.revision,
    overview:overview(changes),summary,storyChanged,warnings,
    ...(state!=='identical'&&{note:'Comments, boards, layout and styling can also differ and are not listed. Documentation attached in Studio is not part of the file.'})}}
}
