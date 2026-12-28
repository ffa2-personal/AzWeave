// Run without arguments for a blank reviewer worksheet. Never score missing observations.
// AzWeave competes on architectural intelligence, not diagram polish: see the weights
// and their reasons in docs/specs/AW-50-benchmark.md#record-and-score.
// Optional per row: run (whole number from 1, default 1) to repeat a case, and
// conditions ({model, client, date}) so a lead under different models is not counted.
import {readFileSync, realpathSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

// Percent of the total. Visual quality needs only to pass the presentable gate.
export const weights = {correctness:20, discovery:20, decisions:15, change:15, handoff:15, efficiency:10, visual:5}
export const pillars = {Design:['correctness','visual'], Decide:['discovery','decisions','change'],
  Deliver:['handoff'], Agent:['efficiency']}
export const cases = ['web','fabric','foundry']
export const tools = ['Azure MCP + Copilot','Azure Diagram Builder','Architects Time Saver','Eraser','AzWeave']
export const gates = ['mandatory','contradictions','unaffected','independentHandoff','presentable']
const retired = ['speed','presentation','traceability','portability']
const capabilities = Object.keys(weights)
const blank = keys => Object.fromEntries(keys.map(k => [k,null]))
const filled = v => typeof v === 'string' && v.trim() !== ''
// The first useful recommendation must arrive in time: efficiency cannot beat the clock.
const timeCap = seconds => seconds <= 600 ? 4 : seconds <= 900 ? 2 : 0
const median = values => {
  const s = [...values].sort((a,b) => a - b), mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

export const blankWorksheet = () => tools.flatMap(tool => cases.map(scenario => ({tool,scenario,version:'',
  reviewer:'',evidence:'',seconds:null,ratings:blank(capabilities),gates:blank(gates)})))

// The worksheet keeps the original names: a misspelt or padded name is refused, never trimmed or dropped.
function checkName(kind, value, known, row) {
  if (known.includes(value)) return
  const near = typeof value === 'string' && known.find(k => k === value.trim())
  throw Error(`Row ${row}: ` + (near ? `${kind} name ${JSON.stringify(value)} has surrounding whitespace. Use ${JSON.stringify(near)}`
    : `unknown ${kind} ${JSON.stringify(value)}. Use one of: ${known.join(', ')}`))
}

// One observed run of one case: weighted points out of 400 for each capability, and the gates it failed.
function scoreRun(r, key) {
  for (const field of ['version','reviewer','evidence'])
    if (!filled(r[field])) throw Error(`Missing observations: ${key} needs ${field} as text`)
  if (!Number.isFinite(r.seconds) || r.seconds < 0) throw Error(`Missing observations: ${key} needs elapsed seconds`)
  const unset = gates.find(k => typeof r.gates?.[k] !== 'boolean')
  if (unset) throw Error(`Missing observations: ${key} needs gate ${unset} as true or false`)
  const earned = {}
  for (const [k,w] of Object.entries(weights)) {
    const rating = r.ratings?.[k]
    if (!Number.isInteger(rating) || rating < 0 || rating > 4) throw Error(key+' invalid rating '+k)
    earned[k] = w * (k === 'efficiency' ? Math.min(rating, timeCap(r.seconds)) : rating)
  }
  const failed = [...gates.filter(k => !r.gates[k]), ...(r.seconds <= 600 ? [] : ['tenMinutes'])]
  return {earned, failed}
}

// Tests conducted under different models cannot be ranked against each other.
function compareConditions(rows) {
  const recorded = rows.filter(r => r.conditions !== undefined && r.conditions !== null)
  const differing = {}
  for (const key of new Set(recorded.flatMap(r => Object.keys(r.conditions)))) {
    const byValue = {}
    for (const r of recorded) if (key in r.conditions) (byValue[String(r.conditions[key])] ??= new Set()).add(r.tool)
    if (Object.keys(byValue).length > 1)
      differing[key] = Object.fromEntries(Object.entries(byValue).map(([v,names]) => [v,[...names]]))
  }
  const withModel = recorded.filter(r => 'model' in r.conditions).length
  return {conditions: !recorded.length ? 'unrecorded' : recorded.length < rows.length ? 'partly recorded' : 'recorded',
    comparable: differing.model ? false : withModel === rows.length && rows.length ? true : null, differingConditions: differing}
}

export function scoreWorksheet(data) {
  if (!Array.isArray(data)) throw Error('Expected the worksheet rows')
  if (data.some(r => retired.some(k => r?.ratings && k in r.ratings)))
    throw Error('This worksheet uses the retired weights. Generate a new one and rate it again.')
  data.forEach((r,i) => {
    if (r === null || typeof r !== 'object' || Array.isArray(r)) throw Error(`Row ${i + 1}: expected a worksheet row`)
    checkName('tool', r.tool, tools, i + 1)
    checkName('scenario', r.scenario, cases, i + 1)
    if (r.run !== undefined && !(Number.isInteger(r.run) && r.run >= 1))
      throw Error(`${r.tool}/${r.scenario}: run must be a whole number from 1, not ${JSON.stringify(r.run)}`)
    const c = r.conditions
    if (c !== undefined && c !== null && (typeof c !== 'object' || Array.isArray(c) || ('model' in c && !filled(c.model))))
      throw Error(`${r.tool}/${r.scenario}: conditions must be an object, with model as text when given`)
  })
  // A product nobody could try is reported untested, never scored as zero.
  // It needs no rows, or one row per case with its reason in untested.
  const untested = {}
  for (const tool of tools) {
    const own = data.filter(r => r.tool === tool), reasons = own.map(r => typeof r.untested === 'string' && r.untested.trim())
    if (!own.length) untested[tool] = 'No observations'
    else if (reasons.some(Boolean)) {
      const missing = cases.find(scenario => !own.some(r => r.scenario === scenario && filled(r.untested)))
      if (own.length !== cases.length || missing) throw Error('Mark every case untested or none: '+tool+'/'+(missing ?? 'duplicate'))
      untested[tool] = reasons[0]
    }
  }
  if (untested.AzWeave) throw Error('AzWeave must be observed in every case')

  const scored = data.filter(r => !untested[r.tool])
  const failedGates = {}, runsPerCase = {}, range = {}
  const results = tools.filter(tool => !untested[tool]).map(tool => {
    // Per case: the median over its runs. A single run is its own median.
    const total = keys => (pick, runs) => pick(runs.map(run => keys.reduce((sum,k) => sum + run.earned[k], 0)))
    const perCase = cases.map(scenario => {
      const rows = scored.filter(r => r.tool === tool && r.scenario === scenario), key = tool + '/' + scenario
      if (!rows.length) throw Error('Missing observations: '+key)
      const numbers = rows.map(r => r.run ?? 1)
      const twice = numbers.find((n,i) => numbers.indexOf(n) !== i)
      if (twice) throw Error(`Duplicate observation: ${key} run ${twice}`)
      return rows.map(r => {
        const run = scoreRun(r, numbers.length > 1 ? `${key} run ${r.run ?? 1}` : key)
        if (run.failed.length) (failedGates[tool] ??= []).push({scenario, run: r.run ?? 1, gates: run.failed})
        return run
      })
    })
    // Each case is worth 100 points: 4 is the top rating, so divide by 4 per case.
    const share = (keys, pick = median) => perCase.reduce((sum,runs) => sum + total(keys)(pick, runs), 0) / (4 * cases.length)
    runsPerCase[tool] = Object.fromEntries(cases.map((scenario,i) => [scenario, perCase[i].length]))
    // The lowest and highest total the recorded runs allow, taking each case's worst or best run.
    range[tool] = {min: share(capabilities, v => Math.min(...v)), max: share(capabilities, v => Math.max(...v))}
    return {tool, points: share(capabilities),
      ...Object.fromEntries(Object.entries(pillars).map(([name,keys]) => [name, share(keys)])), passed: !failedGates[tool]}
  })
  const az = results.at(-1), rivals = results.slice(0,-1)
  // Without a tested rival there is nothing to lead.
  const best = rivals.length ? Math.max(...rivals.map(x => x.points)) : null
  const margin = rivals.length ? az.points - best : null
  const compared = compareConditions(scored)
  const counts = Object.values(runsPerCase).flatMap(Object.values)
  const summary = {marginInPercentagePoints: margin,
    meetsTarget: margin !== null && az.passed && margin >= 15 && compared.comparable !== false,
    points: Object.fromEntries(results.map(x => [x.tool,x.points])), untested,
    strongestRivals: rivals.filter(x => x.points === best).map(x => x.tool), failedGates, ...compared,
    runsPerCase, fewestRuns: Math.min(...counts), range,
    unevenRuns: Object.keys(runsPerCase).filter(tool => new Set(Object.values(runsPerCase[tool])).size > 1)}
  return {results, summary}
}

const isMain = () => {
  try { return pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url } catch { return false }
}
if (isMain()) {
  const path = process.argv[2]
  if (!path) console.log(JSON.stringify(blankWorksheet(),null,2))
  else {
    const {results, summary} = scoreWorksheet(JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,'')))
    console.table(results)
    console.log(JSON.stringify(summary))
  }
}
