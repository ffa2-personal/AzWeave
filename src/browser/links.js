import {decodeLink,freeName} from '../core/studio-link.mjs'
import {sha256} from '../core/digest.mjs'

// Read the design in the address and clear it at once, so it stays out of the
// address bar, history and anything copied from them.
function take(){
  const {hash}=location
  if(hash.startsWith('#open='))history.replaceState(null,'',location.pathname+location.search)
  return hash
}
const first=take()

function confirmAdd(name,items=[]){
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog'),title=document.createElement('h2'),text=document.createElement('p'),
      actions=document.createElement('div'),cancel=document.createElement('button'),add=document.createElement('button')
    dialog.id='linkDialog'
    dialog.setAttribute('aria-labelledby','linkDialogTitle')
    title.id='linkDialogTitle'
    title.textContent='Add to this browser?'
    text.textContent=`This link holds the design “${name}”. Add it to edit your own copy here. Only add designs from people or assistants you trust.`
    actions.className='dialogActions'
    cancel.textContent='Cancel'
    cancel.className='outline'
    add.textContent='Add'
    add.className='primary'
    cancel.onclick=()=>dialog.close()
    add.onclick=()=>dialog.close('add')
    dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue==='add')}
    actions.append(cancel,add)
    dialog.append(title,text)
    if(items.length){
      const included=document.createElement('p'),list=document.createElement('ul')
      included.textContent=items.length===1?'It includes 1 attached note or snippet:':`It includes ${items.length} attached notes and snippets:`
      const rows=items.slice(0,5).map(item=>item.title)
      if(items.length>5)rows.push(`and ${items.length-5} more`)
      for(const row of rows){
        const item=document.createElement('li')
        item.textContent=row
        list.append(item)
      }
      dialog.append(included,list)
    }
    dialog.append(actions)
    document.body.append(dialog)
    dialog.showModal()
  })
}

export const incoming={
  // `api` is the library and `open` shows a diagram, saving the current one first.
  start({api,open,notify}){
    let last=Promise.resolve()
    async function receive(hash){
      const doc=await decodeLink(hash)
      if(!doc)return
      let name=freeName(doc.name,await api('list'))
      if(!await confirmAdd(name,doc.documentation))return
      const {text,documentation}=doc,origin={name:doc.name,revision:sha256(text)}
      // Another tab may take the name while this one waits for an answer.
      for(let tries=0;;tries++){
        name=freeName(doc.name,await api('list'))
        try{await api('create',{name,text,documentation,origin});break}
        catch(e){if(tries===4||!e.message.startsWith('Name already in use'))throw e}
      }
      await open(name)
    }
    const next=hash=>last=last.then(()=>receive(hash)).catch(e=>notify(e.message))
    addEventListener('hashchange',()=>next(take()))
    return next(first)
  }
}
