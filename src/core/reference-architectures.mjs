// A reference architecture starter is a .azweave file that opens with comments
// naming the baseline, its Microsoft Learn page and the date the page was
// checked. The file is the only record; nothing is kept beside it.
export function referenceArchitecture(id,text){
  const field=name=>text.match(new RegExp(`^# ${name}: (.+)$`,'m'))?.[1].trim()
  return {id,title:field('Reference architecture'),source:field('Source'),checked:field('Checked'),text}
}
