import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:['--disable-gpu']})
const page=await browser.newPage({viewport:{width:360,height:760},isMobile:true,hasTouch:true})
page.setDefaultTimeout(6000)
const html=readFileSync('www/index.html','utf8')
const origin=readFileSync('www/auth-origin.txt','utf8').trim()
assert.match(origin,/^https:\/\/[a-z0-9]+\.supabase\.co$/)
const callback='in.helpaura.mobile://auth/callback'
const code='9de3d245-8479-4231-9549-f4df01d7a7ff'
const click=a=>page.locator('[data-act="'+a+'"]').last().click()
const errors=[],requests=[]
page.on('pageerror',e=>errors.push(String(e)))
let email,challenge,denied=false
const deliver=(url=callback+'?code='+code)=>page.evaluate(link=>window.helpAuraEmail(link),url)
try{
  await page.route('**/*',async route=>{
    const req=route.request()
    if(req.url()==='https://helpaura.test/')return route.fulfill({contentType:'text/html',body:html})
    if(!req.url().startsWith(origin+'/auth/v1/'))return route.abort()
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,content-type,authorization','access-control-allow-methods':'POST,OPTIONS'}
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
    const url=new URL(req.url()),body=req.postDataJSON()
    requests.push(url.pathname)
    if(url.pathname.endsWith('/otp')){
      assert.equal(url.searchParams.get('redirect_to'),callback)
      assert.equal(body.code_challenge_method,'s256')
      assert.equal(body.create_user,true)
      assert.ok(!body.phone&&!body.code_verifier)
      challenge=body.code_challenge
      email=body.email
      if(denied)return route.fulfill({headers,status:403,json:{}})
    }else if(url.pathname.endsWith('/token')){
      assert.equal(url.searchParams.get('grant_type'),'pkce')
      assert.equal(body.auth_code,code)
      assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'),challenge)
      return route.fulfill({headers,json:{access_token:'fake-session-token',expires_in:3600,user:{email:denied?'someone@example.org':email,id:'fake-id'}}})
    }else assert.ok(url.pathname.endsWith('/logout'))
    await route.fulfill({headers,json:{}})
  })
  await page.goto('https://helpaura.test/')
  await click('step:2')
  await click('role:customer')
  assert.equal(await page.locator('[data-act="method:phone"],[data-act=demo]').count(),0)
  assert.ok(await page.locator('[data-act="modal:cloud"]').isVisible())
  const send=async email=>{
    await page.fill('[name=identifier]',email)
    await page.click('#request-code button[type=submit]')
  }
  denied=true
  await send('other@example.org')
  await page.getByText(/Email could not be sent/).waitFor()
  denied=false
  await send('Customer@example.org')
  await page.getByText('Check your inbox').waitFor()
  assert.equal(email,'customer@example.org')
  await deliver('in.helpaura.mobile://other/callback?code='+code)
  assert.equal(requests.length,2)
  denied=true
  await deliver()
  await page.getByText(/Could not verify/).waitFor()
  denied=false
  await deliver()
  await page.locator('.slides').waitFor()
  await click('tab:profile')
  await click('logout')
  await click('confirm-logout')
  await click('role:provider')
  await send('provider@example.org')
  await page.getByText('Check your inbox').waitFor()
  await page.reload()
  await page.locator('.intro').waitFor()
  await deliver()
  await page.locator('[data-act=online]').waitFor()
  assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('fake-session-token')||Object.keys(localStorage).some(k=>k.startsWith('helpaura.login.'))),false)
  await page.reload()
  const count=requests.length
  await deliver()
  assert.equal(requests.length,count)
  assert.deepEqual(errors,[])
  console.log('PASS mock email link, PKCE, both roles, sender rejection, identity mismatch, cold start and replay')
}finally{await browser.close()}
