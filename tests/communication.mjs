import assert from 'node:assert/strict'

export async function communication(c,p){
  const act=(page,name)=>page.locator('[data-act="'+name+'"]').last().click()
  const fill=(key,value)=>c.locator('[name="'+key+'"]').fill(value)
  const submit=id=>c.locator('#'+id+' button[type=submit]').click()
  const job=page=>page.locator('#job-popup').filter({hasText:'Garden shed'})
  const recording=async()=>{
    await act(c,'record')
    await c.locator('[data-act="record"]').filter({hasText:'Stop'}).waitFor()
    await c.waitForTimeout(650)
    await act(c,'record')
    await c.waitForFunction(()=>document.querySelector('.preview audio')?.readyState>=1)
  }
  for(const page of [c,p]){
    const row=page.locator('article.job').filter({hasText:/Fix fence|Plumber service/}).first().locator('.job-summary')
    if(!await job(page).isVisible())await row.click()
  }
  await c.locator('#test-payment').getByText('Go back').click()
  assert.ok(await job(p).getByText('Start journey').isDisabled())
  await job(c).getByText('Chat & voice').click()
  await recording();await submit('thread')
  await c.locator('.messages .note-player').waitFor()
  await job(p).getByText('Chat & voice').click()
  await p.locator('.messages .note-player').waitFor()
  for(const side of [p,c]){
    await side.waitForFunction(()=>/^0:0[1-5]$/.test(document.querySelector('.messages time')?.textContent))
    assert.equal(await side.locator('.messages audio[controls]').count(),0)
    await side.locator('.messages [aria-label="Play voice note"]').click()
    await side.waitForFunction(()=>document.querySelector('.messages audio')?.ended)
    await side.locator('#thread input').fill('oiuyytrrew')
    await side.locator('#thread button[type=submit]').click()
    await side.locator('#thread .error').filter({hasText:'Phone numbers'}).waitFor()
  }
  await act(c,'close')
  for(const side of [c,p])assert.equal(await job(side).getByText('Call in app').count(),0)
  await job(c).getByText('Test payment').click()
  await c.getByText(/No money will be charged/).waitFor()
  await submit('test-payment')
  await p.locator('#sheet').getByText('Call in app').waitFor()
  await act(p,'close')
  await job(p).getByText('Call in app').waitFor()
  for(const page of [c,p])await page.evaluate(()=>{
    window.ringing=[]
    const start=OscillatorNode.prototype.start
    OscillatorNode.prototype.start=function(t){window.ringing.push({hz:this.frequency.value,ctx:this.context});return start.call(this,t)}
  })
  await job(c).getByText('Call in app').click()
  await p.locator('[data-phone=answer]').click()
  for(const page of [c,p]){
    await page.locator('.call-status').filter({hasText:'Connected'}).waitFor()
    assert.ok(await page.evaluate(hz=>window.ringing.some(t=>t.hz===hz&&t.ctx.state==='closed'),page===c?425:1047))
    await page.waitForFunction(()=>document.querySelector('#call audio')?.srcObject?.getAudioTracks()[0]?.readyState==='live')
  }
  await p.locator('[data-phone=mute]').click()
  await p.getByText('Unmute').waitFor()
  await c.locator('[data-phone=end]').click()
  await p.getByText('Call ended').waitFor()
  await p.locator('[data-phone=end]').click()
  await job(c).getByText('Cancel').click()
  assert.match(await c.locator('#cancel-job').innerText(),/12,600/)
  await submit('cancel-job')
  await fill('reason','Plans changed')
  await job(p).getByText('Start journey').click()
  await p.locator('#start-journey [type=submit]').click()
  await job(p).getByText('I’ve arrived').waitFor()
  await submit('cancel-job')
  await c.getByText(/Travel status changed/).waitFor()
  assert.match(await c.locator('#cancel-job').innerText(),/3,150/)
  await submit('cancel-job')
  assert.match(await job(c).innerText(),/3,150.*9,450/)
  await job(p).getByText('Cancelled').waitFor()
  assert.equal(await job(p).locator('.contact').count(),0)
  for(const page of [c,p])await act(page,'close-job')
  console.log('PASS voice messages, two-way WebRTC and travel-aware refunds')
}
