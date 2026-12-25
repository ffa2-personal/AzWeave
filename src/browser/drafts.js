const seen='draftNotice'
const message='Your diagrams stay in this browser. Anyone using this browser profile can open them, and clearing site data removes them. Download a copy to keep one.'

export function createDrafts(store){
  let asked=false
  async function clear(){
    if(!confirm('Delete every diagram and its notes from this browser? Copies you downloaded are not affected.'))return
    await store.remove()
    localStorage.removeItem('last')
    location.reload()
  }
  function show(text,actions){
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
      if(localStorage.getItem(seen))return
      show(message,notice=>[
        ['Got it','primary',()=>{localStorage.setItem(seen,'seen');notice.remove()}],
        ['Delete all drafts','outline',clear]
      ])
    },
    // Ask the browser not to evict drafts, once there is an edit worth keeping.
    persist(){
      if(asked)return
      asked=true
      navigator.storage?.persist?.().catch(()=>{})
    }
  }
}
