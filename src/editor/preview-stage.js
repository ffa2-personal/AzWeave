import {$,add,button} from './studio-controls.js'
import {previewSession} from './preview-session.js'

export function setupStage({editStory,exportStory,discuss,show,play,duplicate,read}){
  const story=$('#story'),top=$('#storyTop'),body=$('#storyBody'),stage=$('#stage')
  const back=button(top,'Back to Design',()=>$('#storyClose').click(),'ArrowLeft','previewOnly outline')
  top.prepend(back)
  const status=add(top,'span','previewOnly storyState')
  status.setAttribute('role','status')
  editStory.before(status)
  const download=button(top,'Export HTML',exportStory,'Download','previewOnly outline')
  editStory.before(download)
  const rail=add(body,'section','previewOnly storyRail')
  body.prepend(rail)
  const head=add(rail,'div','railHeading')
  add(head,'strong','','Scenes')
  button(head,'Add',()=>{if(!story.classList.contains('editingStory'))editStory.click();$('#sceneAdd').click()},'Plus','textButton')
  const nav=add(rail,'nav','storyItems')
  nav.setAttribute('aria-label','Presentation outline')
  const bottom=add(rail,'div','railBottom')
  button(bottom,'From beginning',()=>play(true,0),'Play','outline')
  const dup=button($('#sceneUp').parentElement,'Duplicate',duplicate,null,'previewOnly')
  $('#sceneRemove').before(dup)
  const jump=add(stage,'select','previewOnly stageJump')
  jump.setAttribute('aria-label','Jump to scene')
  jump.onchange=()=>show(jump.selectedIndex)
  const workshop=button($('#sceneControls'),'Discuss',()=>{
    if(read().dirty)return
    play(false)
    discuss()
  },null,'previewOnly outline')
  $('#storyStop').before(workshop)
  const track=add(stage,'div','previewOnly stageTrack')
  const progress=add(track,'div')
  $('#sceneControls').before(track)
  const labels={all:'Overview',focus:'Highlight',only:'Isolate',reveal:'Reveal'}
  function update(){
    if(!previewSession())return
    const {scenes,index,dirty,hasStory}=read()
    const current=scenes[index]
    workshop.hidden=!story.classList.contains('playing')||$('#startWorkshop').disabled
    workshop.disabled=dirty
    workshop.title=dirty?'Exit and save your story before opening Workshop':'Open the discussion in Workshop'
    status.textContent=dirty?'Unsaved changes':hasStory?'Saved story':'New story'
    download.disabled=dirty||!hasStory
    download.title=download.disabled?'Save the story before exporting':'Download a standalone presentation without speaker notes'
    $('#storySave').hidden=false
    $('#storyPlay span').textContent=index?'Present from here':'Present'
    $('#storyPlay').title='Present from the selected scene'
    $('#storyPlay').setAttribute('aria-label',index?'Present from here':'Start presentation')
    $('#storyPlay').disabled=!current
    bottom.firstChild.disabled=dup.disabled=!current
    const focus=nav.contains(document.activeElement)
    nav.replaceChildren()
    jump.replaceChildren()
    for(const [i,s] of scenes.entries()){
      const title=s.title||'Untitled scene'
      const row=button(nav,'',()=>show(i),null,'storyItem')
      row.setAttribute('aria-pressed',String(i===index))
      add(row,'b','',String(i+1).padStart(2,'0'))
      const detail=add(row,'span')
      add(detail,'strong','',title)
      add(detail,'small','',s.openQuestions?'Live questions':s.board?'Board':s.view?'Saved view':labels[s.mode])
      jump.add(new Option((i+1)+' · '+title,i))
    }
    jump.selectedIndex=index
    const active=nav.children[index]
    if(focus)active?.focus({preventScroll:true})
    if(active&&nav.clientHeight&&(active.offsetTop<nav.scrollTop||active.offsetTop+active.offsetHeight>nav.scrollTop+nav.clientHeight))nav.scrollTop=active.offsetTop
    if(active&&nav.clientWidth&&nav.scrollWidth>nav.clientWidth)nav.scrollLeft=active.offsetLeft
    progress.style.width=(scenes.length?100*(index+1)/scenes.length:0)+'%'
    if(!scenes.length)$('#sceneHeading').textContent='Add a scene to begin'
  }
  return {update}
}
