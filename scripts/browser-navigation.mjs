// Exercise the same visible controls a Solution Engineer can reach.
export async function expandEvidence(page){
  const details=page.locator('.reviewEvidence')
  if(await details.count()&&!await details.evaluate(d=>d.open))await details.locator(':scope > summary').click()
}
export async function navigateStudio(page,name){
  const click=s=>page.locator(s).click()
  if(name==='settings'||name==='requirements'){
    await click('#previewMenu')
    await page.locator('#studioDialog .studioLink').filter({hasText:name==='settings'?'Settings':'Requirements'}).click()
    if(name==='requirements'){
      await page.locator('#ideas[data-view=requirements][open],#studioDialog[open]').first().waitFor()
      await expandEvidence(page)
    }
    return
  }
  if(name==='explore'||name==='catalog'){
    await click('#go-design')
    if(name==='explore')return click('#modebar .front .outline')
    await page.keyboard.press('Control+k')
    await page.locator('#studioDialog input').fill('Service catalog')
    await page.locator('#studioDialog input').press('Enter')
    return
  }
  if(name==='handoff'){
    await click('#go-deliver')
    return click('[data-deliver=approval]')
  }
  return click({home:'.previewBrand',present:'.storyChoice',design:'#go-design',review:'#go-review'}[name])
}
