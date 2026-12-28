// Benchmark integrity: what the competitive scorer must refuse or report so a ranking
// cannot rest on a typo, a missing observation or an unfair comparison.
// Rules and the behaviour before each was enforced: test/fixtures/evaluation/integrity/README.md
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {blankWorksheet,scoreWorksheet,tools,cases} from '../scripts/aw50-score.mjs'

const script=join(import.meta.dirname,'..','scripts','aw50-score.mjs')
const rivals=tools.filter(tool=>tool!=='AzWeave')
// Every row observed in 300 seconds with all gates passed. Rivals rate 2 on discovery,
// decisions, change and handoff and 4 elsewhere: 270 of 400 weighted points per case, 67.5.
// AzWeave rates 3 on visual and 4 elsewhere: 395 of 400, 98.75. The lead is 31.25.
const weaker=['discovery','decisions','change','handoff']
const filled=()=>blankWorksheet().map(row=>({...row,version:'1',reviewer:'R1',evidence:'notes/'+row.scenario,seconds:300,
  ratings:Object.fromEntries(Object.keys(row.ratings).map(k=>[k,row.tool==='AzWeave'?(k==='visual'?3:4):(weaker.includes(k)?2:4)])),
  gates:Object.fromEntries(Object.keys(row.gates).map(k=>[k,true]))}))
