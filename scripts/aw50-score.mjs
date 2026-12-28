// Run without arguments for a blank reviewer worksheet. Never score missing observations.
// AzWeave competes on architectural intelligence, not diagram polish: see the weights
// and their reasons in docs/specs/AW-50-benchmark.md#record-and-score.
import {readFileSync} from 'node:fs'
// Percent of the total. Visual quality needs only to pass the presentable gate.
const weights = {correctness:20, discovery:20, decisions:15, change:15, handoff:15, efficiency:10, visual:5}
const pillars = {Design:['correctness','visual'], Decide:['discovery','decisions','change'],
  Deliver:['handoff'], Agent:['efficiency']}
const retired = ['speed','presentation','traceability','portability']
const cases = ['web','fabric','foundry']
const tools = ['Azure MCP + Copilot','Azure Diagram Builder','Architects Time Saver','Eraser','AzWeave']
const blank = keys => Object.fromEntries(keys.map(k => [k,null]))
const gates = ['mandatory','contradictions','unaffected','independentHandoff','presentable']
const rows = tools.flatMap(tool => cases.map(scenario => ({tool,scenario,version:'',
  reviewer:'',evidence:'',seconds:null,ratings:blank(Object.keys(weights)),gates:blank(gates)})))
// The first useful recommendation must arrive in time: efficiency cannot beat the clock.
const timeCap = seconds => seconds <= 600 ? 4 : seconds <= 900 ? 2 : 0
const path = process.argv[2]
if (!path) console.log(JSON.stringify(rows,null,2))
else {
  const data = JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
  if (!Array.isArray(data)) throw Error('Expected the worksheet rows')
  if (data.some(r => retired.some(k => r.ratings && k in r.ratings)))
    throw Error('This worksheet uses the retired weights. Generate a new one and rate it again.')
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
    const earned = Object.fromEntries(Object.keys(weights).map(k => [k,0]))
    let passed = true
    for (const scenario of cases) {
      const matches = data.filter(r => r.tool === tool && r.scenario === scenario)
      const r = matches[0], key = tool + '/' + scenario
      if (matches.length !== 1 || ![r.version,r.reviewer,r.evidence].every(v => typeof v === 'string' && v.trim())
          || !Number.isFinite(r.seconds) || r.seconds < 0
          || !gates.every(k => typeof r.gates?.[k] === 'boolean')) throw Error('Missing observations or duplicate: '+key)
      passed &&= r.seconds <= 600 && gates.every(k => r.gates[k])
      for (const [k,w] of Object.entries(weights)) {
        const rating = r.ratings?.[k]
        if (!Number.isInteger(rating) || rating < 0 || rating > 4) throw Error(key+' invalid rating '+k)
        earned[k] += w * (k === 'efficiency' ? Math.min(rating, timeCap(r.seconds)) : rating)
      }
    }
    // Each case is worth 100 points: 4 is the top rating, so divide by 4 per case.
    const share = keys => keys.reduce((sum,k) => sum + earned[k], 0) / (4 * cases.length)
    return {tool,points:share(Object.keys(weights)),
      ...Object.fromEntries(Object.entries(pillars).map(([name,keys]) => [name,share(keys)])),passed}
  })
  console.table(results)
  const az = results.at(-1), rivals = results.slice(0,-1)
  // Without a tested rival there is nothing to lead.
  const margin = rivals.length ? az.points - Math.max(...rivals.map(x => x.points)) : null
  console.log(JSON.stringify({marginInPercentagePoints:margin,meetsTarget:margin !== null && az.passed && margin >= 15,
    points:Object.fromEntries(results.map(x => [x.tool,x.points])),untested}))
}
