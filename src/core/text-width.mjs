// Without a font to measure with, add up the advance of each character in D2's
// Source Sans Pro: thousandths of an em for the characters from space to ~, as
// D2 0.4.0 sizes a label. Italic is within a few percent of regular.
const regular=[
  200,288,423,498,497,825,611,247,302,302,417,498,250,311,247,352,498,497,498,498,498,498,498,498,
  498,498,247,250,498,498,498,427,847,545,586,572,614,527,494,617,650,259,480,580,486,725,645,664,
  566,666,569,534,538,642,517,788,513,478,539,302,352,302,497,500,536,503,552,456,555,497,295,505,
  542,244,248,494,255,828,545,542,555,555,347,420,339,542,469,719,447,469,427,303,239,303,498]
const bold=[
  200,339,536,528,528,859,669,298,342,344,458,528,302,333,300,339,528,527,528,528,530,528,528,528,
  528,528,300,302,528,528,528,463,903,577,605,583,634,545,523,638,672,298,508,614,516,759,663,684,
  594,684,613,556,556,663,559,814,569,528,542,342,341,344,528,500,550,528,572,469,573,517,342,536,
  570,277,280,547,286,856,572,556,572,573,398,444,383,569,525,778,514,523,461,344,264,345,528]
// An accented letter is as wide as its base. Any other character counts as half an em.
// fixed: D2's Source Code Pro (style.font: mono), where every character is 0.6 em
// in any weight. D2 sizes such a label within a quarter of an em of that.
export function textWidth(line,size=16,heavy=false,fixed=false){
  if(fixed)return [...line.normalize('NFC')].length*.6*size
  const table=heavy?bold:regular
  let total=0
  for(const char of line)total+=table[char.normalize('NFD').charCodeAt(0)-32]??500
  return total*size/1000
}
