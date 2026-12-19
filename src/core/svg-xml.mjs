// D2 escapes scoped IDs as XML before base64 encoding the SVG class.
const entities={'&':'&amp;','>':'&gt;','<':'&lt;','"':'&#34;',"'":'&#39;'}
export const escapeId=id=>id.replace(/[&><"']/g,c=>entities[c])

// Read one XML layer, as a DOM parser would before interpreting an href.
export const decodeXml=s=>s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi,(all,dec,hex,name)=>
  dec?String.fromCodePoint(+dec):hex?String.fromCodePoint(parseInt(hex,16)):{amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[name]??all)
