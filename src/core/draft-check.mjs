// One short answer about a draft: does it cover the dependency map, what blocks
// it, what to ask first and does the drawing read well. Evidence stays in
// compile_azweave, review_design and check_layout.
import {inspect,withCoverage} from './inspect.mjs'
import {checkLayout} from './visual-edits.mjs'
import {review} from '../intelligence/intelligence.mjs'
import {summarize,itemRef} from '../intelligence/priorities.mjs'

const kinds={missing_expected_node:'missing-component',missing_expected_edge:'missing-connection'}
const shown=5

export async function checkDraft({text,format,candidates},map={}){
  const compiled=withCoverage(await inspect(text,{format,...map}),map)
  const {endReplyWith,endReplyNote,conflicts,ask,items,forCustomer,forUs,agreed,proposed,settled,outsideDependencyRules,notChecked}=summarize(await review(text,{format}))
  const {issues,total,crossingTotal,notes}=await checkLayout({text,format,candidates})
  const blockers=[...compiled.warnings.filter(w=>kinds[w.code]).map(({code,id,message})=>({kind:kinds[code],id,message})),
    ...conflicts.map(({rule,title,ids})=>({kind:'conflict',id:rule,message:title,ids}))]
  const undeclared=compiled.warnings.some(w=>w.code==='undeclared_service')
  const status=blockers.length?'blocked':items.length||total||undeclared||compiled.coverage==='unknown'?'open-items':'no-open-items'
  const steps=[undeclared&&'Declare the services named in warnings, so they show their icons and review covers them, and check again.',
    blockers.length&&'Correct the blockers and check again.',
    compiled.coverage==='unknown'&&'Supply expectedNodes and expectedEdges from a dependency map prepared independently of this draft, or tell the user that the connections were not checked.',
    total&&'Fix the layout issues that hurt reading.',ask&&'End the reply with the question for the customer.'].filter(Boolean)
  return {...(endReplyWith&&{endReplyWith,endReplyNote}),status,blockers,next:steps.join(' ')||'Nothing is open in these checks. This is not an approval.',
    coverage:compiled.coverage,ask:ask&&{ref:itemRef(ask),question:ask.question,why:ask.why},forCustomer,forUs,agreed,proposed,...(settled&&{settled}),
    warnings:compiled.warnings.filter(w=>!kinds[w.code]),
    layout:{total,crossings:crossingTotal,issues:issues.slice(0,shown).map(({kind,message,action})=>({kind,message,...(action&&{action})})),
      ...(total>shown&&{more:total-shown}),...(notes?.length&&{notes})},
    shapes:compiled.shapes.length,connections:compiled.edges.length,outsideDependencyRules,
    notChecked:[...notChecked.filter(line=>!line.startsWith('Layout')),...(compiled.boards?.length?['Boards: this covers the base diagram. Pass a board to check_layout.']:[])],
    scope:compiled.scope,more:'Evidence for one item: review_design with finding: "<rule>". Shape and edge IDs: compile_azweave or validate_d2. Every layout issue and its fix: check_layout.'}
}
