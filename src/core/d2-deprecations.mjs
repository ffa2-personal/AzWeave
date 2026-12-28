// D2 still accepts some earlier names and removes them in 1.0. It reports them
// only when asked, which costs a second parse, so ask only for a source that
// contains one of those names.
const earlier=/sequence[-_]diagram|sql_table|stored_data|primary_key|foreign_key|theme-id|\bhierarchy\b/

// `lines` is false for a source whose lines are not the ones D2 read.
export async function deprecations(engine,d2,lines=true){
  if(!earlier.test(d2))return []
  const {diagnostics=[]}=await engine.validate(d2).catch(()=>({}))
  const seen=new Set()
  return diagnostics.filter(d=>d.severity==='warning'&&d.code?.startsWith('deprecated-')&&!seen.has(d.message)&&seen.add(d.message))
    .map(d=>({code:'d2-deprecated',message:(lines&&d.line?`Line ${d.line}: `:'')+d.message}))
}
