import {readFileSync} from 'node:fs'
export const testRoad=(first=180,last=180)=>({routes:[{legs:[{steps:[first,last].map((seconds,i)=>({
  distanceMeters:1000,staticDuration:seconds+'s',
  polyline:{geoJsonLinestring:{coordinates:[[76,i?9.99:9.98],[76,i?10:9.99]]}}
}))}]}]})
// Use the packaged frame and real MessageChannel with a deterministic Maps SDK.
export async function mapFixture(page){
  await page.addInitScript(()=>{
    if(window!==top)return
    document.addEventListener('DOMContentLoaded',()=>{
      document.querySelector('meta[name=maps-key]').content='fixture'
    })
  })
  await page.route('https://maps.appassets.androidplatform.net/map.html',r=>r.fulfill({
    contentType:'text/html',body:readFileSync('www/map.html','utf8')
  }))
  await page.route('https://maps.googleapis.com/maps/api/js**',r=>r.fulfill({contentType:'text/javascript',body:`
    window.google={maps:{
      Map:class{
        constructor(el){this.el=el}
        addListener(event,fn){if(event==='click')this.el.onclick=()=>fn({latLng:{lat:()=>10,lng:()=>76}})}
        setOptions(){}
        fitBounds(){this.el.dataset.fit='true'}
      },
      OverlayView:class{
        setMap(map){this.map=map;this.onAdd();this.draw()}
        getPanes(){return {markerLayer:this.map.el}}
        getProjection(){return {fromLatLngToDivPixel:()=>({x:60,y:60})}}
      },
      LatLng:class{},LatLngBounds:class{extend(){}},
      Polyline:class{constructor({map,path}){map.el.dataset.points=path.length} setMap(){}}
    }}
    window.initMap()
  `}))
}
