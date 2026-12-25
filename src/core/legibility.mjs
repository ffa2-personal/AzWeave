// A board is shown fitted to the window, in Present and in slides. Judge its
// text at the size of a common window.
export const readableWindow=[1280,720],readableText=9

export function smallText(svg,{shapes,connections}){
  const [,,width,height]=(/\bviewBox="([^"]+)"/.exec(svg)?.[1]||'').trim().split(/[\s,]+/).map(Number)
  if(!(width>0&&height>0))return
  const scale=Math.min(1,readableWindow[0]/width,readableWindow[1]/height)
  const small=[...shapes,...connections].filter(({label,fontSize})=>label&&fontSize*scale<readableText)
  if(small.length)return {ids:small.map(({id})=>id),pixels:Math.max(1,Math.round(Math.min(...small.map(({fontSize})=>fontSize))*scale))}
}
