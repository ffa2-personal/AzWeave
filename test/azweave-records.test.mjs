import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {upsertRecord,removeRecord,nextRecordId} from '../src/core/azweave-records.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'

const example=name=>readFileSync(new URL(`../examples/${name}.azweave`,import.meta.url),'utf8')
const orders=example('Orders API'),recorded=example('Orders API decisions')
const changed=(a,b)=>{
  const x=a.split('\n'),y=b.split('\n')
  return {removed:x.filter(l=>!y.includes(l)),added:y.filter(l=>!x.includes(l))}
}
// Lines that differ at the same position, as [before,after].
const replaced=(a,b)=>{
  const x=a.split('\n'),y=b.split('\n')
  assert.equal(x.length,y.length)
  return x.flatMap((line,i)=>line===y[i]?[]:[[line,y[i]]])
}
const question={kind:'question',label:'Which database permissions does the managed identity need?',fields:{status:'open',on:'api -> db',rule:'managed-sql'}}
const block=`questions: {
  managed-sql: "Which database permissions does the managed identity need?" {
    status: open
    on: "api -> db"
    rule: managed-sql
  }
}
`

test('a first question on the 0.1 Orders API adds the map and upgrades the header, nothing else',()=>{
  const {text,id,upgraded,warnings}=upsertRecord(orders,{...question,base:'managed-sql'})
  assert.deepEqual([id,upgraded,warnings],['managed-sql',true,[]])
  const before=orders.split('\n'),after=text.split('\n')
  const at=after.indexOf('questions: {'),inserted=block.split('\n').length
  assert.equal(after[0],'# azweave: 0.2')
  assert.equal(before[0],'# azweave: 0.1')
  assert.equal(after.slice(at,at+inserted).join('\n'),block)
  assert.deepEqual([...after.slice(1,at),...after.slice(at+inserted)],before.slice(1))
  // After requirements, set off by one blank line on each side.
  assert.ok(text.includes(`  recovery-point: "15m"\n}\n\n${block}\napi: "Orders API" {`))
  const was=compileAzWeave(orders),now=compileAzWeave(text)
  assert.deepEqual(now.model.questions,[{id:'managed-sql',text:question.label,status:'open',on:{src:'api',dst:'db'},rule:'managed-sql',line:12}])
  const {questions,...model}=now.model
  assert.deepEqual(model,{...was.model,version:'0.2'})
  const drawn=source=>source.split('\n').slice(1).filter(Boolean)
  assert.deepEqual(drawn(now.text),drawn(was.text))
})

test('a missing map goes after decisions or requirements, else after the header and leading comments',()=>{
  const add=(text,kind='question')=>upsertRecord(text,{kind,id:'x',label:'T',fields:{status:kind==='question'?'open':'proposed'}})
  const headerless=add('a -> b\n')
  assert.equal(headerless.text,'# azweave: 0.2\nquestions: {\n  x: T {\n    status: open\n  }\n}\n\na -> b\n')
  assert.equal(headerless.upgraded,true)
  const commented=add('# azweave: 0.2\n# Workshop notes\n\n# @layout elk\na -> b')
  assert.equal(commented.text,'# azweave: 0.2\n# Workshop notes\n\nquestions: {\n  x: T {\n    status: open\n  }\n}\n\n# @layout elk\na -> b')
  assert.equal(commented.upgraded,false)
  assert.equal(add('# azweave: 0.1').text,'# azweave: 0.2\nquestions: {\n  x: T {\n    status: open\n  }\n}\n')
  assert.equal(add('#azweave:0.1\na').text.split('\n')[0],'#azweave:0.2')
  const decided=add('# azweave: 0.2\nrequirements: {availability: 99.9%}\ndecisions: {\n  d: D {status: agreed}\n}\na -> b\n')
  assert.match(decided.text,/\}\n\nquestions: \{\n  x: T \{\n    status: open\n  \}\n\}\n\na -> b\n$/)
  const first=add('# azweave: 0.2\nrequirements: {availability: 99.9%}\nquestions: {\n  q: Q\n}\na -> b\n','decision')
  assert.match(first.text,/99\.9%\}\n\ndecisions: \{\n  x: T \{\n    status: proposed\n  \}\n\}\n\nquestions: \{/)
  const end=add('# azweave: 0.2\na -> b\nrequirements: {availability: 99.9%}')
  assert.match(end.text,/99\.9%\}\n\nquestions: \{[\s\S]+\}\n$/)
  const crlf=add(orders.replaceAll('\n','\r\n'))
  assert.ok(!/[^\r]\n/.test(crlf.text))
  assert.equal(compileAzWeave(crlf.text).model.questions[0].id,'x')
})

