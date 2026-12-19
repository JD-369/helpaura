import { validPin, roundedPin, type Pin } from './routing.ts'
import { current, savedPlaces } from './model.ts'
const formPins=new WeakMap<HTMLFormElement,Pin|null>()
export function selectedPin(form:HTMLFormElement){
  if(formPins.has(form))return formPins.get(form)||undefined
  const u=current()
  const address=form.querySelector<HTMLInputElement>('[name=address]')?.value
  return u&&u.address&&address===u.address?savedPlaces(u).find(p=>p.city===u.city&&p.address===address)?.pin:undefined
}
const pinText=new WeakMap<HTMLFormElement,Record<string,string>>()
const pinField=(form:HTMLFormElement,key:string)=>form.querySelector<HTMLInputElement>('[name='+key+']')
const normalisePlace=(text:string)=>text.trim().toLowerCase().replace(/\s+/g,' ')
export function setPin(form:HTMLFormElement,pin?:Pin){
  formPins.set(form,pin||null)
  const label=form.querySelector('[data-pin-label]')
  if(label)label.textContent=pin?'Pin set · Adjust on map':'Set map pin'
  const remove=form.querySelector<HTMLButtonElement>('[data-act="clear-pin"]')
  if(remove)remove.hidden=!pin
  pinText.set(form,Object.fromEntries(['address','city'].map(key=>[key,normalisePlace(pinField(form,key)?.value||'')])))
}
document.addEventListener('input',event=>{
  const input=event.target as HTMLInputElement,form=input.form
  if(!form||!['address','city'].includes(input.name)||!form.querySelector('[data-pin-label]'))return
  // Preserve a pin when filling empty fields or adding a flat number to the original address.
  const before=pinText.get(form)?.[input.name]??normalisePlace(input.defaultValue)
  const after=normalisePlace(input.value)
  if(before&&after.includes(before)){
    if(!formPins.has(form)){
      const u=current()
      const pin=u&&savedPlaces(u).find(p=>p.city===u.city&&p.address===u.address)?.pin
      if(pin)formPins.set(form,pin)
    }
    return
  }
  if(before||!after)setPin(form)
})
export const androidPreview=location.origin==='https://appassets.androidplatform.net'
if(androidPreview)document.documentElement.classList.add('native-insets')

type AddressResult={city?:string,state?:string,address?:string}
const joinParts=(values:(string|undefined)[])=>[...new Set(values.filter(Boolean))].join(', ')
async function lookupAddress(coords:Pick<GeolocationCoordinates,'latitude'|'longitude'>){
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
    const pin=roundedPin(position.coords.latitude,position.coords.longitude)
    const result=await lookupAddress(position.coords).catch(()=>({} as AddressResult))
    if(!form.isConnected)return
    if(address.value!==before||city?.value!==previous){
      status.textContent='Kept your manual changes. Tap again to use your location.'
      return
    }
    if(!result.address){
      if(form.querySelector('[data-pin-label]')&&validPin(pin))setPin(form,pin)
      if(selectedPin(form)){status.textContent='GPS pin saved. Enter your street address and check the pin.';return}
      throw Error()
    }
    if(city&&result.city)city.value=joinParts([result.city,result.state]).slice(0,100)
    address.value=result.address.slice(0,200)
    if(form.querySelector('[data-pin-label]')&&validPin(pin))setPin(form,pin)
    status.textContent='Approximate address. Check the city and add your flat or house number.'
  }catch(error){
    status.textContent=(error as GeolocationPositionError)?.code===1?
      'Location permission denied. Type your address or allow location in settings.':
      'Couldn’t find an address. Check location and internet access, or type it manually.'
  }finally{button.disabled=false}
}

// A map selection may complete before its street address. Never overwrite typing.
export async function fillPinnedAddress(form:HTMLFormElement,pin:Pin){
  const address=pinField(form,'address'),city=pinField(form,'city')
  const status=form.querySelector<HTMLElement>('.geo-status')
  if(!address||!city||!status||address.value.trim())return
  const initial=city.value
  status.textContent='Looking up the pinned address…'
  const result=await lookupAddress({latitude:pin.lat,longitude:pin.lon}).catch(()=>({} as AddressResult))
  if(!form.isConnected||selectedPin(form)!==pin)return
  if(address.value.trim()||city.value!==initial){status.textContent='Check the address and pin before saving.';return}
  if(result.city)city.value=joinParts([result.city,result.state]).slice(0,100)
  if(result.address)address.value=result.address.slice(0,200)
  status.textContent=result.address?'Check the street and add your flat or house number.':'Pin set. Enter the street address below.'
}
