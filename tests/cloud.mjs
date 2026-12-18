import {finishJob} from './journey.mjs'
import {chromium} from 'playwright'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

// CI only. No external database or live Supabase project is used.
const sql=input=>execFileSync('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-d','helpaura_ci'],{
  input,encoding:'utf8',stdio:['pipe','pipe','pipe']
}).trim()
const setup=readFileSync('supabase/helpaura.sql','utf8')
const [customer,provider]=sql(setup).split('|')
const [other]=sql(setup).split('|')
function rpc(role,code,action,payload={},rev=-1){
  const arg=x=>"convert_from(decode('"+Buffer.from(String(x)).toString('hex')+"','hex'),'UTF8')"
  const args=[arg(code)+'::uuid',arg(role),arg(action),arg(JSON.stringify(payload))+'::jsonb',Number(rev)]
  return JSON.parse(sql('set role anon; select public.helpaura_test('+args.join(',')+');'))
}
assert.throws(()=>sql('set role anon; select * from helpaura_private.jobs;'))
assert.throws(()=>rpc('customer',provider,'sync'))
assert.throws(()=>rpc('provider',customer,'sync'))
assert.throws(()=>rpc('provider',provider,'post'))
assert.throws(()=>rpc('customer',customer,'presence',{online:true}))
const testId='a'.repeat(32)
const action=(kind,payload={})=>rpc('customer',customer,kind,{id:testId,...payload})
const work=(kind,payload={})=>rpc('provider',provider,kind,{id:testId,...payload})
action('post',{pin:{lat:10,lon:76},title:'Test',address:'Sample',category:'plumber',schedule:{
  start:'2099-01-01T09:00',end:'2099-01-02T21:00',rate:350}})
assert.equal(action('sync').jobs[0].budget,12600)
assert.equal(rpc('customer',other,'sync').jobs.length,0)
const bid='b'.repeat(32)
assert.throws(()=>work('bid',{bid,rate:350}))
work('presence',{online:true})
assert.equal(work('sync').jobs[0].pin,undefined)
work('bid',{bid,rate:350})
action('choose',{bid})
assert.throws(()=>work('depart'))
action('test_payment')
const {departed,pin}=work('depart').jobs[0]
assert.equal(pin.lon,76)
work('travel_update',{metres:800})
assert.equal(action('sync').jobs[0].trip.initial,800)
assert.throws(()=>action('cancel',{travel:0,reason:'changed'}))
assert.equal(action('cancel',{travel:departed,reason:'changed'}).jobs[0].wallet.refund,3150)
assert.equal(action('sync').jobs[0].trip,undefined)
assert.throws(()=>work('travel_update',{metres:300}))
assert.throws(()=>work('complete'))
console.log('PASS PostgreSQL role and pair isolation, schedule pricing, stale cancellation and refund')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined})
const html=readFileSync('www/index.html','utf8')
const errors=[]
const click=(page,act)=>page.locator('[data-act="'+act+'"]').first().click()
const submit=(page,id)=>page.locator('#'+id+' button[type=submit]').click()
async function open(role,code){
  const page=await browser.newPage({viewport:{width:360,height:740}})
  page.setDefaultTimeout(13000)
  page.on('pageerror',e=>errors.push(String(e)))
  await page.route('**/*',async route=>{
    const req=route.request()
    if(req.url()==='https://test.invalid/')return route.fulfill({body:html,contentType:'text/html'})
    if(req.url()!=='https://testproject.supabase.co/rest/v1/rpc/helpaura_test')return route.abort()
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,content-type','access-control-allow-methods':'POST,OPTIONS'}
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
    assert.equal(req.headers().apikey,'sb_publishable_test')
    const {p_role,p_code,p_action,p_payload,p_revision}=req.postDataJSON()
    assert.ok(!('phone' in p_payload))
    try{return route.fulfill({headers,json:rpc(p_role,p_code,p_action,p_payload,p_revision)})}
    catch(err){errors.push(String(err.stderr));return route.fulfill({headers,status:400,json:{}})}
  })
  await page.goto('https://test.invalid/')
  await click(page,'step:2');await click(page,'role:'+role);await click(page,'modal:cloud')
  assert.equal(await page.locator('#cloud-login [name=origin]').inputValue(),'https://dznpdggejkekwlmmibtc.supabase.co')
  assert.match(await page.locator('#cloud-login [name=publicKey]').inputValue(),/^sb_publishable_/)
  assert.equal(await page.locator('#cloud-login [name=access]').inputValue(),'')
  await page.locator('#cloud-login summary').click()
  for(const [field,v] of Object.entries({origin:'https://testproject.supabase.co',publicKey:'sb_publishable_test',access:code}))
    await page.locator('#cloud-login [name='+field+']').fill(v)
  await submit(page,'cloud-login')
  await page.locator('[data-cloud-state]').waitFor()
  assert.ok(!await page.evaluate(c=>JSON.stringify([localStorage,sessionStorage]).includes(c),code))
  return page
}
try{
  const c=await open('customer',customer),p=await open('provider',provider)
  await click(c,'tab:emergency');await click(c,'sample-issue');await submit(c,'post')
  await p.locator('#urgent-popup').waitFor()
  await p.locator('[data-act^="open-urgent:"]').click()
  await c.locator('.urgent .job-summary').click()
  await c.getByText('Worker opened your request').waitFor()
  await p.getByText('Send quote').click()
  await p.locator('[name=rate]').fill('500');await submit(p,'bid')
  await c.locator('#job-popup[open]').waitFor()
  await c.getByText('View Demo Provider').click();await submit(c,'choose')
  await click(p,'tab:bookings')
  await finishJob(c,p,'Burst pipe',false)
  assert.deepEqual(errors,[])
  console.log('PASS two browser sessions backed by PostgreSQL: alert, receipt, quote and completion')
}finally{await browser.close()}
