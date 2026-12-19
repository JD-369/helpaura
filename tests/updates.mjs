import {mapFixture} from './google-maps.mjs'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {containsPhone} from '../src/contact.ts'

for(const value of ['9876543210','+91 (98765) 43-210','+44 123 4567','९८७६५४३२१०','９８７６５４３２１０',
  'oiuyytrrew','O I U Y Y T R R E W','9q8w7e6r5t','98765 43 two one zero','nine eight seven six five four three two one zero',
  'nineeightsevensixfivefourthreetwoonezero','double nine 87 65 43 21','98OO11llOO','9️⃣8️⃣7️⃣6️⃣5️⃣4️⃣3️⃣2️⃣1️⃣0️⃣']){
  assert.ok(containsPhone(value),value)
}
assert.ok(containsPhone('43-210',['call me 98765']))
for(const value of ['By 10:30 please','Can you repair your pipe?','Please quote ₹350 for 2 hours','Meet at flat 12B','We will see you tomorrow']){
  assert.equal(containsPhone(value),false,value)
}
console.log('PASS contact filter')
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:['--disable-gpu']})
try{
  const page=await browser.newPage({viewport:{width:404,height:824},hasTouch:true,isMobile:true,
    geolocation:{latitude:9.97,longitude:76.28},permissions:['geolocation']})
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',error=>errors.push(String(error)))
  await page.route('https://helpaura.test/**',r=>r.fulfill({contentType:'text/html',body:readFileSync(new URL('../www/index.html',import.meta.url))}))
  let requests=0
  await mapFixture(page)
  await page.route('https://geocode.googleapis.com/v4/geocode/location/**',r=>{
    requests++
    return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{results:[{formattedAddress:'8, Test Road, Kochi, Kerala',addressComponents:[{longText:'Kochi',types:['locality']},{longText:'Kerala',types:['administrative_area_level_1']}]}]}})
  })
  const click=action=>page.locator('[data-act="'+action+'"]').first().click()
  const field=name=>page.locator('[name="'+name+'"]')
  await page.goto('https://helpaura.test/')
  assert.equal(await page.title(),'HelpAura')
  await click('step:2');await click('role:customer');await click('demo')
  assert.equal(requests,0)
  await click('modal:location');await click('modal:manage-places');await field('nickname').fill('Home');await click('locate')
  await page.getByText(/Approximate address/).waitFor()
  assert.equal(await field('address').inputValue(),'8, Test Road, Kochi, Kerala')
  await page.locator('#set-location [type=submit]').click()
  await click('tab:profile')
  assert.doesNotMatch(await page.locator('main').innerText(),/Test Road|aisha@/)
  await page.getByText('Saved addresses').click()
  await field('nickname').fill('Work')
  await field('city').fill('Kochi')
  await field('address').fill('9, Second Street')
  await click('pick-pin')
  await page.locator('[data-gps]').click()
  await page.locator('[data-save-pin]').click()
  await page.locator('#set-location [type=submit]').click()
  await page.reload()
  await page.locator('.location-text').filter({hasText:'Work'}).waitFor()
  await click('modal:location')
  await page.locator('.place button').filter({hasText:'Test Road'}).click()
  await page.locator('.location-text').filter({hasText:'Home'}).waitFor()
  await click('modal:location')
  assert.equal(await page.locator('#set-location').count(),0)
  await click('modal:manage-places')
  await page.locator('.place').filter({hasText:'Second Street'}).locator('[data-act^="forget-address:"]').click()
  assert.equal(await page.locator('.place').filter({hasText:'Second Street'}).count(),0)
  await click('close');await click('tab:profile')
  await click('modal:edit')
  await field('photo').setInputFiles(fileURLToPath(new URL('../android-preview/src/main/res/drawable-nodpi/launcher.png',import.meta.url)))
  await page.locator('#edit .avatar img').waitFor()
  await page.locator('#edit [type=submit]').click()
  await page.reload();await click('tab:profile')
  await page.locator('.profile-link img').waitFor()
  await click('tab:home');await click('provider:p1');await click('modal:chat')
  await field('message').fill('oiuyytrrew');await page.getByLabel('Send message').click()
  await page.locator('#chat .error').filter({hasText:'Phone numbers'}).waitFor()
  assert.equal(await page.locator('.messages .mine').count(),0)
  await click('close');await click('modal:book')
  assert.equal(await page.locator('#book input,#book textarea').last().getAttribute('name'),'address')
  await page.evaluate(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_,fail)=>fail({code:1})}}))
  assert.equal(await field('address').isEditable(),false)
  assert.equal(await page.locator('#book [data-act=locate]').count(),0)
  assert.equal(await field('address').inputValue(),'8, Test Road, Kochi, Kerala')
  await click('close');await click('back');await click('tab:post')
  await click('locate');await page.getByText(/permission denied/).waitFor()
  await field('title').fill('Keep my draft');await click('requests');await click('new-request')
  assert.equal(await field('title').inputValue(),'Keep my draft')
  assert.deepEqual(errors,[])
  console.log('PASS location autofill, permission denial, profile photo, address order, draft retention and profile chat')
}finally{await browser.close()}
