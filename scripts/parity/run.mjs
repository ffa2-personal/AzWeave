import {exercise} from './fixture.mjs'

// Keep a failed workflow visible while still checking the remaining workflows.
const suites=['studio','labels','navigation','review','priorities','session','delivery','se-import',
  'workshop-guards','se-comparison','se-workflow','exports','rollback']
const names=process.argv.slice(2)
for(const name of names)if(!suites.includes(name))throw Error('Unknown Studio scenario '+name)
for(const name of names.length?names:suites){
  console.log('Running',name)
  try{
    const compare=name==='se-comparison'
    const {default:run}=await import('./'+(compare?'se-workflow':name)+'.mjs')
    await exercise(name,context=>run(context,compare))
  }catch(error){
    console.error('FAILED',name,error)
    process.exitCode=1
  }
}
