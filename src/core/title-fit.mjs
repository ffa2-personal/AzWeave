// Fit a title by estimated width: the fewest evenly filled lines that keep the
// type close to full size, otherwise the best split at a smaller size. The
// estimate also works for drawings outside the page.
export function fitTitle(label,width,maxLines=2,perChar=8){
  const words=label.split(/\s+/).filter(Boolean)
  const longest=lines=>Math.max(...lines.map(s=>s.length))
  function split(list,count){
    let best=[list.join(' ')]
    if(count>1)for(let i=1;i<list.length;i++){
      const lines=[list.slice(0,i).join(' '),...split(list.slice(i),count-1)]
      if(longest(lines)<longest(best))best=lines
    }
    return best
  }
  let fit
  for(let count=1;count<=Math.min(maxLines,words.length);count++){
    const lines=split(words,count),size=Math.min(1,width/(longest(lines)*perChar))
    if(!fit||size>fit.size)fit={lines,size}
    if(size>=(count===1?1:.85))break
  }
  return fit?.size>=.7?fit:null
}
