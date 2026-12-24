// Shared by the editor and standalone viewer. Only pass validated language tags.
export function blockLiteral(tag,content,eol='\n'){
  // A pipe in a table, query or code sample must never close the block.
  let width=1
  for(const [pipes] of content.matchAll(/\|+/g))width=Math.max(width,pipes.length+1)
  const fence='|'.repeat(width)
  return fence+tag+eol+content.replace(/\r\n?/g,'\n').split('\n').map(line=>'  '+line).join(eol)+eol+fence
}