const where=(rows,match,change)=>rows.map(row=>Object.entries(match).every(([k,v])=>row[k]===v)?change(row):row)
const rate=(row,value)=>({...row,ratings:Object.fromEntries(Object.keys(row.ratings).map(k=>[k,value]))})
const summary=rows=>scoreWorksheet(rows).summary
const cli=(t,rows)=>{
  const dir=mkdtempSync(join(tmpdir(),'aw50-integrity-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'round.json')
  writeFileSync(path,JSON.stringify(rows))
  return spawnSync(process.execPath,[script,path],{encoding:'utf8'})
}

// 1. Names
test('a misspelt tool name is refused by name instead of being dropped from the ranking',()=>{
  assert.throws(()=>scoreWorksheet(where(filled(),{tool:'Eraser'},row=>({...row,tool:'Erasr'}))),/unknown tool "Erasr"/)
})

test('rows for an unlisted tool beside a complete worksheet are refused, not ignored',()=>{
  const extra=filled().filter(row=>row.tool==='Eraser').map(row=>({...row,tool:'Lucidchart'}))
  assert.throws(()=>scoreWorksheet([...filled(),...extra]),/unknown tool "Lucidchart"/)
})

test('a tool name with trailing whitespace is refused and the exact name is given',()=>{
  assert.throws(()=>scoreWorksheet(where(filled(),{tool:'AzWeave'},row=>({...row,tool:'AzWeave '}))),
    /tool name "AzWeave " has surrounding whitespace\. Use "AzWeave"/)
})

test('a rival name with leading whitespace is refused instead of the rival being reported untested',()=>{
  assert.throws(()=>scoreWorksheet(where(filled(),{tool:'Eraser'},row=>({...row,tool:' Eraser'}))),
    /tool name " Eraser" has surrounding whitespace\. Use "Eraser"/)
})

test('an unknown scenario name is refused by name instead of its row being ignored',()=>{
  assert.throws(()=>scoreWorksheet([...filled(),{...filled()[0],scenario:'webb'}]),/unknown scenario "webb"/)
})

test('a scenario name with surrounding whitespace is refused and the exact name is given',()=>{
  assert.throws(()=>scoreWorksheet(where(filled(),{tool:'Eraser',scenario:'web'},row=>({...row,scenario:'web '}))),
    /scenario name "web " has surrounding whitespace\. Use "web"/)
})

test('a row without a tool name is refused',()=>{
  const [first,...rest]=filled()
  assert.throws(()=>scoreWorksheet([{...first,tool:undefined},...rest]),/Row 1: unknown tool/)
})

// 2. Duplicates
test('the same tool, scenario and run recorded twice is refused as a duplicate',()=>{
  const rows=filled()
  assert.throws(()=>scoreWorksheet([...rows,rows.find(row=>row.tool==='Eraser'&&row.scenario==='web')]),
    /Duplicate observation: Eraser\/web run 1/)
})

test('the same run number recorded twice among repeated runs is refused',()=>{
  const again=filled().filter(row=>row.tool==='Eraser'&&row.scenario==='fabric').map(row=>({...row,run:2}))
  assert.throws(()=>scoreWorksheet([...filled(),...again,...again]),/Duplicate observation: Eraser\/fabric run 2/)
})

test('a duplicated untested row is refused',()=>{
  const marks=['web','web','fabric','foundry'].map(scenario=>({tool:'Eraser',scenario,untested:'No account'}))
  assert.throws(()=>scoreWorksheet([...filled().filter(row=>row.tool!=='Eraser'),...marks]),/Eraser\/duplicate/)
})

// 3. Missing scenarios
test('a rival observed in two of the three scenarios is refused, naming the missing one',()=>{
  assert.throws(()=>scoreWorksheet(filled().filter(row=>!(row.tool==='Eraser'&&row.scenario==='fabric'))),
    /Missing observations: Eraser\/fabric/)
})

test('AzWeave missing a scenario is refused, naming the missing one',()=>{
  assert.throws(()=>scoreWorksheet(filled().filter(row=>!(row.tool==='AzWeave'&&row.scenario==='foundry'))),
    /Missing observations: AzWeave\/foundry/)
})

test('a rival marked untested in one scenario and observed in the others is refused',()=>{
  const rows=where(filled(),{tool:'Eraser',scenario:'web'},row=>({tool:row.tool,scenario:row.scenario,untested:'Timed out'}))
  assert.throws(()=>scoreWorksheet(rows),/Mark every case untested or none: Eraser\/fabric/)
})

// 4. Evidence
for (const [label,field,value] of [['blank evidence','evidence','   '],['evidence that is not text','evidence',42],
  ['a missing evidence path','evidence',undefined],['a blank version','version',''],['a blank reviewer','reviewer',' '],
  ['a reviewer that is not text','reviewer',null]])
  test(`${label} is refused, naming the row and the field`,()=>{
    assert.throws(()=>scoreWorksheet(where(filled(),{tool:'Eraser',scenario:'web'},row=>({...row,[field]:value}))),
      new RegExp(`Eraser/web needs ${field} as text`))
  })

test('a gate left unanswered is refused instead of counting as passed or failed',()=>{
  const rows=where(filled(),{tool:'AzWeave',scenario:'web'},row=>({...row,gates:{...row.gates,presentable:null}}))
  assert.throws(()=>scoreWorksheet(rows),/AzWeave\/web needs gate presentable/)
})

test('a missing elapsed time is refused instead of being scored as zero seconds',()=>{
  assert.throws(()=>scoreWorksheet(where(filled(),{tool:'Eraser',scenario:'web'},row=>({...row,seconds:null}))),
    /Eraser\/web needs elapsed seconds/)
})

// 5. Ties
test('AzWeave tied with the strongest rival has a margin of zero and misses the target',()=>{
  const rows=filled().map(row=>row.tool==='AzWeave'||row.tool==='Eraser'?rate(row,4):row)
  const result=summary(rows)
  assert.deepEqual([result.points.AzWeave,result.points.Eraser],[100,100])
  assert.deepEqual([result.marginInPercentagePoints,result.meetsTarget,result.strongestRivals],[0,false,['Eraser']])
})

test('two rivals tied for strongest are both named and the margin is measured against their score',()=>{
  // Rated 3 throughout: 300 of 400 per case, 75 points. AzWeave leads by 23.75.
  const rows=filled().map(row=>row.tool==='Eraser'||row.tool==='Azure MCP + Copilot'?rate(row,3):row)
  const result=summary(rows)
  assert.deepEqual(result.strongestRivals,['Azure MCP + Copilot','Eraser'])
  assert.deepEqual([result.marginInPercentagePoints,result.meetsTarget],[23.75,true])
})

test('a lead just under 15 points misses the target and a lead of exactly 15 meets it',()=>{
  // AzWeave at 100. Eraser rated 4 on correctness and discovery and 3 elsewhere: 340 of 400, 85 points.
  // Raising its visual rating to 4 in one case adds 5 of 1200 weighted points and narrows the lead.
  const rival=k=>['correctness','discovery'].includes(k)?4:3
  const at15=filled().map(row=>row.tool==='AzWeave'?rate(row,4):row.tool==='Eraser'?
    {...row,ratings:Object.fromEntries(Object.keys(row.ratings).map(k=>[k,rival(k)]))}:row)
  assert.deepEqual([summary(at15).points.Eraser,summary(at15).marginInPercentagePoints,summary(at15).meetsTarget],[85,15,true])
  const under=where(at15,{tool:'Eraser',scenario:'web'},row=>({...row,ratings:{...row.ratings,visual:4}}))
  assert.ok(summary(under).marginInPercentagePoints<15)
  assert.equal(summary(under).meetsTarget,false)
})

// 6. No competitor available
test('with every competitor marked unavailable there is no margin, no target and each reason is listed',()=>{
  const rows=filled().map(row=>row.tool==='AzWeave'?row:{tool:row.tool,scenario:row.scenario,untested:'Unavailable: '+row.tool})
  const result=summary(rows)
  assert.deepEqual([result.marginInPercentagePoints,result.meetsTarget,result.strongestRivals],[null,false,[]])
  assert.deepEqual(result.untested,Object.fromEntries(rivals.map(tool=>[tool,'Unavailable: '+tool])))
  assert.deepEqual(Object.keys(result.points),['AzWeave'])
})

test('an unavailable competitor is never given a score of zero',()=>{
  const result=summary(filled().filter(row=>row.tool==='AzWeave'||row.tool==='Eraser'))
  assert.deepEqual(Object.keys(result.points),['Eraser','AzWeave'])
  assert.deepEqual(Object.keys(result.untested),rivals.filter(tool=>tool!=='Eraser'))
  assert.deepEqual(Object.keys(result.range),['Eraser','AzWeave'])
})

// 7. Gates
test('failed mandatory gates miss the target despite a 31-point lead, and the summary names them',()=>{
  const rows=where(filled(),{tool:'AzWeave',scenario:'fabric'},row=>({...row,gates:{...row.gates,mandatory:false,independentHandoff:false}}))
  const result=summary(rows)
  assert.deepEqual([result.marginInPercentagePoints,result.meetsTarget],[31.25,false])
  assert.deepEqual(result.failedGates,{AzWeave:[{scenario:'fabric',run:1,gates:['mandatory','independentHandoff']}]})
})

test('a recommendation after ten minutes is reported as the failed tenMinutes gate',()=>{
  const result=summary(where(filled(),{tool:'AzWeave',scenario:'web'},row=>({...row,seconds:601})))
  assert.equal(result.meetsTarget,false)
  assert.deepEqual(result.failedGates,{AzWeave:[{scenario:'web',run:1,gates:['tenMinutes']}]})
})

test('a rival failing a gate is reported but does not stop AzWeave meeting the target',()=>{
  const result=summary(where(filled(),{tool:'Eraser',scenario:'web'},row=>({...row,gates:{...row.gates,presentable:false}})))
  assert.equal(result.meetsTarget,true)
  assert.deepEqual(result.failedGates,{Eraser:[{scenario:'web',run:1,gates:['presentable']}]})
})

test('with every gate passed no failed gates are reported',()=>{
  assert.deepEqual(summary(filled()).failedGates,{})
})

// 8. Test conditions
const underModels=model=>filled().map(row=>({...row,conditions:{model:model(row),client:'Claude Code',date:'2026-12-27'}}))

test('a lead measured under different models is reported as not comparable and misses the target',()=>{
  const result=summary(underModels(row=>row.tool==='AzWeave'?'model-a':'model-b'))
  assert.deepEqual([result.marginInPercentagePoints,result.comparable,result.meetsTarget],[31.25,false,false])
  assert.deepEqual(result.differingConditions,{model:{'model-b':rivals,'model-a':['AzWeave']}})
})

test('one tool measured under two models across its scenarios is reported as not comparable',()=>{
  const result=summary(underModels(row=>row.tool==='AzWeave'&&row.scenario==='web'?'model-b':'model-a'))
  assert.deepEqual([result.comparable,result.meetsTarget],[false,false])
  assert.deepEqual(result.differingConditions.model,{'model-a':tools,'model-b':['AzWeave']})
})

test('the same model recorded on every row is comparable and the lead meets the target',()=>{
  const result=summary(underModels(()=>'model-a'))
  assert.deepEqual([result.conditions,result.comparable,result.differingConditions,result.meetsTarget],['recorded',true,{},true])
})

test('a worksheet without conditions scores as before and says conditions were unrecorded',()=>{
  const result=summary(filled())
  assert.deepEqual([result.conditions,result.comparable,result.marginInPercentagePoints,result.meetsTarget],['unrecorded',null,31.25,true])
})

test('conditions recorded on some rows only are reported as partly recorded, not as comparable',()=>{
  const rows=where(filled(),{tool:'AzWeave'},row=>({...row,conditions:{model:'model-a'}}))
  const result=summary(rows)
  assert.deepEqual([result.conditions,result.comparable],['partly recorded',null])
})

test('a different client or date is listed but only a different model blocks the target',()=>{
  const rows=underModels(()=>'model-a').map(row=>row.tool==='Eraser'?{...row,conditions:{...row.conditions,client:'Eraser agent',date:'2026-12-20'}}:row)
  const result=summary(rows)
  assert.deepEqual([result.comparable,result.meetsTarget],[true,true])
  assert.deepEqual(Object.keys(result.differingConditions),['client','date'])
  assert.deepEqual(result.differingConditions.client,{'Claude Code':rivals.filter(tool=>tool!=='Eraser').concat('AzWeave'),'Eraser agent':['Eraser']})
})

test('conditions that are not an object, or a blank model, are refused',()=>{
  assert.throws(()=>scoreWorksheet(where(filled(),{tool:'Eraser',scenario:'web'},row=>({...row,conditions:'model-a'}))),/Eraser\/web: conditions/)
  assert.throws(()=>scoreWorksheet(where(filled(),{tool:'Eraser',scenario:'web'},row=>({...row,conditions:{model:' '}}))),/Eraser\/web: conditions/)
})

// 9. Repeated runs
const runs=(rows,match,ratings)=>rows.flatMap(row=>Object.entries(match).every(([k,v])=>row[k]===v)?
  ratings.map((value,i)=>({...rate(row,value),run:i+1})):[row])

test('a single-run worksheet reports one run per case and a range equal to its points',()=>{
  const result=summary(filled())
  assert.deepEqual(result.runsPerCase.AzWeave,{web:1,fabric:1,foundry:1})
  assert.deepEqual([result.fewestRuns,result.unevenRuns],[1,[]])
  assert.deepEqual(result.range.AzWeave,{min:98.75,max:98.75})
  assert.deepEqual(result.points,Object.fromEntries(tools.map(tool=>[tool,tool==='AzWeave'?98.75:67.5])))
})

test('three runs of a case count its median points, not the best or the mean',()=>{
  // Eraser/web rated 1, 2 and 4 throughout: 25, 50 and 100 points. Median 50, mean 58.3.
  // Its other two cases stay at 67.5, so the total is (50 + 67.5 + 67.5) / 3.
  const result=summary(runs(filled(),{tool:'Eraser',scenario:'web'},[4,1,2]))
  assert.equal(result.points.Eraser,(200+270+270)/12)
  assert.deepEqual(result.range.Eraser,{min:(100+270+270)/12,max:(400+270+270)/12})
  assert.deepEqual(result.runsPerCase.Eraser,{web:3,fabric:1,foundry:1})
})

test('two runs of a case count the midpoint of the two',()=>{
  const result=summary(runs(filled(),{tool:'Eraser',scenario:'web'},[2,4]))
  assert.equal(result.points.Eraser,(300+270+270)/12)
})

test('a rival whose best run beats AzWeave does not win on that run alone',()=>{
  // Every Eraser case rated 0, 0 and 4 throughout: median 0 points, best run 100.
  const rows=cases.reduce((all,scenario)=>runs(all,{tool:'Eraser',scenario},[0,4,0]),filled())
  const result=summary(rows)
  assert.deepEqual([result.points.Eraser,result.range.Eraser],[0,{min:0,max:100}])
  assert.deepEqual([result.strongestRivals.includes('Eraser'),result.marginInPercentagePoints],[false,31.25])
})

test('a gate failed in one of three runs fails the tool and names the run',()=>{
  const rows=runs(filled(),{tool:'AzWeave',scenario:'web'},[4,4,4])
    .map(row=>row.tool==='AzWeave'&&row.scenario==='web'&&row.run===2?{...row,gates:{...row.gates,contradictions:false}}:row)
  const result=summary(rows)
  assert.equal(result.meetsTarget,false)
  assert.deepEqual(result.failedGates,{AzWeave:[{scenario:'web',run:2,gates:['contradictions']}]})
})

test('each run is capped by its own elapsed time',()=>{
  // Run 2 took 700 seconds: efficiency capped at 2, 380 of 400. Runs 1 and 3 keep 400. Median 400.
  const rows=runs(filled(),{tool:'AzWeave',scenario:'web'},[4,4,4]).map(row=>row.run===2?{...row,seconds:700}:row)
  const result=summary(rows)
  assert.deepEqual(result.range.AzWeave,{min:(380+395+395)/12,max:(400+395+395)/12})
  assert.equal(result.points.AzWeave,(400+395+395)/12)
  assert.deepEqual(result.failedGates.AzWeave,[{scenario:'web',run:2,gates:['tenMinutes']}])
})

test('a tool with different run counts across scenarios is scored and reported as uneven',()=>{
  const result=summary(runs(filled(),{tool:'Eraser',scenario:'web'},[2,2,2]))
  assert.deepEqual([result.unevenRuns,result.fewestRuns],[['Eraser'],1])
})

test('three runs of every case report three as the fewest runs and the same totals as one run',()=>{
  const rows=[1,2,3].flatMap(run=>filled().map(row=>({...row,run})))
  const result=summary(rows)
  assert.deepEqual([result.fewestRuns,result.unevenRuns,result.marginInPercentagePoints,result.meetsTarget],[3,[],31.25,true])
  assert.deepEqual(result.runsPerCase.AzWeave,{web:3,fabric:3,foundry:3})
})

test('a missing evidence path in a later run is refused, naming the run',()=>{
  const rows=runs(filled(),{tool:'Eraser',scenario:'web'},[2,2,2]).map(row=>row.run===3?{...row,evidence:''}:row)
  assert.throws(()=>scoreWorksheet(rows),/Eraser\/web run 3 needs evidence as text/)
})

test('a run number that is not a whole number from 1 is refused',()=>{
  for (const run of [0,1.5,'2',null])
    assert.throws(()=>scoreWorksheet(where(filled(),{tool:'Eraser',scenario:'web'},row=>({...row,run}))),/Eraser\/web: run must be a whole number/)
})

// Scorer as a module and as a script
test('scoring does not change the worksheet rows it is given',()=>{
  const rows=filled(), before=JSON.stringify(rows)
  scoreWorksheet(rows)
  assert.equal(JSON.stringify(rows),before)
})

test('importing the scorer prints nothing and the blank worksheet has no filled observation',()=>{
  const run=spawnSync(process.execPath,['--input-type=module','-e',`await import(${JSON.stringify(new URL('../scripts/aw50-score.mjs',import.meta.url).href)})`],{encoding:'utf8'})
  assert.deepEqual([run.status,run.stdout],[0,''])
  for (const row of blankWorksheet()) {
    assert.deepEqual([row.version,row.reviewer,row.evidence,row.seconds],['','','',null])
    assert.ok([...Object.values(row.ratings),...Object.values(row.gates)].every(value=>value===null))
  }
  assert.throws(()=>scoreWorksheet(blankWorksheet()),/Missing observations/)
})

test('the script exits with an error naming a padded tool name',t=>{
  const run=cli(t,where(filled(),{tool:'AzWeave'},row=>({...row,tool:'AzWeave '})))
  assert.notEqual(run.status,0)
  assert.match(run.stderr,/tool name "AzWeave " has surrounding whitespace/)
  assert.equal(run.stdout,'')
})

test('the script prints the same summary the module returns',t=>{
  const rows=runs(filled(),{tool:'Eraser',scenario:'web'},[4,1,2])
  const run=cli(t,rows)
  assert.equal(run.status,0)
  assert.deepEqual(JSON.parse(run.stdout.trim().split('\n').at(-1)),JSON.parse(JSON.stringify(summary(rows))))
})
