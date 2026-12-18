export const nativeName=name=>/\.(?:d2|azweave)$/i.test(name)
export const isAzWeave=name=>/\.azweave$/i.test(name)
export const stem=name=>name.replace(/\.(?:d2|azweave)$/i,'')
export const sourceFormat=name=>isAzWeave(name)?'azweave':'d2'
