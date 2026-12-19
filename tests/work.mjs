import {mapFixture,testRoad} from './google-maps.mjs'
import {saveAddress} from './address.mjs'
import {finishJob} from './journey.mjs'
import {registerProvider} from './registration.mjs'
import {chromium} from 'playwright'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

// CI only. No external database or live Supabase project is used.
const sql=input=>execFileSync('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-d','helpaura_ci'],{
  input,encoding:'utf8',stdio:['pipe','pipe','pipe']
}).trim()
// Disposable auth fixtures. The hosted database never sees these identities.
sql(`create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql as $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
`+readFileSync('supabase/work.sql','utf8'))
const user=n=>'00000000-0000-4000-8000-00000000000'+n
sql(`insert into auth.users select ('00000000-0000-4000-8000-00000000000'||n)::uuid,
      'test'||n||'@example.org', now() from generate_series(1,4) n;
    insert into helpaura_private.pilot_members(email) select email from auth.users where email<>'test4@example.org';`)
function rpc(n,role,action='sync',payload={},revision=-1){
  const arg=x=>"convert_from(decode('"+Buffer.from(String(x)).toString('hex')+"','hex'),'UTF8')"
  const args=[arg(role),arg(action),arg(JSON.stringify(payload))+'::jsonb',Number(revision)]
  return JSON.parse(sql("set role authenticated;set request.jwt.claim.sub='"+user(n)+"';select public.helpaura_work("+args.join(',')+');'))
}
assert.throws(()=>sql("set role anon; select public.helpaura_work('customer','sync')"))
assert.throws(()=>sql('set role authenticated; select * from helpaura_private.pilot_jobs'))
assert.throws(()=>rpc(4,'provider'))
const id='a'.repeat(32),bid='b'.repeat(32),online={online:true}
const pin={lat:10,lon:76}
const post={id,pin,category:'cleaning',title:'Clean',address:'Sample unit',schedule:{start:'2027-06-01T10:00',end:'2027-06-02T10:00',rate:350}}
const customer=(...a)=>rpc(1,'customer',...a)
const worker=(...a)=>rpc(2,'provider',...a)
const second=(...a)=>rpc(3,'provider',...a)
const photo='data:image/jpeg;base64,/9j/2Q==',voice='data:audio/webm;base64,GkXfow=='
assert.throws(()=>customer('post',{...post,photo:'data:text/html;base64,YWJjZA=='}))
assert.throws(()=>customer('post',{...post,photo,extraPhotos:[voice]}))
assert.throws(()=>customer('post',{...post,photo,extraPhotos:Array(6).fill(photo)}))
assert.throws(()=>customer('post',{...post,pin:{lat:91,lon:76}}))
assert.throws(()=>customer('post',{...post,pin:{lat:10}}))
const created=customer('post',{...post,photo,extraPhotos:[photo,photo],voice}).jobs[0]
assert.equal(created.extraPhotos.length,2)
assert.equal(customer('media',{file:created.extraPhotos[1]}).media,photo)
assert.throws(()=>second('media',{file:created.extraPhotos[0]}))
assert.equal(created.budget,8400)
assert.equal(customer('media',{file:created.photo}).media,photo)
assert.throws(()=>worker('media',{file:created.photo}))
assert.throws(()=>rpc(3,'customer','media',{file:created.photo}))
assert.throws(()=>sql('set role authenticated;select * from helpaura_private.pilot_media'))
assert.equal(worker().jobs[0].address,'Shared after acceptance')
assert.equal(worker().jobs[0].pin,undefined)
assert.deepEqual(created.pin,pin)
assert.throws(()=>worker('bid',{id,bid,rate:490}))
assert.equal(rpc(3,'customer').jobs.length,0)
assert.throws(()=>rpc(3,'customer','cancel',{id,reason:'other',travel:0}))
worker('presence',online)
second('presence',online)
assert.equal(second('media',{file:created.voice}).media,voice)
worker('bid',{id,bid,rate:490})
assert.equal(second().jobs[0].quotes.length,0)
second('bid',{id,bid:'c'.repeat(32),rate:510})
assert.equal(customer().jobs[0].quotes.length,2)
assert.equal(customer('choose',{id,bid}).jobs[0].budget,11760)
assert.equal(second().jobs.length,0)
assert.throws(()=>second('media',{file:created.photo}))
assert.throws(()=>second('depart',{id}))
assert.equal(worker().jobs[0].address,post.address)
assert.deepEqual(worker().jobs[0].pin,pin)
const direct={...post,id:'d'.repeat(32),category:'plumber',providerId:sql('select handle from helpaura_private.pilot_workers where uid=\''+user(2)+'\'')}
worker('sync',{name:'Maya',trade:'plumber',trades:['plumber'],hourly:350})
worker('presence',{online:false})
assert.equal(customer().workers.find(w=>w.id===direct.providerId).available,false)
assert.throws(()=>customer('post',{...direct,category:'driver'}))
customer('post',direct)
assert.throws(()=>worker('accept',{id:direct.id}))
worker('presence',online)
assert.equal(second().jobs.length,0)
assert.throws(()=>customer('test_payment',{id:direct.id}))
worker('accept',{id:direct.id})
const packet={id:direct.id,signal:{id:'e'.repeat(32),type:'ring'}}
assert.throws(()=>worker('test_payment',{id:direct.id}))
assert.throws(()=>customer('signal',packet))
assert.throws(()=>sql('set role authenticated;select * from helpaura_private.pilot_signals'))
assert.throws(()=>worker('depart',{id:direct.id}))
const paid=customer('test_payment',{id:direct.id,amount:1}).jobs.find(j=>j.id===direct.id)
assert.equal(paid.wallet.amount,8400)
assert.equal(paid.wallet.state,'held')
assert.throws(()=>customer('test_payment',{id:direct.id}))
assert.throws(()=>customer('confirm_work',{id:direct.id}))
assert.throws(()=>second('signal',packet))
customer('signal',packet)
const ring=worker().signals[0]
assert.deepEqual(ring.signal,packet.signal)
assert.equal(worker('sync',{afterSignal:ring.seq}).signals.length,0)
assert.equal(second().signals.length,0)
assert.equal(customer().signals.length,0)
worker('signal',{...packet,signal:{...packet.signal,type:'end'}})
assert.equal(worker().signals.length,0)
worker('message',{id:direct.id,text:'Hello'})
assert.equal(customer().jobs[0].messages[0].text,'Hello')
worker('message',{id:direct.id,text:'',voice})
const chatFile=customer().jobs[0].messages[1].voice
assert.equal(customer('media',{file:chatFile}).media,voice)
assert.throws(()=>second('media',{file:chatFile}))
// An accepted quote and a direct booking both use the exact same server-side rules.
const mine=(result,key)=>result.jobs.find(j=>j.id===key)
assert.throws(()=>worker('finish_work',{id}))
assert.throws(()=>worker('start_work',{id}))
assert.throws(()=>customer('review',{id,rating:5}))
assert.throws(()=>second('worker_cancel',{id,reason:'Someone else'}))
const cancelled=mine(worker('worker_cancel',{id,reason:'Unavailable'}),id)
assert.equal(cancelled.cancelled.refund,11760)
assert.equal(cancelled.cancelled.deduction,0)
assert.throws(()=>worker('depart',{id}))
const trip={id:direct.id}
assert.throws(()=>worker('travel_update',{...trip,metres:100}))
assert.throws(()=>worker('pin',{...trip,pin}))
customer('pin',{...trip,pin})
const travel=mine(worker('depart',trip),direct.id).departed
const report={...trip,metres:1650,seconds:225,lat:20,lon:72}
assert.throws(()=>customer('travel_update',report))
assert.throws(()=>second('travel_update',report))
assert.throws(()=>worker('travel_update',{...report,metres:-1}))
assert.throws(()=>customer('pin',{...trip,pin}))
worker('travel_update',report)
worker('travel_update',{...report,metres:825,seconds:120})
const progress=mine(customer(),trip.id).trip
assert.deepEqual(Object.keys(progress).sort(),['at','initial','metres','seconds'])
assert.equal(progress.initial,1650)
assert.equal(progress.metres,825)
assert.throws(()=>worker('worker_cancel',{...trip,reason:'Too late'}))
assert.throws(()=>worker('complete',trip))
assert.throws(()=>worker('start_work',trip))
const arrival=mine(worker('arrive',trip),direct.id)
assert.ok(arrival.arrivedAt)
assert.equal(arrival.trip,undefined)
assert.equal(arrival.pin,undefined)
assert.throws(()=>worker('travel_update',report))
assert.ok(!('arrivalCode' in arrival))
const code=mine(customer(),direct.id).arrivalCode
assert.match(code,/^[0-9]{4}$/)
assert.throws(()=>second('verify',{...trip,code}))
assert.throws(()=>customer('verify',{...trip,code}))
assert.equal(worker('verify',{...trip,code:code==='0000'?'9999':'0000'}).verifyError,'incorrect')
assert.throws(()=>worker('start_work',trip))
worker('verify',{...trip,code})
assert.equal(mine(customer(),direct.id).arrivalCode,undefined)
assert.throws(()=>worker('verify',{...trip,code}))
assert.throws(()=>customer('cancel',{...trip,reason:'Late',travel}))
assert.throws(()=>worker('finish_work',trip))
const started=mine(worker('start_work',trip),direct.id)
assert.throws(()=>worker('start_work',trip))
assert.throws(()=>customer('review',{...trip,rating:4}))
const pending=mine(worker('finish_work',trip),direct.id)
assert.ok(!pending.completed&&!pending.completedAt&&pending.workEndedAt>=started.workStartedAt)
assert.throws(()=>worker('finish_work',trip))
assert.throws(()=>worker('review',{...trip,rating:4}))
assert.throws(()=>worker('confirm_work',trip))
assert.throws(()=>customer('review',{...trip,rating:5}))
const released=mine(customer('confirm_work',trip),direct.id)
assert.ok(released.completed&&!released.review)
assert.equal(released.wallet.state,'released')
assert.equal(released.wallet.amount,8400)
assert.throws(()=>customer('confirm_work',trip))
for(const rating of [undefined,0,6,1.2])assert.throws(()=>customer('review',{...trip,rating}))
const approved=mine(customer('review',{...trip,rating:4,comment:'Done',photo}),direct.id)
assert.equal(approved.budget,8400)
assert.equal(approved.review.rating,4)
const device={token:'t'.repeat(100),binding:user(4)}
worker('sync',{trades:['plumber'],area:{lat:10.001,lon:76.005},device})
assert.throws(()=>worker('sync',{device:{...device,token:'short'}}))
assert.throws(()=>customer('sync',{area:{lat:99,lon:9}}))
const score=customer('sync',{area:{lat:10,lon:76}}).workers.find(w=>w.id===direct.providerId)
assert.equal(score.reviewCount,1)
assert.equal(score.rating,4)
assert.equal(score.nearbyKm,1)
assert.equal(score.area,undefined)
assert.ok(customer('sync',{area:{lat:13,lon:80}}).workers.find(w=>w.id===direct.providerId).nearbyKm>200)
assert.throws(()=>sql('set role authenticated;select * from helpaura_private.push_devices'))
console.log('PASS private aggregate ratings, coarse nearby sorting and isolated devices')
assert.ok(approved.completed&&approved.completedAt)
assert.equal(worker('media',{file:approved.review.photo}).media,photo)
assert.throws(()=>second('media',{file:approved.review.photo}))
assert.throws(()=>customer('review',{...trip,rating:5}))
console.log('PASS participant-only arrival, no early credit, single customer approval, locked cancellations and private feedback')
worker('presence',{online:false})
second('presence',{online:false})
console.log('PASS signed-in isolation, multi-worker quotes, offline gating, direct booking and chat')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling']})
const html=readFileSync('www/index.html','utf8')
const errors=[],attempts=[]
let offline=false
const click=(page,act)=>page.locator('[data-act="'+act+'"]').first().click()
const submit=(page,id)=>page.locator('#'+id+' button[type=submit]').click()
const origin=readFileSync('www/auth-origin.txt','utf8').trim()
async function open(role,n){
  const page=await browser.newPage({viewport:{width:360,height:740}})
  page.setDefaultTimeout(18000)
  await page.addInitScript(role=>{
    window.alerts=[]
    window.HelpAuraAlerts={enable(){},subscription:()=>role.repeat(8)+'|'+(role==='customer'?'00000000-0000-4000-8000-000000000011':'00000000-0000-4000-8000-000000000012'),allowed:()=>true,pending:()=>false,stopRing(){},clear(){},
      show:(key,title,body,ring)=>window.alerts.push({key,title,body,ring})}
  },role)
  page.on('pageerror',e=>errors.push(String(e)))
  // The provider previously used both roles on a phone shared with another customer.
  if(role==='provider')await page.addInitScript(({origin,own,other})=>{
    const key='helpaura.otp.'+origin
    if(localStorage.getItem(key))return
    const users=[own,other].map(id=>({id,role:'customer',verifiedId:origin+'|'+id,bookings:[]}))
    localStorage.setItem(key,JSON.stringify({users,jobs:[],session:''}))
  },{origin,own:user(n),other:user(3)})
  await page.addInitScript(()=>{window.HelpAuraGoogle={open(value){window.challengeSent=value}}})
  await page.addInitScript(()=>{
    window.routeCalls=0
    window.watching=false
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(ok){ok({coords:{latitude:10,longitude:76,accuracy:8},timestamp:Date.now()})},
      watchPosition(ok){
        window.watching=true
        window.moveGPS=lat=>ok({coords:{latitude:lat,longitude:76,accuracy:8},timestamp:Date.now()})
        queueMicrotask(()=>window.moveGPS(9.98))
        return 24
      },
      clearWatch(id){if(id===24)window.watching=false}
    }})
  })
  await page.route('**/*',async route=>{
    const req=route.request()
    if(req.url()==='https://test.invalid/')return route.fulfill({body:html,contentType:'text/html'})
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,content-type,authorization','access-control-allow-methods':'POST,OPTIONS'}
    if(req.url()==='https://routes.googleapis.com/directions/v2:computeRoutes'){
      const {origin,destination,travelMode}=req.postDataJSON()
      assert.equal(travelMode,'DRIVE')
      assert.deepEqual(origin.location.latLng,{latitude:9.98,longitude:76})
      assert.deepEqual(destination.location.latLng,{latitude:10,longitude:76})
      assert.equal(role,'provider')
      await page.evaluate(()=>window.routeCalls++)
      return route.fulfill({headers,json:testRoad()})
    }
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
    if(offline){
      const action=req.postDataJSON()?.p_action
      if(action!=='sync')attempts.push(action||req.url())
      return route.abort()
    }
    if(['pkce','refresh_token'].some(grant=>req.url()===origin+'/auth/v1/token?grant_type='+grant))return route.fulfill({headers,json:{
      access_token:'simulated-'+n,refresh_token:'fixture-'+n,expires_in:3600,user:{email:'test'+n+'@example.org',id:user(n),
      email_confirmed_at:'2026-01-01',identities:[{provider:'google'}]}}})
    if(req.url()!==origin+'/rest/v1/rpc/helpaura_work')return route.abort()
    try{
      assert.equal(req.headers().authorization,'Bearer simulated-'+n)
      const {p_role,p_action,p_payload,p_revision,p_code}=req.postDataJSON()
      assert.equal(p_role,role)
      assert.equal(p_code,undefined)
      assert.ok(!('phone' in p_payload))
      return route.fulfill({headers,json:rpc(n,p_role,p_action,p_payload,p_revision)})
    }catch(e){errors.push(String(e.stderr||e));return route.fulfill({headers,status:400,json:{}})}
  })
  await mapFixture(page)
  await page.goto('https://test.invalid/')
  await click(page,'step:2');await click(page,'role:'+role);await click(page,'google')
  await page.waitForFunction(()=>window.challengeSent)
  await page.evaluate(()=>window.helpAuraEmail('in.helpaura.mobile://auth/finish?code=9de3d245-8479-4231-9549-f4df01d7a7ff'))
  if(role==='provider')await registerProvider(page,true)
  await page.getByText(/^Connected ·/).waitFor()
  return page
}
try{
  const c=await open('customer',1),p=await open('provider',2)
  const registered=customer().workers.find(w=>w.name==='Maya')
  assert.deepEqual(registered.trades,['plumber','electrician'])
  assert.equal(registered.hourly,450)
  assert.match(registered.portrait,/^data:image\/jpeg;base64,/)
  assert.equal(registered.city,'Kochi')
  assert.ok(!JSON.stringify(registered).includes('sample.pdf'))
  await click(p,'online')
  await c.getByText('Connected · Worker online').waitFor()
  if(origin==='https://dznpdggejkekwlmmibtc.supabase.co'){
    assert.equal(sql("select count(*) from helpaura_private.push_devices where token in (repeat('customer',8),repeat('provider',8))"),'2')
    console.log('PASS Android push registration for both signed-in roles')
  }
  await click(p,'modal:alerts')
  await click(c,'tab:post')
  await c.fill('[name=title]','Repair kitchen tap')
  await c.fill('[name=details]','Loose tap')
  await c.fill('[name=address]','Test suite')
  await c.fill('[name=budget]','400')
  await submit(c,'post')
  await p.locator('.notice').filter({hasText:'Repair kitchen tap'}).waitFor()
  await click(p,'close')
  await p.getByText('Repair kitchen tap').waitFor()
  assert.equal(await p.locator('[data-act="modal:alerts"] i').count(),0)
  assert.equal(await p.evaluate(()=>window.alerts.filter(a=>a.body.includes('Repair kitchen tap')).length),1)
  await click(c,'tab:emergency');await click(c,'sample-issue')
  await click(c,'pick-pin')
  await c.locator('[data-gps]').click()
  await c.locator('[data-save-pin]').click()
  await click(c,'camera');await click(c,'camera-allow')
  await c.waitForFunction(()=>document.querySelector('video')?.videoWidth>0)
  await click(c,'capture');await click(c,'camera-use')
  await c.locator('#post img[src]').waitFor()
  await click(c,'requests');await click(c,'new-request')
  await c.locator('#post img[src]').waitFor()
  const fixture='android-preview/src/main/res/drawable-nodpi/launcher.png'
  await c.locator('#post [name=photo]').setInputFiles([fixture,fixture])
  await c.locator('#post img[src]').nth(2).waitFor()
  await click(c,'record')
  await c.getByText(/Recording ·/).waitFor()
  await c.waitForTimeout(600)
  await click(c,'record')
  await c.locator('audio[src]').waitFor({state:'attached'})
  await submit(c,'post')
  await p.locator('#urgent-popup').waitFor()
  await p.locator('[data-act="modal:alerts"] i').waitFor()
  await p.locator('[data-act^="open-urgent:"]').click()
  await c.locator('.urgent .job-summary').click()
  await c.getByText('Worker opened your request').waitFor()
  await p.locator('#job-popup img[src]').nth(2).waitFor()
  await p.locator('#job-popup audio[src]').waitFor({state:'attached'})
  assert.ok(await p.locator('#job-popup img').evaluateAll(els=>els.length===3&&els.every(el=>el.naturalWidth>0)))
  assert.equal(second().jobs.find(j=>j.urgent).delivery,null)
  await p.locator('#job-popup').filter({hasText:'Burst pipe'}).getByText('Send quote').click()
  await p.locator('[name=rate]').fill('500');await submit(p,'bid')
  await c.getByText('Open quotes (1)',{exact:true}).waitFor()
  assert.equal(await c.locator('.urgent-tabs .chosen').getAttribute('data-act'),'requests')
  await c.locator('.bids').getByText('₹500').waitFor()
  assert.equal(await c.getByText('Repair kitchen tap').count(),0)
  await click(c,'close-job');await click(c,'new-request')
  await c.fill('[name=details]','Second request draft')
  const urgent=second('presence',online).jobs.find(j=>j.urgent)
  second('bid',{id:urgent.id,bid:'e'.repeat(32),rate:650})
  await c.locator('.urgent-tabs [data-quote-count]').filter({hasText:'2'}).waitFor()
  assert.equal(await c.locator('[name=details]').inputValue(),'Second request draft')
  await click(c,'requests')
  await c.locator('.urgent .job-summary').click()
  await c.getByText('Open quotes (2)').waitFor()
  await c.locator('.bids').getByText('₹650').waitFor()
  const maya=c.locator('.bid').filter({hasText:'₹500'})
  assert.ok(await maya.locator('img').evaluate(el=>el.naturalWidth>0))
  await maya.getByText('View Maya').click()
  const preview=c.locator('#choose')
  await preview.getByText('Home repairs').waitFor()
  assert.ok(await preview.locator('img').evaluate(el=>el.naturalWidth>0))
  assert.doesNotMatch(await preview.innerText(),/sample.pdf|9876543210|@example.org/)
  await submit(c,'choose')
  await c.getByText('Selected',{exact:true}).waitFor()
  assert.equal(await c.locator('[data-quote-count]:visible').count(),0)
  assert.equal(second().jobs.some(j=>j.id===urgent.id),false)
  await click(p,'tab:bookings')
  await finishJob(c,p,'Burst pipe',true)
  const confirmed=customer().jobs.find(j=>j.id===urgent.id)
  assert.equal(confirmed.review.rating,5)
  assert.equal(confirmed.review.comment,'Great repair')
  assert.ok(confirmed.review.photo)
  assert.equal(confirmed.budget,500)
  await p.locator('.paid').filter({hasText:'Burst pipe'}).getByText('+₹500').waitFor()
  for(const side of [c,p]){
    await click(side,'tab:home')
    await side.locator('[data-act="modal:alerts"] i').waitFor()
    await click(side,'modal:alerts')
    const list=side.locator('.notice').filter({hasText:'Burst pipe'})
    for(const text of ['test wallet','Arrival verified','Work started','Work confirmed',side===p?'Earnings credited':'Worker credited']){
      await list.filter({hasText:text}).first().waitFor()
    }
    assert.equal(await list.filter({hasText:'Work confirmed'}).count(),1)
    assert.equal(await side.locator('[data-act="modal:alerts"] i').count(),0)
    await click(side,'close')
  }
  console.log('PASS live inbox, per-role unread indicators, Android bridge and wallet notices')
  await click(p,'tab:profile')
  await click(p,'page:performance')
  await p.getByText('Great repair').waitFor()
  await p.locator('.performance').waitFor()
  await c.locator('.provider').filter({hasText:'Maya'}).click()
  const ratedProvider=customer().workers.find(w=>w.name==='Maya')
  assert.match(await c.locator('.score-pill').innerText(),new RegExp(ratedProvider.rating.toFixed(1)))
  assert.doesNotMatch(await c.locator('main').innerText(),/Great repair/)
  await click(c,'back')
  console.log('PASS worker performance and private written feedback with shared profile score')
  // Clear the published price and check a customer offer starts empty.
  await click(p,'tab:profile');await click(p,'modal:edit')
  await p.fill('#edit [name=rate]','')
  await p.selectOption('#edit [name=unit]','day')
  await submit(p,'edit')
  await click(c,'tab:home')
  await saveAddress(c,'Sample private address')
  const card=c.locator('.provider').filter({hasText:'Maya'})
  await card.getByText('Rate on request').waitFor()
  await card.click()
  await click(c,'modal:book')
  assert.equal(await c.inputValue('#book [name=budget]'),'')
  await c.selectOption('#book [name=unit]','day')
  await c.fill('#book [name=budget]','850')
  assert.match(await c.locator('#book output').innerText(),/1 day.*₹850\/day/)
  await click(c,'close');await click(c,'back')
  await click(p,'tab:home');await click(p,'online')
  await c.locator('.provider').filter({hasText:'Maya'}).getByText('Busy').waitFor()
  await card.click()
  await c.getByText('Busy',{exact:true}).waitFor()
  await click(c,'modal:book')
  await c.selectOption('#book [name=service]','electrician')
  await c.fill('#book [name=budget]','550')
  assert.equal(await c.inputValue('#book [name=address]'),'Sample private address')
  await submit(c,'book')
  const scheduled=c.locator('.job').filter({hasText:'Electrician service'})
  await scheduled.waitFor()
  assert.doesNotMatch(await scheduled.innerText(),/Sample private address/)
  await click(p,'online')
  const incoming=p.locator('.job').filter({hasText:'Electrician service'})
  assert.equal(await incoming.locator('.job-ref').innerText(),await scheduled.locator('.job-ref').innerText())
  await incoming.locator('.job-summary').click()
  await p.locator('#job-popup').getByText('Accept booking').click()
  await scheduled.locator('.job-summary').click()
  await c.locator('#job-popup').getByText('Chat & voice').waitFor()
  assert.equal(await c.locator('[data-act^="call:"]').count(),0)
  await c.locator('#test-payment').waitFor()
  await submit(c,'test-payment')
  await c.locator('#job-popup').getByText('Call in app').click()
  await p.locator('[data-phone=answer]').click()
  assert.ok(await p.evaluate(()=>window.alerts.some(a=>a.ring&&a.title==='Incoming call')))
  for(const side of [c,p]){
    await side.locator('.call-status').filter({hasText:'Connected'}).waitFor({timeout:25000})
    await side.waitForFunction(()=>document.querySelector('#call audio')?.srcObject?.getAudioTracks()[0]?.readyState==='live')
  }
  await c.locator('[data-phone=end]').click()
  await p.getByText('Call ended').waitFor()
  await p.locator('[data-phone=end]').click()
  await click(c,'close-job')
  console.log('PASS booking a secondary service offline and accepting after reconnect')
  // Simulate loss of connectivity while both accounts still have active work.
  // A local removal must succeed without any RPC, auth logout or token refresh.
  const files=page=>page.evaluate(()=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('hepaura-media')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const read=open.result.transaction('files').objectStore('files').getAllKeys()
      read.onsuccess=()=>resolve(read.result)
      read.onerror=()=>reject(read.error)
      open.result.close()
    }
  }))
  const snapshot=()=>sql("select "+['auth.users','helpaura_private.pilot_members','helpaura_private.pilot_jobs',
    'helpaura_private.pilot_workers','helpaura_private.pilot_media'].map(table=>
    "(select md5(jsonb_agg(to_jsonb(r) order by to_jsonb(r))::text) from "+table+" r)").join(','))
  async function remove(page,n){
    await click(page,'tab:profile')
    await click(page,'modal:remove')
    await page.getByText(/stay on the server/).waitFor()
    await page.getByText('Keep on this device').click()
    const initial=await files(page)
    assert.ok(initial.some(k=>k.startsWith('refresh:')))
    if(n===2)assert.ok(initial.some(k=>k.startsWith('proof:')))
    await click(page,'modal:remove')
    await page.fill('[name=confirmation]','remove')
    await submit(page,'remove-profile')
    await page.locator('.intro').waitFor()
    assert.equal((await files(page)).some(k=>/^(refresh|proof):/.test(k)),false)
    const storage=await page.evaluate(()=>JSON.stringify(localStorage))
    assert.ok(!storage.includes('sample.pdf')&&!storage.includes(user(n)))
    if(n===2)assert.ok(storage.includes(user(3)))
    await page.reload()
    await page.locator('.intro').waitFor()
  }
  offline=true
  const before=snapshot()
  await remove(p,2)
  await remove(c,1)
  assert.deepEqual(attempts,[])
  assert.equal(snapshot(),before)
  assert.equal(customer('media',{file:chatFile}).media,voice)
  assert.equal(customer('media',{file:created.photo}).media,photo)
  console.log('PASS both roles remove local credentials and documents offline, all shared records preserved')
  const fields={name:'Maya',trade:'plumber',trades:['plumber']}
  assert.throws(()=>worker('sync',{...fields,unit:'week',rate:400}))
  assert.throws(()=>worker('sync',{...fields,portrait:'data:text/html;base64,YWJj'}))
  const listed=()=>customer().workers.find(w=>w.id===direct.providerId)
  worker('sync',{...fields,unit:'day',portrait:photo})
  assert.equal(listed().portrait,photo)
  assert.equal(listed().hourly,undefined)
  assert.equal(listed().rate,undefined)
  assert.throws(()=>customer('post',{...direct,id:'2'.repeat(32)}))
  const daily={...direct,id:'3'.repeat(32),schedule:{...post.schedule,unit:'day',rate:1200,periods:99}}
  assert.equal(customer('post',daily).jobs.find(j=>j.id===daily.id).budget,1200)
  worker('sync',{...fields,rate:1200,unit:'day',portrait:''})
  assert.equal(listed().portrait,undefined)
  assert.equal(listed().unit,'day')
  assert.throws(()=>customer('post',{...daily,id:'4'.repeat(32),schedule:{...daily.schedule,unit:'hour'}}))
  assert.throws(()=>customer('post',{...daily,id:'4'.repeat(32),schedule:{...daily.schedule,rate:10}}))
  const monthly={...post,id:'5'.repeat(32),schedule:{start:'2028-01-31T10:00',end:'2028-02-29T10:01',rate:9000,unit:'month'}}
  assert.equal(customer('post',monthly).jobs.find(j=>j.id===monthly.id).budget,18000)
  worker('bid',{id:monthly.id,bid,rate:7500})
  assert.equal(customer('choose',{id:monthly.id,bid}).jobs.find(j=>j.id===monthly.id).budget,15000)
  worker('sync',{...fields,unit:'month',rate:9000})
  const monthEnd={...direct,id:'6'.repeat(32),schedule:{...monthly.schedule,end:'2028-02-29T10:00'}}
  assert.equal(customer('post',monthEnd).jobs.find(j=>j.id===monthEnd.id).budget,9000)
  const extra={id:monthEnd.id}
  worker('accept',extra)
  customer('test_payment',extra)
  worker('depart',extra)
  worker('arrive',extra)
  const pin=mine(customer(),extra.id).arrivalCode
  const wrong=pin==='1111'?'2222':'1111'
  for(let i=0;i<5;i++)assert.equal(worker('verify',{...extra,code:wrong}).verifyError,i===4?'locked':'incorrect')
  assert.equal(worker('verify',{...extra,code:pin}).verifyError,'locked')
  assert.throws(()=>worker('start_work',extra))
  // Advance the cooldown in the disposable database only.
  sql("update helpaura_private.pilot_jobs set body=body-'retryAt' where id='"+extra.id+"'")
  worker('verify',{...extra,code:pin})
  worker('start_work',extra)
  const parallel={id:daily.id}
  worker('accept',parallel);customer('test_payment',parallel);worker('depart',parallel);worker('arrive',parallel)
  worker('verify',{...parallel,code:mine(customer(),daily.id).arrivalCode})
  assert.throws(()=>worker('start_work',parallel))
  worker('finish_work',extra)
  worker('start_work',parallel)
  assert.equal(mine(customer(),extra.id).completed,undefined)
  console.log('PASS attempt cooldown, one active timer per worker, independent jobs')
  console.log('PASS unpublished pricing, offers, portrait visibility, rate enforcement, calendar months and quote totals')
  assert.deepEqual(errors,[])
  console.log('PASS two signed-in browser sessions backed by PostgreSQL: alert, receipt, two live emergency quotes, choice and completion')
}finally{await browser.close()}
