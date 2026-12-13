// Apply preview permissions to generated Capacitor projects without overwriting project settings.
import {readFileSync,writeFileSync} from 'node:fs'
const platform=process.argv[2]
function insert(path,marker,items){
  let source=readFileSync(path,'utf8')
  if(!source.includes(marker))throw Error('Unexpected format in '+path)
  for(const [key,entry] of items){
    if(!source.includes(key))source=source.replace(marker,entry+'\n'+marker)
  }
  writeFileSync(path,source)
}
if(platform==='android'){
  insert('android/app/src/main/AndroidManifest.xml','</manifest>',
    ['INTERNET','ACCESS_COARSE_LOCATION','ACCESS_FINE_LOCATION','RECORD_AUDIO','MODIFY_AUDIO_SETTINGS'].map(name=>[
      'android.permission.'+name,'    <uses-permission android:name="android.permission.'+name+'"/>'
    ]).concat([['android.hardware.microphone','    <uses-feature android:name="android.hardware.microphone" android:required="false"/>']]))
}else if(platform==='ios'){
  const path='ios/App/App/Info.plist'
  let xml=readFileSync(path,'utf8')
  const end=xml.lastIndexOf('</dict>')
  if(end<0)throw Error('Unexpected Info.plist')
  const additions=[
    ['NSLocationWhenInUseUsageDescription','Find the current city and address when you request autofill.'],
    ['NSMicrophoneUsageDescription','Record job descriptions and voice messages, or talk during an accepted booking.'],
    ['NSPhotoLibraryUsageDescription','Choose a photo to attach to your service request.'],
    ['NSLocalNetworkUsageDescription','Connect directly to the other device during a paired demo.']
  ].filter(([key])=>!xml.includes('<key>'+key+'</key>'))
  const entries=additions.map(([key,reason])=>'\t<key>'+key+'</key>\n\t<string>'+reason+'</string>\n').join('')
  writeFileSync(path,xml.slice(0,end)+entries+xml.slice(end))
}else throw Error('Choose android or ios')
