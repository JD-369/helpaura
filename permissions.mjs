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
  insert('android/app/src/main/AndroidManifest.xml','</activity>',[
    ['android:path="/finish"',`<intent-filter>
                <action android:name="android.intent.action.VIEW"/>
                <category android:name="android.intent.category.DEFAULT"/>
                <category android:name="android.intent.category.BROWSABLE"/>
                <data android:scheme="in.helpaura.mobile" android:host="auth" android:path="/finish"/>
            </intent-filter>`]
  ])
  insert('android/app/src/main/AndroidManifest.xml','</manifest>',
    ['INTERNET','ACCESS_COARSE_LOCATION','ACCESS_FINE_LOCATION','RECORD_AUDIO','CAMERA','MODIFY_AUDIO_SETTINGS'].map(name=>[
      'android.permission.'+name,'    <uses-permission android:name="android.permission.'+name+'"/>'
    ]).concat([['android.hardware.camera','    <uses-feature android:name="android.hardware.camera" android:required="false"/>'],['android.hardware.microphone','    <uses-feature android:name="android.hardware.microphone" android:required="false"/>']]))
}else if(platform==='ios'){
  const path='ios/App/App/Info.plist'
  let xml=readFileSync(path,'utf8')
  const end=xml.lastIndexOf('</dict>')
  if(end<0)throw Error('Unexpected Info.plist')
  const additions=[
    ['NSLocationWhenInUseUsageDescription','Find the current city and address when you request autofill.'],
    ['NSMicrophoneUsageDescription','Record job descriptions and voice messages, or talk during an accepted booking.'],
    ['NSCameraUsageDescription','Take a photo to attach to your service request.'],
    ['NSPhotoLibraryUsageDescription','Choose a photo to attach to your service request.'],
    ['NSLocalNetworkUsageDescription','Connect directly to the other device during a paired demo.']
  ].filter(([key])=>!xml.includes('<key>'+key+'</key>'))
  const scheme=xml.includes('<string>in.helpaura.mobile</string>')?'':'<dict><key>CFBundleURLSchemes</key><array><string>in.helpaura.mobile</string></array></dict>'
  if(scheme&&xml.includes('<key>CFBundleURLTypes</key>')){
    xml=xml.replace(/(<key>CFBundleURLTypes<\/key>\s*<array>)/,'$1'+scheme)
    if(!xml.includes(scheme))throw Error('Check CFBundleURLTypes in Info.plist')
  }
  const entries=additions.map(([key,reason])=>'\t<key>'+key+'</key>\n\t<string>'+reason+'</string>\n').join('')
  const urls=xml.includes('<key>CFBundleURLTypes</key>')?'':'<key>CFBundleURLTypes</key><array>'+scheme+'</array>'
  const close=xml.lastIndexOf('</dict>')
  writeFileSync(path,xml.slice(0,close)+entries+urls+xml.slice(close))
}else throw Error('Choose android or ios')
