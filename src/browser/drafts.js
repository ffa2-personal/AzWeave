const seen='draftNotice'
const message='AzWeave turns a customer conversation into a reviewable Azure recommendation. It is an independent project, not a Microsoft product. Your diagrams stay in this browser. Anyone using this browser profile can open them. Clearing site data removes them, and the browser may remove them if space runs low or you don’t visit for a while. Download a copy to keep one.'
const problems={
  blocked:'This browser is blocking storage.',
  full:'Browser storage is full.',
  unavailable:'This browser could not open its storage. Diagrams saved earlier may still be there: reload to try again.'
}

export function createDrafts(store){
  let asked=false
  async function clear(){
    if(!confirm('Delete every diagram and its notes from this browser? Copies you downloaded are not affected.'))return
    try{
      await store.remove(()=>show('Another AzWeave tab is still open. Close it to finish deleting your diagrams.',()=>[]))
    }catch{return show('The browser did not delete your diagrams. Reload the page and try again.',()=>[])}
    localStorage.removeItem('last')
    location.reload()
  }
  function show(text,actions){
    document.querySelector('#draftNotice')?.remove()
    const notice=document.createElement('div'),body=document.createElement('p')
    notice.id='draftNotice'
    notice.setAttribute('role','status')
    body.textContent=text
    notice.append(body)
    for(const [label,className,run] of actions(notice)){
      const button=document.createElement('button')
      button.textContent=label
      button.className=className
      button.onclick=run
      notice.append(button)
    }
    document.body.append(notice)
  }
  return {
    clear,
    // Say once where drafts live, or that this browser can't keep any.
    async start(){
      try{await store.api('list')}
      catch(e){return show(e.message,()=>[])}
      if(store.problem){
        document.body.classList.add('storageBlocked')
        return show(problems[store.problem]+' Changes will not be saved. Download a diagram to keep it.',
          notice=>[['Got it','primary',()=>notice.remove()]])
      }
      if(localStorage.getItem(seen))return
      show(message,notice=>[
        ['Got it','primary',()=>{localStorage.setItem(seen,'seen');notice.remove()}],
        ['Delete all drafts','outline',clear]
      ])
    },
    // Ask the browser not to evict drafts, once there is a change worth keeping.
    persist(){
      if(asked)return
      asked=true
      if(store.problem)return addEventListener('beforeunload',event=>event.preventDefault())
      navigator.storage?.persist?.().catch(()=>{})
    }
  }
}
