import {chromium} from 'playwright'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {registerProvider} from './registration.mjs'

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined})
const html=readFileSync('www/index.html','utf8'),origin=readFileSync('www/auth-origin.txt','utf8').trim()
assert.ok(origin)
const page=await browser.newPage({viewport:{width:360,height:740}})
page.setDefaultTimeout(12000)
const errors=[],seen=[]
let rotation=0,offline=false,rejectNext=false,revoked=false
const click=act=>page.locator('[data-act="'+act+'"]').first().click()
page.on('pageerror',err=>errors.push(String(err)))
await page.addInitScript(()=>{window.HelpAuraGoogle={open(value){window.challengeSent=value}}})
await page.route('**/*',async route=>{
  const req=route.request(),url=req.url()
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,content-type,authorization','access-control-allow-methods':'POST,OPTIONS'}
  const respond=(json,status=200)=>route.fulfill({headers,json,status})
  if(url==='https://test.invalid/')return route.fulfill({body:html,contentType:'text/html'})
  if(!url.startsWith(origin+'/'))return route.abort()
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
  if(url.includes('/auth/v1/logout'))return respond({})
  if(url.includes('/auth/v1/token')){
    if(url.endsWith('refresh_token')){
      if(offline)return respond({},503)
      if(revoked)return respond({code:'refresh_token_not_found'},400)
      assert.equal(req.postDataJSON().refresh_token,'rotate-'+rotation)
      rotation++
    }
    return respond({access_token:'bearer-'+rotation,refresh_token:'rotate-'+rotation,expires_in:rotation?3600:4,
      user:{email:'tester@example.org',id:'simulated',email_confirmed_at:'2026-01-01',identities:[{provider:'google'}]}})
  }
  if(url.endsWith('/helpaura_work')){
    seen.push(req.headers().authorization)
    if(rejectNext){rejectNext=false;return respond({},401)}
    return respond({jobs:[],revision:1,online:false,workers:[]})
  }
  return route.abort()
})
async function login(){
  await click('role:provider')
  await page.evaluate(()=>{window.challengeSent=''})
  await click('google')
  await page.waitForFunction(()=>window.challengeSent)
  await page.evaluate(()=>window.helpAuraEmail('in.helpaura.mobile://auth/finish?code=9de3d245-8479-4231-9549-f4df01d7a7ff'))
}
try{
  await page.goto('https://test.invalid/')
  await click('step:2')
  await login()
  await registerProvider(page)
  await click('tab:profile')
  await click('theme')
  await page.waitForTimeout(5400)
  assert.ok(seen.includes('Bearer bearer-1'))
  assert.equal(await page.locator('[data-act=theme]').getAttribute('aria-checked'),'true')
  await page.reload()
  await page.getByText(/^Connected ·/).waitFor()
  assert.equal(rotation,2)
  await click('tab:profile')
  assert.equal(await page.locator('[data-act=theme]').getAttribute('aria-checked'),'true')
  await page.getByText('Maya',{exact:true}).waitFor()
  assert.equal(await page.getByText(/sample.pdf/).count(),0)
  await page.locator('.profile-link strong').click()
  await page.getByText(/sample.pdf/).waitFor()
  await click('close')
  rejectNext=true
  await page.waitForTimeout(3200)
  assert.equal(seen.at(-1),'Bearer bearer-3')
  offline=true
  await page.reload()
  await page.getByText('Waiting for a connection').waitFor()
  offline=false
  await click('restore')
  await page.getByText(/^Connected ·/).waitFor()
  assert.equal(rotation,4)
  await click('tab:profile')
  await click('logout');await click('confirm-logout')
  await page.reload()
  await page.locator('.intro').waitFor()
  assert.equal(rotation,4)
  await click('step:2');await login()
  await page.getByText(/^Connected ·/).waitFor()
  revoked=true
  await page.reload()
  await page.locator('.intro').waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS provider registration, theme, automatic rotation, restart, 401 retry, offline recovery, logout and revocation')
}finally{await browser.close()}
