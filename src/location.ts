export const androidPreview=location.origin==='https://appassets.androidplatform.net'
if(androidPreview)document.documentElement.classList.add('native-insets')

type AddressResult={city?:string,state?:string,address?:string}
const joinParts=(values:(string|undefined)[])=>[...new Set(values.filter(Boolean))].join(', ')
async function lookupAddress(coords:GeolocationCoordinates){
  const query=new URLSearchParams({lat:coords.latitude.toFixed(5),lon:coords.longitude.toFixed(5)})
  const url=androidPreview?'/reverse?'+query:'https://photon.komoot.io/reverse?limit=1&radius=0.5&'+query
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),10000)
  try{
    const response=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'})
    if(!response.ok)throw Error()
    const json=await response.json()
    if(androidPreview)return json as AddressResult
    const p=json.features?.[0]?.properties
    if(!p)return {}
    const city=p.city||p.locality||p.county
    const address=joinParts([p.housenumber,p.street||p.name,p.district,city,p.state,p.postcode])
    return {city,state:p.state,address}
  }finally{clearTimeout(timer)}
}
export async function locate(button:HTMLButtonElement){
  const form=button.form!
  const status=form.querySelector<HTMLElement>('.geo-status')!
  const address=form.querySelector<HTMLInputElement>('[name=address]')!
  const city=form.querySelector<HTMLInputElement>('[name=city]')
  const before=address.value,previous=city?.value
  if(!navigator.geolocation){
    status.textContent='Location unavailable here. Enter your address manually.'
    return
  }
  button.disabled=true
  status.textContent='Finding your location…'
  try{
    const position=await new Promise<GeolocationPosition>((resolve,reject)=>
      navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,maximumAge:60000,timeout:15000}))
    if(!form.isConnected)return
    status.textContent='Looking up your address…'
    const result=await lookupAddress(position.coords)
    if(!form.isConnected)return
    if(address.value!==before||city?.value!==previous){
      status.textContent='Kept your manual changes. Tap again to use your location.'
      return
    }
    if(!result.address)throw Error()
    if(city&&result.city)city.value=joinParts([result.city,result.state]).slice(0,100)
    address.value=result.address.slice(0,200)
    status.textContent='Approximate address. Check the city and add your flat or house number.'
  }catch(error){
    status.textContent=(error as GeolocationPositionError)?.code===1?
      'Location permission denied. Type your address or allow location in settings.':
      'Couldn’t find an address. Check location and internet access, or type it manually.'
  }finally{button.disabled=false}
}
