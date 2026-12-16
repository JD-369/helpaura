import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'

export async function slide(page,step,partial=false){
  const range=page.locator('[data-work="'+step+'"]')
  await range.waitFor()
  await range.scrollIntoViewIfNeeded()
  const {x,y,width,height}=await range.boundingBox()
  if(await page.evaluate(()=>navigator.maxTouchPoints>0)){
    const dev=await page.context().newCDPSession(page)
    const touch=(type,at)=>dev.send('Input.dispatchTouchEvent',{type,touchPoints:at?[{x:at,y:y+height/2}]:[]})
    await touch('touchStart',x+25)
    for(let i=1;i<=8;i++)await touch('touchMove',x+25+((partial?width/2:width-24)-25)*i/8)
    await touch('touchEnd')
    await dev.detach()
    return
  }
  await page.mouse.move(x+25,y+height/2)
  await page.mouse.down()
  await page.mouse.move(x+(partial?width/2:width-24),y+height/2,{steps:12})
  await page.mouse.up()
}
export async function finishJob(c,p,title,photo=false){
  const job=page=>page.locator('#job-popup').filter({hasText:title})
  const submit=(page,id)=>page.locator('#'+id+' [type=submit]').click()
  const tap=(page,action)=>page.locator('[data-act="'+action+'"]').first().click()
  async function openDetails(page){
    if(!await job(page).isVisible())await page.locator('.job-summary').filter({hasText:title}).click()
  }
  await openDetails(p)
  await job(p).getByText('Cancel',{exact:true}).click()
  await p.getByText('Keep job').click()
  if(c!==p){
    assert.ok(await job(p).getByText('Start journey').isDisabled())
    await c.locator('#test-payment').waitFor()
    await submit(c,'test-payment')
    await c.locator('#test-payment').waitFor({state:'detached'})
    await job(p).locator('[data-act^="depart:"]:enabled').waitFor()
  }
  await job(p).getByText('Start journey').click()
  await p.getByText('Go back').click()
  await job(p).getByText('Start journey').click()
  await submit(p,'start-journey')
  await job(p).getByText('I’ve arrived').waitFor()
  assert.equal(await job(p).getByText('Cancel',{exact:true}).count(),0)
  await job(p).getByText('I’ve arrived').click()
  await p.locator('#verify-arrival').waitFor()
  assert.equal(await p.locator('[data-code]').count(),0)
  if(c===p){await p.getByText('Enter later').click();await tap(p,'close-job');await tap(p,'swap')}
  const code=await c.locator('#sheet [data-code]').innerText()
  assert.match(code,/^[0-9]{4}$/)
  if(c===p){
    await c.getByText('Got it').click();await tap(c,'swap')
    await openDetails(p)
    await job(p).getByText('Verify arrival').click()
  }
  await p.fill('[name=arrival]',code==='0000'?'0001':'0000')
  await submit(p,'verify-arrival')
  await p.getByText(/Incorrect code/).waitFor()
  assert.equal(await p.locator('[data-work]').count(),0)
  await p.fill('[name=arrival]',code)
  await submit(p,'verify-arrival')
  await slide(p,'start_work',true)
  assert.equal(await job(p).locator('[data-elapsed]').count(),0)
  await slide(p,'start_work')
  const timer=job(p).locator('[data-elapsed]')
  await timer.waitFor()
  const jobId=await timer.getAttribute('data-elapsed')
  await p.waitForFunction(id=>Array.from(document.querySelectorAll('[data-elapsed]')).some(el=>el.dataset.elapsed===id&&el.textContent!=='00:00:00'),jobId)
  if(c!==p&&title==='Burst pipe'&&photo){
    await p.reload()
    await p.getByText(/^Connected ·/).waitFor()
    await tap(p,'tab:bookings')
    await openDetails(p)
    await timer.waitFor()
    assert.notEqual(await timer.innerText(),'00:00:00')
  }
  if(c!==p){
    await job(c).getByText('In progress',{exact:true}).waitFor()
    assert.equal(await job(c).getByText('Cancel',{exact:true}).count(),0)
  }
  await slide(p,'finish_work')
  await job(p).getByText('Awaiting confirmation').waitFor()
  const stopped=await timer.innerText()
  await p.waitForTimeout(1150)
  assert.equal(await timer.innerText(),stopped)
  await tap(p,'close-job');await tap(p,'tab:earnings')
  assert.equal(await p.locator('.paid').filter({hasText:title}).count(),0)
  await p.getByText(/awaiting customer confirmation/).waitFor()
  if(c===p)await tap(p,'swap')
  await c.locator('#confirm-work').waitFor()
  await c.getByText('Not finished yet').click()
  await openDetails(c)
  await job(c).getByText('Confirm work').click()
  await submit(c,'confirm-work')
  await c.locator('#review-work').waitFor()
  await job(c).getByText('Completed',{exact:true}).waitFor()
  if(c!==p)await p.locator('.paid').filter({hasText:title}).waitFor()
  if(photo){
    await c.locator('[name=rating][value="5"]').check()
    await c.fill('[name=comment]','Great repair')
    await c.locator('#review-work [name=photo]').setInputFiles(fileURLToPath(new URL('../android-preview/src/main/res/drawable-nodpi/launcher.png',import.meta.url)))
    await c.locator('#review-work .preview img').waitFor()
    await submit(c,'review-work')
  }else await c.locator('#review-work').getByText('Skip').click()
  await job(c).getByText('Completed',{exact:true}).waitFor()
  await tap(c,'close-job')
  if(c===p){await tap(c,'swap');await tap(p,'tab:earnings')}
  await p.locator('.paid').filter({hasText:title}).waitFor()
  assert.equal(await p.locator('.paid').filter({hasText:title}).count(),1)
  if(photo)await p.locator('.paid').filter({hasText:title}).getByText(/5\/5 · Confirmed/).waitFor()
  console.log('PASS arrival code, slider gestures, stopwatch, optional rating and confirmation-gated earnings')
}
