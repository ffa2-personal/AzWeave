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

// The base drawing is scrolled down but fitted across, so its width decides how
// small its text gets. A long strip of boxes is the usual cause. Drawings below
// this size were the ones reviewers called unreadable.
export const stripText=5.9
export function wideDrawing(svg){
  const [,,width,height]=(/\bviewBox="([^"]+)"/.exec(svg)?.[1]||'').trim().split(/[\s,]+/).map(Number)
  if(!(width>0&&height>0)||width<height*1.5)return
  const sizes=[...svg.matchAll(/<text\b[^>]*\bfont-size:\s*([\d.]+)/g)].map(m=>+m[1]),pixels=Math.min(...sizes)*Math.min(1,readableWindow[0]/width)
  if(pixels<stripText)return {pixels:Math.max(1,Math.round(pixels)),width:Math.round(width),height:Math.round(height)}
}
