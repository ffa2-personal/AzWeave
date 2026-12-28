import {embeddedMark} from './brand.js'
import {references} from '../core/references.mjs'

// Embed the drawing as an image, isolated from the surrounding HTML document.
// Build links through DOM properties so even imported titles remain plain text.
export function viewer(name,source,svg,slides=[]){
  const doc=document.implementation.createHTMLDocument(name)
  doc.documentElement.lang='en'
  doc.head.insertAdjacentHTML('afterbegin',`<meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'">
    <style>
      *{box-sizing:border-box}
      body{margin:0;color:#103755;background:#f3f7fb;font:15px system-ui,sans-serif}
      header,footer{display:flex;flex-wrap:wrap;align-items:center;gap:12px 22px;padding:16px 3vw}
      header{background:white;border-bottom:1px solid #dbe6ed}
      header b{display:flex;align-items:center;gap:6px;font-size:19px;letter-spacing:-.8px;color:#0b1630;font-weight:800}
      header b::before{content:"";width:40px;height:18px;background:url("${embeddedMark}") center/contain no-repeat}
      h1{font-size:18px;margin:0 auto 0 0;overflow-wrap:anywhere}
      main{overflow:auto;background:white;margin:2vw 3vw 0;border-radius:12px}
      img{display:block;width:100%;height:72vh;object-fit:contain}
      label,a{cursor:pointer;color:#0068af}a{overflow-wrap:anywhere}
      body:has(header input:checked) img{width:auto;height:auto;min-width:100%}
      section{display:none;text-align:center;padding:12px 20px}
      main:has(section){text-align:center;padding:12px}
      input[type=radio]{accent-color:#007b86;cursor:pointer;width:16px;height:16px}
      input:checked+section{display:block;animation:reveal .25s ease-out}
      @keyframes reveal{from{opacity:.3}}
      @media(prefers-reduced-motion:reduce){input:checked+section{animation:none}}
      h2,p{margin:4px 0 10px;overflow-wrap:anywhere;white-space:pre-wrap}
      section img{height:62vh}
      nav{display:flex;justify-content:center;align-items:center;gap:24px;margin-top:12px}
      nav label{padding:8px 16px;border-radius:8px;background:#edf7ff}
      .deck{display:flex;flex-wrap:wrap;justify-content:center}
      .deck section{order:1;width:100%}
      @media print{.deck input,nav{display:none}.deck section{display:block;break-after:page}}
      @media print{header label{display:none}main{margin:0}img{height:68vh}}
    </style>`)
  doc.body.innerHTML=`<header><b>AzWeave</b><h1></h1><label><input type="checkbox"> Actual size</label></header><main><img></main><footer></footer>`
  doc.querySelector('h1').textContent=name
  const image=doc.querySelector('img')
  image.alt=name
  image.setAttribute('src','data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg))
  if(slides.length){
    const main=doc.querySelector('main')
    main.className='deck'
    main.replaceChildren()
    slides.forEach(({title,caption,image},i)=>{
      const radio=doc.createElement('input'),section=doc.createElement('section')
      radio.type='radio'
      radio.name='slide'
      radio.id='slide-'+i
      radio.title=title
      radio.setAttribute('aria-label',`${i+1}. ${title}`)
      if(!i){radio.defaultChecked=true;radio.autofocus=true}
      section.innerHTML='<h2></h2><p></p><img><nav></nav>'
      section.querySelector('h2').textContent=title
      section.querySelector('p').textContent=caption
      section.querySelector('img').src=image
      section.querySelector('img').alt=title
      const nav=section.querySelector('nav')
      function go(j,text){
        const label=doc.createElement('label')
        label.htmlFor='slide-'+j
        label.textContent=text
        nav.append(label)
      }
      if(i)go(i-1,'← Back')
      nav.append(`${i+1} / ${slides.length}`)
      if(i+1<slides.length)go(i+1,'Next →')
      else if(i)go(0,'Restart')
      main.append(radio,section)
    })
  }
  const footer=doc.querySelector('footer')
  for(const ref of references(source)){
    const a=doc.createElement('a')
    a.href=ref.url
    a.rel='noopener noreferrer'
    a.target='_blank'
    a.textContent=ref.title+' ↗'
    footer.append(a)
  }
  return '<!doctype html>'+doc.documentElement.outerHTML
}
