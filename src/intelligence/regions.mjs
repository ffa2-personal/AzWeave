// Common Azure regions by residency code, from the Microsoft Learn region
// list. EU groups regions in EU member states, which Microsoft lists as
// separate geographies. Anything absent is unknown: callers must not guess.
const geographies={
  EU:'westeurope northeurope swedencentral germanywestcentral germanynorth francecentral francesouth italynorth spaincentral polandcentral austriaeast belgiumcentral denmarkeast',
  UK:'uksouth ukwest',
  US:'eastus eastus2 centralus northcentralus southcentralus westcentralus westus westus2 westus3',
  CA:'canadacentral canadaeast',
  BR:'brazilsouth brazilsoutheast',
  CH:'switzerlandnorth switzerlandwest',
  NO:'norwayeast norwaywest',
  AU:'australiaeast australiasoutheast australiacentral australiacentral2',
  JP:'japaneast japanwest',
  KR:'koreacentral koreasouth',
  APAC:'southeastasia eastasia',
  IN:'centralindia southindia westindia'
}
const byRegion=new Map(Object.entries(geographies).flatMap(([code,names])=>names.split(' ').map(name=>[name,code])))
// Accept the programmatic name or the display name ("West Europe").
const programmatic=region=>String(region??'').toLowerCase().replace(/\s+/g,'')
export const geographyOf=region=>byRegion.get(programmatic(region))
// The catalog of recognized regions, as programmatic names such as westeurope.
export const regionNames=[...byRegion.keys()]
// The programmatic name of a recognized region however it was written, or undefined.
export function regionName(region){
  const name=programmatic(region)
  return byRegion.has(name)?name:undefined
}
export function residencyCode(value){
  const code=String(value??'').trim().toUpperCase()
  return Object.hasOwn(geographies,code)?code:undefined
}
