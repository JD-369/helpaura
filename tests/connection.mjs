import {finishJob} from './journey.mjs'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,
  args:['--disable-gpu','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-backgrounding-occluded-windows','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const errors=[]
const tap=(page,name)=>page.locator('[data-act="'+name+'"]').first().click()
const pageFor=async role=>{
  const page=await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>{console.error(e);errors.push(String(e))})
  const body=readFileSync(new URL('../www/index.html',import.meta.url))
  await page.route('https://helpaura.test/**',route=>route.fulfill({body,contentType:'text/html'}))
  await page.goto('https://helpaura.test/')
  await tap(page,'step:2')
  await tap(page,'role:'+role)
  return page
}
async function post(c){
  await tap(c,'sample-issue')
  await c.locator('#post button[type=submit]').click()
  await c.locator('.success').waitFor()
}
try{
  const single=await pageFor('customer')
  await tap(single,'solo')
  await post(single)
  await single.evaluate(()=>{
    const stop=OscillatorNode.prototype.stop
    window.silenced=0
    OscillatorNode.prototype.stop=function(at){
      if(at===undefined)window.silenced++
      return stop.call(this,at)
    }
  })
  await single.getByText('Open worker screen').click()
  await single.locator('#urgent-popup').filter({hasText:'Burst pipe under the sink'}).waitFor()
  await single.locator('[data-act^="open-urgent:"]').click()
  assert.equal(await single.locator('#urgent-popup').count(),0)
  assert.ok(await single.evaluate(()=>window.silenced>0))
  await single.getByText('Send quote').click()
  await single.locator('[name=rate]').fill('599')
  await single.locator('#bid button[type=submit]').click()
  await tap(single,'close-job');await tap(single,'swap')
  await single.locator('.job-summary').first().click()
  await single.locator('[data-delivery]').filter({hasText:'Worker opened'}).waitFor()
  await single.getByText('View Demo Provider').click()
  await single.locator('#choose button[type=submit]').click()
  await single.locator('#test-payment [type=submit]').click()
  await tap(single,'close-job');await tap(single,'swap')
  await tap(single,'tab:bookings')
  await finishJob(single,single,'Burst pipe',true)
  assert.ok(!await single.evaluate(()=>JSON.stringify(localStorage).includes('Burst pipe under the sink')))
  await single.close()
  console.log('PASS one phone post, alert, quote, confirmation and isolated storage')

  // Simulate only the Java signalling bridge. The two browser contexts use real WebRTC.
  const c=await pageFor('customer'),p=await pageFor('provider')
  const invite='WiFiTest1'.repeat(3)+'abc'
  let offer,hostId
  const event=(page,id,key,val)=>page.evaluate(([session,k,v])=>window.helpAuraPair(session,k,v),[id,key,val])
  for(const page of [c,p]){
    await page.exposeFunction('wire',async(op,id,value)=>{
      if(op==='host'){
        offer=value;hostId=id
        await event(c,id,'invite',invite)
      }else if(op==='join'&&value===invite)await event(p,id,'offer',offer)
      else if(op==='reply')await event(c,hostId,'answer',value)
    })
    await page.addInitScript(()=>{window.HelpAuraWifi={command:window.wire}})
    await page.reload()
    await tap(page,'step:2');await tap(page,'role:'+(page===c?'customer':'provider'))
    await tap(page,'modal:pair')
  }
  await c.locator('#pairing .primary').click()
  await c.locator('[name=outgoing]').waitFor()
  await p.locator('[name=incoming]').fill(await c.locator('[name=outgoing]').inputValue())
  await p.locator('#pairing .primary').click()
  await p.locator('.connected-bar').waitFor()
  await c.getByText('Worker online').waitFor()
  await tap(p,'online')
  await c.getByText('Worker offline').waitFor()
  await tap(c,'tab:emergency')
  await post(c)
  await p.locator('.job.locked').filter({hasText:'Burst pipe'}).waitFor()
  assert.equal(await p.locator('#urgent-popup').count(),0)
  await tap(p,'online')
  await p.locator('#urgent-popup').waitFor()
  await c.locator('.urgent .job-summary').click()
  await c.getByText(/Alert displayed/).waitFor()
  await p.locator('[data-act^="open-urgent:"]').click()
  await c.getByText(/Worker opened/).waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS single invite, real data channel, live availability, delayed popup and receipts')
}finally{await browser.close()}
