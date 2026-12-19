import {mapFixture,testRoad} from './google-maps.mjs'
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { validPin, parseRoad, roadPosition, tripSummary, tripFraction } from '../src/routing.ts'

assert.equal(validPin({lat:90,lon:181}),false)
const road=parseRoad(testRoad(120,240))
assert.equal(road.path.length,3)
const broken=testRoad()
broken.routes[0].legs[0].steps[0].staticDuration='bad'
assert.throws(()=>parseRoad(broken))
const halfway=roadPosition(road,{lat:9.99,lon:76})
assert.equal(halfway.metres,1000)
assert.equal(halfway.seconds,240)
assert.ok(roadPosition(road,{lat:9.99,lon:76.01}).offRoute>1000)
const start=tripSummary(undefined,{metres:2000,seconds:360},10)
assert.equal(tripFraction(tripSummary(start,halfway,20)),.5)
assert.equal(tripFraction(tripSummary(start,{metres:2100,seconds:370},30)),0)
assert.equal(tripFraction(tripSummary(start,{metres:0,seconds:0},40)),1)
assert.throws(()=>parseRoad({routes:[]}))
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined})
const errors=[]
try{
  for(const role of ['customer','provider']){
    const p=await browser.newPage({viewport:{width:360,height:760},isMobile:true,hasTouch:true})
    p.on('pageerror',err=>errors.push(String(err)))
    p.setDefaultTimeout(10000)
    let routes=0
    await p.route('**/*',r=>{
      const url=r.request().url()
      if(url==='https://demo.invalid/')return r.fulfill({contentType:'text/html',body:readFileSync('www/index.html','utf8')})
      if(url.startsWith('https://routes.googleapis.com/')){
        routes++
        return r.abort()
      }
      if(url.startsWith('https://places.googleapis.com/v1/places:searchText')){
        assert.equal(r.request().postDataJSON().textQuery,'Main Street')
        return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{places:[{
          location:{latitude:10,longitude:76},displayName:{text:'Main Street'},formattedAddress:'Kochi'
        }]}})
      }
      return r.abort()
    })
    await mapFixture(p)
    await p.addInitScript(()=>{
      Object.defineProperty(navigator,'geolocation',{value:{
        watchPosition(ok,fail){
          window.tracking=true
          queueMicrotask(()=>window.allowed?ok({coords:{latitude:9.98,longitude:76,accuracy:5},timestamp:Date.now()}):fail({code:1}))
          return 42
        },
        clearWatch(){window.tracking=false}
      }})
    })
    const tap=a=>p.locator('[data-act="'+a+'"]').first().click()
    await p.goto('https://demo.invalid/')
    for(const a of ['step:2','role:'+role,'demo'])await tap(a)
    if(role==='customer'){
      await tap('modal:location')
      await tap('modal:manage-places')
      await p.fill('#set-location [name=nickname]','Home')
      await p.fill('#set-location [name=address]','Main Street')
      await tap('pick-pin')
      await p.frameLocator('#trip-map .street-map').locator('#map').click()
      await p.locator('[data-save-pin]:enabled').waitFor()
      await p.fill('#trip-map input','Main Street')
      await p.locator('[data-find]').click()
      await p.locator('.place-matches button').click()
      await p.locator('[data-save-pin]').click()
      await p.locator('#set-location [type=submit]').click()
      await tap('tab:post')
      await p.getByText('Pin set · Adjust on map').waitFor()
      await p.fill('#post [name=address]','Flat 4, Main Street')
      await p.getByText('Pin set · Adjust on map').waitFor()
      await p.fill('#post [name=address]','Different address')
      await p.getByText('Set map pin',{exact:true}).waitFor()
      await p.evaluate(()=>document.querySelector('meta[name=maps-key]').content='')
      await tap('pick-pin')
      await p.locator('.tile-error').filter({hasText:'Google Maps unavailable'}).waitFor()
      await p.fill('#trip-map input','91,76')
      await p.locator('[data-find]').click()
      assert.equal(await p.locator('[data-save-pin]').isDisabled(),true)
      await p.fill('#trip-map input','10.01,76')
      await p.locator('[data-find]').click()
      await p.locator('[data-save-pin]').click()
      await p.getByText('Pin set · Adjust on map').waitFor()
    }
    await p.evaluate(()=>{
      const data=JSON.parse(localStorage.getItem('hepaura.v1'))
      data.jobs.unshift({id:'map-test',title:'Kitchen tap repair',owner:'customer',providerId:'p1',assigned:'provider',
        category:'plumber',address:'Main Street, Kochi',details:'',phone:'',date:'2027-01-01',postedAt:Date.now(),
        budget:500,departed:Date.now(),testPaid:true,urgent:false,pin:{lat:10,lon:76},
        trip:{metres:1000,seconds:240,initial:2000,at:Date.now()-90000}})
      localStorage.setItem('hepaura.v1',JSON.stringify(data))
    })
    await p.reload()
    await tap('tab:bookings')
    await p.locator('[data-job="map-test"] .job-summary').click()
    if(role==='customer'){
      await p.getByText(/Last known distance/).waitFor()
      assert.equal(await p.locator('[data-eta]').innerText(),'—')
      assert.equal(await p.locator('.trip-rail').getAttribute('aria-valuenow'),'50')
      assert.equal(routes,0)
    }else{
      await tap('gps:map-test')
      await p.getByText(/Location blocked/).waitFor()
      await p.evaluate(()=>window.allowed=true)
      await tap('gps:map-test')
      await p.getByText(/Direct distance/).waitFor()
      assert.equal(await p.locator('[data-eta]').innerText(),'—')
      assert.equal(await p.locator('[data-distance]').innerText(),'2.2 km')
      assert.ok(await p.evaluate(()=>window.tracking))
      await tap('expand-route')
      await p.frameLocator('#trip-map .street-map').locator('.worker-dot').waitFor()
      assert.equal(routes,1)
      const target=new URL(await p.locator('.maps-link').getAttribute('href'))
      assert.equal(target.hostname,'www.google.com')
      assert.equal(target.searchParams.get('destination'),'10,76')
      await p.locator('[data-map-close]').click()
      await tap('arrive:map-test')
      await p.locator('#verify-arrival').waitFor()
      assert.equal(await p.evaluate(()=>window.tracking),false)
      const job=await p.evaluate(()=>JSON.parse(localStorage.getItem('hepaura.v1')).jobs.find(j=>j.id==='map-test'))
      assert.ok(!job.trip&&!job.pin)
    }
    await p.close()
  }
  assert.deepEqual(errors,[])
  console.log('PASS saved pins, manual address edits, stale ETA, denied permission, GPS retry, unavailable route and arrival cleanup')
}finally{await browser.close()}
