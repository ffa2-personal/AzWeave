// Run without arguments for a blank reviewer worksheet. Never score missing observations.
import {readFileSync} from 'node:fs'
const weights = {speed:10, discovery:15, correctness:15, presentation:10,
  traceability:15, change:15, handoff:15, portability:5}
const cases = ['web','fabric','foundry']
const tools = ['Azure MCP + Copilot','Azure Diagram Builder','Architects Time Saver','Eraser','AzWeave']
const blank = keys => Object.fromEntries(keys.map(k => [k,null]))
const gates = ['mandatory','contradictions','unaffected','independentHandoff']
const rows = tools.flatMap(tool => cases.map(scenario => ({tool,scenario,version:'',
  reviewer:'',evidence:'',seconds:null,ratings:blank(Object.keys(weights).slice(1)),gates:blank(gates)})))
const path = process.argv[2]
if (!path) console.log(JSON.stringify(rows,null,2))
else {
  const data = JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
  if (!Array.isArray(data)) throw Error('Expected the worksheet rows')
  // A product nobody could try is reported untested, never scored as zero.
  // It needs no rows, or one row per case with its reason in untested.
  const untested = {}
  for (const tool of tools) {
    const own = data.filter(r => r.tool === tool), reasons = own.map(r => typeof r.untested === 'string' && r.untested.trim())
    if (!own.length) untested[tool] = 'No observations'
    else if (reasons.some(Boolean)) {
      const missing = cases.find(scenario => !own.some(r => r.scenario === scenario && r.untested?.trim()))
      if (own.length !== cases.length || missing) throw Error('Mark every case untested or none: '+tool+'/'+(missing ?? 'duplicate'))
      untested[tool] = reasons[0]
    }
  }
  if (untested.AzWeave) throw Error('AzWeave must be observed in every case')
  const results = tools.filter(tool => !untested[tool]).map(tool => {
    let total = 0, pair = 0, passed = true
    for (const scenario of cases) {
      const matches = data.filter(r => r.tool === tool && r.scenario === scenario)
      const r = matches[0], key = tool + '/' + scenario
      if (matches.length !== 1 || ![r.version,r.reviewer,r.evidence].every(v => typeof v === 'string' && v.trim())
          || !Number.isFinite(r.seconds) || r.seconds < 0
          || !gates.every(k => typeof r.gates?.[k] === 'boolean')) throw Error('Missing observations or duplicate: '+key)
      passed &&= r.seconds <= 600 && gates.every(k => r.gates[k])
      for (const [k,w] of Object.entries(weights)) {
        const score = k === 'speed' ? (r.seconds <= 600 ? 4 : r.seconds <= 900 ? 2 : 0) : r.ratings?.[k]
        if (!Number.isInteger(score) || score < 0 || score > 4) throw Error(key+' invalid rating '+k)
        total += w * score
        if (k === 'change' || k === 'handoff') pair += score
      }
    }
    return {tool,points:total/12,changeAndHandoff:100*pair/24,passed}
  })
  console.table(results)
  const az = results.at(-1), rivals = results.slice(0,-1)
  // Without a tested rival there is nothing to lead.
  const margin = rivals.length ? az.changeAndHandoff - Math.max(...rivals.map(x=>x.changeAndHandoff)) : null
  console.log(JSON.stringify({marginInPercentagePoints:margin,meetsTarget:margin !== null && az.passed && margin >= 15,untested}))
}
