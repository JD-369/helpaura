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
const post={id,category:'cleaning',title:'Clean',address:'Sample unit',schedule:{start:'2027-06-01T10:00',end:'2027-06-02T10:00',rate:350}}
const customer=(...a)=>rpc(1,'customer',...a)
const worker=(...a)=>rpc(2,'provider',...a)
const second=(...a)=>rpc(3,'provider',...a)
const photo='data:image/jpeg;base64,/9j/2Q==',voice='data:audio/webm;base64,GkXfow=='
assert.throws(()=>customer('post',{...post,photo:'data:text/html;base64,YWJjZA=='}))
const created=customer('post',{...post,photo,voice}).jobs[0]
assert.equal(created.budget,8400)
assert.equal(customer('media',{file:created.photo}).media,photo)
assert.throws(()=>worker('media',{file:created.photo}))
assert.throws(()=>rpc(3,'customer','media',{file:created.photo}))
assert.throws(()=>sql('set role authenticated;select * from helpaura_private.pilot_media'))
assert.equal(worker().jobs[0].address,'Shared after acceptance')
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
const direct={...post,id:'d'.repeat(32),category:'plumber',providerId:sql('select handle from helpaura_private.pilot_workers where uid=\''+user(2)+'\'')}
customer('post',direct)
assert.equal(second().jobs.length,0)
worker('accept',{id:direct.id})
worker('message',{id:direct.id,text:'Hello'})
assert.equal(customer().jobs[0].messages[0].text,'Hello')
worker('message',{id:direct.id,text:'',voice})
const chatFile=customer().jobs[0].messages[1].voice
assert.equal(customer('media',{file:chatFile}).media,voice)
assert.throws(()=>second('media',{file:chatFile}))
worker('presence',{online:false})
second('presence',{online:false})
console.log('PASS signed-in isolation, multi-worker quotes, offline gating, direct booking and chat')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
const html=readFileSync('www/index.html','utf8')
const errors=[]
const click=(page,act)=>page.locator('[data-act="'+act+'"]').first().click()
const submit=(page,id)=>page.locator('#'+id+' button[type=submit]').click()
const origin=readFileSync('www/auth-origin.txt','utf8').trim()
async function open(role,n){
  const page=await browser.newPage({viewport:{width:360,height:740}})
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>errors.push(String(e)))
  await page.addInitScript(()=>{window.HelpAuraGoogle={open(value){window.challengeSent=value}}})
  await page.route('**/*',async route=>{
    const req=route.request()
    if(req.url()==='https://test.invalid/')return route.fulfill({body:html,contentType:'text/html'})
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,content-type,authorization','access-control-allow-methods':'POST,OPTIONS'}
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
    if(req.url()===origin+'/auth/v1/token?grant_type=pkce')return route.fulfill({headers,json:{
      access_token:'simulated-'+n,expires_in:3600,user:{email:'test'+n+'@example.org',id:user(n),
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
  assert.equal(registered.city,'Kochi')
  assert.ok(!JSON.stringify(registered).includes('sample.pdf'))
  await click(p,'online')
  await c.getByText('Connected · Worker online').waitFor()
  await click(c,'tab:post')
  await c.fill('[name=title]','Repair kitchen tap')
  await c.fill('[name=details]','Loose tap')
  await c.fill('[name=address]','Test suite')
  await submit(c,'post')
  await p.getByText('Repair kitchen tap').waitFor()
  await click(c,'tab:emergency');await click(c,'sample-issue')
  await click(c,'camera');await click(c,'camera-allow')
  await c.waitForFunction(()=>document.querySelector('video')?.videoWidth>0)
  await click(c,'capture')
  await c.locator('#post img[src]').waitFor()
  await click(c,'requests');await click(c,'new-request')
  await c.locator('#post img[src]').waitFor()
  await click(c,'record')
  await c.getByText(/Recording ·/).waitFor()
  await c.waitForTimeout(600)
  await click(c,'record')
  await c.locator('audio[src]').waitFor()
  await submit(c,'post')
  await p.locator('#urgent-popup').waitFor()
  await p.locator('[data-act^="open-urgent:"]').click()
  await c.getByText('Worker opened your request').waitFor()
  await p.locator('.urgent img[src]').waitFor()
  await p.locator('.urgent audio[src]').waitFor()
  assert.ok(await p.locator('.urgent img').evaluate(el=>el.naturalWidth>0))
  assert.equal(second().jobs.find(j=>j.urgent).delivery,null)
  await p.locator('.job').filter({hasText:'Burst pipe'}).getByText('Send quote').click()
  await p.locator('[name=rate]').fill('500');await submit(p,'bid')
  await c.getByText('Open quotes (1)',{exact:true}).waitFor()
  assert.equal(await c.locator('.urgent-tabs .chosen').getAttribute('data-act'),'requests')
  await c.locator('.bids').getByText('₹500').waitFor()
  assert.equal(await c.getByText('Repair kitchen tap').count(),0)
  await click(c,'new-request')
  await c.fill('[name=details]','Second request draft')
  const urgent=second('presence',online).jobs.find(j=>j.urgent)
  second('bid',{id:urgent.id,bid:'e'.repeat(32),rate:650})
  await c.locator('.urgent-tabs [data-quote-count]').filter({hasText:'2'}).waitFor()
  assert.equal(await c.locator('[name=details]').inputValue(),'Second request draft')
  await click(c,'requests')
  await c.getByText('Open quotes (2)').waitFor()
  await c.locator('.bids').getByText('₹650').waitFor()
  await c.locator('.bid').filter({hasText:'₹500'}).getByRole('button').click();await submit(c,'choose')
  await c.getByText('Selected',{exact:true}).waitFor()
  assert.equal(await c.locator('[data-quote-count]:visible').count(),0)
  assert.equal(second().jobs.some(j=>j.id===urgent.id),false)
  await click(p,'tab:bookings')
  await p.locator('.job').filter({hasText:'Burst pipe'}).getByText('Start journey').click()
  await p.getByText('Mark complete').click()
  await c.locator('.job').filter({hasText:'Burst pipe'}).getByText('Completed').waitFor()
  // Both roles must confirm, and the server can only remove its caller.
  const confirm={confirmation:'delete'}
  assert.throws(()=>worker('delete_account',{}))
  assert.throws(()=>worker('delete_account',{...confirm,uid:user(1)}))
  assert.equal(worker('delete_account',confirm).blocked,true)
  assert.equal(customer('delete_account',confirm).blocked,true)
  await click(p,'tab:profile')
  await click(p,'modal:delete')
  await p.fill('[name=confirmation]','delete')
  await submit(p,'delete-account')
  await p.getByText(/Complete or cancel accepted bookings before/).waitFor()
  await p.getByText('Keep my account').click()
  worker('depart',{id})
  worker('complete',{id})
  worker('depart',{id:direct.id})
  worker('complete',{id:direct.id})
  const pending={...direct,id:'8'.repeat(32),schedule:{...post.schedule,rate:450}}
  customer('post',pending)
  const extra={...post,id:'9'.repeat(32)}
  customer('post',extra)
  worker('bid',{id:extra.id,bid:'7'.repeat(32),rate:550})
  async function remove(page){
    await click(page,'tab:profile')
    await click(page,'modal:delete')
    await page.fill('[name=confirmation]','delete')
    await submit(page,'delete-account')
    await page.locator('.intro').waitFor()
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('sample.pdf')),false)
  }
  await remove(p)
  assert.throws(()=>worker())
  assert.ok(customer().jobs.find(j=>j.id===pending.id).cancelled)
  assert.equal(customer().jobs.find(j=>j.id===id).quotes.find(q=>q.id===bid).name,'Former provider')
  assert.equal(customer().jobs.find(j=>j.id===extra.id).quotes.length,0)
  assert.throws(()=>customer('media',{file:chatFile}))
  assert.throws(()=>second('media',{file:created.photo}))
  assert.ok(!second().jobs.some(j=>j.id===direct.id||j.id===urgent.id))
  await remove(c)
  assert.throws(()=>customer())
  assert.equal(sql('select count(*) from helpaura_private.pilot_media'),'0')
  assert.equal(sql('select count(*) from auth.users'),'2')
  assert.equal(sql('select count(*) from helpaura_private.pilot_members'),'1')
  console.log('PASS self-only deletion, confirmation, active work, closed-job privacy and media cleanup')
  assert.deepEqual(errors,[])
  console.log('PASS two signed-in browser sessions backed by PostgreSQL: alert, receipt, two live emergency quotes, choice and completion')
}finally{await browser.close()}