test('updating a status changes exactly one line and keeps comments, order and indentation',()=>{
  const dropped=upsertRecord(recorded,{kind:'question',id:'sql-grants',fields:{status:'dropped'}})
  assert.deepEqual(replaced(recorded,dropped.text),[['    status: answered','    status: dropped']])
  assert.equal(dropped.upgraded,false)
  assert.deepEqual(dropped.warnings.map(w=>w.code),['answer-without-status'])
  const agreed=upsertRecord(recorded,{kind:'decision',id:'sql-network',fields:{status:'agreed'}})
  assert.deepEqual(replaced(recorded,agreed.text),[['    status: proposed','    status: agreed']])
  // An absent field is added as the last line of the record; null removes one line.
  const answered=upsertRecord(recorded,{kind:'question',id:'private-access',fields:{status:'answered',answer:'Yes, in the hub.'}})
  assert.equal(answered.text,recorded.replace('    rule: private-dns\n','    rule: private-dns\n    status: answered\n    answer: "Yes, in the hub."\n'))
  const unowned=upsertRecord(recorded,{kind:'question',id:'private-access',fields:{owner:null,due:null}})
  assert.deepEqual(changed(recorded,unowned.text),{removed:['    owner: "Customer network team"'],added:[]})
  // Unchanged values, including a block string, leave the source byte for byte.
  const {decisions:[auth]}=compileAzWeave(recorded).model
  const same=upsertRecord(recorded,{kind:'decision',id:'sql-auth',label:auth.title,fields:{status:'agreed',on:auth.on,date:auth.date,rationale:auth.rationale,owner:auth.owner}})
  assert.equal(same.text,recorded)
  const why=upsertRecord(recorded,{kind:'decision',id:'sql-auth',fields:{rationale:'No stored passwords.\nGrants are scripted.'}})
  assert.deepEqual(changed(recorded,why.text).added,['    rationale: "No stored passwords.\\nGrants are scripted."'])
  assert.equal(compileAzWeave(why.text).model.decisions[0].rationale,'No stored passwords.\nGrants are scripted.')
  assert.match(why.text,/# Agreed in the first workshop\.\n  sql-auth: [\s\S]+    date: 2026-12-10\n    rationale: "No[^\n]+\n    rule: managed-sql\n/)
  const titled=upsertRecord(recorded,{kind:'decision',id:'sql-network',label:'Keep SQL public for the pilot only'})
  assert.deepEqual(replaced(recorded,titled.text),[['  sql-network: "Keep SQL public during the pilot" {','  sql-network: "Keep SQL public for the pilot only" {']])
})

test('trailing comments, CRLF, one-line maps and bare records survive an edit',()=>{
  const source='# azweave: 0.2\r\nquestions: {\r\n\tq: "Text" { # asked by Kim\r\n\t\tstatus: open # confirm\r\n\t\ton: db\r\n\t}\r\n}\r\ndb\r\n'
  const {text}=upsertRecord(source,{kind:'question',id:'q',label:'New text',fields:{status:'answered',on:'db',answer:'Yes'}})
  assert.equal(text,source.replace('"Text"','"New text"').replace('status: open','status: answered').replace('on: db\r\n','on: db\r\n\t\tanswer: Yes\r\n'))
  const tabbed=upsertRecord(source,{kind:'question',id:'r',label:'Other'}).text
  assert.equal(tabbed,source.replace('\t}\r\n}','\t}\r\n\tr: Other\r\n}'))
  const inline='# azweave: 0.2\nquestions: {a: "A" {on: db}; b: "B"}\ndb\n'
  let next=upsertRecord(inline,{kind:'question',id:'c',label:'C?',fields:{status:'open',on:'db'}}).text
  assert.equal(next,'# azweave: 0.2\nquestions: {a: "A" {on: db}; b: "B"; c: "C?" {status: open; on: db}}\ndb\n')
  next=upsertRecord(next,{kind:'question',id:'b',fields:{status:'dropped'}}).text
  next=upsertRecord(next,{kind:'question',id:'a',fields:{on:null,owner:'Kim'}}).text
  assert.equal(next,'# azweave: 0.2\nquestions: {a: "A" {owner: Kim}; b: "B" {status: dropped}; c: "C?" {status: open; on: db}}\ndb\n')
  assert.equal(upsertRecord('# azweave: 0.2\nquestions: {}\n',{kind:'question',id:'a',label:'A'}).text,'# azweave: 0.2\nquestions: {a: A}\n')
  assert.equal(upsertRecord('# azweave: 0.2\nquestions: {\n  a {on: db}\n}\ndb\n',{kind:'question',id:'a',label:'A?'}).text,'# azweave: 0.2\nquestions: {\n  a: "A?" {on: db}\n}\ndb\n')
  // The last of several maps and of repeated IDs is the one the model reads.
  const twice='# azweave: 0.2\nquestions: {\n  a: A\n}\nquestions: {\n  a: A2\n}\n'
  assert.equal(upsertRecord(twice,{kind:'question',id:'a',fields:{status:'dropped'}}).text,twice.replace('a: A2','a: A2 {status: dropped}'))
  assert.equal(upsertRecord(twice,{kind:'question',id:'b',label:'B'}).text,twice.replace('a: A2\n','a: A2\n  b: B\n'))
})

test('labels and values are quoted only when needed and read back exactly',()=>{
  const awkward='Is "private" C:\\path {ok}; #1 → $x?'
  const {text}=upsertRecord('# azweave: 0.2\ncloud.api -> db\n',{kind:'decision',id:'d-1',label:awkward,
    fields:{status:'proposed',on:{src:'cloud.api',dst:'db'},owner:'Data team',date:'2026-12-18',rationale:awkward,rule:'managed-sql'}})
  assert.match(text,/^  d-1: "Is \\"private\\" C:\\\\path \{ok\}; #1 → \$x\?" \{$/m)
  for(const line of ['    status: proposed','    on: "cloud.api -> db"','    owner: "Data team"','    date: 2026-12-18','    rule: managed-sql'])
    assert.ok(text.includes(line+'\n'),line)
  const {model,warnings}=compileAzWeave(text)
  assert.deepEqual(warnings,[])
  assert.deepEqual(model.decisions,[{id:'d-1',title:awkward,status:'proposed',on:{src:'cloud.api',dst:'db'},owner:'Data team',date:'2026-12-18',rationale:awkward,rule:'managed-sql',line:3}])
  assert.equal(compileAzWeave(upsertRecord(text,{kind:'question',id:'q',label:'Node?',fields:{on:{node:'db'}}}).text).model.questions[0].on.node,'db')
  // A value that was quoted stays quoted.
  assert.match(upsertRecord(recorded,{kind:'decision',id:'sql-auth',fields:{owner:'Kim'}}).text,/owner: "Kim"/)
})

test('IDs come from the base or the label and never collide',()=>{
  let text=orders
  const ids=[]
  for(let i=0;i<3;i++){
    const result=upsertRecord(text,{kind:'question',base:'x',label:'Same base'})
    ids.push(result.id)
    text=result.text
  }
  assert.deepEqual(ids,['x','x-2','x-3'])
  assert.deepEqual(compileAzWeave(text).model.questions.map(q=>q.id),ids)
  assert.equal(upsertRecord(text,{kind:'decision',base:'x',label:'Separate map',fields:{status:'proposed'}}).id,'x')
  assert.equal(nextRecordId(recorded,'question','SQL grants?'),'sql-grants-2')
  assert.equal(nextRecordId(recorded,'decision','sql-grants'),'sql-grants')
  assert.equal(nextRecordId(orders,'question','Will the API reach SQL over a private endpoint in the hub network?'),'will-the-api-reach-sql-over-a-private')
  assert.equal(nextRecordId(orders,'question','Zoë’s Café — Größe?'),'zoe-s-cafe-gro-e')
  assert.equal(nextRecordId(orders,'decision','???'),'decision')
  assert.equal(nextRecordId(orders,'question'),'question')
  assert.equal(upsertRecord(orders,{kind:'question',label:'Who owns DNS?'}).id,'who-owns-dns')
})

test('refuses records that would be ignored, invalid or change the drawing',()=>{
  const cases=[
    [{kind:'question',id:'q',label:'T',fields:{status:'agreed'}},/status: use one of open, answered, dropped/],
    [{kind:'decision',id:'d',label:'T'},/status: use one of proposed/],
    [{kind:'decision',id:'d',label:'T',fields:{status:'agreed',date:'18/12/2026'}},/date: use a date as YYYY-MM-DD/],
    [{kind:'question',id:'q',label:'T',fields:{on:'a -> b -> c'}},/on: use a node ID or one connection/],
    [{kind:'question',id:'q',label:'T',fields:{date:'2026-12-18'}},/Unknown question field "date"\. Use status, on, owner, due, answer, rule, decision\./],
    [{kind:'question',id:'q',label:'T',fields:{owner:'two\nlines'}},/owner: use a single line/],
    [{kind:'question',id:'q',label:'T',fields:{answer:' '}},/answer: provide non-empty text/],
    [{kind:'question',id:'Bad ID',label:'T'},/lowercase letters, digits and hyphens/],
    [{kind:'question',id:'q',label:''},/text: provide non-empty text/],
    [{kind:'question',id:'q'},/No question "q" in this file\. Supply its text/],
    [{kind:'note',id:'q',label:'T'},/Use kind "decision" or "question"/]
  ]
  for(const [args,message] of cases)assert.throws(()=>upsertRecord('# azweave: 0.2\na -> b\n',args),message)
  assert.throws(()=>upsertRecord('a: {',question),SyntaxError)
  // 0.2 would turn a drawn container into records, so a 0.1 file keeps its bytes.
  for(const header of ['# azweave: 0.1\n','']){
    const drawn=header+'decisions: {\n  board: Board\n}\nboard -> decisions.board\n'
    assert.equal(compileAzWeave(drawn).text,drawn)
    assert.throws(()=>upsertRecord(drawn,question),/draws "decisions" as a shape/)
    assert.equal(removeRecord(drawn,{kind:'decision',id:'board'}).text,drawn)
  }
  // Soft warnings are returned, not thrown: the value still lands in the model.
  const soft=upsertRecord(recorded,{kind:'question',id:'q',label:'T',fields:{rule:'no-such-rule',decision:'nowhere'}})
  assert.deepEqual(soft.warnings.map(w=>w.code),['unknown-rule','unknown-decision'])
})

test('promoting a question records a decision and links it',()=>{
  const {questions:[open]}=compileAzWeave(recorded).model
  const decision=upsertRecord(recorded,{kind:'decision',base:open.id,label:'Reach SQL over a private endpoint',fields:{status:'agreed',on:open.on,rule:open.rule}})
  const linked=upsertRecord(decision.text,{kind:'question',id:open.id,fields:{decision:decision.id}})
  assert.equal(linked.text,recorded
    .replace('    on: db\n  }\n}','    on: db\n  }\n  private-access: "Reach SQL over a private endpoint" {\n    status: agreed\n    on: "api -> db"\n    rule: private-dns\n  }\n}')
    .replace('    rule: private-dns\n  }\n  sql-grants','    rule: private-dns\n    decision: private-access\n  }\n  sql-grants'))
  const {model,warnings}=compileAzWeave(linked.text)
  assert.deepEqual(warnings,[])
  assert.deepEqual(model.decisions.at(-1),{id:'private-access',title:'Reach SQL over a private endpoint',status:'agreed',on:{src:'api',dst:'db'},rule:'private-dns',line:29})
  assert.equal(model.questions[0].decision,'private-access')
})

test('removing a record deletes its lines and leaves the rest',()=>{
  const {text,removed}=removeRecord(recorded,{kind:'question',id:'private-access'})
  assert.equal(removed,true)
  assert.deepEqual(changed(recorded,text),{removed:['  private-access: "Will the API reach SQL over a private endpoint?" {','    owner: "Customer network team"','    rule: private-dns'],added:[]})
  assert.deepEqual(compileAzWeave(text).model.questions.map(q=>q.id),['sql-grants'])
  assert.deepEqual(removeRecord(recorded,{kind:'question',id:'sql-auth'}),{text:recorded,removed:false})
  const inline='# azweave: 0.2\nquestions: {a: "A" {on: db}; b: "B"}\nquestions: {a: "Again"}\ndb\n'
  assert.equal(removeRecord(inline,{kind:'question',id:'a'}).text,'# azweave: 0.2\nquestions: {b: "B"}\nquestions: {}\ndb\n')
  assert.equal(removeRecord(inline,{kind:'question',id:'b'}).text,inline.replace('; b: "B"',''))
  assert.throws(()=>removeRecord(recorded,{kind:'note',id:'a'}),/Use kind/)
})
