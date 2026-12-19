import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined})
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true})
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(7800)
  await page.route('https://demo.invalid/**',r=>r.fulfill({contentType:'text/html',body:readFileSync('www/index.html','utf8')}))
  await page.addInitScript(()=>{
    window.HelpAuraAlerts={enable(){},allowed(){return false},clear(){},pending(){return !!window.destination},
      destination(){const d=window.destination;delete window.destination;return d}}
  })
  const tap=a=>page.locator('[data-act="'+a+'"]').first().click()
  const notice=async key=>page.evaluate(key=>{
    window.destination=key
    window.dispatchEvent(new Event('helpaura-inbox'))
  },key)
  await page.goto('https://demo.invalid/')
  for(const a of ['step:2','role:customer','demo'])await tap(a)
  await page.evaluate(()=>{
    const data=JSON.parse(localStorage.getItem('hepaura.v1'))
    const job={id:'paid',owner:'customer',assigned:'provider',postedAt:Date.now(),address:'A road',phone:'',details:'',
      date:'',budget:100,testPaid:true,urgent:false,category:'plumber',title:'Clean tap',providerId:'p1',
      workStartedAt:Date.now()-100000,workEndedAt:Date.now(),completed:'2026-12-01',completedAt:Date.now()}
    data.jobs.unshift(job,{...job,id:'room',providerId:undefined,completed:undefined,workEndedAt:undefined,title:'Repair drain',messages:[{sender:'provider',text:'Ready?'}]})
    data.users.find(u=>u.id==='customer').notices.unshift({id:'paid:confirmed',title:'Work confirmed',body:'Clean tap',time:'Today'})
    localStorage.setItem('hepaura.v1',JSON.stringify(data))
  })
  await page.reload()
  await page.locator('#review-work').getByRole('button',{name:'Rate later'}).click()
  await page.reload()
  await tap('modal:alerts')
  await page.locator('button.notice').filter({hasText:'Work confirmed'}).first().click()
  await page.locator('#job-popup').getByText('Clean tap').waitFor()
  await tap('rate:paid')
  await page.locator('[name=rating][value="4"]').check()
  await page.fill('[name=comment]','Prompt and helpful')
  await page.locator('#review-work [type=submit]').click()
  await page.locator('#job-popup').getByText('Prompt and helpful').waitFor()
  await tap('close-job')
  await page.locator('#job-popup').waitFor({state:'hidden'})
  await notice('room:message-0')
  await page.locator('#thread').waitFor()
  await tap('close')
  await page.locator('#sheet').waitFor({state:'hidden'})
  await notice('paid:credit')
  await page.locator('#job-popup').getByText('Clean tap').waitFor()
  assert.equal(await page.locator('[data-act="rate:paid"]').count(),0)
  await page.evaluate(()=>{
    const db=JSON.parse(localStorage.getItem('hepaura.v1'))
    db.users.push({...db.users[0],id:'provider',role:'provider',name:'Worker',online:true,notices:[],activity:{}})
    localStorage.setItem('hepaura.v1',JSON.stringify(db))
    sessionStorage.setItem('hepaura.v1','provider')
  })
  await page.reload()
  await tap('tab:profile')
  await tap('page:performance')
  await page.getByText('Prompt and helpful').waitFor()
  assert.match(await page.locator('.performance').innerText(),/4\.0/)
  assert.deepEqual(errors,[])
  console.log('PASS notification deep links into job and chat, one reminder on reopen, rate later, private performance and review')
}finally{await browser.close()}
