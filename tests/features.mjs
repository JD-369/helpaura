import {communication} from './communication.mjs'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {quote,expiration,refundFor} from '../src/pricing.ts'

const start='2099-09-15T09:30',end='2099-09-16T21:30'
assert.equal(quote(start,end,350).total,12600)
assert.equal(quote(start,end,350,0,'day').total,700)
assert.equal(quote('2099-01-31T09:30','2099-02-28T09:30',9500,0,'month').total,9500)
assert.equal(quote('2099-01-31T09:30','2099-02-28T09:31',9500,0,'month').total,19000)
assert.throws(()=>quote(end,start,350))
assert.throws(()=>quote(start,start,350))
assert.throws(()=>quote(start,end,0))
assert.deepEqual(refundFor(12600,false),{deduction:0,refund:12600})
assert.deepEqual(refundFor(12600,true),{deduction:9450,refund:3150})
assert.equal(expiration(60,0),3600000)
for(const invalid of [0,61,1.5,NaN])assert.throws(()=>expiration(invalid))
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:[
  '--disable-backgrounding-occluded-windows','--disable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding',
  '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required'
]})
const ctx=await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true})
ctx.setDefaultTimeout(12000)
const body=readFileSync(new URL('../www/index.html',import.meta.url))
await ctx.route('https://hepaura.test/**',route=>route.fulfill({body,contentType:'text/html'}))
const errors=[]
const c=await ctx.newPage(),p=await ctx.newPage()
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
try{
  for(const page of [c,p]){
    page.on('pageerror',err=>{console.error(err);errors.push(String(err))})
    await page.goto('https://hepaura.test/')
    await act(page,'step:2')
  }
  await act(c,'role:customer');await act(c,'demo')
  await act(p,'role:provider');await act(p,'demo');await c.bringToFront()
  const client=await ctx.newCDPSession(c)
  const box=await c.locator('.offer0').boundingBox()
  for(const [i,x] of [280,220,140,90].entries()){
    await client.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x,y:box.y+30}]})
  }
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await c.waitForFunction(()=>document.querySelector('.slides').scrollLeft>160)
  await act(c,'provider:p1');await c.locator('.pcc').waitFor();await act(c,'back')
  await act(c,'provider:p2');assert.equal(await c.locator('.pcc').count(),0);await act(c,'back')
  await act(c,'tab:profile');await act(c,'modal:edit')
  await fill('name','Demo Customer');await fill('phone','9998887777');await fill('address','Garden shed')
  await submit('edit')
  await c.reload();await act(c,'tab:post')
  assert.equal(await c.locator('[name=address]').inputValue(),'Garden shed')
  await fill('title','Fix fence');await fill('details','Loose boards')
  await act(c,'modal:categories');await c.locator('#filter-categories').fill('garden')
  assert.equal(await c.locator('.extra-tile:visible').count(),1)
  await act(c,'trade:gardening')
  await fill('date',start.slice(0,10));await fill('time','09:30')
  await fill('endDate',end.slice(0,10));await fill('endTime','21:30');await fill('budget','350')
  assert.match(await c.locator('output').innerText(),/12,600/)
  const unit=c.locator('select[name=unit]')
  await unit.selectOption('day')
  assert.match(await c.locator('output').innerText(),/2 days.*₹350\/day[\s\S]*₹700/)
  await unit.selectOption('month')
  assert.match(await c.locator('output').innerText(),/1 month.*₹350\/month[\s\S]*₹350/)
  await unit.selectOption('hour')
  const photo=fileURLToPath(new URL('../android-preview/src/main/res/drawable-nodpi/launcher.png',import.meta.url))
  await c.locator('[name=photo]').setInputFiles([photo,photo])
  await c.locator('.preview img').nth(1).waitFor()
  await recording()
  await submit('post')
  await act(c,'requests')
  for(const page of [p,c]){
    const row=page.locator('.job').filter({hasText:'Fix fence'})
    await row.waitFor()
    assert.doesNotMatch(await row.innerText(),/Garden shed|Loose boards/)
    assert.equal(await row.locator('img,audio').count(),0)
    await row.locator('.job-summary').click()
  }
  await job(p).locator('img[src]').nth(1).waitFor()
  await job(p).locator('.note-player').waitFor()
  assert.equal(await job(c).locator('.contact').count(),0)
  await job(p).getByText('Send quote').click()
  await p.locator('#bid [name=rate]').fill('350')
  await p.locator('#bid button[type=submit]').click()
  await job(c).getByText('View Rahul Menon').click()
  await submit('choose')
  await act(p,'mine')
  await communication(c,p)
  await act(c,'tab:emergency')
  assert.equal(await c.locator('[name=expiry]').inputValue(),'60')
  await fill('expiry','1');await fill('title','Urgent water leak')
  await submit('post')
  await act(c,'requests')
  await c.locator('.job').filter({hasText:'Urgent water leak'}).waitFor()
  await c.clock.setFixedTime(new Date(Date.now()+62000))
  await c.locator('.job').filter({hasText:'Urgent water leak'}).waitFor({state:'detached'})
  assert.deepEqual(errors,[])
  console.log('PASS refund recalculation and expiry')
}finally{await browser.close()}
