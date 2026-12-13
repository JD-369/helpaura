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
const callback='in.helpaura.mobile://auth/finish'
const code='9de3d245-8479-4231-9549-f4df01d7a7ff'
const click=a=>page.locator('[data-act="'+a+'"]').last().click()
const errors=[],requests=[]
page.on('pageerror',e=>errors.push(String(e)))
const deliver=(url=callback+'?code='+code)=>page.evaluate(link=>window.helpAuraEmail(link),url)
let challenge='',valid=true
try{
  await page.addInitScript(()=>{
    window.HelpAuraGoogle={
      open(value){window.launched=value},
      pending(){return localStorage.getItem('android-test-return')||''},
      handled(value){
        if(this.pending()===value)localStorage.removeItem('android-test-return')
        window.acks=(window.acks||0)+1
      }
    }
  })
  await page.route('**/*',async route=>{
    const req=route.request()
    if(req.url()==='https://helpaura.test/')return route.fulfill({contentType:'text/html',body:html})
    if(!req.url().startsWith(origin+'/auth/v1/'))return route.abort()
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,content-type,authorization','access-control-allow-methods':'POST,OPTIONS'}
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
    const url=new URL(req.url())
    requests.push(url.pathname)
    if(url.pathname.endsWith('/logout'))return route.fulfill({headers,json:{}})
    assert.equal(url.pathname,'/auth/v1/token')
    assert.equal(url.searchParams.get('grant_type'),'pkce')
    const body=req.postDataJSON()
    assert.equal(body.auth_code,code)
    assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'),challenge)
    return route.fulfill({headers,json:{access_token:'mock-google-session',expires_in:3600,user:{
      email:'tester@example.org',id:'google-user',email_confirmed_at:'2026-12-13T00:00:00Z',
      identities:[{provider:valid?'google':'email'}]}}})
  })
  await page.goto('https://helpaura.test/')
  await click('step:2')
  await click('role:customer')
  const launch=async()=>{
    await click('google')
    await page.waitForFunction(old=>window.launched&&window.launched!==old,challenge)
    challenge=await page.evaluate(()=>window.launched)
    assert.match(challenge,/^[a-zA-Z0-9_-]{43}$/)
  }
  await launch()
  await deliver('in.helpaura.mobile://auth/callback?code='+code)
  for(const foreign of ['https://auth/finish',callback+'-wrong',callback+'/extra','in.helpaura.mobile://user@auth/finish']){
    await deliver(foreign+'?code='+code)
  }
  assert.equal(requests.length,0)
  await deliver(callback+'?error=access_denied')
  await page.getByText(/cancelled or expired/).waitFor()
  await launch()
  valid=false
  await deliver()
  await page.getByText(/Google could not verify/).waitFor()
  valid=true
  // Simulate Android WebViews that cannot parse custom schemes as hierarchical URLs.
  await page.evaluate(()=>{
    const Original=window.URL
    window.URL=class extends Original {
      constructor(input,base){
        if(String(input).startsWith('in.helpaura.mobile:'))throw Error('Unsupported custom scheme')
        super(input,base)
      }
    }
  })
  await launch()
  await page.evaluate(url=>{
    localStorage.setItem('android-test-return',url)
    for(const type of ['helpaura-auth','focus','pageshow'])window.dispatchEvent(new Event(type))
  },callback+'?code='+code)
  await page.locator('.slides').waitFor()
  await page.waitForFunction(()=>window.acks===1)
  assert.equal(requests.filter(p=>p.endsWith('/token')).length,2)
  await click('tab:profile')
  await click('logout')
  await click('confirm-logout')
  await click('role:provider')
  await page.evaluate(()=>{
    delete window.HelpAuraGoogle
    window.Capacitor={Plugins:{Browser:{open:async({url})=>{window.chosen=url},close:async()=>{}}}}
  })
  await click('google')
  await page.waitForFunction(()=>window.chosen)
  const target=new URL(await page.evaluate(()=>window.chosen))
  assert.equal(target.origin,origin)
  assert.equal(target.pathname,'/auth/v1/authorize')
  assert.equal(target.searchParams.get('provider'),'google')
  assert.equal(target.searchParams.get('prompt'),'select_account')
  assert.equal(target.searchParams.get('redirect_to'),callback)
  assert.equal(target.searchParams.get('code_challenge_method'),'s256')
  assert.ok(!target.searchParams.has('code_verifier'))
  challenge=target.searchParams.get('code_challenge')
  await page.evaluate(url=>localStorage.setItem('android-test-return',url),callback+'?code='+code)
  await page.reload()
  await page.waitForFunction(()=>window.acks===1)
  await page.locator('[data-act=online]').waitFor()
  assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('mock-google-session')||Object.keys(localStorage).some(k=>k.startsWith('helpaura.login.'))),false)
  await page.reload()
  const count=requests.length
  await deliver()
  assert.equal(requests.length,count)
  assert.deepEqual(errors,[])
  console.log('PASS simulated Google sign-in, customer and worker, callback isolation, provider check, cancellation, cold start and replay')
}finally{await browser.close()}
