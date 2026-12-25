// A browser that blocks site data throws on every use of localStorage. Keep
// preferences in memory then, so Studio still opens and can explain itself.
try{localStorage.getItem('last')}catch{
  const values=new Map()
  Object.defineProperty(window,'localStorage',{configurable:true,value:{
    getItem:key=>values.get(key)??null,
    setItem:(key,value)=>{values.set(key,String(value))},
    removeItem:key=>{values.delete(key)}
  }})
}
