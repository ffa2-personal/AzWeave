// A Mermaid or compiled D2 export of an AzWeave design carries the picture
// and none of its records. These helpers let MCP and Studio say so in the
// same words. The export takes no companion, so requirement links are unknown.
const kinds=[['decisions','decision'],['questions','question'],['assumptions','assumption']]
export function omittedRecords(model){
  const omitted={}
  for(const [key] of kinds)omitted[key]=Array.isArray(model?.[key])?model[key].length:0
  return {...omitted,requirementLinks:'unknown'}
}
export const compiledD2Notice='Compiled D2 keeps source comments and presenter notes verbatim. Review them before sharing.'
// Empty when there is nothing to report, so a design without records stays quiet.
export function omissionNotice(omitted){
  const parts=kinds.filter(([key])=>omitted?.[key]>0).map(([key,one])=>`${omitted[key]} ${omitted[key]===1?one:key}`)
  if(!parts.length)return ''
  const list=parts.length>1?parts.slice(0,-1).join(', ')+' and '+parts.at(-1):parts[0]
  return `${list} ${parts.length===1&&list.startsWith('1 ')?'is':'are'} not included.`
}
